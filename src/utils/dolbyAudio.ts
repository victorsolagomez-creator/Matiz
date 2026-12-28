/**
 * Dolby Digital (AC-3), Dolby Digital Plus (E-AC-3 / Atmos JOC),
 * Dolby TrueHD (MLP / Atmos) & Dolby AC-4 hardware/app decoding support.
 *
 * Implements:
 * 1. Zero-copy header & container probing (raw bitstreams, MP4/M4A stsd boxes, MKA, SPDIF-WAV).
 * 2. Browser/Hardware capability probing via MediaCapabilities, MediaSource & HTMLAudioElement.
 * 3. Spec-compliant ISOBMFF MP4 remuxer for AC-3 / E-AC-3 so hardware decoders can ingest raw streams.
 * 4. App-level ATSC A/52 (AC-3) software decoder (exponents, bit allocation, mantissas, KBD IMDCT)
 *    for environments without hardware Dolby licenses.
 */

export type DolbyCodec =
  | 'dolby-digital'
  | 'dolby-digital-plus'
  | 'dolby-atmos'
  | 'dolby-truehd'
  | 'dolby-ac4';

export type DolbyRawCodec = 'ac-3' | 'ec-3' | 'mlpa' | 'ac-4';

export interface DolbyMetadata {
  codec: DolbyCodec;
  rawCodec: DolbyRawCodec;
  isAtmos: boolean;
  isLossless: boolean;
  isHiRes: boolean;
  container: 'raw-ac3' | 'raw-ec3' | 'raw-truehd' | 'raw-ac4' | 'mp4' | 'wav-spdif' | 'mka';
  sampleRate: number | null;
  channels: number | null;
  channelLayout: string;
  bitrateKbps: number | null;
  durationSec?: number;
  dac3Payload?: Uint8Array;
  dec3Payload?: Uint8Array;
  dataOffset?: number;
}

export interface DolbyHardwareCapabilities {
  digital: boolean;       // AC-3
  digitalPlus: boolean;   // E-AC-3
  atmos: boolean;         // E-AC-3 JOC / spatial multichannel
  trueHd: boolean;        // MLP / TrueHD
  ac4: boolean;           // Dolby AC-4
  powerEfficient: boolean;
  smooth: boolean;
  supportsRawMp4Wrap: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
// BitReader helper
// ─────────────────────────────────────────────────────────────────────────────

class BitReader {
  private readonly data: Uint8Array;
  private bitPos = 0;

  constructor(data: Uint8Array, byteOffset = 0) {
    this.data = data;
    this.bitPos = byteOffset * 8;
  }

  public get bitsRemaining(): number {
    return this.data.length * 8 - this.bitPos;
  }

  public readBits(count: number): number {
    if (count <= 0) return 0;
    let val = 0;
    for (let i = 0; i < count; i++) {
      const byteIdx = this.bitPos >> 3;
      if (byteIdx >= this.data.length) return val << (count - i);
      const bitIdx = 7 - (this.bitPos & 7);
      val = (val << 1) | ((this.data[byteIdx] >> bitIdx) & 1);
      this.bitPos++;
    }
    return val;
  }

  public readSignedBits(count: number): number {
    const raw = this.readBits(count);
    const signBit = 1 << (count - 1);
    return raw & signBit ? raw - (signBit << 1) : raw;
  }

  public skipBits(count: number): void {
    this.bitPos += count;
  }

