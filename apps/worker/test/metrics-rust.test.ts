import { env, runInDurableObject } from 'cloudflare:test';
import { expect, it, vi } from 'vitest';
import type { DirectoryDO } from '../src/directory-do';
import { directory } from '../src/house-wipe';
import { addCounters, analytics, groupMetrics, prepareMetrics, readCounters, WINDOW } from '../src/metrics';
import { wasm } from '../src/wasm';

it('matches SQLite group totals in a real DO with sparse voice, game and HTTP counters', async () => {
  await runInDurableObject(directory(env), (_o: DirectoryDO, state) => {
    const db = state.storage.sql;
    prepareMetrics(db);
    const now = Date.UTC(2026, 11, 12, 0);
    for (let i = 0; i < 2017; i += 11) {
      addCounters(
        db,
        { http: 3, httpMs: 2 ** 31 + i, voiceExpected: 8, voiceMissing: i % 7, 'game.xo': 2 },
        now - i * WINDOW,
        'a',
      );
    }
    addCounters(db, { join: 7 }, now - 168 * 3600000);
    addCounters(db, { full: 100 }, now);
    for (const hours of [1, 24, 168]) {
      const query = vi.spyOn(db, 'exec');
      let result: ReturnType<typeof analytics>;
      try {
        result = analytics(db, hours, now);
        expect(query.mock.calls.filter(([sql]) => sql.includes('FROM monitor_bins'))).toHaveLength(1);
      } finally {
        query.mockRestore();
      }
      expect(result.counts).toEqual(readCounters(db, result.from, result.until));
      expect(result.counts.full).toBeUndefined();
      expect(result.versions[0]!.requests).toBe(result.counts.http);
    }
  });
});

it('keeps missing bins empty and falls back to SQLite on invalid or oversized aggregates', () => {
  const fallback = vi.fn(() => ({ http: 10 }));
  expect(groupMetrics([], fallback)).toEqual({ counts: {}, bins: [] });
  const row = { bucket: 5, kind: 'http' as const, total: 1 };
  expect(groupMetrics([row], fallback).counts.http).toBe(1);
  expect(fallback).not.toHaveBeenCalled();
  expect(groupMetrics([row, { ...row, bucket: 10, total: Number.MAX_SAFE_INTEGER }], fallback).counts.http).toBe(10);
  expect(
    groupMetrics(
      Array.from({ length: 6554 }, (_, bucket) => ({ ...row, bucket })),
      fallback,
    ).bins,
  ).toHaveLength(6554);
  expect(
    groupMetrics(
      Array.from({ length: 257 }, (_, i) => ({ ...row, kind: `game.${i}` as const })),
      fallback,
    ).counts.http,
  ).toBe(10);
  expect(fallback).toHaveBeenCalledTimes(3);
  expect(wasm.metric_totals(6554, 1)).toBe(-1);
});
