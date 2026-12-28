import { useEffect, useRef } from 'react';
import type { MediaTrack } from '../data/appData';

export interface NativeMediaMetadataPayload {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  artworkUrl: string;
  isHiRes: boolean;
  isPlaying: boolean;
}

export interface NativeMediaPositionPayload {
  positionSec: number;
  durationSec: number;
  playbackRate: number;
  isPlaying: boolean;
}

export interface MatizNativeMediaBridge {
  updateMetadata?: (payload: NativeMediaMetadataPayload) => void;
  updatePlaybackState?: (state: 'playing' | 'paused' | 'none') => void;
  updatePosition?: (payload: NativeMediaPositionPayload) => void;
  setLockscreenEnabled?: (enabled: boolean) => void;
}

export interface MatizMediaControlReceiver {
  play: () => void;
  pause: () => void;
  toggle: () => void;
  stop: () => void;
  next: () => void;
  previous: () => void;
  seekTo: (positionSec: number) => void;
  seekBy: (deltaSec: number) => void;
}

declare global {
  interface Window {
    MatizNativeMedia?: MatizNativeMediaBridge;
    __matizMediaControl?: MatizMediaControlReceiver;
  }
}

interface MediaSessionArtworkEntry {
  src: string;
  sizes: string;
  type?: string;
}

const MAX_CACHED_ARTWORKS = 8;
const artworkCache = new Map<string, MediaSessionArtworkEntry[]>();
let silentKeepAliveEl: HTMLAudioElement | null = null;
let silentKeepAliveUrl: string | null = null;
let onKeepAlivePlayingCb: (() => void) | null = null;

function createSilentWavUrl(): string {
  // 6-second 8kHz mono 16-bit signed PCM all-silence WAV (~96 KB).
  // - Duration > 5s so Chromium/Chrome Global Media Controls & Android do not filter it out as a short SFX.
  // - 16-bit PCM for full compatibility across Chrome, Edge, Firefox, Safari/WebKit & Android WebView.
  // - Completely outside AudioContext so bit-exact Hi-Res & Dolby playback stay untouched.
  const sampleRate = 8000;
  const durationSec = 6;
  const numSamples = sampleRate * durationSec;
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM linear format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate (sampleRate * channels * bytesPerSample)
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);
  // ArrayBuffer is already zero-initialized (true 16-bit digital silence).

  return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
}

function getSilentKeepAliveEl(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!silentKeepAliveEl) {
    silentKeepAliveUrl = createSilentWavUrl();
    const el = new Audio(silentKeepAliveUrl);
    el.loop = true;
    el.preload = 'auto';
    el.volume = 1;
    el.setAttribute('playsinline', '');
    el.setAttribute('webkit-playsinline', '');
    el.setAttribute('aria-hidden', 'true');
    el.addEventListener('playing', () => {
      onKeepAlivePlayingCb?.();
    });
    silentKeepAliveEl = el;
  }
  return silentKeepAliveEl;
}

export function setSilentKeepAliveActive(active: boolean): void {
  const el = silentKeepAliveEl;
  if (!active) {
    if (el && !el.paused) {
      el.pause();
    }
    return;
  }
  const target = getSilentKeepAliveEl();
  if (!target) return;
  if (target.paused) {
    const p = target.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        onKeepAlivePlayingCb?.();
      }).catch(() => {
        // Autoplay policy may block outside a user gesture; gesture unlock will resume it.
      });
    }
  }
}

/**
 * Call synchronously inside user click/tap handlers that start playback so
 * Chrome, Edge, Firefox, Safari (desktop & mobile), and WebViews always
 * keep the media notification bar and lockscreen player unlocked.
 */
export function unlockSilentKeepAlive(): void {
  setSilentKeepAliveActive(true);
}

function toAbsoluteUrl(url: string): string {
  if (typeof window === 'undefined') return url;
  try {
    return new URL(url, window.location.origin).href;
  } catch {
    return url;
  }
}

function getFallbackArtwork(): MediaSessionArtworkEntry[] {
  return [
    { src: toAbsoluteUrl('/pwa-192x192.png'), sizes: '192x192', type: 'image/png' },
    { src: toAbsoluteUrl('/pwa-512x512.png'), sizes: '512x512', type: 'image/png' },
  ];
}

