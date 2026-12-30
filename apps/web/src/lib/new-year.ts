import { signal } from '@preact/signals';
import { storeGet, storeSet } from './util';

/**
 * The count to New Year. Everybody counts to the same moment, midnight in Bangkok on the house's clock, so the last ten
 * seconds and the fireworks run together on every screen without a single message.
 */
export interface NewYear {
  /** The Gregorian year that begins. */
  year: number;
  /** Its first moment in Bangkok. */
  at: number;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const BANGKOK = 7 * HOUR;

/** The New Year being counted to, or just begun: from 29 December to 2 January, the same days as the house calendar. */
export function newYearNow(now: number): NewYear | null {
  const today = new Date(now + BANGKOK);
  const year = today.getUTCFullYear() + Number(today.getUTCMonth() === 11);
  const at = Date.UTC(year, 0, 1) - BANGKOK;
  return now >= at - 3 * DAY && now < at + 2 * DAY ? { year, at } : null;
}

/** The whole seconds left, rounded up: "1" stays until the year begins. */
export const secondsLeft = (at: number, now: number) => Math.max(0, Math.ceil((at - now) / 1000));

export type Unit = 'day' | 'hour' | 'minute' | 'second';
/** The clock on the board. Days, then hours, go away once they are used up, and the rest grows. */
export function clockParts(seconds: number): [Unit, string][] {
  const parts: [Unit, number][] = [
    ['day', Math.floor(seconds / 86_400)],
    ['hour', Math.floor(seconds / 3600) % 24],
    ['minute', Math.floor(seconds / 60) % 60],
    ['second', seconds % 60],
  ];
  while (parts.length > 2 && !parts[0]![1]) parts.shift();
  return parts.map(([unit, n]) => [unit, String(n).padStart(2, '0')]);
}

/** How near midnight is, 0 to 1 over the last three days: more windows light up, the lamps run faster. */
export const nearness = (at: number, now: number) => Math.max(0, Math.min(1, 1 - (at - now) / (3 * DAY)));

/** The big show takes the screen for the last minute and stays for the fireworks. */
export const LEAD_MS = 60_000;
export const SHOW_MS = 90_000;
/** Somebody in a meeting or a call sees only the last ten seconds and the opening. */
export const QUIET_LEAD_MS = 10_000;
export const QUIET_SHOW_MS = 17_000;
/** A preview starts a little before "10" and has a shorter show. */
export const PREVIEW_LEAD_MS = 13_000;
export const PREVIEW_SHOW_MS = 30_000;

/** The board on this device: open, folded into a small button, or not shown at all. */
export type NewYearView = 'open' | 'small' | 'off';
const KEY = 'tw-new-year';
const saved = storeGet<unknown>(KEY, null);
/** A phone starts with the small button: the board would cover a third of its map. */
const narrow = typeof innerWidth === 'number' && innerWidth < 700;
export const newYearView = signal<NewYearView>(
  saved === 'open' || saved === 'small' || saved === 'off' ? saved : narrow ? 'small' : 'open',
);
export function setNewYearView(view: NewYearView) {
  newYearView.value = view;
  storeSet(KEY, view);
}
