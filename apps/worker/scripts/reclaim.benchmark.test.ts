import {
  type Anchor,
  EMPTY_LAYOUT,
  houseRect,
  type Layout,
  MAX_LAND_PLOTS,
  TILE,
  type TileRect,
} from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { checkLandDel, reclaimPlots, reclaimPlotsTS } from '../src/layout-rust';
import { containsRect } from '../src/spatial';
import { compare } from './compare';

// Reproduce the previous per-plot geometry calls using the same prepared SQL results.
// Storage reads and writes are counted separately in the workerd integration test.
function previous(layout: Layout, areas: readonly TileRect[], decor: readonly Anchor[]) {
  const remove: number[] = [];
  const current = { ...layout };
  for (const p of layout.land.filter((q) => areas.some((r) => containsRect(r, q))).reverse()) {
    if (!current.land.some((q) => q.id === p.id) || !checkLandDel(current, p.id, decor).ok) continue;
    current.land = current.land.filter((q) => q.id !== p.id);
    remove.push(p.id);
  }
  return remove;
}

for (const count of [1, 8, 32, MAX_LAND_PLOTS]) {
  for (const occupied of [false, true]) {
    const label = `${count} plots, ${occupied ? 'fused with corridor and decor' : 'empty chain'}`;
    it(`measures the complete reclamation decision without SQL for ${label}`, () => {
      const layout: Layout = occupied ? { ...EMPTY_LAYOUT, map: 'v2', fuse: true } : { ...EMPTY_LAYOUT };
      const root = houseRect(layout);
      const x = root.x + root.w;
      const y = root.y;
      layout.land = Array.from({ length: count }, (_, i) => ({ id: i + 1, x: x + 2 * i, y, w: 2, h: 8 }));
      const areas = [{ x, y, w: 2 * count, h: 8 }];
      const decor: Anchor[] = [];
      if (occupied) {
        layout.corridors = [{ id: 1, x, y, w: 2, h: 4, floor: 0 }];
        for (let i = 0; i < 64; i++)
          decor.push({ x: (root.x + (i % root.w)) * TILE, y: (root.y + (i % root.h)) * TILE + 1 });
        decor.push({ x: layout.land[Math.floor(count / 2)]!.x * TILE, y: (y + 5) * TILE });
      }
      const probe = (fn: typeof reclaimPlots) => () =>
        fn(layout, areas, decor).reduce((sum, id, i) => sum + id * (i + 1), 0);
      const expected = reclaimPlots(layout, areas, decor);
      for (const [version, reference] of [
        ['previous Worker', previous],
        ['single-snapshot TS', reclaimPlotsTS],
      ] as const) {
        expect(reference(layout, areas, decor)).toEqual(expected);
        compare(
          `reclaim ${label} vs ${version}`,
          Math.max(16, Math.ceil(8000 / (count * count))),
          probe(reference),
          probe(reclaimPlots),
        );
      }
    });
  }
}
