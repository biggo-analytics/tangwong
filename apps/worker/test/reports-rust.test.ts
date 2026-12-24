import { expect, it } from 'vitest';
import {
  adaptiveBaselines,
  excerpts,
  historyBins,
  originalBaselines,
  originalHighlights,
} from '../scripts/phase2-fixtures';
import { type Counters, WINDOW } from '../src/metrics';
import { clipsInRound, highlightGroups, selectHighlights, slowBaselines } from '../src/reports-rust';
import { bytes, wasm } from '../src/wasm';

it('preserves topic priority, capture order, UTF-16 lengths and stable ties for each speaker', () => {
  for (const n of [0, 1, 2, 3, 8, 41, 3000]) {
    const clips = excerpts(n);
    for (const items of [
      clips,
      clips.map((c) => ({ ...c, topic: -1 })),
      clips.map((c) => ({ ...c, topic: c.topic % 2 })),
    ]) {
      expect(selectHighlights(items)).toEqual(originalHighlights(items));
    }
  }
  const clips = [3, 2, 1, 0, 0].map((topic, i) => ({ topic, at: 1, text: 'เสียง🟢'.repeat(20) + i }));
  expect(selectHighlights(clips)).toEqual([clips[3], clips[2], clips[1]]);
  expect(() => selectHighlights(excerpts(3001))).toThrow(RangeError);
  expect(() => selectHighlights([{ at: 0, text: 'abc', topic: 5 }])).toThrow(RangeError);
});

it('matches the exact previous hour for dense and sparse counters through the retention boundary', () => {
  for (const n of [0, 1, 12, 13, 300, 2028])
    for (const gap of [1, 2, 7, 15, 16, 17, 20, 10000]) {
      const bins = historyBins(n, gap);
      expect(adaptiveBaselines(bins)).toEqual(originalBaselines(bins));
      expect(slowBaselines(bins)).toEqual(originalBaselines(bins));
    }
  const full = new Map<number, Counters>(
    Array.from({ length: 2028 }, (_, i) => [(2028 - i) * WINDOW, i % 10 ? { http: 50, httpMs: 5000 } : {}]),
  );
  expect(slowBaselines(full)).toEqual(originalBaselines(full));
  full.set(0, {});
  expect(() => slowBaselines(full)).toThrow(RangeError);
  expect(wasm.slow_windows(2029, WINDOW)).toBe(-1);
  bytes().fill(255);
  expect(slowBaselines(new Map([[0, {}]]))).toEqual(new Map());
});

it('counts the exact threshold once, excludes the current window and leaves sparse neighbours empty', () => {
  for (const http of [19, 20])
    for (const ms of [499, 500, 501])
      for (const total of [49, 50]) {
        const bins = new Map<number, Counters>([
          [13 * WINDOW, { http, httpMs: http * ms }],
          [WINDOW, { http: total, httpMs: total * 250 }],
          [0, { http: 100, httpMs: 10 }],
        ]);
        expect(adaptiveBaselines(bins)).toEqual(originalBaselines(bins));
        expect(slowBaselines(bins)).toEqual(originalBaselines(bins));
      }
});

it('batches separate speaker shortlists and preserves empty groups, ties and the total review boundary', () => {
  for (const speakers of [1, 8, 50, 3000]) {
    const sets = Array.from({ length: speakers }, (_, i) =>
      excerpts(Math.floor(3000 / speakers)).map((c, j) => ({
        ...c,
        topic: i % 7 ? c.topic : -1,
        text: `${'x'.repeat(80)}${i}-${j}`,
      })),
    );
    const groups = [[], ...sets, [], []];
    const picked = highlightGroups(groups);
    bytes().fill(255);
    expect(picked).toEqual(groups.map(originalHighlights));
  }
  expect(() => highlightGroups([excerpts(3000), excerpts(1)])).toThrow(RangeError);
  expect(() => highlightGroups([excerpts(2), [{ at: 1, topic: 5, text: 'a' }]])).toThrow(RangeError);
  expect(wasm.standup_groups(3001, 3000)).toBe(-1);
  expect(wasm.standup_groups(0, 1)).toBe(-1);
});

it('reuses ordered SQL clips and keeps the same half-open interval and stable IDs on unordered rows', () => {
  const clips = Array.from({ length: 3001 }, (_, i) => ({
    at: Math.floor(i / 4) + 10,
    id: 2 ** 34 + Math.floor(i / 2),
    uid: 'speaker',
    name: 'A',
    text: String(i),
  }));
  expect(clipsInRound(clips, 10, 1000)).toBe(clips);
  for (const size of [1, 10, 2999, 3000, 3001]) {
    const input = clips.slice(0, size).reverse();
    const expected = input.filter((c) => c.at >= 11 && c.at < 750).sort((a, b) => a.at - b.at || a.id - b.id);
    const actual = clipsInRound(input, 11, 750);
    bytes().fill(255);
    expect(actual).toEqual(expected);
    expect(input[0]).toBe(clips[size - 1]);
  }
  // Late arrivals form a second sorted stream. On identical keys, keep
  // the original arrival order even when the two runs overlap.
  const rows = clips.slice(0, 3000);
  const late = [...rows.filter((_, i) => i % 2), ...rows.filter((_, i) => i % 2 === 0)];
  expect(clipsInRound(late, 10, 1000)).toEqual([...late].sort((a, b) => a.at - b.at || a.id - b.id));
  expect(clipsInRound(clips.slice(0, 12), 11, 11)).toEqual([]);
  expect(wasm.standup_order(3001, 0, 1)).toBe(-1);
});
