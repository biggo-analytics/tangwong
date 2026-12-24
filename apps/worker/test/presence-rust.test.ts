import { isPrivateZone, STALE_MS } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { presenceCounts, staleTabs } from '../src/presence-rust';
import { addSpan } from '../src/usage';
import { bytes } from '../src/wasm';

const meetings = ['meet', 'rm1', 'rm3'];
const zones = ['yard', 'whisper', 'common', ...meetings, 'rm2', 'rm3'];
const peers = Array.from({ length: 50 }, (_, i) => ({
  p: {
    zone: zones[i % zones.length]!,
    mic: i % 2 === 0,
    cam: i % 3 === 0,
    share: i % 4 === 0,
  },
}));

it('counts occupied rooms, media and private zones on successive full, small and empty snapshots', () => {
  for (const count of [50, 1, 12, 0, 30]) {
    const entries = peers.slice(0, count);
    const p = entries.map((e) => e.p);
    const sizes = meetings
      .map((z) => p.filter((x) => x.zone === z).length)
      .filter(Boolean)
      .sort((a, b) => b - a);
    const meeting = sizes.reduce((a, b) => a + b, 0);
    const yard = p.filter((x) => x.zone === 'yard').length;
    const priv = p.filter((x) => !meetings.includes(x.zone) && isPrivateZone(x.zone)).length;
    const actual = presenceCounts(entries, meetings);
    bytes().fill(255, 0, 100);
    expect(actual).toEqual({
      zones: { yard, private: priv, meeting, common: p.length - meeting - priv - yard },
      microphones: p.filter((x) => x.mic).length,
      cameras: p.filter((x) => x.cam).length,
      shares: p.filter((x) => x.share).length,
      meetingSizes: sizes,
    });
  }
  expect(() => presenceCounts(Array(128).fill(peers[0]), meetings)).toThrow(RangeError);
  expect(() => presenceCounts([], Array(254).fill('meet'))).toThrow(RangeError);
});

it('retains ties, lone sockets at the timeout and clients without pings while considering all tabs', () => {
  const now = 2_000_000;
  const lone = 900_000;
  const ages = [STALE_MS, STALE_MS + 1, lone, lone + 1, 0, 12, 400_000];
  for (const count of [0, 1, 2, 12, 50]) {
    const tabs = Array.from({ length: count }, (_, ws) => ({
      ws,
      p: { uid: String(ws % 9), seen: ws % 5 === 0 ? now - 450_000 : undefined },
    }));
    const stamp = (i: number) => (i % 6 === 0 ? undefined : now - ages[i % ages.length]!);
    const last = (i: number) => Math.max(stamp(i) ?? 0, tabs[i]!.p.seen ?? 0);
    const expected = tabs
      .filter(
        ({ ws, p }) =>
          stamp(ws) !== undefined &&
          now - last(ws) > (tabs.some((t) => t.p.uid === p.uid && last(t.ws) > last(ws)) ? STALE_MS : lone),
      )
      .map((t) => t.ws);
    let reads = 0;
    const result = staleTabs(tabs, now, lone, (ws) => {
      reads++;
      return stamp(ws);
    });
    expect(reads).toBe(count);
    expect(result).toEqual(expected);
  }
  const one = { p: { uid: 'x' }, ws: 1 };
  expect(staleTabs([one], now, lone, () => Number.NaN)).toEqual([]);
  expect(() => staleTabs(Array(128).fill(one), now, lone, () => 1)).toThrow(RangeError);
  expect(staleTabs([one, { ...one, ws: 2 }], now, lone, () => now - lone)).toEqual([]);
});

it('keeps rounded half-open time slices across multiple 92-day batches', () => {
  const rows: unknown[][] = [];
  const sql = {
    exec(_sql: string, ...args: unknown[]) {
      rows.push(args);
    },
  } as unknown as SqlStorage;
  const day = 86400000;
  const midnight = Date.UTC(2026, 11, 23, 17);
  addSpan(sql, 'u', midnight - 499, midnight + 185 * day + 500, ['mic', 'share', 'mic']);
  expect(rows).toHaveLength(372);
  for (let i = 0; i <= 185; i++) {
    for (const [j, key] of ['mic', 'share'].entries()) {
      expect(rows[i * 2 + j]).toEqual(['u', midnight + i * day, key, i === 185 ? 1 : 86400]);
    }
  }
  addSpan(sql, 'u', midnight, midnight, ['mic']);
  addSpan(sql, 'u', midnight, midnight + 1, []);
  addSpan(sql, 'u', midnight, Number.POSITIVE_INFINITY, ['mic']);
  expect(rows).toHaveLength(372);
});
