import { type MonitorIncident, TILE } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { activity, originalPeople, referenceIncidents } from '../scripts/house-fixtures';
import { groupDecor } from '../src/layout-rust';
import { type Counters, WINDOW } from '../src/metrics';
import { incidentHistory } from '../src/monitor-operations';
import { mergePeople } from '../src/people';
import { containsFoot } from '../src/spatial';
import { bytes, wasm } from '../src/wasm';

it('groups by the bottom edge, preserving identity, all shared walls and placement order', () => {
  const points = [-TILE, -0.5, 0, 0.5, 1, TILE, TILE + 1];
  const pieces = points.flatMap((x) => points.map((y) => ({ x, y })));
  for (const count of [0, 1, 2, 31, 32, 33, 40, 64, 65]) {
    const rooms = Array.from({ length: count }, (_, i) => ({ x: (i % 3) - 2, y: (i % 4) - 2, w: 2, h: 3 }));
    bytes().fill(255);
    const groups = groupDecor(rooms, pieces);
    expect(groups).toEqual(rooms.map((r) => pieces.filter((d) => containsFoot(r, d.x, d.y))));
    expect(groups.every((group) => group.every((piece) => pieces.includes(piece)))).toBe(true);
  }
  const room = { x: 0, y: 0, w: 1, h: 1 };
  expect(groupDecor([room], [])).toEqual([[]]);
  expect(groupDecor([room, { ...room, x: 40000 }], [{ x: 40000 * TILE, y: TILE }])).toEqual([
    [],
    [{ x: 40000 * TILE, y: TILE }],
  ]);
  const outside = Array.from({ length: 4096 }, () => ({ x: -1, y: 0 }));
  expect(groupDecor([room, room], outside)).toEqual([[], []]);
  expect(wasm.layout_groups(65, 0, TILE)).toBe(-1);
  expect(wasm.layout_groups(64, 4096, TILE)).toBe(-1);
});

it('combines overlapping people, partial reports and unique days across several complete scratch batches', () => {
  for (const [houses, people, days] of [
    [0, 0, 0],
    [1, 3, 0],
    [2, 10, 7],
    [4, 20, 30],
    [60, 40, 90],
    [3, 4, 128],
    [3, 4, 129],
  ] as const) {
    const data = activity(houses, people, days);
    const expected = originalPeople(data);
    bytes().fill(255);
    const actual = mergePeople(data);
    expect(actual).toEqual(expected);
    expect(JSON.stringify(actual)).not.toContain('local-member');
  }
  const partial = activity(4, 2, 7);
  for (const { usage } of partial) {
    usage.daily = [];
    usage.people[0]!.name = null;
    usage.people[0]!.joined = null;
    usage.people[0]!.days = [3, 1, 3, 1];
    usage.people[1]!.days = [];
  }
  expect(mergePeople(partial)).toEqual(originalPeople(partial));
});

it('clears anonymous membership and counter snapshots after copying the results', () => {
  const data = activity(4, 2, 7);
  bytes().fill(255);
  const result = mergePeople(data);
  expect(result).toEqual(originalPeople(data));
  // Four houses × three 10-byte counters on one person.
  expect(
    bytes()
      .subarray(0, 120)
      .every((value) => value === 0),
  ).toBe(true);
});

it('falls back for oversized membership rows, unknown key counts and unsafe counter totals', () => {
  const data = activity(4, 4, 7);
  data[0]!.usage.people[1]!.days = Array<number>(65536).fill(11);
  for (const { usage } of data) {
    usage.people[0]!.values.online = Number.MAX_SAFE_INTEGER;
    Object.assign(usage.people[2]!.values, Object.fromEntries(Array.from({ length: 257 }, (_, i) => [`count${i}`, i])));
    Object.assign(usage.people[3]!.values, { visits: 0.125 });
  }
  expect(mergePeople(data)).toEqual(originalPeople(data));
  expect(wasm.people_days(129, 1)).toBe(-1);
  expect(wasm.people_days(90, 65536)).toBe(-1);
});

