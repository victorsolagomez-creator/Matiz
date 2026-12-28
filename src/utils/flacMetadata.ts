import type { MediaLyricLine } from '../data/appData';

export interface ParsedFlacMetadata {
  title?: string;
  artist?: string;
  album?: string;
  durationSec?: number;
  isHiRes?: boolean;
  coverUrl?: string;
  lyrics?: MediaLyricLine[];
}

const utf8Decoder = new TextDecoder('utf-8', { fatal: false });
const latin1Decoder = new TextDecoder('latin1');

function readSynchsafeInt(b0: number, b1: number, b2: number, b3: number): number {
  return ((b0 & 0x7f) << 21) | ((b1 & 0x7f) << 14) | ((b2 & 0x7f) << 7) | (b3 & 0x7f);
}

function detectImageMime(bytes: Uint8Array, declaredMime: string): string {
  const mime = declaredMime.trim().toLowerCase();
  if (mime.startsWith('image/') && mime !== 'image/') return mime;
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'image/png';
  }
  if (bytes.length >= 4 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    return 'image/gif';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return 'image/jpeg';
}

interface ParsedPicture {
  pictureType: number;
  blob: Blob;
}

function parseFlacPictureBlock(bytes: Uint8Array): ParsedPicture | null {
  if (bytes.length < 32) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 0;

  const pictureType = view.getUint32(pos, false);
  pos += 4;

  const mimeLen = view.getUint32(pos, false);
  pos += 4;
  if (pos + mimeLen + 4 > bytes.length) return null;
  const declaredMime = utf8Decoder.decode(bytes.subarray(pos, pos + mimeLen));
  pos += mimeLen;

  // Linked URI picture rather than embedded bytes
  if (declaredMime.trim() === '-->') return null;

  const descLen = view.getUint32(pos, false);
  pos += 4;
  if (pos + descLen + 20 > bytes.length) return null;
  pos += descLen;

  // Skip width, height, depth, indexed colors (4 x uint32)
  pos += 16;

  const dataLen = view.getUint32(pos, false);
  pos += 4;
  if (dataLen === 0 || pos + dataLen > bytes.length) return null;

  const imgBytes = bytes.slice(pos, pos + dataLen);
  const mime = detectImageMime(imgBytes, declaredMime);
  return {
    pictureType,
    blob: new Blob([imgBytes], { type: mime }),
  };
}

