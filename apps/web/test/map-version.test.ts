import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LEGACY_MAP2_V2, legacySet } from '@tangwong/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import * as A from '../src/art/art.js';
import { DECOR_BY_ID, decorPic } from '../src/art/decor';

// The first house's map comes in versions (packages/protocol/src/map.ts). v1 is the map every house made before versions has: its numbers
// and lists are the ones the old art.js had (test/fixtures/map-v1.json was dumped from that file before the change), v2 is the smaller
// under-house of a new house.
const v1 = JSON.parse(readFileSync(join(__dirname, 'fixtures/map-v1.json'), 'utf8'));

afterEach(() => A.useMap('v1'));

const overlap = (a: A.Rect, b: A.Rect) =>
  a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1];
const foot = (x: number, y: number): A.Rect => [x - 5, y - 4, 10, 4];
const walkable = (x: number, y: number) => !A.SOLIDS.some((s) => overlap(foot(x, y), s));

describe('map v1 (every house made before map versions)', () => {
  it('is the current map until a house says otherwise, and is exactly the old numbers and lists', () => {
    expect(A.MAP.ver).toBe('v1');
    expect(A.MAP.meet).toBe(true);
    expect(A.MAP.hammock).toBe(true);
    expect(A.MAP.gap).toBeNull();
    const now = {
      WW: A.WW,
      WH: A.WH,
      FX0: A.FX0,
      FY0: A.FY0,
      FX1: A.FX1,
      FY1: A.FY1,
      SOLIDS: A.SOLIDS,
      ZONES: A.ZONES,
      GAME_AREAS: A.GAME_AREAS,
      LABELS: A.LABELS,
      BULBS: A.BULBS,
      LIGHTS: A.LIGHTS,
      PROMPTS: A.PROMPTS,
      MEET_SEATS: A.MEET_SEATS,
      MEET_EXIT: A.MEET_EXIT,
      SPOTS: A.SPOTS,
      UNDER: A.UNDER,
      YARD: A.YARD,
      PROPS: A.PROPS.map((p) => p.y),
    };
    expect(JSON.parse(JSON.stringify(now))).toEqual(v1);
  });

  it('comes back exactly after a v2 house (the page can open another house)', () => {
    A.useMap('v2');
    expect(A.WW).toBe(592);
    A.useMap('v1');
    expect(A.WW).toBe(944);
    expect(
      JSON.parse(JSON.stringify({ SOLIDS: A.SOLIDS, ZONES: A.ZONES, LIGHTS: A.LIGHTS, PROMPTS: A.PROMPTS })),
    ).toEqual({
      SOLIDS: v1.SOLIDS,
      ZONES: v1.ZONES,
      LIGHTS: v1.LIGHTS,
      PROMPTS: v1.PROMPTS,
    });
    expect(A.PROPS.map((p) => p.y)).toEqual(v1.PROPS);
    expect(A.STATIC.width).toBe(944);
  });

  it('anything but v2 is the old map', () => {
    A.useMap('v2');
    A.useMap(undefined);
    expect(A.MAP.ver).toBe('v1');
    A.useMap('v2');
    A.useMap('v9');
    expect(A.MAP.ver).toBe('v1');
  });
});

describe('map v2 (a new house)', () => {
  it('is smaller, with no built-in meeting room, no hammock and no meeting chairs', () => {
    A.useMap('v2');
    expect(A.MAP).toMatchObject({ ver: 'v2', meet: false, hammock: false, gap: [384, 432] });
    expect([A.WW, A.WH, A.FX0, A.FY0, A.FX1, A.FY1]).toEqual([592, 448, 80, 64, 528, 320]);
    expect(A.STATIC.width).toBe(592);
    expect(A.ZONES.map((z) => z.id)).toEqual(['whisper', 'wdoor', 'board', 'tv', 'kitchen', 'stairs']);
    expect(A.ZONES.some((z) => z.act === 'meet')).toBe(false);
    expect(A.PROMPTS.meet).toBeUndefined();
    expect(A.PROMPTS.hammock).toBeUndefined();
    expect(A.LABELS.some((l) => l[2] === 'ห้องประชุม')).toBe(false);
    expect(A.MEET_SEATS).toEqual([]);
    expect(A.SPOTS.map((s) => s.id)).toEqual(['board']);
    expect(A.MAP.meetDoor).toBeNull();
  });

  it('has a 3-tile entrance in the back wall: solid either side, open between, floor and zones inside', () => {
    A.useMap('v2');
    for (const x of [392, 408, 424]) {
      expect(walkable(x, 40), `x ${x} in the gap`).toBe(true);
      expect(walkable(x, 70), `x ${x} just inside`).toBe(true);
    }
    for (const x of [300, 376, 440, 500]) expect(walkable(x, 40), `x ${x} in the wall`).toBe(false);
    // the way in from the top edge to the spawn
    for (let y = 8; y <= A.MAP.spawn.y; y += 4) expect(walkable(408, y), `y ${y}`).toBe(true);
    const z = [...A.ZONES].find(
      (q) => 408 >= q.r[0] && 408 < q.r[0] + q.r[2] && 100 >= q.r[1] && 100 < q.r[1] + q.r[3],
    );
    expect(z?.id ?? 'under').not.toBe('whisper');
  });

  it('spawns inside the under-house near the entrance, on open floor', () => {
    A.useMap('v2');
    const { x, y } = A.MAP.spawn;
    expect(x).toBeGreaterThanOrEqual(384);
    expect(x).toBeLessThan(432);
    expect(y).toBeGreaterThan(A.FY0);
    expect(y).toBeLessThan(A.FY1);
    expect(walkable(x, y)).toBe(true);
  });

  it('keeps every game set inside the floor and clear of the solids, the back wall pieces off the entrance', () => {
    A.useMap('v2');
    const sets = legacySet('v2').games.filter((p) => p.game);
    expect(sets.map((p) => p.game).sort()).toEqual(['chess', 'dummy', 'hos', 'makruk', 'pokdeng', 'spy', 'xo']);
    expect(sets).toHaveLength(LEGACY_MAP2_V2.filter((p) => p.game).length);
    for (const p of legacySet('v2').all) {
      expect(p.x, p.item).toBeGreaterThanOrEqual(A.FX0);
      expect(p.x, p.item).toBeLessThan(A.FX1);
      expect(p.y, p.item).toBeGreaterThan(A.FY0 - 16);
      expect(p.y, p.item).toBeLessThanOrEqual(A.FY1);
      // nothing hangs on the wall over the entrance
      const w = decorPic(DECOR_BY_ID.get(p.item)!, p.turn ?? 0).w;
      if (p.y <= A.FY0) expect(p.x >= 432 || p.x + w <= 384, `${p.item} at ${p.x}`).toBe(true);
    }
  });
});
