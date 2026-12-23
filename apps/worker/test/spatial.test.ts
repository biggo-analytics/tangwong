import { isPrivateZone, TILE } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import {
  admitMove,
  BATCH_FORWARD,
  BATCH_REFRESH,
  canHear,
  containsFoot,
  containsRect,
  containsTile,
  INTEREST_RADIUS,
  intersection,
  NEAR_RADIUS,
  planRelays,
  REFRESH,
  relayFlags,
  seesShare,
} from '../src/spatial';

it('keeps near chat and pen visibility distinct across public, private and built zones', () => {
  expect(NEAR_RADIUS).toBe(160);
  const zones = ['yard', 'under', 'meet', 'whisper', 'upstairs', 'rooftop', 'backyard', 'rm3', 'rm03', 'rm45'];
  const viewer = { x: -10, y: -100, sid: 1, call: false };
  for (const first of zones) {
    for (const second of zones) {
      const a = { ...viewer, zone: first };
      // 96² + 128² = 160². The next point lies just beyond the edge.
      for (const dx of [0, 96, 96.01, 1000]) {
        const b = { ...viewer, x: viewer.x + dx, y: viewer.y + 128, sid: 2, zone: second };
        const audible = isPrivateZone(first) || isPrivateZone(second) ? first === second : dx <= 96;
        expect(canHear(a, b)).toBe(audible);
        expect(seesShare(a, b)).toBe(audible);
      }
    }
  }
  const a = { ...viewer, zone: 'rm1', call: true };
  const b = { ...viewer, zone: 'rm2', sid: 2 };
  expect(seesShare(a, b)).toBe(false);
  expect(seesShare(b, a)).toBe(false);
  expect(seesShare(a, { ...b, call: true })).toBe(true);
  expect(canHear(a, { ...b, call: true })).toBe(false);
  expect(seesShare(a, { ...b, sid: a.sid })).toBe(true);
});

it('relays only in range, refreshes on entry, and batches only for the receiving browser', () => {
  expect(INTEREST_RADIUS).toBe(640);
  const p = { x: -200, y: 300 };
  for (const online of [2, 11, 12, 50]) {
    for (const moveBatch of [undefined, false, true]) {
      for (const batch of [undefined, false, true]) {
        const recipient = { ...p, batch };
        const now = { x: p.x + 384, y: p.y + 512, moveBatch };
        const outside = { ...now, x: now.x + 1 };
        const forward = 1 | (online >= 12 && batch ? BATCH_FORWARD : 0);
        const refresh = REFRESH | (online >= 12 && moveBatch ? BATCH_REFRESH : 0);
        expect(relayFlags(outside, now, recipient, online)).toBe(0);
        expect(relayFlags(now, now, recipient, online)).toBe(forward);
        expect(relayFlags(now, outside, recipient, online)).toBe(forward | refresh);
      }
    }
  }
});

it('matches the prior two rolling windows across old attachments, hibernation, clock shifts and bursts', () => {
  type History = { lastMove: number; moveTimes?: number[] };
  const epoch = 1_800_000_000_000;
  const histories: History[] = [
    { lastMove: 0 },
    { lastMove: epoch - 100 },
    { lastMove: epoch, moveTimes: [] },
    { lastMove: epoch, moveTimes: [epoch - 1000, epoch - 199, epoch - 100, epoch] },
  ];
  for (const history of histories) {
    let actual = structuredClone(history);
    const expected = structuredClone(history);
    let now = epoch;
    for (let i = 0; i < 100; i++) {
      now += [0, 0, -1, 1, 1, 199, 0, 1, 200, 3, 2, 0, 1, 199, 1, 1, 999, 1000][i % 18]!;
      const times = expected.moveTimes ?? (expected.lastMove ? [expected.lastMove] : []);
      while (times.length && times[0]! <= now - 1000) times.shift();
      const allowed = times.length < 10 && (times.length < 3 || times[times.length - 3]! <= now - 200);
      if (allowed) {
        times.push(now);
        expected.moveTimes = times;
        expected.lastMove = now;
      }
      expect(admitMove(actual, now)).toBe(allowed);
      expect(actual).toEqual(expected);
      if (i % 5 === 0) actual = structuredClone(actual);
    }
  }
});

it('uses half-open tile edges and the previous pixel for a furniture foot on a shared wall', () => {
  const room = { x: -2, y: -1, w: 3, h: 5 };
  for (const x of [-2 * TILE - 1, -2 * TILE, -1, 0, TILE - 1, TILE]) {
    for (const y of [-TILE, -TILE + 1, 0, 1, 4 * TILE, 4 * TILE + 1]) {
      const tx = Math.floor(x / TILE);
      const ty = Math.floor((y - 1) / TILE);
      const inside = tx >= -2 && tx < 1 && ty >= -1 && ty < 4;
      expect(containsFoot(room, x, y)).toBe(inside);
      expect(containsTile(room, { x: tx, y: ty })).toBe(inside);
    }
  }
});

it('preserves full containment and positive-area land intersections across scratch buffer reuse', () => {
  const room = { x: -2, y: -1, w: 3, h: 5 };
  const door = { x: 0, y: 1, w: 1, h: 3 };
  const crossing = { ...door, w: 2 };
  expect(containsRect(room, room)).toBe(true);
  expect(containsRect(room, door)).toBe(true);
  expect(containsRect(room, crossing)).toBe(false);
  const cut = intersection(room, crossing);
  expect(intersection(crossing, room)).toEqual(door);
  expect(intersection(room, { ...door, x: 1 })).toBeNull();
  expect(intersection(room, { ...door, y: 4 })).toBeNull();
  expect(intersection(room, room)).toEqual(room);
  expect(admitMove({ lastMove: 42 }, 43)).toBe(true);
  expect(cut).toEqual(door);
});

it('plans a mixed house once while preserving individual decisions after scratch reuse', () => {
  const previous = { x: -640, y: -100 };
  for (const count of [2, 11, 12, 49, 50]) {
    const peers = Array.from({ length: count }, (_, i) => ({ x: i * 43 - 640, y: 100 - i, batch: i % 2 === 0 }));
    const me = { x: 1, y: 18, moveBatch: true };
    const result = planRelays(me, previous, peers, new Uint8Array(count));
    intersection({ x: 0, y: 0, w: 2, h: 2 }, { x: 1, y: 1, w: 1, h: 1 });
    expect(Array.from(result)).toEqual(peers.map((p) => relayFlags(me, previous, p, count)));
  }
});
