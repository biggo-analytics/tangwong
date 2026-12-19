import { houseDay, houseDayStart } from './journal';

export const FESTIVAL_IDS = [
  'xmas',
  'newyear',
  'lunar',
  'songkran',
  'loy',
  'halloween',
  'love',
  'pride',
  'cat',
  'moon',
  'rain',
  'garden',
  'beach',
  'stars',
  'games',
  'birthday',
] as const;
export type FestivalId = (typeof FESTIVAL_IDS)[number];
export type FestivalMode = 'off' | 'auto' | FestivalId;
export interface FestivalState {
  mode: FestivalMode;
  /** One three-bit mask per occurrence. All three items (7) complete a souvenir. */
  progress?: Record<string, number>;
}
export interface FestivalOccurrence {
  id: FestivalId;
  key: string;
  phase: 'before' | 'during' | 'after';
}

// Inclusive MMDD ranges chosen for TangWong. Beach, rain, Pride, stars and the first Saturday
// in September for games are house occasions, not official holiday dates.
const fixed = {
  newyear: [1229, 102],
  love: [212, 215],
  beach: [318, 320],
  songkran: [411, 416],
  garden: [420, 424],
  rain: [519, 521],
  pride: [622, 628],
  cat: [808, 808],
  stars: [812, 813],
  halloween: [1027, 1031],
  xmas: [1218, 1226],
} as const;

// Review and extend annually. Never repeat a past lunar date when the next year is missing.
// Lunar New Year and Mid-Autumn: Hong Kong Observatory Gregorian-Lunar conversion tables.
// Loy Krathong: date2thai.com/loy-krathong-2026/ (2028 is projected).
const movable: Record<number, { lunar: number; moon: number; loy: number }> = {
  2026: { lunar: 217, moon: 925, loy: 1124 },
  2027: { lunar: 206, moon: 915, loy: 1113 },
  2028: { lunar: 126, moon: 1003, loy: 1101 },
};

const DAY = 86_400_000;
const thaiDate = (ms: number) => new Date(houseDay(ms) * DAY);
const midnight = (year: number, md: number) => houseDayStart(Date.UTC(year, Math.floor(md / 100) - 1, md % 100) / DAY);

/** Bangkok timestamps, start inclusive and end exclusive. New Year belongs to January's Gregorian year. */
export function festivalWindow(id: FestivalId, year: number, created: number): { start: number; end: number } | null {
  let from: number;
  let to: number;
  if (id === 'birthday') {
    const born = thaiDate(created);
    if (year <= born.getUTCFullYear()) return null;
    const month = born.getUTCMonth() + 1;
    // A house founded on 29 February celebrates on 28 February in a shorter year.
    from = to = month * 100 + Math.min(born.getUTCDate(), new Date(Date.UTC(year, month, 0)).getUTCDate());
  } else if (id === 'games') {
    from = to = 907 - new Date(Date.UTC(year, 8, 1)).getUTCDay();
  } else if (id === 'lunar' || id === 'moon' || id === 'loy') {
    const date = movable[year]?.[id];
    if (!date) return null;
    from = to = date;
  } else {
    [from, to] = fixed[id];
  }
  return { start: midnight(from > to ? year - 1 : year, from), end: midnight(year, to) + DAY };
}

// On the same day the house's own anniversary wins, then a movable holiday, then a fixed celebration.
const priority = ['birthday', 'lunar', 'moon', 'loy', 'games', ...(Object.keys(fixed) as FestivalId[])] as const;

/** Manual selections are always open. Calendar events outrank parcels and parcels outrank yesterday's souvenir. */
export function activeFestival(mode: FestivalMode, now: number, created: number): FestivalOccurrence | null {
  if (mode === 'off') return null;
  const today = thaiDate(now);
  const yearOf = (id: FestivalId) => today.getUTCFullYear() + Number(id === 'newyear' && today.getUTCMonth() === 11);
  if (mode !== 'auto')
    return FESTIVAL_IDS.includes(mode) ? { id: mode, key: `${yearOf(mode)}-${mode}`, phase: 'during' } : null;

  let upcoming: FestivalOccurrence | null = null;
  let last: FestivalOccurrence | null = null;
  let soonest = Infinity;
  for (const id of priority) {
    const year = yearOf(id);
    const dates = festivalWindow(id, year, created);
    if (!dates) continue;
    const { start, end } = dates;
    const key = `${year}-${id}`;
    if (now >= start && now < end) return { id, key, phase: 'during' };
    if (now >= start - 3 * DAY && now < start && start < soonest) {
      upcoming = { id, key, phase: 'before' };
      soonest = start;
    }
    if (!last && now >= end && now < end + DAY) last = { id, key, phase: 'after' };
  }
  return upcoming ?? last;
}
