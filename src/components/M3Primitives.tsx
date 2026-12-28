import React, { useEffect, useState } from 'react';
import { M3_SHAPES } from '../data/shapes';
import { SEASON_MORPH_SEQUENCES, type AppSeason } from '../theme/seasonalTheme';
import { triggerHaptic, triggerSliderHaptic } from '../utils/haptics';
import { Icon } from './Icon';

/* ── 1. Morphing LoadingIndicator (official M3 Expressive) ── */
export const M3LoadingIndicator: React.FC<{
  size?: number;
  contained?: boolean;
  season?: AppSeason;
  className?: string;
}> = ({ size = 48, contained = false, season = 'normal', className = '' }) => {
  const sequence = SEASON_MORPH_SEQUENCES[season];
  const [step, setStep] = useState(0);
  useEffect(() => {
    // Official M3 Expressive LoadingIndicator: 7 shapes across 4666ms full rotation cycle (~666ms/morph)
    const id = window.setInterval(() => setStep((s) => (s + 1) % sequence.length), Math.round(4666 / sequence.length));
    return () => window.clearInterval(id);
  }, [sequence.length]);
  const shape = M3_SHAPES.find((s) => s.id === sequence[step % sequence.length]) || M3_SHAPES[0];
  const svg = (
    <svg
      viewBox="0 0 100 100"
      width={contained ? size * 0.64 : size}
      height={contained ? size * 0.64 : size}
      className="m3e-spin"
      role="status"
      aria-label="Cargando"
    >
      <path
        d={shape.path}
        fill={contained ? 'var(--md-sys-color-on-primary-container)' : 'var(--md-sys-color-primary)'}
        style={{ transition: 'd var(--md-sys-motion-dur-fast) var(--md-sys-motion-spring-fast-spatial)' }}
      />
    </svg>
  );
  if (!contained) return <div className={`inline-flex items-center justify-center ${className}`}>{svg}</div>;
  return (
    <div
      className={`inline-flex items-center justify-center rounded-full ${className}`}
      style={{ width: size, height: size, backgroundColor: 'var(--md-sys-color-primary-container)' }}
    >
      {svg}
    </div>
  );
};

