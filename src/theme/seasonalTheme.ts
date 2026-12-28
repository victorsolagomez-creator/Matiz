import { useEffect, useState } from 'react';
import { buildOfficialScheme, type OfficialM3Colors } from './hctEngine';
import { isSpainElectionActive } from './spainElections';

export type AppSeason =
  | 'normal'
  | 'christmas'
  | 'newyear'
  | 'halloween'
  | 'reyes'
  | 'valentine'
  | 'worldcup'
  | 'elections'
  | 'eclipse'
  | 'birthday';

// NASA Five Millennium Catalog of Solar Eclipses (Total, Annular & Hybrid, 2026–2039)
const SOLAR_ECLIPSE_DATES = new Set<string>([
  '2026-02-17',
  '2026-08-12',
  '2027-02-06',
  '2027-08-02',
  '2028-01-26',
  '2028-07-22',
  '2030-06-01',
  '2030-11-25',
  '2031-05-21',
  '2031-11-14',
  '2032-05-09',
  '2033-03-30',
  '2034-03-20',
  '2034-09-12',
  '2035-03-09',
  '2037-07-13',
  '2038-01-05',
  '2038-07-02',
  '2038-12-26',
  '2039-06-21',
  '2039-12-15',
]);

function isEclipseActive(year: number, month: number, day: number): boolean {
  const key = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return SOLAR_ECLIPSE_DATES.has(key);
}

const WORLD_CUP_WINDOWS: Record<number, { startMmDd: number; endMmDd: number }> = {
  2026: { startMmDd: 611, endMmDd: 719 }, // June 11 – July 19, 2026
  2030: { startMmDd: 608, endMmDd: 721 }, // June 8 – July 21, 2030
};

function isWorldCupActive(year: number, month: number, day: number): boolean {
  const mmdd = month * 100 + day;
  const known = WORLD_CUP_WINDOWS[year];
  if (known) {
    return mmdd >= known.startMmDd && mmdd <= known.endMmDd;
  }
  // Future 4-year FIFA World Cup cycles (2034, 2038, 2042, ...)
  if (year >= 2034 && (year - 2026) % 4 === 0) {
    return mmdd >= 611 && mmdd <= 719;
  }
  return false;
}

/**
 * Automatically detects the active seasonal theme from the device's local date:
 * - Christmas (Navidad): December 20 – December 29 (inclusive)
 * - New Year (Año Nuevo): December 30 – January 2 (inclusive)
 * - Epiphany (Reyes Magos): January 6 only
 * - Valentine's Day (San Valentín): February 12 – February 15 (inclusive)
 * - FIFA World Cup (Mundial de Fútbol): Start date – Final date every 4 years
 * - Halloween: October 30 – November 1 (inclusive)
 * - Normal: all other dates
 */
export function detectSeason(date: Date = new Date()): AppSeason {
  const year = date.getFullYear();
  const month = date.getMonth() + 1; // 1..12
  const day = date.getDate(); // 1..31

  if (month === 12 && day >= 20 && day <= 29) {
    return 'christmas';
  }
  if ((month === 12 && day >= 30) || (month === 1 && day <= 2)) {
    return 'newyear';
  }
  if (month === 1 && day === 6) {
    return 'reyes';
  }
  if (month === 2 && day >= 12 && day <= 15) {
    return 'valentine';
  }
  if (isEclipseActive(year, month, day)) {
    return 'eclipse';
  }
  if (isWorldCupActive(year, month, day)) {
    return 'worldcup';
  }
  if (isSpainElectionActive(date)) {
    return 'elections';
  }
  if (month === 9 && day === 30) {
    return 'birthday';
  }
  if ((month === 10 && day >= 30) || (month === 11 && day === 1)) {
    return 'halloween';
  }
  return 'normal';
}

function msUntilNextMidnight(now: Date = new Date()): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
  return Math.max(60_000, next.getTime() - now.getTime());
}

/**
 * React hook returning the active seasonal mode and updating automatically at local midnight.
 */
export function useAutoSeason(): AppSeason {
  const [season, setSeason] = useState<AppSeason>(() => detectSeason());

  useEffect(() => {
    let timerId = 0;
    const schedule = () => {
      timerId = window.setTimeout(() => {
        setSeason(detectSeason());
        schedule();
      }, msUntilNextMidnight());
    };
    schedule();
    return () => window.clearTimeout(timerId);
  }, []);

  return season;
}

/**
 * Builds a pure, single-seed official Material 3 Expressive (2025 Spec) HCT color scheme
 * generated solely by @material/material-color-utilities with zero manual token overrides.
 */
export function buildSeasonalColors(
  season: AppSeason,
  trackSeedHex: string,
  isDark: boolean
): OfficialM3Colors {
  if (season === 'christmas' || season === 'reyes') {
    return buildOfficialScheme('#1F6346', isDark, 'expressive', 0).colors;
  }

  if (season === 'worldcup') {
    return buildOfficialScheme('#157A3D', isDark, 'expressive', 0).colors;
  }

  if (season === 'elections') {
    return buildOfficialScheme('#3B557A', isDark, 'expressive', 0).colors;
  }

  if (season === 'eclipse') {
    return buildOfficialScheme('#4E3B96', isDark, 'expressive', 0).colors;
  }

  if (season === 'valentine') {
    return buildOfficialScheme('#C9335E', isDark, 'expressive', 0).colors;
  }

  if (season === 'newyear') {
    return buildOfficialScheme('#C99A18', isDark, 'expressive', 0).colors;
  }

  if (season === 'halloween') {
    return buildOfficialScheme('#D96518', isDark, 'expressive', 0).colors;
  }

  if (season === 'birthday') {
    return buildOfficialScheme('#1B6CE8', isDark, 'expressive', 0).colors;
  }

  return buildOfficialScheme(trackSeedHex, isDark, 'content', 0).colors;
}

/**
 * Official Material 3 Expressive morphing shape sequences per season
 * (every ID belongs strictly to the official 35-shape M3E library).
 */
export const SEASON_MORPH_SEQUENCES: Record<AppSeason, string[]> = {
  normal: ['soft_burst', 'cookie_9', 'clover_4', 'flower', 'pentagon', 'cookie_6', 'sunny'],
  christmas: ['burst', 'soft_burst', 'cookie_12', 'clover_8', 'puffy_diamond', 'very_sunny', 'sunny'],
  reyes: ['burst', 'soft_burst', 'cookie_12', 'clover_8', 'puffy_diamond', 'very_sunny', 'sunny'],
  valentine: ['heart', 'flower', 'puffy', 'clover_4', 'soft_burst', 'cookie_9', 'sunny'],
  worldcup: ['pentagon', 'burst', 'sunny', 'cookie_12', 'soft_boom', 'flower', 'clover_4'],
  elections: ['square', 'pentagon', 'burst', 'cookie_7', 'soft_burst', 'clover_4', 'sunny'],
  eclipse: ['sunny', 'very_sunny', 'circle', 'soft_burst', 'diamond', 'clover_4', 'burst'],
  newyear: ['very_sunny', 'burst', 'soft_boom', 'boom', 'cookie_12', 'sunny', 'puffy_diamond'],
  halloween: ['ghostish', 'cookie_9', 'clover_4', 'soft_boom', 'cookie_6', 'flower', 'bun'],
  birthday: ['burst', 'soft_boom', 'cookie_12', 'flower', 'puffy_diamond', 'sunny', 'very_sunny'],
};