function guessImageMime(url: string): string | undefined {
  if (url.startsWith('data:image/png')) return 'image/png';
  if (url.startsWith('data:image/jpeg') || url.startsWith('data:image/jpg')) return 'image/jpeg';
  if (url.startsWith('data:image/webp')) return 'image/webp';
  const clean = url.split('?')[0].toLowerCase();
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
  if (clean.endsWith('.webp')) return 'image/webp';
  return undefined;
}

function renderSizedJpegDataUrl(img: HTMLImageElement, size: number, quality = 0.84): string {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2d context unavailable');
  }

  const nw = img.naturalWidth || size;
  const nh = img.naturalHeight || size;
  // Center-crop cover so notification & lockscreen artwork stays crisp and square.
  const scale = Math.max(size / nw, size / nh);
  const drawW = nw * scale;
  const drawH = nh * scale;
  const dx = (size - drawW) / 2;
  const dy = (size - drawH) / 2;
  ctx.drawImage(img, dx, dy, drawW, drawH);

  return canvas.toDataURL('image/jpeg', quality);
}

function cacheArtwork(key: string, value: MediaSessionArtworkEntry[]): void {
  if (artworkCache.has(key)) {
    artworkCache.delete(key);
  }
  artworkCache.set(key, value);
  if (artworkCache.size > MAX_CACHED_ARTWORKS) {
    const oldestKey = artworkCache.keys().next().value;
    if (oldestKey !== undefined) {
      artworkCache.delete(oldestKey);
    }
  }
}

async function resolveArtworkEntries(coverUrl: string | undefined): Promise<MediaSessionArtworkEntry[]> {
  if (!coverUrl) return getFallbackArtwork();

  const cached = artworkCache.get(coverUrl);
  if (cached) return cached;

  // Regular HTTP/HTTPS or same-origin asset URLs: pass absolute URLs directly.
  // This avoids IPC/Binder payload bloat on Android & desktop Chrome.
  if (!coverUrl.startsWith('blob:') && !coverUrl.startsWith('data:')) {
    const absUrl = toAbsoluteUrl(coverUrl);
    const mime = guessImageMime(absUrl);
    const direct: MediaSessionArtworkEntry[] = [
      { src: absUrl, sizes: '192x192', ...(mime ? { type: mime } : {}) },
      { src: absUrl, sizes: '512x512', ...(mime ? { type: mime } : {}) },
    ];
    cacheArtwork(coverUrl, direct);
    return direct;
  }

  // Embedded local blob:/data: covers (e.g. FLAC/Dolby artwork):
  // Rasterize to compact JPEG data URLs (~45 KB total) so both Android Binder (<1 MB)
  // and web MediaSession notifications display crisp album art reliably.
  if (typeof document !== 'undefined' && typeof Image !== 'undefined') {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('artwork load failed'));
        el.src = coverUrl;
      });

      const jpg192 = renderSizedJpegDataUrl(img, 192, 0.82);
      const jpg512 = renderSizedJpegDataUrl(img, 512, 0.84);
      const entries: MediaSessionArtworkEntry[] = [
        { src: jpg192, sizes: '192x192', type: 'image/jpeg' },
        { src: jpg512, sizes: '512x512', type: 'image/jpeg' },
      ];
      cacheArtwork(coverUrl, entries);
      return entries;
    } catch {
      // Fall through to safe fallback artwork.
    }
  }

  if (coverUrl.startsWith('blob:')) {
    return getFallbackArtwork();
  }

  const mime = guessImageMime(coverUrl);
  const directData: MediaSessionArtworkEntry[] = [
    { src: coverUrl, sizes: '512x512', ...(mime ? { type: mime } : {}) },
  ];
  cacheArtwork(coverUrl, directData);
  return directData;
}

function safeSetActionHandler(
  action: MediaSessionAction,
  handler: MediaSessionActionHandler | null
): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.setActionHandler(action, handler);
  } catch {
    // Ignore unsupported actions on older browsers/WebViews.
  }
}

