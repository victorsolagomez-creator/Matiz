import {
  decodeAc3ToAudioBuffer,
  isHardwareCodecSupported,
  probeDolbySource,
  probeHardwareDolbyCapabilities,
  wrapRawDolbyInMp4,
  type DolbyCodec,
  type DolbyHardwareCapabilities,
  type DolbyMetadata,
} from './dolbyAudio';

export type SynthProfile = 'refraccion' | 'horizonte' | 'patio';
export type SupportedSampleRate = 44100 | 48000 | 88200 | 96000;
export type SupportedBitDepth = 16 | 24 | 32;

export interface AudioFormatInfo {
  targetSampleRate: SupportedSampleRate;
  actualSampleRate: number;
  bitDepth: SupportedBitDepth;
  channels: number;
  detectedSourceRate: number | null;
  detectedSourceBitDepth: number | null;
  isLossless: boolean;
  eqBypassed: boolean;
  transport: 'none' | 'pcm-direct' | 'buffer' | 'element' | 'hardware-dolby' | 'dolby-app';
  dolbyCodec?: DolbyCodec | null;
  dolbyLayout?: string | null;
  decodingMode?: 'hardware' | 'app' | 'pcm' | 'standard';
}

interface SourceMeta {
  sampleRate: number | null;
  bitDepth: number | null;
  channels: number | null;
  container: 'wav' | 'flac' | 'aiff' | 'dolby' | 'other';
  isLossless: boolean;
}

export interface EqBands {
  sub: number;    // 60 Hz (-12..12 dB)
  bass: number;   // 230 Hz
  mid: number;    // 910 Hz
  high: number;   // 3.6 kHz
  air: number;    // 14 kHz
}

export const EQ_PRESETS: Record<'plano' | 'graves' | 'vocal' | 'estudio', EqBands> = {
  plano: { sub: 0, bass: 0, mid: 0, high: 0, air: 0 },
  graves: { sub: 7, bass: 5, mid: -1, high: 1, air: 2 },
  vocal: { sub: -2, bass: 0, mid: 5, high: 4, air: 2 },
  estudio: { sub: 3, bass: 2, mid: 0, high: 3, air: 5 },
};

const CHORD_PROGRESSIONS: Record<SynthProfile, number[][]> = {
  refraccion: [
    [130.81, 196.0, 246.94, 329.63], // Cmaj7
    [110.0, 164.81, 220.0, 261.63],  // Am7
    [146.83, 220.0, 261.63, 349.23], // Dm7
    [98.0, 146.83, 196.0, 246.94],   // G6
  ],
  horizonte: [
    [174.61, 220.0, 261.63, 329.63], // Fmaj7
    [164.81, 196.0, 246.94, 293.66], // Em7
    [146.83, 174.61, 220.0, 261.63], // Dm7
    [130.81, 196.0, 246.94, 329.63], // Cmaj7
  ],
  patio: [
    [146.83, 220.0, 293.66, 369.99], // Dmaj7
    [123.47, 185.0, 220.0, 293.66],  // Bm7
    [98.0, 146.83, 196.0, 246.94],   // Gmaj7
    [110.0, 164.81, 220.0, 277.18],  // A6
  ],
};

const EQ_FREQS = [60, 230, 910, 3600, 14000] as const;
const TARGET_CHANNELS = 2 as const;
const PCM16_HALF_SCALE = 32768;
const PCM16_MAX = 32767 / PCM16_HALF_SCALE;
const MAX_LOSSLESS_BUFFER_BYTES = 180 * 1024 * 1024; // 180 MB RAM safety guard

function isEqFlat(eq: EqBands): boolean {
  return (
    eq.sub === 0 &&
    eq.bass === 0 &&
    eq.mid === 0 &&
    eq.high === 0 &&
    eq.air === 0
  );
}

function mapSupportedSampleRate(
  rate: number | null | undefined,
  fallback: SupportedSampleRate
): SupportedSampleRate {
  if (rate === 96000) return 96000;
  if (rate === 88200) return 88200;
  if (rate === 48000) return 48000;
  if (rate === 44100) return 44100;
  return fallback;
}

function mapSupportedBitDepth(
  bps: number | null | undefined,
  fallback: SupportedBitDepth
): SupportedBitDepth {
  if (bps === 32) return 32;
  if (bps === 24) return 24;
  if (bps === 16) return 16;
  return fallback;
}

function buildPcm16Curve(): Float32Array<ArrayBuffer> {
  // Exact 1:1 grid for signed 16-bit linear PCM [-32768..32767] (65,537 points, ~256 KB).
  // Used only for non-lossless synth 16-bit mode — never applied to real lossless files.
  const size = 65537;
  const curve = new Float32Array(new ArrayBuffer(size * Float32Array.BYTES_PER_ELEMENT));
  for (let i = 0; i < size; i++) {
    const x = i / PCM16_HALF_SCALE - 1;
    const quantized = Math.round(x * PCM16_HALF_SCALE) / PCM16_HALF_SCALE;
    curve[i] = Math.max(-1, Math.min(PCM16_MAX, quantized));
  }
  return curve;
}

/**
 * Lightweight 128-byte header probe for lossless WAV, FLAC, and AIFF files.
 * Reads only the opening bytes so multi-hundred-MB tracks never spike RAM or stutter.
 */
