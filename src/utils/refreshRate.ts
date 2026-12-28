import { useEffect } from 'react';

export type SupportedRefreshRate = 30 | 48 | 60 | 72 | 75 | 80 | 90 | 100 | 120 | 144 | 165 | 240;

const HIGH_AND_BASE_TIERS: readonly SupportedRefreshRate[] = [
  60, 72, 75, 80, 90, 100, 120, 144, 165, 240,
];

const DYNAMIC_LTPO_TIERS: readonly SupportedRefreshRate[] = [
  30, 48, 60, 72, 75, 80, 90, 100, 120, 144, 165, 240,
];

export interface AdaptiveRefreshState {
  currentHz: number;
  peakHz: number;
  supports60Plus: boolean;
  isDynamicLtpo: boolean;
  legacy30HzRejected: boolean;
  mode: 'ltpo-power-save' | 'ltpo-adaptive' | 'high-refresh' | 'standard-60' | 'unsupported-legacy-30hz';
}

let latestRefreshState: AdaptiveRefreshState = {
  currentHz: 60,
  peakHz: 60,
  supports60Plus: true,
  isDynamicLtpo: false,
  legacy30HzRejected: false,
  mode: 'standard-60',
};

export function getAdaptiveRefreshState(): AdaptiveRefreshState {
  return latestRefreshState;
}

function nearestTier(
  measuredHz: number,
  tiers: readonly SupportedRefreshRate[]
): SupportedRefreshRate {
  let best = tiers[0];
  let minDiff = Math.abs(measuredHz - best);
  for (let i = 1; i < tiers.length; i++) {
    const diff = Math.abs(measuredHz - tiers[i]);
    if (diff < minDiff) {
      minDiff = diff;
      best = tiers[i];
    }
  }
  return best;
}

function applyRefreshTokens(state: AdaptiveRefreshState) {
  latestRefreshState = state;
  const root = document.documentElement;
  const effectiveHz = state.legacy30HzRejected ? 60 : state.currentHz;
  const frameMs = 1000 / effectiveHz;

  root.dataset.refreshRate = state.legacy30HzRejected ? 'unsupported-30' : String(effectiveHz);
  root.dataset.refreshMode = state.mode;
  root.dataset.refreshSupport = state.legacy30HzRejected
    ? 'unsupported-legacy-30hz'
    : state.isDynamicLtpo
      ? 'ltpo-vrr'
      : state.peakHz > 64
        ? 'high-refresh'
        : 'standard-60';

  root.style.setProperty('--a17-hz', String(effectiveHz));
  root.style.setProperty('--a17-frame-ms', `${frameMs.toFixed(2)}ms`);
  root.style.setProperty(
    '--a17-motion-precision',
    effectiveHz >= 144
      ? '0.96'
      : effectiveHz >= 120
        ? '0.98'
        : effectiveHz === 30
          ? '1.04'
          : '1'
  );
}

/**
 * Adaptive Display Refresh Rate controller:
 * - Drops support for legacy fixed 30fps-only panels (only panels with >=60Hz capability are supported).
 * - Automatically tracks and adapts to dynamic >60Hz panels (LTPO, Adaptive Sync, ProMotion, VRR).
 * - Allows stepping down to 30Hz to save battery ONLY when the device has proven >=60Hz support.
 * - Uses sparse bursts between idle periods so LTPO panels can naturally downclock without rAF lock.
 */
