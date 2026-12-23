import { dayKey } from '@tangwong/meeting';
import * as v from 'valibot';
import { providerJson } from './upstream';
import { bytes, wasm } from './wasm';

const span = v.object({ start: v.string(), end: v.string() });
const result = v.object({
  calendars: v.object({
    primary: v.object({ busy: v.array(span), errors: v.optional(v.pipe(v.array(v.unknown()), v.length(0))) }),
  }),
});
// Seven days, 16 half hours each. Reserve f64 result cells followed by pairs of
// relative offsets. Keep each transfer bounded even if provider limits change.
const RESULT_BYTES = 7 * 16 * 8;
const BUSY_CHUNK = 512;

export function freeSlots(start: number, now: number, busy: readonly { start: string; end: string }[]) {
  const buf = bytes();
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const weekday = new Date(start).getUTCDay();
  buf.fill(0, 0, RESULT_BYTES);
  try {
    let index = 0;
    do {
      const count = Math.min(busy.length - index, BUSY_CHUNK);
      for (let i = 0; i < count; i++) {
        const range = busy[index++]!;
        view.setFloat64(RESULT_BYTES + i * 16, Date.parse(range.start) - start, true);
        view.setFloat64(RESULT_BYTES + i * 16 + 8, Date.parse(range.end) - start, true);
      }
      if (!wasm.team_free(weekday, now - start, count)) return null;
    } while (index < busy.length);
    const slots: number[] = [];
    for (let i = 0; i < RESULT_BYTES; i += 8) {
      const offset = view.getFloat64(i, true);
      if (offset >= 0) slots.push(start + offset);
    }
    return slots;
  } finally {
    buf.fill(0, 0, RESULT_BYTES + Math.min(busy.length, BUSY_CHUNK) * 16);
  }
}

/** Intersect anonymous membership masks in both dimensions. The first calendar
 * controls display order, including for older rows with unsorted times. */
export function commonSlots(sets: Set<number>[], now: number) {
  if (sets.length < 2) return [];
  const first = [...sets[0]!];
  const common: number[] = [];
  const buf = bytes();
  const columns = buf.length / 2;
  for (let base = 0; base < first.length; base += columns) {
    const width = Math.min(columns, first.length - base);
    const calendars = Math.floor(buf.length / width) - 1;
    for (let i = 0; i < width; i++) buf[i] = Number(first[base + i]! > now);
    for (let row = 1; row < sets.length; row += calendars) {
      const count = Math.min(calendars, sets.length - row);
      for (let j = 0; j < count; j++) {
        const calendar = sets[row + j]!;
        for (let i = 0; i < width; i++) buf[(j + 1) * width + i] = Number(calendar.has(first[base + i]!));
      }
      if (!wasm.team_common(width, count + 1)) throw new Error('Invalid calendar matrix size');
    }
    for (let i = 0; i < width; i++) {
      if (buf[i]) common.push(first[base + i]!);
      if (common.length === 12) return common;
    }
  }
  return common;
}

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
  return freeSlots(start, now, parsed.output.calendars.primary.busy);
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
  const common = commonSlots(sets, now);
  return { sharedUntil: mine?.expiry, count: rows.length, common };
}