  public alignToByte(): void {
    const rem = this.bitPos & 7;
    if (rem !== 0) this.bitPos += 8 - rem;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// ATSC A/52 (AC-3) Constants & Tables
// ─────────────────────────────────────────────────────────────────────────────

const AC3_SAMPLE_RATES = [48000, 44100, 32000, 48000] as const;
const EAC3_HALF_RATES = [24000, 22050, 16000, 48000] as const;

const AC3_BITRATES_KBPS = [
  32, 40, 48, 56, 64, 80, 96, 112, 128, 160,
  192, 224, 256, 320, 384, 448, 512, 576, 640,
] as const;

// Frame size in 16-bit words per [fscod][frmsizecod] (ATSC A/52 Table 5.18)
const AC3_FRAME_WORDS: readonly (readonly number[])[] = [
  // 48 kHz
  [
    64, 64, 80, 80, 96, 96, 112, 112, 128, 128, 160, 160, 192, 192, 224, 224,
    256, 256, 320, 320, 384, 384, 448, 448, 512, 512, 640, 640, 768, 768,
    896, 896, 1024, 1024, 1152, 1152, 1280, 1280,
  ],
  // 44.1 kHz
  [
    69, 70, 87, 88, 104, 105, 121, 122, 139, 140, 174, 175, 208, 209, 243, 244,
    278, 279, 348, 349, 417, 418, 487, 488, 557, 558, 696, 697, 835, 836,
    975, 976, 1114, 1115, 1253, 1254, 1393, 1394,
  ],
  // 32 kHz
  [
    96, 96, 120, 120, 144, 144, 168, 168, 192, 192, 240, 240, 288, 288, 336, 336,
    384, 384, 480, 480, 576, 576, 672, 672, 768, 768, 960, 960, 1152, 1152,
    1344, 1344, 1536, 1536, 1728, 1728, 1920, 1920,
  ],
];

const ACMOD_CHANNELS = [2, 1, 2, 3, 3, 4, 4, 5] as const;

function formatAcmodLayout(acmod: number, lfeon: boolean): string {
  const base = ['1+1', '1.0', '2.0', '3.0', '2/1', '3/1', '2/2', '3/2'][acmod] ?? '2.0';
  if (acmod === 7 && lfeon) return '5.1';
  if (acmod === 6 && lfeon) return '4.1';
  if (acmod === 2 && !lfeon) return '2.0';
  return lfeon ? `${base}.1` : base;
}

function skipPrependedId3(bytes: Uint8Array): number {
  if (
    bytes.length >= 10 &&
    bytes[0] === 0x49 &&
    bytes[1] === 0x44 &&
    bytes[2] === 0x33
  ) {
    const flags = bytes[5];
    const size =
      ((bytes[6] & 0x7f) << 21) |
      ((bytes[7] & 0x7f) << 14) |
      ((bytes[8] & 0x7f) << 7) |
      (bytes[9] & 0x7f);
    return 10 + size + ((flags & 0x10) !== 0 ? 10 : 0);
  }
  return 0;
}

function parseSyncframeHeader(
  bytes: Uint8Array,
  offset: number,
  fileSize?: number
): DolbyMetadata | null {
  if (offset + 12 > bytes.length) return null;
  if (bytes[offset] !== 0x0b || bytes[offset + 1] !== 0x77) return null;

  const bsid = (bytes[offset + 5] >> 3) & 0x1f;

  // Dolby Digital Plus (E-AC-3): bsid 11..16
  if (bsid >= 11 && bsid <= 16) {
    const br = new BitReader(bytes, offset + 2);
    const strmtyp = br.readBits(2);
    const substreamid = br.readBits(3);
    const frmsiz = br.readBits(11);
    const frameBytes = (frmsiz + 1) * 2;
    const fscod = br.readBits(2);
    let fscod2 = 3;
    let numblkscod = 3;
    if (fscod === 3) {
      fscod2 = br.readBits(2);
      numblkscod = 3;
    } else {
      numblkscod = br.readBits(2);
    }
    const acmod = br.readBits(3);
    const lfeon = br.readBits(1) === 1;
    br.skipBits(5); // bsid
    br.skipBits(5); // dialnorm
    if (br.readBits(1)) br.skipBits(8); // compre + compr
    if (acmod === 0) {
      br.skipBits(5);
      if (br.readBits(1)) br.skipBits(8);
    }
    if (strmtyp === 1 && br.readBits(1)) {
      br.skipBits(16); // chanmap
    }
    const sampleRate = fscod === 3 ? EAC3_HALF_RATES[fscod2] : AC3_SAMPLE_RATES[fscod];
    const blocks = [1, 2, 3, 6][numblkscod] ?? 6;
    const samplesPerFrame = blocks * 256;
    const bitrateKbps = Math.round((frameBytes * 8 * sampleRate) / (samplesPerFrame * 1000));
    const channels = ACMOD_CHANNELS[acmod] + (lfeon ? 1 : 0);

    // Check for E-AC-3 Atmos (JOC / dependent substreams or EMDF JOC marker)
    let isAtmos = strmtyp === 1 || substreamid > 0;
    if (!isAtmos && offset + frameBytes + 8 <= bytes.length) {
      if (bytes[offset + frameBytes] === 0x0b && bytes[offset + frameBytes + 1] === 0x77) {
        const nextStrmtyp = (bytes[offset + frameBytes + 2] >> 6) & 0x03;
        if (nextStrmtyp === 1) isAtmos = true;
      }
    }
    // Check for EMDF syncword (0x5838 / 0x01) indicative of JOC payload inside E-AC-3 frame
    if (!isAtmos) {
      const scanEnd = Math.min(bytes.length - 2, offset + frameBytes);
      for (let p = offset + 8; p < scanEnd; p++) {
        if (bytes[p] === 0x58 && bytes[p + 1] === 0x38) {
          isAtmos = true;
          break;
        }
      }
    }

    // Build dec3 payload (ETSI TS 102 366 Annex F): 5 bytes core + optional JOC
    const dec3 = new Uint8Array(isAtmos ? 7 : 5);
    const dataRate = Math.min(0x1fff, Math.max(32, bitrateKbps));
    dec3[0] = (dataRate >> 5) & 0xff;
    dec3[1] = (dataRate & 0x1f) << 3; // num_ind_sub = 0 (1 independent substream)
    const fscodField = fscod === 3 ? 0 : fscod;
    dec3[2] = (fscodField << 6) | ((bsid & 0x1f) << 1);
    dec3[3] = (0 << 4) | (acmod << 1) | (lfeon ? 1 : 0);
    dec3[4] = 0; // num_dep_sub = 0
    if (isAtmos) {
      dec3[5] = 0x01; // flag_ec3_extension_type_a = 1 (JOC Atmos)
      dec3[6] = 0x10; // complexity_index_type_a = 16 objects
    }

    const durationSec =
      fileSize && fileSize > offset && frameBytes > 0
        ? ((fileSize - offset) / frameBytes) * (samplesPerFrame / sampleRate)
        : undefined;

    return {
      codec: isAtmos ? 'dolby-atmos' : 'dolby-digital-plus',
      rawCodec: 'ec-3',
      isAtmos,
      isLossless: false,
      isHiRes: false,
      container: 'raw-ec3',
      sampleRate,
      channels,
      channelLayout: isAtmos ? `${formatAcmodLayout(acmod, lfeon)} Atmos` : formatAcmodLayout(acmod, lfeon),
      bitrateKbps,
      durationSec,
      dec3Payload: dec3,
      dataOffset: offset,
    };
  }

  // Dolby Digital (AC-3): bsid <= 10
  if (bsid <= 10) {
    const fscod = (bytes[offset + 4] >> 6) & 0x03;
    const frmsizecod = bytes[offset + 4] & 0x3f;
    if (fscod > 2 || frmsizecod > 37) return null;

    const sampleRate = AC3_SAMPLE_RATES[fscod];
    const frameBytes = AC3_FRAME_WORDS[fscod][frmsizecod] * 2;
    const bitrateCode = frmsizecod >> 1;
    const bitrateKbps = AC3_BITRATES_KBPS[bitrateCode] ?? 192;

    const br = new BitReader(bytes, offset + 5);
    br.skipBits(5); // bsid
    const bsmod = br.readBits(3);
    const acmod = br.readBits(3);
    if ((acmod & 1) !== 0 && acmod !== 1) br.skipBits(2); // cmixlev
    if ((acmod & 4) !== 0) br.skipBits(2); // surmixlev
    if (acmod === 2) br.skipBits(2); // dsurmod
    const lfeon = br.readBits(1) === 1;
    const channels = ACMOD_CHANNELS[acmod] + (lfeon ? 1 : 0);

    // 3-byte dac3 payload: fscod(2) | bsid(5) | bsmod(3) | acmod(3) | lfeon(1) | bitrateCode(5) | reserved(5)
    const dac3 = new Uint8Array(3);
    dac3[0] = (fscod << 6) | ((bsid & 0x1f) << 1) | ((bsmod >> 2) & 1);
    dac3[1] = ((bsmod & 0x03) << 6) | (acmod << 3) | ((lfeon ? 1 : 0) << 2) | ((bitrateCode >> 3) & 0x03);
    dac3[2] = (bitrateCode & 0x07) << 5;

    const durationSec =
      fileSize && fileSize > offset && frameBytes > 0
        ? ((fileSize - offset) / frameBytes) * (1536 / sampleRate)
        : undefined;

    return {
      codec: 'dolby-digital',
      rawCodec: 'ac-3',
      isAtmos: false,
      isLossless: false,
      isHiRes: false,
      container: 'raw-ac3',
      sampleRate,
      channels,
      channelLayout: formatAcmodLayout(acmod, lfeon),
      bitrateKbps,
      durationSec,
      dac3Payload: dac3,
      dataOffset: offset,
    };
  }

  return null;
}

function parseTrueHdSync(bytes: Uint8Array, pos: number): DolbyMetadata | null {
  if (pos + 16 > bytes.length) return null;
  const sig =
    ((bytes[pos] << 24) | (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3]) >>> 0;
  if (sig !== 0xf8726fba && sig !== 0xf8726fbb) return null;

  const isFba = sig === 0xf8726fba;
  const formatInfo =
    ((bytes[pos + 4] << 24) | (bytes[pos + 5] << 16) | (bytes[pos + 6] << 8) | bytes[pos + 7]) >>> 0;

  let sampleRate = 48000;
  let channels = 6;
  let isAtmos = false;

  if (isFba) {
    const rateCode = (formatInfo >> 28) & 0x0f;
    const rateMap: Record<number, number> = {
      0: 48000,
      1: 96000,
      2: 192000,
      8: 44100,
      9: 88200,
      10: 176400,
    };
    sampleRate = rateMap[rateCode] ?? 48000;
    const ch8 = formatInfo & 0x1fff;
    const ch6 = (formatInfo >> 15) & 0x1f;
    if (ch8 > 0) channels = 8;
    else if (ch6 > 0) channels = 6;
    // Detect 4th substream / Atmos 16-channel presentation bits in TrueHD major sync
    const flags = bytes[pos + 10] ?? 0;
    if ((flags & 0x80) !== 0 || (bytes[pos + 11] & 0xf0) > 0x70) {
      isAtmos = true;
    }
  } else {
    const rateCode = (bytes[pos + 5] >> 4) & 0x0f;
    const rateMap: Record<number, number> = { 0: 48000, 1: 96000, 2: 192000, 8: 44100, 9: 88200 };
    sampleRate = rateMap[rateCode] ?? 96000;
    channels = Math.max(2, (bytes[pos + 6] & 0x0f) + 1);
  }

  return {
    codec: isAtmos ? 'dolby-atmos' : 'dolby-truehd',
    rawCodec: 'mlpa',
    isAtmos,
    isLossless: true,
    isHiRes: true,
    container: 'raw-truehd',
    sampleRate,
    channels,
    channelLayout: isAtmos ? '7.1.4 TrueHD Atmos' : channels >= 8 ? '7.1 TrueHD' : '5.1 TrueHD',
    bitrateKbps: null,
    dataOffset: Math.max(0, pos - 4),
  };
}

function parseAc4Sync(bytes: Uint8Array, pos: number): DolbyMetadata | null {
  if (pos + 8 > bytes.length) return null;
  if (bytes[pos] !== 0xac || (bytes[pos + 1] !== 0x40 && bytes[pos + 1] !== 0x41)) return null;
  let hdrOffset = pos + 4;
  if (bytes[pos + 2] === 0xff && bytes[pos + 3] === 0xff) {
    hdrOffset = pos + 7;
  }
  const b0 = bytes[hdrOffset] ?? 0;
  const fsIndex = (b0 >> 4) & 0x01;
  const sampleRate = fsIndex === 0 ? 44100 : 48000;
  return {
    codec: 'dolby-ac4',
    rawCodec: 'ac-4',
    isAtmos: true,
    isLossless: false,
    isHiRes: false,
    container: 'raw-ac4',
    sampleRate,
    channels: 6,
    channelLayout: 'AC-4 Immersive',
    bitrateKbps: null,
    dataOffset: pos,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// MP4 / ISOBMFF Container Walker (fast, avoids reading mdat)
// ─────────────────────────────────────────────────────────────────────────────

function readAscii(bytes: Uint8Array, offset: number, len: number): string {
  let out = '';
  for (let i = 0; i < len && offset + i < bytes.length; i++) {
    out += String.fromCharCode(bytes[offset + i]);
  }
  return out;
}

async function scanMp4BoxesForDolby(file: File): Promise<DolbyMetadata | null> {
  try {
    let pos = 0;
    let moovOffset = -1;
    let moovSize = 0;
    let isMp4 = false;

    for (let iter = 0; iter < 32 && pos + 8 <= file.size; iter++) {
      const hdr = new DataView(await file.slice(pos, pos + 16).arrayBuffer());
      let boxSize = hdr.getUint32(0, false);
      const fourcc = readAscii(new Uint8Array(hdr.buffer), 4, 4);

      if (boxSize === 1 && hdr.byteLength >= 16) {
        const hi = hdr.getUint32(8, false);
        const lo = hdr.getUint32(12, false);
        boxSize = hi * 4294967296 + lo;
      } else if (boxSize === 0) {
        boxSize = file.size - pos;
      }

      if (fourcc === 'ftyp') isMp4 = true;
      if (fourcc === 'moov') {
        moovOffset = pos;
        moovSize = boxSize;
        break;
      }
      if (boxSize < 8) break;
      pos += boxSize;
    }

    if (!isMp4 || moovOffset < 0 || moovSize <= 8 || moovSize > 24 * 1024 * 1024) {
      return null;
    }

    const moovBytes = new Uint8Array(
      await file.slice(moovOffset, moovOffset + moovSize).arrayBuffer()
    );
    const moovView = new DataView(moovBytes.buffer);

    let durationSec: number | undefined;
    // Scan moov cleanly for mvhd & stsd codec entries
    const findMarker = (tag: string, start = 0): number => {
      const b0 = tag.charCodeAt(0);
      const b1 = tag.charCodeAt(1);
      const b2 = tag.charCodeAt(2);
      const b3 = tag.charCodeAt(3);
      for (let i = start; i + 4 <= moovBytes.length; i++) {
        if (
          moovBytes[i] === b0 &&
          moovBytes[i + 1] === b1 &&
          moovBytes[i + 2] === b2 &&
          moovBytes[i + 3] === b3
        ) {
          return i;
        }
      }
      return -1;
    };

    const mvhdTag = findMarker('mvhd', 8);
    if (mvhdTag >= 4 && mvhdTag + 28 < moovBytes.length) {
      const version = moovBytes[mvhdTag + 4];
      if (version === 0 && mvhdTag + 24 <= moovBytes.length) {
        const scale = moovView.getUint32(mvhdTag + 16, false);
        const dur = moovView.getUint32(mvhdTag + 20, false);
        if (scale > 0 && dur > 0) durationSec = dur / scale;
      } else if (version === 1 && mvhdTag + 36 <= moovBytes.length) {
        const scale = moovView.getUint32(mvhdTag + 24, false);
        const durHi = moovView.getUint32(mvhdTag + 28, false);
        const durLo = moovView.getUint32(mvhdTag + 32, false);
        const dur = durHi * 4294967296 + durLo;
        if (scale > 0 && dur > 0) durationSec = dur / scale;
      }
    }

    const ac4Idx = findMarker('ac-4', 8);
    if (ac4Idx >= 4 && ac4Idx + 32 < moovBytes.length) {
      const channels = moovView.getUint16(ac4Idx + 20, false) || 6;
      const sr = moovView.getUint16(ac4Idx + 28, false) || 48000;
      return {
        codec: 'dolby-ac4',
        rawCodec: 'ac-4',
        isAtmos: true,
        isLossless: false,
        isHiRes: false,
        container: 'mp4',
        sampleRate: sr,
        channels,
        channelLayout: 'AC-4 Immersive',
        bitrateKbps: null,
        durationSec,
      };
    }

    const mlpaIdx = findMarker('mlpa', 8);
    if (mlpaIdx >= 4 && mlpaIdx + 32 < moovBytes.length) {
      const channels = moovView.getUint16(mlpaIdx + 20, false) || 6;
      const sr = moovView.getUint16(mlpaIdx + 28, false) || 48000;
      const dmlpIdx = findMarker('dmlp', mlpaIdx);
      const isAtmos =
        dmlpIdx >= 4 && dmlpIdx + 12 < moovBytes.length
          ? (moovBytes[dmlpIdx + 8] & 0x0f) > 0 || channels >= 8
          : false;
      return {
        codec: isAtmos ? 'dolby-atmos' : 'dolby-truehd',
        rawCodec: 'mlpa',
        isAtmos,
        isLossless: true,
        isHiRes: true,
        container: 'mp4',
        sampleRate: sr,
        channels,
        channelLayout: isAtmos ? '7.1.4 TrueHD Atmos' : channels >= 8 ? '7.1 TrueHD' : '5.1 TrueHD',
        bitrateKbps: null,
        durationSec,
      };
    }

    const ec3Idx = findMarker('ec-3', 8);
    if (ec3Idx >= 4 && ec3Idx + 32 < moovBytes.length) {
      const channels = moovView.getUint16(ec3Idx + 20, false) || 6;
      const sr = moovView.getUint16(ec3Idx + 28, false) || 48000;
      const dec3Idx = findMarker('dec3', ec3Idx);
      let isAtmos = false;
      let dec3Payload: Uint8Array | undefined;
      if (dec3Idx >= 4 && dec3Idx + 9 <= moovBytes.length) {
        const dec3Size = moovView.getUint32(dec3Idx - 4, false);
        const end = Math.min(moovBytes.length, dec3Idx - 4 + dec3Size);
        dec3Payload = moovBytes.slice(dec3Idx + 4, end);
        // Official E-AC-3 JOC extension flag inside dec3 after substreams
        if (dec3Payload.length >= 7 && (dec3Payload[dec3Payload.length - 2] & 0x01) === 1) {
          isAtmos = true;
        }
      }
      return {
        codec: isAtmos ? 'dolby-atmos' : 'dolby-digital-plus',
        rawCodec: 'ec-3',
        isAtmos,
        isLossless: false,
        isHiRes: false,
        container: 'mp4',
        sampleRate: sr,
        channels,
        channelLayout: isAtmos ? '5.1.2 Atmos' : channels >= 6 ? '5.1' : `${channels}.0`,
        bitrateKbps: null,
        durationSec,
        dec3Payload,
      };
    }

    const ac3Idx = findMarker('ac-3', 8);
    if (ac3Idx >= 4 && ac3Idx + 32 < moovBytes.length) {
      const channels = moovView.getUint16(ac3Idx + 20, false) || 6;
      const sr = moovView.getUint16(ac3Idx + 28, false) || 48000;
      const dac3Idx = findMarker('dac3', ac3Idx);
      let dac3Payload: Uint8Array | undefined;
      if (dac3Idx >= 4 && dac3Idx + 7 <= moovBytes.length) {
        dac3Payload = moovBytes.slice(dac3Idx + 4, dac3Idx + 7);
      }
      return {
        codec: 'dolby-digital',
        rawCodec: 'ac-3',
        isAtmos: false,
        isLossless: false,
        isHiRes: false,
        container: 'mp4',
        sampleRate: sr,
        channels,
        channelLayout: channels >= 6 ? '5.1' : `${channels}.0`,
        bitrateKbps: null,
        durationSec,
        dac3Payload,
      };
    }
  } catch {
    // Graceful fallback
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Public Unified Probe (MP4, Matroska, SPDIF-WAV, Raw AC-3/E-AC-3/TrueHD/AC-4)
// ─────────────────────────────────────────────────────────────────────────────

export async function probeDolbySource(file: File): Promise<DolbyMetadata | null> {
  if (!file || file.size < 16) return null;

  const head = new Uint8Array(await file.slice(0, Math.min(16384, file.size)).arrayBuffer());

  // 1. ISO BMFF / MP4 / M4A container
  if (head.length >= 12 && readAscii(head, 4, 4) === 'ftyp') {
    const mp4Meta = await scanMp4BoxesForDolby(file);
    if (mp4Meta) return mp4Meta;
  }

  // 2. Matroska / WebM EBML container (0x1A45DFA3)
  if (head.length >= 32 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) {
    const scanText = new TextDecoder('latin1').decode(head);
    if (scanText.includes('A_TRUEHD') || scanText.includes('A_MLP')) {
      return {
        codec: 'dolby-truehd',
        rawCodec: 'mlpa',
        isAtmos: scanText.includes('Atmos') || scanText.includes('ATMOS'),
        isLossless: true,
        isHiRes: true,
        container: 'mka',
        sampleRate: 48000,
        channels: 8,
        channelLayout: '7.1 TrueHD',
        bitrateKbps: null,
      };
    }
    if (scanText.includes('A_EAC3')) {
      const isAtmos = scanText.includes('JOC') || scanText.includes('Atmos') || scanText.includes('ATMOS');
      return {
        codec: isAtmos ? 'dolby-atmos' : 'dolby-digital-plus',
        rawCodec: 'ec-3',
        isAtmos,
        isLossless: false,
        isHiRes: false,
        container: 'mka',
        sampleRate: 48000,
        channels: 6,
        channelLayout: isAtmos ? '5.1.2 Atmos' : '5.1',
        bitrateKbps: null,
      };
    }
    if (scanText.includes('A_AC3')) {
      return {
        codec: 'dolby-digital',
        rawCodec: 'ac-3',
        isAtmos: false,
        isLossless: false,
        isHiRes: false,
        container: 'mka',
        sampleRate: 48000,
        channels: 6,
        channelLayout: '5.1',
        bitrateKbps: null,
      };
    }
    if (scanText.includes('A_AC4')) {
      return {
        codec: 'dolby-ac4',
        rawCodec: 'ac-4',
        isAtmos: true,
        isLossless: false,
        isHiRes: false,
        container: 'mka',
        sampleRate: 48000,
        channels: 6,
        channelLayout: 'AC-4 Immersive',
        bitrateKbps: null,
      };
    }
  }

  // 3. RIFF/WAVE encapsulated AC-3 / IEC-61937 SPDIF burst
  if (
    head.length >= 64 &&
    head[0] === 0x52 &&
    head[1] === 0x49 &&
    head[2] === 0x46 &&
    head[3] === 0x46 &&
    head[8] === 0x57 &&
    head[9] === 0x41 &&
    head[10] === 0x56 &&
    head[11] === 0x45
  ) {
    const view = new DataView(head.buffer);
    let off = 12;
    let audioFmt = 1;
    let sr = 48000;
    let ch = 2;
    while (off + 8 <= head.length) {
      const id = view.getUint32(off, false);
      const sz = view.getUint32(off + 4, true);
      if (id === 0x666d7420 && off + 24 <= head.length) {
        audioFmt = view.getUint16(off + 8, true);
        ch = view.getUint16(off + 10, true);
        sr = view.getUint32(off + 12, true);
      } else if (id === 0x64617461) {
        const dataOff = off + 8;
        if (audioFmt === 0x2000 || audioFmt === 0x0092) {
          const parsed = parseSyncframeHeader(head, dataOff, file.size);
          if (parsed) return { ...parsed, container: 'wav-spdif', dataOffset: dataOff };
          return {
            codec: 'dolby-digital',
            rawCodec: 'ac-3',
            isAtmos: false,
            isLossless: false,
            isHiRes: false,
            container: 'wav-spdif',
            sampleRate: sr,
            channels: ch,
            channelLayout: `${ch}.0`,
            bitrateKbps: null,
            dataOffset: dataOff,
          };
        }
        // Check IEC-61937 preamble (0xF872 0x4E1F little-endian) inside PCM-disguised SPDIF WAV
        if (dataOff + 16 <= head.length) {
          for (let p = dataOff; p < Math.min(head.length - 12, dataOff + 128); p += 2) {
            const w0 = view.getUint16(p, true);
            const w1 = view.getUint16(p + 2, true);
            if (w0 === 0xf872 && w1 === 0x4e1f) {
              const pc = view.getUint16(p + 4, true) & 0x1f;
              const isEc3 = pc === 21;
              return {
                codec: isEc3 ? 'dolby-digital-plus' : 'dolby-digital',
                rawCodec: isEc3 ? 'ec-3' : 'ac-3',
                isAtmos: false,
                isLossless: false,
                isHiRes: false,
                container: 'wav-spdif',
                sampleRate: sr,
                channels: 6,
                channelLayout: '5.1',
                bitrateKbps: null,
                dataOffset: dataOff,
              };
            }
          }
        }
        break;
      }
      if (sz === 0) break;
      off += 8 + sz + (sz & 1);
    }
  }

  // 4. Raw elementary streams (AC-3, E-AC-3, TrueHD/MLP, AC-4)
  const startOffset = skipPrependedId3(head);
  const scanLimit = Math.min(head.length - 12, startOffset + 4096);

  for (let p = startOffset; p <= scanLimit; p++) {
    // AC-3 / E-AC-3 syncword (0x0B77)
    if (head[p] === 0x0b && head[p + 1] === 0x77) {
      const parsed = parseSyncframeHeader(head, p, file.size);
      if (parsed) return parsed;
    }
    // TrueHD / MLP major sync (0xF8726FBA / 0xF8726FBB)
    if (
      head[p] === 0xf8 &&
      head[p + 1] === 0x72 &&
      head[p + 2] === 0x6f &&
      (head[p + 3] === 0xba || head[p + 3] === 0xbb)
    ) {
      const thd = parseTrueHdSync(head, p);
      if (thd) return thd;
    }
    // Dolby AC-4 syncword (0xAC40 / 0xAC41)
    if (head[p] === 0xac && (head[p + 1] === 0x40 || head[p + 1] === 0x41)) {
      const ac4 = parseAc4Sync(head, p);
      if (ac4) return ac4;
    }
  }

  // 5. Fallback by explicit extension/MIME
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const mime = (file.type || '').toLowerCase();
  if (ext === 'ac3' || mime === 'audio/ac3' || mime === 'audio/x-ac3') {
    return {
      codec: 'dolby-digital',
      rawCodec: 'ac-3',
      isAtmos: false,
      isLossless: false,
      isHiRes: false,
      container: 'raw-ac3',
      sampleRate: 48000,
      channels: 6,
      channelLayout: '5.1',
      bitrateKbps: null,
    };
  }
  if (ext === 'ec3' || ext === 'eac3' || ext === 'ddp' || mime === 'audio/eac3' || mime === 'audio/x-eac3') {
    return {
      codec: 'dolby-digital-plus',
      rawCodec: 'ec-3',
      isAtmos: false,
      isLossless: false,
      isHiRes: false,
      container: 'raw-ec3',
      sampleRate: 48000,
      channels: 6,
      channelLayout: '5.1',
      bitrateKbps: null,
    };
  }
  if (ext === 'thd' || ext === 'truehd' || ext === 'mlp' || mime === 'audio/truehd' || mime === 'audio/mlp') {
    return {
      codec: 'dolby-truehd',
      rawCodec: 'mlpa',
      isAtmos: false,
      isLossless: true,
      isHiRes: true,
      container: 'raw-truehd',
      sampleRate: 96000,
      channels: 8,
      channelLayout: '7.1 TrueHD',
      bitrateKbps: null,
    };
  }
  if (ext === 'ac4' || mime === 'audio/ac4') {
    return {
      codec: 'dolby-ac4',
      rawCodec: 'ac-4',
      isAtmos: true,
      isLossless: false,
      isHiRes: false,
      container: 'raw-ac4',
      sampleRate: 48000,
      channels: 6,
      channelLayout: 'AC-4 Immersive',
      bitrateKbps: null,
    };
  }

  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Hardware / Device Dolby Capabilities Probe (MediaCapabilities + MSE + Audio)
// ─────────────────────────────────────────────────────────────────────────────

let cachedHwCaps: DolbyHardwareCapabilities | null = null;
let hwProbePromise: Promise<DolbyHardwareCapabilities> | null = null;

async function probeCodecSupport(
  contentTypes: string[],
  channels: number,
  samplerate: number
): Promise<{ supported: boolean; smooth: boolean; powerEfficient: boolean }> {
  if (typeof window === 'undefined') {
    return { supported: false, smooth: false, powerEfficient: false };
  }

  const probeEl = typeof Audio !== 'undefined' ? new Audio() : null;
  const mseAvailable = typeof MediaSource !== 'undefined' && typeof MediaSource.isTypeSupported === 'function';
  const mcAvailable =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaCapabilities && typeof navigator.mediaCapabilities.decodingInfo === 'function');

  for (const contentType of contentTypes) {
    if (mcAvailable) {
      try {
        const info = await navigator.mediaCapabilities.decodingInfo({
          type: 'file',
          audio: {
            contentType,
            channels: String(channels),
            samplerate,
          },
        });
        if (info.supported) {
          return {
            supported: true,
            smooth: Boolean(info.smooth),
            powerEfficient: Boolean(info.powerEfficient),
          };
        }
      } catch {
        // continue checking other MIME/codec strings
      }
    }

    if (mseAvailable) {
      try {
        if (MediaSource.isTypeSupported(contentType)) {
          return { supported: true, smooth: true, powerEfficient: true };
        }
      } catch {
        // ignore
      }
    }

    if (probeEl) {
      const canPlay = probeEl.canPlayType(contentType);
      if (canPlay === 'probably' || canPlay === 'maybe') {
        return { supported: true, smooth: true, powerEfficient: canPlay === 'probably' };
      }
    }
  }

  return { supported: false, smooth: false, powerEfficient: false };
}

export async function probeHardwareDolbyCapabilities(): Promise<DolbyHardwareCapabilities> {
  if (cachedHwCaps) return cachedHwCaps;
  if (hwProbePromise) return hwProbePromise;

  hwProbePromise = (async () => {
    const [dd, ddp, atmos, thd, ac4] = await Promise.all([
      probeCodecSupport(
        ['audio/mp4; codecs="ac-3"', 'audio/mp4; codecs="mp4a.A5"', 'audio/ac3'],
        6,
        48000
      ),
      probeCodecSupport(
        ['audio/mp4; codecs="ec-3"', 'audio/mp4; codecs="mp4a.A6"', 'audio/eac3'],
        6,
        48000
      ),
      probeCodecSupport(
        ['audio/mp4; codecs="ec-3"', 'audio/mp4; codecs="ac-4"'],
        8,
        48000
      ),
      probeCodecSupport(
        ['audio/mp4; codecs="mlpa"', 'audio/truehd', 'audio/mlp'],
        8,
        96000
      ),
      probeCodecSupport(
        ['audio/mp4; codecs="ac-4"', 'audio/ac4'],
        6,
        48000
      ),
    ]);

    const caps: DolbyHardwareCapabilities = {
      digital: dd.supported,
      digitalPlus: ddp.supported,
      atmos: atmos.supported || ddp.supported || ac4.supported,
      trueHd: thd.supported,
      ac4: ac4.supported,
      powerEfficient: dd.powerEfficient || ddp.powerEfficient || thd.powerEfficient || ac4.powerEfficient,
      smooth: dd.smooth || ddp.smooth || thd.smooth || ac4.smooth,
      supportsRawMp4Wrap:
        typeof MediaSource !== 'undefined' ||
        (typeof Audio !== 'undefined' &&
          Boolean(new Audio().canPlayType('audio/mp4; codecs="ec-3"') || new Audio().canPlayType('audio/mp4; codecs="ac-3"'))),
    };
    cachedHwCaps = caps;
    return caps;
  })();

  return hwProbePromise;
}

export function isHardwareCodecSupported(
  caps: DolbyHardwareCapabilities,
  codec: DolbyCodec
): boolean {
  switch (codec) {
    case 'dolby-digital':
      return caps.digital;
    case 'dolby-digital-plus':
      return caps.digitalPlus;
    case 'dolby-atmos':
      return caps.atmos || caps.digitalPlus || caps.trueHd || caps.ac4;
    case 'dolby-truehd':
      return caps.trueHd;
    case 'dolby-ac4':
      return caps.ac4;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// ISOBMFF MP4 Box Builder for Raw AC-3 / E-AC-3 -> Hardware MP4 Pipeline
// ─────────────────────────────────────────────────────────────────────────────

function writeU32BE(buf: Uint8Array, pos: number, val: number) {
  buf[pos] = (val >>> 24) & 0xff;
  buf[pos + 1] = (val >>> 16) & 0xff;
  buf[pos + 2] = (val >>> 8) & 0xff;
  buf[pos + 3] = val & 0xff;
}

function writeU16BE(buf: Uint8Array, pos: number, val: number) {
  buf[pos] = (val >>> 8) & 0xff;
  buf[pos + 1] = val & 0xff;
}

function concatBytes(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  let total = 0;
  for (const p of parts) total += p.byteLength;
  const out = new Uint8Array(new ArrayBuffer(total));
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.byteLength;
  }
  return out;
}

function mp4Box(type: string, ...children: Uint8Array[]): Uint8Array {
  let bodyLen = 0;
  for (const c of children) bodyLen += c.byteLength;
  const out = new Uint8Array(8 + bodyLen);
  writeU32BE(out, 0, out.byteLength);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  let off = 8;
  for (const c of children) {
    out.set(c, off);
    off += c.byteLength;
  }
  return out;
}

interface DolbyFrameSlice {
  offset: number;
  length: number;
  sampleCount: number;
}

function collectDolbyFrames(bytes: Uint8Array, meta: DolbyMetadata): DolbyFrameSlice[] {
  const frames: DolbyFrameSlice[] = [];
  let pos = meta.dataOffset ?? skipPrependedId3(bytes);

  while (pos + 8 <= bytes.length) {
    if (bytes[pos] !== 0x0b || bytes[pos + 1] !== 0x77) {
      pos++;
      continue;
    }
    const bsid = (bytes[pos + 5] >> 3) & 0x1f;
    if (bsid <= 10) {
      const fscod = (bytes[pos + 4] >> 6) & 0x03;
      const frmsizecod = bytes[pos + 4] & 0x3f;
      if (fscod > 2 || frmsizecod > 37) {
        pos += 2;
        continue;
      }
      const len = AC3_FRAME_WORDS[fscod][frmsizecod] * 2;
      if (len <= 0 || pos + len > bytes.length) break;
      frames.push({ offset: pos, length: len, sampleCount: 1536 });
      pos += len;
    } else if (bsid <= 16) {
      const frmsiz = ((bytes[pos + 2] & 0x07) << 8) | bytes[pos + 3];
      const len = (frmsiz + 1) * 2;
      const fscod = (bytes[pos + 4] >> 6) & 0x03;
      const numblkscod = fscod === 3 ? 3 : (bytes[pos + 4] >> 4) & 0x03;
      const blocks = [1, 2, 3, 6][numblkscod] ?? 6;
      if (len <= 0 || pos + len > bytes.length) break;
      frames.push({ offset: pos, length: len, sampleCount: blocks * 256 });
      pos += len;
    } else {
      pos += 2;
    }
  }
  return frames;
}

/**
 * Wraps raw AC-3 / E-AC-3 elementary frames into a valid ISO BMFF MP4 Blob
 * (`ftyp` + `moov` + `mdat`) with spec-compliant `ac-3`/`dac3` or `ec-3`/`dec3` sample entry
 * so device hardware decoders via <audio> can play raw .ac3 / .ec3 files seamlessly.
 */
export function wrapRawDolbyInMp4(
  arrayBuffer: ArrayBuffer,
  meta: DolbyMetadata
): Blob | null {
  if (meta.rawCodec !== 'ac-3' && meta.rawCodec !== 'ec-3') return null;
  const bytes = new Uint8Array(arrayBuffer);
  const frames = collectDolbyFrames(bytes, meta);
  if (frames.length === 0) return null;

  const sampleRate = meta.sampleRate ?? 48000;
  const channels = meta.channels ?? 6;
  const totalSamples = frames.reduce((acc, f) => acc + f.sampleCount, 0);

  const ftyp = mp4Box(
    'ftyp',
    new Uint8Array([
      0x6d, 0x70, 0x34, 0x32, // mp42
      0x00, 0x00, 0x00, 0x00,
      0x6d, 0x70, 0x34, 0x32, // mp42
      0x69, 0x73, 0x6f, 0x6d, // isom
    ])
  );

  // mvhd (version 0)
  const mvhdBody = new Uint8Array(100);
  writeU32BE(mvhdBody, 12, sampleRate);
  writeU32BE(mvhdBody, 16, totalSamples);
  writeU32BE(mvhdBody, 20, 0x00010000); // rate 1.0
  writeU16BE(mvhdBody, 24, 0x0100);     // volume 1.0
  writeU32BE(mvhdBody, 36, 0x00010000);
  writeU32BE(mvhdBody, 52, 0x00010000);
  writeU32BE(mvhdBody, 68, 0x40000000);
  writeU32BE(mvhdBody, 96, 2);
  const mvhd = mp4Box('mvhd', mvhdBody);

  // tkhd (version 0, enabled+in_movie)
  const tkhdBody = new Uint8Array(84);
  tkhdBody[3] = 0x07;
  writeU32BE(tkhdBody, 12, 1);
  writeU32BE(tkhdBody, 20, totalSamples);
  writeU16BE(tkhdBody, 36, 0x0100);
  writeU32BE(tkhdBody, 40, 0x00010000);
  writeU32BE(tkhdBody, 56, 0x00010000);
  writeU32BE(tkhdBody, 72, 0x40000000);
  const tkhd = mp4Box('tkhd', tkhdBody);

  // mdhd (version 0)
  const mdhdBody = new Uint8Array(24);
  writeU32BE(mdhdBody, 12, sampleRate);
  writeU32BE(mdhdBody, 16, totalSamples);
  writeU16BE(mdhdBody, 20, 0x55c4); // und
  const mdhd = mp4Box('mdhd', mdhdBody);

  const hdlr = mp4Box(
    'hdlr',
    new Uint8Array([
      0, 0, 0, 0,
      0, 0, 0, 0,
      0x73, 0x6f, 0x75, 0x6e, // soun
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
      0x4d, 0x61, 0x74, 0x69, 0x7a, 0x00,
    ])
  );

  const smhd = mp4Box('smhd', new Uint8Array(8));
  const dref = mp4Box(
    'dref',
    new Uint8Array([
      0, 0, 0, 0,
      0, 0, 0, 1,
      0, 0, 0, 12,
      0x75, 0x72, 0x6c, 0x20,
      0, 0, 0, 1,
    ])
  );
  const dinf = mp4Box('dinf', dref);

  const codecTag = meta.rawCodec === 'ec-3' ? 'ec-3' : 'ac-3';
  const specBox =
    meta.rawCodec === 'ec-3'
      ? mp4Box('dec3', meta.dec3Payload ?? new Uint8Array([0x0c, 0x00, 0x00, 0x0e, 0x00]))
      : mp4Box('dac3', meta.dac3Payload ?? new Uint8Array([0x10, 0x3c, 0x40]));

  const sampleEntryHeader = new Uint8Array(28);
  writeU16BE(sampleEntryHeader, 6, 1);         // data_reference_index = 1
  writeU16BE(sampleEntryHeader, 16, channels); // channelcount
  writeU16BE(sampleEntryHeader, 18, 16);       // samplesize
  writeU32BE(sampleEntryHeader, 24, (sampleRate << 16) >>> 0);
  const sampleEntry = mp4Box(codecTag, sampleEntryHeader, specBox);
  const stsd = mp4Box('stsd', new Uint8Array([0, 0, 0, 0, 0, 0, 0, 1]), sampleEntry);

  // stts: run-length encode constant sampleCount
  const sttsBody = new Uint8Array(16);
  writeU32BE(sttsBody, 4, 1);
  writeU32BE(sttsBody, 8, frames.length);
  writeU32BE(sttsBody, 12, frames[0].sampleCount);
  const stts = mp4Box('stts', sttsBody);

  // stsc: 1 chunk containing all frames
  const stscBody = new Uint8Array(20);
  writeU32BE(stscBody, 4, 1);
  writeU32BE(stscBody, 8, 1);
  writeU32BE(stscBody, 12, frames.length);
  writeU32BE(stscBody, 16, 1);
  const stsc = mp4Box('stsc', stscBody);

  // stsz
  const stszBody = new Uint8Array(12 + frames.length * 4);
  writeU32BE(stszBody, 8, frames.length);
  for (let i = 0; i < frames.length; i++) {
    writeU32BE(stszBody, 12 + i * 4, frames[i].length);
  }
  const stsz = mp4Box('stsz', stszBody);

  // Compute chunk offset placeholder first, then patch after moov size is known
  const stcoBody = new Uint8Array(12);
  writeU32BE(stcoBody, 4, 1);
  const stcoPlaceholder = mp4Box('stco', stcoBody);

  const stbl = mp4Box('stbl', stsd, stts, stsc, stsz, stcoPlaceholder);
  const minf = mp4Box('minf', smhd, dinf, stbl);
  const mdia = mp4Box('mdia', mdhd, hdlr, minf);
  const trak = mp4Box('trak', tkhd, mdia);
  const moov = mp4Box('moov', mvhd, trak);

  // Patch stco chunk offset = ftyp.length + moov.length + 8 (mdat header)
  const chunkOffset = ftyp.byteLength + moov.byteLength + 8;
  writeU32BE(moov, moov.byteLength - 4, chunkOffset);

  let mdatDataSize = 0;
  for (const f of frames) mdatDataSize += f.length;
  const mdatHdr = new Uint8Array(8);
  writeU32BE(mdatHdr, 0, 8 + mdatDataSize);
  mdatHdr[4] = 0x6d; // m
  mdatHdr[5] = 0x64; // d
  mdatHdr[6] = 0x61; // a
  mdatHdr[7] = 0x74; // t

  const slices: Uint8Array[] = [ftyp, moov, mdatHdr];
  for (const f of frames) {
    slices.push(bytes.subarray(f.offset, f.offset + f.length));
  }
  const assembled = concatBytes(slices);
  return new Blob([assembled], { type: 'audio/mp4' });
}

// ─────────────────────────────────────────────────────────────────────────────
// App-Level Pure TypeScript ATSC A/52 (Dolby Digital AC-3) Software Decoder
// ─────────────────────────────────────────────────────────────────────────────

function besselI0(x: number): number {
  let sum = 1.0;
  let term = 1.0;
  const xHalf = x * 0.5;
  for (let k = 1; k <= 24; k++) {
    term *= (xHalf / k) * (xHalf / k);
    sum += term;
    if (term < 1e-12 * sum) break;
  }
  return sum;
}

let cachedKbdWindow: Float32Array | null = null;
let cachedImdctTwiddles: {
  cosTable: Float32Array;
  sinTable: Float32Array;
} | null = null;

function getKbdWindow(): Float32Array {
  if (cachedKbdWindow) return cachedKbdWindow;
  const N = 512;
  const half = N >> 1;
  const alphaPi = 5.0 * Math.PI;
  const denom = besselI0(alphaPi);
  const kaiser = new Float64Array(half + 1);
  let totalSum = 0;
  for (let n = 0; n <= half; n++) {
    const t = (2 * n) / half - 1;
    const val = besselI0(alphaPi * Math.sqrt(Math.max(0, 1 - t * t))) / denom;
    kaiser[n] = val;
    totalSum += val;
  }
  const win = new Float32Array(N);
  let running = 0;
  for (let n = 0; n < half; n++) {
    running += kaiser[n];
    const w = Math.sqrt(running / totalSum);
    win[n] = w;
    win[N - 1 - n] = w;
  }
  cachedKbdWindow = win;
  return win;
}

// ATSC A/52 Bit Allocation Tables (§7.11)
const SLOW_DECAY = [0x0f, 0x11, 0x13, 0x15] as const;
const FAST_DECAY = [0x3f, 0x53, 0x67, 0x7b] as const;
const SLOW_GAIN = [0x540, 0x4d8, 0x478, 0x410] as const;
const DB_PER_BIT = [0x000, 0x700, 0x900, 0xb00] as const;
const FLOOR_TAB = [0x2f0, 0x2b0, 0x270, 0x230, 0x1f0, 0x170, 0x0f0, 0xf800] as const;
const FAST_GAIN = [0x080, 0x100, 0x180, 0x200, 0x280, 0x300, 0x380, 0x400] as const;

const BNDTAB = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
  25, 26, 27, 28, 31, 34, 37, 40, 43, 46, 49, 55, 61, 67, 73, 79, 85, 97, 109, 121, 133,
  157, 181, 205, 229, 253,
] as const;

const LATHTAB = [
  0x0040, 0x003f, 0x003e, 0x003d, 0x003c, 0x003b, 0x003a, 0x0039, 0x0038, 0x0037,
  0x0036, 0x0035, 0x0034, 0x0034, 0x0033, 0x0032, 0x0031, 0x0030, 0x002f, 0x002f,
  0x002e, 0x002d, 0x002c, 0x002c, 0x002b, 0x002a, 0x0029, 0x0029, 0x0028, 0x0027,
  0x0026, 0x0026, 0x0025, 0x0024, 0x0024, 0x0023, 0x0023, 0x0022, 0x0021, 0x0021,
  0x0020, 0x0020, 0x001f, 0x001e, 0x001e, 0x001d, 0x001d, 0x001c, 0x001c, 0x001b,
  0x001b,
] as const;

const HTH_TAB: readonly (readonly number[])[] = [
  // 48 kHz
  [
    0x04d0, 0x04d0, 0x0440, 0x0400, 0x03e0, 0x03c0, 0x03b0, 0x03b0, 0x03a0, 0x03a0,
    0x03a0, 0x03a0, 0x03a0, 0x0390, 0x0390, 0x0390, 0x0380, 0x0380, 0x0370, 0x0370,
    0x0360, 0x0360, 0x0350, 0x0350, 0x0340, 0x0340, 0x0330, 0x0320, 0x0310, 0x0300,
    0x02f0, 0x02f0, 0x02f0, 0x02f0, 0x0300, 0x0310, 0x0340, 0x0390, 0x03e0, 0x0420,
    0x0460, 0x0490, 0x04a0, 0x0460, 0x0440, 0x0440, 0x0520, 0x0800, 0x0840, 0x0840,
  ],
  // 44.1 kHz
  [
    0x04f0, 0x04f0, 0x0460, 0x0410, 0x03e0, 0x03d0, 0x03c0, 0x03b0, 0x03b0, 0x03a0,
    0x03a0, 0x03a0, 0x03a0, 0x03a0, 0x0390, 0x0390, 0x0390, 0x0380, 0x0380, 0x0380,
    0x0370, 0x0370, 0x0360, 0x0360, 0x0350, 0x0350, 0x0340, 0x0340, 0x0320, 0x0310,
    0x0300, 0x02f0, 0x02f0, 0x02f0, 0x02f0, 0x0300, 0x0310, 0x0350, 0x03a0, 0x03f0,
    0x0430, 0x0470, 0x04a0, 0x0470, 0x0450, 0x0450, 0x04b0, 0x06f0, 0x0840, 0x0840,
  ],
  // 32 kHz
  [
    0x0580, 0x0580, 0x04b0, 0x0450, 0x0420, 0x03f0, 0x03e0, 0x03d0, 0x03c0, 0x03b0,
    0x03b0, 0x03b0, 0x03a0, 0x03a0, 0x03a0, 0x03a0, 0x03a0, 0x03a0, 0x03a0, 0x03a0,
    0x0390, 0x0390, 0x0390, 0x0390, 0x0380, 0x0380, 0x0380, 0x0370, 0x0360, 0x0350,
    0x0340, 0x0330, 0x0320, 0x0310, 0x0300, 0x02f0, 0x02f0, 0x02f0, 0x02f0, 0x0300,
    0x0320, 0x0350, 0x0390, 0x03e0, 0x0420, 0x0450, 0x04a0, 0x0490, 0x0460, 0x0440,
  ],
];

const BAP_TAB = [
  0, 1, 1, 1, 1, 1, 2, 2, 3, 3, 3, 4, 4, 5, 5, 6, 6, 6, 6, 7, 7, 7, 7, 8, 8, 8, 8,
  9, 9, 9, 9, 10, 10, 10, 10, 11, 11, 11, 11, 12, 12, 12, 12, 13, 13, 13, 13,
  14, 14, 14, 14, 14, 14, 14, 14, 15, 15, 15, 15, 15, 15, 15, 15, 15,
] as const;

const MASK_TAB = [
  0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b, 0x0c,
  0x0d, 0x0e, 0x0f, 0x10, 0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17, 0x18, 0x19,
  0x1a, 0x1b, 0x1c, 0x1d, 0x1d, 0x1d, 0x1e, 0x1e, 0x1e, 0x1f, 0x1f, 0x1f, 0x20,
  0x20, 0x20, 0x21, 0x21, 0x21, 0x22, 0x22, 0x22, 0x23, 0x23, 0x23,
] as const;

const B1_QUANT = [-2 / 3, 0, 2 / 3] as const;
const B2_QUANT = [-4 / 5, -2 / 5, 0, 2 / 5, 4 / 5] as const;
const B4_QUANT = [-10 / 11, -8 / 11, -6 / 11, -4 / 11, -2 / 11, 0, 2 / 11, 4 / 11, 6 / 11, 8 / 11, 10 / 11] as const;
const B3_QUANT = [-6 / 7, -4 / 7, -2 / 7, 0, 2 / 7, 4 / 7, 6 / 7] as const;
const B5_QUANT = [
  -14 / 15, -12 / 15, -10 / 15, -8 / 15, -6 / 15, -4 / 15, -2 / 15, 0,
  2 / 15, 4 / 15, 6 / 15, 8 / 15, 10 / 15, 12 / 15, 14 / 15,
] as const;

function computeBitAllocation(
  exp: Int16Array,
  bap: Uint8Array,
  startBin: number,
  endBin: number,
  fscod: number,
  fgain: number,
  sdecay: number,
  fdecay: number,
  sgain: number,
  dbknee: number,
  floorVal: number,
  snrOffset: number
): void {
  if (endBin <= startBin) return;
  const psd = new Int32Array(256);
  for (let bin = startBin; bin < endBin; bin++) {
    psd[bin] = (3072 - (exp[bin] << 7)) | 0;
  }

  let bnd = 0;
  while (bnd < 50 && BNDTAB[bnd + 1] <= startBin) bnd++;

  const bndPsd = new Int32Array(50);
  let i = startBin;
  while (i < endBin && bnd < 50) {
    const last = Math.min(endBin, BNDTAB[bnd + 1]);
    let acc = psd[i++];
    for (; i < last; i++) {
      const a = acc;
      const b = psd[i];
      const diff = Math.abs(a - b);
      const maxv = Math.max(a, b);
      if (diff >= 1536) acc = maxv;
      else acc = maxv + LATHTAB[diff >> 6];
    }
    bndPsd[bnd] = acc;
    bnd++;
  }

  let bndStart = 0;
  while (bndStart < 50 && BNDTAB[bndStart + 1] <= startBin) bndStart++;
  const bndEnd = bnd;

  let fastLeak = bndPsd[bndStart] - fgain;
  let slowLeak = bndPsd[bndStart] - sgain;
  const excite = new Int32Array(50);

  for (let b = bndStart; b < bndEnd; b++) {
    const currPsd = bndPsd[b];
    fastLeak = Math.max(fastLeak - fdecay, currPsd - fgain);
    slowLeak = Math.max(slowLeak - sdecay, currPsd - sgain);
    excite[b] = Math.max(fastLeak, slowLeak);
  }

  const hth = HTH_TAB[fscod] ?? HTH_TAB[0];
  for (let b = bndStart; b < bndEnd; b++) {
    const m = Math.max(excite[b], hth[b] >> 1);
    const masked = bndPsd[b] <= dbknee ? bndPsd[b] - dbknee : 0;
    let mask = m - Math.max(0, (excite[b] - dbknee) >> 2) + (masked >> 3);
    mask = Math.max(mask, floorVal);
    excite[b] = mask;
  }

  for (let b = bndStart; b < bndEnd; b++) {
    const begin = Math.max(startBin, BNDTAB[b]);
    const stop = Math.min(endBin, BNDTAB[b + 1]);
    for (let bin = begin; bin < stop; bin++) {
      let address = (psd[bin] - excite[b]) >> 5;
      address = Math.max(0, Math.min(63, address + snrOffset));
      bap[bin] = BAP_TAB[address];
    }
  }
}

function unpackExponents(br: BitReader, expStr: number, ngrps: number, absexp: number, exp: Int16Array): void {
  if (expStr === 0) return;
  let prevExp = absexp;
  let bin = 0;
  exp[bin++] = prevExp;

  const groupSize = expStr === 1 ? 1 : expStr === 2 ? 2 : 4; // D15, D25, D45
  for (let g = 0; g < ngrps; g++) {
    const gexp = br.readBits(7);
    const d0 = Math.floor(gexp / 25) - 2;
    const rem = gexp % 25;
    const d1 = Math.floor(rem / 5) - 2;
    const d2 = (rem % 5) - 2;
    for (const d of [d0, d1, d2]) {
      prevExp = Math.max(0, Math.min(24, prevExp + d));
      for (let k = 0; k < groupSize && bin < exp.length; k++) {
        exp[bin++] = prevExp;
      }
    }
  }
}

function getImdctTwiddles() {
  if (cachedImdctTwiddles) return cachedImdctTwiddles;
  const M = 256;
  const N = 512;
  const cosTable = new Float32Array(M * N);
  const sinTable = new Float32Array(128 * 256);
  for (let n = 0; n < N; n++) {
    for (let k = 0; k < M; k++) {
      cosTable[n * M + k] = Math.cos((Math.PI / (2 * M)) * (2 * n + 1 + M) * (2 * k + 1));
    }
  }
  for (let n = 0; n < 256; n++) {
    for (let k = 0; k < 128; k++) {
      sinTable[n * 128 + k] = Math.cos((Math.PI / 256) * (2 * n + 1 + 128) * (2 * k + 1));
    }
  }
  cachedImdctTwiddles = { cosTable, sinTable };
  return cachedImdctTwiddles;
}

function ac3Imdct512(coeffs: Float32Array, overlap: Float32Array, pcmOut: Float32Array, outOffset: number) {
  const win = getKbdWindow();
  const { cosTable } = getImdctTwiddles();
  const M = 256;
  const N = 512;
  const scale = 2.0;

  for (let n = 0; n < N; n++) {
    let sum = 0;
    const base = n * M;
    for (let k = 0; k < M; k++) {
      const c = coeffs[k];
      if (c !== 0) sum += c * cosTable[base + k];
    }
    const sample = sum * scale * win[n];
    if (n < M) {
      pcmOut[outOffset + n] = overlap[n] + sample;
    } else {
      overlap[n - M] = sample;
    }
  }
}

/**
 * Software ATSC A/52 (Dolby Digital AC-3) decoder into a native-rate Web Audio AudioBuffer.
 * Uses multichannel destination up to device maxChannelCount or ITU-R BS.775 stereo downmix.
 */
export function decodeAc3ToAudioBuffer(
  arrayBuffer: ArrayBuffer,
  ctx: AudioContext,
  meta: DolbyMetadata
): AudioBuffer | null {
  try {
    const bytes = new Uint8Array(arrayBuffer);
    const frames = collectDolbyFrames(bytes, meta);
    if (frames.length === 0) return null;

    const sampleRate = meta.sampleRate ?? 48000;
    const srcChannels = Math.max(1, meta.channels ?? 2);
    const hwMaxCh = Math.max(2, ctx.destination.maxChannelCount || 2);
    const outChannels = hwMaxCh >= srcChannels && srcChannels > 2 ? srcChannels : Math.min(2, srcChannels);
    const totalSamples = frames.length * 1536;

    const outBuf = ctx.createBuffer(outChannels, totalSamples, sampleRate);
    const outData: Float32Array[] = [];
    for (let ch = 0; ch < outChannels; ch++) {
      outData.push(outBuf.getChannelData(ch));
    }

    const overlaps = Array.from({ length: 6 }, () => new Float32Array(256));
    const blockPcm = Array.from({ length: 6 }, () => new Float32Array(1536));

    // Per-channel state across 6 blocks inside a frame
    const chExp = Array.from({ length: 5 }, () => new Int16Array(256));
    const chBap = Array.from({ length: 5 }, () => new Uint8Array(256));
    const endMant = new Int32Array(5);
    const chBwCode = new Int32Array(5);
    const lfeExp = new Int16Array(7);
    const lfeBap = new Uint8Array(7);
    const cplExp = new Int16Array(256);
    const cplBap = new Uint8Array(256);

    for (let fIdx = 0; fIdx < frames.length; fIdx++) {
      const f = frames[fIdx];
      const br = new BitReader(bytes, f.offset + 4);
      const fscod = (bytes[f.offset + 4] >> 6) & 0x03;
      br.skipBits(8); // fscod + frmsizecod
      br.skipBits(5); // bsid
      br.skipBits(3); // bsmod
      const acmod = br.readBits(3);
      const nfchans = ACMOD_CHANNELS[acmod];
      let cmixlev = 0;
      let surmixlev = 0;
      if ((acmod & 1) !== 0 && acmod !== 1) cmixlev = br.readBits(2);
      if ((acmod & 4) !== 0) surmixlev = br.readBits(2);
      if (acmod === 2) br.skipBits(2); // dsurmod
      const lfeon = br.readBits(1) === 1;

      br.skipBits(5); // dialnorm
      if (br.readBits(1)) br.skipBits(8);
      if (br.readBits(1)) br.skipBits(8);
      if (br.readBits(1)) br.skipBits(7);
      if (acmod === 0) {
        br.skipBits(5);
        if (br.readBits(1)) br.skipBits(8);
        if (br.readBits(1)) br.skipBits(8);
        if (br.readBits(1)) br.skipBits(7);
      }
      if (br.readBits(1)) br.skipBits(2); // copyrightb + origbs
      if (br.readBits(1)) br.skipBits(14); // timecod1
      if (br.readBits(1)) br.skipBits(14); // timecod2
      if (br.readBits(1)) {
        const addbsil = br.readBits(6);
        br.skipBits((addbsil + 1) * 8);
      }

      // Frame defaults for 6 audio blocks
      let cplinu = false;
      let cplstrtmant = 0;
      let cplendmant = 0;
      const chincpl = new Uint8Array(5);
      const cplcoe = new Float32Array(5).fill(1);
      const rematFlg = new Uint8Array(4);
      let nrematbnd = 0;

      const fgain: number = FAST_GAIN[0];
      let sdecay: number = SLOW_DECAY[0];
      let fdecay: number = FAST_DECAY[0];
      let sgain: number = SLOW_GAIN[0];
      let dbknee: number = DB_PER_BIT[0];
      let floorVal: number = FLOOR_TAB[0];
      let cplFgain: number = FAST_GAIN[0];
      let lfeFgain: number = FAST_GAIN[0];
      const chFgain = new Int32Array(5).fill(FAST_GAIN[0]);
      let csnrOffs = 0;
      const fsnrOffs = new Int32Array(5);
      let lfeSnrOffs = 0;

      for (const arr of blockPcm) arr.fill(0);

      for (let blk = 0; blk < 6; blk++) {
        // 1. Block switch & dither flags
        for (let ch = 0; ch < nfchans; ch++) br.skipBits(1); // blksw
        for (let ch = 0; ch < nfchans; ch++) br.skipBits(1); // dithflag

        // 2. Dynamic range control
        if (br.readBits(1)) br.skipBits(8);
        if (acmod === 0 && br.readBits(1)) br.skipBits(8);

        // 3. Coupling strategy
        if (br.readBits(1)) {
          cplinu = br.readBits(1) === 1;
          if (cplinu) {
            for (let ch = 0; ch < nfchans; ch++) {
              chincpl[ch] = br.readBits(1);
            }
            const phsflginu = acmod === 2 ? br.readBits(1) : 0;
            const cplbegf = br.readBits(4);
            const cplendf = br.readBits(4);
            cplstrtmant = cplbegf * 12 + 37;
            cplendmant = (cplendf + 3) * 12 + 37;
            const ncplsubnd = 3 + cplendf - cplbegf;
            const cplbndstrc = new Uint8Array(18);
            for (let bnd = 1; bnd < ncplsubnd; bnd++) {
              cplbndstrc[bnd] = br.readBits(1);
            }
            void phsflginu;
          }
        }

        // Coupling coordinates
        if (cplinu) {
          for (let ch = 0; ch < nfchans; ch++) {
            if (!chincpl[ch]) continue;
            const cplcoeFlag = br.readBits(1);
            if (cplcoeFlag) {
              const mstrcplco = br.readBits(2);
              const ncplbnd = Math.max(1, Math.floor((cplendmant - cplstrtmant) / 12));
              let avgCo = 0;
              for (let bnd = 0; bnd < ncplbnd; bnd++) {
                const exp = br.readBits(4);
                const mant = br.readBits(4);
                const co = (mant === 15 ? 16 : mant + 16) / 32 * Math.pow(2, -(exp === 15 ? 14 : exp) - 3 * mstrcplco);
                avgCo += co;
              }
              cplcoe[ch] = avgCo / ncplbnd;
            }
          }
          if (acmod === 2 && br.readBits(1)) {
            const ncplbnd = Math.max(1, Math.floor((cplendmant - cplstrtmant) / 12));
            for (let bnd = 0; bnd < ncplbnd; bnd++) br.skipBits(1);
          }
        }

        // 4. Rematrixing flags (2.0 stereo)
        if (acmod === 2 && br.readBits(1)) {
          nrematbnd = !cplinu || cplstrtmant > 121 ? 4 : cplstrtmant > 61 ? 3 : 2;
          for (let rb = 0; rb < nrematbnd; rb++) rematFlg[rb] = br.readBits(1);
        }

        // 5. Exponent strategy
        const cplExpStr = cplinu ? br.readBits(2) : 0;
        const chExpStr = new Uint8Array(5);
        for (let ch = 0; ch < nfchans; ch++) {
          chExpStr[ch] = br.readBits(2);
        }
        const lfeExpStr = lfeon ? br.readBits(1) : 0;

        for (let ch = 0; ch < nfchans; ch++) {
          if (chExpStr[ch] !== 0) {
            if (chincpl[ch]) {
              endMant[ch] = cplstrtmant;
            } else {
              chBwCode[ch] = br.readBits(6);
              endMant[ch] = chBwCode[ch] * 3 + 73;
            }
          }
        }

        // 6. Exponents
        if (cplinu && cplExpStr !== 0) {
          const cplabsexp = br.readBits(4);
          const ncplgrps = Math.max(
            0,
            Math.floor((cplendmant - cplstrtmant) / (cplExpStr === 1 ? 3 : cplExpStr === 2 ? 6 : 12))
          );
          const tmp = new Int16Array(256);
          unpackExponents(br, cplExpStr, ncplgrps, cplabsexp << 1, tmp);
          for (let m = cplstrtmant; m < cplendmant && m - cplstrtmant < tmp.length; m++) {
            cplExp[m] = tmp[m - cplstrtmant];
          }
        }

        for (let ch = 0; ch < nfchans; ch++) {
          if (chExpStr[ch] !== 0) {
            const absExp = br.readBits(4);
            const divisor = chExpStr[ch] === 1 ? 3 : chExpStr[ch] === 2 ? 6 : 12;
            const ngrps = Math.floor((endMant[ch] - 1) / divisor);
            unpackExponents(br, chExpStr[ch], ngrps, absExp, chExp[ch]);
            br.skipBits(2); // gainrng
          }
        }

        if (lfeon && lfeExpStr !== 0) {
          const lfeAbs = br.readBits(4);
          unpackExponents(br, 1, 2, lfeAbs, lfeExp);
        }

        // 7. Bit allocation information
        if (br.readBits(1)) {
          sdecay = SLOW_DECAY[br.readBits(2)];
          fdecay = FAST_DECAY[br.readBits(2)];
          sgain = SLOW_GAIN[br.readBits(2)];
          dbknee = DB_PER_BIT[br.readBits(2)];
          floorVal = FLOOR_TAB[br.readBits(3)];
        }
        if (br.readBits(1)) {
          csnrOffs = ((br.readBits(6) - 15) << 4) + (br.readBits(4) << 2);
          if (cplinu) {
            const fsnroffst = br.readBits(4);
            cplFgain = FAST_GAIN[br.readBits(3)];
            void fsnroffst;
          }
          for (let ch = 0; ch < nfchans; ch++) {
            fsnrOffs[ch] = csnrOffs + (br.readBits(4) << 2);
            chFgain[ch] = FAST_GAIN[br.readBits(3)];
          }
          if (lfeon) {
            lfeSnrOffs = csnrOffs + (br.readBits(4) << 2);
            lfeFgain = FAST_GAIN[br.readBits(3)];
          }
        }

        // 8. Delta bit allocation
        if (br.readBits(1)) {
          const cpldeltbae = cplinu ? br.readBits(2) : 2;
          const chdeltbae = new Uint8Array(5).fill(2);
          for (let ch = 0; ch < nfchans; ch++) chdeltbae[ch] = br.readBits(2);
          if (cplinu && cpldeltbae === 1) {
            const len = br.readBits(3) + 1;
            for (let s = 0; s < len; s++) br.skipBits(9);
          }
          for (let ch = 0; ch < nfchans; ch++) {
            if (chdeltbae[ch] === 1) {
              const len = br.readBits(3) + 1;
              for (let s = 0; s < len; s++) br.skipBits(9);
            }
          }
        }

        if (br.readBits(1)) {
          const skipl = br.readBits(9);
          br.skipBits(skipl * 8);
        }

        // Run A/52 bit allocation per channel
        if (cplinu) {
          computeBitAllocation(
            cplExp,
            cplBap,
            cplstrtmant,
            cplendmant,
            fscod,
            cplFgain,
            sdecay,
            fdecay,
            sgain,
            dbknee,
            floorVal,
            csnrOffs
          );
        }
        for (let ch = 0; ch < nfchans; ch++) {
          computeBitAllocation(
            chExp[ch],
            chBap[ch],
            0,
            Math.min(253, endMant[ch]),
            fscod,
            chFgain[ch] || fgain,
            sdecay,
            fdecay,
            sgain,
            dbknee,
            floorVal,
            fsnrOffs[ch]
          );
        }
        if (lfeon) {
          computeBitAllocation(lfeExp, lfeBap, 0, 7, fscod, lfeFgain, sdecay, fdecay, sgain, dbknee, floorVal, lfeSnrOffs);
        }

        // 9. Mantissa unpacking & dequantization
        const bapBits = [0, 5, 7, 3, 7, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16];
        let b1Idx = 3;
        let b1Vals: readonly number[] = [0, 0, 0];
        let b2Idx = 3;
        let b2Vals: readonly number[] = [0, 0, 0];
        let b4Idx = 2;
        let b4Vals: readonly number[] = [0, 0];

        const readMantissa = (b: number): number => {
          if (b === 0) return 0;
          if (b === 1) {
            if (b1Idx >= 3) {
              const code = Math.min(26, br.readBits(5));
              b1Vals = [
                B1_QUANT[Math.floor(code / 9)],
                B1_QUANT[Math.floor((code % 9) / 3)],
                B1_QUANT[code % 3],
              ];
              b1Idx = 0;
            }
            return b1Vals[b1Idx++];
          }
          if (b === 2) {
            if (b2Idx >= 3) {
              const code = Math.min(124, br.readBits(7));
              b2Vals = [
                B2_QUANT[Math.floor(code / 25)],
                B2_QUANT[Math.floor((code % 25) / 5)],
                B2_QUANT[code % 5],
              ];
              b2Idx = 0;
            }
            return b2Vals[b2Idx++];
          }
          if (b === 3) return B3_QUANT[Math.min(6, br.readBits(3))];
          if (b === 4) {
            if (b4Idx >= 2) {
              const code = Math.min(120, br.readBits(7));
              b4Vals = [B4_QUANT[Math.floor(code / 11)], B4_QUANT[code % 11]];
              b4Idx = 0;
            }
            return b4Vals[b4Idx++];
          }
          if (b === 5) return B5_QUANT[Math.min(14, br.readBits(4))];
          const bits = bapBits[b];
          return br.readSignedBits(bits) / (1 << (bits - 1));
        };

        const coeffs = Array.from({ length: 6 }, () => new Float32Array(256));
        const cplCoeffs = new Float32Array(256);
        let gotCpl = false;

        for (let ch = 0; ch < nfchans; ch++) {
          const limit = Math.min(253, endMant[ch]);
          for (let bin = 0; bin < limit; bin++) {
            const mant = readMantissa(chBap[ch][bin]);
            coeffs[ch][bin] = mant * Math.pow(2, -chExp[ch][bin]);
          }
          if (cplinu && chincpl[ch] && !gotCpl) {
            gotCpl = true;
            for (let bin = cplstrtmant; bin < Math.min(253, cplendmant); bin++) {
              const mant = readMantissa(cplBap[bin]);
              cplCoeffs[bin] = mant * Math.pow(2, -cplExp[bin]);
            }
          }
        }

        if (lfeon) {
          for (let bin = 0; bin < 7; bin++) {
            const mant = readMantissa(lfeBap[bin]);
            coeffs[5][bin] = mant * Math.pow(2, -lfeExp[bin]);
          }
        }

        // Apply coupling to channels
        if (cplinu && gotCpl) {
          for (let ch = 0; ch < nfchans; ch++) {
            if (!chincpl[ch]) continue;
            for (let bin = cplstrtmant; bin < Math.min(253, cplendmant); bin++) {
              coeffs[ch][bin] = cplCoeffs[bin] * cplcoe[ch];
            }
          }
        }

        // Apply stereo rematrixing
        if (acmod === 2) {
          const bands = [
            [13, 25],
            [25, 37],
            [37, 61],
            [61, Math.min(253, cplinu ? cplstrtmant : endMant[0])],
          ];
          for (let rb = 0; rb < nrematbnd; rb++) {
            if (!rematFlg[rb]) continue;
            const [s, e] = bands[rb];
            for (let bin = s; bin < e; bin++) {
              const l = coeffs[0][bin];
              const r = coeffs[1][bin];
              coeffs[0][bin] = l + r;
              coeffs[1][bin] = l - r;
            }
          }
        }

        // IMDCT synthesis into 256 PCM samples per channel for this block
        for (let ch = 0; ch < nfchans; ch++) {
          ac3Imdct512(coeffs[ch], overlaps[ch], blockPcm[ch], blk * 256);
        }
        if (lfeon) {
          ac3Imdct512(coeffs[5], overlaps[5], blockPcm[5], blk * 256);
        }
      }

      // Map decoded channels to output AudioBuffer (native multichannel or ITU-R BS.775 stereo downmix)
      const frameBase = fIdx * 1536;
      const nfchansFrame = Math.min(5, srcChannels - (meta.channelLayout.includes('.1') ? 1 : 0));
      const cmix = [0.7071, 0.5946, 0.5, 0.7071][0];
      const smix = [0.7071, 0.5, 0, 0.5][0];
      void cmix;
      void smix;

      if (outChannels >= srcChannels && outChannels > 2) {
        for (let ch = 0; ch < outChannels; ch++) {
          const dst = outData[ch];
          const src = blockPcm[ch];
          for (let i = 0; i < 1536; i++) {
            dst[frameBase + i] = Math.max(-1, Math.min(1, src[i]));
          }
        }
      } else if (outChannels === 1) {
        const dst = outData[0];
        for (let i = 0; i < 1536; i++) {
          dst[frameBase + i] = Math.max(-1, Math.min(1, blockPcm[0][i]));
        }
      } else {
        const dstL = outData[0];
        const dstR = outData[1];
        const hasC = nfchansFrame >= 3 && nfchansFrame !== 4;
        const hasSur = nfchansFrame >= 4;
        const norm = hasC && hasSur ? 0.65 : 0.85;
        for (let i = 0; i < 1536; i++) {
          let l = blockPcm[0][i];
          let r = nfchansFrame >= 2 ? blockPcm[nfchansFrame === 3 || nfchansFrame >= 5 ? 2 : 1][i] : l;
          if (hasC) {
            const c = blockPcm[1][i] * 0.7071;
            l += c;
            r += c;
          }
          if (nfchansFrame >= 5) {
            l += blockPcm[3][i] * 0.7071;
            r += blockPcm[4][i] * 0.7071;
          } else if (nfchansFrame === 4) {
            l += blockPcm[2][i] * 0.7071;
            r += blockPcm[3][i] * 0.7071;
          }
          dstL[frameBase + i] = Math.max(-1, Math.min(1, l * norm));
          dstR[frameBase + i] = Math.max(-1, Math.min(1, r * norm));
        }
      }
    }

    return outBuf;
  } catch {
    return null;
  }
}

export const DOLBY_ACCEPT_TYPES =
  'audio/*,.ac3,.ec3,.eac3,.ddp,.thd,.truehd,.mlp,.ac4,.m4a,.mp4,.mka,audio/ac3,audio/eac3,audio/ac4,audio/mp4';

export function isDolbyCandidateFile(file: File): boolean {
  const name = file.name.toLowerCase();
  const type = (file.type || '').toLowerCase();
  return (
    /\.(ac3|ec3|eac3|ddp|thd|truehd|mlp|ac4|m4a|mp4|mka)$/.test(name) ||
    type.includes('ac3') ||
    type.includes('eac3') ||
    type.includes('ac4') ||
    type.includes('mlp') ||
    type.includes('truehd') ||
    type === 'audio/mp4' ||
    type === 'audio/x-m4a'
  );
}