it('preserves the previous-hour baseline, status and all thresholds across 64 KiB windows', () => {
  const states = new Map<number, MonitorIncident['state']>();
  for (const n of [0, 1, 12, 63, 64, 65, 300, 1023, 1024, 1025, 2028]) {
    for (const gap of [1, 5]) {
      const bins = new Map<number, Counters>();
      for (let i = 0; i < n; i++) {
        const at = (n - i) * WINDOW;
        if (gap > 1 && i % gap === 3) continue;
        const http = i % 3 === 0 ? 19 : i % 3 === 1 ? 20 : 100;
        bins.set(at, {
          http,
          http5xx: i % 3,
          httpMs: http * [100, 500, 499, 501, 1300, 100, 122][i % 7]!,
          voice: 10,
          jitterHigh: i % 5,
          leave: i % 2 ? 10 : 9,
          abnormal: i % 4,
          full: i % 51 === 0 ? 1 : 0,
        });
        if (i % 17 === 0) states.set(at, 'resolved');
        if (i % 13 === 0) states.set(at, 'acknowledged');
      }
      for (const start of [0, 13 * WINDOW, (n + 1) * WINDOW]) {
        bytes().fill(255);
        expect(incidentHistory(bins, start, states)).toEqual(referenceIncidents(bins, start, states));
      }
    }
  }
  expect(wasm.incident_windows(1025, 1, WINDOW)).toBe(-1);
  expect(wasm.incident_windows(10, 11, WINDOW)).toBe(-1);
});

it('keeps the first eight latency candidates and projects each acknowledgement exactly once after switching', () => {
  for (const n of [1023, 1024, 1025]) {
    for (const count of [8, 9]) {
      const bins = new Map<number, Counters>();
      const states = new Map<number, MonitorIncident['state']>();
      for (let i = 0; i < n; i++) {
        const at = (n - i) * WINDOW;
        const candidate = i % 20 === 0 && i / 20 < count;
        bins.set(at, { http: 50, httpMs: candidate ? 30000 : 5000, full: i === n - 1 ? 1 : 0 });
        if (candidate) states.set(at, i === 160 ? 'resolved' : 'acknowledged');
      }
      const actual = incidentHistory(bins, 0, states);
      expect(actual).toEqual(referenceIncidents(bins, 0, states));
      expect(actual.filter((item) => item.slow)).toHaveLength(count);
      expect(actual.at(-1)?.full).toBe(1);
    }
  }
});

it('keeps an inclusive previous hour for a late burst with 511, 512 or 513 rows remaining', () => {
  for (const left of [511, 512, 513]) {
    const bins = new Map<number, Counters>();
    for (let t = 1024; t > 0; t--) bins.set(t * WINDOW, { http: 50, httpMs: t > 1016 || t === left ? 30000 : 5000 });
    const at = left * WINDOW;
    const states = new Map<number, MonitorIncident['state']>([[at, 'resolved']]);
    const result = incidentHistory(bins, at, states);
    expect(result).toEqual(referenceIncidents(bins, at, states));
    expect(result.at(-1)).toEqual({ at, state: 'resolved', slow: { ms: 600, baseline: 100 } });
  }
});

it('counts a baseline exactly 12 windows behind a candidate at either side of a chunk boundary', () => {
  // Eight scalar candidates precede the first batch of 1,012 rows.
  for (const candidate of [8 + 1011, 8 + 1012]) {
    const at = (1040 - candidate) * WINDOW;
    for (const requests of [49, 50]) {
      const bins = new Map<number, Counters>();
      for (let i = 0; i < 1040; i++) bins.set((1040 - i) * WINDOW, i < 9 ? { http: 20, httpMs: 10000 } : {});
      bins.set(at, { http: 20, httpMs: 10000 });
      bins.set(at - 12 * WINDOW, { http: requests, httpMs: requests * 249 });
      bins.set(at - 13 * WINDOW, { http: 200, httpMs: 200000 });
      expect(incidentHistory(bins, at, new Map())).toEqual(
        requests === 49 ? [] : [{ at, state: 'open', slow: { ms: 500, baseline: 249 } }],
      );
    }
  }
});
