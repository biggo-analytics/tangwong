import { storeGet, storeSet } from './util';

/** The pieces this device placed last, newest first. Only ids of catalog pieces, kept in this browser and never sent. */
const KEY = 'tw-decor-recent';
export const RECENT_MAX = 12;

export function recentDecor(): string[] {
  const v = storeGet<unknown>(KEY, []);
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, RECENT_MAX) : [];
}

/** Put `id` first (once), keep the newest {@link RECENT_MAX}, and return the new list. */
export function pushRecentDecor(id: string): string[] {
  const next = [id, ...recentDecor().filter((x) => x !== id)].slice(0, RECENT_MAX);
  storeSet(KEY, next);
  return next;
}
