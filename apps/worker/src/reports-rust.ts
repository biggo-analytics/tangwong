import { bangkokClock, type MeetChat, type Update, type WorkItem } from '@tangwong/meeting';
import { type Counters, WINDOW } from './metrics';
import { bytes, scratchView, wasm } from './wasm';

export type Highlight = { at: number; text: string; topic: number };

const MAX_SPEECH = 3000;

/** One group per speaker. Text, deduplication keys and identities stay on the host.
 * Group boundaries survive in place so one call returns local, stable indices. */
export function highlightGroups(groups: readonly Highlight[][]) {
  const view = scratchView();
  let offset = 0,
    count = 0,
    speakers = 0;
  for (const choices of groups) {
    if (!choices.length) continue;
    count += choices.length;
    if (count > MAX_SPEECH) throw new RangeError('Standup input exceeds review limit');
    speakers++;
    view.setUint16(offset, choices.length, true);
    offset += 2;
    for (const choice of choices) {
      view.setUint8(offset, choice.topic < 0 ? 4 : choice.topic);
      view.setUint8(offset + 1, Math.min(80, choice.text.length));
      offset += 2;
    }
  }
  if (speakers && wasm.standup_groups(speakers, count) !== speakers) throw new RangeError('Invalid standup topic');
  const output = scratchView();
  offset = 0;
  return groups.map((choices) => {
    const picked: Highlight[] = [];
    if (!choices.length) return picked;
    const n = output.getUint16(offset, true);
    for (let i = 0; i < n; i++) picked.push(choices[output.getUint16(offset + 2 + 2 * i, true)]!);
    offset += 2 + 2 * choices.length;
    // At most three excerpts. Exact-time ties retain topic priority.
    return picked.sort((a, b) => a.at - b.at);
  });
}

export function selectHighlights(choices: Highlight[]) {
  return highlightGroups([choices])[0]!;
}

/** SQLite already returns ordered rows for a single round. Reuse them when
 * possible. For late/out-of-order inputs preserve the capture-time/id order. */
export function clipsInRound(clips: MeetChat[], start: number, end: number) {
  let i = 0;
  for (; i < clips.length; i++) {
    const c = clips[i]!,
      prev = clips[i - 1];
    if (!(c.at >= start && c.at < end) || (prev && (prev.at > c.at || (prev.at === c.at && prev.id > c.id)))) break;
  }
  if (i === clips.length) return clips;
  if (clips.length <= MAX_SPEECH) {
    const view = scratchView();
    for (let j = 0; j < clips.length; j++) {
      const c = clips[j]!;
      view.setFloat64(16 * j, c.at, true);
      view.setFloat64(16 * j + 8, c.id, true);
    }
    const n = wasm.standup_order(clips.length, start, end);
    if (n >= 0) {
      const output = scratchView();
      const result = new Array<MeetChat>(n);
      for (let j = 0; j < n; j++) result[j] = clips[output.getUint16(2 * j, true)]!;
      return result;
    }
  }
  return clips.filter((c) => c.at >= start && c.at < end).sort((a, b) => a.at - b.at || a.id - b.id);
}

/** Count and classify each task once, including rounds that cross Thai midnight. */
export function reportClosures(items: WorkItem[], day: string, end: number) {
  const confirmed = new Set<WorkItem>();
  if (!items.length) return { confirmed, count: 0 };
  const midnight = Date.parse(`${day}T00:00:00+07:00`);
  if (!Number.isFinite(midnight) || !Number.isFinite(end)) return { confirmed, count: 0 };
  const view = scratchView();
  const limit = view.byteLength / 8;
  let count = 0;
  for (let offset = 0; offset < items.length; offset += limit) {
    const size = Math.min(limit, items.length - offset);
    for (let i = 0; i < size; i++) {
      const item = items[offset + i]!;
      view.setFloat64(
        i * 8,
        item.status === 'done' && typeof item.closedAt === 'number' ? item.closedAt : Number.NaN,
        true,
      );
    }
    const n = wasm.standup_closed(size, midnight, end);
    if (n < 0) throw new RangeError('Invalid standup tasks');
    count += n;
    const flags = bytes();
    for (let i = 0; i < size; i++) if (flags[i]) confirmed.add(items[offset + i]!);
  }
  return { confirmed, count };
}

export type RoundNote = { first: Update; latest: Update; morning: boolean; allClosed: boolean };

