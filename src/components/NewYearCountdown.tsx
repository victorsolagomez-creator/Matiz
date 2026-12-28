import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './Icon';
import { PixelSprite } from './PlayWinterCharacters';
import type { AppSeason } from '../theme/seasonalTheme';

const TOTAL_SEC = 30 * 60; // 30 minutes (23:30:00 -> 00:00:00)
const GRAPE_COUNT = 12;
const GRAPE_INTERVAL_SEC = TOTAL_SEC / GRAPE_COUNT; // 150 s = 2m 30s per grape
const EAT_ANIM_WINDOW_SEC = 7;

interface CountdownState {
  phase: 'hidden' | 'countdown' | 'celebration';
  remainingSec: number;
  elapsedSec: number;
  eatenCount: number;
  nextGrapeSec: number;
  isEatingNow: boolean;
  activeGrapeNum: number;
  year: number;
}

function computeCountdown(now: Date): CountdownState {
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const hours = now.getHours();
  const minutes = now.getMinutes();
  const seconds = now.getSeconds();

  // Celebration window: Jan 1, 00:00:00 – 00:02:00
  if (month === 1 && day === 1 && hours === 0 && minutes < 2) {
    return {
      phase: 'celebration',
      remainingSec: 0,
      elapsedSec: TOTAL_SEC,
      eatenCount: GRAPE_COUNT,
      nextGrapeSec: 0,
      isEatingNow: false,
      activeGrapeNum: GRAPE_COUNT,
      year: now.getFullYear(),
    };
  }

  // Countdown window: Dec 31, 23:30:00 – 23:59:59
  if (month === 12 && day === 31 && hours === 23 && minutes >= 30) {
    const elapsedSec = (minutes - 30) * 60 + seconds;
    const remainingSec = Math.max(0, TOTAL_SEC - elapsedSec);
    const eatenCount = Math.min(GRAPE_COUNT, Math.floor(elapsedSec / GRAPE_INTERVAL_SEC));
    const secIntoInterval = elapsedSec % GRAPE_INTERVAL_SEC;
    const nextGrapeSec = GRAPE_INTERVAL_SEC - secIntoInterval;
    const isEatingNow = eatenCount >= 1 && secIntoInterval < EAT_ANIM_WINDOW_SEC;
    return {
      phase: 'countdown',
      remainingSec,
      elapsedSec,
      eatenCount,
      nextGrapeSec,
      isEatingNow,
      activeGrapeNum: Math.min(GRAPE_COUNT, Math.max(1, eatenCount)),
      year: now.getFullYear() + 1,
    };
  }

  return {
    phase: 'hidden',
    remainingSec: TOTAL_SEC,
    elapsedSec: 0,
    eatenCount: 0,
    nextGrapeSec: GRAPE_INTERVAL_SEC,
    isEatingNow: false,
    activeGrapeNum: 0,
    year: now.getFullYear() + 1,
  };
}

const fmtMMSS = (sec: number) =>
  `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec) % 60).padStart(2, '0')}`;

// Festive pixel-art party character eating a lucky green grape (14x15, crispEdges)
const EATER_GRID = [
  '.....oYYo.....',
  '....oYRRYo....',
  '...oYYYYYYo...',
  '...oSSSSSSo...',
  '...oSkSSkSo...',
  '...oSSmmSSo...',
  '...ooRRRRoo...',
  '..oRrBBBBBRo..',
  '.oRRBBYYBBRo..',
  '..o.oBBBBBo...',
  '....oBBbbBo...',
  '....oPPppPo...',
  '...oPPo.oPPo..',
  '...obbo.obbo..',
  '...ooo...ooo..',
];

const EATER_PALETTE: Record<string, string> = {
  o: '#29211c',
  Y: '#f5c749',
  R: '#d9483b',
  r: '#a32f24',
  S: '#f4cbb0',
  m: '#e8968a',
  k: '#1c1f24',
  B: '#35536b',
  b: '#23384a',
  P: '#2c313b',
  p: '#1d2026',
};

const GRAPE_SPRITE_GRID = [
  '...oo..',
  '..oGGg.',
  '.oGWWGo',
  '.oGGGGg',
  '..oGGg.',
  '...oo..',
];

const GRAPE_SPRITE_PALETTE: Record<string, string> = {
  o: '#214229',
  G: '#62c462',
  g: '#3e9944',
  W: '#e8ffe6',
};

