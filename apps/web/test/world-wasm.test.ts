import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { boxOnLand, derive, EMPTY_LAYOUT, type Layout } from '@tangwong/protocol';
import { afterEach, expect, it, vi } from 'vitest';
import * as loader from '../src/lib/browser-wasm';
import type { Rect } from '../src/world/auto-door';
import { nearestGrid, nearestRadial } from '../src/world/free-spot';
import { capWanted, nearestVoice, voiceCircles } from '../src/world/hearing';

const module = new WebAssembly.Module(readFileSync(join(__dirname, '../src/lib/generated/world.wasm')));
function useWorld() {
  const runtime = loader.instantiateWorld(module);
  const wasm = {
    ...runtime.wasm,
    world_grid: vi.fn(runtime.wasm.world_grid),
    world_grid_options: vi.fn(runtime.wasm.world_grid_options),
    world_radial_options: vi.fn(runtime.wasm.world_radial_options),
    world_radial: vi.fn(runtime.wasm.world_radial),
    world_proximity: vi.fn(runtime.wasm.world_proximity),
    world_links: vi.fn(runtime.wasm.world_links),
  };
  const get = vi.spyOn(loader, 'worldWasm').mockReturnValue({ ...runtime, wasm });
  return { get, wasm };
}
afterEach(() => vi.restoreAllMocks());

function scene(layout: Layout, solids: Rect[]) {
  const geo = derive(layout);
  const snapshot = () => ({ layout, solids });
  function free(x: number, y: number) {
    const l = x - 5,
      t = y - 4;
    return (
      boxOnLand(geo, l, t, 10, 4) &&
      !solids.some(([sx, sy, w, h]) => l < sx + w && l + 10 > sx && t < sy + h && t + 4 > sy)
    );
  }
  return { snapshot, free };
}

it('matches the original grid and spiral across plot joins, fractional obstacles, and a fused map', () => {
  const { wasm } = useWorld();
  for (const layout of [
    EMPTY_LAYOUT,
    { ...EMPTY_LAYOUT, map: 'v2' as const, fuse: true as const },
    { ...EMPTY_LAYOUT, land: [{ id: 1, x: -6, y: 0, w: 6, h: 8 }] },
  ]) {
    const { snapshot, free } = scene(layout, [
      [14.5, 17, 24, 32],
      [-50, 10, 36, 113],
      [89, 55, 61.5, 30],
      [208, 102, 64, 69],
    ]);
    for (const [x, y] of [
      [-48, 15],
      [-1.25, 62],
      [6, 6],
      [48, 18],
      [103, 62],
      [132, 78],
      [219, 146],
      [400, 430],
      [950, 600],
    ] as const) {
      const center = { x, y };
      const accept = (px: number, py: number) => free(px, py) && (px < 108 || px >= 130);
      let best = null;
      let d = Infinity;
      for (let j = -16; j <= 16; j += 2)
        for (let i = -16; i <= 16; i += 2) {
          if (!accept(x + i, y + j)) continue;
          const distance = Math.hypot(i, j);
          if (distance < d) {
            d = distance;
            best = { x: x + i, y: y + j };
          }
        }
      expect(nearestGrid(center, [-16, -16, 16, 16], 2, snapshot, accept)).toEqual(best);
      let rescued = null;
      outer: for (let r = 2; r <= 320; r += 2)
        for (let k = 0; k < 24; k++) {
          const px = x + Math.cos((k / 24) * Math.PI * 2) * r;
          const py = y + Math.sin((k / 24) * Math.PI * 2) * r;
          if (accept(px, py)) {
            rescued = { x: px, y: py };
            break outer;
          }
        }
      expect(nearestRadial(center, snapshot, accept)).toEqual(rescued);
    }
  }
  expect(wasm.world_grid).toHaveBeenCalledTimes(27);
  expect(wasm.world_radial).toHaveBeenCalled();
});

it('checks a proposed spot with the current locks, preserves tie order, and handles unavailable or oversized snapshots', () => {
  const { get, wasm } = useWorld();
  const center = { x: 70, y: 90 };
  const { snapshot } = scene(EMPTY_LAYOUT, []);
  const lock = (x: number, y: number) => x !== center.x || y !== center.y;
  const search = (floor: typeof snapshot) => nearestGrid(center, [-64, -64, 64, 64], 4, floor, lock);
  const expected = { x: 70, y: 86 };
  expect(search(snapshot)).toEqual(expected);
  expect(wasm.world_grid).toHaveReturnedWith(544);
  expect(nearestGrid(center, [-16, -16, 16, 16], 2, snapshot, () => false)).toBeNull();
  expect(search(() => ({ layout: EMPTY_LAYOUT, solids: Array<Rect>(2048).fill([1, 1, 1, 1]) }))).toEqual(expected);
  expect(wasm.world_grid).toHaveBeenCalledTimes(2);
  get.mockReturnValue(undefined);
  expect(search(snapshot)).toEqual(expected);
  expect(nearestRadial(center, snapshot, lock)).toEqual({ x: 72, y: 90 });
});