function decodeBase64ToBytes(b64: string): Uint8Array | null {
  try {
    const clean = b64.replace(/\s+/g, '');
    const binary = atob(clean);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

const LRC_LINE_TAG_RE = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const LRC_META_LINE_RE = /^\[(ti|ar|al|au|by|length|re|ve|la|tool|#):/i;
const LRC_OFFSET_RE = /^\[offset:\s*([+-]?\d+)\s*\]$/i;
const INLINE_WORD_TIME_RE = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g;

export function parseEmbeddedLyrics(rawCandidates: string[], durationSec?: number): MediaLyricLine[] | undefined {
  const safeDuration = durationSec && durationSec > 0 ? durationSec : 180;

  // Prefer whichever candidate contains synced [mm:ss] LRC timestamps
  const ordered = [...rawCandidates].sort((a, b) => {
    const aHasLrc = /\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/.test(a) ? 1 : 0;
    const bHasLrc = /\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/.test(b) ? 1 : 0;
    return bHasLrc - aHasLrc;
  });

  for (const raw of ordered) {
    const text = raw.replace(/\u0000/g, '').trim();
    if (!text) continue;

    const lines = text.split(/\r?\n|\r/);
    let offsetSec = 0;
    const synced: Array<{ timeSec: number; text: string }> = [];

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;

      const offsetMatch = trimmed.match(LRC_OFFSET_RE);
      if (offsetMatch) {
        offsetSec = Number(offsetMatch[1]) / 1000;
        continue;
      }

      if (LRC_META_LINE_RE.test(trimmed)) continue;

      LRC_LINE_TAG_RE.lastIndex = 0;
      const timestamps: number[] = [];
      let match: RegExpExecArray | null;
      while ((match = LRC_LINE_TAG_RE.exec(trimmed)) !== null) {
        const mins = Number(match[1]);
        const secs = Number(match[2]);
        const fracRaw = match[3] ?? '';
        let frac = 0;
        if (fracRaw.length === 1) frac = Number(fracRaw) / 10;
        else if (fracRaw.length === 2) frac = Number(fracRaw) / 100;
        else if (fracRaw.length >= 3) frac = Number(fracRaw.slice(0, 3)) / 1000;
        timestamps.push(mins * 60 + secs + frac);
      }

      if (timestamps.length > 0) {
        const cleanLyric = trimmed
          .replace(LRC_LINE_TAG_RE, '')
          .replace(INLINE_WORD_TIME_RE, '')
          .replace(/\s{2,}/g, ' ')
          .trim();

        if (!cleanLyric) continue;
        for (const t of timestamps) {
          synced.push({ timeSec: Math.max(0, t - offsetSec), text: cleanLyric });
        }
      }
    }

    if (synced.length > 0) {
      synced.sort((a, b) => a.timeSec - b.timeSec);
      return synced.map((item) => ({
        timeSec: item.timeSec,
        atPct: Math.max(0, Math.min(99.9, Number(((item.timeSec / safeDuration) * 100).toFixed(3)))),
        text: item.text,
      }));
    }
  }

  // Fallback to unsynced multi-line embedded lyrics
  for (const raw of ordered) {
    const cleanLines = raw
      .replace(/\u0000/g, '')
      .split(/\r?\n|\r/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !LRC_META_LINE_RE.test(l));

    if (cleanLines.length > 0) {
      const total = cleanLines.length;
      return cleanLines.map((line, idx) => ({
        atPct: Number(((idx / Math.max(1, total)) * 92).toFixed(3)),
        text: line,
      }));
    }
  }

  return undefined;
}

function decodeId3TextFrame(frameBytes: Uint8Array): string {
  if (frameBytes.length < 2) return '';
  const enc = frameBytes[0];
  const payload = frameBytes.subarray(1);
  if (enc === 0) return latin1Decoder.decode(payload).replace(/\u0000+$/, '');
  if (enc === 3) return utf8Decoder.decode(payload).replace(/\u0000+$/, '');
  if (enc === 1 || enc === 2) {
    try {
      const decoder = new TextDecoder(enc === 1 ? 'utf-16le' : 'utf-16be');
      let start = 0;
      if (
        payload.length >= 2 &&
        ((payload[0] === 0xff && payload[1] === 0xfe) || (payload[0] === 0xfe && payload[1] === 0xff))
      ) {
        const isLe = payload[0] === 0xff;
        start = 2;
        return new TextDecoder(isLe ? 'utf-16le' : 'utf-16be')
          .decode(payload.subarray(start))
          .replace(/\u0000+$/, '');
      }
      return decoder.decode(payload).replace(/\u0000+$/, '');
    } catch {
      return utf8Decoder.decode(payload).replace(/\u0000+$/, '');
    }
  }
  return utf8Decoder.decode(payload).replace(/\u0000+$/, '');
}

function decodeId3UsltFrame(frameBytes: Uint8Array): string {
  if (frameBytes.length < 5) return '';
  const enc = frameBytes[0];
  // 3 bytes language code at indices 1..3, followed by content descriptor + null terminator + lyrics text
  let pos = 4;
  if (enc === 1 || enc === 2) {
    while (pos + 1 < frameBytes.length) {
      if (frameBytes[pos] === 0 && frameBytes[pos + 1] === 0) {
        pos += 2;
        break;
      }
      pos += 2;
    }
  } else {
    while (pos < frameBytes.length) {
      if (frameBytes[pos] === 0) {
        pos += 1;
        break;
      }
      pos += 1;
    }
  }
  if (pos >= frameBytes.length) return '';
  const wrapped = new Uint8Array(1 + (frameBytes.length - pos));
  wrapped[0] = enc;
  wrapped.set(frameBytes.subarray(pos), 1);
  return decodeId3TextFrame(wrapped);
}

/** Fallback parser if a FLAC file has a prepended ID3v2 tag before the `fLaC` marker */
function parsePrependedId3v2(
  bytes: Uint8Array,
  id3Major: number,
  out: {
    title?: string;
    artist?: string;
    album?: string;
    lyricCandidates: string[];
    pictures: ParsedPicture[];
  }
) {
  let pos = 10;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  while (pos + 10 <= bytes.length) {
    if (bytes[pos] === 0) break;
    const frameId = latin1Decoder.decode(bytes.subarray(pos, pos + 4));
    if (!/^[A-Z0-9]{4}$/.test(frameId)) break;

    const frameSize =
      id3Major >= 4
        ? readSynchsafeInt(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7])
        : view.getUint32(pos + 4, false);
    pos += 10;
    if (frameSize <= 0 || pos + frameSize > bytes.length) break;

    const frameData = bytes.subarray(pos, pos + frameSize);
    pos += frameSize;

    if (frameId === 'TIT2' && !out.title) out.title = decodeId3TextFrame(frameData).trim();
    else if ((frameId === 'TPE1' || frameId === 'TPE2') && !out.artist) {
      out.artist = decodeId3TextFrame(frameData).trim();
    } else if (frameId === 'TALB' && !out.album) {
      out.album = decodeId3TextFrame(frameData).trim();
    } else if (frameId === 'USLT') {
      const text = decodeId3UsltFrame(frameData).trim();
      if (text) out.lyricCandidates.push(text);
    } else if (frameId === 'APIC' && frameData.length > 4) {
      const enc = frameData[0];
      let p = 1;
      while (p < frameData.length && frameData[p] !== 0) p++;
      const declaredMime = latin1Decoder.decode(frameData.subarray(1, p));
      p++; // skip null
      if (p >= frameData.length) continue;
      const pictureType = frameData[p++];
      if (enc === 1 || enc === 2) {
        while (p + 1 < frameData.length && !(frameData[p] === 0 && frameData[p + 1] === 0)) p += 2;
        p += 2;
      } else {
        while (p < frameData.length && frameData[p] !== 0) p++;
        p++;
      }
      if (p < frameData.length && declaredMime.trim() !== '-->') {
        const imgBytes = frameData.slice(p);
        out.pictures.push({
          pictureType,
          blob: new Blob([imgBytes], { type: detectImageMime(imgBytes, declaredMime) }),
        });
      }
    }
  }
}

export async function parseFlacMetadata(file: File): Promise<ParsedFlacMetadata> {
  const result: ParsedFlacMetadata = {};
  if (file.size < 12) return result;

  const head = new Uint8Array(await file.slice(0, Math.min(16, file.size)).arrayBuffer());
  let offset = 0;

  const lyricCandidates: string[] = [];
  const pictures: ParsedPicture[] = [];
  const tagState = {
    title: undefined as string | undefined,
    artist: undefined as string | undefined,
    album: undefined as string | undefined,
    lyricCandidates,
    pictures,
  };

  // Handle rare FLAC files with an ID3v2 header prepended before `fLaC`
  if (head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) {
    const major = head[3];
    const flags = head[5];
    const tagSize = readSynchsafeInt(head[6], head[7], head[8], head[9]);
    const totalId3Size = 10 + tagSize + ((flags & 0x10) !== 0 ? 10 : 0);
    if (totalId3Size < file.size && totalId3Size <= 16 * 1024 * 1024) {
      const id3Bytes = new Uint8Array(await file.slice(0, totalId3Size).arrayBuffer());
      parsePrependedId3v2(id3Bytes, major, tagState);
      offset = totalId3Size;
    } else {
      return result;
    }
  }

  // Verify `fLaC` stream marker
  if (offset + 4 > file.size) return result;
  const marker = new Uint8Array(await file.slice(offset, offset + 4).arrayBuffer());
  if (marker[0] !== 0x66 || marker[1] !== 0x4c || marker[2] !== 0x61 || marker[3] !== 0x43) {
    return result;
  }
  offset += 4;

  let blockCount = 0;
  const maxMetaScan = Math.min(file.size, 32 * 1024 * 1024);
  let albumArtistFallback: string | undefined;

  while (offset + 4 <= maxMetaScan && blockCount < 64) {
    blockCount++;
    const hdr = new Uint8Array(await file.slice(offset, offset + 4).arrayBuffer());
    const isLast = (hdr[0] & 0x80) !== 0;
    const blockType = hdr[0] & 0x7f;
    const blockLen = (hdr[1] << 16) | (hdr[2] << 8) | hdr[3];
    offset += 4;

    if (offset + blockLen > file.size) break;

    if (blockType === 0 && blockLen >= 18) {
      // STREAMINFO (big-endian bitfields)
      const d = new Uint8Array(await file.slice(offset, offset + 18).arrayBuffer());
      const sampleRate = (d[10] << 12) | (d[11] << 4) | (d[12] >> 4);
      const bitDepth = (((d[12] & 0x01) << 4) | (d[13] >> 4)) + 1;
      const totalSamplesHigh = d[13] & 0x0f;
      const totalSamplesLow = ((d[14] << 24) | (d[15] << 16) | (d[16] << 8) | d[17]) >>> 0;
      const totalSamples = totalSamplesHigh * 4294967296 + totalSamplesLow;
      if (sampleRate > 0 && totalSamples > 0) {
        result.durationSec = totalSamples / sampleRate;
      }
      if (sampleRate > 48000 || bitDepth >= 24) {
        result.isHiRes = true;
      }
    } else if (blockType === 4 && blockLen >= 8 && blockLen <= 4 * 1024 * 1024) {
      // VORBIS_COMMENT (little-endian lengths!)
      const vcBytes = new Uint8Array(await file.slice(offset, offset + blockLen).arrayBuffer());
      const view = new DataView(vcBytes.buffer, vcBytes.byteOffset, vcBytes.byteLength);
      let pos = 0;
      const vendorLen = view.getUint32(pos, true);
      pos += 4 + vendorLen;
      if (pos + 4 <= vcBytes.length) {
        const count = view.getUint32(pos, true);
        pos += 4;
        for (let i = 0; i < count && pos + 4 <= vcBytes.length; i++) {
          const entryLen = view.getUint32(pos, true);
          pos += 4;
          if (pos + entryLen > vcBytes.length) break;
          const entry = utf8Decoder.decode(vcBytes.subarray(pos, pos + entryLen));
          pos += entryLen;

          const eqIdx = entry.indexOf('=');
          if (eqIdx <= 0) continue;
          const key = entry.slice(0, eqIdx).trim().toUpperCase();
          const val = entry.slice(eqIdx + 1);
          const trimmed = val.trim();
          if (!trimmed) continue;

          if (key === 'TITLE' && !tagState.title) tagState.title = trimmed;
          else if (key === 'ARTIST' && !tagState.artist) tagState.artist = trimmed;
          else if (key === 'ALBUMARTIST' && !albumArtistFallback) albumArtistFallback = trimmed;
          else if (key === 'ALBUM' && !tagState.album) tagState.album = trimmed;
          else if (
            key === 'LYRICS' ||
            key === 'SYNCEDLYRICS' ||
            key === 'UNSYNCEDLYRICS' ||
            key === 'UNSYNCHRONISEDLYRICS' ||
            key === 'UNSYNCHRONIZEDLYRICS' ||
            key === 'UNSYNCHRONISED LYRICS' ||
            key === 'UNSYNCHRONIZED LYRICS' ||
            key === 'LYRIC' ||
            key === 'LRC' ||
            key === 'USLT' ||
            key === 'SYLT'
          ) {
            lyricCandidates.push(val);
          } else if (key === 'METADATA_BLOCK_PICTURE') {
            const picBytes = decodeBase64ToBytes(trimmed);
            if (picBytes) {
              const parsedPic = parseFlacPictureBlock(picBytes);
              if (parsedPic) pictures.push(parsedPic);
            }
          }
        }
      }
    } else if (blockType === 6 && blockLen >= 32 && blockLen <= 16 * 1024 * 1024) {
      // PICTURE block (big-endian)
      const picBytes = new Uint8Array(await file.slice(offset, offset + blockLen).arrayBuffer());
      const parsedPic = parseFlacPictureBlock(picBytes);
      if (parsedPic) pictures.push(parsedPic);
    }

    offset += blockLen;
    if (isLast) break;
  }

  if (tagState.title) result.title = tagState.title;
  if (tagState.artist || albumArtistFallback) result.artist = tagState.artist || albumArtistFallback;
  if (tagState.album) result.album = tagState.album;

  if (pictures.length > 0) {
    // Prefer Front Cover (type 3), else fallback to first embedded image
    const preferred = pictures.find((p) => p.pictureType === 3) ?? pictures[0];
    result.coverUrl = URL.createObjectURL(preferred.blob);
  }

  if (lyricCandidates.length > 0) {
    result.lyrics = parseEmbeddedLyrics(lyricCandidates, result.durationSec);
  }

  return result;
}

/** Lightweight header probe for lossless WAV and AIFF high-resolution tracks (>16-bit or >48kHz) */
export async function probeHiResAudio(file: File): Promise<boolean> {
  try {
    const buf = await file.slice(0, Math.min(4096, file.size)).arrayBuffer();
    const view = new DataView(buf);
    const len = view.byteLength;

    // RIFF/WAVE
    if (len >= 44 && view.getUint32(0, false) === 0x52494646 && view.getUint32(8, false) === 0x57415645) {
      let off = 12;
      while (off + 8 <= len) {
        const id = view.getUint32(off, false);
        const sz = view.getUint32(off + 4, true);
        if (id === 0x666d7420 && off + 24 <= len) {
          const fmt = view.getUint16(off + 8, true);
          const sr = view.getUint32(off + 12, true);
          const bps = view.getUint16(off + 22, true);
          let isPcm = fmt === 1 || fmt === 3;
          if (fmt === 0xfffe && off + 34 <= len) {
            const sub = view.getUint16(off + 32, true);
            isPcm = sub === 1 || sub === 3;
          }
          return isPcm && (sr > 48000 || bps >= 24);
        }
        if (sz === 0) break;
        off += 8 + sz + (sz & 1);
      }
    }

    // AIFF / AIFC
    if (
      len >= 54 &&
      view.getUint32(0, false) === 0x464f524d &&
      (view.getUint32(8, false) === 0x41494646 || view.getUint32(8, false) === 0x41494643)
    ) {
      let off = 12;
      while (off + 8 <= len) {
        const id = view.getUint32(off, false);
        const sz = view.getUint32(off + 4, false);
        if (id === 0x434f4d4d && off + 26 <= len) {
          const bps = view.getInt16(off + 14, false);
          const exp = ((view.getUint16(off + 16, false) & 0x7fff) - 16383) - 31;
          const mantissaHi = view.getUint32(off + 18, false);
          const sr = Math.round(mantissaHi * Math.pow(2, exp));
          return bps >= 24 || (Number.isFinite(sr) && sr > 48000);
        }
        if (sz === 0) break;
        off += 8 + sz + (sz & 1);
      }
    }
  } catch {
    // Ignore header read failures
  }
  return false;
}
