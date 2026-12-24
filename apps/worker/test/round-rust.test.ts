import { expect, it } from 'vitest';
import {
  indexedRound,
  midnight,
  noon,
  previousRound,
  roundDay,
  roundEnd,
  roundFixture,
} from '../scripts/round-fixtures';
import { reportRound } from '../src/reports-rust';
import { bytes, wasm } from '../src/wasm';

it('keeps the first eligible name, stable latest ties and owner closure counts through Bangkok midnight', () => {
  for (const n of [1, 10, 50])
    for (const perOwner of [0, 1, 3]) {
      const { updates, items } = roundFixture(n, perOwner);
      if (items.length) {
        items.push({
          ...items[0]!,
          owner: { uid: 'absent', name: 'Absent' },
          status: 'done',
          closedAt: midnight + 86_400_000,
        });
        items.push({ ...items[0]!, status: 'done', closedAt: undefined });
      }
      const notes = [updates.at(-1)!, ...updates].map((u, i) => ({ ...u, name: String(i) }));
      for (const end of [midnight, noon - 1, noon, roundEnd, midnight + 86_400_000]) {
        const out = reportRound(notes, items, roundDay, end);
        bytes().fill(255);
        expect(out).toEqual(previousRound(notes, items, roundDay, end));
        expect(out).toEqual(indexedRound(notes, items, roundDay, end));
      }
    }
});

it('falls back for oversized snapshots and rejects a malformed scratch layout', () => {
  const { updates, items } = roundFixture(1, 3);
  const first = updates[2]!;
  for (const n of [4093, 4094]) {
    const rows = Array.from({ length: n }, (_, i) => ({ ...first, at: noon - i }));
    expect(reportRound(rows, items, roundDay, roundEnd)).toEqual(previousRound(rows, items, roundDay, roundEnd));
  }
  expect(reportRound([], items, roundDay, roundEnd)).toEqual(previousRound([], items, roundDay, roundEnd));
  expect(reportRound(updates, items, '2027-01-03', roundEnd)).toEqual(
    previousRound(updates, items, '2027-01-03', roundEnd),
  );
  expect(reportRound(updates, items, roundDay, Number.POSITIVE_INFINITY)).toEqual(
    previousRound(updates, items, roundDay, Number.POSITIVE_INFINITY),
  );
  expect(wasm.standup_round(4096, 1, 1, midnight, noon)).toBe(-1);
  expect(wasm.standup_round(0, 0, 1, midnight, noon)).toBe(-1);
  bytes().fill(255);
  expect(wasm.standup_round(1, 0, 1, midnight, noon)).toBe(-1);
});
