/**
 * Official Material 3 Expressive & Android 17 Rich Haptics Engine.
 * Maps official Android HapticFeedbackConstants semantics onto the Web Vibration API
 * with safe feature detection, reduced-motion respect, and frequency throttling
 * for continuous sliders/scrubbers.
 */

export type HapticEffect =
  | 'toggleOn'
  | 'toggleOff'
  | 'segmentTick'
  | 'segmentFrequentTick'
  | 'gestureThresholdActivate'
  | 'confirm'
  | 'reject'
  | 'contextClick'
  | 'virtualKey';

// Carefully calibrated millisecond envelopes mirroring Pixel/Android 17 rich actuator feedback
const HAPTIC_PATTERNS: Record<HapticEffect, number | number[]> = {
  toggleOn: [10, 18, 16],
  toggleOff: [14, 18, 8],
  segmentTick: 8,
  segmentFrequentTick: 5,
  gestureThresholdActivate: 12,
  confirm: [12, 32, 22],
  reject: [28, 36, 28, 36, 22],
  contextClick: 10,
  virtualKey: 10,
};

const lastFiredByType: Partial<Record<HapticEffect, number>> = {};

function canVibrate(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (typeof navigator.vibrate !== 'function') return false;
  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return false;
  }
  return true;
}

export function triggerHaptic(effect: HapticEffect): void {
  if (!canVibrate()) return;

  const now = performance.now();
  // Throttle high-frequency continuous ticks so dragging feels crisp, never muddy
  if (effect === 'segmentFrequentTick') {
    const prev = lastFiredByType.segmentFrequentTick ?? 0;
    if (now - prev < 36) return;
  } else if (effect === 'segmentTick') {
    const prev = lastFiredByType.segmentTick ?? 0;
    if (now - prev < 24) return;
  }

  lastFiredByType[effect] = now;
  try {
    navigator.vibrate(HAPTIC_PATTERNS[effect]);
  } catch {
    // Gracefully ignore blocked autoplay/vibration errors on restricted browsers
  }
}

/**
 * Helper for sliders & scrubbers following official M3 Expressive haptic rules:
 * - Fires GESTURE_THRESHOLD_ACTIVATE at min/max edges and center anchor (for centered sliders).
 * - Fires SEGMENT_TICK when crossing discrete stop points.
 * - Fires throttled SEGMENT_FREQUENT_TICK during continuous drags.
 */
export function triggerSliderHaptic(
  prevValue: number,
  nextValue: number,
  min: number,
  max: number,
  options?: { centered?: boolean; showStops?: boolean }
): void {
  if (nextValue === prevValue) return;

  const range = max - min || 1;
  const prevPct = ((prevValue - min) / range) * 100;
  const nextPct = ((nextValue - min) / range) * 100;

  // Min / max boundary detent
  if ((nextValue === min && prevValue !== min) || (nextValue === max && prevValue !== max)) {
    triggerHaptic('gestureThresholdActivate');
    return;
  }

  // Center anchor detent (for centered balance sliders)
  if (options?.centered) {
    const crossedCenter =
      (prevPct < 50 && nextPct >= 50) || (prevPct > 50 && nextPct <= 50);
    if (crossedCenter) {
      triggerHaptic('gestureThresholdActivate');
      return;
    }
  }

  // Discrete stop detents (0, 25, 50, 75, 100)
  if (options?.showStops) {
    const stops = [25, 50, 75];
    const crossedStop = stops.some(
      (s) => (prevPct < s && nextPct >= s) || (prevPct > s && nextPct <= s)
    );
    if (crossedStop) {
      triggerHaptic('segmentTick');
      return;
    }
  }

  triggerHaptic('segmentFrequentTick');
}
