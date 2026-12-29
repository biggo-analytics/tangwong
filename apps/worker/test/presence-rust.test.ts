import { isPrivateZone, STALE_MS } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { emptyMeetings, nextStale, presenceCounts, staleTabs } from '../src/presence-rust';
import { addSpan, addSpans } from '../src/usage';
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

it('names when a silent tab can next be let go: at most one look too late, and not over and over', () => {
  const start = 1_000_000_000_000;
  const lone = 900_000;
  const again = 30_000;
  let seed = 7;
  const random = (n: number) => {
    seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
    return (seed >>> 8) % n;
  };
  for (let round = 0; round < 300; round++) {
    // whole steps, so that two tabs of a person are often heard from in the same millisecond
    const heard = Array.from({ length: 1 + random(8) }, () => (random(4) ? start - random(20) * 50_000 : undefined));
    const ping = (ws: number) => heard[ws];
    let tabs = heard.map((_, ws) => ({
      ws,
      p: { uid: `u${random(4)}`, seen: start - random(20) * 50_000, ...(random(5) ? { tab: `tab-${ws}` } : {}) },
    }));
    let now = start;
    const sweep = () => {
      const gone = staleTabs(tabs, now, lone, ping);
      tabs = tabs.filter((t) => !gone.includes(t.ws));
    };
    sweep();
    let wakes = 0;
    // nobody is heard from again: every tab that ever pinged goes
    while (tabs.some((t) => ping(t.ws) !== undefined)) {
      const next = nextStale(tabs, now, lone, again, ping);
      expect(next).toBeGreaterThan(now);
      expect(staleTabs(tabs, next - again - 1, lone, ping)).toEqual([]);
      now = next;
      sweep();
      wakes++;
    }
    expect(wakes).toBeLessThan(60);
  }
  const at = (tabs: { uid: string; tab?: string }[], last?: number) =>
    nextStale(
      tabs.map((p, ws) => ({ ws, p })),
      start,
      lone,
      again,
      () => last,
    ) - start;
  // a live tab, two of one person, one that has not pinged yet, and an old client that never will
  expect(at([{ uid: 'a', tab: '1' }], start - 20_000)).toBe(lone - 20_000 + 1);
  expect(
    at(
      [
        { uid: 'a', tab: '1' },
        { uid: 'a', tab: '2' },
      ],
      start - 20_000,
    ),
  ).toBe(STALE_MS - 20_000 + 1);
  expect(at([{ uid: 'a', tab: '1' }])).toBe(lone + 1);
  expect(at([{ uid: 'a' }])).toBe(Number.POSITIVE_INFINITY);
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

it('opens only empty locks on reconnect, including repeated tabs and a full set of rooms', () => {
  for (const n of [0, 1, 5, 6, 10, 41, 256]) {
    const rooms = Array.from({ length: n }, (_, i) => (i === 0 ? 'meet' : `rm${i}`));
    for (const count of [0, 1, 20, 50, 128]) {
      const tabs = Array.from({ length: count }, (_, i) => ({ p: { zone: i % 3 ? 'meet' : `rm${i}` } }));
      const actual = emptyMeetings(tabs, rooms);
      bytes().fill(255, 0, 256);
      expect(actual).toEqual(rooms.filter((zone) => !tabs.some(({ p }) => p.zone === zone)));
    }
  }
});

it('batches active media with the sums of single writes, per day and for restored sessions', () => {
  const day = 86_400_000;
  /** What a list of writes adds up to for each person, day and key. */
  const sums = (writes: unknown[][]) => {
    const all: Record<string, number> = {};
    for (const [uid, at, key, value] of writes) {
      const id = `${uid} ${at} ${key}`;
      all[id] = (all[id] ?? 0) + (value as number);
    }
    return all;
  };
  const midnight = Date.UTC(2026, 11, 23, 17);
  const rows: unknown[][] = [];
  const sql = {
    exec(_query: string, ...args: unknown[]) {
      rows.push(args);
    },
  } as unknown as SqlStorage;
  for (const count of [0, 1, 8, 50, 128]) {
    for (const age of [0, 1, 499, 500, 501, day, day + 1, day * 93]) {
      const now = midnight + 500;
      const spans = Array.from({ length: count }, (_, i) => ({
        uid: String(i % 5),
        from: midnight - age + (i % 3),
        flags: i % 8,
        keys: ['z.meeting', 'desk'],
      }));
      const expected = { micSec: 0, camSec: 0, shareSec: 0 };
      for (const span of spans) {
        addSpan(sql, span.uid, span.from, now, span.keys);
        const sec = Math.round((now - span.from) / 1000);
        if (span.flags & 1) expected.micSec += sec;
        if (span.flags & 2) expected.camSec += sec;
        if (span.flags & 4) expected.shareSec += sec;
      }
      const wanted = sums(rows.splice(0));
      expect(addSpans(sql, spans, now)).toEqual(expected);
      const written = rows.splice(0);
      expect(sums(written)).toEqual(wanted);
      // one write for a person's day and key, however many tabs (a batch the kernel refuses writes span by span)
      if (count <= 127 && age <= day) expect(written).toHaveLength(Object.keys(wanted).length);
    }
  }
});
