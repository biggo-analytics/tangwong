import { expect, it } from 'vitest';
import {
  adaptiveBaselines,
  excerpts,
  historyBins,
  originalBaselines,
  originalHighlights,
} from '../scripts/phase2-fixtures';
import { type Counters, WINDOW } from '../src/metrics';
import { selectHighlights, slowBaselines } from '../src/reports-rust';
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