function safeSetPositionState(positionSec: number, durationSec: number, playbackRate: number): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  if (typeof navigator.mediaSession.setPositionState !== 'function') return;
  if (!Number.isFinite(durationSec) || durationSec <= 0) return;

  const safeRate = Number.isFinite(playbackRate) && playbackRate > 0 ? playbackRate : 1;
  const safePos = Number.isFinite(positionSec)
    ? Math.max(0, Math.min(durationSec, positionSec))
    : 0;

  try {
    navigator.mediaSession.setPositionState({
      duration: durationSec,
      playbackRate: safeRate,
      position: safePos,
    });
  } catch {
    // Ignore transient invalid state exceptions.
  }
}

export interface UseMediaSessionOptions {
  track: MediaTrack;
  isPlaying: boolean;
  progressPct: number;
  playbackRate: number;
  hasActiveMediaElement: () => boolean;
  getRealPosition: () => { positionSec: number; durationSec: number } | null;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSeekToSec: (sec: number) => void;
  onSeekBySec: (deltaSec: number) => void;
  onSyncProgressPct: (pct: number) => void;
}

/**
 * Integrates Matiz with the OS & browser Media Session API (notification seek/progress bar,
 * desktop Global Media Controls, lockscreen artwork, headset/Bluetooth controls)
 * and exposes a native bridge (`window.MatizNativeMedia` / `window.__matizMediaControl`)
 * for future Android APK packaging — with zero visual changes to the UI.
 */
