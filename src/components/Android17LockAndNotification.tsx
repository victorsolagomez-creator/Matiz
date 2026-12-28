import React, { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { WavyLinearProgress } from './M3Primitives';
import { triggerHaptic, triggerSliderHaptic } from '../utils/haptics';
import type { MediaTrack } from '../data/appData';
import type { RepeatMode } from './apps/MediaApp';

export type SystemSurfaceMode = 'none' | 'notifications' | 'lockscreen';

interface Android17LockAndNotificationProps {
  mode: SystemSurfaceMode;
  onChangeMode: (next: SystemSurfaceMode) => void;
  track: MediaTrack;
  isPlaying: boolean;
  progress: number;
  shuffleOn: boolean;
  repeatMode: RepeatMode;
  isLiked: boolean;
  auracastOn: boolean;
  onTogglePlay: () => void;
  onStepTrack: (dir: 1 | -1) => void;
  onSeek: (pct: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleLike: (id: string) => void;
}

const fmt = (sec: number) =>
  `${Math.floor(sec / 60)}:${String(Math.floor(sec) % 60).padStart(2, '0')}`;

const formatClock = (date: Date) => ({
  hours: String(date.getHours()).padStart(2, '0'),
  minutes: String(date.getMinutes()).padStart(2, '0'),
  dateLabel: date.toLocaleDateString('es-ES', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }),
});

export const Android17LockAndNotification: React.FC<Android17LockAndNotificationProps> = ({
  mode,
  onChangeMode,
  track,
  isPlaying,
  progress,
  shuffleOn,
  repeatMode,
  isLiked,
  auracastOn,
  onTogglePlay,
  onStepTrack,
  onSeek,
  onToggleShuffle,
  onCycleRepeat,
  onToggleLike,
}) => {
  const [now, setNow] = useState(() => new Date());
  const touchStartYRef = useRef<number | null>(null);

  useEffect(() => {
    if (mode === 'none') return;
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [mode]);

  useEffect(() => {
    if (mode === 'none') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        triggerHaptic('contextClick');
        onChangeMode('none');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, onChangeMode]);

  if (mode === 'none') return null;

  const { hours, minutes, dateLabel } = formatClock(now);
  const elapsed = Math.round((progress / 100) * Math.max(1, track.durationSec || 180));

  const renderMediaCard = (variant: 'shade' | 'lock') => (
    <div
      className="relative overflow-hidden rounded-[32px] p-5 sm:p-6 shadow-2xl"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--md-sys-color-surface-container-low) 78%, transparent)',
        backdropFilter: 'blur(calc(var(--a17-blur-px) * 1.35)) saturate(165%)',
        WebkitBackdropFilter: 'blur(calc(var(--a17-blur-px) * 1.35)) saturate(165%)',
        border: '1px solid var(--a17-hairline)',
      }}
    >
      {/* Dynamic album color tint inside the Android 17 notification card */}
      <img
        src={track.cover}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover opacity-20 blur-2xl scale-125 pointer-events-none"
      />

      <div className="relative z-10 space-y-4">
        {/* Card header: app badge + output chip */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-7 h-7 rounded-[10px] inline-flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--md-sys-color-primary-container)',
                color: 'var(--md-sys-color-on-primary-container)',
              }}
              aria-hidden="true"
            >
              <Icon name="music_note" size={16} filled />
            </span>
            <span
              className="text-xs font-semibold tracking-tight truncate"
              style={{ color: 'var(--md-sys-color-on-surface)' }}
            >
              Matiz
            </span>
          </div>

          <span
            className="h-7 px-3 rounded-full inline-flex items-center gap-1.5 text-[11px] font-semibold shrink-0"
            style={{
              backgroundColor: auracastOn
                ? 'var(--md-sys-color-primary)'
                : 'color-mix(in srgb, var(--md-sys-color-surface-container-highest) 88%, transparent)',
              color: auracastOn
                ? 'var(--md-sys-color-on-primary)'
                : 'var(--md-sys-color-on-surface)',
            }}
          >
            <Icon name={auracastOn ? 'podcasts' : 'speaker'} size={14} filled={auracastOn} />
            <span>{auracastOn ? 'Auracast' : 'Este dispositivo'}</span>
          </span>
        </div>

        {/* Track info + compact cover (shade only; lockscreen shows hero cover above) */}
        <div className="flex items-center gap-3.5">
          {variant === 'shade' && (
            <img
              src={track.cover}
              alt={track.title}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-[18px] object-cover shrink-0 shadow-md"
              style={{ border: '1px solid var(--a17-hairline)' }}
            />
          )}
          <div className="min-w-0 flex-1">
            <h3
              className={`${variant === 'lock' ? 'text-xl sm:text-2xl' : 'text-lg'} font-bold tracking-tight truncate leading-tight`}
              style={{ color: 'var(--md-sys-color-on-surface)' }}
            >
              {track.title}
            </h3>
            <p
              className="text-xs sm:text-sm truncate mt-0.5"
              style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
            >
              {track.artist} · {track.album}
            </p>
          </div>
          <button
            type="button"
            aria-label={isLiked ? 'Quitar de favoritas' : 'Añadir a favoritas'}
            aria-pressed={isLiked}
            onClick={() => onToggleLike(track.id)}
            className="m3e-spring-fast m3e-button-morph w-11 h-11 rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer"
            style={{
              backgroundColor: isLiked
                ? 'var(--md-sys-color-primary-container)'
                : 'color-mix(in srgb, var(--md-sys-color-surface-container-highest) 78%, transparent)',
              color: isLiked
                ? 'var(--md-sys-color-primary)'
                : 'var(--md-sys-color-on-surface-variant)',
            }}
          >
            <Icon name="favorite" size={20} filled={isLiked} />
          </button>
        </div>

        {/* Official Android 17 / Material 3 Expressive Wavy Scrubber */}
        <div className="space-y-1.5">
          <div
            className="relative flex items-center h-7 rounded-full has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2"
            style={{ outlineColor: 'var(--md-sys-color-primary)' }}
          >
            <WavyLinearProgress
              value={progress}
              animated={isPlaying}
              height={14}
              showThumb
              flattenWhenPaused
            />
            <input
              type="range"
              min={0}
              max={100}
              step={0.1}
              value={progress}
              aria-label="Posición de reproducción"
              onChange={(e) => {
                const next = Number(e.target.value);
                triggerSliderHaptic(progress, next, 0, 100);
                onSeek(next);
              }}
              className="m3e-range absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
          </div>
          <div
            className="flex items-center justify-between text-[11px] font-mono tabular-nums"
            style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
          >
            <span>{fmt(elapsed)}</span>
            <span>{fmt(track.durationSec)}</span>
          </div>
        </div>

        {/* M3 Expressive Transport Controls */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            aria-label="Reproducción aleatoria"
            aria-pressed={shuffleOn}
            onClick={() => {
              triggerHaptic(shuffleOn ? 'toggleOff' : 'toggleOn');
              onToggleShuffle();
            }}
            className="m3e-spring-fast m3e-button-morph w-11 h-11 inline-flex items-center justify-center cursor-pointer"
            style={{
              borderRadius: shuffleOn
                ? 'var(--md-sys-shape-corner-md)'
                : 'var(--md-sys-shape-corner-full)',
              backgroundColor: shuffleOn
                ? 'var(--md-sys-color-primary-container)'
                : 'transparent',
              color: shuffleOn
                ? 'var(--md-sys-color-on-primary-container)'
                : 'var(--md-sys-color-on-surface-variant)',
            }}
          >
            <Icon name="shuffle" size={20} />
          </button>

          <button
            type="button"
            aria-label="Pista anterior"
            onClick={() => {
              triggerHaptic('virtualKey');
              onStepTrack(-1);
            }}
            className="m3e-spring-fast m3e-button-morph w-12 h-12 rounded-full inline-flex items-center justify-center cursor-pointer"
            style={{
              backgroundColor: 'var(--md-sys-color-secondary-container)',
              color: 'var(--md-sys-color-on-secondary-container)',
            }}
          >
            <Icon name="skip_previous" size={24} filled />
          </button>

          <button
            type="button"
            aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
            onClick={() => {
              triggerHaptic('virtualKey');
              onTogglePlay();
            }}
            className={`m3e-spring-spatial ${
              variant === 'lock' ? 'w-16 h-16' : 'w-14 h-14'
            } inline-flex items-center justify-center cursor-pointer shadow-lg ${
              isPlaying ? 'm3e-button-morph-sq' : 'm3e-button-morph'
            }`}
            style={{
              backgroundColor: 'var(--md-sys-color-primary)',
              color: 'var(--md-sys-color-on-primary)',
              borderRadius: isPlaying
                ? variant === 'lock'
                  ? 'var(--md-sys-shape-corner-lg-inc)'
                  : 'var(--md-sys-shape-corner-lg)'
                : 'var(--md-sys-shape-corner-full)',
            }}
          >
            <Icon name={isPlaying ? 'pause' : 'play_arrow'} size={variant === 'lock' ? 32 : 28} filled />
          </button>

          <button
            type="button"
            aria-label="Siguiente pista"
            onClick={() => {
              triggerHaptic('virtualKey');
              onStepTrack(1);
            }}
            className="m3e-spring-fast m3e-button-morph w-12 h-12 rounded-full inline-flex items-center justify-center cursor-pointer"
            style={{
              backgroundColor: 'var(--md-sys-color-secondary-container)',
              color: 'var(--md-sys-color-on-secondary-container)',
            }}
          >
            <Icon name="skip_next" size={24} filled />
          </button>

          <button
            type="button"
            aria-label={`Repetir: ${repeatMode === 'off' ? 'desactivado' : repeatMode === 'all' ? 'lista' : 'una pista'}`}
            onClick={() => {
              triggerHaptic('segmentTick');
              onCycleRepeat();
            }}
            className="m3e-spring-fast m3e-button-morph w-11 h-11 inline-flex items-center justify-center cursor-pointer"
            style={{
              borderRadius:
                repeatMode !== 'off'
                  ? 'var(--md-sys-shape-corner-md)'
                  : 'var(--md-sys-shape-corner-full)',
              backgroundColor:
                repeatMode !== 'off'
                  ? 'var(--md-sys-color-primary-container)'
                  : 'transparent',
              color:
                repeatMode !== 'off'
                  ? 'var(--md-sys-color-on-primary-container)'
                  : 'var(--md-sys-color-on-surface-variant)',
            }}
          >
            <Icon name={repeatMode === 'one' ? 'repeat_one' : 'repeat'} size={20} />
          </button>
        </div>
      </div>
    </div>
  );

  if (mode === 'notifications') {
    return (
      <div
        className="fixed inset-0 z-50 flex flex-col items-center justify-start px-4 pt-6 pb-8 overflow-y-auto a17-scroll"
        role="dialog"
        aria-modal="true"
        aria-label="Notificación multimedia Android 17"
      >
        {/* Frosted Android 17 shade backdrop */}
        <button
          type="button"
          aria-label="Cerrar notificaciones"
          onClick={() => {
            triggerHaptic('contextClick');
            onChangeMode('none');
          }}
          className="fixed inset-0 w-full h-full cursor-default"
          style={{
            backgroundColor: 'rgba(0,0,0,0.28)',
            backdropFilter: 'blur(calc(var(--a17-blur-px) * 1.1)) saturate(145%)',
            WebkitBackdropFilter: 'blur(calc(var(--a17-blur-px) * 1.1)) saturate(145%)',
          }}
        />

        <div className="a17-shade-enter relative z-10 w-full max-w-[420px] space-y-4">
          {/* Minimal Android 17 Shade header */}
          <div className="flex items-center justify-between px-2">
            <div className="flex items-baseline gap-2.5">
              <span
                className="text-base font-bold font-mono tabular-nums"
                style={{ color: 'var(--md-sys-color-on-surface)' }}
              >
                {hours}:{minutes}
              </span>
              <span
                className="text-xs capitalize"
                style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
              >
                {dateLabel}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('contextClick');
                onChangeMode('none');
              }}
              aria-label="Cerrar"
              className="m3e-spring-fast m3e-button-morph w-9 h-9 rounded-full inline-flex items-center justify-center cursor-pointer a17-glass-surface"
              style={{ color: 'var(--md-sys-color-on-surface)' }}
            >
              <Icon name="close" size={18} />
            </button>
          </div>

          {renderMediaCard('shade')}

          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('segmentTick');
                onChangeMode('lockscreen');
              }}
              className="m3e-spring-fast m3e-button-morph h-10 px-4 rounded-full inline-flex items-center gap-2 text-xs font-semibold cursor-pointer a17-glass-surface"
              style={{ color: 'var(--md-sys-color-on-surface)' }}
            >
              <Icon name="lock" size={16} />
              <span>Pantalla de bloqueo</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-between overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Pantalla de bloqueo Android 17"
      onTouchStart={(e) => {
        touchStartYRef.current = e.touches[0]?.clientY ?? null;
      }}
      onTouchEnd={(e) => {
        const startY = touchStartYRef.current;
        touchStartYRef.current = null;
        if (startY === null) return;
        const endY = e.changedTouches[0]?.clientY ?? startY;
        if (startY - endY > 72) {
          triggerHaptic('contextClick');
          onChangeMode('none');
        }
      }}
      style={{ backgroundColor: '#0f1014' }}
    >
      {/* Full-bleed blurred album artwork canvas (classic lockscreen player) */}
      <img
        src={track.cover}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="m3e-effects absolute inset-0 w-full h-full object-cover blur-3xl scale-125 pointer-events-none"
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(180deg, rgba(12,12,16,0.50) 0%, rgba(12,12,16,0.34) 48%, rgba(12,12,16,0.68) 100%)',
        }}
      />

      {/* Minimal top-right controls to peek notification or unlock */}
      <div className="relative z-10 flex items-center justify-end gap-2 px-5 pt-4 shrink-0">
        <button
          type="button"
          onClick={() => {
            triggerHaptic('segmentTick');
            onChangeMode('notifications');
          }}
          aria-label="Ver notificación"
          className="m3e-spring-fast m3e-button-morph w-9 h-9 rounded-full inline-flex items-center justify-center cursor-pointer"
          style={{
            backgroundColor: 'rgba(255,255,255,0.14)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            border: '1px solid rgba(255,255,255,0.18)',
            color: '#ffffff',
          }}
        >
          <Icon name="notifications" size={18} />
        </button>
        <button
          type="button"
          onClick={() => {
            triggerHaptic('contextClick');
            onChangeMode('none');
          }}
          aria-label="Desbloquear"
          className="m3e-spring-fast m3e-button-morph w-9 h-9 rounded-full inline-flex items-center justify-center cursor-pointer"
          style={{
            backgroundColor: 'rgba(255,255,255,0.14)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            border: '1px solid rgba(255,255,255,0.18)',
            color: '#ffffff',
          }}
        >
          <Icon name="lock_open" size={18} />
        </button>
      </div>

      {/* Main Centered Lockscreen Layout */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 py-2 min-h-0">
        {/* Android 17 Expressive Clock + Date */}
        <div className="text-center select-none" aria-label={`Hora ${hours}:${minutes}`}>
          <div
            className="text-6xl sm:text-7xl font-light tracking-tight tabular-nums leading-none"
            style={{
              fontFamily: 'var(--font-display)',
              fontVariationSettings: "'ROND' 75, 'wght' 340",
              color: '#ffffff',
            }}
          >
            {hours}:{minutes}
          </div>
          <p
            className="mt-2 text-sm sm:text-base font-medium tracking-wide"
            style={{ color: 'rgba(255,255,255,0.82)' }}
          >
            {dateLabel}
          </p>
        </div>

        {/* Clean Hairline Divider */}
        <div
          className="w-full max-w-[300px] h-px my-5 sm:my-6 shrink-0"
          style={{ backgroundColor: 'rgba(255,255,255,0.28)' }}
          aria-hidden="true"
        />

        {/* Track Title & Artist */}
        <div className="text-center max-w-[320px] space-y-1 mb-6 sm:mb-8">
          <h3
            className="text-xl sm:text-2xl font-medium tracking-tight truncate"
            style={{ fontFamily: 'var(--font-display)', color: '#ffffff' }}
          >
            {track.title}
          </h3>
          <p
            className="text-sm sm:text-base truncate"
            style={{ color: 'rgba(255,255,255,0.78)' }}
          >
            {track.artist}
          </p>
        </div>

        {/* Prev  —  Circular Album Cover with centered Play/Pause  —  Next */}
        <div className="flex items-center justify-center gap-5 sm:gap-9 w-full max-w-[420px]">
          <button
            type="button"
            aria-label="Pista anterior"
            onClick={() => {
              triggerHaptic('virtualKey');
              onStepTrack(-1);
            }}
            className="m3e-spring-fast m3e-button-morph w-12 h-12 rounded-full inline-flex items-center justify-center cursor-pointer shrink-0"
            style={{
              backgroundColor: 'rgba(255,255,255,0.12)',
              color: '#ffffff',
            }}
          >
            <Icon name="skip_previous" size={30} filled />
          </button>

          <button
            type="button"
            aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
            onClick={() => {
              triggerHaptic('virtualKey');
              onTogglePlay();
            }}
            className={`m3e-spring-spatial relative w-[196px] sm:w-[228px] aspect-square rounded-full overflow-hidden shrink-0 cursor-pointer shadow-2xl group ${
              isPlaying ? 'scale-100' : 'scale-[0.95]'
            }`}
            style={{
              border: '1.5px solid rgba(255,255,255,0.22)',
              boxShadow: '0 24px 56px -14px rgba(0,0,0,0.65)',
            }}
          >
            <img
              src={track.cover}
              alt={track.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <span
              className="absolute inset-0 transition-opacity duration-200"
              style={{ backgroundColor: isPlaying ? 'rgba(0,0,0,0.18)' : 'rgba(0,0,0,0.34)' }}
              aria-hidden="true"
            />
            <span
              className="m3e-spring-spatial absolute inset-0 m-auto w-16 h-16 inline-flex items-center justify-center shadow-lg"
              style={{
                borderRadius: isPlaying
                  ? 'var(--md-sys-shape-corner-lg)'
                  : 'var(--md-sys-shape-corner-full)',
                backgroundColor: 'color-mix(in srgb, var(--md-sys-color-primary) 26%, rgba(0,0,0,0.42))',
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
                border: '1px solid rgba(255,255,255,0.28)',
                color: '#ffffff',
              }}
            >
              <Icon name={isPlaying ? 'pause' : 'play_arrow'} size={36} filled />
            </span>
          </button>

          <button
            type="button"
            aria-label="Siguiente pista"
            onClick={() => {
              triggerHaptic('virtualKey');
              onStepTrack(1);
            }}
            className="m3e-spring-fast m3e-button-morph w-12 h-12 rounded-full inline-flex items-center justify-center cursor-pointer shrink-0"
            style={{
              backgroundColor: 'rgba(255,255,255,0.12)',
              color: '#ffffff',
            }}
          >
            <Icon name="skip_next" size={30} filled />
          </button>
        </div>

        {/* Sleek Frameless Android 17 / Material 3 Expressive Wavy Scrubber */}
        <div className="w-full max-w-[290px] mt-7 sm:mt-8 space-y-1.5">
          <div className="relative flex items-center h-6">
            <WavyLinearProgress
              value={progress}
              animated={isPlaying}
              height={12}
              activeColor="var(--md-sys-color-primary-fixed-dim)"
              trackColor="rgba(255,255,255,0.26)"
              showThumb
              flattenWhenPaused
            />
            <input
              type="range"
              min={0}
              max={100}
              step={0.1}
              value={progress}
              aria-label="Posición de reproducción"
              onChange={(e) => {
                const next = Number(e.target.value);
                triggerSliderHaptic(progress, next, 0, 100);
                onSeek(next);
              }}
              className="m3e-range absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
          </div>
          <div
            className="flex items-center justify-between text-[11px] font-mono tabular-nums"
            style={{ color: 'rgba(255,255,255,0.72)' }}
          >
            <span>{fmt(elapsed)}</span>
            <span>{fmt(track.durationSec)}</span>
          </div>
        </div>
      </div>

      {/* Bottom Unlock Affordance */}
      <div className="relative z-10 flex flex-col items-center pb-5 pt-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            triggerHaptic('contextClick');
            onChangeMode('none');
          }}
          className="m3e-spring-fast m3e-button-morph flex flex-col items-center gap-2.5 px-6 py-2 rounded-full cursor-pointer"
          style={{ color: 'rgba(255,255,255,0.9)' }}
        >
          <span className="text-sm font-medium tracking-tight">Deslizar para desbloquear</span>
          <span
            className="block w-10 h-1 rounded-full"
            style={{ backgroundColor: 'rgba(255,255,255,0.68)' }}
            aria-hidden="true"
          />
        </button>
      </div>
    </div>
  );
};