/** Oversized or legacy rounds use the existing chunked closure path. */
function longRound(updates: Update[], items: WorkItem[], day: string, end: number) {
  const { confirmed, count } = reportClosures(items, day, end);
  const owners = new Map<string, RoundNote>();
  for (const note of updates) {
    if (note.day !== day || note.at > end) continue;
    const row = owners.get(note.uid);
    if (!row) owners.set(note.uid, { first: note, latest: note, morning: false, allClosed: false });
    else if (note.at > row.latest.at) row.latest = note;
  }
  const open = new Set<string>();
  for (const item of items) {
    const row = owners.get(item.owner.uid);
    if (!row) continue;
    if (!confirmed.has(item)) open.add(item.owner.uid);
    row.allClosed = !open.has(item.owner.uid);
  }
  const notes = Array.from(owners.values());
  for (const row of notes) row.morning = bangkokClock(row.latest.at) < '12:00';
  return { notes, confirmed, count };
}

/** The report includes absent owners. Only local slots, indices and timestamps cross the Wasm boundary. */
export function reportRound(updates: Update[], items: WorkItem[], day: string, end: number) {
  if (!updates.length) return { notes: [], ...reportClosures(items, day, end) };
  if (updates.length + items.length > 4096) return longRound(updates, items, day, end);
  const owners = new Map<string, number>();
  const view = scratchView();
  let n = 0;
  for (let i = 0; i < updates.length; i++) {
    const u = updates[i]!;
    if (u.day !== day) continue;
    const slot = owners.get(u.uid) ?? owners.size;
    if (slot === owners.size) owners.set(u.uid, slot);
    view.setUint16(12 * n, slot, true);
    view.setUint16(12 * n + 2, i, true);
    view.setFloat64(12 * n + 4, u.at, true);
    n++;
  }
  if (!n) return { notes: [], ...reportClosures(items, day, end) };
  const base = 12 * n;
  for (let i = 0; i < items.length; i++) {
    const t = items[i]!;
    view.setUint16(base + 10 * i, owners.get(t.owner.uid) ?? 65535, true);
    view.setFloat64(
      base + 10 * i + 2,
      t.status === 'done' && typeof t.closedAt === 'number' ? t.closedAt : Number.NaN,
      true,
    );
  }
  const size = wasm.standup_round(n, items.length, owners.size, Date.parse(`${day}T00:00:00+07:00`), end);
  if (size < 0) return longRound(updates, items, day, end);
  const out = scratchView();
  const notes = new Array<RoundNote>(size);
  for (let i = 0; i < size; i++) {
    const flags = out.getUint8(i * 5 + 4);
    notes[i] = {
      first: updates[out.getUint16(i * 5, true)]!,
      latest: updates[out.getUint16(i * 5 + 2, true)]!,
      morning: !!(flags & 1),
      allClosed: !!(flags & 2),
    };
  }
  const confirmed = new Set<WorkItem>();
  let count = 0;
  for (let i = 0; i < items.length; i++) {
    if (!out.getUint8(base + i)) continue;
    confirmed.add(items[i]!);
    count++;
  }
  return { notes, confirmed, count };
}

/** One distinct row per occupied five-minute window, newest first, as read by incidents(). */
export function slowBaselines(bins: Map<number, Counters>) {
  if (bins.size > 2028) throw new RangeError('Monitor history exceeds retention');
  const view = scratchView();
  let offset = 0;
  for (const [at, c] of bins) {
    view.setFloat64(offset, at, true);
    view.setFloat64(offset + 8, c.http ?? 0, true);
    view.setFloat64(offset + 16, c.httpMs ?? 0, true);
    offset += 24;
  }
  if (wasm.slow_windows(bins.size, WINDOW) !== bins.size) throw new RangeError('Invalid monitor windows');
  const results = new Map<number, number>();
  offset = 0;
  for (const at of bins.keys()) {
    const baseline = view.getFloat64(offset, true);
    if (!Number.isNaN(baseline)) results.set(at, baseline);
    offset += 24;
  }
  return results;
}

/** Called only for candidates flagged by incident_flags. Avoid copying a week of healthy
 * counters for one slow window. Amortize a full pass when candidates recur. */
export function baselineLookup(bins: Map<number, Counters>) {
  let all: Map<number, number> | undefined;
  // A baseline scans at most 12 windows. Stay on the scalar path through
  // one candidate per 16 bins before paying for the full history copy.
  const scalarLimit = Math.floor(bins.size / 16);
  let lookups = 0;
  return (at: number, mean: number) => {
    if (++lookups > scalarLimit) {
      all ??= slowBaselines(bins);
      return all.get(at);
    }
    let n = 0,
      ms = 0;
    for (let t = at - 12 * WINDOW; t < at; t += WINDOW) {
      const prev = bins.get(t);
      n += prev?.http ?? 0;
      ms += prev?.httpMs ?? 0;
    }
    return wasm.is_slow(mean, ms, n) ? ms / n : undefined;
  };
}
