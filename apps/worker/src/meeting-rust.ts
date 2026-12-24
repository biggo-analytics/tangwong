import { type MeetingCalculations, type MeetPerson, meetingCalculations, type Update } from '@tangwong/meeting';
import { bytes, scratchView, wasm } from './wasm';

type Session = MeetPerson & { sid: number; zone: string };

/** Filter by verified room first. Only relative member slots and session numbers reach Wasm. */
export function meetingMembers(peers: readonly { p: Session }[], zone: string): MeetPerson[] {
  const tabs: Session[] = [];
  for (const { p } of peers) if (p.zone === zone) tabs.push(p);
  const slots = new Map<string, number>();
  const view = scratchView();
  for (let i = 0; i < tabs.length; i++) {
    const { uid, sid } = tabs[i]!;
    if (tabs.length > 255 || !Number.isInteger(sid) || sid < 0 || sid > 65535) {
      const seen = new Set<string>();
      return tabs
        .sort((a, b) => a.sid - b.sid)
        .filter(({ uid }) => !seen.has(uid) && seen.add(uid))
        .map(({ uid, name }) => ({ uid, name }));
    }
    const slot = slots.get(uid) ?? slots.size;
    if (slot === slots.size) slots.set(uid, slot);
    view.setUint16(i * 4, sid, true);
    view.setUint16(i * 4 + 2, slot, true);
  }
  const n = wasm.meeting_members(tabs.length);
  if (n !== slots.size) throw new RangeError('Invalid meeting roster');
  const indices = bytes();
  const result: MeetPerson[] = [];
  for (let i = 0; i < n; i++) {
    const { uid, name } = tabs[indices[i]!]!;
    result.push({ uid, name });
  }
  return result;
}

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
  let lastDay: string | undefined;
  let eligible = false;
  let date = 0;
  for (let i = 0; i < updates.length; i++) {
    const u = updates[i]!;
    if (u.day !== lastDay) {
      lastDay = u.day;
      eligible = blockers ? u.day === day : u.day >= day;
      if (eligible && !blockers) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(u.day)) return fallback(updates, day);
        date = calendarNumber(u.day);
      }
    }
    if (!eligible || (blockers && !u.blockers)) continue;
    let slot = 0;
    if (!blockers) {
      slot = slots.get(u.uid) ?? slots.size;
      if (slot === slots.size) slots.set(u.uid, slot);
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
