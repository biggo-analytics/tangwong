import { dayKey } from '@tangwong/meeting';
import * as v from 'valibot';
import { providerJson } from './upstream';

const span = v.object({ start: v.string(), end: v.string() });
const result = v.object({
  calendars: v.object({
    primary: v.object({ busy: v.array(span), errors: v.optional(v.pipe(v.array(v.unknown()), v.length(0))) }),
  }),
});
const interval = 30 * 60_000;

/** One-shot consent to find 30-minute weekday slots. Never persist busy event boundaries or credentials. */
export async function googleSlots(token: string, now: number) {
  const start = Date.parse(`${dayKey(now)}T09:00:00+07:00`);
  const end = start + 7 * 86400000;
  const res = await providerJson('https://www.googleapis.com/calendar/v3/freeBusy', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      timeMin: new Date(start).toISOString(),
      timeMax: new Date(end).toISOString(),
      items: [{ id: 'primary' }],
    }),
  });
  const parsed = v.safeParse(result, res.data);
  if (!parsed.success) return null;
  const busy = parsed.output.calendars.primary.busy.map((range) => ({
    from: Date.parse(range.start),
    to: Date.parse(range.end),
  }));
  if (busy.some((r) => !(r.from < r.to))) return null;
  const slots: number[] = [];
  for (let date = start; date < end; date += 86400000) {
    const weekday = new Date(date).getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    for (let t = date; t < date + 16 * interval; t += interval) {
      if (t <= now || busy.some((r) => r.from < t + interval && t < r.to)) continue;
      slots.push(t);
    }
  }
  return slots;
}

export function teamSlots(sql: SqlStorage, zone: string, uid: string, now: number) {
  const rows = sql
    .exec<{ uid: string; slots: string; expiry: number }>(
      'SELECT uid,slots,expiry FROM team_slots WHERE zone=? AND expiry>?',
      zone,
      now,
    )
    .toArray();
  const mine = rows.find((row) => row.uid === uid);
  const sets = rows.map((r) => new Set(JSON.parse(r.slots) as number[]));
  const common =
    sets.length >= 2 ? [...sets[0]!].filter((t) => t > now && sets.every((s) => s.has(t))).slice(0, 12) : [];
  return { sharedUntil: mine?.expiry, count: rows.length, common };
}
