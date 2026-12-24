import { type MonitorIncident, TILE } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { groupDecor } from '../src/layout-rust';
import { type Counters, WINDOW } from '../src/metrics';
import { incidentHistory } from '../src/monitor-operations';
import { mergePeople } from '../src/people';
import { baselineLookup } from '../src/reports-rust';
import { containsFoot } from '../src/spatial';
import { wasm } from '../src/wasm';
import { compare } from './compare';
import { activity, originalPeople, referenceIncidents } from './house-fixtures';
import { historyBins } from './phase2-fixtures';

it('compares grouped contents with the previous per-point Worker calls, excluding SQL reads on both sides', () => {
  const pieces = Array.from({ length: 300 }, (_, i) => ({
    id: i,
    x: (i % 63) * TILE,
    y: (Math.floor(i / 7) - 20) * TILE,
  }));
  for (const n of [2, 8, 40]) {
    const rooms = Array.from({ length: n }, (_, i) => ({ x: (i % 8) * 8, y: Math.floor(i / 8) * 8 - 20, w: 9, h: 9 }));
    const before = () => rooms.map((r) => pieces.filter((d) => containsFoot(r, d.x, d.y)));
    const after = () => groupDecor(rooms, pieces);
    expect(after()).toEqual(before());
    const checksum = (groups: (typeof pieces)[]) => groups.reduce((sum, g) => sum + g.length + (g[0]?.id ?? 0), 0);
    compare(
      `decor groups (same 300 rows, ${n} rooms)`,
      200,
      () => checksum(before()),
      () => checksum(after()),
    );
  }
});

it('includes identity grouping and Thai sorting in both cross-house summaries', () => {
  for (const [homes, count, days] of [
    [2, 8, 7],
    [10, 30, 30],
    [60, 40, 90],
  ] as const) {
    const input = activity(homes, count, days);
    const run = (merge: typeof mergePeople) => () => {
      const r = merge(input);
      return (r.people[0]?.values.online ?? 0) + r.daily.reduce((sum, d) => sum + d.people + (d.values.visits ?? 0), 0);
    };
    expect(mergePeople(input)).toEqual(originalPeople(input));
    compare(
      `people ${homes} houses × ${count} members × ${days} days`,
      homes === 60 ? 3 : 30,
      run(originalPeople),
      run(mergePeople),
    );
  }
});

// Phase 3's detection and acknowledgement projection, with the same prepared
// SQL results and state map as the new path. Neither side measures storage.
function previousDetection(
  at: number,
  c: Counters,
  lookup: ReturnType<typeof baselineLookup>,
): MonitorIncident | undefined {
  const item: MonitorIncident = { at, state: 'open' };
  const { http = 0, http5xx = 0, httpMs = 0, voice = 0, jitterHigh = 0, leave = 0, abnormal = 0 } = c;
  const flags = wasm.incident_flags(http, http5xx, httpMs, voice, jitterHigh, leave, abnormal);
  if (flags & 1) item.failures = { n: http5xx, total: http };
  const baseline = flags & 2 ? lookup(at, httpMs / http) : undefined;
  if (baseline !== undefined) item.slow = { ms: Math.round(httpMs / http), baseline: Math.round(baseline) };
  if (flags & 4) item.jitter = { n: jitterHigh, total: voice };
  if (flags & 8) item.disconnect = { n: abnormal, total: leave };
  if (c.full) item.full = c.full;
  if (item.slow || item.failures || item.jitter || item.disconnect || item.full) return item;
}

function previousIncidents(bins: Map<number, Counters>, start: number, states: Map<number, MonitorIncident['state']>) {
  const baselines = baselineLookup(bins);
  const result: MonitorIncident[] = [];
  // newest first: the counters were read in descending order
  for (const [at, c] of bins) {
    if (at < start) continue;
    const item = previousDetection(at, c, baselines);
    if (item) result.push({ ...item, state: states.get(at) ?? 'open' });
  }
  return result;
}

it('measures sparse and recurring monitor incidents against the scalar Worker path', () => {
  for (const n of [300, 2028])
    for (const every of [5, 10000]) {
      const bins = historyBins(n, every);
      for (const [at, c] of bins)
        if (at % (WINDOW * 31) === 0) Object.assign(c, { leave: 10, abnormal: 3, voice: 10, jitterHigh: 3 });
      const start = 13 * WINDOW;
      const states = new Map<number, MonitorIncident['state']>([
        [31 * WINDOW, 'acknowledged'],
        [62 * WINDOW, 'resolved'],
      ]);
      const before = () => previousIncidents(bins, start, states);
      const after = () => incidentHistory(bins, start, states);
      const expected = referenceIncidents(bins, start, states);
      expect(before()).toEqual(expected);
      expect(after()).toEqual(expected);
      compare(
        `incident history ${n} windows, ${every === 5 ? 'recurring' : 'isolated'}`,
        n === 300 ? 300 : 60,
        () => before().length,
        () => after().length,
      );
    }
});
