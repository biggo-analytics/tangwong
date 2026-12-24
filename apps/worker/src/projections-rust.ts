import type { PollIndex } from '@tangwong/protocol';
import { bytes, scratchView, wasm } from './wasm';

type Recipient = { p: { uid: string } };

/** Encode only temporary recipient numbers. Keep offline voters in the public counts. */
export function pollIndex(peers: readonly Recipient[]): PollIndex {
  return (polls) => {
    if (peers.length < 6 || peers.length > 50 || !polls.length || polls.length > 6) return;
    let votes = 0;
    for (const poll of polls) {
      if (!poll.slots.length || poll.slots.length > 6) return;
      for (const slot of poll.slots) {
        if (slot.voters.length > 128) return;
        votes += slot.voters.length;
      }
    }
    if (votes < 64 || votes * peers.length < 512) return;
    const people = new Map<string, number>();
    for (const { p } of peers) if (!people.has(p.uid)) people.set(p.uid, people.size);
    const buf = bytes();
    let size = 0;
    const expected = people.size * polls.length;
    try {
      for (const poll of polls) {
        buf[size++] = poll.slots.length;
        for (const slot of poll.slots) {
          buf[size++] = slot.voters.length;
          for (const uid of slot.voters) buf[size++] = people.get(uid) ?? 255;
        }
      }
      if (wasm.poll_slots(people.size, polls.length, size) !== expected) return;
      const masks = bytes().slice(0, expected);
      return (uid) => {
        const person = people.get(uid);
        if (person === undefined) return;
        const start = person * polls.length;
        return masks.subarray(start, start + polls.length);
      };
    } finally {
      bytes().fill(0, 0, Math.max(size, expected));
    }
  };
}

type Key = { at: number; id: number };
export const ITEM_PAGE = 60;
export const DEEP_PAGE = 128;
const BLOCK = 1024;

/** Stream short pages directly. A tie retains the earlier source and its cursor's original order. */
export function streamItems<T extends Key>(sources: Iterable<T>[], offset: number, newest: boolean) {
  const cursors = sources.map((source) => source[Symbol.iterator]());
  const heads = cursors.map((cursor) => cursor.next().value as T | undefined);
  const page: T[] = [];
  while (page.length <= ITEM_PAGE) {
    let first = -1;
    let best: T | undefined;
    for (let i = 0; i < heads.length; i++) {
      const row = heads[i];
      if (!row) continue;
      const order = best ? row.at - best.at || row.id - best.id : 0;
      if (!best || (newest ? order > 0 : order < 0)) {
        first = i;
        best = row;
      }
    }
    if (!best) break;
    if (offset > 0) offset--;
    else page.push(best);
    if (page.length <= ITEM_PAGE) heads[first] = cursors[first]!.next().value as T | undefined;
  }
  return page;
}

/**
 * Return one page and at most one extra record for the "more" indicator.
 * Each source is already authorized and ordered in SQL. Each round refills
 * at most one block per source so even a large offset has bounded memory.
 */
export function itemPage<T extends Key>(sources: Iterable<T>[], offset: number, newest: boolean) {
  if (sources.length < 2 || sources.length > 3 || offset < DEEP_PAGE) return streamItems(sources, offset, newest);
  const streams = sources.map((source) => ({ cursor: source[Symbol.iterator](), rows: [] as T[], done: false }));
  const page: T[] = [];
  while (page.length <= ITEM_PAGE) {
    const target = Math.min(BLOCK, offset + ITEM_PAGE + 1 - page.length);
    const skip = Math.min(target, offset);
    for (const stream of streams) {
      while (!stream.done && stream.rows.length < target) {
        const next = stream.cursor.next();
        if (next.done) stream.done = true;
        else stream.rows.push(next.value);
      }
    }
    const a = streams[0]!.rows;
    const b = streams[1]!.rows;
    const c = streams[2]?.rows ?? [];
    const view = scratchView();
    let pos = 0;
    try {
      for (const { rows } of streams) {
        for (const row of rows) {
          view.setFloat64(pos, row.at, true);
          view.setFloat64(pos + 8, row.id, true);
          pos += 16;
        }
      }
      const used = wasm.merge_items(a.length, b.length, c.length, skip, target - skip, Number(newest));
      if (used < 0 || used > target) throw new RangeError('Invalid merged page length');
      const result = scratchView();
      for (let j = skip; j < used; j++) {
        const i = result.getUint16(6 + (j - skip) * 2, true);
        page.push(i < a.length ? a[i]! : i < a.length + b.length ? b[i - a.length]! : c[i - a.length - b.length]!);
      }
      if (used < target) break;
      offset -= skip;
      for (const [i, stream] of streams.entries()) stream.rows = stream.rows.slice(result.getUint16(i * 2, true));
    } finally {
      bytes().fill(0, 0, Math.max(6, pos));
    }
  }
  return page;
}
