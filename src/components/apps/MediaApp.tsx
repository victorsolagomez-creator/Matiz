import React, { useEffect, useRef, useState } from 'react';
import { Icon } from '../Icon';
import {
  ConnectedButtonGroup,
  SplitButton,
  WavyLinearProgress,
} from '../M3Primitives';
import { triggerHaptic, triggerSliderHaptic } from '../../utils/haptics';
import { audioEngine, type EqBands } from '../../utils/audioEngine';
import type { MediaTrack } from '../../data/appData';
import type { AppSeason } from '../../theme/seasonalTheme';
import { AuracastSheet } from './AuracastSheet';
import { MediaQueueView } from './MediaQueueView';
import { MediaAudioView } from './MediaAudioView';
import { SeasonalBackdrop } from '../SeasonalBackdrop';
import { NewYearCountdown } from '../NewYearCountdown';
import { HiResCornerBadge } from '../HiResCornerBadge';
import {
  Android17LockAndNotification,
  type SystemSurfaceMode,
} from '../Android17LockAndNotification';
import {
  PlayWinterCharacters,
  ToolbarWinterCampfire,
  SpeedWinterCharacter,
  WINTER_SCENE_COUNT,
  SPEED_SCENE_COUNT,
  type WinterSceneId,
  type SpeedSceneId,
} from '../PlayWinterCharacters';

export type RepeatMode = 'off' | 'all' | 'one';
type PlayerTab = 'ahora' | 'cola' | 'audio';