async function probeLosslessHeader(file: File): Promise<SourceMeta> {
  try {
    const headerBuf = await file.slice(0, 128).arrayBuffer();
    const view = new DataView(headerBuf);
    const len = view.byteLength;

    // WAV: "RIFF" .... "WAVE"
    if (
      len >= 44 &&
      view.getUint32(0, false) === 0x52494646 &&
      view.getUint32(8, false) === 0x57415645
    ) {
      let offset = 12;
      while (offset + 8 <= len) {
        const chunkId = view.getUint32(offset, false);
        const chunkSize = view.getUint32(offset + 4, true);
        if (chunkId === 0x666d7420 && offset + 24 <= len) {
          // "fmt "
          const audioFormat = view.getUint16(offset + 8, true);
          const channels = view.getUint16(offset + 10, true);
          const sampleRate = view.getUint32(offset + 12, true);
          const bitDepth = view.getUint16(offset + 22, true);
          let isPcm = audioFormat === 1 || audioFormat === 3;
          if (audioFormat === 0xfffe && offset + 34 <= len) {
            const subFmt = view.getUint16(offset + 32, true);
            isPcm = subFmt === 1 || subFmt === 3;
          }
          return {
            sampleRate,
            bitDepth,
            channels,
            container: 'wav',
            isLossless: isPcm,
          };
        }
        if (chunkSize === 0) break;
        offset += 8 + chunkSize + (chunkSize & 1);
      }
    }

    // FLAC: "fLaC" followed by STREAMINFO block (type 0)
    if (len >= 26 && view.getUint32(0, false) === 0x664c6143) {
      const blockHeader = view.getUint8(4);
      const blockType = blockHeader & 0x7f;
      if (blockType === 0) {
        const b0 = view.getUint8(18);
        const b1 = view.getUint8(19);
        const b2 = view.getUint8(20);
        const b3 = view.getUint8(21);
        const sampleRate = (b0 << 12) | (b1 << 4) | (b2 >> 4);
        const channels = ((b2 >> 1) & 0x07) + 1;
        const bitDepth = (((b2 & 0x01) << 4) | (b3 >> 4)) + 1;
        return {
          sampleRate,
          bitDepth,
          channels,
          container: 'flac',
          isLossless: true,
        };
      }
    }

    // AIFF / AIFC: "FORM" .... "AIFF" | "AIFC"
    if (
      len >= 54 &&
      view.getUint32(0, false) === 0x464f524d &&
      (view.getUint32(8, false) === 0x41494646 || view.getUint32(8, false) === 0x41494643)
    ) {
      let offset = 12;
      while (offset + 8 <= len) {
        const chunkId = view.getUint32(offset, false);
        const chunkSize = view.getUint32(offset + 4, false);
        if (chunkId === 0x434f4d4d && offset + 26 <= len) {
          // "COMM"
          const channels = view.getInt16(offset + 8, false);
          const bitDepth = view.getInt16(offset + 14, false);
          // IEEE 80-bit extended float sample rate (10 bytes at offset + 16)
          const exp = ((view.getUint16(offset + 16, false) & 0x7fff) - 16383) - 31;
          const mantissaHi = view.getUint32(offset + 18, false);
          const sampleRate = Math.round(mantissaHi * Math.pow(2, exp));
          return {
            sampleRate: Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : null,
            bitDepth,
            channels,
            container: 'aiff',
            isLossless: view.getUint32(8, false) === 0x41494646,
          };
        }
        if (chunkSize === 0) break;
        offset += 8 + chunkSize + (chunkSize & 1);
      }
    }
  } catch {
    // Fallback gracefully
  }

  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'flac' || ext === 'wav' || ext === 'aiff' || ext === 'aif' || ext === 'alac') {
    return {
      sampleRate: null,
      bitDepth: null,
      channels: null,
      container: ext === 'wav' ? 'wav' : ext === 'flac' ? 'flac' : ext === 'aiff' || ext === 'aif' ? 'aiff' : 'other',
      isLossless: true,
    };
  }
  return {
    sampleRate: null,
    bitDepth: null,
    channels: null,
    container: 'other',
    isLossless: false,
  };
}

/**
 * Bit-exact uncompressed RIFF/WAVE PCM decoder directly into an AudioBuffer at the file's
 * native sample rate (supports 16-bit, 24-bit, 32-bit int PCM & 32-bit IEEE float PCM).
 * Avoids browser HTMLAudioElement or decodeAudioData silent downsampling.
 */
function decodeWavPcmDirect(
  arrayBuffer: ArrayBuffer,
  ctx: AudioContext
): { buffer: AudioBuffer; sampleRate: number; bitDepth: number; channels: number } | null {
  try {
    const view = new DataView(arrayBuffer);
    const len = view.byteLength;
    if (
      len < 44 ||
      view.getUint32(0, false) !== 0x52494646 ||
      view.getUint32(8, false) !== 0x57415645
    ) {
      return null;
    }

    let offset = 12;
    let audioFormat = 0;
    let channels = 0;
    let sampleRate = 0;
    let bitDepth = 0;
    let dataOffset = -1;
    let dataSize = 0;

    while (offset + 8 <= len) {
      const chunkId = view.getUint32(offset, false);
      const chunkSize = view.getUint32(offset + 4, true);
      if (chunkId === 0x666d7420 && offset + 24 <= len) {
        audioFormat = view.getUint16(offset + 8, true);
        channels = view.getUint16(offset + 10, true);
        sampleRate = view.getUint32(offset + 12, true);
        bitDepth = view.getUint16(offset + 22, true);
        if (audioFormat === 0xfffe && offset + 34 <= len) {
          audioFormat = view.getUint16(offset + 32, true);
        }
      } else if (chunkId === 0x64617461) {
        dataOffset = offset + 8;
        dataSize = Math.min(chunkSize, len - dataOffset);
        break;
      }
      if (chunkSize === 0 && offset + 8 >= len) break;
      offset += 8 + chunkSize + (chunkSize & 1);
    }

    if (
      dataOffset < 0 ||
      dataSize <= 0 ||
      channels < 1 ||
      sampleRate < 8000 ||
      (audioFormat !== 1 && audioFormat !== 3)
    ) {
      return null;
    }

    const bytesPerSample = bitDepth / 8;
    if (
      (audioFormat === 1 && bitDepth !== 16 && bitDepth !== 24 && bitDepth !== 32) ||
      (audioFormat === 3 && bitDepth !== 32)
    ) {
      return null;
    }

    const frameAlign = channels * bytesPerSample;
    const frameCount = Math.floor(dataSize / frameAlign);
    if (frameCount <= 0) return null;

    const buffer = ctx.createBuffer(channels, frameCount, sampleRate);
    const channelData: Float32Array[] = [];
    for (let ch = 0; ch < channels; ch++) {
      channelData.push(buffer.getChannelData(ch));
    }

    if (audioFormat === 3 && bitDepth === 32) {
      let pos = dataOffset;
      for (let i = 0; i < frameCount; i++) {
        for (let ch = 0; ch < channels; ch++) {
          channelData[ch][i] = view.getFloat32(pos, true);
          pos += 4;
        }
      }
    } else if (bitDepth === 16) {
      let pos = dataOffset;
      for (let i = 0; i < frameCount; i++) {
        for (let ch = 0; ch < channels; ch++) {
          channelData[ch][i] = view.getInt16(pos, true) / 32768;
          pos += 2;
        }
      }
    } else if (bitDepth === 24) {
      const bytes = new Uint8Array(arrayBuffer);
      let pos = dataOffset;
      for (let i = 0; i < frameCount; i++) {
        for (let ch = 0; ch < channels; ch++) {
          let val = bytes[pos] | (bytes[pos + 1] << 8) | (bytes[pos + 2] << 16);
          if (val & 0x800000) val |= ~0xffffff;
          channelData[ch][i] = val / 8388608;
          pos += 3;
        }
      }
    } else if (bitDepth === 32) {
      let pos = dataOffset;
      for (let i = 0; i < frameCount; i++) {
        for (let ch = 0; ch < channels; ch++) {
          channelData[ch][i] = view.getInt32(pos, true) / 2147483648;
          pos += 4;
        }
      }
    }

    return { buffer, sampleRate, bitDepth, channels };
  } catch {
    return null;
  }
}

class MatizAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private pcm16Shaper: WaveShaperNode | null = null;
  private pcm16Curve: Float32Array<ArrayBuffer> | null = null;
  private analyser: AnalyserNode | null = null;
  private filters: BiquadFilterNode[] = [];
  private signalInputBus: GainNode | null = null;

  // Streaming element path (lossy files, oversized lossless files, or hardware Dolby offload)
  private audioEl: HTMLAudioElement | null = null;
  private mediaSource: MediaElementAudioSourceNode | null = null;
  private hwDolbyEl: HTMLAudioElement | null = null;

  // Direct lossless AudioBuffer path (bit-exact WAV PCM / native FLAC/AIFF / app-decoded Dolby)
  private activeBuffer: AudioBuffer | null = null;
  private activeBufferUrl: string | null = null;
  private bufferSource: AudioBufferSourceNode | null = null;
  private bufferOffsetSec = 0;
  private bufferStartedAtCtx = 0;
  private bufferRafId: number | null = null;
  private bufferManualStop = false;
  private decodeToken = 0;

  // Synth ambient path
  private synthTimer: number | null = null;
  private activeOscs: OscillatorNode[] = [];
  private synthGain: GainNode | null = null;
  private chordStep = 0;

  private mode: 'none' | 'synth' | 'file' = 'none';
  private transport: AudioFormatInfo['transport'] = 'none';
  private activeUrl: string | null = null;
  private activeProfile: SynthProfile = 'refraccion';
  private playbackRate = 1;
  private volume = 0.72;
  private eq: EqBands = EQ_PRESETS.plano;
  private freqBuffer: Uint8Array<ArrayBuffer> | null = null;
  private fileOnEnded: (() => void) | null = null;
  private fileOnTimePct: ((pct: number) => void) | null = null;

  // Lossless & Dolby multi-rate capability: 44.1 / 48 / 88.2 / 96 kHz & 16 / 24 / 32-bit PCM
  private targetSampleRate: SupportedSampleRate = 48000;
  private bitDepth: SupportedBitDepth = 24;
  private detectedSourceRate: number | null = null;
  private detectedSourceBitDepth: number | null = null;
  private detectedChannels: number = TARGET_CHANNELS;
  private activeIsLossless = false;
  private activeDolbyCodec: DolbyCodec | null = null;
  private activeDolbyLayout: string | null = null;
  private activeDecodingMode: AudioFormatInfo['decodingMode'] = 'standard';
  private localMeta = new Map<string, SourceMeta>();
  private localFiles = new Map<string, File>();
  private dolbyMeta = new Map<string, DolbyMetadata>();
  private dolbyMp4Urls = new Map<string, string>();
  private dolbyHwCaps: DolbyHardwareCapabilities | null = null;

  private createAudioContext(
    AudioCtx: typeof AudioContext,
    sampleRate: SupportedSampleRate
  ): AudioContext {
    try {
      return new AudioCtx({
        sampleRate,
        latencyHint: 'playback',
      });
    } catch {
      // Exact integer 2:1 fallback if hardware caps output below 88.2 / 96 kHz
      if (sampleRate === 96000) {
        try {
          return new AudioCtx({ sampleRate: 48000, latencyHint: 'playback' });
        } catch {
          // continue
        }
      } else if (sampleRate === 88200) {
        try {
          return new AudioCtx({ sampleRate: 44100, latencyHint: 'playback' });
        } catch {
          // continue
        }
      }
      try {
        return new AudioCtx({ latencyHint: 'playback' });
      } catch {
        return new AudioCtx();
      }
    }
  }

  /**
   * Routes signal either through the pure bit-transparent bypass (lossless + flat EQ)
   * or through the 5-band EQ + transparent safety limiter (+ optional 16-bit synth stage).
   */
  private routeProcessingChain() {
    if (!this.signalInputBus || !this.masterGain || !this.limiter || !this.ctx || this.filters.length < 5) {
      return;
    }

    try {
      this.signalInputBus.disconnect();
    } catch {
      // ignore
    }
    try {
      this.limiter.disconnect();
    } catch {
      // ignore
    }
    if (this.pcm16Shaper) {
      try {
        this.pcm16Shaper.disconnect();
      } catch {
        // ignore
      }
    }

    const eqBypassed = this.activeIsLossless && isEqFlat(this.eq);

    if (eqBypassed) {
      // True bit-transparent lossless path: no EQ, no DynamicsCompressor, no WaveShaper
      this.signalInputBus.connect(this.masterGain);
      return;
    }

    // Active EQ / processing path
    this.signalInputBus.connect(this.filters[0]);

    if (!this.activeIsLossless && this.bitDepth === 16) {
      if (!this.pcm16Curve) this.pcm16Curve = buildPcm16Curve();
      if (!this.pcm16Shaper) {
        const shaper = this.ctx.createWaveShaper();
        shaper.curve = this.pcm16Curve;
        shaper.oversample = 'none';
        this.pcm16Shaper = shaper;
      }
      this.limiter.connect(this.pcm16Shaper);
      this.pcm16Shaper.connect(this.masterGain);
    } else {
      // Full native float32 (24-bit+ mantissa) headroom — zero re-quantization on lossless files
      this.limiter.connect(this.masterGain);
    }
  }

  private stopBufferSource(resetOffset: boolean) {
    if (this.bufferRafId !== null) {
      window.cancelAnimationFrame(this.bufferRafId);
      this.bufferRafId = null;
    }
    if (this.bufferSource) {
      if (!resetOffset && this.ctx) {
        const elapsed = Math.max(0, (this.ctx.currentTime - this.bufferStartedAtCtx) * this.playbackRate);
        const dur = this.activeBuffer?.duration ?? 0;
        this.bufferOffsetSec = dur > 0 ? Math.min(dur, this.bufferOffsetSec + elapsed) : this.bufferOffsetSec + elapsed;
      }
      this.bufferManualStop = true;
      try {
        this.bufferSource.onended = null;
        this.bufferSource.stop();
      } catch {
        // ignore already stopped
      }
      try {
        this.bufferSource.disconnect();
      } catch {
        // ignore
      }
      this.bufferSource = null;
    }
    if (resetOffset) {
      this.bufferOffsetSec = 0;
    }
  }

  private startBufferProgressLoop() {
    if (this.bufferRafId !== null) {
      window.cancelAnimationFrame(this.bufferRafId);
      this.bufferRafId = null;
    }
    const tick = () => {
      if (!this.bufferSource || !this.activeBuffer || !this.ctx || this.mode !== 'file') {
        this.bufferRafId = null;
        return;
      }
      const dur = this.activeBuffer.duration;
      if (dur > 0 && this.fileOnTimePct) {
        const pos = this.bufferOffsetSec + Math.max(0, (this.ctx.currentTime - this.bufferStartedAtCtx) * this.playbackRate);
        this.fileOnTimePct(Math.max(0, Math.min(100, (pos / dur) * 100)));
      }
      this.bufferRafId = window.requestAnimationFrame(tick);
    };
    this.bufferRafId = window.requestAnimationFrame(tick);
  }

  private playBufferFromOffset(offsetSec: number) {
    if (!this.ctx || !this.signalInputBus || !this.activeBuffer) return;
    this.stopBufferSource(false);

    const dur = this.activeBuffer.duration;
    const safeOffset = Math.max(0, Math.min(Math.max(0, dur - 0.01), offsetSec));
    const source = this.ctx.createBufferSource();
    source.buffer = this.activeBuffer;
    source.playbackRate.value = this.playbackRate;
    source.connect(this.signalInputBus);

    this.bufferManualStop = false;
    this.bufferOffsetSec = safeOffset;
    this.bufferStartedAtCtx = this.ctx.currentTime;
    source.onended = () => {
      if (this.bufferManualStop) return;
      if (this.bufferSource === source) {
        this.bufferSource = null;
      }
      if (this.bufferRafId !== null) {
        window.cancelAnimationFrame(this.bufferRafId);
        this.bufferRafId = null;
      }
      this.bufferOffsetSec = 0;
      this.fileOnEnded?.();
    };

    this.bufferSource = source;
    source.start(0, safeOffset);
    this.startBufferProgressLoop();
  }

  private teardownGraph(keepBuffer = false) {
    this.stopSynth();
    this.stopBufferSource(!keepBuffer);
    if (!keepBuffer) {
      this.activeBuffer = null;
      this.activeBufferUrl = null;
    }
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.onended = null;
      this.audioEl.ontimeupdate = null;
      this.audioEl.onerror = null;
      this.audioEl.removeAttribute('src');
      this.audioEl.load();
      this.audioEl = null;
    }
    if (this.hwDolbyEl) {
      this.hwDolbyEl.pause();
      this.hwDolbyEl.onended = null;
      this.hwDolbyEl.ontimeupdate = null;
      this.hwDolbyEl.onerror = null;
      this.hwDolbyEl.removeAttribute('src');
      this.hwDolbyEl.load();
      this.hwDolbyEl = null;
    }
    if (this.mediaSource) {
      try {
        this.mediaSource.disconnect();
      } catch {
        // ignore
      }
      this.mediaSource = null;
    }
    if (this.pcm16Shaper) {
      try {
        this.pcm16Shaper.disconnect();
      } catch {
        // ignore
      }
      this.pcm16Shaper = null;
    }
    if (this.signalInputBus) {
      try {
        this.signalInputBus.disconnect();
      } catch {
        // ignore
      }
      this.signalInputBus = null;
    }
    if (this.ctx) {
      const old = this.ctx;
      this.ctx = null;
      void old.close().catch(() => {});
    }
    this.limiter = null;
    this.masterGain = null;
    this.analyser = null;
    this.filters = [];
    this.synthGain = null;
    this.freqBuffer = null;
  }

  private ensureGraph(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      const ctx = this.createAudioContext(AudioCtx, this.targetSampleRate);

      // Unity input bus lets us switch cleanly between bit-exact lossless bypass and EQ path
      const inputBus = ctx.createGain();
      inputBus.gain.value = 1.0;

      const maxOutCh = Math.max(TARGET_CHANNELS, ctx.destination.maxChannelCount || TARGET_CHANNELS);
      const activeCh = Math.min(maxOutCh, Math.max(TARGET_CHANNELS, this.detectedChannels || TARGET_CHANNELS));
      try {
        ctx.destination.channelCount = activeCh;
        ctx.destination.channelInterpretation = 'speakers';
      } catch {
        // Fallback cleanly if destination channelCount is locked
      }

      // Transparent safety limiter (-1 dBTP) engaged only when EQ/processing is active
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -1.0;
      limiter.knee.value = 6.0;
      limiter.ratio.value = 12.0;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.12;
      limiter.channelCount = activeCh;
      limiter.channelCountMode = 'explicit';
      limiter.channelInterpretation = 'speakers';

      const master = ctx.createGain();
      master.gain.value = this.volume;
      master.channelCount = activeCh;
      master.channelCountMode = 'explicit';
      master.channelInterpretation = 'speakers';

      const analyser = ctx.createAnalyser();
      // Maintain ~94 Hz bin spacing at 88.2 / 96 kHz so spectrum bars remain just as responsive
      analyser.fftSize = ctx.sampleRate >= 88200 ? 1024 : 512;
      analyser.smoothingTimeConstant = 0.84;

      const filters = EQ_FREQS.map((freq, idx) => {
        const f = ctx.createBiquadFilter();
        f.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking';
        f.frequency.value = freq;
        f.Q.value = 1.1;
        f.gain.value = 0;
        return f;
      });

      for (let i = 0; i < filters.length - 1; i++) {
        filters[i].connect(filters[i + 1]);
      }
      filters[filters.length - 1].connect(limiter);
      master.connect(analyser);
      analyser.connect(ctx.destination);

      const synthGain = ctx.createGain();
      synthGain.gain.value = 0.28;
      synthGain.connect(inputBus);

      this.ctx = ctx;
      this.signalInputBus = inputBus;
      this.limiter = limiter;
      this.masterGain = master;
      this.analyser = analyser;
      this.filters = filters;
      this.synthGain = synthGain;
      this.freqBuffer = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      this.routeProcessingChain();
      this.applyEq(this.eq);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private ensureAudioEl(): HTMLAudioElement | null {
    const ctx = this.ensureGraph();
    if (!ctx || !this.signalInputBus) return null;
    if (!this.audioEl) {
      const el = new Audio();
      el.crossOrigin = 'anonymous';
      el.preload = 'auto';
      el.preservesPitch = true;
      const src = ctx.createMediaElementSource(el);
      src.connect(this.signalInputBus);
      this.audioEl = el;
      this.mediaSource = src;
    }
    return this.audioEl;
  }

  /**
   * Registers a local File for lossless & Dolby header probing (FLAC, WAV, AIFF,
   * Dolby Digital AC-3, Digital Plus E-AC-3, Atmos, TrueHD, AC-4)
   * and direct hardware/app decoding when selected.
   */
  public async registerLocalFile(url: string, file: File): Promise<void> {
    this.localFiles.set(url, file);
    const [losslessMeta, dolby, hwCaps] = await Promise.all([
      probeLosslessHeader(file),
      probeDolbySource(file),
      probeHardwareDolbyCapabilities(),
    ]);
    this.dolbyHwCaps = hwCaps;

    let meta = losslessMeta;
    if (dolby) {
      this.dolbyMeta.set(url, dolby);
      meta = {
        sampleRate: dolby.sampleRate ?? losslessMeta.sampleRate,
        bitDepth: dolby.isLossless ? 24 : losslessMeta.bitDepth ?? 24,
        channels: dolby.channels ?? losslessMeta.channels,
        container: 'dolby',
        isLossless: dolby.isLossless || losslessMeta.isLossless,
      };
    }

    this.localMeta.set(url, meta);
    if (this.activeUrl === url) {
      this.applySourceMeta(meta, dolby ?? undefined);
    }
  }

  public unregisterLocalFile(url: string): void {
    this.localMeta.delete(url);
    this.localFiles.delete(url);
    this.dolbyMeta.delete(url);
    const wrappedUrl = this.dolbyMp4Urls.get(url);
    if (wrappedUrl) {
      URL.revokeObjectURL(wrappedUrl);
      this.dolbyMp4Urls.delete(url);
    }
    if (this.activeBufferUrl === url) {
      this.stopBufferSource(true);
      this.activeBuffer = null;
      this.activeBufferUrl = null;
    }
  }

  private applySourceMeta(meta: SourceMeta | undefined, dolby?: DolbyMetadata) {
    this.detectedSourceRate = meta?.sampleRate ?? null;
    this.detectedSourceBitDepth = meta?.bitDepth ?? null;
    this.detectedChannels = meta?.channels ?? TARGET_CHANNELS;
    this.activeIsLossless = Boolean(meta?.isLossless);
    this.activeDolbyCodec = dolby?.codec ?? null;
    this.activeDolbyLayout = dolby?.channelLayout ?? null;

    const nextRate = mapSupportedSampleRate(meta?.sampleRate, this.targetSampleRate);
    const nextDepth = mapSupportedBitDepth(meta?.bitDepth, this.bitDepth);

    if (nextRate !== this.targetSampleRate || nextDepth !== this.bitDepth) {
      this.setAudioFormat({ sampleRate: nextRate, bitDepth: nextDepth });
    } else {
      this.syncChannelTopology();
      this.routeProcessingChain();
      if (dolby && this.mode === 'file' && this.transport === 'element' && this.activeUrl && this.fileOnEnded && this.fileOnTimePct) {
        const file = this.localFiles.get(this.activeUrl);
        if (file) {
          const pct =
            this.audioEl && this.audioEl.duration > 0 && Number.isFinite(this.audioEl.duration)
              ? (this.audioEl.currentTime / this.audioEl.duration) * 100
              : 0;
          const token = ++this.decodeToken;
          void this.startDolbyPlayback(
            this.activeUrl,
            file,
            dolby,
            pct,
            token,
            this.fileOnEnded,
            this.fileOnTimePct
          );
          return;
        }
      }
      if (
        meta?.isLossless &&
        meta.container !== 'dolby' &&
        this.mode === 'file' &&
        this.transport === 'element' &&
        this.activeUrl
      ) {
        const file = this.localFiles.get(this.activeUrl);
        if (file && file.size <= MAX_LOSSLESS_BUFFER_BYTES) {
          const pct =
            this.audioEl && this.audioEl.duration > 0 && Number.isFinite(this.audioEl.duration)
              ? (this.audioEl.currentTime / this.audioEl.duration) * 100
              : 0;
          const token = ++this.decodeToken;
          void this.startLosslessDirect(this.activeUrl, file, meta, pct, token);
        }
      }
    }
  }

  private syncChannelTopology() {
    if (!this.ctx || !this.masterGain || !this.limiter) return;
    const maxOutCh = Math.max(TARGET_CHANNELS, this.ctx.destination.maxChannelCount || TARGET_CHANNELS);
    const activeCh = Math.min(maxOutCh, Math.max(TARGET_CHANNELS, this.detectedChannels || TARGET_CHANNELS));
    try {
      this.ctx.destination.channelCount = activeCh;
      this.masterGain.channelCount = activeCh;
      this.limiter.channelCount = activeCh;
    } catch {
      // ignore if fixed by device hardware
    }
  }

  /**
   * Smoothly switches between 44.1 / 48 / 88.2 / 96 kHz and 16 / 24 / 32-bit without breaking playback.
   */
  public setAudioFormat(partial: {
    sampleRate?: SupportedSampleRate;
    bitDepth?: SupportedBitDepth;
  }) {
    const nextRate = partial.sampleRate ?? this.targetSampleRate;
    const nextDepth = partial.bitDepth ?? this.bitDepth;
    const rateChanged = nextRate !== this.targetSampleRate;
    const depthChanged = nextDepth !== this.bitDepth;

    if (!rateChanged && !depthChanged) return;

    this.targetSampleRate = nextRate;
    this.bitDepth = nextDepth;

    if (!this.ctx) return;

    if (!rateChanged && depthChanged) {
      this.routeProcessingChain();
      return;
    }

    const prevMode = this.mode;
    const prevProfile = this.activeProfile;
    const prevUrl = this.activeUrl;
    const prevOnEnded = this.fileOnEnded;
    const prevOnTimePct = this.fileOnTimePct;
    let prevPct = 0;

    if (this.activeBuffer && this.activeBufferUrl === prevUrl && this.activeBuffer.duration > 0) {
      const elapsed =
        this.bufferSource && this.ctx
          ? Math.max(0, (this.ctx.currentTime - this.bufferStartedAtCtx) * this.playbackRate)
          : 0;
      prevPct = Math.min(100, ((this.bufferOffsetSec + elapsed) / this.activeBuffer.duration) * 100);
    } else if (this.audioEl && this.audioEl.duration > 0 && Number.isFinite(this.audioEl.duration)) {
      prevPct = (this.audioEl.currentTime / this.audioEl.duration) * 100;
    }

    this.teardownGraph(false);
    this.ensureGraph();

    if (prevMode === 'synth') {
      this.startSynth(prevProfile);
    } else if (prevMode === 'file' && prevUrl && prevOnEnded && prevOnTimePct) {
      this.activeUrl = null;
      this.startFile(prevUrl, prevPct, prevOnEnded, prevOnTimePct);
    }
  }

  private stopSynth() {
    if (this.synthTimer !== null) {
      window.clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
    const now = this.ctx?.currentTime ?? 0;
    for (const osc of this.activeOscs) {
      try {
        osc.stop(now + 0.08);
      } catch {
        // ignore already stopped
      }
      try {
        osc.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeOscs = [];
  }

  private triggerChord(profile: SynthProfile) {
    if (!this.ctx || !this.synthGain) return;
    const prog = CHORD_PROGRESSIONS[profile] || CHORD_PROGRESSIONS.refraccion;
    const freqs = prog[this.chordStep % prog.length];
    this.chordStep += 1;

    const now = this.ctx.currentTime;
    const dur = Math.max(2.0, 4.2 / this.playbackRate);

    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      const lp = this.ctx.createBiquadFilter();
      osc.type = profile === 'patio' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.detune.setValueAtTime((Math.random() - 0.5) * 6, now);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(profile === 'horizonte' ? 900 : 1200, now);

      env.gain.setValueAtTime(0.0001, now);
      env.gain.exponentialRampToValueAtTime(0.16, now + 0.75);
      env.gain.exponentialRampToValueAtTime(0.09, now + dur * 0.65);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.25);

      osc.connect(lp);
      lp.connect(env);
      env.connect(this.synthGain);

      osc.start(now);
      osc.stop(now + dur + 0.3);
      this.activeOscs.push(osc);
      osc.onended = () => {
        this.activeOscs = this.activeOscs.filter((o) => o !== osc);
        try {
          osc.disconnect();
          lp.disconnect();
          env.disconnect();
        } catch {
          // ignore
        }
      };
    }
  }

  public startSynth(profile: SynthProfile) {
    this.decodeToken += 1;
    this.stopFile();
    this.stopBufferSource(true);
    this.activeIsLossless = false;
    this.transport = 'none';
    this.detectedSourceRate = null;
    this.detectedSourceBitDepth = null;
    this.detectedChannels = TARGET_CHANNELS;
    const ctx = this.ensureGraph();
    if (!ctx) return;
    this.routeProcessingChain();
    if (this.mode === 'synth' && this.activeProfile === profile && this.synthTimer !== null) {
      return;
    }
    this.stopSynth();
    this.mode = 'synth';
    this.activeProfile = profile;
    this.triggerChord(profile);
    const intervalMs = Math.max(1800, Math.round(3800 / this.playbackRate));
    this.synthTimer = window.setInterval(() => {
      if (this.mode === 'synth') this.triggerChord(this.activeProfile);
    }, intervalMs);
  }

  private startElementPlayback(
    url: string,
    progressPct: number,
    onEnded: () => void,
    onTimePct: (pct: number) => void
  ) {
    const el = this.ensureAudioEl();
    if (!el) return;
    this.transport = 'element';
    this.mode = 'file';
    if (this.activeUrl !== url) {
      this.activeUrl = url;
      el.src = url;
    }
    el.playbackRate = this.playbackRate;
    el.onended = onEnded;
    el.ontimeupdate = () => {
      if (el.duration > 0 && Number.isFinite(el.duration)) {
        onTimePct((el.currentTime / el.duration) * 100);
      }
    };
    const seekWhenReady = () => {
      if (el.duration > 0 && Number.isFinite(el.duration)) {
        const target = (progressPct / 100) * el.duration;
        if (Math.abs(el.currentTime - target) > 1.2) {
          el.currentTime = target;
        }
      }
    };
    if (el.readyState >= 1) seekWhenReady();
    else el.addEventListener('loadedmetadata', seekWhenReady, { once: true });
    void el.play().catch(() => {});
  }

  private async startLosslessDirect(
    url: string,
    file: File,
    meta: SourceMeta,
    progressPct: number,
    token: number
  ) {
    this.stopFile();
    this.mode = 'file';
    this.activeUrl = url;

    // Fast path: resume already decoded AudioBuffer for this exact track
    if (this.activeBuffer && this.activeBufferUrl === url && this.ctx) {
      const startSec = (progressPct / 100) * this.activeBuffer.duration;
      this.routeProcessingChain();
      this.playBufferFromOffset(startSec);
      return;
    }

    try {
      const arrayBuf = await file.arrayBuffer();
      if (token !== this.decodeToken || this.mode !== 'file') return;

      const ctx = this.ensureGraph();
      if (!ctx) return;

      // 1) WAV: true bit-exact PCM extraction at exact native sample rate & bit depth
      if (meta.container === 'wav') {
        const decodedWav = decodeWavPcmDirect(arrayBuf, ctx);
        if (decodedWav) {
          if (token !== this.decodeToken || this.mode !== 'file') return;
          this.activeBuffer = decodedWav.buffer;
          this.activeBufferUrl = url;
          this.detectedSourceRate = decodedWav.sampleRate;
          this.detectedSourceBitDepth = decodedWav.bitDepth;
          this.detectedChannels = decodedWav.channels;
          this.activeIsLossless = true;
          this.transport = 'pcm-direct';
          this.activeDecodingMode = 'pcm';
          this.routeProcessingChain();
          this.playBufferFromOffset((progressPct / 100) * decodedWav.buffer.duration);
          return;
        }
      }

      // 2) FLAC / AIFF / ALAC / native OS-backed decodeAudioData
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      if (token !== this.decodeToken || this.mode !== 'file') return;
      this.activeBuffer = decoded;
      this.activeBufferUrl = url;
      this.detectedChannels = decoded.numberOfChannels;
      this.activeIsLossless = true;
      this.transport = 'buffer';
      this.activeDecodingMode = 'app';
      this.syncChannelTopology();
      this.routeProcessingChain();
      this.playBufferFromOffset((progressPct / 100) * decoded.duration);
    } catch {
      if (token !== this.decodeToken || this.mode !== 'file') return;
      // Graceful fallback to streaming HTMLAudioElement if codec isn't supported by decodeAudioData
      if (this.fileOnEnded && this.fileOnTimePct) {
        this.startElementPlayback(url, progressPct, this.fileOnEnded, this.fileOnTimePct);
      }
    }
  }

  private startHardwareDolbyElement(
    playbackUrl: string,
    originalUrl: string,
    dolby: DolbyMetadata,
    progressPct: number,
    onEnded: () => void,
    onTimePct: (pct: number) => void,
    onUnsupported: () => void
  ) {
    if (!this.hwDolbyEl) {
      const el = new Audio();
      el.crossOrigin = 'anonymous';
      el.preload = 'auto';
      el.preservesPitch = true;
      this.hwDolbyEl = el;
    }
    const el = this.hwDolbyEl;
    this.transport = 'hardware-dolby';
    this.activeDecodingMode = 'hardware';
    this.activeDolbyCodec = dolby.codec;
    this.activeDolbyLayout = dolby.channelLayout;
    this.mode = 'file';
    this.activeUrl = originalUrl;

    el.volume = this.volume;
    el.playbackRate = this.playbackRate;
    el.onended = onEnded;
    el.ontimeupdate = () => {
      if (el.duration > 0 && Number.isFinite(el.duration)) {
        onTimePct((el.currentTime / el.duration) * 100);
      }
    };
    el.onerror = () => {
      onUnsupported();
    };
    if (el.src !== playbackUrl) {
      el.src = playbackUrl;
    }
    const seekWhenReady = () => {
      if (el.duration > 0 && Number.isFinite(el.duration)) {
        const target = (progressPct / 100) * el.duration;
        if (Math.abs(el.currentTime - target) > 1.2) {
          el.currentTime = target;
        }
      }
    };
    if (el.readyState >= 1) seekWhenReady();
    else el.addEventListener('loadedmetadata', seekWhenReady, { once: true });

    void el.play().catch(() => {
      onUnsupported();
    });
  }

  private async startDolbyPlayback(
    url: string,
    file: File,
    dolby: DolbyMetadata,
    progressPct: number,
    token: number,
    onEnded: () => void,
    onTimePct: (pct: number) => void
  ) {
    this.stopFile();
    this.mode = 'file';
    this.activeUrl = url;
    this.activeDolbyCodec = dolby.codec;
    this.activeDolbyLayout = dolby.channelLayout;

    // Fast path: reuse decoded AudioBuffer for this exact track
    if (this.activeBuffer && this.activeBufferUrl === url && this.ctx) {
      this.transport = 'dolby-app';
      this.activeDecodingMode = 'app';
      this.routeProcessingChain();
      this.playBufferFromOffset((progressPct / 100) * this.activeBuffer.duration);
      return;
    }

    const hwCaps = this.dolbyHwCaps ?? (await probeHardwareDolbyCapabilities());
    this.dolbyHwCaps = hwCaps;
    if (token !== this.decodeToken || this.mode !== 'file') return;

    const hwSupported = isHardwareCodecSupported(hwCaps, dolby.codec);
    const tryAppDecodeFallback = async () => {
      if (token !== this.decodeToken || this.mode !== 'file') return;
      try {
        const arrayBuf = await file.arrayBuffer();
        if (token !== this.decodeToken || this.mode !== 'file') return;
        const ctx = this.ensureGraph();
        if (!ctx) return;

        // 1) Try native browser/hardware AudioContext.decodeAudioData (handles MP4 AC-3/E-AC-3/Atmos/TrueHD on OS decoders)
        try {
          const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
          if (token !== this.decodeToken || this.mode !== 'file') return;
          this.activeBuffer = decoded;
          this.activeBufferUrl = url;
          this.detectedChannels = decoded.numberOfChannels;
          this.transport = 'dolby-app';
          this.activeDecodingMode = hwSupported ? 'hardware' : 'app';
          this.syncChannelTopology();
          this.routeProcessingChain();
          this.playBufferFromOffset((progressPct / 100) * decoded.duration);
          return;
        } catch {
          // Proceed to software ATSC A/52 / wrapped MP4 decode
        }

        // 2) Software ATSC A/52 (Dolby Digital AC-3) app-level decoder
        if (dolby.rawCodec === 'ac-3' && (dolby.container === 'raw-ac3' || dolby.container === 'wav-spdif')) {
          const ac3Buf = decodeAc3ToAudioBuffer(arrayBuf, ctx, dolby);
          if (ac3Buf) {
            if (token !== this.decodeToken || this.mode !== 'file') return;
            this.activeBuffer = ac3Buf;
            this.activeBufferUrl = url;
            this.detectedChannels = ac3Buf.numberOfChannels;
            this.transport = 'dolby-app';
            this.activeDecodingMode = 'app';
            this.syncChannelTopology();
            this.routeProcessingChain();
            this.playBufferFromOffset((progressPct / 100) * ac3Buf.duration);
            return;
          }
        }

        // 3) Fallback to wrapped MP4 -> decodeAudioData if browser decodes MP4-wrapped AC-3/E-AC-3
        if ((dolby.container === 'raw-ac3' || dolby.container === 'raw-ec3') && arrayBuf.byteLength <= MAX_LOSSLESS_BUFFER_BYTES) {
          const mp4Blob = wrapRawDolbyInMp4(arrayBuf, dolby);
          if (mp4Blob) {
            const mp4Buf = await mp4Blob.arrayBuffer();
            if (token !== this.decodeToken || this.mode !== 'file') return;
            try {
              const decoded = await ctx.decodeAudioData(mp4Buf);
              if (token !== this.decodeToken || this.mode !== 'file') return;
              this.activeBuffer = decoded;
              this.activeBufferUrl = url;
              this.detectedChannels = decoded.numberOfChannels;
              this.transport = 'dolby-app';
              this.activeDecodingMode = 'app';
              this.syncChannelTopology();
              this.routeProcessingChain();
              this.playBufferFromOffset((progressPct / 100) * decoded.duration);
              return;
            } catch {
              // Continue to element playback
            }
          }
        }
      } catch {
        // Fallback cleanly to standard element playback
      }

      if (token === this.decodeToken && this.mode === 'file') {
        this.activeDecodingMode = 'standard';
        this.startElementPlayback(url, progressPct, onEnded, onTimePct);
      }
    };

    // Hardware Dolby path: un-captured native <audio> preserves OS/AVR Spatial Audio, Atmos & hardware offload
    if (hwSupported) {
      let playbackUrl = url;
      if (dolby.container === 'raw-ac3' || dolby.container === 'raw-ec3') {
        let cachedUrl = this.dolbyMp4Urls.get(url);
        if (!cachedUrl && file.size <= MAX_LOSSLESS_BUFFER_BYTES) {
          const rawBuf = await file.arrayBuffer();
          if (token !== this.decodeToken || this.mode !== 'file') return;
          const mp4Blob = wrapRawDolbyInMp4(rawBuf, dolby);
          if (mp4Blob) {
            cachedUrl = URL.createObjectURL(mp4Blob);
            this.dolbyMp4Urls.set(url, cachedUrl);
          }
        }
        if (cachedUrl) playbackUrl = cachedUrl;
      }

      let fellBack = false;
      this.startHardwareDolbyElement(playbackUrl, url, dolby, progressPct, onEnded, onTimePct, () => {
        if (fellBack || token !== this.decodeToken || this.mode !== 'file') return;
        fellBack = true;
        if (this.hwDolbyEl) {
          this.hwDolbyEl.pause();
          this.hwDolbyEl.onerror = null;
          this.hwDolbyEl.removeAttribute('src');
        }
        void tryAppDecodeFallback();
      });
      return;
    }

    await tryAppDecodeFallback();
  }

  public startFile(
    url: string,
    progressPct: number,
    onEnded: () => void,
    onTimePct: (pct: number) => void
  ) {
    this.stopSynth();
    const token = ++this.decodeToken;
    this.fileOnEnded = onEnded;
    this.fileOnTimePct = onTimePct;

    const meta = this.localMeta.get(url);
    const file = this.localFiles.get(url);
    const dolby = this.dolbyMeta.get(url);

    if (meta) {
      this.detectedSourceRate = meta.sampleRate;
      this.detectedSourceBitDepth = meta.bitDepth;
      this.detectedChannels = meta.channels ?? TARGET_CHANNELS;
      this.activeIsLossless = meta.isLossless;
      this.activeDolbyCodec = dolby?.codec ?? null;
      this.activeDolbyLayout = dolby?.channelLayout ?? null;

      const desiredRate = mapSupportedSampleRate(meta.sampleRate, this.targetSampleRate);
      const desiredDepth = mapSupportedBitDepth(meta.bitDepth, this.bitDepth);

      if (desiredRate !== this.targetSampleRate) {
        this.targetSampleRate = desiredRate;
        this.bitDepth = desiredDepth;
        this.teardownGraph(false);
      } else {
        this.bitDepth = desiredDepth;
      }
    } else {
      this.activeIsLossless = false;
      this.activeDolbyCodec = null;
      this.activeDolbyLayout = null;
      this.activeDecodingMode = 'standard';
    }

    // Dolby pipeline (Digital AC-3, Digital Plus E-AC-3, Atmos, TrueHD, AC-4 — Hardware & App)
    if (dolby && file) {
      void this.startDolbyPlayback(url, file, dolby, progressPct, token, onEnded, onTimePct);
      return;
    }

    // True lossless direct pipeline for WAV / FLAC / AIFF / ALAC files within RAM budget
    if (meta?.isLossless && file && file.size <= MAX_LOSSLESS_BUFFER_BYTES) {
      void this.startLosslessDirect(url, file, meta, progressPct, token);
      return;
    }

    // Release previous lossless buffer when switching to a streaming file
    if (this.activeBufferUrl && this.activeBufferUrl !== url) {
      this.stopBufferSource(true);
      this.activeBuffer = null;
      this.activeBufferUrl = null;
    }

    this.activeDecodingMode = 'standard';
    this.routeProcessingChain();
    this.startElementPlayback(url, progressPct, onEnded, onTimePct);
  }

  private stopFile() {
    if (this.audioEl && !this.audioEl.paused) {
      this.audioEl.pause();
    }
    if (this.hwDolbyEl && !this.hwDolbyEl.paused) {
      this.hwDolbyEl.pause();
    }
  }

  public pause() {
    this.decodeToken += 1;
    this.stopSynth();
    this.stopBufferSource(false);
    this.stopFile();
    this.mode = 'none';
  }

  public seekFile(pct: number) {
    const clamped = Math.max(0, Math.min(100, pct));
    if (
      this.activeBuffer &&
      this.activeBufferUrl === this.activeUrl &&
      (this.transport === 'pcm-direct' || this.transport === 'buffer' || this.transport === 'dolby-app')
    ) {
      const targetSec = (clamped / 100) * this.activeBuffer.duration;
      if (this.mode === 'file') {
        this.playBufferFromOffset(targetSec);
      } else {
        this.bufferOffsetSec = targetSec;
      }
      return;
    }
    if (this.hwDolbyEl && this.transport === 'hardware-dolby' && this.hwDolbyEl.duration > 0 && Number.isFinite(this.hwDolbyEl.duration)) {
      this.hwDolbyEl.currentTime = (clamped / 100) * this.hwDolbyEl.duration;
      return;
    }
    if (this.audioEl && this.audioEl.duration > 0 && Number.isFinite(this.audioEl.duration)) {
      this.audioEl.currentTime = (clamped / 100) * this.audioEl.duration;
    }
  }

  public setVolume(vol01: number) {
    this.volume = Math.max(0, Math.min(1, vol01));
    if (this.hwDolbyEl) {
      this.hwDolbyEl.volume = this.volume;
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  public setPlaybackRate(rate: number) {
    this.playbackRate = rate;
    if (this.audioEl) {
      this.audioEl.playbackRate = rate;
    }
    if (this.hwDolbyEl) {
      this.hwDolbyEl.playbackRate = rate;
    }
    if (this.bufferSource && this.ctx) {
      const elapsed = Math.max(0, (this.ctx.currentTime - this.bufferStartedAtCtx) * this.bufferSource.playbackRate.value);
      this.bufferOffsetSec += elapsed;
      this.bufferStartedAtCtx = this.ctx.currentTime;
      this.bufferSource.playbackRate.value = rate;
    }
    if (this.mode === 'synth') {
      const profile = this.activeProfile;
      this.stopSynth();
      this.mode = 'synth';
      this.triggerChord(profile);
      const intervalMs = Math.max(1800, Math.round(3800 / this.playbackRate));
      this.synthTimer = window.setInterval(() => {
        if (this.mode === 'synth') this.triggerChord(this.activeProfile);
      }, intervalMs);
    }
  }

  public applyEq(eq: EqBands) {
    this.eq = eq;
    if (!this.ctx || this.filters.length < 5) return;
    this.routeProcessingChain();
    const vals = [eq.sub, eq.bass, eq.mid, eq.high, eq.air];
    vals.forEach((gain, idx) => {
      this.filters[idx].gain.setTargetAtTime(gain, this.ctx!.currentTime, 0.05);
    });
  }

  public getSpectrumBars(count = 16): number[] {
    if (this.transport === 'hardware-dolby' && this.mode === 'file' && this.hwDolbyEl && !this.hwDolbyEl.paused) {
      const t = this.hwDolbyEl.currentTime || 0;
      const bars: number[] = [];
      for (let i = 0; i < count; i++) {
        const wave = 0.42 + 0.36 * Math.sin(t * 4.2 + i * 0.65) * Math.cos(t * 2.1 + i * 0.3);
        bars.push(Math.max(0.18, Math.min(0.95, wave)));
      }
      return bars;
    }
    if (!this.analyser || !this.freqBuffer || !this.ctx || this.mode === 'none') {
      return new Array(count).fill(0.14);
    }
    this.analyser.getByteFrequencyData(this.freqBuffer);
    const nyquist = this.ctx.sampleRate / 2;
    const minHz = 70;
    const maxHz = this.mode === 'synth' ? 1200 : 12000;
    const bars: number[] = [];

    for (let i = 0; i < count; i++) {
      const t0 = i / count;
      const t1 = (i + 1) / count;
      const f0 = minHz * Math.pow(maxHz / minHz, t0);
      const f1 = minHz * Math.pow(maxHz / minHz, t1);
      const bin0 = Math.max(0, Math.floor((f0 / nyquist) * this.freqBuffer.length));
      const bin1 = Math.min(
        this.freqBuffer.length - 1,
        Math.max(bin0, Math.ceil((f1 / nyquist) * this.freqBuffer.length))
      );

      let peak = 0;
      for (let b = bin0; b <= bin1; b++) {
        if (this.freqBuffer[b] > peak) peak = this.freqBuffer[b];
      }
      const norm = peak / 255;
      const boosted = this.mode === 'synth' ? Math.pow(norm, 0.72) * 1.15 : Math.pow(norm, 0.82);
      bars.push(Math.max(0.14, Math.min(1, boosted)));
    }
    return bars;
  }

  public getAudioFormat(): AudioFormatInfo {
    return {
      targetSampleRate: this.targetSampleRate,
      actualSampleRate: this.ctx?.sampleRate ?? this.targetSampleRate,
      bitDepth: this.bitDepth,
      channels: this.detectedChannels,
      detectedSourceRate: this.detectedSourceRate,
      detectedSourceBitDepth: this.detectedSourceBitDepth,
      isLossless: this.activeIsLossless,
      eqBypassed: this.activeIsLossless && isEqFlat(this.eq),
      transport: this.transport,
      dolbyCodec: this.activeDolbyCodec,
      dolbyLayout: this.activeDolbyLayout,
      decodingMode: this.activeDecodingMode,
    };
  }

  public getDolbyHardwareCapabilities(): DolbyHardwareCapabilities | null {
    return this.dolbyHwCaps;
  }

  public getMediaSourceRef() {
    return this.mediaSource;
  }

  public hasActivePcmStage() {
    return Boolean(this.ctx && (this.activeIsLossless || this.limiter));
  }

  public hasActiveMediaElement(): boolean {
    if (this.transport === 'hardware-dolby' && this.hwDolbyEl && !this.hwDolbyEl.paused) {
      return true;
    }
    if (this.transport === 'element' && this.audioEl && !this.audioEl.paused) {
      return true;
    }
    return false;
  }

  public getRealPosition(): { positionSec: number; durationSec: number } | null {
    if (
      this.activeBuffer &&
      this.activeBufferUrl === this.activeUrl &&
      (this.transport === 'pcm-direct' || this.transport === 'buffer' || this.transport === 'dolby-app')
    ) {
      const durationSec = this.activeBuffer.duration;
      if (durationSec > 0 && Number.isFinite(durationSec)) {
        const elapsed =
          this.bufferSource && this.ctx
            ? Math.max(0, (this.ctx.currentTime - this.bufferStartedAtCtx) * this.playbackRate)
            : 0;
        return {
          positionSec: Math.max(0, Math.min(durationSec, this.bufferOffsetSec + elapsed)),
          durationSec,
        };
      }
    }
    if (
      this.hwDolbyEl &&
      this.transport === 'hardware-dolby' &&
      this.hwDolbyEl.duration > 0 &&
      Number.isFinite(this.hwDolbyEl.duration)
    ) {
      return {
        positionSec: this.hwDolbyEl.currentTime,
        durationSec: this.hwDolbyEl.duration,
      };
    }
    if (
      this.audioEl &&
      this.transport === 'element' &&
      this.audioEl.duration > 0 &&
      Number.isFinite(this.audioEl.duration)
    ) {
      return {
        positionSec: this.audioEl.currentTime,
        durationSec: this.audioEl.duration,
      };
    }
    return null;
  }

  public resumeContext(): void {
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }
}

export const audioEngine = new MatizAudioEngine();
