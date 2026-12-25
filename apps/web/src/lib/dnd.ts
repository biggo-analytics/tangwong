import { signal } from '@preact/signals';
import { dndActive, dndMinutesLeft } from '@tangwong/protocol';
import { t } from './i18n';

/** My do-not-disturb end time as the house last told me (0 = off). It follows me across tabs and devices. */
export const dndUntil = signal(0);
/** A clock that moves once a minute while do-not-disturb is on, so "N minutes left" stays current. */
export const dndClock = signal(Date.now());

/** Is it on right now? (The end time is compared with the clock, so it ends by itself.) */
export const dndOn = (now = Date.now()) => dndActive(dndUntil.peek(), now) > 0;

/** "10:41" in this person's own time. */
export const hhmm = (at: number) =>
  new Date(at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', hour12: false });

/** What a friend's call or invite button says when that friend asked not to be disturbed ('' when they did not). */
export function dndNote(until: number | undefined, now = Date.now()): string {
  const end = dndActive(until, now);
  if (!end) return '';
  return end >= 4_102_444_800_000
    ? t('ห้ามรบกวนอยู่', 'Do not disturb')
    : t(`ห้ามรบกวนอยู่ ถึง ${hhmm(end)}`, `Do not disturb until ${hhmm(end)}`);
}

/** "ห้ามรบกวน · เหลือ 52 นาที" for the bar at the top. */
export function dndBarText(until: number, now: number): string {
  if (until >= 4_102_444_800_000) return t('ห้ามรบกวน · จนกว่าจะปิด', 'Do not disturb · until turned off');
  const m = dndMinutesLeft(until, now);
  if (m >= 90) return t(`ห้ามรบกวน · ถึง ${hhmm(until)}`, `Do not disturb · until ${hhmm(until)}`);
  return t(`ห้ามรบกวน · เหลือ ${m} นาที`, `Do not disturb · ${m} min left`);
}
