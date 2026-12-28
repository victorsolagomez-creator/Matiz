/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useAdaptiveRefreshRate } from './utils/refreshRate';
import {
  applyOfficialTheme,
  WALLPAPER_THEMES,
} from './theme/hctEngine';
import { buildSeasonalColors, useAutoSeason } from './theme/seasonalTheme';
import { MEDIA_TRACKS, type MediaTrack } from './data/appData';
import { audioEngine, EQ_PRESETS, type EqBands } from './utils/audioEngine';
import { parseFlacMetadata, probeHiResAudio } from './utils/flacMetadata';
import { isDolbyCandidateFile, probeDolbySource } from './utils/dolbyAudio';
import { triggerHaptic } from './utils/haptics';
import { unlockSilentKeepAlive, useMediaSessionController } from './utils/mediaSession';
import { MediaApp, type RepeatMode } from './components/apps/MediaApp';
import { ExpressiveSlider } from './components/M3Primitives';
import { Icon } from './components/Icon';

const STORAGE_KEY = 'matiz_music_player_v1';

interface SavedPlayerState {
  isDark: boolean;
  volume: number;
  likedTrackIds: string[];
  audioEq: EqBands;
  playbackRate: number;
  shuffleOn: boolean;
  repeatMode: RepeatMode;
}

const TRACK_SEED_MAP: Record<string, string> = {
  m1: '#3F6F58', // Refracción en calma (salvia / ambient teal)
  m2: '#4260A8', // Línea de horizonte (iris)
  m3: '#A15A3E', // Patio de arcilla (terracotta)
};

function loadSaved(): Partial<SavedPlayerState> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Partial<SavedPlayerState>) : {};
  } catch {
    return {};
  }
}