export function useAdaptiveRefreshRate(): void {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      return;
    }

    const root = document.documentElement;
    // Baseline tokens at mount prior to first panel probe
    root.style.setProperty('--a17-hz', '60');
    root.style.setProperty('--a17-frame-ms', '16.67ms');
    root.style.setProperty('--a17-motion-precision', '1');

    let cancelled = false;
    let rafId = 0;
    let periodicTimer = 0;
    let resizeTimer = 0;
    let lastMeasureAt = 0;
    let measuring = false;

    // Track hardware capabilities of the current physical display
    let peakObservedHz = 0;
    let supports60Plus = false;
    const observedTiers = new Set<number>();

    const evaluateSamples = (samples: number[]) => {
      if (samples.length < 4) return;
      const sorted = [...samples].sort((a, b) => a - b);
      const medianDt = sorted[Math.floor(sorted.length / 2)];
      const p15Dt = sorted[Math.max(0, Math.floor(sorted.length * 0.15))];
      const measuredHz = 1000 / medianDt;
      const peakBurstHz = 1000 / p15Dt;

      // Update hardware peak tracking (~>=55Hz confirms real 60Hz+ panel support)
      const bestHz = Math.max(measuredHz, peakBurstHz);
      if (bestHz > peakObservedHz) {
        peakObservedHz = bestHz;
      }
      if (peakObservedHz >= 55) {
        supports60Plus = true;
      }

      // Check legacy 30fps-only panel: panel has NEVER demonstrated >=60Hz capability
      if (!supports60Plus && measuredHz < 45) {
        applyRefreshTokens({
          currentHz: 0,
          peakHz: Math.round(peakObservedHz),
          supports60Plus: false,
          isDynamicLtpo: false,
          legacy30HzRejected: true,
          mode: 'unsupported-legacy-30hz',
        });
        return;
      }

      // Dynamic >60Hz (LTPO / Adaptive Sync) vs fixed 60Hz vs power-saving 30Hz (allowed ONLY if supports60Plus)
      const allowDynamicLowPower = supports60Plus;
      const hasHighRefresh = peakObservedHz >= 68;
      const snapPool = allowDynamicLowPower
        ? hasHighRefresh
          ? DYNAMIC_LTPO_TIERS
          : ([30, 48, 60] as const)
        : HIGH_AND_BASE_TIERS;

      const snapped = nearestTier(measuredHz, snapPool);
      observedTiers.add(snapped);

      const isDynamicLtpo = hasHighRefresh || observedTiers.size >= 2;
      const mode: AdaptiveRefreshState['mode'] =
        snapped <= 30 && supports60Plus
          ? 'ltpo-power-save'
          : isDynamicLtpo && snapped > 60
            ? 'high-refresh'
            : isDynamicLtpo
              ? 'ltpo-adaptive'
              : 'standard-60';

      applyRefreshTokens({
        currentHz: snapped,
        peakHz: Math.round(peakObservedHz),
        supports60Plus,
        isDynamicLtpo,
        legacy30HzRejected: false,
        mode,
      });
    };

    const measureBurst = (minGapMs = 0) => {
      if (cancelled || measuring || document.visibilityState !== 'visible') return;
      const now = performance.now();
      if (minGapMs > 0 && now - lastMeasureAt < minGapMs) return;

      measuring = true;
      lastMeasureAt = now;
      const samples: number[] = [];
      let lastTs = 0;
      let frames = 0;
      const targetSamples = 12;
      const maxFrames = 20;

      const step = (ts: number) => {
        if (cancelled) {
          measuring = false;
          return;
        }
        frames++;
        if (lastTs > 0) {
          const dt = ts - lastTs;
          // Accept realistic frame deltas from ~240Hz (3.5ms) down to ~22Hz (45ms)
          if (dt >= 3.5 && dt <= 45) {
            samples.push(dt);
          }
        }
        lastTs = ts;

        if (samples.length >= targetSamples || frames >= maxFrames) {
          measuring = false;
          evaluateSamples(samples);
          return;
        }
        rafId = window.requestAnimationFrame(step);
      };

      window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(step);
    };

    // Initial measurement burst
    measureBurst(0);

    // Periodic lightweight probe every 2.5s so LTPO panels can sleep at 30Hz between checks
    periodicTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        measureBurst(2000);
      }
    }, 2500);

    // User interaction wakes LTPO/Adaptive Sync panels up to 60–144+ Hz; sample smoothly
    const onInteractionWake = () => {
      measureBurst(1400);
    };

    const resetDisplayProfileAndMeasure = () => {
      peakObservedHz = 0;
      supports60Plus = false;
      observedTiers.clear();
      measureBurst(0);
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        measureBurst(0);
      }
    };

    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(resetDisplayProfileAndMeasure, 280);
    };

    let dprQuery: MediaQueryList | null = null;
    const onDprChange = () => {
      bindDprListener();
      resetDisplayProfileAndMeasure();
    };
    const bindDprListener = () => {
      if (typeof window.matchMedia !== 'function') return;
      if (dprQuery) {
        dprQuery.removeEventListener('change', onDprChange);
      }
      dprQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      dprQuery.addEventListener('change', onDprChange);
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pointerdown', onInteractionWake, { passive: true });
    window.addEventListener('touchstart', onInteractionWake, { passive: true });
    window.addEventListener('wheel', onInteractionWake, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    bindDprListener();

    return () => {
      cancelled = true;
      measuring = false;
      window.cancelAnimationFrame(rafId);
      window.clearInterval(periodicTimer);
      window.clearTimeout(resizeTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointerdown', onInteractionWake);
      window.removeEventListener('touchstart', onInteractionWake);
      window.removeEventListener('wheel', onInteractionWake);
      window.removeEventListener('resize', onResize);
      if (dprQuery) {
        dprQuery.removeEventListener('change', onDprChange);
      }
    };
  }, []);
}