/* ── 2. Wavy Linear Progress Indicator / Android 17 Media Scrubber ── */
export const WavyLinearProgress: React.FC<{
  value: number;
  height?: number;
  animated?: boolean;
  activeColor?: string;
  trackColor?: string;
  className?: string;
  showThumb?: boolean;
  flattenWhenPaused?: boolean;
}> = ({
  value,
  height = 16,
  animated = true,
  activeColor = 'var(--md-sys-color-primary)',
  trackColor = 'var(--md-sys-color-secondary-container)',
  className = '',
  showThumb = false,
  flattenWhenPaused = false,
}) => {
  const clamped = Math.max(0, Math.min(100, value));
  const mid = height / 2;
  const amp = flattenWhenPaused && !animated ? 0 : Math.max(2.6, height * 0.27);
  // Wide seamless wave path (period = 40px) without preserveAspectRatio="none" so peaks never distort
  const waveWidth = 1200;
  let d = `M 0 ${mid}`;
  for (let x = 0; x < waveWidth; x += 20) {
    const cy = (x / 20) % 2 === 0 ? mid - amp : mid + amp;
    d += ` Q ${x + 10} ${cy} ${x + 20} ${mid}`;
  }

  // Official M3 Expressive / Android 17 gap between active wave, thumb, and inactive track
  const leftGap = showThumb ? 8 : 6;
  const rightGap = showThumb ? 8 : 6;

  return (
    <div
      className={`relative w-full overflow-visible flex items-center ${className}`}
      style={{ height }}
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {/* Active wavy line: strictly from 0% up to clamped% minus gap */}
      {clamped > 0 && (
        <div
          className="absolute inset-y-0 left-0 overflow-hidden"
          style={{
            width: `max(0px, calc(${clamped}% - ${clamped < 100 ? leftGap : 0}px))`,
            transition: animated || showThumb ? 'none' : 'width var(--md-sys-motion-dur-fast-effects) var(--md-sys-motion-spring-fast-effects)',
            willChange: 'width',
          }}
        >
          <svg
            width={waveWidth}
            height={height}
            viewBox={`0 0 ${waveWidth} ${height}`}
            className={`block shrink-0 ${animated && clamped < 100 ? 'm3e-wave-moving' : ''}`}
          >
            <path
              d={d}
              fill="none"
              stroke={activeColor}
              strokeWidth="3.6"
              strokeLinecap="round"
              style={{ transition: 'd var(--md-sys-motion-dur-default-effects) var(--md-sys-motion-spring-default-effects)' }}
            />
          </svg>
        </div>
      )}

      {/* Inactive straight track: strictly AFTER the gap up to 100% */}
      {clamped < 100 && (
        <div
          className="absolute h-[4px] rounded-full"
          style={{
            left: `min(100%, calc(${clamped}% + ${clamped > 0 ? rightGap : 0}px))`,
            right: 0,
            backgroundColor: trackColor,
            transition: animated || showThumb ? 'none' : 'left var(--md-sys-motion-dur-fast-effects) var(--md-sys-motion-spring-fast-effects)',
            willChange: 'left',
          }}
        />
      )}

      {/* Optional official Android 17 vertical pill thumb, safely clamped inside bounds */}
      {showThumb && (
        <span
          aria-hidden="true"
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full"
          style={{
            left: `clamp(3px, ${clamped}%, calc(100% - 3px))`,
            width: 5,
            height: Math.max(16, height + 4),
            backgroundColor: activeColor,
            transition: animated || showThumb ? 'none' : 'left var(--md-sys-motion-dur-fast-effects) var(--md-sys-motion-spring-fast-effects)',
            willChange: 'left',
          }}
        />
      )}

      {/* End stop dot (only for non-thumb progress bars) */}
      {!showThumb && clamped < 97 && (
        <span
          aria-hidden="true"
          className="absolute right-0 w-1 h-1 rounded-full"
          style={{ backgroundColor: activeColor }}
        />
      )}
    </div>
  );
};

/* ── 3. Wavy Circular Progress Indicator ── */
export const WavyCircularProgress: React.FC<{
  value: number;
  size?: number;
  strokeWidth?: number;
  wavy?: boolean;
  live?: boolean;
  children?: React.ReactNode;
}> = ({ value, size = 104, strokeWidth = 6, wavy = true, live = false, children }) => {
  const clamped = Math.max(0, Math.min(100, value));
  const r = (size - strokeWidth * 2 - 10) / 2;
  const cx = size / 2;
  const cy = size / 2;

  const buildWavyRing = () => {
    if (!wavy) return '';
    const pts = 72;
    const waves = 12;
    const amp = 2.0;
    let path = '';
    for (let i = 0; i <= pts; i++) {
      const a = (i / pts) * Math.PI * 2 - Math.PI / 2;
      const rr = r + Math.sin(a * waves) * amp;
      const x = cx + rr * Math.cos(a);
      const y = cy + rr * Math.sin(a);
      path += `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    return path + ' Z';
  };

  const gap = clamped > 0 && clamped < 100 ? 4.5 : 0;
  const activeLen = Math.max(0, clamped - gap);
  const inactiveLen = Math.max(0, 100 - clamped - gap * 2);
  const inactiveOffset = -(clamped + gap);

  return (
    <div
      className="relative inline-flex items-center justify-center"
      style={{ width: size, height: size }}
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        {inactiveLen > 0 && (
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke="var(--md-sys-color-secondary-container)"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${inactiveLen} 100`}
            strokeDashoffset={inactiveOffset}
            transform={`rotate(-90 ${cx} ${cy})`}
            style={{
              transition: live
                ? 'none'
                : 'stroke-dasharray var(--md-sys-motion-dur-default-effects) var(--md-sys-motion-spring-default-effects), stroke-dashoffset var(--md-sys-motion-dur-default-effects) var(--md-sys-motion-spring-default-effects)',
            }}
          />
        )}
        {activeLen > 0 &&
          (wavy ? (
            <path
              d={buildWavyRing()}
              fill="none"
              stroke="var(--md-sys-color-primary)"
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={`${activeLen} 100`}
              strokeDashoffset={0}
              style={{
                transition: live ? 'none' : 'stroke-dasharray var(--md-sys-motion-dur-default-effects) var(--md-sys-motion-spring-default-effects)',
              }}
            />
          ) : (
            <circle
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke="var(--md-sys-color-primary)"
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={`${activeLen} 100`}
              strokeDashoffset={0}
              transform={`rotate(-90 ${cx} ${cy})`}
              style={{
                transition: live ? 'none' : 'stroke-dasharray var(--md-sys-motion-dur-default-effects) var(--md-sys-motion-spring-default-effects)',
              }}
            />
          ))}
      </svg>
      {children && <div className="absolute inset-0 flex items-center justify-center">{children}</div>}
    </div>
  );
};

