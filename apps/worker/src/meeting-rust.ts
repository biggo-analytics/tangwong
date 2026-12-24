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

// One 16-byte row per candidate. Keep blocker collection independent of
// participant lookup: multiple entries for the same person must survive.
function writeRow(view: DataView, offset: number, index: number, slot: number, day: number, at: number) {
  view.setUint32(offset, index | (slot << 16), true);
  view.setUint32(offset + 4, day, true);
  view.setFloat64(offset + 8, at, true);
}

function selection(updates: Update[], count: number, slots: number, all: boolean) {
  if (!count) return [];
  const n = wasm.meeting_updates(count, slots, Number(all));
  if (n < 0) return null;
  const result: Update[] = new Array(n);
  const output = scratchView();
  for (let i = 0; i < n; i++) result[i] = updates[output.getUint16(i * 2, true)]!;
  return result;
}

function blockers(updates: Update[], day: string) {
  if (updates.length > 4096) return meetingCalculations.blockers(updates, day);
  const view = scratchView();
  let count = 0;
  for (let i = 0; i < updates.length; i++) {
    const u = updates[i]!;
    if (u.blockers && u.day === day) writeRow(view, count++ * 16, i, 0, 0, u.at);
  }
  return selection(updates, count, 0, true) ?? meetingCalculations.blockers(updates, day);
}

function latest(updates: Update[], since: string) {
  if (!updates.length) return [];
  if (updates.length > 4096) return meetingCalculations.latest(updates, since);
  const slots = new Map<string, number>();
  const view = scratchView();
  let count = 0;
  // Updates are prepended by the reducer. Compare contiguous days once
  // without parsing dates or depending on the machine's time zone.
  let previous = '';
  let rank = 4096;
  for (let i = 0; i < updates.length; i++) {
    const u = updates[i]!;
    if (u.day < since) continue;
    if (u.day !== previous) {
      // Clock changes and old snapshots can put a newer day later in the
      // list. Preserve the shared reducer's exact order in that case.
      if (previous && u.day > previous) return meetingCalculations.latest(updates, since);
      previous = u.day;
      rank--;
    }
    const slot = slots.get(u.uid) ?? slots.size;
    if (slot === slots.size) slots.set(u.uid, slot);
    writeRow(view, count++ * 16, i, slot, rank, u.at);
  }
  return selection(updates, count, slots.size, false) ?? meetingCalculations.latest(updates, since);
}

export const workerMeeting: MeetingCalculations = {
  speakers,
  elapsed: (ms) => wasm.meeting_seconds(ms),
  latest,
  blockers,
};
