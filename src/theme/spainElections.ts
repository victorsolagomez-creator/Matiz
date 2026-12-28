export interface SpainRegionBanner {
  code: 'ES' | 'CN' | 'CE' | 'CT' | 'GA' | 'PV';
  nameEs: string;
  flagLayout: 'h' | 'v' | 'c';
  flag: [string, string, string];
}

const SPAIN_REGION_BANNERS: Record<SpainRegionBanner['code'], SpainRegionBanner> = {
  ES: {
    code: 'ES',
    nameEs: 'España',
    flagLayout: 'h',
    flag: ['#AA151B', '#F1BF00', '#AA151B'],
  },
  CN: {
    code: 'CN',
    nameEs: 'Canarias',
    flagLayout: 'v',
    flag: ['#FFFFFF', '#0768A9', '#FFCC00'],
  },
  CE: {
    code: 'CE',
    nameEs: 'Ceuta',
    flagLayout: 'c',
    flag: ['#FFFFFF', '#232833', '#F1BF00'],
  },
  CT: {
    code: 'CT',
    nameEs: 'Cataluña',
    flagLayout: 'h',
    flag: ['#FCDD09', '#DA121A', '#FCDD09'],
  },
  GA: {
    code: 'GA',
    nameEs: 'Galicia',
    flagLayout: 'c',
    flag: ['#FFFFFF', '#0099CC', '#F1BF00'],
  },
  PV: {
    code: 'PV',
    nameEs: 'País Vasco',
    flagLayout: 'c',
    flag: ['#D52B1E', '#FFFFFF', '#009B48'],
  },
};

const SPAIN_FIXED_ELECTIONS: ReadonlyArray<{ year: number; month: number; day: number }> = [
  // Calendario electoral España 2026
  { year: 2026, month: 2, day: 8 }, // Autonómicas Aragón
  { year: 2026, month: 3, day: 15 }, // Autonómicas Castilla y León
  { year: 2026, month: 5, day: 17 }, // Autonómicas Andalucía
  { year: 2026, month: 11, day: 29 }, // Elecciones Generales
];

function nthSundayOfMonth(year: number, monthIndex0: number, nth: number): Date {
  const first = new Date(year, monthIndex0, 1);
  const firstSundayOffset = (7 - first.getDay()) % 7;
  const day = 1 + firstSundayOffset + (nth - 1) * 7;
  return new Date(year, monthIndex0, day);
}

function lastSundayOfMonth(year: number, monthIndex0: number): Date {
  const last = new Date(year, monthIndex0 + 1, 0);
  const offset = last.getDay();
  return new Date(year, monthIndex0, last.getDate() - offset);
}

function isWithinCampaignWindow(localDate: Date, electionSunday: Date, campaignDays = 15): boolean {
  const currentMs = new Date(
    localDate.getFullYear(),
    localDate.getMonth(),
    localDate.getDate()
  ).getTime();
  const electionMs = new Date(
    electionSunday.getFullYear(),
    electionSunday.getMonth(),
    electionSunday.getDate()
  ).getTime();
  const startMs = electionMs - campaignDays * 86_400_000;
  return currentMs >= startMs && currentMs <= electionMs;
}

/**
 * Detects whether a given local date falls within an official Spanish electoral period
 * (15-day official campaign through election night Sunday):
 * - Known 2026 Spanish elections (Feb 8, Mar 15, May 17, Nov 29)
 * - Municipal & Autonomous Community elections: 4th Sunday of May every 4 years (2027, 2031, 2035...)
 * - European Parliament elections in Spain: 2nd Sunday of June every 5 years (2029, 2034...)
 * - General Elections cycle: last Sunday of November every 4 years after 2026 (2030, 2034, 2038...)
 */
export function isSpainElectionActive(date: Date = new Date()): boolean {
  const year = date.getFullYear();

  for (const ev of SPAIN_FIXED_ELECTIONS) {
    if (ev.year === year || ev.year === year + 1) {
      const target = new Date(ev.year, ev.month - 1, ev.day);
      if (isWithinCampaignWindow(date, target, 15)) {
        return true;
      }
    }
  }

  // Elecciones Municipales y Autonómicas ordinarias: 4.º domingo de mayo cada 4 años desde 2027
  if (year >= 2027 && (year - 2027) % 4 === 0) {
    const fourthMaySunday = nthSundayOfMonth(year, 4, 4);
    if (isWithinCampaignWindow(date, fourthMaySunday, 15)) {
      return true;
    }
  }

  // Elecciones al Parlamento Europeo en España: ciclo quinquenal desde 2024 (2029, 2034...)
  if (year >= 2029 && (year - 2024) % 5 === 0) {
    const secondJuneSunday = nthSundayOfMonth(year, 5, 2);
    if (isWithinCampaignWindow(date, secondJuneSunday, 15)) {
      return true;
    }
  }

  // Próximo ciclo ordinario de Elecciones Generales cada 4 años tras noviembre de 2026 (2030, 2034...)
  if (year >= 2030 && (year - 2026) % 4 === 0) {
    const lastNovSunday = lastSundayOfMonth(year, 10);
    if (isWithinCampaignWindow(date, lastNovSunday, 15)) {
      return true;
    }
  }

  return false;
}

/**
 * Automatically detects the user's region within Spain (by device timezone & browser locale)
 * to show the corresponding institutional regional banner alongside the neutral civic election motif.
 */
export function detectSpainRegion(): SpainRegionBanner {
  if (typeof window === 'undefined') return SPAIN_REGION_BANNERS.ES;

  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz === 'Atlantic/Canary') return SPAIN_REGION_BANNERS.CN;
    if (tz === 'Africa/Ceuta') return SPAIN_REGION_BANNERS.CE;
  } catch {
    // ignore Intl errors
  }

  const navLangs =
    typeof navigator !== 'undefined'
      ? [...(navigator.languages ?? []), navigator.language].filter(Boolean)
      : [];

  for (const tag of navLangs) {
    const base = tag.split(/[-_]/)[0]?.toLowerCase();
    if (base === 'ca') return SPAIN_REGION_BANNERS.CT;
    if (base === 'gl') return SPAIN_REGION_BANNERS.GA;
    if (base === 'eu') return SPAIN_REGION_BANNERS.PV;
  }

  return SPAIN_REGION_BANNERS.ES;
}
