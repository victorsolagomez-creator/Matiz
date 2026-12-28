import React, { useMemo } from 'react';
import type { AppSeason } from '../theme/seasonalTheme';
import { getWorldCupKit, type WorldCupFlagLayout, type WorldCupJerseyPattern, type WorldCupKit } from '../theme/worldCupCountry';
import { detectSpainRegion } from '../theme/spainElections';

export const WINTER_SCENE_COUNT = 10;

export type WinterSceneId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

interface PixelSpriteProps {
  grid: string[];
  palette: Record<string, string>;
  pixelSize?: number;
  className?: string;
}

const spriteUrlCache = new Map<string, string>();

const parseHex = (hex: string): [number, number, number] => {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const clampByte = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

const luminance = ([r, g, b]: [number, number, number]) => 0.299 * r + 0.587 * g + 0.114 * b;

/**
 * Generates a crisp Scale2x (AdvMAME2x) high-resolution pixel-art PNG data URL
 * with subtle isometric top-left rim highlights, bottom-right depth shading,
 * and tactile knit/puffer micro-texture — cached once per sprite for zero GPU/DOM cost.
 */
const buildHighResSpriteUrl = (grid: string[], palette: Record<string, string>): string => {
  if (typeof document === 'undefined') return '';
  const cacheKey = `${grid.join('|')}::${Object.entries(palette)
    .map(([k, v]) => `${k}=${v}`)
    .join(',')}`;
  const cached = spriteUrlCache.get(cacheKey);
  if (cached) return cached;

  const h = grid.length;
  const w = grid[0]?.length ?? 0;
  if (w === 0 || h === 0) return '';

  const getKey = (x: number, y: number): string => {
    if (x < 0 || y < 0 || x >= w || y >= h) return '.';
    const ch = grid[y][x];
    return palette[ch] ? ch : '.';
  };

  // Pass 1: Classic Scale2x (EPX) — turns stairstep diagonals into silky pixel-art curves
  const uw = w * 2;
  const uh = h * 2;
  const up: string[] = new Array(uw * uh).fill('.');

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const P = getKey(x, y);
      const A = getKey(x, y - 1);
      const B = getKey(x + 1, y);
      const C = getKey(x - 1, y);
      const D = getKey(x, y + 1);

      const e1 = C === A && C !== D && A !== B ? A : P;
      const e2 = A === B && A !== C && B !== D ? B : P;
      const e3 = D === C && D !== B && C !== A ? C : P;
      const e4 = B === D && B !== A && D !== C ? D : P;

      const x2 = x * 2;
      const y2 = y * 2;
      up[y2 * uw + x2] = e1;
      up[y2 * uw + x2 + 1] = e2;
      up[(y2 + 1) * uw + x2] = e3;
      up[(y2 + 1) * uw + x2 + 1] = e4;
    }
  }

  // Pass 2: Soft isometric rim highlights, ambient depth occlusion & knit micro-stipple
  const canvas = document.createElement('canvas');
  canvas.width = uw;
  canvas.height = uh;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const img = ctx.createImageData(uw, uh);
  const data = img.data;
  const rgbCache = new Map<string, [number, number, number]>();
  const getRgb = (k: string): [number, number, number] => {
    let rgb = rgbCache.get(k);
    if (!rgb) {
      rgb = parseHex(palette[k]);
      rgbCache.set(k, rgb);
    }
    return rgb;
  };

  const isEdgeOrDark = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= uw || y >= uh) return true;
    const k = up[y * uw + x];
    if (k === '.') return true;
    return luminance(getRgb(k)) < 58;
  };

  for (let y = 0; y < uh; y++) {
    for (let x = 0; x < uw; x++) {
      const k = up[y * uw + x];
      if (k === '.') continue;

      const base = getRgb(k);
      const lum = luminance(base);
      let delta = 0;

      // Preserve crisp dark outlines, pure white glints, and tiny dark eyes untouched
      if (lum >= 60 && lum <= 246) {
        const topOrLeftEdge = isEdgeOrDark(x, y - 1) || isEdgeOrDark(x - 1, y);
        const bottomOrRightEdge = isEdgeOrDark(x, y + 1) || isEdgeOrDark(x + 1, y);

        if (topOrLeftEdge && !bottomOrRightEdge) {
          delta += 18;
        } else if (bottomOrRightEdge && !topOrLeftEdge) {
          delta -= 16;
        } else {
          // Subtle tactile knit/puffer weave variation
          delta += (x + y * 2) % 3 === 0 ? 5 : (x * 2 + y) % 3 === 0 ? -4 : 0;
        }
      }

      const idx = (y * uw + x) * 4;
      data[idx] = clampByte(base[0] + delta);
      data[idx + 1] = clampByte(base[1] + delta);
      data[idx + 2] = clampByte(base[2] + delta);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const url = canvas.toDataURL('image/png');
  spriteUrlCache.set(cacheKey, url);
  return url;
};

export const PixelSprite: React.FC<PixelSpriteProps> = ({
  grid,
  palette,
  pixelSize = 1.1,
  className = '',
}) => {
  const h = grid.length;
  const w = grid[0]?.length ?? 0;
  const src = useMemo(() => buildHighResSpriteUrl(grid, palette), [grid, palette]);

  if (!src) return null;

  return (
    <img
      src={src}
      alt=""
      width={Math.round(w * pixelSize)}
      height={Math.round(h * pixelSize)}
      draggable={false}
      className={className}
      style={{
        width: `${w * pixelSize}px`,
        height: `${h * pixelSize}px`,
        maxWidth: 'none',
        imageRendering: 'pixelated',
      }}
      aria-hidden="true"
    />
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// High-Resolution Isometric Cozy Pixel-Art Sprites (+16% pixel grid density)
// ─────────────────────────────────────────────────────────────────────────────

// Rider A (18x21): pom-pom knit beanie, glossy cyan goggles, blush, olive puffer, red fringed scarf, snowboard
const RIDER_A_GRID = [
  '.......oooo.......',
  '......oWWwwo......',
  '.....ooHHhhoo.....',
  '....oHHhhHHhho....',
  '...oHhhHHHhHHho...',
  '...oHWWWWWWWWwo...',
  '...oBGGggGGgGBo...',
  '...oBgGWWgGwgBo...',
  '...oBSsSkSSsSBo...',
  '...oSSmSSSSmSSo...',
  '...ooRRRRrrrroo...',
  '..oRrRJJjJJJjRRo..',
  '.oRrJJJjjJJJJJwo..',
  '.oo.oJJjZZjJJjoo..',
  '....oJJjjJJJjjro..',
  '....oPPpp.PPppo...',
  '...obPpp..pPpbo...',
  '..obPp.....pPbbo..',
  '.obBBBBbBBbBBBbo..',
  'oBbBBBBBBBBBBBBbbo',
  '.oooooooooooooooo.',
];

const RIDER_A_PALETTE: Record<string, string> = {
  o: '#29231f',
  H: '#58606d',
  h: '#808a99',
  W: '#f7fafc',
  w: '#d5dde6',
  B: '#3b4a59',
  b: '#5c3c29',
  G: '#9de0ff',
  g: '#4e96c7',
  S: '#f4cbb0',
  s: '#d8a686',
  m: '#e89b8d',
  k: '#1f2328',
  R: '#db5244',
  r: '#a33226',
  J: '#6b776e',
  j: '#4c574f',
  Z: '#93a196',
  P: '#3d4048',
  p: '#2a2d33',
};

// Rider B (18x20): fur trapper hat, earflaps, amber quilted parka, slate scarf, crimson board
const RIDER_B_GRID = [
  '.....oooooooo.....',
  '....oTTttTTtTo....',
  '...oTTTtttTTTto...',
  '...oTFFFFFFFFTo...',
  '...oFTTSSSSSTFo...',
  '..oFSSSSkSkSSSFo..',
  '..oFSsmSSSSmsSFo..',
  '...ooSSssssSSoo...',
  '...oCCCccCCCcCo...',
  '..ooYYyyYYYYyyYo..',
  '.oWYYyyYYZZyyYYWo.',
  '.ooYYYyyyyYYYYYoo.',
  '...oYYYYyyYYYYyo..',
  '...oPPppPPppPPo...',
  '...obPPp..pPPbo...',
  '..obPP......PPbo..',
  '.oDDDDdDDDDdDDDdo.',
  'oDDdddDDDDDDdddDdo',
  '.oDDDDDDDDDDDDDdo.',
  '..oooooooooooooo..',
];

const RIDER_B_PALETTE: Record<string, string> = {
  o: '#29231f',
  T: '#875c40',
  t: '#b07e5b',
  F: '#f4ebdc',
  S: '#f4cbb0',
  s: '#d8a686',
  m: '#e89b8d',
  k: '#1f1c1a',
  C: '#4d7391',
  c: '#36546c',
  Y: '#e3ad49',
  y: '#bd8726',
  Z: '#f5ce73',
  W: '#f7f3eb',
  P: '#433831',
  p: '#2e2621',
  b: '#63412d',
  D: '#a13f34',
  d: '#722820',
};

// Crimson wooden toboggan / gift sled (14x11)
const SLED_GRID = [
  '....oooooo....',
  '...oPPppPPo...',
  '..oPPWWWWPPo..',
  '..oPpWYYWpPo..',
  '..oPPWWWWPPo..',
  '.ooRRRRRRrroo.',
  'oRRRrrRRRRRrro',
  'oRRRRRRRRRRrro',
  '.oBBbbBBbbBBo.',
  '..oBBBBBBBbo..',
  '...oooooooo...',
];

const SLED_PALETTE: Record<string, string> = {
  o: '#29231f',
  P: '#cf4e41',
  p: '#9e3229',
  W: '#f7f2e8',
  Y: '#e8b948',
  R: '#ab362b',
  r: '#7d231b',
  B: '#66432e',
  b: '#472d1e',
};

// Shaded isometric kites
const KITE_A_GRID = [
  '......o......',
  '.....oOo.....',
  '....oOWOo....',
  '...oOOWWOo...',
  '..oOOoWWoOo..',
  '.oOOTTTTTWOo.',
  'oOOoTTttTWwoo',
  '.oOOTTTWWOOo.',
  '..oOOoWWoOo..',
  '...oOOWWOo...',
  '....oOWOo....',
  '.....oOo.....',
  '......o......',
];

const KITE_A_PALETTE: Record<string, string> = {
  o: '#2b2622',
  O: '#eb6e44',
  W: '#fff7ec',
  w: '#ead9c5',
  T: '#4aa3ba',
  t: '#317c91',
};

const KITE_B_GRID = [
  '.....o.....',
  '....oRo....',
  '...oRWRo...',
  '..oRWWWRo..',
  '.oRWoWoSRo.',
  'oRRWWSSssOo',
  '.oRWWSsROo.',
  '..oRWSSRo..',
  '...oRWRo...',
  '....oRo....',
  '.....o.....',
];

const KITE_B_PALETTE: Record<string, string> = {
  o: '#2b2622',
  R: '#d4453c',
  W: '#fafbfd',
  S: '#567394',
  s: '#3a516c',
};

// Detailed camper facing right (14x14): pom-pom beanie, blush, knit collar, mug with cocoa
const CAMPER_L_GRID = [
  '....oooooo....',
  '...oHHhhHwo...',
  '..oHHhhHHHwo..',
  '..oHWWWWWWwo..',
  '..oHSSSSSSo...',
  '..oHSsSkSSo...',
  '..oSSmSSmSo...',
  '...oRRRRRro...',
  '..ooJJjjJMMo..',
  '.oJJjjJJJMWwo.',
  '.oJJJJJJjMMMo.',
  '..oPPppPPppo..',
  '..obPP..PPbo..',
  '...oooooooo...',
];

const CAMPER_L_PALETTE: Record<string, string> = {
  o: '#29231f',
  H: '#58606d',
  h: '#808a99',
  W: '#f4f7fa',
  w: '#dbe4ed',
  S: '#f4cbb0',
  s: '#d8a686',
  m: '#e89b8d',
  k: '#1f2328',
  R: '#db5244',
  r: '#a33226',
  J: '#6b776e',
  j: '#4c574f',
  M: '#c9493c',
  P: '#3d4048',
  p: '#2a2d33',
  b: '#5c3c29',
};

// Detailed camper facing left (14x14): fur hat, blush, blue scarf, amber coat, cocoa mug
const CAMPER_R_GRID = [
  '....oooooo....',
  '...oTTttTTo...',
  '..oTTTttTTTo..',
  '..oTFFFFFFTo..',
  '...oSSSSSSo...',
  '...oSSkSsSo...',
  '...oSmSSmSo...',
  '...oCCccCCo...',
  '..oMMyYYyyoo..',
  '.oWWMYYYYYyyo.',
  '..oMMYYYYYyyo.',
  '...oPPppPPpo..',
  '...obPP..PPbo.',
  '....oooooooo..',
];

const CAMPER_R_PALETTE: Record<string, string> = {
  o: '#29231f',
  T: '#875c40',
  t: '#b07e5b',
  F: '#f4ebdc',
  S: '#f4cbb0',
  s: '#d8a686',
  m: '#e89b8d',
  k: '#1f1c1a',
  C: '#4d7391',
  c: '#35536b',
  Y: '#e3ad49',
  y: '#bd8726',
  M: '#e8eff7',
  W: '#ffffff',
  P: '#433831',
  p: '#2e2621',
  b: '#63412d',
};

// Musical DJ Kid A (15x16): cozy coral sweater, big glowing cyan headphones, dancing boots
const DJ_KID_A_GRID = [
  '....ooooooo....',
  '...oCCcccCCo...',
  '..oCooWWWooCo..',
  '..oCYSSSSSYCo..',
  '.oCYYsSkSsYYCo.',
  '.oCYYmSSSmYYCo.',
  '..oooSSSSSooo..',
  '...ooRRRRRoo...',
  '..oRrRRWRRrRo..',
  '.oWrrRWWWRrrWo.',
  '.oo.oRRRRRro...',
  '....oRRrrrRo...',
  '....oPPppPPo...',
  '...oPPo..oPPo..',
  '..obbo...obbo..',
  '..ooo.....ooo..',
];

const DJ_KID_A_PALETTE: Record<string, string> = {
  o: '#262024',
  C: '#4cc3e0',
  c: '#2d8aa3',
  Y: '#6be3ff',
  W: '#f7f3eb',
  S: '#f4cbb0',
  s: '#d8a686',
  m: '#e89b8d',
  k: '#1d1f24',
  R: '#e0584c',
  r: '#a8362c',
  P: '#3a4252',
  p: '#262c38',
  b: '#5c3c29',
};

// Musical DJ Kid B (15x16): cozy teal hoodie, big warm coral headphones, dancing boots
const DJ_KID_B_GRID = [
  '....ooooooo....',
  '...oRRrrrRRo...',
  '..oRooHHhooRo..',
  '..oRYSSSSSYRo..',
  '.oRYYsSkSsYYRo.',
  '.oRYYmSSSmYYRo.',
  '..oooSSSSSooo..',
  '...ooTTTTToo...',
  '..oTtTTWTTtTo..',
  '.oWttTWWWTttWo.',
  '..o.oTTTTTto...',
  '....oTTtttTo...',
  '....oPPppPPo...',
  '...oPPo..oPPo..',
  '..obbo...obbo..',
  '..ooo.....ooo..',
];

const DJ_KID_B_PALETTE: Record<string, string> = {
  o: '#262024',
  R: '#f06454',
  r: '#b53c2f',
  Y: '#ff9b8a',
  H: '#6b4c3b',
  h: '#8f6954',
  W: '#f7f3eb',
  S: '#f4cbb0',
  s: '#d8a686',
  m: '#e89b8d',
  k: '#1d1f24',
  T: '#3ea4ba',
  t: '#287285',
  P: '#3d3948',
  p: '#272430',
  b: '#5c3c29',
};

// Energetic running winter kid (15x15): pom-pom cap, trailing scarf, mid-stride boots
const RUNNER_KID_GRID = [
  '......ooooo....',
  '.....oPPppPo...',
  '....oPPWWWWPo..',
  '....oPSSSSSSo..',
  '....oPSsSkSSo..',
  '..rrRoRRRRRro..',
  '.rrr.oBBbbBBo..',
  '....oBBbZZbBwo.',
  '...oWBBbbbBBo..',
  '....oBBbbBBoo..',
  '...oPPpo.oPPo..',
  '..obPPo...oPbo.',
  '.obbo......obbo',
  '.ooo........ooo',
  '...............',
];

const RUNNER_KID_PALETTE: Record<string, string> = {
  o: '#26221f',
  P: '#d95344',
  p: '#a13327',
  W: '#f8fafc',
  w: '#d5dde6',
  S: '#f4cbb0',
  s: '#d8a686',
  k: '#1d1f24',
  R: '#f2c14e',
  r: '#c29224',
  B: '#4979a6',
  b: '#305478',
  Z: '#82b6e3',
};

const RUNNER_KID_B_PALETTE: Record<string, string> = {
  ...RUNNER_KID_PALETTE,
  P: '#3c9678',
  p: '#256952',
  R: '#e86a42',
  r: '#b34625',
  B: '#9e5370',
  b: '#6e344b',
  Z: '#d689a6',
};

// Shaded snowman (17x19) with ribbon top hat, carrot highlight, fluttering scarf & twig fingers
const SNOWMAN_GRID = [
  '......ooooo......',
  '......oHHho......',
  '......oHHho......',
  '.....ooHRHoo.....',
  '......oWWwo......',
  '.....oWkWkwo.....',
  '.....oWWCCCoo....',
  '.....oWmmmWwo....',
  'b...ooRRRRRroo..b',
  '.b..oRRrRRRRro.b.',
  '..b.oWWkWWwrrro..',
  '...oWWWWWWwwwo...',
  '...oWWWkWWWwwo...',
  '..oWWWWWWwwwwo...',
  '..oWWWWkWWWwwwo..',
  '..oBBBBBBBBBbo...',
  '...oBBBBBBBbo....',
  '....oooooooo.....',
  '.................',
];

const SNOWMAN_PALETTE: Record<string, string> = {
  o: '#354554',
  H: '#2b303a',
  h: '#4a5363',
  R: '#db4a3d',
  r: '#a63126',
  W: '#ffffff',
  w: '#e6f3fd',
  B: '#c9e5fa',
  b: '#6d4730',
  k: '#232830',
  C: '#f58b2c',
  m: '#f29e96',
};

// Shaded ice skater A (16x16)
const SKATER_A_GRID = [
  '......ooooo.....',
  '.....oTTttTo....',
  '.....oSSSSSo....',
  '.....oSsSkSo....',
  '.....oSmSSmo....',
  '..rRroRRRRRro...',
  '.rrr.oTTttTTo...',
  '....oWTTWWTTWo..',
  '.....oTTttTTo...',
  '.....oTTttTTo...',
  '......oPPppPo...',
  '.....oPPo.oPPo..',
  '....oPpo...oPPo.',
  '...ooLLo...oLLoo',
  '...oooo.....oooo',
  '................',
];

const SKATER_A_PALETTE: Record<string, string> = {
  o: '#222e3a',
  T: '#3ea4ba',
  t: '#2a768a',
  S: '#f4cbb0',
  s: '#d8a686',
  m: '#e89b8d',
  k: '#1f2328',
  R: '#e05348',
  r: '#a83127',
  W: '#eef8fc',
  P: '#3a4654',
  p: '#262f38',
  L: '#dff2ff',
};

// Shaded ice skater B (16x16)
const SKATER_B_GRID = [
  '.....oooooo.....',
  '....oYBBbbYo....',
  '....oYSSSSYo....',
  '....oSSkSsSo....',
  '....oSmSSmSo....',
  '....ooWWWWoo....',
  '...oWBBbbBBWo...',
  '....oBBBBbbo....',
  '....oBBbbBBo....',
  '.....oPPppPo....',
  '....oPPo.oPPo...',
  '...oPpo...oPPo..',
  '..ooLLo...ooLLo.',
  '..oooo.....oooo.',
  '................',
  '................',
];

const SKATER_B_PALETTE: Record<string, string> = {
  o: '#2c202e',
  B: '#c24e75',
  b: '#8f3252',
  Y: '#f5c751',
  S: '#f4cbb0',
  s: '#d8a686',
  m: '#e89b8d',
  k: '#1f2328',
  W: '#f8fafc',
  P: '#3e3242',
  p: '#29202b',
  L: '#dff2ff',
};

// Detailed penguins (13x14) with rosy cheeks & shaded feathers
const PENGUIN_A_GRID = [
  '....ooooo....',
  '...oCCccCo...',
  '..oCCWWkCCo..',
  '..oCCWWmWOo..',
  '..oCCWWWWOo..',
  '..oRRRRRro...',
  '.oCCWWWWcCo..',
  'oCCCWWWwCCCo.',
  'oCcCWWWwcCCo.',
  '.oCCCcccCCo..',
  '..oCCCccCo...',
  '...oo...oo...',
  '..oOOo.oOOo..',
  '...ooo..ooo..',
];

const PENGUIN_A_PALETTE: Record<string, string> = {
  o: '#1b2026',
  C: '#344454',
  c: '#232e38',
  W: '#ffffff',
  w: '#e1f0fa',
  k: '#121518',
  m: '#f29e96',
  O: '#f59827',
  R: '#db4b3e',
  r: '#a32f24',
};

const PENGUIN_B_GRID = [
  '....ooooo....',
  '...oCccCCo...',
  '..oCCkWWCCo..',
  '..oOWmWWCCo..',
  '..oOWWWWCCo..',
  '..oTTTttTo...',
  '.oCcWWWWCCo..',
  'oCCCwWWWCCCo.',
  'oCCcwWWWcCCo.',
  '.oCCcccCCCo..',
  '..oCCccCCo...',
  '...oo...oo...',
  '..oOOo.oOOo..',
  '...ooo..ooo..',
];

const PENGUIN_B_PALETTE: Record<string, string> = {
  o: '#1b2026',
  C: '#344454',
  c: '#232e38',
  W: '#ffffff',
  w: '#e1f0fa',
  k: '#121518',
  m: '#f29e96',
  O: '#f59827',
  T: '#3ea4ba',
  t: '#267285',
};

// Props
const CAMPFIRE_LOGS_GRID = [
  '..oo...oo..oo..',
  '.oBBo.oBBo.Bbo.',
  'oBBbbEBBBBEbbBo',
  'oBbEebBBbeEBbBo',
  '.oBBbbBBbbBBBo.',
  '..oBBBBBBBbo...',
  '...ooooooooo...',
];

const CAMPFIRE_LOGS_PALETTE: Record<string, string> = {
  o: '#29231f',
  B: '#734b32',
  b: '#4f311f',
  E: '#ff7a24',
  e: '#c9411e',
};

const CAMPFIRE_FLAME_GRID = [
  '.....r.....',
  '....rOr....',
  '...rOYOr...',
  '..rOYYOOr..',
  '.rOYYWYOr..',
  '.rOYYWWOr..',
  '.rOOYYOOr..',
  '..rOOOOr...',
  '...rrrr....',
];

const CAMPFIRE_FLAME_PALETTE: Record<string, string> = {
  r: '#d94832',
  O: '#f9842c',
  Y: '#ffd24d',
  W: '#fff8cf',
};

const CAMPFIRE_INNER_GRID = [
  '..Y..',
  '.YOY.',
  'OWWWO',
  'OYYYO',
  '.OOO.',
];

const CAMPFIRE_INNER_PALETTE: Record<string, string> = {
  O: '#f9842c',
  Y: '#ffd24d',
  W: '#fffbe0',
};

const GIFT_BOX_GRID = [
  '..oo.oo..',
  '.oYyoYyo.',
  'oRRYRYRRo',
  'oRrYYYrRo',
  'oYYYYYYYo',
  'oRrYYYrRo',
  'oRRYRYRRo',
  '.ooooooo.',
];

const GIFT_RED_PALETTE: Record<string, string> = {
  o: '#29201c',
  R: '#d4463b',
  r: '#9e2b22',
  Y: '#f7ca4d',
  y: '#c99724',
};

const GIFT_GREEN_PALETTE: Record<string, string> = {
  o: '#1d2d25',
  R: '#368a5e',
  r: '#226140',
  Y: '#f5c749',
  y: '#c79724',
};

const LANTERN_GRID = [
  '...ooo...',
  '..oBbbBo.',
  '.ooBBBBoo',
  '.oBYYYYBo',
  '.oBYWWYBo',
  '.oBYWWYBo',
  '.oBYYyYBo',
  '.oBBBBbBo',
  '..oooooo.',
];

const LANTERN_PALETTE: Record<string, string> = {
  o: '#26211e',
  B: '#5c524a',
  b: '#3d3630',
  Y: '#ffd24d',
  y: '#d99a26',
  W: '#fffbe3',
};

const SNOW_PILE_GRID = [
  '...ooo...',
  '..oWWwo..',
  '.ooWWWoo.',
  'oWWoWBWWo',
  'oWBBBBBWo',
  '.ooooooo.',
];

const SNOW_PILE_PALETTE: Record<string, string> = {
  o: '#6093ba',
  W: '#ffffff',
  w: '#ebf6ff',
  B: '#cbe7fc',
};

const SPLAT_GRID = [
  'W..W..W',
  '.B.W.B.',
  '..BWB..',
  'WWWWWwW',
  '..BWB..',
  '.B.W.B.',
  'W..W..W',
];

const SPLAT_PALETTE: Record<string, string> = {
  W: '#ffffff',
  w: '#eaf6ff',
  B: '#9fd7ff',
};

const BIRD_GRID = [
  '...ooo...',
  '..oRRro..',
  '.oRRkROo.',
  'ooRrWROo.',
  'oRRrrRRo.',
  '.oRRRRo..',
  '..o..o...',
];

const BIRD_PALETTE: Record<string, string> = {
  o: '#291c1a',
  R: '#d63e38',
  r: '#9e2621',
  W: '#f8fafc',
  k: '#1c1917',
  O: '#f5a133',
};

const REINDEER_GRID = [
  '.........o..o..o.',
  '..........o.ooo..',
  '.........oBBbBo..',
  '..ooo...oBBBkBo..',
  '.oBBbo..oBBBBBRo.',
  'oBBBbbBooBYYBBro.',
  'oBBWWbBBBbooBBo..',
  'oBBWBBBBBBBBbBo..',
  '.oBBbBBBBBBBBbo..',
  '.oBbo.oBb..oBbo..',
  '.oBo...oB...oBo..',
  '.oo....oo...oo...',
];

const REINDEER_PALETTE: Record<string, string> = {
  o: '#291f1a',
  B: '#996441',
  b: '#704528',
  W: '#eedec8',
  k: '#1c1917',
  R: '#ff424e',
  r: '#c91f2a',
  Y: '#ffd24d',
};

const SLEIGH_GRID = [
  '...oo...ooo.ooo.',
  '..oWWo.oGggoYYo.',
  '.oRWWWoGWWgoRRo.',
  '.oRRrWoGGGGoYyo.',
  'ooRRRRRRRRRoooo.',
  'oRRrrRRRRRRRrr..',
  'oRRRRRRRRRRrro..',
  '.oGGGGgggGGGG...',
  '..o.........o...',
  '.oooooooooooo...',
];

const SLEIGH_PALETTE: Record<string, string> = {
  o: '#291f1a',
  R: '#c2362f',
  r: '#8f221d',
  G: '#e8b946',
  g: '#bd8f24',
  W: '#fff9e6',
  Y: '#3a876c',
  y: '#255c49',
};

const SNOW_FORT_GRID = [
  '.ooo...ooo.',
  'oWWwo.oWWwo',
  'oWBBWoWBBWo',
  'oWWWWWWWWwo',
  'oWBBBBBBBWo',
  'oBBBBBBBBbo',
  '.ooooooooo.',
];

const SNOW_FORT_PALETTE: Record<string, string> = {
  o: '#5c8ab0',
  W: '#ffffff',
  w: '#ebf6ff',
  B: '#cbe7fc',
  b: '#a8d3f2',
};

const COCOA_MUG_GRID = [
  '......oRo...',
  '.....oW.Wo..',
  '....oR..o...',
  '.oCCCCCCco..',
  '.oCBBBBbCo..',
  '.oCWWWWWCCoo',
  '.oCRRrRRC.oo',
  '.oCWWWWwCCoo',
  '.oCCCCCCco..',
  '..oCCCCco...',
  '...ooooo....',
];

const COCOA_MUG_PALETTE: Record<string, string> = {
  o: '#36231c',
  C: '#f7fbff',
  c: '#d3e3f0',
  B: '#734229',
  b: '#4d2a19',
  W: '#f0f5fa',
  w: '#dbe5ef',
  R: '#d9453b',
  r: '#a32c24',
};

const NOTE_GRID = [
  '..ooo',
  '..oBo',
  '..o..',
  'ooo..',
  'oBo..',
  'ooo..',
];

const NOTE_PALETTE: Record<string, string> = {
  o: '#296596',
  B: '#91d7ff',
};

const DOUBLE_NOTE_GRID = [
  '..ooooo',
  '..oBBBo',
  '..o...o',
  'ooo.ooo',
  'oBo.oBo',
  'ooo.ooo',
];

const DOUBLE_NOTE_PALETTE: Record<string, string> = {
  o: '#265985',
  B: '#a3e2ff',
};

const HEART_GRID = [
  '.o.o.',
  'oRoRo',
  'oRRRo',
  '.oRo.',
  '..o..',
];

const HEART_PALETTE: Record<string, string> = {
  o: '#7d2028',
  R: '#ff5d6c',
};

const SNOWBALL_GRID = [
  '.oo.',
  'oWWo',
  'oWBo',
  '.oo.',
];

const SNOWBALL_PALETTE: Record<string, string> = {
  o: '#74aed9',
  W: '#ffffff',
  B: '#d1ecfe',
};

// ─────────────────────────────────────────────────────────────────────────────
// Reyes Magos (Jan 6) — Exact same Scale2x + 3D isometric shaded pixel-art
// ─────────────────────────────────────────────────────────────────────────────

// Rey Melchor (16x19): golden ruby-crowned beard, crimson velvet cloak, white ermine fur
const MELCHOR_GRID = [
  '..oo..oooo..oo..',
  '..oYo.oRRo.oYo..',
  '..oYYoYYYYoYYo..',
  '..oYYyYRRYyYYo..',
  '..ooSSSSSSSSoo..',
  '..oSSkSSSSkSSo..',
  '..oWWSmSSmSWWo..',
  '..oWWWWWWWWWWo..',
  '...oWWwwwwWWo...',
  '..ooWWWooWWWoo..',
  '.oRRrRRRRRRrRRo.',
  'oWRRRYYYYYYRRRWo',
  'oWRrRRRRRRRRrRWo',
  '.oRRRRYYYYRRRRo.',
  '.oRRrrRRRRrrRRo.',
  '..ooRRrrrrRRoo..',
  '...oPPo..oPPo...',
  '..obbo....obbo..',
  '..ooo......ooo..',
];

const MELCHOR_PALETTE: Record<string, string> = {
  o: '#29231f',
  Y: '#ffd24d',
  y: '#c7921e',
  R: '#c93832',
  r: '#8f221e',
  S: '#f4cbb0',
  m: '#e89b8d',
  k: '#1f1c1a',
  W: '#ffffff',
  w: '#dfe9f2',
  P: '#3d3632',
  b: '#5c3c29',
};

// Rey Gaspar (16x19): turquoise-crowned chestnut beard, emerald & gold royal mantle
const GASPAR_GRID = [
  '...oo.oooo.oo...',
  '...oYoYCCYoYo...',
  '..oYYyYYYYyYYo..',
  '..oYYYYYYYYYYo..',
  '..ooSSSSSSSSoo..',
  '..oSSkSSSSkSSo..',
  '..oTTSmSSmSTTo..',
  '..oTTTTttTTTTo..',
  '...oTTttttTTo...',
  '..ooYYYooYYYoo..',
  '.oGGgGGGGGGgGGo.',
  'oYGGGYYYYYYGGGYo',
  'oYGgGGGGGGGGgGYo',
  '.oGGGGYYYYGGGGo.',
  '.oGGggGGGGggGGo.',
  '..ooGGggggGGoo..',
  '...oPPo..oPPo...',
  '..obbo....obbo..',
  '..ooo......ooo..',
];

const GASPAR_PALETTE: Record<string, string> = {
  o: '#26211e',
  Y: '#ffd24d',
  y: '#c7921e',
  C: '#48c2d9',
  S: '#f4cbb0',
  m: '#e89b8d',
  k: '#1f1c1a',
  T: '#8a5536',
  t: '#633a22',
  G: '#2e8a5c',
  g: '#1d5e3e',
  P: '#3b3530',
  b: '#5c3c29',
};

// Rey Baltasar (16x20): jeweled white-gold royal turban, deep warm skin, violet-gold mantle
const BALTASAR_GRID = [
  '......oooo......',
  '.....oRRRRo.....',
  '...ooWWWWWWoo...',
  '..oWWwWYYWwWWo..',
  '..oWWwWWWWwWWo..',
  '..oYYyYYYYyYYo..',
  '..ooSSSSSSSSoo..',
  '..oSEkSSSSkESo..',
  '..oSSmSSSSmSSo..',
  '...oSSssssSSo...',
  '..ooYYYooYYYoo..',
  '.oVVvVVVVVVvVVo.',
  'oYVVVYYYYYYVVVYo',
  'oYVvVVVVVVVVvVYo',
  '.oVVVVYYYYVVVVo.',
  '.oVVvvVVVVvvVVo.',
  '..ooVVvvvvVVoo..',
  '...oPPo..oPPo...',
  '..obbo....obbo..',
  '..ooo......ooo..',
];

const BALTASAR_PALETTE: Record<string, string> = {
  o: '#211c1a',
  R: '#e04840',
  W: '#fcfaf5',
  w: '#dcd6ca',
  Y: '#ffd24d',
  y: '#c7921e',
  S: '#784b34',
  s: '#543220',
  m: '#965e44',
  k: '#120e0c',
  E: '#fff9f0',
  V: '#6b46b5',
  v: '#482c82',
  P: '#332b38',
  b: '#4d3326',
};

// Mounted Rey Melchor on ornate desert camel (20x19)
const CAMEL_MELCHOR_GRID = [
  '...oo..oooo..oo.....',
  '...oYo.oRRo.oYo.....',
  '...oYYoYYYYoYYo.....',
  '...ooSSSSSSSSoo.....',
  '...oSSkSSSSkSSo.....',
  '...oWWWWWWWWWWo.....',
  '..ooRRRYYYYRRRoo....',
  '..oRRrRRRRRRrRRo....',
  '...oRRRRYYRRRRo.....',
  '...oYYRRRRRRYYo.....',
  '..ooCRRRRRRRRCoooo..',
  '.oCCcRRRYYRRRCoCCkCo',
  'oCCcCCCCCCCCCCoCCCCo',
  '.o.oCCCCccccccRRRRo.',
  '...oCCCCCCCCCCCcco..',
  '...oCCo......oCCo...',
  '...oCco......oCco...',
  '...oBBo......oBBo...',
  '...ooo........ooo...',
];

const CAMEL_MELCHOR_PALETTE: Record<string, string> = {
  o: '#29211b',
  Y: '#ffd24d',
  R: '#c93832',
  r: '#8f221e',
  S: '#f4cbb0',
  k: '#1c1816',
  W: '#ffffff',
  C: '#e3b068',
  c: '#bd8742',
  B: '#8a5d3b',
};

// Mounted Rey Baltasar on ornate desert camel (20x19)
const CAMEL_BALTASAR_GRID = [
  '.......oooo.........',
  '......oRRRRo........',
  '....ooWWWWWWoo......',
  '...oWWwWYYWwWWo.....',
  '...ooSSSSSSSSoo.....',
  '...oSEkSSSSkESo.....',
  '..ooVVVYYYYVVVoo....',
  '..oVVvVVVVVVvVVo....',
  '...oVVVVYYVVVVo.....',
  '...oYYGGGGGGYYo.....',
  '..ooCGGGGGGGGCo...o.',
  '.oCCcGGGYYGGGCoooCCo',
  'oCCcCCCCCCCCCCoCCkCo',
  '.o.oCCCCccccccCCCCCo',
  '...oCCCCCCCCCCRRRRo.',
  '...oCCo......oCCo...',
  '...oCco......oCco...',
  '...oBBo......oBBo...',
  '...ooo........ooo...',
];

const CAMEL_BALTASAR_PALETTE: Record<string, string> = {
  o: '#241d19',
  R: '#e04840',
  W: '#fcfaf5',
  w: '#dcd6ca',
  Y: '#ffd24d',
  S: '#784b34',
  E: '#fff9f0',
  k: '#120e0c',
  V: '#6b46b5',
  v: '#482c82',
  G: '#2e8a5c',
  C: '#e3b068',
  c: '#bd8742',
  B: '#8a5d3b',
};

// Estrella de Oriente (13x13)
const STAR_BELEN_GRID = [
  '......o......',
  '.....oYo.....',
  '.....oWo.....',
  '.ooo.oYo.ooo.',
  'oYYYoYWYoYYYo',
  '.oYYWWWWWWYo.',
  '..oYYWWWWYo..',
  '.oYYyWWWWyYo.',
  'oYYyoYWYoyYYo',
  '.ooo.oYo.ooo.',
  '.....oYo.....',
  '.....oYo.....',
  '......o......',
];

const STAR_BELEN_PALETTE: Record<string, string> = {
  o: '#754e12',
  Y: '#ffd24d',
  y: '#e09d22',
  W: '#fffbe6',
};

// Cofre Real de Oro / Tesoro (11x9)
const ROYAL_CHEST_GRID = [
  '...ooooo...',
  '..oYYYYYo..',
  '.oYYWWwYYo.',
  'oYYRRRRRYYo',
  'oYYYYkYYYYo',
  'oBBYYYYYBBo',
  'oBbbYYYbbBo',
  '.oBBBBBBBo.',
  '..ooooooo..',
];

const ROYAL_CHEST_PALETTE: Record<string, string> = {
  o: '#2b1e16',
  Y: '#ffd24d',
  W: '#fff8d6',
  w: '#f2df99',
  R: '#c93832',
  k: '#1f1c1a',
  B: '#8a512d',
  b: '#5e341a',
};

// ─────────────────────────────────────────────────────────────────────────────
// San Valentín (Feb 12–15) — Exact same Scale2x + 3D isometric shaded pixel-art
// ─────────────────────────────────────────────────────────────────────────────

// Cupido (17x15): golden curls, white feathered wings, crimson sash, golden bow & heart arrow
const CUPID_GRID = [
  '.....oooooo......',
  '....oYYyyYYo.....',
  '....oYSSSSYo.....',
  '....oSSkSkSo.....',
  '....oSmSSmSo.....',
  '.oo.ooRRRRoo.oo..',
  'oWWooWWWWWWooWWo.',
  'owWooWWPPWWooWwo.',
  '.oo.oWWwwWWo.ooY.',
  '....oWWWWWWo..oYo',
  '....oWWwwWWo..oRo',
  '.....oSSSo....oYo',
  '.....oS.So...oo..',
  '....oPo.oPo......',
  '....ooo.ooo......',
];

const CUPID_PALETTE: Record<string, string> = {
  o: '#2b2024',
  Y: '#ffd24d',
  y: '#c99322',
  S: '#f4cbb0',
  m: '#f29ca8',
  k: '#1f1c1a',
  R: '#e0415c',
  W: '#ffffff',
  w: '#ffe8ef',
  P: '#ff7fa3',
};

// Pareja A (15x16): crimson-rose beret, chestnut hair, blush-pink sweater with ruby heart
const VAL_KID_A_GRID = [
  '....ooooooo....',
  '...oRRrrrRRo...',
  '..oRRRRrRRRRo..',
  '..oBBBBBBBBBoo.',
  '..oBSSSSSSSBBo.',
  '..oBSkSSSkSBBo.',
  '..oSSmSSSmSSo..',
  '...ooRRRRRoo...',
  '..oPPppPPppPPo.',
  '.oWPpPRRRPpPPWo',
  '.ooPPpPRPpPPoo.',
  '...oPPpppppPo..',
  '...oDDddDDddo..',
  '...oDDo..oDDo..',
  '..obbo....obbo.',
  '..ooo......ooo.',
];

const VAL_KID_A_PALETTE: Record<string, string> = {
  o: '#2b1e24',
  R: '#d9385a',
  r: '#9e213c',
  B: '#5c3c29',
  S: '#f4cbb0',
  m: '#f29ca8',
  k: '#1d1f24',
  P: '#ff96b5',
  p: '#db6c8f',
  W: '#fff7fa',
  D: '#3c4154',
  d: '#282b38',
  b: '#5c3c29',
};

// Pareja B (15x15): tousled hair, cream scarf, wine-berry jacket with white heart emblem
const VAL_KID_B_GRID = [
  '....ooooooo....',
  '...oHHhhHHho...',
  '..oHHhHHHHhHo..',
  '..oHHSSSSSHHo..',
  '..oHSkSSSkSHo..',
  '...oSmSSSmSo...',
  '...ooWWwwwWoo..',
  '..oRRrRRRRrRRo.',
  '.oWRrRWWWRrRRWo',
  '.ooRRrrWrRRroo.',
  '...oRRrrrrRRo..',
  '...oDDddDDddo..',
  '...oDDo..oDDo..',
  '..obbo....obbo.',
  '..ooo......ooo.',
];

const VAL_KID_B_PALETTE: Record<string, string> = {
  o: '#2b1e24',
  H: '#3d3036',
  h: '#66515a',
  S: '#f4cbb0',
  m: '#f29ca8',
  k: '#1d1f24',
  W: '#fff5f8',
  w: '#edd2dc',
  R: '#b83254',
  r: '#821c37',
  D: '#3b4254',
  d: '#262b38',
  b: '#5c3c29',
};

// Osito de peluche con corazón (15x15)
const TEDDY_GRID = [
  '..ooo.....ooo..',
  '.oBBboooooobBo.',
  '.oBBoBBBBBoBBo.',
  '..ooBSSSSSBoo..',
  '..oBSkSSSkSBo..',
  '..oBSMkMkMSBo..',
  '...ooSSSSSoo...',
  '..oBBBRRRBBBo..',
  '.oBBoRRRRRoBBo.',
  '.oBBoRWRRRoBBo.',
  '..oo.oRRRo.oo..',
  '..oBBBoRoBBBo..',
  '..oBbbBBBbbBo..',
  '..oBBoo.ooBBo..',
  '..ooo.....ooo..',
];

const TEDDY_PALETTE: Record<string, string> = {
  o: '#2e1e18',
  B: '#c48352',
  b: '#965d35',
  S: '#dfaa7d',
  M: '#f7e1c8',
  k: '#1c1816',
  R: '#e03c58',
  W: '#fff2f5',
};

// Carta de amor sellada con corazón (11x8)
const LOVE_LETTER_GRID = [
  'ooooooooooo',
  'oWWWWWWWWWo',
  'oWoWWoWWoWo',
  'oWWoRRRoWWo',
  'oWWWRRRWWWo',
  'oWWwWRWwWWo',
  'oWWWWWWwWWo',
  'ooooooooooo',
];

const LOVE_LETTER_PALETTE: Record<string, string> = {
  o: '#4f2431',
  W: '#fffafc',
  w: '#f2d9e4',
  R: '#e33b5b',
};

// Rosa / ramo romántico (11x11)
const ROSE_BOUQUET_GRID = [
  '...ooooo...',
  '..oRRRRRo..',
  '.oRRWRrRRo.',
  '.oRRRRrRRo.',
  '..oRRRRro..',
  '.oooGGGooo.',
  'oGGgoGoGGgo',
  '.oo.oGo.oo.',
  '....oGo....',
  '....oGo....',
  '.....o.....',
];

const ROSE_BOUQUET_PALETTE: Record<string, string> = {
  o: '#2b1820',
  R: '#e03556',
  r: '#a31c38',
  W: '#ffd6e0',
  G: '#3d9960',
  g: '#26693f',
};

// Corazón brillante grande (11x10)
const HEART_BIG_GRID = [
  '.ooo...ooo.',
  'oRRRo.oRRRo',
  'oRWRRoRRRRo',
  'oRWRRRRRrRo',
  'oRRRRRRRrro',
  '.oRRRRRrro.',
  '..oRRRrro..',
  '...oRRro...',
  '....oRo....',
  '.....o.....',
];

const HEART_BIG_PALETTE: Record<string, string> = {
  o: '#6e162a',
  R: '#ff4268',
  r: '#c92246',
  W: '#ffeef3',
};

// Flecha de amor dorada con punta de corazón (11x5)
const LOVE_ARROW_GRID = [
  '.oo....oo..',
  'oWYo..oRRo.',
  '.ooYYYYRRRo',
  'oWYo..oRRo.',
  '.oo....oo..',
];

const LOVE_ARROW_PALETTE: Record<string, string> = {
  o: '#3d1522',
  W: '#fff4f7',
  Y: '#ffd24d',
  R: '#ff3b63',
};

const RosePetalDrift: React.FC<{ count?: number }> = ({ count = 3 }) => (
  <>
    {Array.from({ length: count }).map((_, i) => (
      <span
        key={i}
        className="pw-flake absolute rounded-full"
        style={{
          width: i % 2 === 0 ? 3.5 : 2.5,
          height: i % 2 === 0 ? 3.5 : 2.5,
          backgroundColor: i % 2 === 0 ? 'rgba(255, 138, 174, 0.92)' : 'rgba(255, 224, 236, 0.95)',
          top: `${-16 - (i % 2) * 8}px`,
          left: `${12 + i * Math.round(74 / Math.max(1, count - 1))}%`,
          animationDelay: `${-i * 0.85}s`,
          animationDuration: `${2.8 + (i % 3) * 0.45}s`,
        }}
      />
    ))}
  </>
);

// ─────────────────────────────────────────────────────────────────────────────
// Halloween (Oct 30 – Nov 1) — Exact same Scale2x + 3D isometric shaded pixel-art
// ─────────────────────────────────────────────────────────────────────────────

// Brujita (16x17): pointed witch hat with gold buckle, peach blush face, orange scarf, violet cloak
const WITCH_KID_GRID = [
  '......oooo......',
  '.....oVVVVo.....',
  '....oVVvvVVo....',
  '....oYYYYYYo....',
  '.oooVVVVVVVVooo.',
  '..ooSSSSSSSSoo..',
  '..oSSkSSSSkSSo..',
  '..oSSmSSSSmSSo..',
  '...ooOOOOOOoo...',
  '..oVVvVVVVvVVo..',
  '.oWVVvVYYVvVVWo.',
  '.ooVVvvVVvvVVoo.',
  '..oVVVVvvVVVVo..',
  '...oVVvvvvVVo...',
  '...oPPo..oPPo...',
  '..obbo....obbo..',
  '..ooo......ooo..',
];

const WITCH_KID_PALETTE: Record<string, string> = {
  o: '#221c29',
  V: '#6e3da8',
  v: '#492475',
  Y: '#ffd24d',
  S: '#f4cbb0',
  m: '#f29ca8',
  k: '#1c1821',
  O: '#f27824',
  W: '#fff4eb',
  P: '#362d42',
  b: '#5c3c29',
};

// Esqueleto (15x15): cozy black trick-or-treat hoodie with crisp bone ribcage & skull mask
const SKELETON_KID_GRID = [
  '....ooooooo....',
  '...oWWWWWWWo...',
  '..oWWkWWWkWWo..',
  '..oWWwWWWwWWo..',
  '...oWWkWkWWo...',
  '....ooooooo....',
  '..ooDDWWwDDoo..',
  '.oWDDWWWWwDDWo.',
  '.ooDDWWDDWDDoo.',
  '...oDDWWWWDo...',
  '...oDDDDDDDo...',
  '...oDWDoDWDo...',
  '...oDWDoDWDo...',
  '..obbo...obbo..',
  '..ooo.....ooo..',
];

const SKELETON_KID_PALETTE: Record<string, string> = {
  o: '#1b1a21',
  W: '#f7f8fc',
  w: '#d6dce8',
  k: '#1b1a21',
  D: '#383847',
  b: '#593b2a',
};

// Fantasmita simpático (14x12)
const GHOST_GRID = [
  '....oooooo....',
  '...oWWWWWWo...',
  '..oWWWWWWWWo..',
  '..oWWkWWkWWo..',
  '..oWmWWWWmWo..',
  '.oWWWWWWWWWwo.',
  '.oWWWWWWWWwwo.',
  'oWWWWWWWWWwwwo',
  'oWWwWWWWWWwwwo',
  'oWWwwwwWWwwwwo',
  'oWWoWWoWWoWWwo',
  '.oo.oo.oo.ooo.',
];

const GHOST_PALETTE: Record<string, string> = {
  o: '#3c4259',
  W: '#ffffff',
  w: '#dce6f5',
  k: '#1e2230',
  m: '#ff9eb5',
};

// Calabaza luminosa (14x11)
const PUMPKIN_GRID = [
  '......ooo.....',
  '.....oGGgo....',
  '..ooooGGoooo..',
  '.oOOoOOOOoOOo.',
  'oOOOoOOOOoOOOo',
  'oOYYOOOOOOYYOo',
  'oOOOoOOOOoOOOo',
  'oOOoOYYYYOoOOo',
  '.oOOoYOOYoOOo.',
  '..oOOOOoOOoo..',
  '...oooooooo...',
];

const PUMPKIN_PALETTE: Record<string, string> = {
  o: '#291b14',
  G: '#3f9658',
  g: '#276338',
  O: '#f27824',
  Y: '#ffe066',
};

// Murciélago (15x8)
const BAT_GRID = [
  '.....o...o.....',
  '.oo..oBBBo..oo.',
  'oBBo.oBYBo.oBBo',
  'oBBBooBBBooBBBo',
  'oBbBBBBBBBBBbBo',
  '.ooBbBBBBBbBoo.',
  '...ooBoooBoo...',
  '.....o...o.....',
];

const BAT_PALETTE: Record<string, string> = {
  o: '#1a1524',
  B: '#534173',
  b: '#35274d',
  Y: '#ffd24d',
};

// Brujita volando en escoba (21x13)
const BROOM_WITCH_GRID = [
  '........oooo.........',
  '.......oVVVVo........',
  '......oYYYYYYo.......',
  '....ooVVVVVVVVoo.....',
  '.....oSSSSSSSSo......',
  '.....oSSkSSkSSo......',
  '......ooOOOOoo.......',
  '.....oVVvVVVvVVo.....',
  '..oo.oVVVYYVVVVo.....',
  '.oYYoBBBBBBBBBBBBooo.',
  'oYYyoBBbBBBBBBBBBBbbo',
  '.oYYo.oooooooooooooo.',
  '..oo.................',
];

const BROOM_WITCH_PALETTE: Record<string, string> = {
  o: '#221c29',
  V: '#6e3da8',
  v: '#492475',
  Y: '#ffd24d',
  y: '#c99322',
  S: '#f4cbb0',
  k: '#1c1821',
  O: '#f27824',
  B: '#875636',
  b: '#5c3720',
};

// Caramelo tricolor de Halloween (9x9)
const CANDY_CORN_GRID = [
  '....o....',
  '...oWo...',
  '..oWWwo..',
  '..oOOOo..',
  '.oOOOOOo.',
  '.oOOoOOo.',
  'oYYYYYYYo',
  'oYYyyyYYo',
  '.ooooooo.',
];

const CANDY_CORN_PALETTE: Record<string, string> = {
  o: '#2e1e16',
  W: '#ffffff',
  w: '#ebe5dc',
  O: '#f27824',
  Y: '#ffd24d',
  y: '#d49a1e',
};

const SpookyDrift: React.FC<{ count?: number }> = ({ count = 3 }) => (
  <>
    {Array.from({ length: count }).map((_, i) => (
      <span
        key={i}
        className="pw-flake absolute rounded-full"
        style={{
          width: i % 2 === 0 ? 3 : 2.5,
          height: i % 2 === 0 ? 3 : 2.5,
          backgroundColor: i % 2 === 0 ? 'rgba(255, 168, 76, 0.92)' : 'rgba(196, 152, 255, 0.92)',
          top: `${-16 - (i % 2) * 8}px`,
          left: `${12 + i * Math.round(74 / Math.max(1, count - 1))}%`,
          animationDelay: `${-i * 0.85}s`,
          animationDuration: `${2.8 + (i % 3) * 0.45}s`,
        }}
      />
    ))}
  </>
);

// ─────────────────────────────────────────────────────────────────────────────
// Mundial de Fútbol — Scale2x + equipación autodetectada por región/país
// ─────────────────────────────────────────────────────────────────────────────

const SOCCER_BALL_GRID = [
  '..ooooo..',
  '.oWWkWWo.',
  'oWWkkkWWo',
  'oWkWWWkWo',
  'oWWkkkWWo',
  'oWkWWWkWo',
  'oWWwwwWWo',
  '.oWwwwWo.',
  '..ooooo..',
];

const SOCCER_BALL_PALETTE: Record<string, string> = {
  o: '#1f242c',
  W: '#ffffff',
  w: '#d6dde6',
  k: '#252a33',
};

const WORLD_CUP_TROPHY_GRID = [
  '...ooooo...',
  '..oYWWYYo..',
  '.oYWYYYYYo.',
  '.oYYYYyyYo.',
  '..oYYYYyo..',
  '...oYYyo...',
  '...oYYyo...',
  '....oYo....',
  '...oYYyo...',
  '..oYYYYyo..',
  '..oGGGGGo..',
  '.oYYyyyYYo.',
  '.ooooooooo.',
];

const WORLD_CUP_TROPHY_PALETTE: Record<string, string> = {
  o: '#362708',
  Y: '#ffd24d',
  y: '#c99218',
  W: '#fff6cc',
  G: '#1c8f4c',
};

const WORLD_CUP_FLAG_GRIDS: Record<WorldCupFlagLayout, string[]> = {
  h: [
    '.oooooooooo',
    '.o11111111o',
    '.o11111111o',
    '.o22222222o',
    '.o22222222o',
    '.o33333333o',
    '.o33333333o',
    '.oooooooooo',
    '.o.........',
    '.o.........',
  ],
  v: [
    '.oooooooooo',
    '.o11122333o',
    '.o11122333o',
    '.o11122333o',
    '.o11122333o',
    '.o11122333o',
    '.o11122333o',
    '.oooooooooo',
    '.o.........',
    '.o.........',
  ],
  c: [
    '.oooooooooo',
    '.o11111111o',
    '.o11222211o',
    '.o12233221o',
    '.o12233221o',
    '.o11222211o',
    '.o11111111o',
    '.oooooooooo',
    '.o.........',
    '.o.........',
  ],
};

const buildWorldCupFlagPalette = (kit: WorldCupKit): Record<string, string> => ({
  o: '#22252c',
  '1': kit.flag[0],
  '2': kit.flag[1],
  '3': kit.flag[2],
});

const WORLD_CUP_HEADS: Record<'striker' | 'headband' | 'fan', string[]> = {
  striker: [
    '....ooooooo....',
    '...oHHhhHHho...',
    '..oHHhHHHHhHo..',
    '..oHHSSSSSHHo..',
    '..oHSkSSSkSHo..',
    '...oSmSSSmSo...',
    '...ooTTtTToo...',
  ],
  headband: [
    '....ooooooo....',
    '...oHHhhHHho...',
    '..oTTTTTTTTTo..',
    '..oHHSSSSSHHo..',
    '..oHSkSSSkSHo..',
    '...oSmSSSmSo...',
    '...ooTTTTToo...',
  ],
  fan: [
    '....ooooooo....',
    '...oJJjJJJjo...',
    '..oTTTTTTTTToo.',
    '..oHHSSSSSHHo..',
    '..oHSkSSSkSHo..',
    '...oSmSSSmSo...',
    '...ooTTTTToo...',
  ],
};

const WORLD_CUP_TORSOS: Record<WorldCupJerseyPattern, string[]> = {
  solid: [
    '..oJJjJJJJjJJo.',
    '.oSJjJTTTTJjJSo',
    '.ooJJjjJJjjJJoo',
    '...oJJjjjjJJo..',
  ],
  stripes: [
    '..oJTJJtJJtJTo.',
    '.oSJtJTJtJTJtSo',
    '.ooJTJtJTJtJToo',
    '...oJTJtJTJTo..',
  ],
  sash: [
    '..oTTjJJJJjJJo.',
    '.oSJTTTJJJjJJSo',
    '.ooJJJTTTjjJJoo',
    '...oJJjjTTJJo..',
  ],
  checkered: [
    '..oJTJTJTJTJTo.',
    '.oSJTJTJTJTJTSo',
    '.ooTJTJTJTJTJoo',
    '...oJTJTJTJTo..',
  ],
  band: [
    '..oJJjJJJJjJJo.',
    '.oSTTTTTTTTTTSo',
    '.ooTTttTTttTToo',
    '...oJJjjjjJJo..',
  ],
};

const WORLD_CUP_LEGS = [
  '...oPPppPPppo..',
  '...oPPo..oPPo..',
  '...oKKo..oKKo..',
  '..obbo....obbo.',
  '..ooo......ooo.',
];

const buildWorldCupPlayerGrid = (
  kit: WorldCupKit,
  role: 'striker' | 'headband' | 'fan'
): string[] => [
  ...WORLD_CUP_HEADS[role],
  ...WORLD_CUP_TORSOS[kit.pattern],
  ...WORLD_CUP_LEGS,
];

const buildWorldCupPlayerPalette = (
  kit: WorldCupKit,
  hair: [string, string]
): Record<string, string> => ({
  o: '#22252b',
  H: hair[0],
  h: hair[1],
  S: '#f4cbb0',
  m: '#f29ca8',
  k: '#1c1e24',
  J: kit.jersey,
  j: kit.jerseyDark,
  T: kit.trim,
  t: kit.trimDark,
  P: kit.shorts,
  p: kit.shortsDark,
  K: kit.socks,
  b: '#1f232b',
});

const StadiumConfettiDrift: React.FC<{ count?: number; kit: WorldCupKit }> = ({ count = 3, kit }) => (
  <>
    {Array.from({ length: count }).map((_, i) => (
      <span
        key={i}
        className="pw-flake absolute rounded-full"
        style={{
          width: i % 2 === 0 ? 3 : 2.5,
          height: i % 2 === 0 ? 3 : 2.5,
          backgroundColor: i % 3 === 0 ? kit.jersey : i % 3 === 1 ? kit.trim : '#ffd24d',
          top: `${-16 - (i % 2) * 8}px`,
          left: `${12 + i * Math.round(74 / Math.max(1, count - 1))}%`,
          animationDelay: `${-i * 0.85}s`,
          animationDuration: `${2.8 + (i % 3) * 0.45}s`,
        }}
      />
    ))}
  </>
);

// ─────────────────────────────────────────────────────────────────────────────
// Elecciones en España — Scale2x cívico y estrictamente neutral (urna, sobres y ciudadanía)
// ─────────────────────────────────────────────────────────────────────────────

const BALLOT_BOX_GRID = [
  '.ooooooooooooo.',
  'oWWWWooooWWWWWo',
  'oWCCCCCCCCCCCWo',
  'oWCwWCwCCWCwCWo',
  'oWCCwCCWWCCwCWo',
  'oWCWWCCwWCWWCWo',
  'oWCwWCCWWCwWCWo',
  'oWCCWWwCCWWwCWo',
  'oWCCCCCCCCCCCWo',
  'oWWWWWWWWWWWWWo',
  '.ooooooooooooo.',
];

const BALLOT_BOX_PALETTE: Record<string, string> = {
  o: '#252b36',
  W: '#ffffff',
  w: '#d6e1f0',
  C: '#cbe4f7',
};

const BALLOT_ENVELOPE_GRID = [
  'ooooooooo',
  'oWWWWWWWo',
  'oWoWWWoWo',
  'oWWoWoWWo',
  'oWWWoWWWo',
  'oWwwwwwWo',
  'ooooooooo',
];

const BALLOT_ENVELOPE_PALETTE: Record<string, string> = {
  o: '#2a3140',
  W: '#ffffff',
  w: '#d7e2f0',
};

const BALLOT_CHECK_GRID = [
  '.ooooooo.',
  'oWWWWWWWo',
  'oWWWWWWWo',
  'oWWWWWGWo',
  'oWGWWGWGo',
  'oWWGGGWGo',
  'oWWWGWWWo',
  'oWWWWWWWo',
  '.ooooooo.',
];

const BALLOT_CHECK_PALETTE: Record<string, string> = {
  o: '#2a3140',
  W: '#ffffff',
  G: '#2f6d99',
};

const CIVIC_VOTER_A_GRID = [
  '....ooooooo....',
  '...oHHhhHHho...',
  '..oHHhHHHHhHo..',
  '..oHHSSSSSHHo..',
  '..oHSkSSSkSHo..',
  '...oSmSSSmSo...',
  '...ooWWWWWoo...',
  '..oCCcCCCcCCo..',
  '.oSCcCWWWCcCSo.',
  '.ooCCccCccCCoo.',
  '...oCCccccCo...',
  '...oDDddDDddo..',
  '...oDDo..oDDo..',
  '..obbo....obbo.',
  '..ooo......ooo.',
];

const CIVIC_VOTER_A_PALETTE: Record<string, string> = {
  o: '#22252b',
  H: '#4a3326',
  h: '#735340',
  S: '#f4cbb0',
  m: '#f29ca8',
  k: '#1c1e24',
  W: '#ffffff',
  C: '#c4a67e',
  c: '#967b58',
  D: '#323a4a',
  d: '#212733',
  b: '#3d3028',
};

const CIVIC_VOTER_B_GRID = [
  '....ooooooo....',
  '...oHHhhHHho...',
  '..oHHhHHHHhHo..',
  '..oHHSSSSSHHo..',
  '..oHSkSSSkSHo..',
  '...oSmSSSmSo...',
  '...ooTTTTToo...',
  '..oCCcCCCcCCo..',
  '.oSCcCWWWCcCSo.',
  '.ooCCccCccCCoo.',
  '...oCCccccCo...',
  '...oDDddDDddo..',
  '...oDDo..oDDo..',
  '..obbo....obbo.',
  '..ooo......ooo.',
];

const CIVIC_VOTER_B_PALETTE: Record<string, string> = {
  o: '#22252b',
  H: '#232733',
  h: '#464e66',
  S: '#f4cbb0',
  m: '#f29ca8',
  k: '#1c1e24',
  T: '#f5efe6',
  W: '#ffffff',
  C: '#5b6c85',
  c: '#3f4c61',
  D: '#2c313d',
  d: '#1c2029',
  b: '#2b2524',
};

const CivicSparkDrift: React.FC<{ count?: number }> = ({ count = 3 }) => (
  <>
    {Array.from({ length: count }).map((_, i) => (
      <span
        key={i}
        className="pw-flake absolute rounded-full"
        style={{
          width: i % 2 === 0 ? 3 : 2.5,
          height: i % 2 === 0 ? 3 : 2.5,
          backgroundColor: i % 2 === 0 ? 'rgba(255, 224, 140, 0.92)' : 'rgba(220, 232, 250, 0.95)',
          top: `${-16 - (i % 2) * 8}px`,
          left: `${12 + i * Math.round(74 / Math.max(1, count - 1))}%`,
          animationDelay: `${-i * 0.85}s`,
          animationDuration: `${2.8 + (i % 3) * 0.45}s`,
        }}
      />
    ))}
  </>
);

// ─────────────────────────────────────────────────────────────────────────────
// Eclipse Solar — Scale2x cósmico (corona total, tránsito lunar, telescopio y gafas)
// ─────────────────────────────────────────────────────────────────────────────

const ECLIPSE_RING_GRID = [
  '.....Y.Y.....',
  '..Y.yYYYY.Y..',
  '.y.YYoooYYWW.',
  '..YooMMMooYW.',
  '.yYoMMMMMoYy.',
  'YYoMMMmMMMoYY',
  '.YoMMMmMMMoY.',
  'YYoMMMmMMMoYY',
  '.yYoMMMMMoYy.',
  '..YooMMMooY..',
  '.y.YYoooYY.y.',
  '..Y..YYYY.Y..',
  '.....Y.Y.....',
];

const ECLIPSE_RING_PALETTE: Record<string, string> = {
  o: '#251a4a',
  M: '#1c1538',
  m: '#32265e',
  Y: '#ffd24d',
  y: '#f59e0b',
  W: '#fffdf0',
};

const ECLIPSE_SUN_GRID = [
  '....ooo....',
  '..ooYYYoo..',
  '.oYYWWYYYo.',
  '.oYWWYYYYo.',
  'oYYYYYYYYYo',
  'oYYYYYYYYYo',
  'oYYYYyyYYYo',
  '.oYYyyyYYo.',
  '.oYYYYyyYo.',
  '..ooYYYoo..',
  '....ooo....',
];

const ECLIPSE_SUN_PALETTE: Record<string, string> = {
  o: '#9a5400',
  Y: '#ffd24d',
  y: '#f59e0b',
  W: '#fff9d6',
};

const ECLIPSE_MOON_DISC_GRID = [
  '....ooo....',
  '..ooMMMoo..',
  '.oMMmMMMMo.',
  '.oMmMMMMMo.',
  'oMMMMMMMMMo',
  'oMMMMMMMMMo',
  'oMMMMmmMMMo',
  '.oMMmmmMMo.',
  '.oMMMMmmMo.',
  '..ooMMMoo..',
  '....ooo....',
];

const ECLIPSE_MOON_DISC_PALETTE: Record<string, string> = {
  o: '#140e29',
  M: '#1c1538',
  m: '#352a63',
};

const TELESCOPE_GRID = [
  '.......ooo.',
  '......oCCYo',
  '....ooYYYYo',
  '...oYYyYoo.',
  '..oYYyo....',
  '..oooYo....',
  '....oGo....',
  '...oGoGo...',
  '..oGo.oGo..',
  '.oGo...oGo.',
  '.oo.....oo.',
];

const TELESCOPE_PALETTE: Record<string, string> = {
  o: '#1f1938',
  Y: '#ffd24d',
  y: '#c98e1a',
  C: '#8ce8ff',
  G: '#4a5568',
};

const ASTRO_KID_A_GRID = [
  '....ooooooo....',
  '...oHHhhHHho...',
  '..oHHhHHHHhHo..',
  '..oEEkEEEkEEo..',
  '..oEEkEEEkEEo..',
  '...oSmSSSmSo...',
  '...ooYYyYYoo...',
  '..oIIiIIIiIIo..',
  '.oSIiIYYYIiISo.',
  '.ooIIiiIiiIIoo.',
  '...oIIiiiiIo...',
  '...oDDddDDddo..',
  '...oDDo..oDDo..',
  '..obbo....obbo.',
  '..ooo......ooo.',
];

const ASTRO_KID_A_PALETTE: Record<string, string> = {
  o: '#1e1936',
  H: '#3d2820',
  h: '#664438',
  E: '#ffffff',
  k: '#11131c',
  S: '#f4cbb0',
  m: '#f29ca8',
  Y: '#ffd24d',
  y: '#c99322',
  I: '#483b8c',
  i: '#312666',
  D: '#24293d',
  d: '#161926',
  b: '#3b2b26',
};

const ASTRO_KID_B_GRID = [...ASTRO_KID_A_GRID];

const ASTRO_KID_B_PALETTE: Record<string, string> = {
  o: '#1e1936',
  H: '#1f2330',
  h: '#414963',
  E: '#ffd24d',
  k: '#11131c',
  S: '#f4cbb0',
  m: '#f29ca8',
  Y: '#fff4cc',
  y: '#d4b86a',
  I: '#7246b5',
  i: '#4e2b85',
  D: '#24293d',
  d: '#161926',
  b: '#2b2524',
};

const EclipseStarDrift: React.FC<{ count?: number }> = ({ count = 3 }) => (
  <>
    {Array.from({ length: count }).map((_, i) => (
      <span
        key={i}
        className="pw-flake absolute rounded-full"
        style={{
          width: i % 2 === 0 ? 3 : 2.5,
          height: i % 2 === 0 ? 3 : 2.5,
          backgroundColor: i % 2 === 0 ? 'rgba(255, 214, 92, 0.94)' : 'rgba(202, 186, 255, 0.94)',
          top: `${-16 - (i % 2) * 8}px`,
          left: `${12 + i * Math.round(74 / Math.max(1, count - 1))}%`,
          animationDelay: `${-i * 0.85}s`,
          animationDuration: `${2.8 + (i % 3) * 0.45}s`,
        }}
      />
    ))}
  </>
);

// ─────────────────────────────────────────────────────────────────────────────
// Cumpleaños (30 de septiembre) — Retrato pixel art del usuario + tarta y globos
// ─────────────────────────────────────────────────────────────────────────────

const BIRTHDAY_USER_GRID = [
  '....ooooooo....',
  '...oHHhohHHo...',
  '..oHHhSSShHHo..',
  '..oHSSSSSSSHo..',
  '..oSekSsSkeSo..',
  '...oSSmMmSSo...',
  '..ooNNnNnNNoo..',
  '.oNNnWNWNnNWNo.',
  'oSNNnNNNNWWnNSo',
  '.ooNNnnnnnNNoo.',
  '...oNNnNnNNo...',
  '...oDDdWdDDo...',
  '...oDWo.oDdo...',
  '...oDDo.oDDo...',
  '..oWWo...oWWo..',
  '..ooo.....ooo..',
];

const BIRTHDAY_USER_PALETTE: Record<string, string> = {
  o: '#1b1822',
  H: '#382720',
  h: '#5d4336',
  S: '#f2ccb4',
  s: '#dfa78b',
  e: '#8a7a48',
  k: '#1f1a18',
  m: '#de8a88',
  M: '#c9716f',
  N: '#3a4150',
  n: '#252a36',
  W: '#f8fafc',
  D: '#1d212b',
  d: '#12151c',
};

const BIRTHDAY_CAKE_GRID = [
  '......Y......',
  '.....yYy.....',
  '.....oWo.....',
  '.....oWo.....',
  '..oooIIIooo..',
  '.oIIiICIiIIo.',
  '.oIICIIICIIo.',
  '.oPPpPPpPPPo.',
  'oPPPpPPpPPppo',
  'oIIIIiIiIIIIo',
  'oPPpPPPPPpPPo',
  'oGGGGGGGGGGGo',
  '.ooooooooooo.',
];

const BIRTHDAY_CAKE_PALETTE: Record<string, string> = {
  o: '#291d28',
  Y: '#ffe45e',
  y: '#fb923c',
  W: '#fffdf7',
  I: '#fff8eb',
  i: '#f4dcc4',
  C: '#38bdf8',
  P: '#f472b6',
  p: '#db2777',
  G: '#cbd5e1',
};

const BIRTHDAY_BALLOON_GRID = [
  '..ooooo..',
  '.oBWWBBo.',
  'oBBWBBBBo',
  'oBBBBbBBo',
  'oBBBBbBBo',
  '.oBBbbBo.',
  '..oBbBo..',
  '...ooo...',
  '....B....',
  '....s....',
  '.....s...',
  '....s....',
  '...s.....',
  '....s....',
];

const BALLOON_CORAL_PALETTE: Record<string, string> = {
  o: '#261a24',
  B: '#fb7185',
  b: '#e11d48',
  W: '#ffe4e6',
  s: '#f8fafc',
};

const BALLOON_GOLD_PALETTE: Record<string, string> = {
  o: '#292016',
  B: '#facc15',
  b: '#ca8a04',
  W: '#fef9c3',
  s: '#f8fafc',
};

const BALLOON_CYAN_PALETTE: Record<string, string> = {
  o: '#162430',
  B: '#38bdf8',
  b: '#0284c7',
  W: '#e0f2fe',
  s: '#f8fafc',
};

const BirthdayConfettiDrift: React.FC<{ count?: number }> = ({ count = 4 }) => {
  const colors = [
    'rgba(253, 224, 71, 0.94)',
    'rgba(251, 113, 133, 0.94)',
    'rgba(96, 165, 250, 0.94)',
    'rgba(167, 139, 250, 0.94)',
  ];
  return (
    <>
      {Array.from({ length: count }).map((_, i) => (
        <span
          key={i}
          className="pw-flake absolute rounded-[1px]"
          style={{
            width: i % 2 === 0 ? 3 : 2.5,
            height: i % 2 === 0 ? 2.5 : 3.5,
            backgroundColor: colors[i % colors.length],
            top: `${-16 - (i % 2) * 8}px`,
            left: `${12 + i * Math.round(74 / Math.max(1, count - 1))}%`,
            animationDelay: `${-i * 0.75}s`,
            animationDuration: `${2.7 + (i % 3) * 0.45}s`,
          }}
        />
      ))}
    </>
  );
};

const SnowDrift: React.FC<{ count?: number }> = ({ count = 3 }) => (
  <>
    {Array.from({ length: count }).map((_, i) => (
      <span
        key={i}
        className="pw-flake absolute rounded-full bg-white/90"
        style={{
          width: i % 2 === 0 ? 3 : 2,
          height: i % 2 === 0 ? 3 : 2,
          top: `${-16 - (i % 2) * 8}px`,
          left: `${12 + i * Math.round(74 / Math.max(1, count - 1))}%`,
          animationDelay: `${-i * 0.85}s`,
          animationDuration: `${2.6 + (i % 3) * 0.45}s`,
        }}
      />
    ))}
  </>
);

// ─────────────────────────────────────────────────────────────────────────────
// Play Button Winter Scenes (10 lively, mostly character-focused scenes!)
// ─────────────────────────────────────────────────────────────────────────────

export const PlayWinterCharacters: React.FC<{
  active: boolean;
  variant?: WinterSceneId;
  season?: AppSeason;
}> = ({ active, variant = 0, season = 'christmas' }) => {
  if (!active) return null;

  if (season === 'reyes' && variant < 8) {
    const reyesMode = variant % 4;
    return (
      <div
        key={`play-reyes-scene-${variant}`}
        className="pointer-events-none select-none absolute inset-0 overflow-visible z-20"
        aria-hidden="true"
      >
        <SnowDrift count={3} />

        {/* 0 / 4: Los Tres Reyes Magos celebrando juntos bajo la Estrella de Oriente */}
        {reyesMode === 0 && (
          <>
            <div className="pw-enter-top-right absolute -top-[27px] left-1/2 -translate-x-1/2">
              <div className="pw-twinkle">
                <PixelSprite grid={STAR_BELEN_GRID} palette={STAR_BELEN_PALETTE} pixelSize={1.25} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[12px] left-[1px]">
              <div className="pw-cheer-jump-a relative">
                <span className="absolute -bottom-0.5 left-0.5 w-4 h-1 rounded-full bg-[#689ec4]/40 blur-[1px]" />
                <PixelSprite grid={MELCHOR_GRID} palette={MELCHOR_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[8px] absolute bottom-[12px] left-1/2 -translate-x-1/2">
              <div className="pw-snowman-dance relative">
                <span className="absolute -bottom-0.5 left-0.5 w-4 h-1 rounded-full bg-[#689ec4]/35 blur-[1px]" />
                <PixelSprite grid={GASPAR_GRID} palette={GASPAR_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] right-[1px]">
              <div className="pw-cheer-jump-b relative">
                <span className="absolute -bottom-0.5 left-0.5 w-4 h-1 rounded-full bg-[#689ec4]/40 blur-[1px]" />
                <PixelSprite grid={BALTASAR_GRID} palette={BALTASAR_PALETTE} pixelSize={1.04} />
              </div>
            </div>
            <span className="pw-twinkle absolute -top-[14px] left-[12px] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
            <span
              className="pw-twinkle absolute -top-[14px] right-[12px] w-1.5 h-1.5 rounded-full bg-[#fff6c2]"
              style={{ animationDelay: '-0.6s' }}
            />
          </>
        )}

        {/* 1 / 5: Caravana Real en Camello guiada por la Estrella de Oriente */}
        {reyesMode === 1 && (
          <>
            <div className="pw-enter-left absolute -top-[28px] left-[-10px]">
              <div className="pw-reindeer-leap flex items-end gap-1">
                <PixelSprite grid={CAMEL_MELCHOR_GRID} palette={CAMEL_MELCHOR_PALETTE} pixelSize={1.18} />
                <PixelSprite grid={CAMEL_BALTASAR_GRID} palette={CAMEL_BALTASAR_PALETTE} pixelSize={1.16} />
              </div>
            </div>
            <div className="pw-enter-top-right absolute -top-[34px] right-[-4px]">
              <div className="pw-twinkle">
                <PixelSprite grid={STAR_BELEN_GRID} palette={STAR_BELEN_PALETTE} pixelSize={1.2} />
              </div>
            </div>
            <div className="pw-enter-bottom absolute bottom-[6px] right-[10px]" style={{ animationDelay: '120ms' }}>
              <PixelSprite grid={ROYAL_CHEST_GRID} palette={ROYAL_CHEST_PALETTE} pixelSize={1.05} />
            </div>
            <span className="pw-twinkle absolute -top-[10px] left-[6px] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
            <span
              className="pw-twinkle absolute -top-[18px] left-[40px] w-1 h-1 rounded-full bg-[#fff6c2]"
              style={{ animationDelay: '-0.5s' }}
            />
          </>
        )}

        {/* 2 / 6: Melchor y Baltasar reparten cofres y regalos reales */}
        {reyesMode === 2 && (
          <>
            <div className="pw-enter-left absolute bottom-[12px] left-[3px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={MELCHOR_GRID} palette={MELCHOR_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] right-[3px]">
              <div className="pw-cheer-jump-b relative">
                <PixelSprite grid={BALTASAR_GRID} palette={BALTASAR_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            <div className="pw-gift-toss absolute top-[18px] left-[22px]">
              <PixelSprite grid={ROYAL_CHEST_GRID} palette={ROYAL_CHEST_PALETTE} pixelSize={1.1} />
            </div>
            <span className="pw-twinkle absolute -top-[14px] left-[45%] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
            <span
              className="pw-twinkle absolute -top-[8px] right-[22%] w-1 h-1 rounded-full bg-[#fff6c2]"
              style={{ animationDelay: '-0.7s' }}
            />
          </>
        )}

        {/* 3 / 7: Gaspar y Melchor cantan junto al muñeco de nieve navideño y la Estrella */}
        {reyesMode === 3 && (
          <>
            <div className="pw-enter-top-right absolute -top-[24px] right-[12px]">
              <div className="pw-twinkle">
                <PixelSprite grid={STAR_BELEN_GRID} palette={STAR_BELEN_PALETTE} pixelSize={1.15} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[12px] left-[3px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={GASPAR_GRID} palette={GASPAR_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[8px] absolute bottom-[12px] left-1/2 -translate-x-1/2">
              <div className="pw-snowman-dance relative">
                <PixelSprite grid={SNOWMAN_GRID} palette={SNOWMAN_PALETTE} pixelSize={1.1} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] right-[3px]">
              <div className="pw-cheer-jump-b relative">
                <PixelSprite grid={MELCHOR_GRID} palette={MELCHOR_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            <div className="pw-note-float absolute -top-[16px] left-[16px]">
              <PixelSprite grid={DOUBLE_NOTE_GRID} palette={DOUBLE_NOTE_PALETTE} pixelSize={1.25} />
            </div>
          </>
        )}
      </div>
    );
  }

  if (season === 'valentine') {
    const valMode = variant % 4;
    return (
      <div
        key={`play-valentine-scene-${variant}`}
        className="pointer-events-none select-none absolute inset-0 overflow-visible z-20"
        aria-hidden="true"
      >
        <RosePetalDrift count={3} />

        {/* 0: Cupido apuntando y disparando flechas de amor a cada monigote */}
        {valMode === 0 && (
          <>
            <div className="pw-enter-top-left absolute -top-[28px] left-[2px]">
              <div className="pw-cupid-hover">
                <PixelSprite grid={CUPID_GRID} palette={CUPID_PALETTE} pixelSize={1.2} />
              </div>
            </div>
            <div className="pw-enter-top-right absolute -top-[22px] right-[6px]">
              <div className="pw-twinkle">
                <PixelSprite grid={HEART_BIG_GRID} palette={HEART_BIG_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            {/* Tres flechas lanzadas secuencialmente hacia izquierda, centro y derecha */}
            <div className="pw-cupid-arrow-p1 absolute -top-[18px] left-[16px]">
              <PixelSprite grid={LOVE_ARROW_GRID} palette={LOVE_ARROW_PALETTE} pixelSize={1.0} />
            </div>
            <div className="pw-cupid-arrow-p2 absolute -top-[18px] left-[16px]">
              <PixelSprite grid={LOVE_ARROW_GRID} palette={LOVE_ARROW_PALETTE} pixelSize={1.0} />
            </div>
            <div className="pw-cupid-arrow-p3 absolute -top-[18px] left-[16px]">
              <PixelSprite grid={LOVE_ARROW_GRID} palette={LOVE_ARROW_PALETTE} pixelSize={1.0} />
            </div>
            {/* Monigote izquierdo + reacción de corazón al recibir el flechazo */}
            <div className="pw-enter-left absolute bottom-[12px] left-[3px]">
              <div className="pw-cheer-jump-a relative">
                <div className="pw-val-struck-1 absolute -top-[10px] left-[4px]">
                  <PixelSprite grid={HEART_GRID} palette={HEART_PALETTE} pixelSize={1.15} />
                </div>
                <PixelSprite grid={VAL_KID_A_GRID} palette={VAL_KID_A_PALETTE} pixelSize={1.04} />
              </div>
            </div>
            {/* Osito central + reacción de corazón */}
            <div className="pw-enter-bottom mb-[8px] absolute bottom-[12px] left-1/2 -translate-x-1/2">
              <div className="pw-snowman-dance relative">
                <div className="pw-val-struck-2 absolute -top-[10px] left-[4px]">
                  <PixelSprite grid={HEART_GRID} palette={HEART_PALETTE} pixelSize={1.15} />
                </div>
                <span className="absolute -bottom-0.5 left-1 w-4 h-1 rounded-full bg-[#e05a84]/35 blur-[1px]" />
                <PixelSprite grid={TEDDY_GRID} palette={TEDDY_PALETTE} pixelSize={1.04} />
              </div>
            </div>
            {/* Monigote derecho + reacción de corazón */}
            <div className="pw-enter-right absolute bottom-[12px] right-[3px]">
              <div className="pw-cheer-jump-b relative">
                <div className="pw-val-struck-3 absolute -top-[10px] left-[4px]">
                  <PixelSprite grid={HEART_GRID} palette={HEART_PALETTE} pixelSize={1.15} />
                </div>
                <PixelSprite grid={VAL_KID_B_GRID} palette={VAL_KID_B_PALETTE} pixelSize={1.04} />
              </div>
            </div>
            <span className="pw-twinkle absolute -top-[10px] left-[12px] w-1.5 h-1.5 rounded-full bg-[#ff85a8]" />
            <span
              className="pw-twinkle absolute -top-[14px] right-[26px] w-1 h-1 rounded-full bg-[#ffd24d]"
              style={{ animationDelay: '-0.6s' }}
            />
          </>
        )}

        {/* 1: Pareja lanzándose cartas de amor selladas con corazón */}
        {valMode === 1 && (
          <>
            <div className="pw-enter-left absolute bottom-[12px] left-[4px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={VAL_KID_A_GRID} palette={VAL_KID_A_PALETTE} pixelSize={1.14} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] right-[4px]">
              <div className="pw-cheer-jump-b relative">
                <PixelSprite grid={VAL_KID_B_GRID} palette={VAL_KID_B_PALETTE} pixelSize={1.14} />
              </div>
            </div>
            <div className="pw-gift-toss absolute top-[18px] left-[22px]">
              <PixelSprite grid={LOVE_LETTER_GRID} palette={LOVE_LETTER_PALETTE} pixelSize={1.18} />
            </div>
            <div className="pw-note-float absolute -top-[18px] left-[44%]">
              <PixelSprite grid={HEART_GRID} palette={HEART_PALETTE} pixelSize={1.35} />
            </div>
          </>
        )}

        {/* 2: Osito bailando entre la pareja con música y corazones */}
        {valMode === 2 && (
          <>
            <div className="pw-enter-left absolute bottom-[12px] left-[3px]">
              <div className="pw-dance-groove-a relative">
                <PixelSprite grid={VAL_KID_A_GRID} palette={VAL_KID_A_PALETTE} pixelSize={1.1} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[8px] absolute bottom-[12px] left-1/2 -translate-x-1/2">
              <div className="pw-snowman-dance relative">
                <PixelSprite grid={TEDDY_GRID} palette={TEDDY_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] right-[3px]">
              <div className="pw-dance-groove-b relative">
                <PixelSprite grid={VAL_KID_B_GRID} palette={VAL_KID_B_PALETTE} pixelSize={1.1} />
              </div>
            </div>
            <div className="pw-note-float absolute -top-[18px] left-[16px]">
              <PixelSprite grid={HEART_GRID} palette={HEART_PALETTE} pixelSize={1.3} />
            </div>
            <div className="pw-note-float absolute -top-[22px] right-[16px]" style={{ animationDelay: '-0.8s' }}>
              <PixelSprite grid={DOUBLE_NOTE_GRID} palette={DOUBLE_NOTE_PALETTE} pixelSize={1.25} />
            </div>
          </>
        )}

        {/* 3: Pareja con ramo de rosas y gran corazón brillante */}
        {valMode === 3 && (
          <>
            <div className="pw-enter-top-right absolute -top-[24px] left-1/2 -translate-x-1/2">
              <div className="pw-twinkle">
                <PixelSprite grid={HEART_BIG_GRID} palette={HEART_BIG_PALETTE} pixelSize={1.2} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[12px] left-[4px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={VAL_KID_A_GRID} palette={VAL_KID_A_PALETTE} pixelSize={1.12} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[6px] absolute bottom-[12px] left-1/2 -translate-x-1/2">
              <PixelSprite grid={ROSE_BOUQUET_GRID} palette={ROSE_BOUQUET_PALETTE} pixelSize={1.1} />
            </div>
            <div className="pw-enter-right absolute bottom-[12px] right-[4px]">
              <div className="pw-cheer-jump-b relative">
                <PixelSprite grid={VAL_KID_B_GRID} palette={VAL_KID_B_PALETTE} pixelSize={1.12} />
              </div>
            </div>
            <span className="pw-twinkle absolute -top-[12px] left-[14px] w-1.5 h-1.5 rounded-full bg-[#ff85a8]" />
            <span
              className="pw-twinkle absolute -top-[12px] right-[14px] w-1.5 h-1.5 rounded-full bg-[#fff0f5]"
              style={{ animationDelay: '-0.65s' }}
            />
          </>
        )}
      </div>
    );
  }

  if (season === 'halloween') {
    const hMode = variant % 4;
    return (
      <div
        key={`play-halloween-scene-${variant}`}
        className="pointer-events-none select-none absolute inset-0 overflow-visible z-20"
        aria-hidden="true"
      >
        <SpookyDrift count={3} />

        {/* 0: Brujita en escoba sobrevolando el botón y calabaza saltarina */}
        {hMode === 0 && (
          <>
            <div className="pw-enter-top-left absolute -top-[28px] left-[2px]">
              <div className="pw-reindeer-leap">
                <PixelSprite grid={BROOM_WITCH_GRID} palette={BROOM_WITCH_PALETTE} pixelSize={1.22} />
              </div>
            </div>
            <div className="pw-enter-top-right absolute -top-[20px] right-[4px]">
              <div className="pw-bird-flutter">
                <PixelSprite grid={BAT_GRID} palette={BAT_PALETTE} pixelSize={1.1} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[8px] absolute bottom-[12px] left-1/2 -translate-x-1/2">
              <div className="pw-snowman-dance relative">
                <span className="absolute -bottom-0.5 left-1 w-4 h-1 rounded-full bg-[#f27824]/35 blur-[1px]" />
                <PixelSprite grid={PUMPKIN_GRID} palette={PUMPKIN_PALETTE} pixelSize={1.14} />
              </div>
            </div>
            <span className="pw-twinkle absolute -top-[10px] left-[12px] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
            <span
              className="pw-twinkle absolute -top-[14px] right-[26px] w-1 h-1 rounded-full bg-[#c498ff]"
              style={{ animationDelay: '-0.6s' }}
            />
          </>
        )}

        {/* 1: Brujita, fantasmita y esqueleto celebrando la noche de Halloween */}
        {hMode === 1 && (
          <>
            <div className="pw-enter-top-right absolute -top-[20px] right-[12px]">
              <div className="pw-bird-flutter">
                <PixelSprite grid={BAT_GRID} palette={BAT_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[12px] left-[2px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={WITCH_KID_GRID} palette={WITCH_KID_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[8px] absolute bottom-[12px] left-1/2 -translate-x-1/2">
              <div className="pw-snowman-dance relative">
                <PixelSprite grid={GHOST_GRID} palette={GHOST_PALETTE} pixelSize={1.12} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] right-[2px]">
              <div className="pw-cheer-jump-b relative">
                <PixelSprite grid={SKELETON_KID_GRID} palette={SKELETON_KID_PALETTE} pixelSize={1.12} />
              </div>
            </div>
          </>
        )}

        {/* 2: Truco o trato: Brujita y Esqueleto lanzándose caramelos */}
        {hMode === 2 && (
          <>
            <div className="pw-enter-left absolute bottom-[12px] left-[3px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={WITCH_KID_GRID} palette={WITCH_KID_PALETTE} pixelSize={1.1} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] right-[3px]">
              <div className="pw-cheer-jump-b relative">
                <PixelSprite grid={SKELETON_KID_GRID} palette={SKELETON_KID_PALETTE} pixelSize={1.12} />
              </div>
            </div>
            <div className="pw-gift-toss absolute top-[18px] left-[22px]">
              <PixelSprite grid={CANDY_CORN_GRID} palette={CANDY_CORN_PALETTE} pixelSize={1.2} />
            </div>
            <span className="pw-twinkle absolute -top-[14px] left-[45%] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
            <span
              className="pw-twinkle absolute -top-[8px] right-[22%] w-1 h-1 rounded-full bg-[#f27824]"
              style={{ animationDelay: '-0.7s' }}
            />
          </>
        )}

        {/* 3: Baile de fantasmita, esqueleto y calabaza con música */}
        {hMode === 3 && (
          <>
            <div className="pw-enter-left absolute bottom-[12px] left-[3px]">
              <div className="pw-dance-groove-a relative">
                <PixelSprite grid={GHOST_GRID} palette={GHOST_PALETTE} pixelSize={1.14} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[6px] absolute bottom-[12px] left-1/2 -translate-x-1/2">
              <div className="pw-snowman-dance relative">
                <PixelSprite grid={PUMPKIN_GRID} palette={PUMPKIN_PALETTE} pixelSize={1.1} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] right-[3px]">
              <div className="pw-dance-groove-b relative">
                <PixelSprite grid={SKELETON_KID_GRID} palette={SKELETON_KID_PALETTE} pixelSize={1.12} />
              </div>
            </div>
            <div className="pw-note-float absolute -top-[18px] left-[18px]">
              <PixelSprite grid={DOUBLE_NOTE_GRID} palette={DOUBLE_NOTE_PALETTE} pixelSize={1.25} />
            </div>
            <div className="pw-note-float absolute -top-[20px] right-[18px]" style={{ animationDelay: '-0.9s' }}>
              <PixelSprite grid={NOTE_GRID} palette={NOTE_PALETTE} pixelSize={1.25} />
            </div>
          </>
        )}
      </div>
    );
  }

  if (season === 'worldcup') {
    const wcMode = variant % 4;
    const kit = getWorldCupKit();
    const strikerGrid = buildWorldCupPlayerGrid(kit, 'striker');
    const teammateGrid = buildWorldCupPlayerGrid(kit, 'headband');
    const fanGrid = buildWorldCupPlayerGrid(kit, 'fan');
    const palA = buildWorldCupPlayerPalette(kit, ['#3a2820', '#634638']);
    const palB = buildWorldCupPlayerPalette(kit, ['#1e222b', '#444b5e']);
    const palFan = buildWorldCupPlayerPalette(kit, ['#c99638', '#9c7120']);
    const flagGrid = WORLD_CUP_FLAG_GRIDS[kit.flagLayout];
    const flagPal = buildWorldCupFlagPalette(kit);

    return (
      <div
        key={`play-worldcup-scene-${variant}`}
        className="pointer-events-none select-none absolute inset-0 overflow-visible z-20"
        aria-hidden="true"
      >
        <StadiumConfettiDrift count={3} kit={kit} />

        {/* 0: Dos jugadores de tu país pasándose el balón bajo la bandera nacional */}
        {wcMode === 0 && (
          <>
            <div className="pw-enter-top-right absolute -top-[22px] right-[8px]">
              <div className="pw-wc-flag-wave">
                <PixelSprite grid={flagGrid} palette={flagPal} pixelSize={1.16} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[12px] left-[4px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={strikerGrid} palette={palA} pixelSize={1.14} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] right-[4px]">
              <div className="pw-cheer-jump-b relative">
                <PixelSprite grid={teammateGrid} palette={palB} pixelSize={1.14} />
              </div>
            </div>
            <div className="pw-wc-ball-pass absolute bottom-[12px] left-[22px]">
              <PixelSprite grid={SOCCER_BALL_GRID} palette={SOCCER_BALL_PALETTE} pixelSize={1.18} />
            </div>
          </>
        )}

        {/* 1: Toques / malabares con el balón junto al trofeo dorado */}
        {wcMode === 1 && (
          <>
            <div className="pw-enter-top-left absolute -top-[24px] left-[6px]">
              <div className="pw-twinkle">
                <PixelSprite grid={WORLD_CUP_TROPHY_GRID} palette={WORLD_CUP_TROPHY_PALETTE} pixelSize={1.1} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[8px] absolute bottom-[12px] left-1/2 -translate-x-1/2">
              <div className="pw-dance-groove-a relative">
                <PixelSprite grid={strikerGrid} palette={palA} pixelSize={1.16} />
              </div>
            </div>
            <div className="pw-wc-ball-juggle absolute bottom-[26px] left-[42%]">
              <PixelSprite grid={SOCCER_BALL_GRID} palette={SOCCER_BALL_PALETTE} pixelSize={1.15} />
            </div>
            <span className="pw-twinkle absolute -top-[14px] right-[16px] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
          </>
        )}

        {/* 2: Celebración de gol con el trofeo en el centro y bandera de tu país */}
        {wcMode === 2 && (
          <>
            <div className="pw-enter-top-left absolute -top-[22px] left-1/2 -translate-x-1/2">
              <div className="pw-wc-flag-wave">
                <PixelSprite grid={flagGrid} palette={flagPal} pixelSize={1.12} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[12px] left-[3px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={strikerGrid} palette={palA} pixelSize={1.06} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[8px] absolute bottom-[12px] left-1/2 -translate-x-1/2">
              <div className="pw-snowman-dance relative">
                <PixelSprite grid={WORLD_CUP_TROPHY_GRID} palette={WORLD_CUP_TROPHY_PALETTE} pixelSize={1.12} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] right-[3px]">
              <div className="pw-cheer-jump-b relative">
                <PixelSprite grid={teammateGrid} palette={palB} pixelSize={1.06} />
              </div>
            </div>
            <span className="pw-twinkle absolute -top-[10px] left-[10px] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
          </>
        )}

        {/* 3: Afición de tu país bailando con notas musicales y el balón */}
        {wcMode === 3 && (
          <>
            <div className="pw-enter-left absolute bottom-[12px] left-[4px]">
              <div className="pw-dance-groove-a relative">
                <PixelSprite grid={fanGrid} palette={palFan} pixelSize={1.12} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] right-[4px]">
              <div className="pw-dance-groove-b relative">
                <PixelSprite grid={strikerGrid} palette={palA} pixelSize={1.12} />
              </div>
            </div>
            <div className="pw-note-float absolute -top-[18px] left-[16px]">
              <PixelSprite grid={DOUBLE_NOTE_GRID} palette={DOUBLE_NOTE_PALETTE} pixelSize={1.25} />
            </div>
            <div className="pw-note-float absolute -top-[20px] right-[16px]" style={{ animationDelay: '-0.8s' }}>
              <PixelSprite grid={NOTE_GRID} palette={NOTE_PALETTE} pixelSize={1.22} />
            </div>
            <div className="pw-wc-ball-juggle absolute bottom-[12px] left-1/2 -translate-x-1/2">
              <PixelSprite grid={SOCCER_BALL_GRID} palette={SOCCER_BALL_PALETTE} pixelSize={1.08} />
            </div>
          </>
        )}
      </div>
    );
  }

  if (season === 'elections') {
    const elMode = variant % 4;
    const region = detectSpainRegion();
    const flagGrid = WORLD_CUP_FLAG_GRIDS[region.flagLayout];
    const flagPal: Record<string, string> = {
      o: '#22252c',
      '1': region.flag[0],
      '2': region.flag[1],
      '3': region.flag[2],
    };

    return (
      <div
        key={`play-elections-scene-${variant}`}
        className="pointer-events-none select-none absolute inset-0 overflow-visible z-20"
        aria-hidden="true"
      >
        <CivicSparkDrift count={3} />

        {/* 0: Ciudadanía depositando sobres blancos en la urna transparente */}
        {elMode === 0 && (
          <>
            <div className="pw-enter-top-right absolute -top-[22px] right-[8px]">
              <div className="pw-wc-flag-wave">
                <PixelSprite grid={flagGrid} palette={flagPal} pixelSize={1.12} />
              </div>
            </div>
            <div className="pw-el-drop-ballot absolute top-[18px] left-1/2 -translate-x-1/2">
              <PixelSprite grid={BALLOT_ENVELOPE_GRID} palette={BALLOT_ENVELOPE_PALETTE} pixelSize={1.08} />
            </div>
            <div className="pw-enter-left absolute bottom-[12px] left-[3px]">
              <div className="pw-camper-sip-l relative">
                <PixelSprite grid={CIVIC_VOTER_A_GRID} palette={CIVIC_VOTER_A_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[8px] absolute bottom-[12px] left-1/2 -translate-x-1/2">
              <PixelSprite grid={BALLOT_BOX_GRID} palette={BALLOT_BOX_PALETTE} pixelSize={1.16} />
            </div>
            <div className="pw-enter-right absolute bottom-[12px] right-[3px]">
              <div className="pw-camper-sip-r relative">
                <PixelSprite grid={CIVIC_VOTER_B_GRID} palette={CIVIC_VOTER_B_PALETTE} pixelSize={1.08} />
              </div>
            </div>
          </>
        )}

        {/* 1: Sobre cayendo en la urna con el emblema cívico */}
        {elMode === 1 && (
          <>
            <div className="pw-enter-top-left absolute -top-[22px] left-[8px]">
              <div className="pw-twinkle">
                <PixelSprite grid={BALLOT_CHECK_GRID} palette={BALLOT_CHECK_PALETTE} pixelSize={1.16} />
              </div>
            </div>
            <div className="pw-el-drop-ballot absolute top-[16px] left-1/2 -translate-x-1/2">
              <PixelSprite grid={BALLOT_ENVELOPE_GRID} palette={BALLOT_ENVELOPE_PALETTE} pixelSize={1.15} />
            </div>
            <div className="pw-enter-bottom mb-[8px] absolute bottom-[12px] left-1/2 -translate-x-1/2">
              <PixelSprite grid={BALLOT_BOX_GRID} palette={BALLOT_BOX_PALETTE} pixelSize={1.24} />
            </div>
            <span className="pw-twinkle absolute -top-[12px] right-[16px] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
          </>
        )}

        {/* 2: Mesa electoral con bandera autonómica/nacional y papeleta */}
        {elMode === 2 && (
          <>
            <div className="pw-enter-top-left absolute -top-[22px] left-1/2 -translate-x-1/2">
              <div className="pw-wc-flag-wave">
                <PixelSprite grid={flagGrid} palette={flagPal} pixelSize={1.12} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[12px] left-[4px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={CIVIC_VOTER_A_GRID} palette={CIVIC_VOTER_A_PALETTE} pixelSize={1.1} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] right-[4px]">
              <div className="pw-cheer-jump-b relative">
                <PixelSprite grid={CIVIC_VOTER_B_GRID} palette={CIVIC_VOTER_B_PALETTE} pixelSize={1.1} />
              </div>
            </div>
            <div className="pw-gift-toss absolute top-[16px] left-[24px]">
              <PixelSprite grid={BALLOT_ENVELOPE_GRID} palette={BALLOT_ENVELOPE_PALETTE} pixelSize={1.12} />
            </div>
          </>
        )}

        {/* 3: Jornada cívica con música tranquila y papeleta verificada */}
        {elMode === 3 && (
          <>
            <div className="pw-enter-left absolute bottom-[12px] left-[4px]">
              <div className="pw-dance-groove-a relative">
                <PixelSprite grid={CIVIC_VOTER_A_GRID} palette={CIVIC_VOTER_A_PALETTE} pixelSize={1.12} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] right-[4px]">
              <div className="pw-dance-groove-b relative">
                <PixelSprite grid={CIVIC_VOTER_B_GRID} palette={CIVIC_VOTER_B_PALETTE} pixelSize={1.12} />
              </div>
            </div>
            <div className="pw-note-float absolute -top-[18px] left-[16px]">
              <PixelSprite grid={DOUBLE_NOTE_GRID} palette={DOUBLE_NOTE_PALETTE} pixelSize={1.25} />
            </div>
            <div className="pw-note-float absolute -top-[20px] right-[16px]" style={{ animationDelay: '-0.8s' }}>
              <PixelSprite grid={NOTE_GRID} palette={NOTE_PALETTE} pixelSize={1.22} />
            </div>
            <div className="pw-enter-bottom mb-[8px] absolute bottom-[12px] left-1/2 -translate-x-1/2">
              <PixelSprite grid={BALLOT_CHECK_GRID} palette={BALLOT_CHECK_PALETTE} pixelSize={1.1} />
            </div>
          </>
        )}
      </div>
    );
  }

  if (season === 'eclipse') {
    const ecMode = variant % 4;
    return (
      <div
        key={`play-eclipse-scene-${variant}`}
        className="pointer-events-none select-none absolute inset-0 overflow-visible z-20"
        aria-hidden="true"
      >
        <EclipseStarDrift count={3} />

        {/* 0: Tránsito lunar cruzando el sol sobre espectadores con gafas de eclipse */}
        {ecMode === 0 && (
          <>
            <div className="pw-enter-top-left absolute -top-[26px] left-1/2 -translate-x-1/2 w-5 h-5">
              <div className="relative">
                <PixelSprite grid={ECLIPSE_SUN_GRID} palette={ECLIPSE_SUN_PALETTE} pixelSize={1.25} />
                <div className="pw-ec-moon-pass absolute inset-0">
                  <PixelSprite grid={ECLIPSE_MOON_DISC_GRID} palette={ECLIPSE_MOON_DISC_PALETTE} pixelSize={1.25} />
                </div>
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[12px] left-[4px]">
              <div className="pw-camper-sip-l relative">
                <PixelSprite grid={ASTRO_KID_A_GRID} palette={ASTRO_KID_A_PALETTE} pixelSize={1.12} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] right-[4px]">
              <div className="pw-camper-sip-r relative">
                <PixelSprite grid={ASTRO_KID_B_GRID} palette={ASTRO_KID_B_PALETTE} pixelSize={1.12} />
              </div>
            </div>
            <span className="pw-twinkle absolute -top-[14px] left-[10px] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
            <span
              className="pw-twinkle absolute -top-[16px] right-[12px] w-1 h-1 rounded-full bg-[#cabaff]"
              style={{ animationDelay: '-0.6s' }}
            />
          </>
        )}

        {/* 1: Gran eclipse total / anillo de diamante con telescopio */}
        {ecMode === 1 && (
          <>
            <div className="pw-enter-top-right absolute -top-[28px] right-[6px]">
              <div className="pw-ec-corona-glow">
                <PixelSprite grid={ECLIPSE_RING_GRID} palette={ECLIPSE_RING_PALETTE} pixelSize={1.32} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[12px] left-[6px]">
              <div className="pw-camper-sip-l relative">
                <PixelSprite grid={ASTRO_KID_A_GRID} palette={ASTRO_KID_A_PALETTE} pixelSize={1.1} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[8px] absolute bottom-[12px] right-[10px]">
              <PixelSprite grid={TELESCOPE_GRID} palette={TELESCOPE_PALETTE} pixelSize={1.18} />
            </div>
            <span className="pw-twinkle absolute -top-[14px] left-[14px] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
          </>
        )}

        {/* 2: Celebración bajo la totalidad con telescopio en el centro */}
        {ecMode === 2 && (
          <>
            <div className="pw-enter-top-left absolute -top-[24px] left-1/2 -translate-x-1/2">
              <div className="pw-ec-corona-glow">
                <PixelSprite grid={ECLIPSE_RING_GRID} palette={ECLIPSE_RING_PALETTE} pixelSize={1.22} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[12px] left-[3px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={ASTRO_KID_A_GRID} palette={ASTRO_KID_A_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[8px] absolute bottom-[12px] left-1/2 -translate-x-1/2">
              <PixelSprite grid={TELESCOPE_GRID} palette={TELESCOPE_PALETTE} pixelSize={1.12} />
            </div>
            <div className="pw-enter-right absolute bottom-[12px] right-[3px]">
              <div className="pw-cheer-jump-b relative">
                <PixelSprite grid={ASTRO_KID_B_GRID} palette={ASTRO_KID_B_PALETTE} pixelSize={1.06} />
              </div>
            </div>
          </>
        )}

        {/* 3: Baile cósmico bajo las estrellas y el eclipse */}
        {ecMode === 3 && (
          <>
            <div className="pw-enter-left absolute bottom-[12px] left-[4px]">
              <div className="pw-dance-groove-a relative">
                <PixelSprite grid={ASTRO_KID_A_GRID} palette={ASTRO_KID_A_PALETTE} pixelSize={1.12} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] right-[4px]">
              <div className="pw-dance-groove-b relative">
                <PixelSprite grid={ASTRO_KID_B_GRID} palette={ASTRO_KID_B_PALETTE} pixelSize={1.12} />
              </div>
            </div>
            <div className="pw-note-float absolute -top-[18px] left-[16px]">
              <PixelSprite grid={DOUBLE_NOTE_GRID} palette={DOUBLE_NOTE_PALETTE} pixelSize={1.25} />
            </div>
            <div className="pw-note-float absolute -top-[20px] right-[16px]" style={{ animationDelay: '-0.8s' }}>
              <PixelSprite grid={NOTE_GRID} palette={NOTE_PALETTE} pixelSize={1.22} />
            </div>
            <div className="pw-enter-bottom mb-[8px] absolute bottom-[12px] left-1/2 -translate-x-1/2">
              <div className="pw-ec-corona-glow">
                <PixelSprite grid={ECLIPSE_RING_GRID} palette={ECLIPSE_RING_PALETTE} pixelSize={1.02} />
              </div>
            </div>
          </>
        )}
      </div>
    );
  }

  if (season === 'birthday') {
    const bdMode = variant % 4;
    return (
      <div
        key={`play-birthday-scene-${variant}`}
        className="pointer-events-none select-none absolute inset-0 overflow-visible z-20"
        aria-hidden="true"
      >
        <BirthdayConfettiDrift count={4} />

        {/* 0: El protagonista con globos flotantes y su tarta de cumpleaños */}
        {bdMode === 0 && (
          <>
            <div className="pw-enter-top-left absolute -top-[18px] left-[2px]">
              <div className="pw-bday-balloon">
                <PixelSprite grid={BIRTHDAY_BALLOON_GRID} palette={BALLOON_CORAL_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-top-right absolute -top-[20px] right-[2px]">
              <div className="pw-bday-balloon" style={{ animationDelay: '-1.1s' }}>
                <PixelSprite grid={BIRTHDAY_BALLOON_GRID} palette={BALLOON_GOLD_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[12px] left-[8px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={BIRTHDAY_USER_GRID} palette={BIRTHDAY_USER_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] right-[6px]">
              <div className="pw-bday-candle">
                <PixelSprite grid={BIRTHDAY_CAKE_GRID} palette={BIRTHDAY_CAKE_PALETTE} pixelSize={1.15} />
              </div>
            </div>
          </>
        )}

        {/* 1: Celebrando con regalos y globos */}
        {bdMode === 1 && (
          <>
            <div className="pw-enter-top-right absolute -top-[18px] right-[6px]">
              <div className="pw-bday-balloon">
                <PixelSprite grid={BIRTHDAY_BALLOON_GRID} palette={BALLOON_CYAN_PALETTE} pixelSize={1.12} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[12px] left-[6px]">
              <div className="pw-dance-groove-a relative">
                <PixelSprite grid={BIRTHDAY_USER_GRID} palette={BIRTHDAY_USER_PALETTE} pixelSize={1.1} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] right-[6px] flex items-end gap-0.5">
              <div className="pw-gift-toss">
                <PixelSprite grid={GIFT_BOX_GRID} palette={GIFT_RED_PALETTE} pixelSize={1.15} />
              </div>
              <div className="pw-cheer-jump-b">
                <PixelSprite grid={GIFT_BOX_GRID} palette={GIFT_GREEN_PALETTE} pixelSize={1.05} />
              </div>
            </div>
          </>
        )}

        {/* 2: Fiesta con amigos y tarta en el centro */}
        {bdMode === 2 && (
          <>
            <div className="pw-enter-top-left absolute -top-[18px] left-[16px]">
              <div className="pw-bday-balloon" style={{ animationDelay: '-0.6s' }}>
                <PixelSprite grid={BIRTHDAY_BALLOON_GRID} palette={BALLOON_GOLD_PALETTE} pixelSize={1.02} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[12px] left-[2px]">
              <div className="pw-cheer-jump-b relative">
                <PixelSprite grid={DJ_KID_A_GRID} palette={DJ_KID_A_PALETTE} pixelSize={1.02} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[8px] absolute bottom-[12px] left-1/2 -translate-x-1/2">
              <div className="pw-bday-candle">
                <PixelSprite grid={BIRTHDAY_CAKE_GRID} palette={BIRTHDAY_CAKE_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] right-[2px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={BIRTHDAY_USER_GRID} palette={BIRTHDAY_USER_PALETTE} pixelSize={1.04} />
              </div>
            </div>
          </>
        )}

        {/* 3: Bailando al ritmo con música de cumpleaños */}
        {bdMode === 3 && (
          <>
            <div className="pw-note-float absolute -top-[18px] left-[14px]">
              <PixelSprite grid={DOUBLE_NOTE_GRID} palette={DOUBLE_NOTE_PALETTE} pixelSize={1.25} />
            </div>
            <div className="pw-note-float absolute -top-[20px] right-[16px]" style={{ animationDelay: '-0.85s' }}>
              <PixelSprite grid={NOTE_GRID} palette={NOTE_PALETTE} pixelSize={1.22} />
            </div>
            <div className="pw-enter-left absolute bottom-[12px] left-[8px]">
              <div className="pw-dance-groove-a relative">
                <PixelSprite grid={BIRTHDAY_USER_GRID} palette={BIRTHDAY_USER_PALETTE} pixelSize={1.1} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] right-[6px]">
              <div className="pw-bday-candle">
                <PixelSprite grid={BIRTHDAY_CAKE_GRID} palette={BIRTHDAY_CAKE_PALETTE} pixelSize={1.14} />
              </div>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div
      key={`play-scene-${variant}`}
      className="pointer-events-none select-none absolute inset-0 overflow-visible z-20"
      aria-hidden="true"
    >
      {/* 0: Carving snowboarders & soaring kites */}
      {variant === 0 && (
        <>
          <SnowDrift count={3} />
          <div className="pw-enter-fade">
            <svg
              viewBox="0 0 100 110"
              width="100"
              height="110"
              className="absolute left-1/2 -translate-x-1/2 -top-[34px] overflow-visible"
              fill="none"
            >
              <path
                d="M 14 97 Q 44 76 86 87"
                stroke="rgba(122, 188, 232, 0.78)"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeDasharray="2.5 2"
              />
              <path
                d="M 20 103 Q 52 84 89 95"
                stroke="rgba(255, 255, 255, 0.92)"
                strokeWidth="1.2"
                strokeLinecap="round"
              />
              <path d="M 29 72 Q 21 44 16 14" stroke="rgba(78, 128, 168, 0.86)" strokeWidth="0.95" />
              <path d="M 68 74 Q 76 46 82 20" stroke="rgba(78, 128, 168, 0.82)" strokeWidth="0.95" />
            </svg>
          </div>
          <div className="pw-enter-top-left absolute -top-[37px] left-[0px]">
            <div className="pw-kite-dance-a">
              <PixelSprite grid={KITE_A_GRID} palette={KITE_A_PALETTE} pixelSize={1.2} />
              <div className="pw-tail-wag flex flex-col items-start ml-2 -mt-0.5 origin-top">
                <span className="block w-1.5 h-1 rounded-full bg-[#eb6e44]" />
                <span className="block w-1 h-1 rounded-full bg-[#ffd147] ml-1" />
                <span className="block w-1 h-1 rounded-full bg-[#4aa3ba] ml-2" />
              </div>
            </div>
          </div>
          <div className="pw-enter-top-right absolute -top-[29px] right-[2px]">
            <div className="pw-kite-dance-b">
              <PixelSprite grid={KITE_B_GRID} palette={KITE_B_PALETTE} pixelSize={1.15} />
              <div className="pw-tail-wag flex flex-col items-start ml-1.5 origin-top" style={{ animationDelay: '-0.4s' }}>
                <span className="block w-1 h-1 rounded-full bg-[#d4453c]" />
                <span className="block w-1 h-0.5 rounded-full bg-white ml-1" />
              </div>
            </div>
          </div>
          <span className="play-winter-puff absolute bottom-[18px] left-[13px] w-1.5 h-1.5 rounded-full bg-white/90" />
          <span
            className="play-winter-puff absolute bottom-[16px] right-[18px] w-1 h-1 rounded-full bg-white/90"
            style={{ animationDelay: '-0.8s' }}
          />
          <div className="pw-enter-left absolute bottom-[12px] left-[8px]">
            <div className="pw-rider-choreo-a relative">
              <span className="absolute -bottom-0.5 left-0.5 w-4.5 h-1 rounded-full bg-[#689ec4]/45 blur-[1px]" />
              <PixelSprite grid={RIDER_A_GRID} palette={RIDER_A_PALETTE} pixelSize={1.06} />
            </div>
          </div>
          <div className="pw-enter-left absolute bottom-[24px] left-[32px]" style={{ animationDelay: '90ms' }}>
            <div className="pw-sled-bounce relative">
              <PixelSprite grid={SLED_GRID} palette={SLED_PALETTE} pixelSize={0.98} />
            </div>
          </div>
          <div className="pw-enter-right absolute bottom-[14px] right-[8px]">
            <div className="pw-rider-choreo-b relative">
              <span className="absolute -bottom-0.5 left-0.5 w-4.5 h-1 rounded-full bg-[#689ec4]/45 blur-[1px]" />
              <PixelSprite grid={RIDER_B_GRID} palette={RIDER_B_PALETTE} pixelSize={1.06} />
            </div>
          </div>
        </>
      )}

      {/* 1: Snowball fight */}
      {variant === 1 && (
        <>
          <SnowDrift count={3} />
          <div className="pw-enter-left absolute bottom-[12px] left-[2px]">
            <div className="pw-throw-l relative">
              <span className="absolute -bottom-0.5 left-0.5 w-4 h-1 rounded-full bg-[#689ec4]/40 blur-[1px]" />
              <PixelSprite grid={CAMPER_L_GRID} palette={CAMPER_L_PALETTE} pixelSize={1.18} />
            </div>
          </div>
          <div className="pw-enter-left absolute bottom-[8px] left-[15px]" style={{ animationDelay: '100ms' }}>
            <PixelSprite grid={SNOW_PILE_GRID} palette={SNOW_PILE_PALETTE} pixelSize={1.0} />
          </div>
          <div className="pw-enter-right absolute bottom-[12px] right-[2px]">
            <div className="pw-throw-r relative">
              <span className="absolute -bottom-0.5 left-0.5 w-4 h-1 rounded-full bg-[#689ec4]/40 blur-[1px]" />
              <PixelSprite grid={CAMPER_R_GRID} palette={CAMPER_R_PALETTE} pixelSize={1.18} />
            </div>
          </div>
          <div className="pw-enter-right absolute bottom-[8px] right-[15px]" style={{ animationDelay: '120ms' }}>
            <PixelSprite grid={SNOW_PILE_GRID} palette={SNOW_PILE_PALETTE} pixelSize={1.0} />
          </div>
          <div className="pw-snowball-lr absolute top-[22px] left-[16px]">
            <PixelSprite grid={SNOWBALL_GRID} palette={SNOWBALL_PALETTE} pixelSize={1.45} />
          </div>
          <div className="pw-snowball-rl absolute top-[12px] right-[16px]">
            <PixelSprite grid={SNOWBALL_GRID} palette={SNOWBALL_PALETTE} pixelSize={1.4} />
          </div>
          <div className="pw-splat-r absolute top-[28px] right-[14px]">
            <PixelSprite grid={SPLAT_GRID} palette={SPLAT_PALETTE} pixelSize={1.25} />
          </div>
          <div className="pw-splat-l absolute top-[18px] left-[14px]">
            <PixelSprite grid={SPLAT_GRID} palette={SPLAT_PALETTE} pixelSize={1.2} />
          </div>
        </>
      )}

      {/* 2: Two builders & bouncing snowman + cardinal bird */}
      {variant === 2 && (
        <>
          <SnowDrift count={3} />
          <div className="pw-enter-left absolute bottom-[12px] left-[4px]">
            <div className="pw-cheer-jump-a relative">
              <PixelSprite grid={CAMPER_L_GRID} palette={CAMPER_L_PALETTE} pixelSize={1.12} />
            </div>
          </div>
          <div className="pw-enter-bottom mb-[10px] absolute bottom-[12px] left-1/2 -translate-x-1/2">
            <div className="pw-snowman-dance relative">
              <span className="absolute -bottom-0.5 left-1 w-4 h-1 rounded-full bg-[#689ec4]/35 blur-[1px]" />
              <PixelSprite grid={SNOWMAN_GRID} palette={SNOWMAN_PALETTE} pixelSize={1.16} />
            </div>
          </div>
          <div className="pw-enter-right absolute bottom-[12px] right-[4px]">
            <div className="pw-cheer-jump-b relative">
              <PixelSprite grid={CAMPER_R_GRID} palette={CAMPER_R_PALETTE} pixelSize={1.12} />
            </div>
          </div>
          <div className="pw-enter-top-right absolute -top-[18px] right-[18px]" style={{ animationDelay: '180ms' }}>
            <div className="pw-bird-flutter">
              <PixelSprite grid={BIRD_GRID} palette={BIRD_PALETTE} pixelSize={1.2} />
            </div>
          </div>
          <span className="pw-twinkle absolute -top-[16px] left-[18px] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
        </>
      )}

      {/* 3: Galloping reindeer & Santa gift sleigh */}
      {variant === 3 && (
        <>
          <SnowDrift count={3} />
          <div className="pw-enter-left absolute -top-[20px] left-[-11px]">
            <div className="pw-reindeer-leap flex items-end gap-0.5">
              <PixelSprite grid={SLEIGH_GRID} palette={SLEIGH_PALETTE} pixelSize={1.28} />
              <span className="w-3 h-[1.5px] bg-[#ffd147] mb-2 rounded-full opacity-95 shadow-[0_0_4px_#ffd147]" />
              <PixelSprite grid={REINDEER_GRID} palette={REINDEER_PALETTE} pixelSize={1.28} />
            </div>
          </div>
          <span className="pw-twinkle absolute -top-[10px] left-[6px] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
          <span
            className="pw-twinkle absolute -top-[22px] left-[28px] w-1 h-1 rounded-full bg-[#fff6c2]"
            style={{ animationDelay: '-0.45s' }}
          />
          <span
            className="pw-twinkle absolute -top-[6px] left-[46px] w-1 h-1 rounded-full bg-[#ff707a]"
            style={{ animationDelay: '-0.9s' }}
          />
        </>
      )}

      {/* 4: Figure skaters spinning & crossing */}
      {variant === 4 && (
        <>
          <SnowDrift count={3} />
          <div className="pw-enter-fade">
            <svg
              viewBox="0 0 92 60"
              width="92"
              height="60"
              className="absolute left-1/2 -translate-x-1/2 bottom-[6px] overflow-visible"
              fill="none"
            >
              <path
                d="M 8 42 C 26 14, 66 58, 84 26"
                stroke="rgba(255, 255, 255, 0.85)"
                strokeWidth="1.25"
                strokeLinecap="round"
                strokeDasharray="3 2"
              />
            </svg>
          </div>
          <div className="pw-enter-left absolute bottom-[13px] left-[5px]">
            <div className="pw-skate-spin-a relative">
              <span className="absolute -bottom-0.5 left-1 w-3.5 h-1 rounded-full bg-[#689ec4]/40 blur-[1px]" />
              <PixelSprite grid={SKATER_A_GRID} palette={SKATER_A_PALETTE} pixelSize={1.15} />
            </div>
          </div>
          <div className="pw-enter-right absolute bottom-[11px] right-[5px]">
            <div className="pw-skate-spin-b relative">
              <span className="absolute -bottom-0.5 left-1 w-3.5 h-1 rounded-full bg-[#689ec4]/40 blur-[1px]" />
              <PixelSprite grid={SKATER_B_GRID} palette={SKATER_B_PALETTE} pixelSize={1.15} />
            </div>
          </div>
          <div className="pw-note-float absolute -top-[18px] left-[22px]">
            <PixelSprite grid={DOUBLE_NOTE_GRID} palette={DOUBLE_NOTE_PALETTE} pixelSize={1.35} />
          </div>
          <div className="pw-note-float absolute -top-[26px] right-[20px]" style={{ animationDelay: '-1.1s' }}>
            <PixelSprite grid={NOTE_GRID} palette={NOTE_PALETTE} pixelSize={1.3} />
          </div>
        </>
      )}

      {/* 5: Penguins belly-slide & jump */}
      {variant === 5 && (
        <>
          <SnowDrift count={3} />
          <div className="pw-enter-left absolute bottom-[12px] left-[9px]">
            <div className="pw-penguin-dash-a relative">
              <span className="absolute -bottom-0.5 left-0.5 w-3.5 h-1 rounded-full bg-[#689ec4]/40 blur-[1px]" />
              <PixelSprite grid={PENGUIN_A_GRID} palette={PENGUIN_A_PALETTE} pixelSize={1.18} />
            </div>
          </div>
          <div className="pw-enter-right absolute bottom-[12px] right-[9px]">
            <div className="pw-penguin-jump-b relative">
              <span className="absolute -bottom-0.5 left-0.5 w-3.5 h-1 rounded-full bg-[#689ec4]/40 blur-[1px]" />
              <PixelSprite grid={PENGUIN_B_GRID} palette={PENGUIN_B_PALETTE} pixelSize={1.18} />
            </div>
          </div>
          <div className="pw-note-float absolute -top-[16px] left-[16px]">
            <PixelSprite grid={NOTE_GRID} palette={NOTE_PALETTE} pixelSize={1.3} />
          </div>
          <div className="pw-note-float absolute -top-[22px] left-[40%]" style={{ animationDelay: '-0.7s' }}>
            <PixelSprite grid={HEART_GRID} palette={HEART_PALETTE} pixelSize={1.35} />
          </div>
        </>
      )}

      {/* 6: Music DJ kids grooving with big glowing headphones! */}
      {variant === 6 && (
        <>
          <SnowDrift count={3} />
          <div className="pw-enter-left absolute bottom-[12px] left-[5px]">
            <div className="pw-dance-groove-a relative">
              <span className="absolute -bottom-0.5 left-0.5 w-4 h-1 rounded-full bg-[#689ec4]/40 blur-[1px]" />
              <PixelSprite grid={DJ_KID_A_GRID} palette={DJ_KID_A_PALETTE} pixelSize={1.16} />
            </div>
          </div>
          <div className="pw-enter-right absolute bottom-[12px] right-[5px]">
            <div className="pw-dance-groove-b relative">
              <span className="absolute -bottom-0.5 left-0.5 w-4 h-1 rounded-full bg-[#689ec4]/40 blur-[1px]" />
              <PixelSprite grid={DJ_KID_B_GRID} palette={DJ_KID_B_PALETTE} pixelSize={1.16} />
            </div>
          </div>
          <div className="pw-note-float absolute -top-[18px] left-[14px]">
            <PixelSprite grid={DOUBLE_NOTE_GRID} palette={DOUBLE_NOTE_PALETTE} pixelSize={1.35} />
          </div>
          <div className="pw-note-float absolute -top-[24px] left-[46%]" style={{ animationDelay: '-0.6s' }}>
            <PixelSprite grid={NOTE_GRID} palette={NOTE_PALETTE} pixelSize={1.3} />
          </div>
          <div className="pw-note-float absolute -top-[16px] right-[12px]" style={{ animationDelay: '-1.3s' }}>
            <PixelSprite grid={DOUBLE_NOTE_GRID} palette={DOUBLE_NOTE_PALETTE} pixelSize={1.25} />
          </div>
          <span className="pw-twinkle absolute top-[4px] left-[45%] w-1.5 h-1.5 rounded-full bg-[#6be3ff]" />
        </>
      )}

      {/* 7: Sprint chase race across the icy button with puff trails! */}
      {variant === 7 && (
        <>
          <SnowDrift count={3} />
          <div className="pw-enter-left absolute bottom-[14px] left-[0px]">
            <div className="pw-sprint-a relative">
              <PixelSprite grid={RUNNER_KID_GRID} palette={RUNNER_KID_PALETTE} pixelSize={1.16} />
            </div>
          </div>
          <div className="pw-enter-left absolute bottom-[16px] left-[18px]" style={{ animationDelay: '160ms' }}>
            <div className="pw-sprint-b relative">
              <PixelSprite grid={RUNNER_KID_GRID} palette={RUNNER_KID_B_PALETTE} pixelSize={1.12} />
            </div>
          </div>
          <span className="play-winter-puff absolute bottom-[15px] left-[12px] w-1.5 h-1.5 rounded-full bg-white/95" />
          <span
            className="play-winter-puff absolute bottom-[18px] left-[32px] w-1 h-1 rounded-full bg-white/85"
            style={{ animationDelay: '-0.4s' }}
          />
          <span
            className="play-winter-puff absolute bottom-[14px] left-[48px] w-1 h-1 rounded-full bg-white/85"
            style={{ animationDelay: '-0.85s' }}
          />
        </>
      )}

      {/* 8: Gift exchange! Two friends tossing a wrapped present back & forth */}
      {variant === 8 && (
        <>
          <SnowDrift count={3} />
          <div className="pw-enter-left absolute bottom-[12px] left-[4px]">
            <div className="pw-cheer-jump-a relative">
              <PixelSprite grid={CAMPER_L_GRID} palette={CAMPER_L_PALETTE} pixelSize={1.15} />
            </div>
          </div>
          <div className="pw-enter-right absolute bottom-[12px] right-[4px]">
            <div className="pw-cheer-jump-b relative">
              <PixelSprite grid={CAMPER_R_GRID} palette={CAMPER_R_PALETTE} pixelSize={1.15} />
            </div>
          </div>
          <div className="pw-gift-toss absolute top-[20px] left-[22px]">
            <PixelSprite grid={GIFT_BOX_GRID} palette={GIFT_RED_PALETTE} pixelSize={1.18} />
          </div>
          <span className="pw-twinkle absolute -top-[12px] left-[44%] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
          <span
            className="pw-twinkle absolute -top-[6px] right-[26%] w-1 h-1 rounded-full bg-[#ff707a]"
            style={{ animationDelay: '-0.7s' }}
          />
        </>
      )}

      {/* 9: Acrobat flip & synchronized snow-party hops! */}
      {variant === 9 && (
        <>
          <SnowDrift count={3} />
          <div className="pw-enter-left absolute bottom-[12px] left-[6px]">
            <div className="pw-flip-hop-a relative">
              <PixelSprite grid={RIDER_A_GRID} palette={RIDER_A_PALETTE} pixelSize={1.04} />
            </div>
          </div>
          <div className="pw-enter-right absolute bottom-[12px] right-[6px]">
            <div className="pw-flip-hop-b relative">
              <PixelSprite grid={RIDER_B_GRID} palette={RIDER_B_PALETTE} pixelSize={1.04} />
            </div>
          </div>
          <span className="pw-twinkle absolute -top-[16px] left-[24%] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
          <span
            className="pw-twinkle absolute -top-[20px] left-[50%] w-1.5 h-1.5 rounded-full bg-[#72e0ff]"
            style={{ animationDelay: '-0.4s' }}
          />
          <span
            className="pw-twinkle absolute -top-[12px] right-[20%] w-1.5 h-1.5 rounded-full bg-[#ff6f7d]"
            style={{ animationDelay: '-0.85s' }}
          />
        </>
      )}
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Elongated Toolbar Pill Winter Scenes (10 lively, independent matching scenes)
// ─────────────────────────────────────────────────────────────────────────────

export const ToolbarWinterCampfire: React.FC<{
  active: boolean;
  variant?: WinterSceneId;
  season?: AppSeason;
}> = ({ active, variant = 0, season = 'christmas' }) => {
  if (!active) return null;

  if (season === 'reyes' && variant < 8) {
    const reyesMode = variant % 4;
    return (
      <div
        key={`toolbar-reyes-scene-${variant}`}
        className="pointer-events-none select-none absolute inset-0 overflow-visible z-20 flex items-end justify-center"
        aria-hidden="true"
      >
        <SnowDrift count={4} />

        {/* 0 / 4: Los 3 Reyes Magos reunidos junto a la hoguera, linterna y cofre real */}
        {reyesMode === 0 && (
          <>
            <span
              className="play-winter-glow absolute bottom-[2px] left-1/2 -translate-x-1/2 w-28 h-12 rounded-full blur-md"
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(255, 206, 92, 0.58) 0%, rgba(249, 115, 22, 0.26) 55%, transparent 82%)',
              }}
            />
            <div className="pw-enter-top-left absolute -top-[16px] left-1/2 -translate-x-1/2">
              <div className="pw-twinkle">
                <PixelSprite grid={STAR_BELEN_GRID} palette={STAR_BELEN_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[5px] left-[6px]" style={{ animationDelay: '140ms' }}>
              <PixelSprite grid={LANTERN_GRID} palette={LANTERN_PALETTE} pixelSize={1.04} />
            </div>
            <div className="pw-enter-left absolute bottom-[5px] left-[20px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={MELCHOR_GRID} palette={MELCHOR_PALETTE} pixelSize={1.04} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[5px] relative">
              <div className="pw-snowman-dance">
                <PixelSprite grid={GASPAR_GRID} palette={GASPAR_PALETTE} pixelSize={1.04} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[20px]">
              <div className="pw-cheer-jump-b relative">
                <PixelSprite grid={BALTASAR_GRID} palette={BALTASAR_PALETTE} pixelSize={1.02} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[6px]" style={{ animationDelay: '170ms' }}>
              <PixelSprite grid={ROYAL_CHEST_GRID} palette={ROYAL_CHEST_PALETTE} pixelSize={0.98} />
            </div>
          </>
        )}

        {/* 1 / 5: Gran Caravana Real de Camellos cruzando la barra */}
        {reyesMode === 1 && (
          <>
            <div className="pw-enter-left absolute bottom-[5px] left-[12px]">
              <div className="pw-reindeer-tb flex items-end gap-1.5">
                <PixelSprite grid={CAMEL_MELCHOR_GRID} palette={CAMEL_MELCHOR_PALETTE} pixelSize={1.14} />
                <PixelSprite grid={CAMEL_BALTASAR_GRID} palette={CAMEL_BALTASAR_PALETTE} pixelSize={1.12} />
              </div>
            </div>
            <div className="pw-enter-top-right absolute -top-[14px] right-[16px]">
              <div className="pw-twinkle">
                <PixelSprite grid={STAR_BELEN_GRID} palette={STAR_BELEN_PALETTE} pixelSize={1.12} />
              </div>
            </div>
            <span className="pw-twinkle absolute top-[-2px] left-[28px] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
            <span
              className="pw-twinkle absolute top-[6px] left-[54%] w-1 h-1 rounded-full bg-[#fff6c2]"
              style={{ animationDelay: '-0.55s' }}
            />
          </>
        )}

        {/* 2 / 6: Reparto real de cofres de oro y regalos entre Melchor, Gaspar y Baltasar */}
        {reyesMode === 2 && (
          <>
            <div className="pw-enter-left absolute bottom-[5px] left-[14px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={MELCHOR_GRID} palette={MELCHOR_PALETTE} pixelSize={1.04} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[5px]">
              <div className="pw-camper-sip-l relative">
                <PixelSprite grid={GASPAR_GRID} palette={GASPAR_PALETTE} pixelSize={1.02} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[14px]">
              <div className="pw-cheer-jump-b relative">
                <PixelSprite grid={BALTASAR_GRID} palette={BALTASAR_PALETTE} pixelSize={1.02} />
              </div>
            </div>
            <div className="pw-gift-toss-tb absolute top-[6px] left-[36px]">
              <PixelSprite grid={ROYAL_CHEST_GRID} palette={ROYAL_CHEST_PALETTE} pixelSize={1.08} />
            </div>
            <div className="pw-gift-toss-tb-alt absolute top-[10px] right-[36px]">
              <PixelSprite grid={GIFT_BOX_GRID} palette={GIFT_RED_PALETTE} pixelSize={1.08} />
            </div>
          </>
        )}

        {/* 3 / 7: Los Tres Reyes celebrando junto a la hoguera cálida navideña */}
        {reyesMode === 3 && (
          <>
            <span
              className="play-winter-glow absolute bottom-[2px] left-1/2 -translate-x-1/2 w-28 h-12 rounded-full blur-md"
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(255, 192, 82, 0.6) 0%, rgba(249, 115, 22, 0.28) 55%, transparent 82%)',
              }}
            />
            <span className="play-winter-spark absolute bottom-[22px] left-[48%] w-1 h-1 rounded-full bg-[#ffd24d]" />
            <span
              className="play-winter-spark absolute bottom-[24px] left-[52%] w-1 h-1 rounded-full bg-[#f9842c]"
              style={{ animationDelay: '-0.6s' }}
            />
            <div className="pw-enter-left absolute bottom-[5px] left-[10px]">
              <div className="pw-camper-sip-l relative">
                <PixelSprite grid={MELCHOR_GRID} palette={MELCHOR_PALETTE} pixelSize={1.04} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[5px] left-[34px]" style={{ animationDelay: '100ms' }}>
              <div className="pw-camper-sip-r relative">
                <PixelSprite grid={GASPAR_GRID} palette={GASPAR_PALETTE} pixelSize={1.02} />
              </div>
            </div>
            <div className="pw-enter-bottom relative mb-[5px] flex flex-col items-center">
              <div className="relative -mb-[2px] flex items-end justify-center">
                <div className="play-winter-flame">
                  <PixelSprite grid={CAMPFIRE_FLAME_GRID} palette={CAMPFIRE_FLAME_PALETTE} pixelSize={1.2} />
                </div>
                <div className="pw-flame-inner absolute bottom-0">
                  <PixelSprite grid={CAMPFIRE_INNER_GRID} palette={CAMPFIRE_INNER_PALETTE} pixelSize={1.05} />
                </div>
              </div>
              <PixelSprite grid={CAMPFIRE_LOGS_GRID} palette={CAMPFIRE_LOGS_PALETTE} pixelSize={1.12} />
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[16px]">
              <div className="pw-camper-sip-r relative">
                <PixelSprite grid={BALTASAR_GRID} palette={BALTASAR_PALETTE} pixelSize={1.02} />
              </div>
            </div>
          </>
        )}
      </div>
    );
  }

  if (season === 'valentine') {
    const valMode = variant % 4;
    return (
      <div
        key={`toolbar-valentine-scene-${variant}`}
        className="pointer-events-none select-none absolute inset-0 overflow-visible z-20 flex items-end justify-center"
        aria-hidden="true"
      >
        <RosePetalDrift count={4} />

        {/* 0: Encuentro romántico con ramo de rosas, pareja, osito y corazón gigante */}
        {valMode === 0 && (
          <>
            <span
              className="play-winter-glow absolute bottom-[2px] left-1/2 -translate-x-1/2 w-28 h-12 rounded-full blur-md"
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(255, 118, 162, 0.56) 0%, rgba(225, 58, 108, 0.24) 55%, transparent 82%)',
              }}
            />
            <div className="pw-enter-top-left absolute -top-[16px] left-1/2 -translate-x-1/2">
              <div className="pw-twinkle">
                <PixelSprite grid={HEART_BIG_GRID} palette={HEART_BIG_PALETTE} pixelSize={1.1} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[5px] left-[6px]" style={{ animationDelay: '140ms' }}>
              <PixelSprite grid={ROSE_BOUQUET_GRID} palette={ROSE_BOUQUET_PALETTE} pixelSize={1.0} />
            </div>
            <div className="pw-enter-left absolute bottom-[5px] left-[22px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={VAL_KID_A_GRID} palette={VAL_KID_A_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[5px] relative">
              <div className="pw-snowman-dance">
                <PixelSprite grid={TEDDY_GRID} palette={TEDDY_PALETTE} pixelSize={1.04} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[22px]">
              <div className="pw-cheer-jump-b relative">
                <PixelSprite grid={VAL_KID_B_GRID} palette={VAL_KID_B_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[7px]" style={{ animationDelay: '170ms' }}>
              <PixelSprite grid={LOVE_LETTER_GRID} palette={LOVE_LETTER_PALETTE} pixelSize={1.0} />
            </div>
          </>
        )}

        {/* 1: Cupido sobrevolando el centro y disparando flechas de amor a cada monigote */}
        {valMode === 1 && (
          <>
            <div className="pw-enter-top-left absolute -top-[26px] left-1/2 -translate-x-1/2">
              <div className="pw-cupid-hover">
                <PixelSprite grid={CUPID_GRID} palette={CUPID_PALETTE} pixelSize={1.14} />
              </div>
            </div>
            {/* Tres flechas lanzadas hacia el trío inferior */}
            <div className="pw-cupid-arrow-t1 absolute -top-[16px] left-[calc(50%+4px)]">
              <PixelSprite grid={LOVE_ARROW_GRID} palette={LOVE_ARROW_PALETTE} pixelSize={0.96} />
            </div>
            <div className="pw-cupid-arrow-t2 absolute -top-[16px] left-[calc(50%+4px)]">
              <PixelSprite grid={LOVE_ARROW_GRID} palette={LOVE_ARROW_PALETTE} pixelSize={0.96} />
            </div>
            <div className="pw-cupid-arrow-t3 absolute -top-[16px] left-[calc(50%+4px)]">
              <PixelSprite grid={LOVE_ARROW_GRID} palette={LOVE_ARROW_PALETTE} pixelSize={0.96} />
            </div>
            <div className="pw-enter-left absolute bottom-[5px] left-[14px]">
              <div className="pw-cheer-jump-a relative">
                <div className="pw-val-struck-1 absolute -top-[10px] left-[4px]">
                  <PixelSprite grid={HEART_GRID} palette={HEART_PALETTE} pixelSize={1.14} />
                </div>
                <PixelSprite grid={VAL_KID_A_GRID} palette={VAL_KID_A_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[5px] relative">
              <div className="pw-snowman-dance relative">
                <div className="pw-val-struck-2 absolute -top-[10px] left-[4px]">
                  <PixelSprite grid={HEART_GRID} palette={HEART_PALETTE} pixelSize={1.14} />
                </div>
                <PixelSprite grid={TEDDY_GRID} palette={TEDDY_PALETTE} pixelSize={1.02} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[14px]">
              <div className="pw-cheer-jump-b relative">
                <div className="pw-val-struck-3 absolute -top-[10px] left-[4px]">
                  <PixelSprite grid={HEART_GRID} palette={HEART_PALETTE} pixelSize={1.14} />
                </div>
                <PixelSprite grid={VAL_KID_B_GRID} palette={VAL_KID_B_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            <span className="pw-twinkle absolute top-[-4px] left-[28px] w-1.5 h-1.5 rounded-full bg-[#ff85a8]" />
            <span
              className="pw-twinkle absolute top-[2px] right-[24px] w-1.5 h-1.5 rounded-full bg-[#fff0f5]"
              style={{ animationDelay: '-1.0s' }}
            />
          </>
        )}

        {/* 2: Intercambio de cartas de amor y rosas de lado a lado */}
        {valMode === 2 && (
          <>
            <div className="pw-enter-left absolute bottom-[5px] left-[16px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={VAL_KID_A_GRID} palette={VAL_KID_A_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[5px]">
              <div className="pw-camper-sip-l relative">
                <PixelSprite grid={TEDDY_GRID} palette={TEDDY_PALETTE} pixelSize={1.02} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[16px]">
              <div className="pw-cheer-jump-b relative">
                <PixelSprite grid={VAL_KID_B_GRID} palette={VAL_KID_B_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-gift-toss-tb absolute top-[6px] left-[36px]">
              <PixelSprite grid={LOVE_LETTER_GRID} palette={LOVE_LETTER_PALETTE} pixelSize={1.12} />
            </div>
            <div className="pw-gift-toss-tb-alt absolute top-[10px] right-[36px]">
              <PixelSprite grid={ROSE_BOUQUET_GRID} palette={ROSE_BOUQUET_PALETTE} pixelSize={1.08} />
            </div>
          </>
        )}

        {/* 3: Serenata musical de San Valentín bajo corazones flotantes */}
        {valMode === 3 && (
          <>
            <div className="pw-enter-left absolute bottom-[5px] left-[16px]">
              <div className="pw-dance-groove-a relative">
                <PixelSprite grid={VAL_KID_A_GRID} palette={VAL_KID_A_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[5px]">
              <div className="pw-snowman-dance relative">
                <PixelSprite grid={TEDDY_GRID} palette={TEDDY_PALETTE} pixelSize={1.04} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[16px]">
              <div className="pw-dance-groove-b relative">
                <PixelSprite grid={VAL_KID_B_GRID} palette={VAL_KID_B_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-note-float absolute top-[-8px] left-[28%]">
              <PixelSprite grid={HEART_GRID} palette={HEART_PALETTE} pixelSize={1.3} />
            </div>
            <div className="pw-note-float absolute top-[-12px] right-[26%]" style={{ animationDelay: '-0.85s' }}>
              <PixelSprite grid={DOUBLE_NOTE_GRID} palette={DOUBLE_NOTE_PALETTE} pixelSize={1.25} />
            </div>
            <span className="pw-twinkle absolute top-[2px] left-[48%] w-1.5 h-1.5 rounded-full bg-[#ff85a8]" />
          </>
        )}
      </div>
    );
  }

  if (season === 'halloween') {
    const hMode = variant % 4;
    return (
      <div
        key={`toolbar-halloween-scene-${variant}`}
        className="pointer-events-none select-none absolute inset-0 overflow-visible z-20 flex items-end justify-center"
        aria-hidden="true"
      >
        <SpookyDrift count={4} />

        {/* 0: Reunión junto a la calabaza brillante, farol, brujita y esqueleto */}
        {hMode === 0 && (
          <>
            <span
              className="play-winter-glow absolute bottom-[2px] left-1/2 -translate-x-1/2 w-28 h-12 rounded-full blur-md"
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(249, 128, 36, 0.56) 0%, rgba(138, 64, 214, 0.24) 55%, transparent 82%)',
              }}
            />
            <div className="pw-enter-top-left absolute -top-[14px] left-1/2 -translate-x-1/2">
              <div className="pw-bird-flutter">
                <PixelSprite grid={BAT_GRID} palette={BAT_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[5px] left-[6px]" style={{ animationDelay: '140ms' }}>
              <PixelSprite grid={LANTERN_GRID} palette={LANTERN_PALETTE} pixelSize={1.04} />
            </div>
            <div className="pw-enter-left absolute bottom-[5px] left-[22px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={WITCH_KID_GRID} palette={WITCH_KID_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[5px] relative">
              <div className="pw-snowman-dance">
                <PixelSprite grid={PUMPKIN_GRID} palette={PUMPKIN_PALETTE} pixelSize={1.12} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[22px]">
              <div className="pw-cheer-jump-b relative">
                <PixelSprite grid={SKELETON_KID_GRID} palette={SKELETON_KID_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[7px]" style={{ animationDelay: '170ms' }}>
              <PixelSprite grid={CANDY_CORN_GRID} palette={CANDY_CORN_PALETTE} pixelSize={1.0} />
            </div>
          </>
        )}

        {/* 1: Vuelo de la brujita en escoba con murciélago cruzando la barra */}
        {hMode === 1 && (
          <>
            <div className="pw-enter-left absolute bottom-[6px] left-[12px]">
              <div className="pw-reindeer-tb flex items-end gap-2">
                <PixelSprite grid={BROOM_WITCH_GRID} palette={BROOM_WITCH_PALETTE} pixelSize={1.18} />
                <PixelSprite grid={BAT_GRID} palette={BAT_PALETTE} pixelSize={1.12} />
              </div>
            </div>
            <span className="pw-twinkle absolute top-[-4px] left-[32px] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
            <span
              className="pw-twinkle absolute top-[4px] left-[58%] w-1 h-1 rounded-full bg-[#c498ff]"
              style={{ animationDelay: '-0.55s' }}
            />
            <span
              className="pw-twinkle absolute top-[2px] right-[24px] w-1.5 h-1.5 rounded-full bg-[#f27824]"
              style={{ animationDelay: '-1.0s' }}
            />
          </>
        )}

        {/* 2: Reparto de caramelos entre brujita, fantasmita y esqueleto */}
        {hMode === 2 && (
          <>
            <div className="pw-enter-left absolute bottom-[5px] left-[16px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={WITCH_KID_GRID} palette={WITCH_KID_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[5px]">
              <div className="pw-camper-sip-l relative">
                <PixelSprite grid={GHOST_GRID} palette={GHOST_PALETTE} pixelSize={1.1} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[16px]">
              <div className="pw-cheer-jump-b relative">
                <PixelSprite grid={SKELETON_KID_GRID} palette={SKELETON_KID_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-gift-toss-tb absolute top-[6px] left-[36px]">
              <PixelSprite grid={CANDY_CORN_GRID} palette={CANDY_CORN_PALETTE} pixelSize={1.15} />
            </div>
            <div className="pw-gift-toss-tb-alt absolute top-[10px] right-[36px]">
              <PixelSprite grid={PUMPKIN_GRID} palette={PUMPKIN_PALETTE} pixelSize={1.0} />
            </div>
          </>
        )}

        {/* 3: Baile de disfraces bajo notas musicales y murciélagos */}
        {hMode === 3 && (
          <>
            <div className="pw-enter-left absolute bottom-[5px] left-[16px]">
              <div className="pw-dance-groove-a relative">
                <PixelSprite grid={GHOST_GRID} palette={GHOST_PALETTE} pixelSize={1.12} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[5px]">
              <div className="pw-snowman-dance relative">
                <PixelSprite grid={PUMPKIN_GRID} palette={PUMPKIN_PALETTE} pixelSize={1.1} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[16px]">
              <div className="pw-dance-groove-b relative">
                <PixelSprite grid={WITCH_KID_GRID} palette={WITCH_KID_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            <div className="pw-note-float absolute top-[-8px] left-[28%]">
              <PixelSprite grid={DOUBLE_NOTE_GRID} palette={DOUBLE_NOTE_PALETTE} pixelSize={1.25} />
            </div>
            <div className="pw-note-float absolute top-[-12px] right-[26%]" style={{ animationDelay: '-0.85s' }}>
              <PixelSprite grid={NOTE_GRID} palette={NOTE_PALETTE} pixelSize={1.22} />
            </div>
            <span className="pw-twinkle absolute top-[2px] left-[48%] w-1.5 h-1.5 rounded-full bg-[#f27824]" />
          </>
        )}
      </div>
    );
  }

  if (season === 'worldcup') {
    const wcMode = variant % 4;
    const kit = getWorldCupKit();
    const strikerGrid = buildWorldCupPlayerGrid(kit, 'striker');
    const teammateGrid = buildWorldCupPlayerGrid(kit, 'headband');
    const fanGrid = buildWorldCupPlayerGrid(kit, 'fan');
    const palA = buildWorldCupPlayerPalette(kit, ['#3a2820', '#634638']);
    const palB = buildWorldCupPlayerPalette(kit, ['#1e222b', '#444b5e']);
    const palFan = buildWorldCupPlayerPalette(kit, ['#c99638', '#9c7120']);
    const flagGrid = WORLD_CUP_FLAG_GRIDS[kit.flagLayout];
    const flagPal = buildWorldCupFlagPalette(kit);

    return (
      <div
        key={`toolbar-worldcup-scene-${variant}`}
        className="pointer-events-none select-none absolute inset-0 overflow-visible z-20 flex items-end justify-center"
        aria-hidden="true"
      >
        <StadiumConfettiDrift count={4} kit={kit} />

        {/* 0: Gran celebración nacional alrededor del trofeo y bandera ondeando */}
        {wcMode === 0 && (
          <>
            <span
              className="play-winter-glow absolute bottom-[2px] left-1/2 -translate-x-1/2 w-28 h-12 rounded-full blur-md"
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(255, 210, 77, 0.56) 0%, rgba(34, 197, 94, 0.24) 55%, transparent 82%)',
              }}
            />
            <div className="pw-enter-top-left absolute -top-[18px] left-1/2 -translate-x-1/2">
              <div className="pw-wc-flag-wave">
                <PixelSprite grid={flagGrid} palette={flagPal} pixelSize={1.12} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[5px] left-[6px]" style={{ animationDelay: '140ms' }}>
              <PixelSprite grid={SOCCER_BALL_GRID} palette={SOCCER_BALL_PALETTE} pixelSize={1.06} />
            </div>
            <div className="pw-enter-left absolute bottom-[5px] left-[22px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={strikerGrid} palette={palA} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[5px] relative">
              <div className="pw-snowman-dance">
                <PixelSprite grid={WORLD_CUP_TROPHY_GRID} palette={WORLD_CUP_TROPHY_PALETTE} pixelSize={1.12} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[22px]">
              <div className="pw-cheer-jump-b relative">
                <PixelSprite grid={teammateGrid} palette={palB} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[7px]" style={{ animationDelay: '170ms' }}>
              <PixelSprite grid={fanGrid} palette={palFan} pixelSize={0.96} />
            </div>
          </>
        )}

        {/* 1: Pases largos cruzando la barra entre compañeros de tu país */}
        {wcMode === 1 && (
          <>
            <div className="pw-enter-left absolute bottom-[5px] left-[14px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={strikerGrid} palette={palA} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[5px]">
              <div className="pw-dance-groove-a relative">
                <PixelSprite grid={fanGrid} palette={palFan} pixelSize={1.0} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[14px]">
              <div className="pw-cheer-jump-b relative">
                <PixelSprite grid={teammateGrid} palette={palB} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-wc-ball-pass-tb absolute bottom-[12px] left-[32px]">
              <PixelSprite grid={SOCCER_BALL_GRID} palette={SOCCER_BALL_PALETTE} pixelSize={1.12} />
            </div>
            <div className="pw-enter-top-right absolute -top-[14px] right-[18px]">
              <div className="pw-wc-flag-wave">
                <PixelSprite grid={flagGrid} palette={flagPal} pixelSize={1.05} />
              </div>
            </div>
          </>
        )}

        {/* 2: Levantando la Copa del Mundo con la bandera de tu región */}
        {wcMode === 2 && (
          <>
            <div className="pw-enter-left absolute bottom-[5px] left-[18px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={strikerGrid} palette={palA} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[6px] flex items-end gap-2">
              <div className="pw-twinkle">
                <PixelSprite grid={WORLD_CUP_TROPHY_GRID} palette={WORLD_CUP_TROPHY_PALETTE} pixelSize={1.14} />
              </div>
              <div className="pw-wc-flag-wave mb-1">
                <PixelSprite grid={flagGrid} palette={flagPal} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[18px]">
              <div className="pw-cheer-jump-b relative">
                <PixelSprite grid={teammateGrid} palette={palB} pixelSize={1.08} />
              </div>
            </div>
            <span className="pw-twinkle absolute top-[-4px] left-[28px] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
            <span
              className="pw-twinkle absolute top-[2px] right-[26px] w-1.5 h-1.5 rounded-full bg-[#4ade80]"
              style={{ animationDelay: '-0.8s' }}
            />
          </>
        )}

        {/* 3: Baile de estadio al ritmo de la música con toques de balón */}
        {wcMode === 3 && (
          <>
            <div className="pw-enter-left absolute bottom-[5px] left-[16px]">
              <div className="pw-dance-groove-a relative">
                <PixelSprite grid={fanGrid} palette={palFan} pixelSize={1.06} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[6px]">
              <div className="pw-wc-ball-juggle relative">
                <PixelSprite grid={SOCCER_BALL_GRID} palette={SOCCER_BALL_PALETTE} pixelSize={1.15} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[16px]">
              <div className="pw-dance-groove-b relative">
                <PixelSprite grid={strikerGrid} palette={palA} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-note-float absolute top-[-8px] left-[28%]">
              <PixelSprite grid={DOUBLE_NOTE_GRID} palette={DOUBLE_NOTE_PALETTE} pixelSize={1.25} />
            </div>
            <div className="pw-note-float absolute top-[-12px] right-[26%]" style={{ animationDelay: '-0.85s' }}>
              <PixelSprite grid={NOTE_GRID} palette={NOTE_PALETTE} pixelSize={1.22} />
            </div>
          </>
        )}
      </div>
    );
  }

  if (season === 'elections') {
    const elMode = variant % 4;
    const region = detectSpainRegion();
    const flagGrid = WORLD_CUP_FLAG_GRIDS[region.flagLayout];
    const flagPal: Record<string, string> = {
      o: '#22252c',
      '1': region.flag[0],
      '2': region.flag[1],
      '3': region.flag[2],
    };

    return (
      <div
        key={`toolbar-elections-scene-${variant}`}
        className="pointer-events-none select-none absolute inset-0 overflow-visible z-20 flex items-end justify-center"
        aria-hidden="true"
      >
        <CivicSparkDrift count={4} />

        {/* 0: Colegio electoral con urna central, bandera autonómica/nacional y ciudadanos votando */}
        {elMode === 0 && (
          <>
            <span
              className="play-winter-glow absolute bottom-[2px] left-1/2 -translate-x-1/2 w-28 h-12 rounded-full blur-md"
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(255, 222, 130, 0.48) 0%, rgba(116, 152, 214, 0.24) 55%, transparent 82%)',
              }}
            />
            <div className="pw-enter-top-left absolute -top-[18px] left-1/2 -translate-x-1/2">
              <div className="pw-wc-flag-wave">
                <PixelSprite grid={flagGrid} palette={flagPal} pixelSize={1.1} />
              </div>
            </div>
            <div className="pw-el-drop-ballot absolute top-[4px] left-1/2 -translate-x-1/2">
              <PixelSprite grid={BALLOT_ENVELOPE_GRID} palette={BALLOT_ENVELOPE_PALETTE} pixelSize={1.06} />
            </div>
            <div className="pw-enter-left absolute bottom-[5px] left-[6px]" style={{ animationDelay: '140ms' }}>
              <PixelSprite grid={BALLOT_CHECK_GRID} palette={BALLOT_CHECK_PALETTE} pixelSize={1.04} />
            </div>
            <div className="pw-enter-left absolute bottom-[5px] left-[22px]">
              <div className="pw-camper-sip-l relative">
                <PixelSprite grid={CIVIC_VOTER_A_GRID} palette={CIVIC_VOTER_A_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[5px] relative">
              <PixelSprite grid={BALLOT_BOX_GRID} palette={BALLOT_BOX_PALETTE} pixelSize={1.16} />
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[22px]">
              <div className="pw-camper-sip-r relative">
                <PixelSprite grid={CIVIC_VOTER_B_GRID} palette={CIVIC_VOTER_B_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[7px]" style={{ animationDelay: '170ms' }}>
              <PixelSprite grid={BALLOT_ENVELOPE_GRID} palette={BALLOT_ENVELOPE_PALETTE} pixelSize={1.04} />
            </div>
          </>
        )}

        {/* 1: Paseo cívico con sobres de votación hacia la urna */}
        {elMode === 1 && (
          <>
            <div className="pw-enter-left absolute bottom-[5px] left-[16px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={CIVIC_VOTER_A_GRID} palette={CIVIC_VOTER_A_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[5px]">
              <PixelSprite grid={BALLOT_BOX_GRID} palette={BALLOT_BOX_PALETTE} pixelSize={1.12} />
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[16px]">
              <div className="pw-cheer-jump-b relative">
                <PixelSprite grid={CIVIC_VOTER_B_GRID} palette={CIVIC_VOTER_B_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            <div className="pw-gift-toss-tb absolute top-[6px] left-[36px]">
              <PixelSprite grid={BALLOT_ENVELOPE_GRID} palette={BALLOT_ENVELOPE_PALETTE} pixelSize={1.08} />
            </div>
            <div className="pw-gift-toss-tb-alt absolute top-[10px] right-[36px]">
              <PixelSprite grid={BALLOT_CHECK_GRID} palette={BALLOT_CHECK_PALETTE} pixelSize={1.08} />
            </div>
          </>
        )}

        {/* 2: Mesa de votación con bandera regional y sobres */}
        {elMode === 2 && (
          <>
            <div className="pw-enter-left absolute bottom-[5px] left-[18px]">
              <div className="pw-camper-sip-l relative">
                <PixelSprite grid={CIVIC_VOTER_A_GRID} palette={CIVIC_VOTER_A_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[6px] flex items-end gap-2">
              <PixelSprite grid={BALLOT_BOX_GRID} palette={BALLOT_BOX_PALETTE} pixelSize={1.14} />
              <div className="pw-wc-flag-wave mb-1">
                <PixelSprite grid={flagGrid} palette={flagPal} pixelSize={1.05} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[18px]">
              <div className="pw-camper-sip-r relative">
                <PixelSprite grid={CIVIC_VOTER_B_GRID} palette={CIVIC_VOTER_B_PALETTE} pixelSize={1.06} />
              </div>
            </div>
          </>
        )}

        {/* 3: Jornada electoral con música tranquila y papeleta */}
        {elMode === 3 && (
          <>
            <div className="pw-enter-left absolute bottom-[5px] left-[16px]">
              <div className="pw-dance-groove-a relative">
                <PixelSprite grid={CIVIC_VOTER_A_GRID} palette={CIVIC_VOTER_A_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[6px]">
              <PixelSprite grid={BALLOT_CHECK_GRID} palette={BALLOT_CHECK_PALETTE} pixelSize={1.14} />
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[16px]">
              <div className="pw-dance-groove-b relative">
                <PixelSprite grid={CIVIC_VOTER_B_GRID} palette={CIVIC_VOTER_B_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            <div className="pw-note-float absolute top-[-8px] left-[28%]">
              <PixelSprite grid={DOUBLE_NOTE_GRID} palette={DOUBLE_NOTE_PALETTE} pixelSize={1.25} />
            </div>
            <div className="pw-note-float absolute top-[-12px] right-[26%]" style={{ animationDelay: '-0.85s' }}>
              <PixelSprite grid={NOTE_GRID} palette={NOTE_PALETTE} pixelSize={1.22} />
            </div>
          </>
        )}
      </div>
    );
  }

  if (season === 'eclipse') {
    const ecMode = variant % 4;
    return (
      <div
        key={`toolbar-eclipse-scene-${variant}`}
        className="pointer-events-none select-none absolute inset-0 overflow-visible z-20 flex items-end justify-center"
        aria-hidden="true"
      >
        <EclipseStarDrift count={4} />

        {/* 0: Observatorio solar con eclipse transitando arriba, telescopio y astrónomos */}
        {ecMode === 0 && (
          <>
            <span
              className="play-winter-glow absolute bottom-[2px] left-1/2 -translate-x-1/2 w-28 h-12 rounded-full blur-md"
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(255, 210, 77, 0.56) 0%, rgba(130, 108, 232, 0.28) 55%, transparent 82%)',
              }}
            />
            <div className="pw-enter-top-left absolute -top-[20px] left-1/2 -translate-x-1/2 w-5 h-5">
              <div className="relative">
                <PixelSprite grid={ECLIPSE_SUN_GRID} palette={ECLIPSE_SUN_PALETTE} pixelSize={1.18} />
                <div className="pw-ec-moon-pass absolute inset-0">
                  <PixelSprite grid={ECLIPSE_MOON_DISC_GRID} palette={ECLIPSE_MOON_DISC_PALETTE} pixelSize={1.18} />
                </div>
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[5px] left-[16px]">
              <div className="pw-camper-sip-l relative">
                <PixelSprite grid={ASTRO_KID_A_GRID} palette={ASTRO_KID_A_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[5px] relative">
              <PixelSprite grid={TELESCOPE_GRID} palette={TELESCOPE_PALETTE} pixelSize={1.14} />
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[16px]">
              <div className="pw-camper-sip-r relative">
                <PixelSprite grid={ASTRO_KID_B_GRID} palette={ASTRO_KID_B_PALETTE} pixelSize={1.08} />
              </div>
            </div>
          </>
        )}

        {/* 1: Gran anillo de diamante brillando sobre la barra */}
        {ecMode === 1 && (
          <>
            <div className="pw-enter-top-right absolute -top-[20px] right-[18px]">
              <div className="pw-ec-corona-glow">
                <PixelSprite grid={ECLIPSE_RING_GRID} palette={ECLIPSE_RING_PALETTE} pixelSize={1.24} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[5px] left-[16px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={ASTRO_KID_A_GRID} palette={ASTRO_KID_A_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[5px]">
              <PixelSprite grid={TELESCOPE_GRID} palette={TELESCOPE_PALETTE} pixelSize={1.1} />
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[16px]">
              <div className="pw-cheer-jump-b relative">
                <PixelSprite grid={ASTRO_KID_B_GRID} palette={ASTRO_KID_B_PALETTE} pixelSize={1.08} />
              </div>
            </div>
          </>
        )}

        {/* 2: Anillo de diamante en el centro y observadores maravillados */}
        {ecMode === 2 && (
          <>
            <div className="pw-enter-left absolute bottom-[5px] left-[18px]">
              <div className="pw-camper-sip-l relative">
                <PixelSprite grid={ASTRO_KID_A_GRID} palette={ASTRO_KID_A_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[6px]">
              <div className="pw-ec-corona-glow">
                <PixelSprite grid={ECLIPSE_RING_GRID} palette={ECLIPSE_RING_PALETTE} pixelSize={1.22} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[18px]">
              <div className="pw-camper-sip-r relative">
                <PixelSprite grid={ASTRO_KID_B_GRID} palette={ASTRO_KID_B_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <span className="pw-twinkle absolute top-[-4px] left-[28px] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
            <span
              className="pw-twinkle absolute top-[2px] right-[26px] w-1.5 h-1.5 rounded-full bg-[#cabaff]"
              style={{ animationDelay: '-0.8s' }}
            />
          </>
        )}

        {/* 3: Serenata bajo el eclipse y notas flotantes */}
        {ecMode === 3 && (
          <>
            <div className="pw-enter-left absolute bottom-[5px] left-[16px]">
              <div className="pw-dance-groove-a relative">
                <PixelSprite grid={ASTRO_KID_A_GRID} palette={ASTRO_KID_A_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[6px]">
              <PixelSprite grid={TELESCOPE_GRID} palette={TELESCOPE_PALETTE} pixelSize={1.12} />
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[16px]">
              <div className="pw-dance-groove-b relative">
                <PixelSprite grid={ASTRO_KID_B_GRID} palette={ASTRO_KID_B_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-note-float absolute top-[-8px] left-[28%]">
              <PixelSprite grid={DOUBLE_NOTE_GRID} palette={DOUBLE_NOTE_PALETTE} pixelSize={1.25} />
            </div>
            <div className="pw-note-float absolute top-[-12px] right-[26%]" style={{ animationDelay: '-0.85s' }}>
              <PixelSprite grid={NOTE_GRID} palette={NOTE_PALETTE} pixelSize={1.22} />
            </div>
          </>
        )}
      </div>
    );
  }

  if (season === 'birthday') {
    const bdMode = variant % 4;
    return (
      <div
        key={`toolbar-birthday-scene-${variant}`}
        className="pointer-events-none select-none absolute inset-0 overflow-visible z-20 flex items-end justify-center"
        aria-hidden="true"
      >
        <BirthdayConfettiDrift count={5} />

        {/* 0: Gran fiesta alrededor de la tarta con globos flotantes */}
        {bdMode === 0 && (
          <>
            <span
              className="play-winter-glow absolute bottom-[2px] left-1/2 -translate-x-1/2 w-24 h-10 rounded-full blur-md"
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(254, 240, 138, 0.52) 0%, rgba(251, 113, 133, 0.28) 58%, transparent 82%)',
              }}
            />
            <div className="pw-enter-top-left absolute -top-[16px] left-[10%]">
              <div className="pw-bday-balloon">
                <PixelSprite grid={BIRTHDAY_BALLOON_GRID} palette={BALLOON_CORAL_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-top-right absolute -top-[18px] right-[10%]">
              <div className="pw-bday-balloon" style={{ animationDelay: '-1.1s' }}>
                <PixelSprite grid={BIRTHDAY_BALLOON_GRID} palette={BALLOON_GOLD_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[5px] left-[18px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={BIRTHDAY_USER_GRID} palette={BIRTHDAY_USER_PALETTE} pixelSize={1.04} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[6px]">
              <div className="pw-bday-candle">
                <PixelSprite grid={BIRTHDAY_CAKE_GRID} palette={BIRTHDAY_CAKE_PALETTE} pixelSize={1.15} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[18px]">
              <div className="pw-cheer-jump-b relative">
                <PixelSprite grid={DJ_KID_A_GRID} palette={DJ_KID_A_PALETTE} pixelSize={1.04} />
              </div>
            </div>
          </>
        )}

        {/* 1: Repartiendo regalos junto al protagonista */}
        {bdMode === 1 && (
          <>
            <div className="pw-enter-top-right absolute -top-[16px] right-[20%]">
              <div className="pw-bday-balloon">
                <PixelSprite grid={BIRTHDAY_BALLOON_GRID} palette={BALLOON_CYAN_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[5px] left-[16px]">
              <div className="pw-dance-groove-a relative">
                <PixelSprite grid={BIRTHDAY_USER_GRID} palette={BIRTHDAY_USER_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[6px] flex items-end gap-2">
              <div className="pw-gift-toss-tb">
                <PixelSprite grid={GIFT_BOX_GRID} palette={GIFT_RED_PALETTE} pixelSize={1.12} />
              </div>
              <div className="pw-gift-toss-tb-alt">
                <PixelSprite grid={GIFT_BOX_GRID} palette={GIFT_GREEN_PALETTE} pixelSize={1.12} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[16px]">
              <div className="pw-dance-groove-b relative">
                <PixelSprite grid={DJ_KID_B_GRID} palette={DJ_KID_B_PALETTE} pixelSize={1.06} />
              </div>
            </div>
          </>
        )}

        {/* 2: El cumpleañero con su tarta y globos festivos */}
        {bdMode === 2 && (
          <>
            <div className="pw-enter-top-left absolute -top-[16px] left-[18%]">
              <div className="pw-bday-balloon">
                <PixelSprite grid={BIRTHDAY_BALLOON_GRID} palette={BALLOON_GOLD_PALETTE} pixelSize={1.1} />
              </div>
            </div>
            <div className="pw-enter-top-right absolute -top-[16px] right-[18%]">
              <div className="pw-bday-balloon" style={{ animationDelay: '-0.9s' }}>
                <PixelSprite grid={BIRTHDAY_BALLOON_GRID} palette={BALLOON_CORAL_PALETTE} pixelSize={1.1} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[5px] left-[22px]">
              <div className="pw-cheer-jump-a relative">
                <PixelSprite grid={BIRTHDAY_USER_GRID} palette={BIRTHDAY_USER_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[6px]">
              <div className="pw-bday-candle">
                <PixelSprite grid={BIRTHDAY_CAKE_GRID} palette={BIRTHDAY_CAKE_PALETTE} pixelSize={1.2} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[24px]">
              <div className="pw-gift-toss">
                <PixelSprite grid={GIFT_BOX_GRID} palette={GIFT_RED_PALETTE} pixelSize={1.15} />
              </div>
            </div>
          </>
        )}

        {/* 3: Serenata de cumpleaños con música y tarta */}
        {bdMode === 3 && (
          <>
            <div className="pw-enter-left absolute bottom-[5px] left-[18px]">
              <div className="pw-dance-groove-a relative">
                <PixelSprite grid={BIRTHDAY_USER_GRID} palette={BIRTHDAY_USER_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            <div className="pw-enter-bottom mb-[6px]">
              <div className="pw-bday-candle">
                <PixelSprite grid={BIRTHDAY_CAKE_GRID} palette={BIRTHDAY_CAKE_PALETTE} pixelSize={1.16} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[5px] right-[18px]">
              <div className="pw-dance-groove-b relative">
                <PixelSprite grid={DJ_KID_B_GRID} palette={DJ_KID_B_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            <div className="pw-note-float absolute top-[-8px] left-[28%]">
              <PixelSprite grid={DOUBLE_NOTE_GRID} palette={DOUBLE_NOTE_PALETTE} pixelSize={1.25} />
            </div>
            <div className="pw-note-float absolute top-[-12px] right-[26%]" style={{ animationDelay: '-0.85s' }}>
              <PixelSprite grid={NOTE_GRID} palette={NOTE_PALETTE} pixelSize={1.22} />
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div
      key={`toolbar-scene-${variant}`}
      className="pointer-events-none select-none absolute inset-0 overflow-visible z-20 flex items-end justify-center"
      aria-hidden="true"
    >
      {/* 0: Campfire & sipping campers + lantern + gift */}
      {variant === 0 && (
        <>
          <SnowDrift count={4} />
          <span
            className="play-winter-glow absolute bottom-[2px] left-1/2 -translate-x-1/2 w-28 h-12 rounded-full blur-md"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(255, 192, 82, 0.6) 0%, rgba(249, 115, 22, 0.28) 55%, transparent 82%)',
            }}
          />
          <span className="play-winter-spark absolute bottom-[22px] left-[48%] w-1 h-1 rounded-full bg-[#ffd24d]" />
          <span
            className="play-winter-spark absolute bottom-[24px] left-[52%] w-1 h-1 rounded-full bg-[#f9842c]"
            style={{ animationDelay: '-0.6s' }}
          />
          <span
            className="play-winter-spark absolute bottom-[20px] left-[46%] w-0.5 h-0.5 rounded-full bg-[#fff6c2]"
            style={{ animationDelay: '-1.15s' }}
          />
          <div className="pw-enter-left absolute bottom-[5px] left-[7px]" style={{ animationDelay: '150ms' }}>
            <PixelSprite grid={LANTERN_GRID} palette={LANTERN_PALETTE} pixelSize={1.1} />
          </div>
          <div className="pw-enter-left absolute bottom-[5px] left-[22px]">
            <div className="pw-camper-sip-l relative">
              <span className="absolute -bottom-0.5 left-0.5 w-3.5 h-1 rounded-full bg-[#689ec4]/40 blur-[1px]" />
              <PixelSprite grid={CAMPER_L_GRID} palette={CAMPER_L_PALETTE} pixelSize={1.1} />
            </div>
          </div>
          <div className="pw-enter-bottom relative mb-[5px] flex flex-col items-center">
            <div className="relative -mb-[2px] flex items-end justify-center">
              <div className="play-winter-flame">
                <PixelSprite grid={CAMPFIRE_FLAME_GRID} palette={CAMPFIRE_FLAME_PALETTE} pixelSize={1.26} />
              </div>
              <div className="pw-flame-inner absolute bottom-0">
                <PixelSprite grid={CAMPFIRE_INNER_GRID} palette={CAMPFIRE_INNER_PALETTE} pixelSize={1.1} />
              </div>
            </div>
            <PixelSprite grid={CAMPFIRE_LOGS_GRID} palette={CAMPFIRE_LOGS_PALETTE} pixelSize={1.18} />
          </div>
          <div className="pw-enter-right absolute bottom-[5px] right-[22px]">
            <div className="pw-camper-sip-r relative">
              <span className="absolute -bottom-0.5 left-0.5 w-3.5 h-1 rounded-full bg-[#689ec4]/40 blur-[1px]" />
              <PixelSprite grid={CAMPER_R_GRID} palette={CAMPER_R_PALETTE} pixelSize={1.1} />
            </div>
          </div>
          <div className="pw-enter-right absolute bottom-[5px] right-[8px]" style={{ animationDelay: '180ms' }}>
            <PixelSprite grid={GIFT_BOX_GRID} palette={GIFT_RED_PALETTE} pixelSize={1.04} />
          </div>
        </>
      )}

      {/* 1: Snow forts snowball volley */}
      {variant === 1 && (
        <>
          <SnowDrift count={4} />
          <div className="pw-enter-left absolute bottom-[5px] left-[11px] flex items-end gap-0.5">
            <div className="pw-throw-l">
              <PixelSprite grid={CAMPER_L_GRID} palette={CAMPER_L_PALETTE} pixelSize={1.06} />
            </div>
            <PixelSprite grid={SNOW_FORT_GRID} palette={SNOW_FORT_PALETTE} pixelSize={1.12} />
          </div>
          <div className="pw-enter-bottom mb-[5px]" style={{ animationDelay: '140ms' }}>
            <PixelSprite grid={SNOW_PILE_GRID} palette={SNOW_PILE_PALETTE} pixelSize={1.06} />
          </div>
          <div className="pw-enter-right absolute bottom-[5px] right-[11px] flex items-end gap-0.5">
            <PixelSprite grid={SNOW_FORT_GRID} palette={SNOW_FORT_PALETTE} pixelSize={1.12} />
            <div className="pw-throw-r">
              <PixelSprite grid={CAMPER_R_GRID} palette={CAMPER_R_PALETTE} pixelSize={1.06} />
            </div>
          </div>
          <div className="pw-snowball-tb-lr absolute top-[4px] left-[36px]">
            <PixelSprite grid={SNOWBALL_GRID} palette={SNOWBALL_PALETTE} pixelSize={1.32} />
          </div>
          <div className="pw-snowball-tb-rl absolute top-[10px] right-[36px]">
            <PixelSprite grid={SNOWBALL_GRID} palette={SNOWBALL_PALETTE} pixelSize={1.28} />
          </div>
          <div className="pw-splat-r absolute top-[16px] right-[30px]">
            <PixelSprite grid={SPLAT_GRID} palette={SPLAT_PALETTE} pixelSize={1.18} />
          </div>
          <div className="pw-splat-l absolute top-[12px] left-[30px]">
            <PixelSprite grid={SPLAT_GRID} palette={SPLAT_PALETTE} pixelSize={1.18} />
          </div>
        </>
      )}

      {/* 2: Builders cheering around dancing snowman */}
      {variant === 2 && (
        <>
          <SnowDrift count={4} />
          <div className="pw-enter-left absolute bottom-[5px] left-[18px]">
            <div className="pw-cheer-jump-a">
              <PixelSprite grid={CAMPER_L_GRID} palette={CAMPER_L_PALETTE} pixelSize={1.1} />
            </div>
          </div>
          <div className="pw-enter-bottom mb-[5px] relative">
            <div className="pw-snowman-dance">
              <PixelSprite grid={SNOWMAN_GRID} palette={SNOWMAN_PALETTE} pixelSize={1.16} />
            </div>
            <div className="pw-bird-flutter absolute -top-[10px] -right-[7px]">
              <PixelSprite grid={BIRD_GRID} palette={BIRD_PALETTE} pixelSize={1.08} />
            </div>
          </div>
          <div className="pw-enter-right absolute bottom-[5px] right-[18px]">
            <div className="pw-cheer-jump-b">
              <PixelSprite grid={CAMPER_R_GRID} palette={CAMPER_R_PALETTE} pixelSize={1.1} />
            </div>
          </div>
          <span className="pw-twinkle absolute top-[-8px] left-[46%] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
        </>
      )}

      {/* 3: Reindeer & sleigh parade */}
      {variant === 3 && (
        <>
          <SnowDrift count={4} />
          <div className="pw-enter-left absolute bottom-[6px] left-[14px]">
            <div className="pw-reindeer-tb flex items-end gap-0.5">
              <PixelSprite grid={SLEIGH_GRID} palette={SLEIGH_PALETTE} pixelSize={1.24} />
              <span className="w-3 h-[1.5px] bg-[#ffd147] mb-2 rounded-full opacity-95 shadow-[0_0_4px_#ffd147]" />
              <PixelSprite grid={REINDEER_GRID} palette={REINDEER_PALETTE} pixelSize={1.24} />
            </div>
          </div>
          <span className="pw-twinkle absolute top-[-2px] left-[28px] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
          <span
            className="pw-twinkle absolute top-[6px] left-[54%] w-1 h-1 rounded-full bg-[#fff6c2]"
            style={{ animationDelay: '-0.55s' }}
          />
          <span
            className="pw-twinkle absolute top-[2px] right-[26px] w-1 h-1 rounded-full bg-[#ff707a]"
            style={{ animationDelay: '-1.05s' }}
          />
        </>
      )}

      {/* 4: Ice skating rink */}
      {variant === 4 && (
        <>
          <SnowDrift count={4} />
          <div className="pw-enter-fade">
            <svg
              viewBox="0 0 130 40"
              width="130"
              height="40"
              className="absolute left-1/2 -translate-x-1/2 bottom-[4px] overflow-visible"
              fill="none"
            >
              <path
                d="M 10 28 C 36 8, 94 34, 120 14"
                stroke="rgba(255,255,255,0.82)"
                strokeWidth="1.2"
                strokeDasharray="3 2"
              />
            </svg>
          </div>
          <div className="pw-enter-left absolute bottom-[5px] left-[16px]">
            <div className="pw-skate-tb-a relative">
              <span className="absolute -bottom-0.5 left-1 w-3.5 h-1 rounded-full bg-[#689ec4]/40 blur-[1px]" />
              <PixelSprite grid={SKATER_A_GRID} palette={SKATER_A_PALETTE} pixelSize={1.12} />
            </div>
          </div>
          <div className="pw-enter-right absolute bottom-[5px] right-[16px]">
            <div className="pw-skate-tb-b relative">
              <span className="absolute -bottom-0.5 left-1 w-3.5 h-1 rounded-full bg-[#689ec4]/40 blur-[1px]" />
              <PixelSprite grid={SKATER_B_GRID} palette={SKATER_B_PALETTE} pixelSize={1.12} />
            </div>
          </div>
          <div className="pw-note-float absolute top-[-8px] left-[40%]">
            <PixelSprite grid={DOUBLE_NOTE_GRID} palette={DOUBLE_NOTE_PALETTE} pixelSize={1.32} />
          </div>
          <div className="pw-note-float absolute top-[-12px] left-[56%]" style={{ animationDelay: '-0.95s' }}>
            <PixelSprite grid={NOTE_GRID} palette={NOTE_PALETTE} pixelSize={1.25} />
          </div>
        </>
      )}

      {/* 5: Penguins & steaming candy-cane cocoa */}
      {variant === 5 && (
        <>
          <SnowDrift count={4} />
          <div className="pw-enter-left absolute bottom-[5px] left-[16px]">
            <div className="pw-penguin-dash-a relative">
              <span className="absolute -bottom-0.5 left-0.5 w-3.5 h-1 rounded-full bg-[#689ec4]/40 blur-[1px]" />
              <PixelSprite grid={PENGUIN_A_GRID} palette={PENGUIN_A_PALETTE} pixelSize={1.14} />
            </div>
          </div>
          <div className="pw-enter-bottom mb-[6px] relative">
            <span className="pw-steam absolute -top-[8px] left-[26%] w-1 h-1 rounded-full bg-white/90" />
            <span
              className="pw-steam absolute -top-[11px] left-[50%] w-1.5 h-1.5 rounded-full bg-white/80"
              style={{ animationDelay: '-0.65s' }}
            />
            <PixelSprite grid={COCOA_MUG_GRID} palette={COCOA_MUG_PALETTE} pixelSize={1.26} />
          </div>
          <div className="pw-enter-right absolute bottom-[5px] right-[16px]">
            <div className="pw-penguin-jump-b relative">
              <span className="absolute -bottom-0.5 left-0.5 w-3.5 h-1 rounded-full bg-[#689ec4]/40 blur-[1px]" />
              <PixelSprite grid={PENGUIN_B_GRID} palette={PENGUIN_B_PALETTE} pixelSize={1.14} />
            </div>
          </div>
          <div className="pw-note-float absolute top-[-10px] left-[32%]">
            <PixelSprite grid={HEART_GRID} palette={HEART_PALETTE} pixelSize={1.3} />
          </div>
        </>
      )}

      {/* 6: Trio dance party with glowing headphones! */}
      {variant === 6 && (
        <>
          <SnowDrift count={4} />
          <div className="pw-enter-left absolute bottom-[5px] left-[16px]">
            <div className="pw-dance-groove-a relative">
              <PixelSprite grid={DJ_KID_A_GRID} palette={DJ_KID_A_PALETTE} pixelSize={1.12} />
            </div>
          </div>
          <div className="pw-enter-bottom mb-[5px]">
            <div className="pw-cheer-jump-a relative">
              <PixelSprite grid={PENGUIN_A_GRID} palette={PENGUIN_A_PALETTE} pixelSize={1.06} />
            </div>
          </div>
          <div className="pw-enter-right absolute bottom-[5px] right-[16px]">
            <div className="pw-dance-groove-b relative">
              <PixelSprite grid={DJ_KID_B_GRID} palette={DJ_KID_B_PALETTE} pixelSize={1.12} />
            </div>
          </div>
          <div className="pw-note-float absolute top-[-8px] left-[28%]">
            <PixelSprite grid={DOUBLE_NOTE_GRID} palette={DOUBLE_NOTE_PALETTE} pixelSize={1.3} />
          </div>
          <div className="pw-note-float absolute top-[-12px] right-[26%]" style={{ animationDelay: '-0.85s' }}>
            <PixelSprite grid={NOTE_GRID} palette={NOTE_PALETTE} pixelSize={1.25} />
          </div>
          <span className="pw-twinkle absolute top-[2px] left-[48%] w-1.5 h-1.5 rounded-full bg-[#6be3ff]" />
        </>
      )}

      {/* 7: Energetic sprint race across the elongated pill! */}
      {variant === 7 && (
        <>
          <SnowDrift count={4} />
          <div className="pw-enter-left absolute bottom-[6px] left-[8px]">
            <div className="pw-sprint-tb-a relative">
              <PixelSprite grid={RUNNER_KID_GRID} palette={RUNNER_KID_PALETTE} pixelSize={1.14} />
            </div>
          </div>
          <div className="pw-enter-left absolute bottom-[7px] left-[32px]" style={{ animationDelay: '180ms' }}>
            <div className="pw-sprint-tb-b relative">
              <PixelSprite grid={RUNNER_KID_GRID} palette={RUNNER_KID_B_PALETTE} pixelSize={1.1} />
            </div>
          </div>
          <span className="play-winter-puff absolute bottom-[9px] left-[24px] w-1.5 h-1.5 rounded-full bg-white/95" />
          <span
            className="play-winter-puff absolute bottom-[12px] left-[54px] w-1 h-1 rounded-full bg-white/90"
            style={{ animationDelay: '-0.45s' }}
          />
          <span
            className="play-winter-puff absolute bottom-[8px] left-[82px] w-1 h-1 rounded-full bg-white/85"
            style={{ animationDelay: '-0.9s' }}
          />
        </>
      )}

      {/* 8: Gift tossing party across the toolbar */}
      {variant === 8 && (
        <>
          <SnowDrift count={4} />
          <div className="pw-enter-left absolute bottom-[5px] left-[18px]">
            <div className="pw-cheer-jump-a relative">
              <PixelSprite grid={CAMPER_L_GRID} palette={CAMPER_L_PALETTE} pixelSize={1.12} />
            </div>
          </div>
          <div className="pw-enter-right absolute bottom-[5px] right-[18px]">
            <div className="pw-cheer-jump-b relative">
              <PixelSprite grid={CAMPER_R_GRID} palette={CAMPER_R_PALETTE} pixelSize={1.12} />
            </div>
          </div>
          <div className="pw-gift-toss-tb absolute top-[8px] left-[38px]">
            <PixelSprite grid={GIFT_BOX_GRID} palette={GIFT_RED_PALETTE} pixelSize={1.16} />
          </div>
          <div className="pw-gift-toss-tb-alt absolute top-[12px] right-[38px]">
            <PixelSprite grid={GIFT_BOX_GRID} palette={GIFT_GREEN_PALETTE} pixelSize={1.1} />
          </div>
          <span className="pw-twinkle absolute top-[-6px] left-[48%] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
        </>
      )}

      {/* 9: Acrobat flip & synchronized snow-party hops! */}
      {variant === 9 && (
        <>
          <SnowDrift count={4} />
          <div className="pw-enter-left absolute bottom-[5px] left-[16px]">
            <div className="pw-flip-hop-a relative">
              <PixelSprite grid={RIDER_A_GRID} palette={RIDER_A_PALETTE} pixelSize={1.0} />
            </div>
          </div>
          <div className="pw-enter-bottom mb-[5px]">
            <div className="pw-cheer-jump-b relative">
              <PixelSprite grid={PENGUIN_B_GRID} palette={PENGUIN_B_PALETTE} pixelSize={1.06} />
            </div>
          </div>
          <div className="pw-enter-right absolute bottom-[5px] right-[16px]">
            <div className="pw-flip-hop-b relative">
              <PixelSprite grid={RIDER_B_GRID} palette={RIDER_B_PALETTE} pixelSize={1.0} />
            </div>
          </div>
          <span className="pw-twinkle absolute top-[-8px] left-[28%] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
          <span
            className="pw-twinkle absolute top-[-12px] left-[50%] w-1.5 h-1.5 rounded-full bg-[#72e0ff]"
            style={{ animationDelay: '-0.4s' }}
          />
          <span
            className="pw-twinkle absolute top-[-6px] right-[26%] w-1.5 h-1.5 rounded-full bg-[#ff6f7d]"
            style={{ animationDelay: '-0.85s' }}
          />
        </>
      )}
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Exclusive Speed Button Winter Animations (3 unique scenes synced to playbackRate!)
// ─────────────────────────────────────────────────────────────────────────────

export const SPEED_SCENE_COUNT = 3;

export type SpeedSceneId = 0 | 1 | 2;

// Exclusive Speed Sprite 0: Winter kid on a crimson retro snow-scooter (17x17)
const SCOOTER_KID_GRID = [
  '.....ooooo.......',
  '....oHHhhHwo.....',
  '...oHWWWWWWwo....',
  '...oHSSSSSSo.....',
  '...oHSsSkSSo..oo.',
  '..rrRoRRRRro.oGGo',
  '.rrr.oTTttTo.oGo.',
  '....oTTttTTwo.o..',
  '.....oTTttToo.o..',
  '......oPPppo..o..',
  '.....obPPpo...o..',
  '....obP..po...o..',
  '..ooBBbbBBboooBo.',
  '.oRRrBBBBBBBBrrRo',
  'oRkRrRoooooooRkRo',
  '.oRrrR.......oRro',
  '..ooo.........oo.',
];

const SCOOTER_KID_PALETTE: Record<string, string> = {
  o: '#26211e',
  H: '#4e5d70',
  h: '#7488a1',
  W: '#f7fafc',
  w: '#d5dde6',
  S: '#f4cbb0',
  s: '#d8a686',
  k: '#1d1f24',
  R: '#e04f42',
  r: '#a62f25',
  T: '#3b9eb5',
  t: '#267285',
  P: '#3c404a',
  b: '#5c3c29',
  B: '#5c6670',
  G: '#ffd24d',
};

// Exclusive Speed Sprite 1: Brass pocket-stopwatch / tempo wheel (13x13)
const STOPWATCH_GRID = [
  '....ooooo....',
  '...oYyyyYo...',
  '..oYYoooYYo..',
  '.oYYoWWWoYYo.',
  'oYYoWWkWWoYYo',
  'oYoWWWkRWWoYo',
  'oYoWWWkWWWwoY',
  'oYoWWWWWWwoYo',
  'oYYoWWwWWoYYo',
  '.oYYoWWWoYYo.',
  '..oYYoooYYo..',
  '...oYyyyYo...',
  '....ooooo....',
];

const STOPWATCH_PALETTE: Record<string, string> = {
  o: '#2e241b',
  Y: '#f2c14e',
  y: '#c48f21',
  W: '#fffdf7',
  w: '#e8e0d0',
  k: '#232830',
  R: '#e04a3f',
};

// Exclusive Speed Sprite 2: Cross-country winter skier with twin poles (18x17)
const SKIER_KID_GRID = [
  '......ooooo.......',
  '.....oTTttTo......',
  '....oTWWWWWTWo....',
  '....oTSSSSSSo.....',
  '....oTSsSkSSo.....',
  '..rrRoRRRRRro.....',
  '.rrr.oAAaaAAo.....',
  '....oAAaZZaAWo.o..',
  '...oWAAaaaAAo.o...',
  '....oAAaaAAo.o....',
  '....oPPppPPoo.....',
  '...obPP..PPbo.....',
  '..oPpo....oPpo....',
  '.oCCCcCCCCcCCCo...',
  'oCCCCcCCCCcCCCCoo.',
  '.oooooooooooooooo.',
  '..................',
];

const SKIER_KID_PALETTE: Record<string, string> = {
  o: '#232429',
  T: '#d95344',
  t: '#a13327',
  W: '#f7fafc',
  S: '#f4cbb0',
  s: '#d8a686',
  k: '#1c1f24',
  R: '#ffd147',
  r: '#c99b1e',
  A: '#3a8c6c',
  a: '#256149',
  Z: '#70c4a3',
  P: '#3c3e48',
  p: '#262830',
  b: '#63412d',
  C: '#63b4e6',
  c: '#3d88ba',
};

/**
 * 3 exclusive miniature winter animations mounted strictly on the Speed SplitButton.
 * Every animation speed scales live with playbackRate (0.75x, 1x, 1.25x, 1.5x, 2x)
 * via CSS custom property `--pw-rate` (GPU compositor only, zero JS loops).
 */
export const SpeedWinterCharacter: React.FC<{
  active: boolean;
  variant?: SpeedSceneId;
  playbackRate: number;
  season?: AppSeason;
}> = ({ active, variant = 0, playbackRate, season = 'christmas' }) => {
  if (!active) return null;
  const safeRate = Math.max(0.25, Math.min(3, playbackRate));

  if (season === 'reyes') {
    return (
      <div
        key={`speed-reyes-scene-${variant}`}
        className="pointer-events-none select-none absolute inset-0 overflow-visible z-20 flex items-end justify-center"
        style={{ ['--pw-rate' as string]: String(safeRate) } as React.CSSProperties}
        aria-hidden="true"
      >
        {/* 0: Rey Baltasar en camello real galopando al ritmo */}
        {variant === 0 && (
          <>
            <div className="pw-enter-left absolute bottom-[3px] left-[6px]">
              <div className="pw-speed-scooter relative">
                <span className="absolute -bottom-0.5 left-1 w-5 h-1 rounded-full bg-[#689ec4]/45 blur-[1px]" />
                <PixelSprite grid={CAMEL_BALTASAR_GRID} palette={CAMEL_BALTASAR_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            <span className="pw-speed-puff absolute bottom-[5px] left-[6px] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
            <span
              className="pw-speed-puff absolute bottom-[9px] left-[18px] w-1 h-1 rounded-full bg-white/90"
              style={{ animationDelay: 'calc(-0.45s / var(--pw-rate, 1))' }}
            />
          </>
        )}

        {/* 1: Rey Gaspar trotando sobre el reloj dorado del tempo */}
        {variant === 1 && (
          <>
            <div className="pw-enter-bottom absolute bottom-[4px] left-[16px]">
              <div className="pw-speed-wheel">
                <PixelSprite grid={STOPWATCH_GRID} palette={STOPWATCH_PALETTE} pixelSize={1.25} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] left-[14px]">
              <div className="pw-speed-jogger">
                <PixelSprite grid={GASPAR_GRID} palette={GASPAR_PALETTE} pixelSize={0.96} />
              </div>
            </div>
            <span className="pw-speed-puff absolute bottom-[8px] right-[20px] w-1 h-1 rounded-full bg-[#ffd24d]" />
            <span
              className="pw-speed-puff absolute top-[-4px] right-[14px] w-1 h-1 rounded-full bg-white"
              style={{ animationDelay: 'calc(-0.55s / var(--pw-rate, 1))' }}
            />
          </>
        )}

        {/* 2: Rey Melchor en camello siguiendo la Estrella de Oriente */}
        {variant === 2 && (
          <>
            <div className="pw-enter-top-right absolute -top-[10px] right-[8px]">
              <div className="pw-twinkle">
                <PixelSprite grid={STAR_BELEN_GRID} palette={STAR_BELEN_PALETTE} pixelSize={0.95} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[4px] left-[6px]">
              <div className="pw-speed-skier relative">
                <span className="absolute -bottom-0.5 left-1 w-5 h-1 rounded-full bg-[#689ec4]/45 blur-[1px]" />
                <PixelSprite grid={CAMEL_MELCHOR_GRID} palette={CAMEL_MELCHOR_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            <span className="pw-speed-puff absolute bottom-[5px] left-[10px] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
            <span
              className="pw-speed-puff absolute bottom-[8px] left-[32px] w-1 h-1 rounded-full bg-white/90"
              style={{ animationDelay: 'calc(-0.5s / var(--pw-rate, 1))' }}
            />
          </>
        )}
      </div>
    );
  }

  if (season === 'valentine') {
    return (
      <div
        key={`speed-valentine-scene-${variant}`}
        className="pointer-events-none select-none absolute inset-0 overflow-visible z-20 flex items-end justify-center"
        style={{ ['--pw-rate' as string]: String(safeRate) } as React.CSSProperties}
        aria-hidden="true"
      >
        {/* 0: Cupido volando a toda velocidad y disparando flechas al ritmo */}
        {variant === 0 && (
          <>
            <div className="pw-enter-left absolute bottom-[4px] left-[8px]">
              <div className="pw-speed-scooter relative">
                <span className="absolute -bottom-0.5 left-1 w-5 h-1 rounded-full bg-[#e05a84]/40 blur-[1px]" />
                <PixelSprite grid={CUPID_GRID} palette={CUPID_PALETTE} pixelSize={1.12} />
              </div>
            </div>
            <div className="pw-cupid-speed-arrow absolute bottom-[10px] left-[24px]">
              <PixelSprite grid={LOVE_ARROW_GRID} palette={LOVE_ARROW_PALETTE} pixelSize={0.95} />
            </div>
            <span className="pw-speed-puff absolute bottom-[6px] left-[6px] w-1.5 h-1.5 rounded-full bg-[#ff85a8]" />
            <span
              className="pw-speed-puff absolute bottom-[10px] left-[18px] w-1 h-1 rounded-full bg-[#ffd24d]"
              style={{ animationDelay: 'calc(-0.45s / var(--pw-rate, 1))' }}
            />
          </>
        )}

        {/* 1: Enamorado/a corriendo al compás sobre el reloj dorado */}
        {variant === 1 && (
          <>
            <div className="pw-enter-bottom absolute bottom-[4px] left-[16px]">
              <div className="pw-speed-wheel">
                <PixelSprite grid={STOPWATCH_GRID} palette={STOPWATCH_PALETTE} pixelSize={1.25} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] left-[14px]">
              <div className="pw-speed-jogger">
                <PixelSprite grid={VAL_KID_A_GRID} palette={VAL_KID_A_PALETTE} pixelSize={1.04} />
              </div>
            </div>
            <span className="pw-speed-puff absolute bottom-[8px] right-[20px] w-1 h-1 rounded-full bg-[#ff85a8]" />
            <span
              className="pw-speed-puff absolute top-[-4px] right-[14px] w-1 h-1 rounded-full bg-[#fff0f5]"
              style={{ animationDelay: 'calc(-0.55s / var(--pw-rate, 1))' }}
            />
          </>
        )}

        {/* 2: Osito enamorado repartiendo cartas de amor al ritmo */}
        {variant === 2 && (
          <>
            <div className="pw-enter-top-right absolute -top-[10px] right-[8px]">
              <div className="pw-twinkle">
                <PixelSprite grid={HEART_BIG_GRID} palette={HEART_BIG_PALETTE} pixelSize={0.96} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[4px] left-[8px]">
              <div className="pw-speed-skier relative">
                <span className="absolute -bottom-0.5 left-1 w-5 h-1 rounded-full bg-[#e05a84]/40 blur-[1px]" />
                <PixelSprite grid={TEDDY_GRID} palette={TEDDY_PALETTE} pixelSize={1.1} />
              </div>
            </div>
            <span className="pw-speed-puff absolute bottom-[5px] left-[10px] w-1.5 h-1.5 rounded-full bg-[#ff85a8]" />
            <span
              className="pw-speed-puff absolute bottom-[8px] left-[32px] w-1 h-1 rounded-full bg-[#ffd24d]"
              style={{ animationDelay: 'calc(-0.5s / var(--pw-rate, 1))' }}
            />
          </>
        )}
      </div>
    );
  }

  if (season === 'halloween') {
    return (
      <div
        key={`speed-halloween-scene-${variant}`}
        className="pointer-events-none select-none absolute inset-0 overflow-visible z-20 flex items-end justify-center"
        style={{ ['--pw-rate' as string]: String(safeRate) } as React.CSSProperties}
        aria-hidden="true"
      >
        {/* 0: Brujita en escoba volando al ritmo */}
        {variant === 0 && (
          <>
            <div className="pw-enter-left absolute bottom-[4px] left-[6px]">
              <div className="pw-speed-scooter relative">
                <span className="absolute -bottom-0.5 left-1 w-5 h-1 rounded-full bg-[#6e3da8]/45 blur-[1px]" />
                <PixelSprite grid={BROOM_WITCH_GRID} palette={BROOM_WITCH_PALETTE} pixelSize={1.1} />
              </div>
            </div>
            <span className="pw-speed-puff absolute bottom-[6px] left-[6px] w-1.5 h-1.5 rounded-full bg-[#f27824]" />
            <span
              className="pw-speed-puff absolute bottom-[10px] left-[18px] w-1 h-1 rounded-full bg-[#c498ff]"
              style={{ animationDelay: 'calc(-0.45s / var(--pw-rate, 1))' }}
            />
          </>
        )}

        {/* 1: Esqueleto corriendo sobre el reloj dorado del tempo */}
        {variant === 1 && (
          <>
            <div className="pw-enter-bottom absolute bottom-[4px] left-[16px]">
              <div className="pw-speed-wheel">
                <PixelSprite grid={STOPWATCH_GRID} palette={STOPWATCH_PALETTE} pixelSize={1.25} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] left-[14px]">
              <div className="pw-speed-jogger">
                <PixelSprite grid={SKELETON_KID_GRID} palette={SKELETON_KID_PALETTE} pixelSize={1.06} />
              </div>
            </div>
            <span className="pw-speed-puff absolute bottom-[8px] right-[20px] w-1 h-1 rounded-full bg-[#f27824]" />
            <span
              className="pw-speed-puff absolute top-[-4px] right-[14px] w-1 h-1 rounded-full bg-[#c498ff]"
              style={{ animationDelay: 'calc(-0.55s / var(--pw-rate, 1))' }}
            />
          </>
        )}

        {/* 2: Fantasmita flotando al compás junto al murciélago */}
        {variant === 2 && (
          <>
            <div className="pw-enter-top-right absolute -top-[10px] right-[8px]">
              <div className="pw-bird-flutter">
                <PixelSprite grid={BAT_GRID} palette={BAT_PALETTE} pixelSize={0.96} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[4px] left-[8px]">
              <div className="pw-speed-skier relative">
                <span className="absolute -bottom-0.5 left-1 w-5 h-1 rounded-full bg-[#8e6bc9]/40 blur-[1px]" />
                <PixelSprite grid={GHOST_GRID} palette={GHOST_PALETTE} pixelSize={1.12} />
              </div>
            </div>
            <span className="pw-speed-puff absolute bottom-[5px] left-[10px] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
            <span
              className="pw-speed-puff absolute bottom-[8px] left-[32px] w-1 h-1 rounded-full bg-[#c498ff]"
              style={{ animationDelay: 'calc(-0.5s / var(--pw-rate, 1))' }}
            />
          </>
        )}
      </div>
    );
  }

  if (season === 'worldcup') {
    const kit = getWorldCupKit();
    const strikerGrid = buildWorldCupPlayerGrid(kit, 'striker');
    const teammateGrid = buildWorldCupPlayerGrid(kit, 'headband');
    const palA = buildWorldCupPlayerPalette(kit, ['#3a2820', '#634638']);
    const palB = buildWorldCupPlayerPalette(kit, ['#1e222b', '#444b5e']);
    const flagGrid = WORLD_CUP_FLAG_GRIDS[kit.flagLayout];
    const flagPal = buildWorldCupFlagPalette(kit);

    return (
      <div
        key={`speed-worldcup-scene-${variant}`}
        className="pointer-events-none select-none absolute inset-0 overflow-visible z-20 flex items-end justify-center"
        style={{ ['--pw-rate' as string]: String(safeRate) } as React.CSSProperties}
        aria-hidden="true"
      >
        {/* 0: Jugador de tu país regateando el balón a toda velocidad al compás */}
        {variant === 0 && (
          <>
            <div className="pw-enter-left absolute bottom-[4px] left-[8px]">
              <div className="pw-speed-skier relative flex items-end gap-1">
                <PixelSprite grid={strikerGrid} palette={palA} pixelSize={1.06} />
                <div className="pw-wc-speed-ball">
                  <PixelSprite grid={SOCCER_BALL_GRID} palette={SOCCER_BALL_PALETTE} pixelSize={1.0} />
                </div>
              </div>
            </div>
            <span className="pw-speed-puff absolute bottom-[6px] left-[6px] w-1.5 h-1.5 rounded-full bg-[#4ade80]" />
            <span
              className="pw-speed-puff absolute bottom-[10px] left-[18px] w-1 h-1 rounded-full bg-[#ffd24d]"
              style={{ animationDelay: 'calc(-0.45s / var(--pw-rate, 1))' }}
            />
          </>
        )}

        {/* 1: Esprintando sobre el reloj del tiempo añadido con la camiseta nacional */}
        {variant === 1 && (
          <>
            <div className="pw-enter-bottom absolute bottom-[4px] left-[16px]">
              <div className="pw-speed-wheel">
                <PixelSprite grid={STOPWATCH_GRID} palette={STOPWATCH_PALETTE} pixelSize={1.25} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] left-[14px]">
              <div className="pw-speed-jogger">
                <PixelSprite grid={teammateGrid} palette={palB} pixelSize={1.04} />
              </div>
            </div>
            <span className="pw-speed-puff absolute bottom-[8px] right-[20px] w-1 h-1 rounded-full bg-[#ffd24d]" />
            <span
              className="pw-speed-puff absolute top-[-4px] right-[14px] w-1 h-1 rounded-full bg-[#4ade80]"
              style={{ animationDelay: 'calc(-0.55s / var(--pw-rate, 1))' }}
            />
          </>
        )}

        {/* 2: Carrera hacia el trofeo ondeando la bandera de tu país */}
        {variant === 2 && (
          <>
            <div className="pw-enter-top-right absolute -top-[10px] right-[8px]">
              <div className="pw-twinkle">
                <PixelSprite grid={WORLD_CUP_TROPHY_GRID} palette={WORLD_CUP_TROPHY_PALETTE} pixelSize={0.96} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[4px] left-[8px]">
              <div className="pw-speed-scooter relative flex items-end gap-0.5">
                <PixelSprite grid={strikerGrid} palette={palA} pixelSize={1.04} />
                <div className="pw-wc-flag-wave mb-1">
                  <PixelSprite grid={flagGrid} palette={flagPal} pixelSize={0.92} />
                </div>
              </div>
            </div>
            <span className="pw-speed-puff absolute bottom-[5px] left-[10px] w-1.5 h-1.5 rounded-full bg-[#4ade80]" />
            <span
              className="pw-speed-puff absolute bottom-[8px] left-[32px] w-1 h-1 rounded-full bg-[#ffd24d]"
              style={{ animationDelay: 'calc(-0.5s / var(--pw-rate, 1))' }}
            />
          </>
        )}
      </div>
    );
  }

  if (season === 'elections') {
    const region = detectSpainRegion();
    const flagGrid = WORLD_CUP_FLAG_GRIDS[region.flagLayout];
    const flagPal: Record<string, string> = {
      o: '#22252c',
      '1': region.flag[0],
      '2': region.flag[1],
      '3': region.flag[2],
    };

    return (
      <div
        key={`speed-elections-scene-${variant}`}
        className="pointer-events-none select-none absolute inset-0 overflow-visible z-20 flex items-end justify-center"
        style={{ ['--pw-rate' as string]: String(safeRate) } as React.CSSProperties}
        aria-hidden="true"
      >
        {/* 0: Ciudadano llevando su sobre hacia la urna al ritmo */}
        {variant === 0 && (
          <>
            <div className="pw-enter-left absolute bottom-[4px] left-[8px]">
              <div className="pw-speed-skier relative flex items-end gap-1">
                <PixelSprite grid={CIVIC_VOTER_A_GRID} palette={CIVIC_VOTER_A_PALETTE} pixelSize={1.04} />
                <PixelSprite grid={BALLOT_ENVELOPE_GRID} palette={BALLOT_ENVELOPE_PALETTE} pixelSize={0.96} />
              </div>
            </div>
            <span className="pw-speed-puff absolute bottom-[6px] left-[6px] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
            <span
              className="pw-speed-puff absolute bottom-[10px] left-[18px] w-1 h-1 rounded-full bg-[#dce8fa]"
              style={{ animationDelay: 'calc(-0.45s / var(--pw-rate, 1))' }}
            />
          </>
        )}

        {/* 1: Esprintando sobre el reloj antes del cierre de las urnas */}
        {variant === 1 && (
          <>
            <div className="pw-enter-bottom absolute bottom-[4px] left-[16px]">
              <div className="pw-speed-wheel">
                <PixelSprite grid={STOPWATCH_GRID} palette={STOPWATCH_PALETTE} pixelSize={1.25} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] left-[14px]">
              <div className="pw-speed-jogger">
                <PixelSprite grid={CIVIC_VOTER_B_GRID} palette={CIVIC_VOTER_B_PALETTE} pixelSize={1.04} />
              </div>
            </div>
            <span className="pw-speed-puff absolute bottom-[8px] right-[20px] w-1 h-1 rounded-full bg-[#ffd24d]" />
            <span
              className="pw-speed-puff absolute top-[-4px] right-[14px] w-1 h-1 rounded-full bg-white"
              style={{ animationDelay: 'calc(-0.55s / var(--pw-rate, 1))' }}
            />
          </>
        )}

        {/* 2: Hacia la urna electoral bajo la bandera de la región */}
        {variant === 2 && (
          <>
            <div className="pw-enter-top-right absolute -top-[10px] right-[8px]">
              <div className="pw-wc-flag-wave">
                <PixelSprite grid={flagGrid} palette={flagPal} pixelSize={0.92} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[4px] left-[8px]">
              <div className="pw-speed-scooter relative flex items-end gap-1">
                <PixelSprite grid={CIVIC_VOTER_A_GRID} palette={CIVIC_VOTER_A_PALETTE} pixelSize={1.02} />
                <PixelSprite grid={BALLOT_BOX_GRID} palette={BALLOT_BOX_PALETTE} pixelSize={0.92} />
              </div>
            </div>
            <span className="pw-speed-puff absolute bottom-[5px] left-[10px] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
            <span
              className="pw-speed-puff absolute bottom-[8px] left-[32px] w-1 h-1 rounded-full bg-[#dce8fa]"
              style={{ animationDelay: 'calc(-0.5s / var(--pw-rate, 1))' }}
            />
          </>
        )}
      </div>
    );
  }

  if (season === 'eclipse') {
    return (
      <div
        key={`speed-eclipse-scene-${variant}`}
        className="pointer-events-none select-none absolute inset-0 overflow-visible z-20 flex items-end justify-center"
        style={{ ['--pw-rate' as string]: String(safeRate) } as React.CSSProperties}
        aria-hidden="true"
      >
        {/* 0: Astrónomo corriendo con sus gafas de eclipse al ritmo */}
        {variant === 0 && (
          <>
            <div className="pw-enter-left absolute bottom-[4px] left-[8px]">
              <div className="pw-speed-skier relative">
                <PixelSprite grid={ASTRO_KID_A_GRID} palette={ASTRO_KID_A_PALETTE} pixelSize={1.08} />
              </div>
            </div>
            <span className="pw-speed-puff absolute bottom-[6px] left-[6px] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
            <span
              className="pw-speed-puff absolute bottom-[10px] left-[18px] w-1 h-1 rounded-full bg-[#cabaff]"
              style={{ animationDelay: 'calc(-0.45s / var(--pw-rate, 1))' }}
            />
          </>
        )}

        {/* 1: Cronometrando la totalidad sobre el reloj dorado */}
        {variant === 1 && (
          <>
            <div className="pw-enter-bottom absolute bottom-[4px] left-[16px]">
              <div className="pw-speed-wheel">
                <PixelSprite grid={STOPWATCH_GRID} palette={STOPWATCH_PALETTE} pixelSize={1.25} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] left-[14px]">
              <div className="pw-speed-jogger">
                <PixelSprite grid={ASTRO_KID_B_GRID} palette={ASTRO_KID_B_PALETTE} pixelSize={1.04} />
              </div>
            </div>
            <span className="pw-speed-puff absolute bottom-[8px] right-[20px] w-1 h-1 rounded-full bg-[#ffd24d]" />
            <span
              className="pw-speed-puff absolute top-[-4px] right-[14px] w-1 h-1 rounded-full bg-[#cabaff]"
              style={{ animationDelay: 'calc(-0.55s / var(--pw-rate, 1))' }}
            />
          </>
        )}

        {/* 2: Corriendo con el telescopio bajo la corona solar */}
        {variant === 2 && (
          <>
            <div className="pw-enter-top-right absolute -top-[12px] right-[8px]">
              <div className="pw-ec-corona-glow">
                <PixelSprite grid={ECLIPSE_RING_GRID} palette={ECLIPSE_RING_PALETTE} pixelSize={0.96} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[4px] left-[8px]">
              <div className="pw-speed-scooter relative flex items-end gap-1">
                <PixelSprite grid={ASTRO_KID_A_GRID} palette={ASTRO_KID_A_PALETTE} pixelSize={1.02} />
                <PixelSprite grid={TELESCOPE_GRID} palette={TELESCOPE_PALETTE} pixelSize={0.92} />
              </div>
            </div>
            <span className="pw-speed-puff absolute bottom-[5px] left-[10px] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
            <span
              className="pw-speed-puff absolute bottom-[8px] left-[32px] w-1 h-1 rounded-full bg-[#cabaff]"
              style={{ animationDelay: 'calc(-0.5s / var(--pw-rate, 1))' }}
            />
          </>
        )}
      </div>
    );
  }

  if (season === 'birthday') {
    return (
      <div
        key={`speed-birthday-scene-${variant}`}
        className="pointer-events-none select-none absolute inset-0 overflow-visible z-20 flex items-end justify-center"
        style={{ ['--pw-rate' as string]: String(safeRate) } as React.CSSProperties}
        aria-hidden="true"
      >
        {/* 0: El protagonista corriendo con su globo de cumpleaños */}
        {variant === 0 && (
          <>
            <div className="pw-enter-top-right absolute -top-[16px] right-[8px]">
              <div className="pw-bday-balloon">
                <PixelSprite grid={BIRTHDAY_BALLOON_GRID} palette={BALLOON_CORAL_PALETTE} pixelSize={1.04} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[4px] left-[8px]">
              <div className="pw-speed-skier relative">
                <PixelSprite grid={BIRTHDAY_USER_GRID} palette={BIRTHDAY_USER_PALETTE} pixelSize={1.02} />
              </div>
            </div>
            <span className="pw-speed-puff absolute bottom-[6px] left-[6px] w-1.5 h-1.5 rounded-full bg-[#fde047]" />
            <span
              className="pw-speed-puff absolute bottom-[10px] left-[18px] w-1 h-1 rounded-full bg-[#fb7185]"
              style={{ animationDelay: 'calc(-0.45s / var(--pw-rate, 1))' }}
            />
          </>
        )}

        {/* 1: Corriendo al ritmo sobre el cronómetro dorado */}
        {variant === 1 && (
          <>
            <div className="pw-enter-bottom absolute bottom-[4px] left-[16px]">
              <div className="pw-speed-wheel">
                <PixelSprite grid={STOPWATCH_GRID} palette={STOPWATCH_PALETTE} pixelSize={1.25} />
              </div>
            </div>
            <div className="pw-enter-right absolute bottom-[12px] left-[12px]">
              <div className="pw-speed-jogger">
                <PixelSprite grid={BIRTHDAY_USER_GRID} palette={BIRTHDAY_USER_PALETTE} pixelSize={0.98} />
              </div>
            </div>
            <span className="pw-speed-puff absolute bottom-[8px] right-[20px] w-1 h-1 rounded-full bg-[#fde047]" />
            <span
              className="pw-speed-puff absolute top-[-4px] right-[14px] w-1 h-1 rounded-full bg-[#7dd3fc]"
              style={{ animationDelay: 'calc(-0.55s / var(--pw-rate, 1))' }}
            />
          </>
        )}

        {/* 2: Yendo rápido hacia la tarta con globo dorado */}
        {variant === 2 && (
          <>
            <div className="pw-enter-top-right absolute -top-[16px] right-[6px]">
              <div className="pw-bday-balloon">
                <PixelSprite grid={BIRTHDAY_BALLOON_GRID} palette={BALLOON_GOLD_PALETTE} pixelSize={1.0} />
              </div>
            </div>
            <div className="pw-enter-left absolute bottom-[4px] left-[6px]">
              <div className="pw-speed-scooter relative flex items-end gap-1">
                <PixelSprite grid={BIRTHDAY_USER_GRID} palette={BIRTHDAY_USER_PALETTE} pixelSize={0.96} />
                <PixelSprite grid={BIRTHDAY_CAKE_GRID} palette={BIRTHDAY_CAKE_PALETTE} pixelSize={1.02} />
              </div>
            </div>
            <span className="pw-speed-puff absolute bottom-[5px] left-[10px] w-1.5 h-1.5 rounded-full bg-[#fde047]" />
            <span
              className="pw-speed-puff absolute bottom-[8px] left-[32px] w-1 h-1 rounded-full bg-[#fb7185]"
              style={{ animationDelay: 'calc(-0.5s / var(--pw-rate, 1))' }}
            />
          </>
        )}
      </div>
    );
  }

  return (
    <div
      key={`speed-scene-${variant}`}
      className="pointer-events-none select-none absolute inset-0 overflow-visible z-20 flex items-end justify-center"
      style={{ ['--pw-rate' as string]: String(safeRate) } as React.CSSProperties}
      aria-hidden="true"
    >
      {/* 0: Retro snow-scooter zooming along the speed pill */}
      {variant === 0 && (
        <>
          <div className="pw-enter-left absolute bottom-[3px] left-[8px]">
            <div className="pw-speed-scooter relative">
              <span className="absolute -bottom-0.5 left-1 w-5 h-1 rounded-full bg-[#689ec4]/45 blur-[1px]" />
              <PixelSprite grid={SCOOTER_KID_GRID} palette={SCOOTER_KID_PALETTE} pixelSize={1.14} />
            </div>
          </div>
          <span className="pw-speed-puff absolute bottom-[5px] left-[6px] w-1.5 h-1.5 rounded-full bg-white/95" />
          <span
            className="pw-speed-puff absolute bottom-[9px] left-[18px] w-1 h-1 rounded-full bg-white/85"
            style={{ animationDelay: 'calc(-0.45s / var(--pw-rate, 1))' }}
          />
          {safeRate >= 1.5 && (
            <span className="pw-twinkle absolute top-[-6px] right-[12px] w-1.5 h-1.5 rounded-full bg-[#ffd24d]" />
          )}
        </>
      )}

      {/* 1: Tempo runner jogging over a gleaming brass stopwatch wheel */}
      {variant === 1 && (
        <>
          <div className="pw-enter-bottom absolute bottom-[4px] left-[16px]">
            <div className="pw-speed-wheel">
              <PixelSprite grid={STOPWATCH_GRID} palette={STOPWATCH_PALETTE} pixelSize={1.25} />
            </div>
          </div>
          <div className="pw-enter-right absolute bottom-[12px] left-[14px]">
            <div className="pw-speed-jogger">
              <PixelSprite grid={RUNNER_KID_GRID} palette={RUNNER_KID_PALETTE} pixelSize={1.06} />
            </div>
          </div>
          <span className="pw-speed-puff absolute bottom-[8px] right-[20px] w-1 h-1 rounded-full bg-[#ffd24d]" />
          <span
            className="pw-speed-puff absolute top-[-4px] right-[14px] w-1 h-1 rounded-full bg-white"
            style={{ animationDelay: 'calc(-0.55s / var(--pw-rate, 1))' }}
          />
        </>
      )}

      {/* 2: Rhythmic cross-country skier striding right on beat with playbackRate */}
      {variant === 2 && (
        <>
          <div className="pw-enter-fade">
            <svg
              viewBox="0 0 88 20"
              width="88"
              height="20"
              className="absolute left-1/2 -translate-x-1/2 bottom-[2px] overflow-visible"
              fill="none"
            >
              <path
                d="M 4 14 L 84 14"
                stroke="rgba(255,255,255,0.85)"
                strokeWidth="1.2"
                strokeDasharray="3 2"
              />
            </svg>
          </div>
          <div className="pw-enter-left absolute bottom-[4px] left-[6px]">
            <div className="pw-speed-skier relative">
              <span className="absolute -bottom-0.5 left-1 w-5 h-1 rounded-full bg-[#689ec4]/45 blur-[1px]" />
              <PixelSprite grid={SKIER_KID_GRID} palette={SKIER_KID_PALETTE} pixelSize={1.14} />
            </div>
          </div>
          <span className="pw-speed-puff absolute bottom-[5px] left-[10px] w-1.5 h-1.5 rounded-full bg-white/95" />
          <span
            className="pw-speed-puff absolute bottom-[8px] left-[32px] w-1 h-1 rounded-full bg-[#bfe8ff]"
            style={{ animationDelay: 'calc(-0.5s / var(--pw-rate, 1))' }}
          />
        </>
      )}
    </div>
  );
};