/* ── 4. M3 Expressive Button (5 official sizes: xs, s, m, l, xl + shape morph) ── */
export type M3ButtonSize = 'xs' | 's' | 'm' | 'l' | 'xl';
export type M3ButtonVariant = 'filled' | 'tonal' | 'elevated' | 'outlined' | 'text';

const SIZE_STYLES: Record<M3ButtonSize, { h: number; px: number; text: number; icon: number; radius: number }> = {
  xs: { h: 32, px: 12, text: 12, icon: 16, radius: 16 },
  s: { h: 40, px: 16, text: 14, icon: 18, radius: 20 },
  m: { h: 56, px: 24, text: 16, icon: 22, radius: 28 },
  l: { h: 72, px: 32, text: 20, icon: 26, radius: 36 },
  xl: { h: 92, px: 40, text: 24, icon: 32, radius: 46 },
};

export const M3Button: React.FC<{
  label: string;
  icon?: string;
  size?: M3ButtonSize;
  variant?: M3ButtonVariant;
  shape?: 'round' | 'square';
  onClick?: () => void;
  className?: string;
}> = ({
  label,
  icon,
  size = 's',
  variant = 'filled',
  shape = 'round',
  onClick,
  className = '',
}) => {
  const s = SIZE_STYLES[size];
  const palette: Record<M3ButtonVariant, { bg: string; fg: string; border?: string; shadow?: string }> = {
    filled: { bg: 'var(--md-sys-color-primary)', fg: 'var(--md-sys-color-on-primary)' },
    tonal: { bg: 'var(--md-sys-color-secondary-container)', fg: 'var(--md-sys-color-on-secondary-container)' },
    elevated: {
      bg: 'var(--md-sys-color-surface-container-low)',
      fg: 'var(--md-sys-color-primary)',
      shadow: '0 2px 6px rgba(0,0,0,0.14)',
    },
    outlined: {
      bg: 'transparent',
      fg: 'var(--md-sys-color-on-surface-variant)',
      border: '1px solid var(--md-sys-color-outline-variant)',
    },
    text: { bg: 'transparent', fg: 'var(--md-sys-color-primary)' },
  };
  const p = palette[variant];
  const r = shape === 'round' ? s.radius : Math.round(s.h * 0.28);

  return (
    <button
      type="button"
      onClick={onClick}
      className={`m3e-spring-fast a17-frost-pill ${shape === 'round' ? 'm3e-button-morph' : 'm3e-button-morph-sq'} inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 ${className}`}
      style={{
        height: s.h,
        paddingLeft: s.px,
        paddingRight: s.px,
        fontSize: s.text,
        borderRadius: r,
        backgroundColor: p.bg,
        color: p.fg,
        border: p.border,
        boxShadow: p.shadow,
        outlineColor: 'var(--md-sys-color-primary)',
        fontFamily: 'var(--font-display)',
      }}
    >
      {icon && <Icon name={icon} size={s.icon} />}
      <span>{label}</span>
    </button>
  );
};