it('resolves duo ties and exact ring boundaries without changing the eligible audience', () => {
  const { wasm } = useWorld();
  for (const size of [1, 8, 12, 13, 30, 50, 128, 129]) {
    const all = Array.from({ length: size }, (_, i) => ({
      sid: i === 0 ? 0xffffffff : 1000 - i,
      x: i < 20 ? i % 4 : (i * 24) % 129,
      y: i < 20 ? i % 3 : (i * 32) % 173,
      ring: i < 13 ? 40 : [40, 72, 112, 160][i % 4]!,
    }));
    for (const self of all.slice(0, 6)) {
      const peers = [self, ...all.filter((p) => p !== self)];
      const circle = voiceCircles(peers, 40);
      const wanted = nearestVoice(self, peers);
      for (const p of [...peers.slice(1), { sid: 2000, x: 0, y: 0, ring: 40 }]) {
        const expected =
          Math.hypot(p.x - self.x, p.y - self.y) <= Math.min(self.ring, p.ring) &&
          (self.ring !== 40 || wanted === p.sid) &&
          (p.ring !== 40 || nearestVoice(p, peers) === self.sid);
        expect(circle(p.sid, p.x, p.y, p.ring)).toBe(expected);
      }
    }
  }
  expect(wasm.world_proximity).toHaveBeenCalledTimes(24);
});

it('uses the host at the circle edge and for non-wire coordinates', () => {
  const { wasm } = useWorld();
  const peers = Array.from({ length: 14 }, (_, i) => ({ sid: i + 1, x: -10 - i, y: -10, ring: 40 }));
  peers[0] = { sid: 1, x: 0, y: 0, ring: 112 };
  peers[1] = { sid: 2, x: 24, y: 32, ring: 40 };
  const check = () => voiceCircles(peers, 40)(2, peers[1]!.x, 32, 40);
  expect(check()).toBe(Math.hypot(24, 32) <= 40);
  peers[1]!.x = 24.01;
  expect(check()).toBe(false);
  peers[1]!.x = 23.99;
  expect(check()).toBe(true);
  expect(wasm.world_proximity).toHaveBeenCalledTimes(1);
});

it('reserves all microphones, even above the cap, and initiates the remaining links in the same order', () => {
  const { wasm } = useWorld();
  const info = (sid: number) => ({ sharing: sid % 7 === 0, dist: Math.hypot(sid % 4, sid % 3) });
  const linked = new Set([7, 8, 12, 15, 20, 27]);
  for (const n of [8, 11, 12, 13, 19, 30, 50, 128, 129]) {
    const ids = Array.from({ length: n }, (_, i) => n - i);
    const wanted = new Set(ids);
    for (const count of [0, 1, 7, 8, 10]) {
      const voices = new Set(ids.slice(-count || n));
      const rank = (sid: number) => (info(sid).sharing ? 0 : 2e6) + (linked.has(sid) ? 0 : 1e6) + info(sid).dist;
      const rest = ids.filter((sid) => !voices.has(sid)).sort((a, b) => rank(a) - rank(b) || a - b);
      const expected = n <= 8 ? ids : [...voices, ...rest.slice(0, Math.max(0, 8 - voices.size))];
      expect([...capWanted(wanted, info, linked, 8, voices)]).toEqual(expected);
    }
  }
  expect(wasm.world_links).toHaveBeenCalled();
});

it('uses a bounded alternative batch after a live rejection, even when the predicate reuses scratch memory', () => {
  const { wasm } = useWorld();
  const { snapshot, free } = scene(EMPTY_LAYOUT, []);
  const center = { x: 150, y: 150 };
  const predicate = vi.fn((x: number, y: number) => {
    loader.worldWasm()!.bytes().fill(0);
    return free(x, y) && x > center.x;
  });
  expect(nearestGrid(center, [-64, -64, 64, 64], 4, snapshot, predicate)).toEqual({ x: 154, y: 150 });
  expect(wasm.world_grid_options).toHaveBeenCalledOnce();
  expect(predicate).toHaveBeenCalledTimes(4);
  const lock = vi.fn((x: number, y: number) => {
    loader.worldWasm()!.bytes().fill(0);
    return free(x, y) && y > 150 && x > 153;
  });
  const angle = Math.PI / 12;
  expect(nearestRadial(center, snapshot, lock)).toEqual({ x: 150 + 4 * Math.cos(angle), y: 150 + 4 * Math.sin(angle) });
  expect(lock).toHaveBeenCalledTimes(26);
  expect(wasm.world_radial_options).toHaveBeenCalledOnce();
});

it('matches the reference beyond a clipped batch, for fractional offsets and with every destination refused', () => {
  const { get, wasm } = useWorld();
  const { snapshot, free } = scene(EMPTY_LAYOUT, [
    [120, 120, 15, 34],
    [151, 131, 6, 19],
  ]);
  const center = { x: 150.25, y: 150.5 };
  const search = (threshold: number) => {
    const accept = (x: number, y: number) => x > threshold && free(x, y);
    return [
      nearestGrid(center, [-64, -64, 64, 64], 4, snapshot, accept),
      nearestGrid(center, [-20.25, -21, 20, 21], 2, snapshot, accept),
      nearestRadial(center, snapshot, accept),
    ];
  };
  const cases = [151, 156, 171, 206, 1000];
  const actual = cases.map(search);
  expect(wasm.world_radial_options).toHaveBeenCalled();
  expect(wasm.world_grid_options).toHaveBeenCalled();
  get.mockReturnValue(undefined);
  expect(cases.map(search)).toEqual(actual);
});
