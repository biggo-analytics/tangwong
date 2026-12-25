/**
 * Do not disturb (ห้ามรบกวน). A person sets an end time; until then nobody can ring them, invite them to a game or
 * push them, and their own screen makes no sound. Items still land in the bell. The house keeps the end time per
 * person (it is short-lived presence) and compares it with its own clock when it decides, so no timer is needed.
 */

/** "Until I turn it off": a far end time that is still a plain number. */
export const DND_FOREVER = 4_102_444_800_000;
/** The longest a timed setting may last, whatever the client asks for ("until tomorrow morning" is under 33 hours). */
export const DND_MAX_MS = 48 * 3600_000;

/** The end time the house keeps for a request made at `now`: 0 for off, FOREVER as it is, else at most DND_MAX_MS away. */
export function dndClamp(until: number, now: number): number {
  if (!Number.isFinite(until) || until <= now) return 0;
  if (until >= DND_FOREVER) return DND_FOREVER;
  return Math.min(Math.floor(until), now + DND_MAX_MS);
}

/** The end time if it is still in force at `now`, else 0. */
export const dndActive = (until: number | undefined, now: number): number => (until && until > now ? until : 0);

/** The choices in the status menu. */
export type DndChoice = '30m' | '1h' | 'morning' | 'forever';

/** When a choice ends if picked at `now` (08:00 is in the picker's own time zone). */
export function dndEnd(choice: DndChoice, now: number): number {
  if (choice === '30m') return now + 30 * 60_000;
  if (choice === '1h') return now + 3600_000;
  if (choice === 'forever') return DND_FOREVER;
  // the next 08:00: today's when it is still before it (after midnight), tomorrow's otherwise
  const d = new Date(now);
  d.setHours(8, 0, 0, 0);
  if (d.getTime() <= now) d.setDate(d.getDate() + 1);
  return d.getTime();
}

/** Minutes left, rounded up (at least 1 while it is on). */
export const dndMinutesLeft = (until: number, now: number): number => Math.max(1, Math.ceil((until - now) / 60_000));
