import { beforeAll, describe, expect, it } from 'vitest';
import pAnimals from '../../../packages/protocol/src/pack/animals.json';
import pCrops from '../../../packages/protocol/src/pack/farm-crops.json';
import pFences from '../../../packages/protocol/src/pack/farm-fences.json';
import pProps from '../../../packages/protocol/src/pack/farm-props.json';
import { DECOR_BY_ID, ensurePacks } from '../src/art/decor';
import animals from '../src/art/pack/animals.json';
import farmCrops from '../src/art/pack/farm-crops.json';
import farmFences from '../src/art/pack/farm-fences.json';
import farmProps from '../src/art/pack/farm-props.json';

// The pack pieces (src/art/pack/<group>.json, written by tangwong-art/tools/pack_items.py) read their sizes from these lists, not from the
// private pictures, so these checks hold with placeholder art too.
/** [id, x, y, w, h, flags, th, en, category, other views as [x, y, w, h]] */
type Row = [
  string,
  number,
  number,
  number,
  number,
  string,
  string,
  string,
  string,
  [number, number, number, number][]?,
];
const GROUPS = { 'farm-props': farmProps, 'farm-crops': farmCrops, 'farm-fences': farmFences, animals };

describe('the pack pieces', () => {
  beforeAll(() => ensurePacks());

  for (const [name, g] of Object.entries(GROUPS)) {
    it(`${name}: the house server's sizes are the web client's`, () => {
      const p = { 'farm-props': pProps, 'farm-crops': pCrops, 'farm-fences': pFences, animals: pAnimals }[
        name as keyof typeof GROUPS
      ];
      const rows = g.items as unknown as Row[];
      expect(p).toEqual(
        Object.fromEntries(
          rows.map(([id, , , w, h, f, , , , v]) => [id, v?.length ? [w, h, f, v.map((r) => [r[2], r[3]])] : [w, h, f]]),
        ),
      );
    });

    it(`${name}: every piece is on its sheet, apart from the others, with a Thai and an English name`, () => {
      const [sw, sh] = g.sheet as [number, number];
      const items = g.items as unknown as Row[];
      expect(items.length).toBeGreaterThan(5);
      for (const [id, x, y, w, h, fl, th, en] of items) {
        expect(id, id).toMatch(/^[a-z0-9-]{1,40}$/);
        expect(x + w, id).toBeLessThanOrEqual(sw);
        expect(y + h, id).toBeLessThanOrEqual(sh);
        expect('sfn', id).toContain(fl);
        expect(th.length && en.length, id).toBeTruthy();
        const d = DECOR_BY_ID.get(id)!;
        expect(d, id).toMatchObject({ x, y, w, h, th, en });
        expect(d.own?.w, id).toBe(sw);
      }
      // every picture of every piece (the main one and each other view) is on the sheet and apart from the rest
      const rects = items.flatMap(
        ([id, x, y, w, h, , , , , v]) =>
          [[id, x, y, w, h], ...(v ?? []).map((r) => [id, ...r])] as [string, number, number, number, number][],
      );
      for (const [id, x, y, w, h] of rects) {
        expect(x + w, id).toBeLessThanOrEqual(sw);
        expect(y + h, id).toBeLessThanOrEqual(sh);
      }
      rects.sort((p, q) => p[2] - q[2]);
      for (let i = 0; i < rects.length; i++)
        for (let j = i + 1; j < rects.length && rects[j]![2] < rects[i]![2] + rects[i]![4]; j++) {
          const [a, ax, ay, aw, ah] = rects[i]!;
          const [b, bx, by, bw, bh] = rects[j]!;
          const apart = ax + aw <= bx || bx + bw <= ax || ay + ah <= by || by + bh <= ay;
          expect(apart, `${a} and ${b} overlap on the sheet`).toBe(true);
        }
    });
  }
});