const ROCKET_BODY_GRID = [
  '......o......',
  '.....oHo.....',
  '....oHAAo....',
  '...oHHAAAo...',
  '..oHHAAAAao..',
  '..ooHAAAaoo..',
  '...oHWWWwo...',
  '...oHWWBBo...',
  '...oHWBBwo...',
  '...oHBBWwo...',
  '...oBBWWwo...',
  '...oHWWWwo...',
  '..ooHWWBboo..',
  '.oBoHWBBwoBo.',
  '.oBoBBBBboBo.',
  '.oo.odddo.oo.',
  '.....oKo.....',
  '.....oKo.....',
  '.....oko.....',
  '.....oko.....',
  '......o......',
];

const ROCKET_FLAME_GRID = [
  '..YYY..',
  '.YHHHY.',
  '.YHHHY.',
  '.CYYYC.',
  '.OCCCO.',
  '..CYC..',
  '...O...',
  '.Y...O.',
  '...C...',
];

interface FireworkRocketSpec {
  id: string;
  left: string;
  top: string;
  launchDist: string;
  tilt: string;
  dur: string;
  delay: string;
  colorA: string;
  colorB: string;
  colorC: string;
  radius: number;
  sparks: number;
  finale?: boolean;
}

const FIREWORK_ROCKETS: FireworkRocketSpec[] = [
  { id: 'fw-1', left: '12%', top: '22%', launchDist: '72vh', tilt: '9deg', dur: '5.5s', delay: '-0.8s', colorA: '#a855f7', colorB: '#38bdf8', colorC: '#e879f9', radius: 56, sparks: 10 },
  { id: 'fw-2', left: '86%', top: '24%', launchDist: '70vh', tilt: '-10deg', dur: '6.2s', delay: '-2.9s', colorA: '#38bdf8', colorB: '#fbbf24', colorC: '#818cf8', radius: 58, sparks: 10 },
  { id: 'fw-3', left: '26%', top: '44%', launchDist: '54vh', tilt: '6deg', dur: '5.8s', delay: '-4.2s', colorA: '#f472b6', colorB: '#c084fc', colorC: '#60a5fa', radius: 50, sparks: 8 },
  { id: 'fw-4', left: '72%', top: '46%', launchDist: '50vh', tilt: '-7deg', dur: '5.2s', delay: '-1.6s', colorA: '#fbbf24', colorB: '#f43f5e', colorC: '#a855f7', radius: 52, sparks: 8 },
  { id: 'fw-5', left: '49%', top: '17%', launchDist: '76vh', tilt: '2deg', dur: '6.5s', delay: '-3.5s', colorA: '#34d399', colorB: '#38bdf8', colorC: '#fbbf24', radius: 62, sparks: 10 },
  { id: 'fw-6', left: '16%', top: '66%', launchDist: '32vh', tilt: '12deg', dur: '5.0s', delay: '-2.1s', colorA: '#818cf8', colorB: '#f472b6', colorC: '#38bdf8', radius: 48, sparks: 8 },
  { id: 'fw-7', left: '82%', top: '68%', launchDist: '30vh', tilt: '-12deg', dur: '5.7s', delay: '-4.8s', colorA: '#c084fc', colorB: '#34d399', colorC: '#f472b6', radius: 48, sparks: 8 },
  // Extra rockets during each 12-grape moment & midnight celebration
  { id: 'fw-8', left: '34%', top: '28%', launchDist: '68vh', tilt: '6deg', dur: '4.1s', delay: '-0.5s', colorA: '#fbbf24', colorB: '#38bdf8', colorC: '#f472b6', radius: 66, sparks: 10, finale: true },
  { id: 'fw-9', left: '66%', top: '28%', launchDist: '68vh', tilt: '-7deg', dur: '4.4s', delay: '-1.9s', colorA: '#f472b6', colorB: '#a855f7', colorC: '#fde047', radius: 66, sparks: 10, finale: true },
  { id: 'fw-10', left: '50%', top: '48%', launchDist: '46vh', tilt: '0deg', dur: '3.8s', delay: '-1.1s', colorA: '#fde047', colorB: '#34d399', colorC: '#38bdf8', radius: 64, sparks: 10, finale: true },
];

