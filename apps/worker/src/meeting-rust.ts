import { type MeetingCalculations, type MeetPerson, meetingCalculations, type Update } from '@tangwong/meeting';
import { bytes, scratchView, wasm } from './wasm';

/** Keep the first live tab for each member. Unknown preferences are encoded as 255. */
const speakers: MeetingCalculations['speakers'] = (action, rng) => {
  const first = action.first ?? [];
  if (action.present.length > 254 || first.length > 255) return meetingCalculations.speakers(action, rng);
  const people: MeetPerson[] = [];
  const slots = new Map<string, number>();
  for (const p of [...action.present, action.by]) {
    if (slots.has(p.uid)) continue;
    slots.set(p.uid, people.length);
    people.push(p);
  }
  const n = people.length;
  const data = bytes();
  data[0] = 0;
  for (let i = n - 1; i > 0; i--) data[i] = action.shuffle ? rng.int(i + 1) : i;
  for (let i = 0; i < first.length; i++) data[n + i] = slots.get(first[i]!) ?? 255;
  if (wasm.meeting_order(n, first.length) !== n) throw new RangeError('Invalid meeting order');
  const order: MeetPerson[] = [];
  for (let i = 0; i < n; i++) order.push(people[data[i]!]!);
  return order;
};

// Calendar days are stored as YYYY-MM-DD. Pack the date without converting through the local time zone.
function calendarNumber(day: string) {
  return Number(day.slice(0, 4)) * 10000 + Number(day.slice(5, 7)) * 100 + Number(day.slice(8, 10));
}

function select(updates: Update[], day: string, blockers: boolean) {
  const fallback = blockers ? meetingCalculations.blockers : meetingCalculations.latest;
  if (updates.length > 4096 || !updates.length) return fallback(updates, day);
  const slots = new Map<string, number>();
  const view = scratchView();
  let offset = 0;
  let lastDay = '';
  let date = 0;
  for (let i = 0; i < updates.length; i++) {
    const u = updates[i]!;
    if (blockers ? u.day !== day || !u.blockers : u.day < day) continue;
    let slot = 0;
    if (!blockers) {
      slot = slots.get(u.uid) ?? slots.size;
      if (slot === slots.size) slots.set(u.uid, slot);
      if (u.day !== lastDay) {
        lastDay = u.day;
        date = calendarNumber(u.day);
        if (u.day.length !== 10 || !Number.isInteger(date)) return fallback(updates, day);
      }
    }
    view.setUint16(offset, i, true);
    view.setUint16(offset + 2, slot, true);
    view.setUint32(offset + 4, date, true);
    view.setFloat64(offset + 8, u.at, true);
    offset += 16;
  }
  const n = wasm.meeting_updates(offset / 16, slots.size, Number(blockers));
  if (n < 0) return fallback(updates, day);
  const result: Update[] = [];
  const output = scratchView();
  for (let i = 0; i < n; i++) result.push(updates[output.getUint16(i * 2, true)]!);
  return result;
}

export const workerMeeting: MeetingCalculations = {
  speakers,
  elapsed: (ms) => wasm.meeting_seconds(ms),
  latest: (rows, since) => select(rows, since, false),
  blockers: (rows, day) => select(rows, day, true),
};