export function useMediaSessionController(opts: UseMediaSessionOptions): void {
  const optsRef = useRef(opts);
  optsRef.current = opts;

  // Wall-clock anchor for built-in synth tracks so notification/lockscreen progress stays exact
  // even when requestAnimationFrame is suspended while the tab/screen is in the background.
  const synthAnchorRef = useRef<{
    trackId: string;
    startedAtMs: number;
    startPosSec: number;
    rate: number;
    playing: boolean;
  }>({
    trackId: opts.track.id,
    startedAtMs: Date.now(),
    startPosSec: 0,
    rate: opts.playbackRate,
    playing: false,
  });

  const getEffectiveTiming = () => {
    const o = optsRef.current;
    const real = o.getRealPosition();
    if (real && real.durationSec > 0 && Number.isFinite(real.durationSec)) {
      return {
        positionSec: Math.max(0, Math.min(real.durationSec, real.positionSec)),
        durationSec: real.durationSec,
      };
    }

    const durationSec = Math.max(1, o.track.durationSec || 180);
    const anchor = synthAnchorRef.current;
    if (!o.track.url && anchor.trackId === o.track.id && anchor.playing) {
      const elapsedSec = Math.max(0, ((Date.now() - anchor.startedAtMs) / 1000) * anchor.rate);
      return {
        positionSec: Math.max(0, Math.min(durationSec, anchor.startPosSec + elapsedSec)),
        durationSec,
      };
    }

    return {
      positionSec: Math.max(0, Math.min(durationSec, (o.progressPct / 100) * durationSec)),
      durationSec,
    };
  };

  const pushPosition = () => {
    const o = optsRef.current;
    const { positionSec, durationSec } = getEffectiveTiming();
    safeSetPositionState(positionSec, durationSec, o.playbackRate);
    window.MatizNativeMedia?.updatePosition?.({
      positionSec,
      durationSec,
      playbackRate: o.playbackRate,
      isPlaying: o.isPlaying,
    });
  };

  // Keep synth wall-clock anchor aligned if user scrubs/seeks inside the app or via keyboard.
  useEffect(() => {
    if (opts.track.url) return;
    const durationSec = Math.max(1, opts.track.durationSec || 180);
    const actualPosSec = Math.max(0, Math.min(durationSec, (opts.progressPct / 100) * durationSec));
    const anchor = synthAnchorRef.current;

    if (anchor.trackId !== opts.track.id || anchor.playing !== opts.isPlaying || anchor.rate !== opts.playbackRate) {
      synthAnchorRef.current = {
        trackId: opts.track.id,
        startedAtMs: Date.now(),
        startPosSec: actualPosSec,
        rate: opts.playbackRate,
        playing: opts.isPlaying,
      };
      return;
    }

    if (anchor.playing) {
      const predictedSec = anchor.startPosSec + Math.max(0, ((Date.now() - anchor.startedAtMs) / 1000) * anchor.rate);
      if (Math.abs(actualPosSec - predictedSec) > 1.2) {
        synthAnchorRef.current = {
          trackId: opts.track.id,
          startedAtMs: Date.now(),
          startPosSec: actualPosSec,
          rate: opts.playbackRate,
          playing: true,
        };
      }
    }
  }, [opts.progressPct, opts.track.id, opts.track.url, opts.track.durationSec, opts.isPlaying, opts.playbackRate]);

  // Register global MediaSession handlers and native APK control receiver once.
  useEffect(() => {
    onKeepAlivePlayingCb = () => {
      // Override keep-alive loop duration immediately once browser acknowledges playback.
      pushPosition();
    };

    const control: MatizMediaControlReceiver = {
      play: () => {
        if (!optsRef.current.hasActiveMediaElement()) {
          unlockSilentKeepAlive();
        }
        optsRef.current.onPlay();
      },
      pause: () => optsRef.current.onPause(),
      toggle: () => {
        if (optsRef.current.isPlaying) optsRef.current.onPause();
        else control.play();
      },
      stop: () => optsRef.current.onStop(),
      next: () => optsRef.current.onNext(),
      previous: () => optsRef.current.onPrevious(),
      seekTo: (sec: number) => {
        const { durationSec } = getEffectiveTiming();
        const clamped = Math.max(0, Math.min(durationSec, sec));
        synthAnchorRef.current = {
          trackId: optsRef.current.track.id,
          startedAtMs: Date.now(),
          startPosSec: clamped,
          rate: optsRef.current.playbackRate,
          playing: optsRef.current.isPlaying,
        };
        optsRef.current.onSeekToSec(clamped);
        safeSetPositionState(clamped, durationSec, optsRef.current.playbackRate);
        window.MatizNativeMedia?.updatePosition?.({
          positionSec: clamped,
          durationSec,
          playbackRate: optsRef.current.playbackRate,
          isPlaying: optsRef.current.isPlaying,
        });
      },
      seekBy: (deltaSec: number) => {
        const { positionSec, durationSec } = getEffectiveTiming();
        const nextSec = Math.max(0, Math.min(durationSec, positionSec + deltaSec));
        control.seekTo(nextSec);
      },
    };

    window.__matizMediaControl = control;
    window.MatizNativeMedia?.setLockscreenEnabled?.(true);

    safeSetActionHandler('play', () => control.play());
    safeSetActionHandler('pause', () => control.pause());
    safeSetActionHandler('stop', () => control.stop());
    safeSetActionHandler('previoustrack', () => control.previous());
    safeSetActionHandler('nexttrack', () => control.next());
    safeSetActionHandler('seekbackward', (details) => {
      control.seekBy(-(details?.seekOffset ?? 10));
    });
    safeSetActionHandler('seekforward', (details) => {
      control.seekBy(details?.seekOffset ?? 10);
    });
    safeSetActionHandler('seekto', (details) => {
      if (typeof details?.seekTime === 'number' && Number.isFinite(details.seekTime)) {
        control.seekTo(details.seekTime);
      }
    });

    // Re-sync progress bar cleanly when the user wakes the screen / returns to the tab.
    const onVisibilityChange = () => {
      const o = optsRef.current;
      const { positionSec, durationSec } = getEffectiveTiming();
      if (!document.hidden && o.isPlaying && durationSec > 0) {
        o.onSyncProgressPct(Math.max(0, Math.min(100, (positionSec / durationSec) * 100)));
      }
      safeSetPositionState(positionSec, durationSec, o.playbackRate);
      window.MatizNativeMedia?.updatePosition?.({
        positionSec,
        durationSec,
        playbackRate: o.playbackRate,
        isPlaying: o.isPlaying,
      });
    };

    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      onKeepAlivePlayingCb = null;
      if (window.__matizMediaControl === control) {
        delete window.__matizMediaControl;
      }
      safeSetActionHandler('play', null);
      safeSetActionHandler('pause', null);
      safeSetActionHandler('stop', null);
      safeSetActionHandler('previoustrack', null);
      safeSetActionHandler('nexttrack', null);
      safeSetActionHandler('seekbackward', null);
      safeSetActionHandler('seekforward', null);
      safeSetActionHandler('seekto', null);
      setSilentKeepAliveActive(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update MediaMetadata (title, artist, album, high-res artwork) when track info changes.
  useEffect(() => {
    let cancelled = false;
    const { track, isPlaying } = opts;

    const applyMetadata = (artwork: MediaSessionArtworkEntry[]) => {
      if (cancelled) return;
      if (typeof navigator !== 'undefined' && 'mediaSession' in navigator && typeof MediaMetadata !== 'undefined') {
        try {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: track.title || 'Matiz',
            artist: track.artist || 'Matiz',
            album: track.album || 'Matiz',
            artwork,
          });
        } catch {
          // ignore unsupported MediaMetadata errors
        }
      }

      const bestArt = artwork[artwork.length - 1]?.src ?? toAbsoluteUrl('/pwa-512x512.png');
      window.MatizNativeMedia?.updateMetadata?.({
        id: track.id,
        title: track.title || 'Matiz',
        artist: track.artist || 'Matiz',
        album: track.album || 'Matiz',
        durationSec: Math.max(1, track.durationSec || 180),
        artworkUrl: bestArt,
        isHiRes: Boolean(track.isHiRes),
        isPlaying,
      });

      pushPosition();
    };

    const cached = artworkCache.get(track.cover);
    if (cached) {
      applyMetadata(cached);
    } else if (!track.cover || track.cover.startsWith('blob:') || track.cover.startsWith('data:')) {
      applyMetadata(getFallbackArtwork());
      void resolveArtworkEntries(track.cover).then((resolved) => {
        if (!cancelled) applyMetadata(resolved);
      });
    } else {
      void resolveArtworkEntries(track.cover).then((resolved) => {
        if (!cancelled) applyMetadata(resolved);
      });
    }

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.track.id, opts.track.title, opts.track.artist, opts.track.album, opts.track.cover, opts.track.durationSec, opts.track.isHiRes]);

  // Keep OS playbackState, silent keep-alive <audio> (for synth/Hi-Res/app-decoded Dolby),
  // and wall-clock synth anchor synchronized.
  useEffect(() => {
    const durationSec = Math.max(1, opts.track.durationSec || 180);
    const currentPosSec = Math.max(0, Math.min(durationSec, (opts.progressPct / 100) * durationSec));

    synthAnchorRef.current = {
      trackId: opts.track.id,
      startedAtMs: Date.now(),
      startPosSec: currentPosSec,
      rate: opts.playbackRate,
      playing: opts.isPlaying,
    };

    const playbackState: MediaSessionPlaybackState = opts.isPlaying ? 'playing' : 'paused';
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = playbackState;
      } catch {
        // ignore
      }
    }
    window.MatizNativeMedia?.updatePlaybackState?.(playbackState);

    const syncKeepAlive = () => {
      const needKeepAlive = optsRef.current.isPlaying && !optsRef.current.hasActiveMediaElement();
      setSilentKeepAliveActive(needKeepAlive);
      pushPosition();
    };

    syncKeepAlive();
    // Re-check shortly after async FLAC/WAV/Dolby decode decides between <audio> and AudioBuffer.
    const settleId = window.setTimeout(syncKeepAlive, 350);

    return () => {
      window.clearTimeout(settleId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.isPlaying, opts.track.id, opts.track.url, opts.playbackRate]);

  // Low-frequency drift correction (every 5s while playing) — never runs at 60/120fps.
  useEffect(() => {
    if (!opts.isPlaying) return;
    const id = window.setInterval(() => {
      const needKeepAlive = optsRef.current.isPlaying && !optsRef.current.hasActiveMediaElement();
      setSilentKeepAliveActive(needKeepAlive);
      pushPosition();
    }, 5000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.isPlaying, opts.track.id, opts.playbackRate]);
}