/* ── 5. M3 Expressive Split Button ── */
export const SplitButton: React.FC<{
  label: string;
  icon?: string;
  variant?: 'filled' | 'tonal' | 'elevated';
  onClick: () => void;
  options: Array<{ id: string; label: string; icon?: string; onSelect: () => void }>;
}> = ({ label, icon, variant = 'filled', onClick, options }) => {
  const [open, setOpen] = useState(false);
  const bg =
    variant === 'filled'
      ? 'var(--md-sys-color-primary)'
      : variant === 'tonal'
      ? 'var(--md-sys-color-secondary-container)'
      : 'var(--md-sys-color-surface-container-low)';
  const fg =
    variant === 'filled'
      ? 'var(--md-sys-color-on-primary)'
      : variant === 'tonal'
      ? 'var(--md-sys-color-on-secondary-container)'
      : 'var(--md-sys-color-primary)';

  return (
    <div className="relative inline-flex items-center gap-[2px]">
      <button
        type="button"
        onClick={onClick}
        className="m3e-spring-fast a17-frost-pill inline-flex items-center gap-2 h-11 pl-5 pr-4 text-sm font-medium whitespace-nowrap cursor-pointer active:scale-[0.97]"
        style={{
          backgroundColor: bg,
          color: fg,
          borderRadius: '22px 6px 6px 22px',
          fontFamily: 'var(--font-display)',
        }}
      >
        {icon && <Icon name={icon} size={18} />}
        <span>{label}</span>
      </button>
      <button
        type="button"
        aria-expanded={open}
        aria-label={`Más opciones de ${label}`}
        onClick={() => {
          triggerHaptic('contextClick');
          setOpen((o) => !o);
        }}
        className="m3e-spring-fast a17-frost-pill inline-flex items-center justify-center h-11 w-11 cursor-pointer active:scale-[0.95]"
        style={{
          backgroundColor: bg,
          color: fg,
          borderRadius: open ? '22px' : '6px 22px 22px 6px',
        }}
      >
        <Icon
          name="keyboard_arrow_down"
          size={20}
          className="m3e-spring-fast"
          style={{ transform: open ? 'rotate(180deg)' : 'rotate(0deg)' }}
        />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div
            className="a17-glass-surface absolute right-0 top-[calc(100%+8px)] z-50 min-w-[210px] rounded-[24px] p-1.5 shadow-xl"
            role="menu"
          >
            {options.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  opt.onSelect();
                }}
                className="m3e-effects w-full flex items-center gap-3 px-3.5 py-2.5 rounded-[16px] text-sm font-medium text-left cursor-pointer hover:opacity-90"
                style={{ color: 'var(--md-sys-color-on-surface)' }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = 'var(--md-sys-color-secondary-container)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = 'transparent';
                }}
              >
                {opt.icon && <Icon name={opt.icon} size={18} />}
                <span className="whitespace-nowrap">{opt.label}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