/** Crisp Scale2x pixel-art firework rocket matching the winter characters' shaded pixel style */
const PixelFireworkRocket: React.FC<{ colorA: string; colorB: string; colorC: string }> = ({
  colorA,
  colorB,
  colorC,
}) => {
  const bodyPalette = useMemo(
    () => ({
      o: '#1c1829',
      H: '#ffffff',
      W: '#f1eef8',
      w: '#cfc7de',
      A: colorA,
      a: colorB,
      B: colorB,
      b: '#2e2742',
      d: '#403657',
      K: '#d8b07a',
      k: '#a67d4c',
    }),
    [colorA, colorB]
  );

  const flamePalette = useMemo(
    () => ({
      H: '#ffffff',
      Y: '#fef08a',
      C: colorC,
      O: colorB,
    }),
    [colorB, colorC]
  );

  return (
    <div className="relative flex flex-col items-center">
      <PixelSprite grid={ROCKET_BODY_GRID} palette={bodyPalette} pixelSize={1.6} />
      <div className="ny-fw-flame -mt-[9px]">
        <PixelSprite grid={ROCKET_FLAME_GRID} palette={flamePalette} pixelSize={1.55} />
      </div>
    </div>
  );
};

const NewYearFireworks: React.FC<{ intense: boolean }> = ({ intense }) => {
  const rockets = intense ? FIREWORK_ROCKETS : FIREWORK_ROCKETS.filter((r) => !r.finale);
  return (
    <div
      className="fixed inset-0 z-[15] pointer-events-none overflow-hidden"
      aria-hidden="true"
    >
      {rockets.map((fw) => {
        const sparkAngles = Array.from({ length: fw.sparks }, (_, i) => (360 / fw.sparks) * i);
        const outerColors = [fw.colorA, fw.colorB, fw.colorC];
        return (
          <div
            key={fw.id}
            className="absolute"
            style={
              {
                left: fw.left,
                top: fw.top,
                '--fw-dur': fw.dur,
                '--fw-delay': fw.delay,
                '--fw-launch-dist': fw.launchDist,
                '--fw-color-a': fw.colorA,
                '--fw-color-b': fw.colorB,
              } as React.CSSProperties
            }
          >
            <div style={{ transform: `rotate(${fw.tilt})` }}>
              <div className="ny-fw-rocket-wrap">
                <PixelFireworkRocket colorA={fw.colorA} colorB={fw.colorB} colorC={fw.colorC} />
              </div>
            </div>
            <span className="ny-fw-flash" />
            <span className="ny-fw-ring" />
            {sparkAngles.map((angle, idx) => (
              <span
                key={`${fw.id}-s-${idx}`}
                className="ny-fw-spark"
                style={
                  {
                    '--fw-angle': `${angle}deg`,
                    '--fw-dist': `${idx % 2 === 0 ? fw.radius : Math.round(fw.radius * 0.65)}px`,
                    '--fw-spark-color': outerColors[idx % outerColors.length],
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        );
      })}
    </div>
  );
};

const MIDNIGHT_RAY_COLORS = ['#fbbf24', '#f472b6', '#38bdf8', '#a855f7', '#34d399', '#fde047'];

/** Grand radial midnight explosion triggered as soon as the countdown hits 00:00 */
const MidnightGrandExplosion: React.FC = () => {
  const rays = useMemo(
    () => Array.from({ length: 18 }, (_, i) => i * 20),
    []
  );
  return (
    <div className="fixed inset-0 z-[18] pointer-events-none overflow-hidden" aria-hidden="true">
      <div className="ny-midnight-flash" />
      <div className="ny-midnight-wave" />
      <div className="ny-midnight-wave" style={{ animationDelay: '0.28s', borderColor: 'rgba(244, 114, 182, 0.78)' }} />
      {rays.map((angle, idx) => (
        <span
          key={angle}
          className="ny-midnight-ray"
          style={
            {
              '--ray-angle': `${angle}deg`,
              '--ray-dist': `${idx % 2 === 0 ? 220 : 145}px`,
              '--ray-color': MIDNIGHT_RAY_COLORS[idx % MIDNIGHT_RAY_COLORS.length],
              '--ray-delay': `${(idx % 3) * 0.06}s`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
};

/**
 * Automatic Nochevieja 30-minute countdown (Dec 31, 23:30:00 -> 00:00:00)
 * celebrating one of the 12 lucky grapes every 2 minutes 30 seconds (1800 / 12 = 150 s),
 * with compact full-screen fireworks rockets, harmonized M3 Expressive display digits,
 * and a grand midnight explosion when hitting 00:00 (Jan 1 00:00 – 00:02).
 * Completely inactive outside Dec 31 23:30 – Jan 1 00:02.
 */
export const NewYearCountdown: React.FC<{ season: AppSeason }> = ({ season }) => {
  const [state, setState] = useState<CountdownState>(() => computeCountdown(new Date()));
  const [minimized, setMinimized] = useState(false);
  const [burstKey, setBurstKey] = useState(0);
  const [midnightBurstKey, setMidnightBurstKey] = useState(0);
  const lastEatenRef = useRef(0);
  const prevPhaseRef = useRef<CountdownState['phase']>('hidden');

  useEffect(() => {
    if (season !== 'newyear') {
      setState((prev) => (prev.phase === 'hidden' ? prev : { ...prev, phase: 'hidden' }));
      prevPhaseRef.current = 'hidden';
      return;
    }

    const tick = () => {
      const next = computeCountdown(new Date());
      if (next.phase === 'countdown' && next.eatenCount > lastEatenRef.current) {
        lastEatenRef.current = next.eatenCount;
        setBurstKey((k) => k + 1);
        setMinimized(false);
      }
      if (next.phase === 'celebration' && prevPhaseRef.current !== 'celebration') {
        setMidnightBurstKey((k) => k + 1);
        setMinimized(false);
      }
      prevPhaseRef.current = next.phase;
      setState(next);
    };

    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [season]);

  const grapeProgressPct = useMemo(() => {
    if (state.phase !== 'countdown') return 100;
    const secInto = GRAPE_INTERVAL_SEC - state.nextGrapeSec;
    return Math.min(100, Math.max(0, (secInto / GRAPE_INTERVAL_SEC) * 100));
  }, [state.phase, state.nextGrapeSec]);

  if (season !== 'newyear' || state.phase === 'hidden') return null;

  const isMidnight = state.phase === 'celebration' || state.remainingSec <= 0;
  const intenseFireworks = state.isEatingNow || isMidnight;

  // Compact pill when user collapses the banner during countdown
  if (minimized && state.phase === 'countdown') {
    return (
      <>
        <NewYearFireworks intense={intenseFireworks} />
        <div className="relative z-20 px-4 sm:px-8 pt-1 flex justify-center shrink-0">
          <button
            type="button"
            onClick={() => setMinimized(false)}
            className="m3e-spring-fast inline-flex items-center gap-2 px-4 h-9 rounded-full shadow-sm cursor-pointer"
            style={{
              backgroundColor: 'var(--md-sys-color-primary-container)',
              color: 'var(--md-sys-color-on-primary-container)',
              border: '1px solid color-mix(in srgb, var(--md-sys-color-primary) 40%, transparent)',
            }}
            aria-label="Expandir cuenta regresiva de Año Nuevo"
          >
            <Icon name="celebration" size={16} filled />
            <span className="ny-countdown-digits text-[13px] leading-none">
              {fmtMMSS(state.remainingSec)}
            </span>
            <span className="text-xs font-semibold opacity-80">· {state.eatenCount}/12</span>
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <NewYearFireworks intense={intenseFireworks} />
      {isMidnight && <MidnightGrandExplosion key={`midnight-${midnightBurstKey}`} />}
      <div className="relative z-20 px-4 sm:px-8 pt-1 pb-1 shrink-0">
        <div
          className={`a17-shade-enter relative max-w-[680px] mx-auto rounded-[24px] px-4 py-3 shadow-md overflow-hidden ${
            isMidnight ? 'ny-midnight-card-pop' : ''
          }`}
          style={{
            backgroundColor: 'color-mix(in srgb, var(--md-sys-color-primary-container) 82%, var(--md-sys-color-surface-container-lowest))',
            border: isMidnight
              ? '1.5px solid color-mix(in srgb, var(--md-sys-color-primary) 65%, transparent)'
              : '1.5px solid color-mix(in srgb, var(--md-sys-color-primary) 42%, transparent)',
            color: 'var(--md-sys-color-on-primary-container)',
          }}
        >
          {/* Festive confetti inside the card during grape chime or midnight explosion */}
          {intenseFireworks && (
            <div key={`burst-${burstKey}-${midnightBurstKey}`} className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
              <span className="ny-confetti absolute top-1 left-[12%] w-2 h-2 rounded-full bg-[#fbbf24]" />
              <span className="ny-confetti absolute top-2 left-[28%] w-1.5 h-1.5 rounded-full bg-[#62c462]" style={{ animationDelay: '-0.25s' }} />
              <span className="ny-confetti absolute top-1 left-[50%] w-2 h-2 rounded-full bg-[#38bdf8]" style={{ animationDelay: '-0.55s' }} />
              <span className="ny-confetti absolute top-1 right-[28%] w-2 h-2 rounded-full bg-[#f472b6]" style={{ animationDelay: '-0.4s' }} />
              <span className="ny-confetti absolute top-2 right-[12%] w-1.5 h-1.5 rounded-full bg-[#fbbf24]" style={{ animationDelay: '-0.8s' }} />
            </div>
          )}

          <div className="relative flex items-center justify-between gap-3">
            {/* Left: Countdown / Celebration copy + grape eating mini animation */}
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="relative w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 overflow-visible"
                style={{ backgroundColor: 'color-mix(in srgb, var(--md-sys-color-primary) 18%, transparent)' }}
              >
                {intenseFireworks ? (
                  <div className="relative flex items-end justify-center">
                    <div className="ny-eat-bob">
                      <PixelSprite grid={EATER_GRID} palette={EATER_PALETTE} pixelSize={2.2} />
                    </div>
                    <div className="ny-eat-grape absolute top-[2px] right-[-4px]">
                      <PixelSprite grid={GRAPE_SPRITE_GRID} palette={GRAPE_SPRITE_PALETTE} pixelSize={2.1} />
                    </div>
                  </div>
                ) : (
                  <Icon name="celebration" size={26} filled />
                )}
              </div>

              <div className="min-w-0">
                {isMidnight ? (
                  <>
                    <p className="ny-countdown-digits text-base sm:text-xl leading-tight truncate">
                      ¡Feliz Año Nuevo {state.year}!
                    </p>
                    <p className="text-xs font-semibold opacity-90 truncate">
                      ¡00:00 · Las 12 uvas completadas, a brindar!
                    </p>
                  </>
                ) : (
                  <>
                    <div className="flex items-center flex-wrap gap-2">
                      <span className="ny-countdown-badge inline-flex items-center px-3 py-1 rounded-2xl">
                        <span className="ny-countdown-digits text-[21px] sm:text-[25px] leading-none">
                          {fmtMMSS(state.remainingSec)}
                        </span>
                      </span>
                      <span className="text-xs font-bold opacity-90 truncate">
                        {state.isEatingNow
                          ? `¡Uva ${state.activeGrapeNum} de 12!`
                          : `Rumbo a ${state.year}`}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] font-medium opacity-80 truncate tabular-nums">
                      {state.isEatingNow
                        ? '¡Pide un deseo mientras la comes!'
                        : `Próxima uva en ${fmtMMSS(state.nextGrapeSec)} · (${state.eatenCount}/12)`}
                    </p>
                  </>
                )}
              </div>
            </div>

            {!isMidnight && (
              <button
                type="button"
                onClick={() => setMinimized(true)}
                aria-label="Minimizar cuenta regresiva"
                className="m3e-effects-fast w-8 h-8 rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer opacity-75 hover:opacity-100"
                style={{ backgroundColor: 'color-mix(in srgb, var(--md-sys-color-on-primary-container) 10%, transparent)' }}
              >
                <Icon name="close_fullscreen" size={16} />
              </button>
            )}
          </div>

          {/* 12 Lucky Grapes tracker + mini progress toward next grape chime */}
          <div className="mt-2.5 flex items-center justify-between gap-1.5" aria-label={`${state.eatenCount} de 12 uvas`}>
            {Array.from({ length: GRAPE_COUNT }).map((_, i) => {
              const idx = i + 1;
              const eaten = idx <= state.eatenCount;
              const eatingThis = state.isEatingNow && idx === state.activeGrapeNum;
              return (
                <span
                  key={idx}
                  className={`relative flex-1 h-4 rounded-full flex items-center justify-center transition-transform duration-300 ${
                    eatingThis ? 'ny-grape-pop' : ''
                  }`}
                  style={{
                    backgroundColor: eaten
                      ? 'color-mix(in srgb, var(--md-sys-color-primary) 28%, transparent)'
                      : 'color-mix(in srgb, var(--md-sys-color-on-primary-container) 12%, transparent)',
                  }}
                  title={`Uva ${idx}`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full transition-all duration-300"
                    style={{
                      backgroundColor: eaten ? '#57c25c' : 'color-mix(in srgb, var(--md-sys-color-on-primary-container) 28%, transparent)',
                      boxShadow: eaten ? 'inset 1px 1px 0 rgba(255,255,255,0.75)' : undefined,
                      transform: eatingThis ? 'scale(1.25)' : eaten ? 'scale(1)' : 'scale(0.8)',
                    }}
                  />
                </span>
              );
            })}
          </div>

          {!isMidnight && (
            <div
              className="mt-2 h-1 rounded-full overflow-hidden"
              style={{ backgroundColor: 'color-mix(in srgb, var(--md-sys-color-on-primary-container) 14%, transparent)' }}
            >
              <div
                className="h-full rounded-full transition-[width] duration-700 ease-linear"
                style={{
                  width: `${grapeProgressPct}%`,
                  backgroundColor: 'var(--md-sys-color-primary)',
                }}
              />
            </div>
          )}
        </div>
      </div>
    </>
  );
};