export default function App() {
  useAdaptiveRefreshRate();
  const saved = useMemo(() => loadSaved(), []);
  const season = useAutoSeason();

  const [isDark, setIsDark] = useState(saved.isDark ?? false);
  const [volume, setVolume] = useState(saved.volume ?? 72);
  const [volumeOpen, setVolumeOpen] = useState(false);

  const [playlist, setPlaylist] = useState<MediaTrack[]>(MEDIA_TRACKS);
  const [trackIndex, setTrackIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [trackProgress, setTrackProgress] = useState(0);
  const [shuffleOn, setShuffleOn] = useState(saved.shuffleOn ?? false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>(saved.repeatMode ?? 'all');
  const [playbackRate, setPlaybackRate] = useState(saved.playbackRate ?? 1);
  const [likedIds, setLikedIds] = useState<string[]>(saved.likedTrackIds ?? ['m1']);
  const [eq, setEq] = useState<EqBands>(saved.audioEq ?? EQ_PRESETS.plano);
  const [auracastOn, setAuracastOn] = useState(false);
  const [sleepMinTotal, setSleepMinTotal] = useState(0);
  const [sleepSecLeft, setSleepSecLeft] = useState<number | null>(null);

  const trackProgressRef = useRef(0);
  useEffect(() => {
    trackProgressRef.current = trackProgress;
  }, [trackProgress]);

  const isPlayingRef = useRef(false);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  const currentTrack = playlist[trackIndex] || playlist[0] || MEDIA_TRACKS[0];

  // Auto-adapt official Material 3 Expressive HCT 2025 scheme to the active track (and seasonal dates automatically)
  const seedHex = TRACK_SEED_MAP[currentTrack.id] ?? WALLPAPER_THEMES[0].seed;
  const colors = useMemo(
    () => buildSeasonalColors(season, seedHex, isDark),
    [season, seedHex, isDark]
  );

  useEffect(() => {
    applyOfficialTheme(colors, isDark, 26, 'expressive');
  }, [colors, isDark]);

  // Persist player preferences
  useEffect(() => {
    try {
      const payload: SavedPlayerState = {
        isDark,
        volume,
        likedTrackIds: likedIds,
        audioEq: eq,
        playbackRate,
        shuffleOn,
        repeatMode,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore quota errors
    }
  }, [isDark, volume, likedIds, eq, playbackRate, shuffleOn, repeatMode]);

  const handleStepTrack = (dir: 1 | -1) => {
    setTrackProgress(0);
    setTrackIndex((i) => {
      if (playlist.length <= 1) return 0;
      if (shuffleOn && dir === 1) {
        let next = Math.floor(Math.random() * playlist.length);
        if (next === i) next = (i + 1) % playlist.length;
        return next;
      }
      return (i + dir + playlist.length) % playlist.length;
    });
  };

  const handleTrackEnded = () => {
    if (repeatMode === 'one') {
      setTrackProgress(0);
      audioEngine.seekFile(0);
      return;
    }
    if (repeatMode === 'off' && !shuffleOn && trackIndex >= playlist.length - 1) {
      setIsPlaying(false);
      setTrackProgress(0);
      return;
    }
    handleStepTrack(1);
  };

  const handleSeekTrack = (pct: number) => {
    const clamped = Math.max(0, Math.min(100, pct));
    trackProgressRef.current = clamped;
    setTrackProgress(clamped);
    if (currentTrack?.url) {
      audioEngine.seekFile(clamped);
    }
    const real = audioEngine.getRealPosition();
    const durationSec = real?.durationSec && Number.isFinite(real.durationSec) && real.durationSec > 0
      ? real.durationSec
      : Math.max(1, currentTrack?.durationSec || 180);
    const posSec = Math.max(0, Math.min(durationSec, (clamped / 100) * durationSec));
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator && typeof navigator.mediaSession.setPositionState === 'function') {
      try {
        navigator.mediaSession.setPositionState({
          duration: durationSec,
          playbackRate: playbackRate > 0 ? playbackRate : 1,
          position: posSec,
        });
      } catch {
        // ignore transient errors
      }
    }
    window.MatizNativeMedia?.updatePosition?.({
      positionSec: posSec,
      durationSec,
      playbackRate,
      isPlaying,
    });
  };

  const handleToggleLike = (id: string) => {
    setLikedIds((prev) => {
      const exists = prev.includes(id);
      triggerHaptic(exists ? 'toggleOff' : 'toggleOn');
      return exists ? prev.filter((item) => item !== id) : [...prev, id];
    });
  };

  const handleMoveTrack = (fromIdx: number, dir: -1 | 1) => {
    const target = fromIdx + dir;
    if (target < 0 || target >= playlist.length) return;
    triggerHaptic('segmentTick');
    setPlaylist((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
    setTrackIndex((curr) => {
      if (curr === fromIdx) return target;
      if (curr === target) return fromIdx;
      return curr;
    });
  };

  const handleRemoveTrack = (id: string) => {
    setPlaylist((prev) => {
      const idx = prev.findIndex((t) => t.id === id);
      if (idx === -1) return prev;
      const item = prev[idx];
      if (item.url && item.url.startsWith('blob:')) {
        audioEngine.unregisterLocalFile(item.url);
        URL.revokeObjectURL(item.url);
      }
      if (item.cover && item.cover.startsWith('blob:')) {
        URL.revokeObjectURL(item.cover);
      }
      const next = prev.filter((t) => t.id !== id);
      if (trackIndex >= next.length) {
        setTrackIndex(Math.max(0, next.length - 1));
        setTrackProgress(0);
      } else if (idx < trackIndex) {
        setTrackIndex((c) => Math.max(0, c - 1));
      }
      return next.length > 0 ? next : MEDIA_TRACKS;
    });
  };

  const handleAddLocalFiles = (files: FileList) => {
    const added: MediaTrack[] = [];
    Array.from(files).forEach((file, i) => {
      const url = URL.createObjectURL(file);
      void audioEngine.registerLocalFile(url, file);
      const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      const id = `local_${Date.now()}_${i}`;
      added.push({
        id,
        title: cleanName || 'Audio local',
        artist: 'Archivo local',
        album: 'Biblioteca del dispositivo',
        durationSec: 180,
        cover: WALLPAPER_THEMES[i % WALLPAPER_THEMES.length].wallpaper,
        url,
        isLocal: true,
      });

      const isFlac =
        file.name.toLowerCase().endsWith('.flac') ||
        file.type === 'audio/flac' ||
        file.type === 'audio/x-flac';

      if (isFlac) {
        void parseFlacMetadata(file).then((meta) => {
          setPlaylist((prev) => {
            const exists = prev.some((tr) => tr.id === id);
            if (!exists) {
              if (meta.coverUrl) URL.revokeObjectURL(meta.coverUrl);
              return prev;
            }
            return prev.map((tr) => {
              if (tr.id !== id) return tr;
              const nextDuration =
                meta.durationSec && meta.durationSec > 0
                  ? Math.round(meta.durationSec)
                  : tr.durationSec;
              const syncedLyrics =
                meta.lyrics && nextDuration > 0
                  ? meta.lyrics.map((line) =>
                      line.timeSec !== undefined
                        ? {
                            ...line,
                            atPct: Math.max(
                              0,
                              Math.min(99.9, Number(((line.timeSec / nextDuration) * 100).toFixed(3)))
                            ),
                          }
                        : line
                    )
                  : meta.lyrics;

              return {
                ...tr,
                title: meta.title || tr.title,
                artist: meta.artist || tr.artist,
                album: meta.album || tr.album,
                durationSec: nextDuration,
                isHiRes: meta.isHiRes ?? tr.isHiRes,
                cover: meta.coverUrl || tr.cover,
                lyrics: syncedLyrics ?? tr.lyrics,
              };
            });
          });
        });
      } else if (/\.(wav|aiff|aif)$/i.test(file.name)) {
        void probeHiResAudio(file).then((hiRes) => {
          if (!hiRes) return;
          setPlaylist((prev) =>
            prev.map((tr) => (tr.id === id ? { ...tr, isHiRes: true } : tr))
          );
        });
      } else if (isDolbyCandidateFile(file)) {
        void probeDolbySource(file).then((dolby) => {
          if (!dolby) return;
          setPlaylist((prev) =>
            prev.map((tr) => {
              if (tr.id !== id) return tr;
              return {
                ...tr,
                durationSec:
                  dolby.durationSec && dolby.durationSec > 0
                    ? Math.round(dolby.durationSec)
                    : tr.durationSec,
                isHiRes: dolby.isHiRes ? true : tr.isHiRes,
              };
            })
          );
        });
      }

      const probe = new Audio();
      probe.preload = 'metadata';
      probe.src = url;
      probe.onloadedmetadata = () => {
        if (probe.duration > 0 && Number.isFinite(probe.duration)) {
          const secs = Math.round(probe.duration);
          setPlaylist((prev) =>
            prev.map((tr) => {
              if (tr.id !== id) return tr;
              const resyncedLyrics = tr.lyrics?.map((line) =>
                line.timeSec !== undefined
                  ? {
                      ...line,
                      atPct: Math.max(
                        0,
                        Math.min(99.9, Number(((line.timeSec / secs) * 100).toFixed(3)))
                      ),
                    }
                  : line
              );
              return { ...tr, durationSec: secs, lyrics: resyncedLyrics };
            })
          );
        }
      };
    });

    if (added.length > 0) {
      unlockSilentKeepAlive();
      setPlaylist((prev) => {
        const nextIdx = prev.length;
        setTrackIndex(nextIdx);
        setTrackProgress(0);
        setIsPlaying(true);
        return [...prev, ...added];
      });
    }
  };

  const handleSetSleepTimer = (minutes: number) => {
    if (minutes <= 0) {
      setSleepMinTotal(0);
      setSleepSecLeft(null);
      return;
    }
    setSleepMinTotal(minutes);
    setSleepSecLeft(minutes * 60);
  };

  // Sync real Web Audio volume, playback rate, and EQ
  useEffect(() => {
    audioEngine.setVolume(volume / 100);
  }, [volume]);

  useEffect(() => {
    audioEngine.setPlaybackRate(playbackRate);
  }, [playbackRate]);

  useEffect(() => {
    audioEngine.applyEq(eq);
  }, [eq]);

  // Start/pause audio engine
  useEffect(() => {
    if (!isPlaying) {
      audioEngine.pause();
      return;
    }
    if (currentTrack.url) {
      audioEngine.startFile(
        currentTrack.url,
        trackProgressRef.current,
        handleTrackEnded,
        (pct) => setTrackProgress(pct)
      );
    } else {
      audioEngine.startSynth(currentTrack.synthProfile ?? 'refraccion');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, currentTrack.id, currentTrack.url]);

  // Sleep timer countdown
  useEffect(() => {
    if (sleepSecLeft === null || !isPlaying) return;
    const id = window.setInterval(() => {
      setSleepSecLeft((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          setIsPlaying(false);
          setSleepMinTotal(0);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepSecLeft !== null, isPlaying]);

  // Adaptive 60 / 120 / 144 Hz progress loop for built-in ambient synth tracks
  useEffect(() => {
    if (!isPlaying || currentTrack.url) return;
    let rafId = 0;
    let lastTs = performance.now();
    let ended = false;
    const durationMs = Math.max(1000, (currentTrack.durationSec ?? 180) * 1000);

    const tick = (now: number) => {
      if (ended) return;
      const dt = Math.min(now - lastTs, 100);
      lastTs = now;
      const next = trackProgressRef.current + ((dt * playbackRate) / durationMs) * 100;
      if (next >= 100) {
        ended = true;
        trackProgressRef.current = 0;
        handleTrackEnded();
        return;
      }
      trackProgressRef.current = next;
      setTrackProgress(next);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, currentTrack.id, currentTrack.durationSec, currentTrack.url, playbackRate, shuffleOn, repeatMode, trackIndex, playlist.length]);

  // OS Media Session (notification scrubber, lockscreen card & artwork, Bluetooth controls) + native APK bridge
  useMediaSessionController({
    track: currentTrack,
    isPlaying,
    progressPct: trackProgress,
    playbackRate,
    hasActiveMediaElement: () => audioEngine.hasActiveMediaElement(),
    getRealPosition: () => audioEngine.getRealPosition(),
    onPlay: () => {
      audioEngine.resumeContext();
      setIsPlaying(true);
    },
    onPause: () => setIsPlaying(false),
    onStop: () => {
      setIsPlaying(false);
      handleSeekTrack(0);
    },
    onNext: () => handleStepTrack(1),
    onPrevious: () => {
      const real = audioEngine.getRealPosition();
      const dur = real?.durationSec ?? Math.max(1, currentTrack.durationSec || 180);
      const pos = real?.positionSec ?? (trackProgressRef.current / 100) * dur;
      if (pos > 3) {
        handleSeekTrack(0);
      } else {
        handleStepTrack(-1);
      }
    },
    onSeekToSec: (sec) => {
      const real = audioEngine.getRealPosition();
      const dur = real?.durationSec ?? Math.max(1, currentTrack.durationSec || 180);
      handleSeekTrack((sec / dur) * 100);
    },
    onSeekBySec: (deltaSec) => {
      const real = audioEngine.getRealPosition();
      const dur = real?.durationSec ?? Math.max(1, currentTrack.durationSec || 180);
      const pos = real?.positionSec ?? (trackProgressRef.current / 100) * dur;
      handleSeekTrack(((pos + deltaSec) / dur) * 100);
    },
    onSyncProgressPct: (pct) => {
      const clamped = Math.max(0, Math.min(100, pct));
      trackProgressRef.current = clamped;
      setTrackProgress(clamped);
    },
  });

  // Keyboard shortcuts (Space = play/pause, Left/Right = seek ±5s, Esc = close volume)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');
      if (e.key === 'Escape' && volumeOpen) {
        setVolumeOpen(false);
        return;
      }
      if (typing) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (!isPlayingRef.current) unlockSilentKeepAlive();
        setIsPlaying((p) => !p);
      } else if (e.key === 'ArrowRight') {
        const deltaPct = (5 / Math.max(1, currentTrack.durationSec)) * 100;
        handleSeekTrack(trackProgressRef.current + deltaPct);
      } else if (e.key === 'ArrowLeft') {
        const deltaPct = (5 / Math.max(1, currentTrack.durationSec)) * 100;
        handleSeekTrack(trackProgressRef.current - deltaPct);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [volumeOpen, currentTrack.durationSec, currentTrack.url]);

  return (
    <div
      className="relative w-full h-dvh flex flex-col overflow-hidden"
      style={{ backgroundColor: 'var(--md-sys-color-surface)' }}
    >
      <MediaApp
        season={season}
        tracks={playlist}
        trackIndex={trackIndex}
        isPlaying={isPlaying}
        progress={trackProgress}
        shuffleOn={shuffleOn}
        repeatMode={repeatMode}
        playbackRate={playbackRate}
        likedIds={likedIds}
        eq={eq}
        sleepMinTotal={sleepMinTotal}
        sleepSecLeft={sleepSecLeft}
        auracastOn={auracastOn}
        onToggleAuracast={setAuracastOn}
        isDark={isDark}
        onToggleDark={() => setIsDark((d) => !d)}
        onSelectTrack={(idx) => {
          unlockSilentKeepAlive();
          setTrackIndex(idx);
          setTrackProgress(0);
          setIsPlaying(true);
        }}
        onTogglePlay={() => {
          if (!isPlaying) unlockSilentKeepAlive();
          setIsPlaying((p) => !p);
        }}
        onStepTrack={handleStepTrack}
        onSeek={handleSeekTrack}
        onToggleShuffle={() => setShuffleOn((s) => !s)}
        onCycleRepeat={() =>
          setRepeatMode((m) => (m === 'off' ? 'all' : m === 'all' ? 'one' : 'off'))
        }
        onChangeRate={setPlaybackRate}
        onToggleLike={handleToggleLike}
        onMoveTrack={handleMoveTrack}
        onRemoveTrack={handleRemoveTrack}
        onAddLocalFiles={handleAddLocalFiles}
        onChangeEq={setEq}
        onSetSleepTimer={handleSetSleepTimer}
        onOpenVolume={() => setVolumeOpen(true)}
      />

      {/* Compact Android 17 Frosted Master Volume Dialog */}
      {volumeOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-5"
          role="dialog"
          aria-modal="true"
          aria-label="Volumen de reproducción"
        >
          <button
            type="button"
            aria-label="Cerrar volumen"
            onClick={() => setVolumeOpen(false)}
            className="absolute inset-0 cursor-default"
            style={{ backgroundColor: 'rgba(0,0,0,0.28)' }}
          />
          <div
            className="a17-shade-blur a17-shade-enter relative z-10 w-full max-w-[340px] rounded-[32px] p-5 space-y-4 shadow-2xl"
            style={{ border: '1px solid var(--a17-hairline)' }}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                  Volumen
                </h2>
                <p className="text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                  Salida multimedia · Android 17
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVolumeOpen(false)}
                aria-label="Cerrar"
                className="w-9 h-9 rounded-full inline-flex items-center justify-center cursor-pointer"
                style={{
                  backgroundColor: 'var(--md-sys-color-surface-container-highest)',
                  color: 'var(--md-sys-color-on-surface)',
                }}
              >
                <Icon name="close" size={18} />
              </button>
            </div>
            <div className="a17-glass-surface rounded-[22px] px-4 py-3">
              <ExpressiveSlider
                label="Multimedia"
                icon={volume === 0 ? 'volume_off' : volume < 50 ? 'volume_down' : 'volume_up'}
                value={volume}
                min={0}
                max={100}
                unit="%"
                onChange={setVolume}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