/* ── 6. M3 Expressive Connected Button Group ── */
export function ConnectedButtonGroup<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
}: {
  options: Array<{ id: T; label: string; icon?: string }>;
  value: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
}) {
  return (
    <div role="group" aria-label={ariaLabel} className="inline-flex items-center gap-[3px] flex-wrap">
      {options.map((opt, idx) => {
        const active = opt.id === value;
        const first = idx === 0;
        const last = idx === options.length - 1;
        const radius = active
          ? '999px'
          : first
          ? '20px 8px 8px 20px'
          : last
          ? '8px 20px 20px 8px'
          : '8px';

        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            onClick={() => {
              if (opt.id !== value) {
                triggerHaptic('segmentTick');
                onChange(opt.id);
              }
            }}
            className={`m3e-spring-fast a17-frost-pill inline-flex items-center justify-center gap-1.5 font-medium whitespace-nowrap cursor-pointer active:scale-[0.96] ${
              size === 'sm' ? 'h-9 px-3.5 text-xs' : 'h-11 px-4 text-sm'
            }`}
            style={{
              backgroundColor: active
                ? 'var(--md-sys-color-primary)'
                : 'var(--md-sys-color-surface-container-highest)',
              color: active
                ? 'var(--md-sys-color-on-primary)'
                : 'var(--md-sys-color-on-surface)',
              borderRadius: radius,
              fontFamily: 'var(--font-display)',
            }}
          >
            {opt.icon && <Icon name={opt.icon} size={size === 'sm' ? 16 : 18} filled={active} />}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ── 7. M3 Expressive Slider (Standard / Centered, XS–XL thickness, stops & inset icon) ── */
export const ExpressiveSlider: React.FC<{
  label?: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  icon?: string;
  insetIcon?: string;
  showStops?: boolean;
  centered?: boolean;
  trackHeight?: number;
  hueGradient?: boolean;
  formatValue?: (val: number) => string;
  onChange: (val: number) => void;
}> = ({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  unit = '%',
  icon,
  insetIcon,
  showStops = false,
  centered = false,
  trackHeight = 16,
  hueGradient = false,
  formatValue,
  onChange,
}) => {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  const gapPx = 6;
  const handleHeight = Math.max(30, trackHeight + 12);
  const stopPositions = [0, 25, 50, 75, 100];

  const isInsideActive = (stop: number) =>
    centered ? stop >= Math.min(50, pct) && stop <= Math.max(50, pct) : stop <= pct;

  const displayValue = formatValue ? formatValue(value) : `${value}${unit}`;

  return (
    <div className="w-full space-y-1.5">
      {label && (
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="inline-flex items-center gap-2 font-medium" style={{ color: 'var(--md-sys-color-on-surface)' }}>
            {icon && <Icon name={icon} size={18} style={{ color: 'var(--md-sys-color-on-surface-variant)' }} />}
            <span>{label}</span>
          </span>
          <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
            {displayValue}
          </span>
        </div>
      )}
      <div
        className="group relative flex items-center rounded-full has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-4"
        style={{
          height: handleHeight,
          outlineColor: 'var(--md-sys-color-primary)',
        }}
      >
        {/* Visual Track Layer */}
        {hueGradient ? (
          <div
            className="w-full rounded-full relative"
            style={{
              height: trackHeight,
              background:
                'linear-gradient(90deg, #ff3b30, #ff9500, #ffcc00, #34c759, #00c7be, #007aff, #5856d6, #af52de, #ff2d55, #ff3b30)',
              boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.1)',
            }}
          />
        ) : centered ? (
          <div className="relative w-full" style={{ height: trackHeight }}>
            {/* Left track strictly before handle gap (no dark trailing fill) */}
            {pct > 0 && (
              <div
                className="absolute inset-y-0 left-0 rounded-full"
                style={{
                  width: `max(0px, calc(${pct}% - ${gapPx}px))`,
                  backgroundColor: 'var(--md-sys-color-secondary-container)',
                }}
              />
            )}
            {/* Right track strictly after handle gap (no dark trailing fill) */}
            {pct < 100 && (
              <div
                className="absolute inset-y-0 right-0 rounded-full"
                style={{
                  left: `min(100%, calc(${pct}% + ${pct > 0 ? gapPx : 0}px))`,
                  backgroundColor: 'var(--md-sys-color-secondary-container)',
                }}
              />
            )}
            {/* Subtle center 0 dB anchor tick */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[2px] h-3 rounded-full"
              style={{ backgroundColor: 'var(--md-sys-color-on-surface)', opacity: 0.28 }}
            />
            {showStops && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-between px-2">
                {stopPositions.map((stop) => {
                  const tooClose = Math.abs(stop - pct) < 3.5;
                  if (tooClose) return <span key={stop} className="w-1 h-1" />;
                  return (
                    <span
                      key={stop}
                      className="w-1 h-1 rounded-full"
                      style={{
                        backgroundColor: 'var(--md-sys-color-primary)',
                        opacity: 0.65,
                      }}
                    />
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="relative w-full" style={{ height: trackHeight }}>
            {/* Active track strictly before handle gap */}
            {pct > 0 && (
              <div
                className="absolute inset-y-0 left-0 rounded-full overflow-hidden flex items-center"
                style={{
                  width: `max(0px, calc(${pct}% - ${gapPx}px))`,
                  backgroundColor: 'var(--md-sys-color-primary)',
                }}
              />
            )}
            {/* Inactive track strictly after handle gap */}
            {pct < 100 && (
              <div
                className="absolute inset-y-0 right-0 rounded-full"
                style={{
                  left: `min(100%, calc(${pct}% + ${pct > 0 ? gapPx : 0}px))`,
                  backgroundColor: 'var(--md-sys-color-secondary-container)',
                }}
              />
            )}
            {/* Optional XL inset icon */}
            {insetIcon && trackHeight >= 28 && (
              <span
                className="m3e-effects-fast pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 inline-flex items-center z-10"
                style={{
                  color: pct > 16 ? 'var(--md-sys-color-on-primary)' : 'var(--md-sys-color-on-secondary-container)',
                }}
              >
                <Icon name={insetIcon} size={18} filled />
              </span>
            )}
            {showStops && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-between px-2">
                {stopPositions.map((stop) => {
                  const tooClose = Math.abs(stop - pct) < 3.5;
                  if (tooClose) return <span key={stop} className="w-1 h-1" />;
                  return (
                    <span
                      key={stop}
                      className="w-1 h-1 rounded-full"
                      style={{
                        backgroundColor: isInsideActive(stop)
                          ? 'var(--md-sys-color-on-primary)'
                          : 'var(--md-sys-color-primary)',
                        opacity: 0.72,
                      }}
                    />
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Custom Official M3 Expressive Vertical Pill Handle */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full group-active:scale-y-105 group-active:w-[4px]"
          style={{
            left: `clamp(4px, ${pct}%, calc(100% - 4px))`,
            width: hueGradient ? 8 : 5,
            height: handleHeight - 2,
            backgroundColor: hueGradient ? '#ffffff' : 'var(--md-sys-color-primary)',
            boxShadow: hueGradient
              ? '0 2px 8px rgba(0,0,0,0.34), 0 0 0 1.5px rgba(0,0,0,0.18)'
              : undefined,
            transitionProperty: 'width, transform',
            transitionDuration: 'var(--md-sys-motion-dur-fast)',
            transitionTimingFunction: 'var(--md-sys-motion-spring-fast-spatial)',
          }}
        />

        {/* Invisible native range input for full pointer/touch/keyboard accessibility */}
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label={label || 'Control deslizante'}
          onChange={(e) => {
            const next = Number(e.target.value);
            triggerSliderHaptic(value, next, min, max, { centered, showStops });
            onChange(next);
          }}
          className="m3e-range absolute inset-0 w-full h-full opacity-0"
        />
      </div>
    </div>
  );
};

/* ── 8. M3 Expressive Switch ── */
export const ExpressiveSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  description?: string;
}> = ({ checked, onChange, label, description }) => {
  const knob = (
    <span
      className="m3e-spring-fast relative inline-flex items-center shrink-0 w-[56px] h-[34px] rounded-full"
      style={{
        backgroundColor: checked ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-surface-container-highest)',
        border: checked ? '2px solid transparent' : '2px solid var(--md-sys-color-outline)',
      }}
    >
      <span
        className="m3e-spring-fast inline-flex items-center justify-center rounded-full"
        style={{
          width: checked ? 24 : 18,
          height: checked ? 24 : 18,
          transform: checked ? 'translateX(26px)' : 'translateX(6px)',
          backgroundColor: checked ? 'var(--md-sys-color-on-primary)' : 'var(--md-sys-color-outline)',
          color: checked ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-surface-container-highest)',
        }}
      >
        <Icon name={checked ? 'check' : 'close'} size={checked ? 16 : 12} weight={700} />
      </span>
    </span>
  );

  if (!label) {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => {
          triggerHaptic(!checked ? 'toggleOn' : 'toggleOff');
          onChange(!checked);
        }}
        className="cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 rounded-full"
        style={{ outlineColor: 'var(--md-sys-color-primary)' }}
      >
        {knob}
      </button>
    );
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => {
        triggerHaptic(!checked ? 'toggleOn' : 'toggleOff');
        onChange(!checked);
      }}
      className="w-full flex items-center justify-between gap-4 py-2 text-left cursor-pointer"
    >
      <div className="min-w-0">
        <div className="text-[15px] font-medium" style={{ color: 'var(--md-sys-color-on-surface)' }}>
          {label}
        </div>
        {description && (
          <div className="text-xs mt-0.5" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
            {description}
          </div>
        )}
      </div>
      {knob}
    </button>
  );
};

/* ── 9. Official M3 Expressive Segmented List ── */
export const SegmentedList: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <div className={`flex flex-col gap-[3px] ${className}`}>{children}</div>
);

export const SegmentedListItem: React.FC<{
  index: number;
  total: number;
  selected?: boolean;
  onClick?: () => void;
  children: React.ReactNode;
  className?: string;
}> = ({ index, total, selected = false, onClick, children, className = '' }) => {
  const isFirst = index === 0;
  const isLast = index === total - 1;
  const radius = selected
    ? '24px'
    : total === 1
    ? '24px'
    : isFirst
    ? '24px 24px 6px 6px'
    : isLast
    ? '6px 6px 24px 24px'
    : '6px';

  const baseStyle: React.CSSProperties = {
    borderRadius: radius,
    backgroundColor: selected
      ? 'var(--md-sys-color-primary-container)'
      : 'var(--md-sys-color-surface-container-low)',
    color: selected
      ? 'var(--md-sys-color-on-primary-container)'
      : 'var(--md-sys-color-on-surface)',
  };

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`m3e-spring-fast w-full text-left px-5 py-3.5 cursor-pointer active:scale-[0.99] ${className}`}
        style={baseStyle}
      >
        {children}
      </button>
    );
  }

  return (
    <div className={`m3e-spring-fast w-full px-5 py-3.5 ${className}`} style={baseStyle}>
      {children}
    </div>
  );
};

/* ── 10. Official 35-Shape Graphic / Mask ── */
export const ShapeGraphic: React.FC<{
  shapeId: string;
  size?: number;
  fill?: string;
  imageSrc?: string;
  imageAlt?: string;
  className?: string;
}> = ({ shapeId, size = 64, fill = 'var(--md-sys-color-primary-container)', imageSrc, imageAlt = '', className = '' }) => {
  const shape = M3_SHAPES.find((s) => s.id === shapeId) || M3_SHAPES[0];
  const clipId = React.useId().replace(/:/g, '');
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={className}
      role={imageSrc ? 'img' : undefined}
      aria-label={imageSrc ? imageAlt : undefined}
    >
      {imageSrc ? (
        <>
          <defs>
            <clipPath id={clipId}>
              <path d={shape.path} />
            </clipPath>
          </defs>
          <path d={shape.path} fill={fill} />
          <image href={imageSrc} width="100" height="100" preserveAspectRatio="xMidYMid slice" clipPath={`url(#${clipId})`} />
        </>
      ) : (
        <path
          d={shape.path}
          fill={fill}
          style={{ transition: 'd var(--md-sys-motion-dur-default) var(--md-sys-motion-spring-default-spatial)' }}
        />
      )}
    </svg>
  );
};
