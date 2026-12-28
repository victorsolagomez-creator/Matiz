import React, { useEffect, useState } from 'react';
import { Icon } from '../Icon';
import {
  ConnectedButtonGroup,
  ExpressiveSlider,
  WavyCircularProgress,
} from '../M3Primitives';
import { triggerHaptic } from '../../utils/haptics';
import { audioEngine, EQ_PRESETS, type EqBands } from '../../utils/audioEngine';
import type { MediaTrack } from '../../data/appData';
import type { AppSeason } from '../../theme/seasonalTheme';

type EqPresetId = 'plano' | 'graves' | 'vocal' | 'estudio' | 'custom';

interface MediaAudioViewProps {
  season?: AppSeason;
  track: MediaTrack;
  progress: number;
  isPlaying: boolean;
  eq: EqBands;
  onChangeEq: (next: EqBands) => void;
  sleepMinTotal: number;
  sleepSecLeft: number | null;
  onSetSleepTimer: (minutes: number) => void;
  onSeek: (pct: number) => void;
}

const SLEEP_OPTIONS = [0, 5, 15, 30, 45, 60];

export const MediaAudioView: React.FC<MediaAudioViewProps> = ({
  season = 'normal',
  track,
  progress,
  isPlaying,
  eq,
  onChangeEq,
  sleepMinTotal,
  sleepSecLeft,
  onSetSleepTimer,
  onSeek,
}) => {
  const [preset, setPreset] = useState<EqPresetId>('plano');
  const [bars, setBars] = useState<number[]>(() => new Array(20).fill(0.14));

  useEffect(() => {
    if (!isPlaying) {
      setBars(new Array(20).fill(0.14));
      return;
    }
    let rafId = 0;
    const tick = () => {
      setBars(audioEngine.getSpectrumBars(20));
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying]);

  const applyPreset = (id: 'plano' | 'graves' | 'vocal' | 'estudio') => {
    setPreset(id);
    onChangeEq(EQ_PRESETS[id]);
  };

  const updateBand = (key: keyof EqBands, val: number) => {
    setPreset('custom');
    onChangeEq({ ...eq, [key]: val });
  };

  const activeLyricIdx = (() => {
    if (!track.lyrics || track.lyrics.length === 0) return -1;
    let current = 0;
    for (let i = 0; i < track.lyrics.length; i++) {
      if (progress >= track.lyrics[i].atPct) current = i;
    }
    return current;
  })();

  const sleepPct =
    sleepSecLeft !== null && sleepMinTotal > 0
      ? Math.max(0, Math.min(100, (sleepSecLeft / (sleepMinTotal * 60)) * 100))
      : 0;

  const fmtCountdown = (sec: number) =>
    `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

  return (
    <div className="max-w-[920px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 py-2">
      {/* Left: Official M3E Sliders Equalizer */}
      <div
        className="lg:col-span-7 rounded-[28px] p-5 sm:p-6 space-y-5"
        style={{ backgroundColor: 'var(--md-sys-color-surface-container-low)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-lg font-semibold" style={{ color: 'var(--md-sys-color-on-surface)' }}>
              Ecualizador de 5 bandas
            </h2>
            <p className="text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
              Ajuste tonal en directo · Android 17
            </p>
          </div>
          {preset === 'custom' && (
            <span
              className="text-xs font-semibold px-3 py-1 rounded-full"
              style={{
                backgroundColor: 'var(--md-sys-color-tertiary-container)',
                color: 'var(--md-sys-color-on-tertiary-container)',
              }}
            >
              Personalizado
            </span>
          )}
        </div>

        {/* Live Audio Bars aligned to official M3 Expressive tokens */}
        <div
          className="h-20 rounded-[20px] px-4 py-3 flex items-end justify-between gap-1.5 overflow-hidden"
          style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}
          aria-hidden="true"
        >
          {bars.map((v, i) => (
            <span
              key={i}
              className="flex-1 rounded-full"
              style={{
                height: `${Math.round(Math.max(14, v * 100))}%`,
                backgroundColor: isPlaying
                  ? i % 3 === 0
                    ? 'var(--md-sys-color-primary)'
                    : season === 'normal'
                      ? 'var(--md-sys-color-secondary)'
                      : 'var(--md-sys-color-tertiary)'
                  : 'var(--md-sys-color-outline-variant)',
                opacity: isPlaying ? 0.92 : 0.4,
                transition: isPlaying
                  ? 'none'
                  : 'height var(--md-sys-motion-dur-fast-effects) var(--md-sys-motion-spring-fast-effects), opacity var(--md-sys-motion-dur-fast-effects) var(--md-sys-motion-spring-fast-effects)',
              }}
            />
          ))}
        </div>

        <ConnectedButtonGroup
          ariaLabel="Preajustes de ecualizador"
          size="sm"
          value={preset}
          onChange={(v) => applyPreset(v as 'plano' | 'graves' | 'vocal' | 'estudio')}
          options={[
            { id: 'plano', label: 'Plano' },
            { id: 'graves', label: 'Graves' },
            { id: 'vocal', label: 'Vocal' },
            { id: 'estudio', label: 'Estudio' },
          ]}
        />

        <div className="space-y-3 pt-1">
          {(
            [
              { key: 'sub', label: '60 Hz · Subgraves' },
              { key: 'bass', label: '230 Hz · Graves' },
              { key: 'mid', label: '910 Hz · Medios' },
              { key: 'high', label: '3.6 kHz · Presencia' },
              { key: 'air', label: '14 kHz · Aire' },
            ] as const
          ).map((band) => (
            <ExpressiveSlider
              key={band.key}
              label={band.label}
              value={eq[band.key]}
              min={-12}
              max={12}
              unit=" dB"
              centered
              trackHeight={16}
              onChange={(val) => updateBand(band.key, val)}
            />
          ))}
        </div>
      </div>

      {/* Right: Sleep Timer (Official WavyCircularProgress) + Synced Lyrics */}
      <div className="lg:col-span-5 space-y-6">
        <div
          className="rounded-[28px] p-5 sm:p-6 space-y-4"
          style={{ backgroundColor: 'var(--md-sys-color-surface-container-low)' }}
        >
          <div className="space-y-0.5">
            <h2 className="text-lg font-semibold" style={{ color: 'var(--md-sys-color-on-surface)' }}>
              Temporizador de apagado
            </h2>
            <p className="text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
              Pausa la música al llegar a cero.
            </p>
          </div>

          <div className="flex items-center gap-4">
            <WavyCircularProgress
              value={sleepSecLeft !== null ? sleepPct : 0}
              size={88}
              strokeWidth={6}
              wavy={sleepSecLeft !== null}
              live={sleepSecLeft !== null}
            >
              <span
                className="text-sm font-mono font-bold tabular-nums"
                style={{ color: 'var(--md-sys-color-on-surface)' }}
              >
                {sleepSecLeft !== null ? fmtCountdown(sleepSecLeft) : 'Off'}
              </span>
            </WavyCircularProgress>

            <div className="flex flex-wrap gap-1.5 flex-1">
              {SLEEP_OPTIONS.map((mins) => {
                const active =
                  mins === 0 ? sleepSecLeft === null : sleepMinTotal === mins && sleepSecLeft !== null;
                return (
                  <button
                    key={mins}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      triggerHaptic(mins === 0 ? 'toggleOff' : 'segmentTick');
                      onSetSleepTimer(mins);
                    }}
                    className="m3e-spring-fast m3e-button-morph h-9 px-3 text-xs font-semibold cursor-pointer tabular-nums"
                    style={{
                      borderRadius: active
                        ? 'var(--md-sys-shape-corner-full)'
                        : 'var(--md-sys-shape-corner-md)',
                      backgroundColor: active
                        ? 'var(--md-sys-color-primary-container)'
                        : 'var(--md-sys-color-surface-container-highest)',
                      color: active
                        ? 'var(--md-sys-color-on-primary-container)'
                        : 'var(--md-sys-color-on-surface)',
                    }}
                  >
                    {mins === 0 ? 'Off' : `${mins} m`}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Synced Lyrics */}
        <div
          className="rounded-[28px] p-5 sm:p-6 space-y-3"
          style={{ backgroundColor: 'var(--md-sys-color-surface-container-low)' }}
        >
          <div className="flex items-center gap-2">
            <Icon name="lyrics" size={20} style={{ color: 'var(--md-sys-color-primary)' }} />
            <h2 className="text-lg font-semibold" style={{ color: 'var(--md-sys-color-on-surface)' }}>
              Letra sincronizada
            </h2>
          </div>

          {!track.lyrics || track.lyrics.length === 0 ? (
            <p className="text-xs py-2" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
              Este archivo local no incluye letra sincronizada.
            </p>
          ) : (
            <div className="space-y-1.5">
              {track.lyrics.map((line, idx) => {
                const active = idx === activeLyricIdx;
                return (
                  <button
                    key={`${idx}-${line.atPct}`}
                    type="button"
                    onClick={() => {
                      triggerHaptic('segmentTick');
                      onSeek(line.atPct);
                    }}
                    className="m3e-effects-fast w-full text-left px-3 py-2 rounded-[16px] text-sm cursor-pointer"
                    style={{
                      backgroundColor: active
                        ? 'var(--md-sys-color-primary-container)'
                        : 'transparent',
                      color: active
                        ? 'var(--md-sys-color-on-primary-container)'
                        : 'var(--md-sys-color-on-surface-variant)',
                      fontWeight: active ? 700 : 500,
                      opacity: active ? 1 : 0.72,
                    }}
                  >
                    {line.text}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
