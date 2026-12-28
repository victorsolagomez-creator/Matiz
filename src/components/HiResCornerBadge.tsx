import React, { useEffect, useState } from 'react';
import { PixelSprite } from './PlayWinterCharacters';

// Exact same Scale2x + 3D isometric shaded pixel-art character engine as PlayWinterCharacters
const HIRES_CLINGER_GRID = [
  '.oo..........oo.',
  'oWWo..oooo..oWWo',
  'oWwo.oHHhho.owWo',
  '.oBo.oHhhHo.oBo.',
  '.oBBooWWWWooBBo.',
  '.oBooSSSSSSooBo.',
  '.oBooSkSSkSooBo.',
  '..oooSmSSmSooo..',
  '....oRRRRRro....',
  '....oBBbbBBo....',
  '....oBBZZBBo....',
  '....oBBbbBBo....',
  '....oPPppPPo....',
  '...oPPo..oPPo...',
  '..obPPo..oPPbo..',
  '..obbo....obbo..',
  '..ooo......ooo..',
];

// Pose 2 (16x17): One hand slips off first and legs kick out as grip fails
const HIRES_SLIP_GRID = [
  '.............oo.',
  '......oooo..oWWo',
  '.....oHHhho.owWo',
  '.oo..oHhhHo.oBo.',
  'oWWo.oWWWWooBBo.',
  'oWwooSSSSSSooBo.',
  '.oBooSkSSkSooBo.',
  '..oooSmSSmSooo..',
  '....oRRRRRro....',
  '....oBBbbBBo....',
  '....oBBZZBBo....',
  '....oBBbbBBo....',
  '....oPPppPPo....',
  '..oPPo....oPPo..',
  '.obPPo.....oPbo.',
  '.obbo.......obbo',
  '.ooo.........ooo',
];

const HIRES_CLINGER_PALETTES: Array<Record<string, string>> = [
  // Olive coat & red scarf kid
  {
    o: '#29231f',
    H: '#58606d',
    h: '#808a99',
    W: '#f7fafc',
    w: '#d5dde6',
    S: '#f4cbb0',
    m: '#e89b8d',
    k: '#1f2328',
    R: '#db5244',
    r: '#a33226',
    B: '#6b776e',
    b: '#4c574f',
    Z: '#93a196',
    P: '#3d4048',
    p: '#2a2d33',
  },
  // Teal sweater & coral beanie kid
  {
    o: '#262024',
    H: '#e0584c',
    h: '#ff8a7a',
    W: '#f7f3eb',
    w: '#d5dde6',
    S: '#f4cbb0',
    m: '#e89b8d',
    k: '#1d1f24',
    R: '#f2c14e',
    r: '#c29224',
    B: '#3ea4ba',
    b: '#287285',
    Z: '#7ad8ed',
    P: '#3a4252',
    p: '#262c38',
  },
  // Amber parka & blue scarf kid
  {
    o: '#29231f',
    H: '#875c40',
    h: '#b07e5b',
    W: '#f4ebdc',
    w: '#d8ceb8',
    S: '#f4cbb0',
    m: '#e89b8d',
    k: '#1f1c1a',
    R: '#4d7391',
    r: '#36546c',
    B: '#e3ad49',
    b: '#bd8726',
    Z: '#f5ce73',
    P: '#433831',
    p: '#2e2621',
  },
];

const CAMEO_DURATION_MS = 5600;
const REPEAT_CAMEO_INTERVAL_MS = 24000;

export const HiResCornerBadge: React.FC<{ active: boolean; idle: boolean }> = ({
  active,
  idle,
}) => {
  const [cameoId, setCameoId] = useState(0);
  const [charIdx, setCharIdx] = useState(0);

  useEffect(() => {
    if (!active || !idle) {
      setCameoId(0);
      return;
    }

    let repeatTimer: number | null = null;
    let clearTimer: number | null = null;

    const triggerCameo = () => {
      setCharIdx((c) => (c + 1 + Math.floor(Math.random() * 2)) % HIRES_CLINGER_PALETTES.length);
      setCameoId((id) => id + 1);
      if (clearTimer !== null) window.clearTimeout(clearTimer);
      clearTimer = window.setTimeout(() => {
        setCameoId(0);
      }, CAMEO_DURATION_MS + 150);
    };

    triggerCameo();
    repeatTimer = window.setInterval(triggerCameo, REPEAT_CAMEO_INTERVAL_MS);

    return () => {
      if (repeatTimer !== null) window.clearInterval(repeatTimer);
      if (clearTimer !== null) window.clearTimeout(clearTimer);
    };
  }, [active, idle]);

  if (!active) return null;

  const palette = HIRES_CLINGER_PALETTES[charIdx % HIRES_CLINGER_PALETTES.length];

  return (
    <div
      className="pointer-events-none select-none absolute bottom-3 right-3 z-30 overflow-visible"
      aria-label="Audio de alta resolución"
    >
      <div
        key={`badge-${cameoId}`}
        className={`relative ${cameoId > 0 ? 'hires-badge-wobble' : ''}`}
      >
        <img
          src="/assets/aistudio/logo-hi-res-audio_13661d74_13661d74.png"
          alt="Hi-Res Audio"
          draggable={false}
          className="w-9 h-9 sm:w-10 sm:h-10 rounded-[3.8px] shadow-md block"
        />

        {cameoId > 0 && (
          <>
            {/* Crisp grip sparks when mittens catch the bottom edge */}
            <span className="hires-grip-spark-l absolute bottom-[-1px] left-[7px] w-1 h-1 bg-[#fde047]" />
            <span className="hires-grip-spark-r absolute bottom-[-1px] right-[7px] w-1 h-1 bg-white" />

            <div className="pointer-events-none select-none absolute left-1/2 -translate-x-1/2 top-[30px] sm:top-[34px] z-10">
              <div className="hires-clinger-fall relative">
                <div className="hires-pose-cling">
                  <PixelSprite grid={HIRES_CLINGER_GRID} palette={palette} pixelSize={1.2} />
                </div>
                <div className="hires-pose-slip absolute inset-0">
                  <PixelSprite grid={HIRES_SLIP_GRID} palette={palette} pixelSize={1.2} />
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
