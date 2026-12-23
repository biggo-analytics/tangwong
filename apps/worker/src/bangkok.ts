import { type MeetSettings, validDaily } from '@tangwong/meeting';
import type { Offer } from '@tangwong/protocol/plans';
import { wasm } from './wasm';

export const BANGKOK = 7 * 3_600_000;
export const thaiMidnight = (ms: number) => wasm.thai_midnight(ms);
export const thaiHour = (ms: number) => wasm.thai_hour(ms);

/** Calendar periods in Bangkok, clamped at month end. Keep the original time of day. */
export function periodEnd(from: number, cycle: Offer['cycle']) {
  const d = new Date(from + BANGKOK);
  return wasm.period_end(
    d.getTime() - BANGKOK,
    d.getUTCFullYear(),
    d.getUTCMonth() + 1,
    d.getUTCDate(),
    Number(cycle === 'year'),
  );
}

// Preserve the shared HH:MM validation, including on restored settings.
// Sunday occupies the low bit. Ignore invalid weekdays instead of wrapping them.
export function nextDaily({ daily, days }: MeetSettings, now: number): number | null {
  if (!daily || !validDaily(daily)) return null;
  let mask = 0;
  for (const day of days) if (Number.isInteger(day) && day >= 0 && day < 7) mask |= 1 << day;
  const minute = Number(daily.slice(0, 2)) * 60 + Number(daily.slice(3));
  const at = wasm.next_daily(now, minute, mask);
  return Number.isFinite(at) ? at : null;
}