interface MediaAppProps {
  season?: AppSeason;
  tracks: MediaTrack[];
  trackIndex: number;
  isPlaying: boolean;
  progress: number;
  shuffleOn: boolean;
  repeatMode: RepeatMode;
  playbackRate: number;
  likedIds: string[];
  eq: EqBands;
  sleepMinTotal: number;
  sleepSecLeft: number | null;
  auracastOn: boolean;
  onToggleAuracast: (next: boolean) => void;
  isDark: boolean;
  onToggleDark: () => void;
  onSelectTrack: (idx: number) => void;
  onTogglePlay: () => void;
  onStepTrack: (dir: 1 | -1) => void;
  onSeek: (pct: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onChangeRate: (rate: number) => void;
  onToggleLike: (id: string) => void;
  onMoveTrack: (fromIdx: number, dir: -1 | 1) => void;
  onRemoveTrack: (id: string) => void;
  onAddLocalFiles: (files: FileList) => void;
  onChangeEq: (next: EqBands) => void;
  onSetSleepTimer: (minutes: number) => void;
  onOpenVolume: () => void;
}

const fmt = (sec: number) =>
  `${Math.floor(sec / 60)}:${String(Math.floor(sec) % 60).padStart(2, '0')}`;

export const MediaApp: React.FC<MediaAppProps> = ({
  season = 'normal',
  tracks,
  trackIndex,
  isPlaying,
  progress,
  shuffleOn,
  repeatMode,
  playbackRate,
  likedIds,
  eq,
  sleepMinTotal,
  sleepSecLeft,
  auracastOn,
  onToggleAuracast,
  isDark,
  onToggleDark,
  onSelectTrack,
  onTogglePlay,
  onStepTrack,
  onSeek,
  onToggleShuffle,
  onCycleRepeat,
  onChangeRate,
  onToggleLike,
  onMoveTrack,
  onRemoveTrack,
  onAddLocalFiles,
  onChangeEq,
  onSetSleepTimer,
  onOpenVolume,
}) => {
  const [tab, setTab] = useState<PlayerTab>('ahora');
  const [auracastOpen, setAuracastOpen] = useState(false);
  const [systemSurface, setSystemSurface] = useState<SystemSurfaceMode>('none');
  const [bars, setBars] = useState<number[]>(() => new Array(16).fill(0.16));
  const [frozen, setFrozen] = useState(false);
  const [fullFrozen, setFullFrozen] = useState(false);
  const [playWinterVariant, setPlayWinterVariant] = useState<WinterSceneId>(
    () => Math.floor(Math.random() * WINTER_SCENE_COUNT) as WinterSceneId
  );
  const [toolbarWinterVariant, setToolbarWinterVariant] = useState<WinterSceneId>(
    () => Math.floor(Math.random() * WINTER_SCENE_COUNT) as WinterSceneId
  );
  const [speedWinterVariant, setSpeedWinterVariant] = useState<SpeedSceneId>(
    () => Math.floor(Math.random() * SPEED_SCENE_COUNT) as SpeedSceneId
  );
  const playVariantRef = useRef<WinterSceneId>(playWinterVariant);
  const toolbarVariantRef = useRef<WinterSceneId>(toolbarWinterVariant);
  const speedVariantRef = useRef<SpeedSceneId>(speedWinterVariant);
  const idleTimerRef = useRef<number | null>(null);
  const fullFreezeTimerRef = useRef<number | null>(null);
  const lastActivityRef = useRef(0);

  const track = tracks[trackIndex] || tracks[0];
  const trackIsHiRes = Boolean(track.isHiRes);

  useEffect(() => {
    if (season === 'normal' && !trackIsHiRes) {
      setFrozen(false);
      setFullFrozen(false);
      return;
    }
    const clearTimers = () => {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
      if (fullFreezeTimerRef.current !== null) {
        window.clearTimeout(fullFreezeTimerRef.current);
        fullFreezeTimerRef.current = null;
      }
    };
    const schedule = () => {
      clearTimers();
      if (season !== 'normal') {
        idleTimerRef.current = window.setTimeout(() => setFrozen(true), 6000);
      }
      fullFreezeTimerRef.current = window.setTimeout(() => {
        const nextPlay = ((playVariantRef.current +
          1 +
          Math.floor(Math.random() * (WINTER_SCENE_COUNT - 1))) %
          WINTER_SCENE_COUNT) as WinterSceneId;
        let nextToolbar = ((toolbarVariantRef.current +
          1 +
          Math.floor(Math.random() * (WINTER_SCENE_COUNT - 1))) %
          WINTER_SCENE_COUNT) as WinterSceneId;
        if (nextToolbar === nextPlay) {
          nextToolbar = ((nextToolbar + 1) % WINTER_SCENE_COUNT) as WinterSceneId;
        }
        const nextSpeed = ((speedVariantRef.current +
          1 +
          Math.floor(Math.random() * (SPEED_SCENE_COUNT - 1))) %
          SPEED_SCENE_COUNT) as SpeedSceneId;
        playVariantRef.current = nextPlay;
        toolbarVariantRef.current = nextToolbar;
        speedVariantRef.current = nextSpeed;
        setPlayWinterVariant(nextPlay);
        setToolbarWinterVariant(nextToolbar);
        setSpeedWinterVariant(nextSpeed);
        setFullFrozen(true);
      }, 10000);
    };
    const onActivity = () => {
      const now = performance.now();
      if (now - lastActivityRef.current < 300) return;
      lastActivityRef.current = now;
      setFrozen(false);
      setFullFrozen(false);
      schedule();
    };
    schedule();
    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'pointermove',
      'touchstart',
      'keydown',
      'wheel',
    ];
    events.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }));
    return () => {
      clearTimers();
      events.forEach((ev) => window.removeEventListener(ev, onActivity));
    };
  }, [season, trackIsHiRes]);

  useEffect(() => {
    if (tab !== 'ahora' || !isPlaying) {
      setBars(new Array(16).fill(0.16));
      return;
    }
    let rafId = 0;
    const tick = () => {
      setBars(audioEngine.getSpectrumBars(16));
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [tab, isPlaying]);

  const elapsed = Math.round((progress / 100) * track.durationSec);
  const isLiked = likedIds.includes(track.id);
  const frozenClass =
    frozen && (season === 'christmas' || season === 'reyes')
      ? 'a17-season-frozen-christmas'
      : frozen && season === 'newyear'
        ? 'a17-season-frozen-newyear'
        : frozen && season === 'valentine'
          ? 'a17-season-frozen-valentine'
          : frozen && season === 'worldcup'
            ? 'a17-season-frozen-worldcup'
            : frozen && season === 'elections'
              ? 'a17-season-frozen-elections'
              : frozen && season === 'eclipse'
                ? 'a17-season-frozen-eclipse'
                : frozen && season === 'halloween'
                  ? 'a17-season-frozen-halloween'
                  : frozen && season === 'birthday'
                    ? 'a17-season-frozen-birthday'
                    : '';
  const showFestiveCrew =
    fullFrozen &&
    (season === 'christmas' ||
      season === 'newyear' ||
      season === 'reyes' ||
      season === 'valentine' ||
      season === 'worldcup' ||
      season === 'elections' ||
      season === 'eclipse' ||
      season === 'halloween' ||
      season === 'birthday');

  return (
    <div
      className={`a17-app-enter relative h-full flex flex-col overflow-hidden ${frozenClass}`}
      style={{ backgroundColor: 'var(--md-sys-color-surface)' }}
    >
      {/* Android 17 Frosted Dynamic Backdrop */}
      <img
        src={track.cover}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="m3e-effects absolute inset-0 w-full h-full object-cover opacity-20 blur-3xl scale-110 pointer-events-none"
      />
      <SeasonalBackdrop season={season} />

      {/* Official M3 Expressive Top App Bar */}
      <header className="relative z-10 px-4 sm:px-8 pt-4 pb-3 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="w-11 h-11 rounded-[16px] inline-flex items-center justify-center shrink-0"
            style={{
              backgroundColor:
                season === 'normal'
                  ? 'var(--md-sys-color-primary-container)'
                  : 'var(--md-sys-color-tertiary-container)',
              color:
                season === 'normal'
                  ? 'var(--md-sys-color-on-primary-container)'
                  : 'var(--md-sys-color-on-tertiary-container)',
            }}
            aria-hidden="true"
          >
            <Icon name="music_note" size={22} filled />
          </span>
          <div className="min-w-0">
            <h1
              className="text-xl font-bold tracking-tight truncate leading-tight"
              style={{ color: 'var(--md-sys-color-on-surface)' }}
            >
              Música
            </h1>
            <p
              className="text-xs truncate"
              style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
            >
              {auracastOn
                ? 'Transmitiendo por Auracast'
                : track.isLocal
                  ? 'Archivo local'
                  : isPlaying
                    ? 'Reproduciendo ahora'
                    : 'En pausa'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('contextClick');
              setAuracastOpen(true);
            }}
            aria-label="Compartir audio Auracast"
            className="m3e-spring-fast m3e-button-morph a17-frost-pill h-10 px-4 rounded-full inline-flex items-center gap-2 text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: auracastOn
                ? 'var(--md-sys-color-primary)'
                : 'var(--a17-panel-bg)',
              color: auracastOn
                ? 'var(--md-sys-color-on-primary)'
                : 'var(--md-sys-color-on-surface)',
              border: auracastOn ? '1px solid transparent' : '1px solid var(--a17-hairline)',
            }}
          >
            <Icon name="podcasts" size={18} filled={auracastOn} />
            <span className="hidden sm:inline">Auracast</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('segmentTick');
              setSystemSurface('notifications');
            }}
            aria-label="Notificación multimedia"
            className="m3e-spring-fast m3e-button-morph a17-frost-pill w-10 h-10 rounded-full inline-flex items-center justify-center cursor-pointer a17-glass-surface"
            style={{ color: 'var(--md-sys-color-on-surface)' }}
          >
            <Icon name="notifications" size={20} />
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('segmentTick');
              setSystemSurface('lockscreen');
            }}
            aria-label="Pantalla de bloqueo"
            className="m3e-spring-fast m3e-button-morph a17-frost-pill w-10 h-10 rounded-full inline-flex items-center justify-center cursor-pointer a17-glass-surface"
            style={{ color: 'var(--md-sys-color-on-surface)' }}
          >
            <Icon name="lock" size={20} />
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(!isDark ? 'toggleOn' : 'toggleOff');
              onToggleDark();
            }}
            aria-label={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
            className="m3e-spring-fast m3e-button-morph a17-frost-pill w-10 h-10 rounded-full inline-flex items-center justify-center cursor-pointer a17-glass-surface"
            style={{ color: 'var(--md-sys-color-on-surface)' }}
          >
            <Icon name={isDark ? 'light_mode' : 'dark_mode'} size={20} />
          </button>
        </div>
      </header>

      {/* Official M3 Expressive Connected Button Group Switcher */}
      <div className="relative z-10 px-4 sm:px-8 pb-2 flex justify-center shrink-0">
        <ConnectedButtonGroup
          ariaLabel="Secciones del reproductor"
          size="sm"
          value={tab}
          onChange={setTab}
          options={[
            { id: 'ahora', label: 'Ahora', icon: 'play_circle' },
            { id: 'cola', label: `Cola (${tracks.length})`, icon: 'queue_music' },
            { id: 'audio', label: 'Audio', icon: 'graphic_eq' },
          ]}
        />
      </div>

      {/* Automatic Nochevieja 30-min / 12-grape countdown (Dec 31 23:30 – Jan 1 00:02) */}
      <NewYearCountdown season={season} />

      {/* Main Content with Official M3E Transition */}
      <main className="relative z-10 flex-1 overflow-y-auto a17-scroll px-4 sm:px-8 pb-8">
        {tab === 'ahora' && (
          <div
            key="ahora"
            className="a17-shade-enter max-w-[940px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center py-4 sm:py-8"
          >
            {/* Album Art (Official M3E Shape Corner XL / 28px) + Live Bars */}
            <div className="lg:col-span-6 flex flex-col items-center justify-center gap-5">
              <div className="relative w-[280px] sm:w-[340px] aspect-square">
                <img
                  src={track.cover}
                  alt={track.title}
                  referrerPolicy="no-referrer"
                  className="m3e-spring-spatial w-full h-full object-cover shadow-xl"
                  style={{
                    borderRadius: 'var(--md-sys-shape-corner-xl)',
                    border:
                      season === 'normal'
                        ? '1px solid var(--a17-hairline)'
                        : '1.5px solid color-mix(in srgb, var(--md-sys-color-primary) 42%, transparent)',
                    boxShadow:
                      season === 'normal'
                        ? undefined
                        : '0 16px 38px -12px color-mix(in srgb, var(--md-sys-color-primary) 34%, transparent)',
                  }}
                />
                <HiResCornerBadge active={trackIsHiRes} idle={fullFrozen} />
              </div>
              <div className="h-7 flex items-end justify-center gap-1.5" aria-hidden="true">
                {bars.map((v, i) => (
                  <span
                    key={i}
                    className="w-1.5 rounded-full"
                    style={{
                      height: `${Math.round(Math.max(20, v * 100))}%`,
                      backgroundColor: isPlaying
                        ? i % 3 === 0
                          ? 'var(--md-sys-color-primary)'
                          : season === 'normal'
                            ? 'var(--md-sys-color-secondary)'
                            : 'var(--md-sys-color-tertiary)'
                        : 'var(--md-sys-color-outline-variant)',
                      opacity: isPlaying ? 0.92 : 0.45,
                      transition: isPlaying
                        ? 'none'
                        : 'height var(--md-sys-motion-dur-fast-effects) var(--md-sys-motion-spring-fast-effects), opacity var(--md-sys-motion-dur-fast-effects) var(--md-sys-motion-spring-fast-effects)',
                    }}
                  />
                ))}
              </div>
            </div>

            {/* Metadata, Official Wavy Scrubber, Connected Transport & Floating Toolbar */}
            <div className="lg:col-span-6 space-y-6">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 space-y-1">
                  <h2
                    className="text-3xl sm:text-4xl font-bold tracking-tight truncate"
                    style={{ color: 'var(--md-sys-color-on-surface)' }}
                  >
                    {track.title}
                  </h2>
                  <p
                    className="text-base truncate"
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
                  className="m3e-spring-fast m3e-button-morph a17-frost-pill w-12 h-12 rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer"
                  style={{
                    backgroundColor: isLiked
                      ? 'var(--md-sys-color-primary-container)'
                      : 'var(--md-sys-color-surface-container-high)',
                    color: isLiked
                      ? 'var(--md-sys-color-primary)'
                      : 'var(--md-sys-color-on-surface-variant)',
                  }}
                >
                  <Icon name="favorite" size={24} filled={isLiked} />
                </button>
              </div>

              {/* Official M3E / Android 17 Wavy Linear Progress Scrubber */}
              <div className="space-y-2">
                <div
                  className="relative flex items-center h-8 rounded-full has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-4"
                  style={{ outlineColor: 'var(--md-sys-color-primary)' }}
                >
                  <WavyLinearProgress
                    value={progress}
                    animated={isPlaying}
                    height={16}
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
                    className="m3e-range absolute inset-0 w-full h-full opacity-0"
                  />
                </div>
                <div
                  className="flex items-center justify-between text-xs font-mono tabular-nums"
                  style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                >
                  <span>{fmt(elapsed)}</span>
                  <span>{fmt(track.durationSec)}</span>
                </div>
              </div>

              {/* Official M3E Transport Controls */}
              <div className="flex items-center justify-between sm:justify-start gap-3">
                <button
                  type="button"
                  aria-label="Reproducción aleatoria"
                  aria-pressed={shuffleOn}
                  onClick={() => {
                    triggerHaptic(shuffleOn ? 'toggleOff' : 'toggleOn');
                    onToggleShuffle();
                  }}
                  className="m3e-spring-fast m3e-button-morph a17-frost-pill w-12 h-12 inline-flex items-center justify-center cursor-pointer"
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
                  <Icon name="shuffle" size={22} />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('virtualKey');
                    onStepTrack(-1);
                  }}
                  aria-label="Pista anterior"
                  className="m3e-spring-fast m3e-button-morph a17-frost-pill w-14 h-14 rounded-full inline-flex items-center justify-center cursor-pointer"
                  style={{
                    backgroundColor: 'var(--md-sys-color-secondary-container)',
                    color: 'var(--md-sys-color-on-secondary-container)',
                  }}
                >
                  <Icon name="skip_previous" size={28} filled />
                </button>

                <div className="relative inline-flex items-center justify-center shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('virtualKey');
                      onTogglePlay();
                    }}
                    aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
                    className={`m3e-spring-spatial a17-frost-pill w-20 h-20 inline-flex items-center justify-center cursor-pointer shadow-md ${
                      isPlaying ? 'm3e-button-morph-sq' : 'm3e-button-morph'
                    }`}
                    style={{
                      backgroundColor: 'var(--md-sys-color-primary)',
                      color: 'var(--md-sys-color-on-primary)',
                      borderRadius: isPlaying
                        ? 'var(--md-sys-shape-corner-xl)'
                        : 'var(--md-sys-shape-corner-full)',
                    }}
                  >
                    <Icon name={isPlaying ? 'pause' : 'play_arrow'} size={36} filled />
                  </button>
                  <PlayWinterCharacters
                    active={showFestiveCrew}
                    variant={playWinterVariant}
                    season={season}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('virtualKey');
                    onStepTrack(1);
                  }}
                  aria-label="Siguiente pista"
                  className="m3e-spring-fast m3e-button-morph a17-frost-pill w-14 h-14 rounded-full inline-flex items-center justify-center cursor-pointer"
                  style={{
                    backgroundColor: 'var(--md-sys-color-secondary-container)',
                    color: 'var(--md-sys-color-on-secondary-container)',
                  }}
                >
                  <Icon name="skip_next" size={28} filled />
                </button>

                <button
                  type="button"
                  aria-label={`Repetir: ${repeatMode === 'off' ? 'desactivado' : repeatMode === 'all' ? 'lista' : 'una pista'}`}
                  onClick={() => {
                    triggerHaptic('segmentTick');
                    onCycleRepeat();
                  }}
                  className="m3e-spring-fast m3e-button-morph a17-frost-pill w-12 h-12 inline-flex items-center justify-center cursor-pointer"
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
                  <Icon name={repeatMode === 'one' ? 'repeat_one' : 'repeat'} size={22} />
                </button>
              </div>

              {/* Official M3E SplitButton + Floating Toolbar */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <div className="relative inline-flex items-center justify-center shrink-0">
                  <SplitButton
                    label={`${playbackRate.toFixed(playbackRate === 1 || playbackRate === 2 ? 0 : 2)}×`}
                    icon="speed"
                    variant="tonal"
                    onClick={() => {
                      const next = playbackRate >= 2 ? 1 : Number((playbackRate + 0.25).toFixed(2));
                      onChangeRate(next);
                    }}
                    options={[0.75, 1, 1.25, 1.5, 2].map((rate) => ({
                      id: String(rate),
                      label: `${rate}×`,
                      icon: playbackRate === rate ? 'check' : 'schedule',
                      onSelect: () => onChangeRate(rate),
                    }))}
                  />
                  <SpeedWinterCharacter
                    active={showFestiveCrew}
                    variant={speedWinterVariant}
                    playbackRate={playbackRate}
                    season={season}
                  />
                </div>

                <div className="relative inline-flex items-center justify-center shrink-0">
                  <div
                    className="a17-frost-pill inline-flex items-center gap-1 px-2 h-16 rounded-full shadow-sm"
                    style={{
                      backgroundColor: 'var(--md-sys-color-surface-container-highest)',
                      border:
                        season === 'normal'
                          ? '1px solid var(--a17-hairline)'
                          : '1px solid color-mix(in srgb, var(--md-sys-color-primary) 38%, transparent)',
                      boxShadow:
                        season === 'normal'
                          ? undefined
                          : '0 0 0 1px color-mix(in srgb, var(--md-sys-color-tertiary) 18%, transparent), 0 6px 18px -6px color-mix(in srgb, var(--md-sys-color-primary) 26%, transparent)',
                    }}
                  >
                    <button
                      type="button"
                      aria-label="Abrir volumen"
                      onClick={() => {
                        triggerHaptic('contextClick');
                        onOpenVolume();
                      }}
                      className="m3e-effects-fast w-11 h-11 rounded-full inline-flex items-center justify-center cursor-pointer"
                      style={{ color: 'var(--md-sys-color-on-surface)' }}
                    >
                      <Icon name="volume_up" size={22} />
                    </button>
                    <button
                      type="button"
                      aria-label="Abrir ecualizador y letra"
                      onClick={() => {
                        triggerHaptic('segmentTick');
                        setTab('audio');
                      }}
                      className="m3e-effects-fast w-11 h-11 rounded-full inline-flex items-center justify-center cursor-pointer"
                      style={{ color: 'var(--md-sys-color-on-surface)' }}
                    >
                      <Icon name="graphic_eq" size={22} />
                    </button>
                    <button
                      type="button"
                      aria-label="Abrir cola de reproducción"
                      onClick={() => {
                        triggerHaptic('segmentTick');
                        setTab('cola');
                      }}
                      className="m3e-effects-fast w-11 h-11 rounded-full inline-flex items-center justify-center cursor-pointer"
                      style={{ color: 'var(--md-sys-color-on-surface)' }}
                    >
                      <Icon name="queue_music" size={22} />
                    </button>
                  </div>
                  <ToolbarWinterCampfire
                    active={showFestiveCrew}
                    variant={toolbarWinterVariant}
                    season={season}
                  />
                </div>

                {sleepSecLeft !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('segmentTick');
                      setTab('audio');
                    }}
                    className="m3e-spring-fast h-10 px-4 rounded-full inline-flex items-center gap-1.5 text-xs font-mono font-semibold tabular-nums cursor-pointer"
                    style={{
                      backgroundColor: 'var(--md-sys-color-tertiary-container)',
                      color: 'var(--md-sys-color-on-tertiary-container)',
                    }}
                  >
                    <Icon name="bedtime" size={16} />
                    <span>{fmt(sleepSecLeft)}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'cola' && (
          <div key="cola" className="a17-shade-enter">
            <MediaQueueView
              season={season}
              tracks={tracks}
              trackIndex={trackIndex}
              isPlaying={isPlaying}
              likedIds={likedIds}
              onToggleLike={onToggleLike}
              onSelectTrack={(idx) => {
                onSelectTrack(idx);
                setTab('ahora');
              }}
              onMoveTrack={onMoveTrack}
              onRemoveTrack={onRemoveTrack}
              onAddLocalFiles={onAddLocalFiles}
            />
          </div>
        )}

        {tab === 'audio' && (
          <div key="audio" className="a17-shade-enter">
            <MediaAudioView
              season={season}
              track={track}
              progress={progress}
              isPlaying={isPlaying}
              eq={eq}
              onChangeEq={onChangeEq}
              sleepMinTotal={sleepMinTotal}
              sleepSecLeft={sleepSecLeft}
              onSetSleepTimer={onSetSleepTimer}
              onSeek={onSeek}
            />
          </div>
        )}
      </main>

      <AuracastSheet
        open={auracastOpen}
        onClose={() => setAuracastOpen(false)}
        trackTitle={track.title}
        auracastOn={auracastOn}
        onToggleAuracast={onToggleAuracast}
      />

      <Android17LockAndNotification
        mode={systemSurface}
        onChangeMode={setSystemSurface}
        track={track}
        isPlaying={isPlaying}
        progress={progress}
        shuffleOn={shuffleOn}
        repeatMode={repeatMode}
        isLiked={isLiked}
        auracastOn={auracastOn}
        onTogglePlay={onTogglePlay}
        onStepTrack={onStepTrack}
        onSeek={onSeek}
        onToggleShuffle={onToggleShuffle}
        onCycleRepeat={onCycleRepeat}
        onToggleLike={onToggleLike}
      />
    </div>
  );
};
