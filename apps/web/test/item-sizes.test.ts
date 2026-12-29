import '@tangwong/protocol/pack-sizes';
import { ITEM_SIZES, itemSize, itemSolids, TABLE_BACK_ROWS, UNDER_SOLIDS } from '@tangwong/protocol';
import { beforeAll, describe, expect, it } from 'vitest';
import * as A from '../src/art/art.js';
import { DECOR, decorPic, decorSolids, decorTurns, ensurePacks } from '../src/art/decor';

// The house server judges furniture by its footprint without the catalog (packages/protocol/src/item-sizes.ts). Its table must say
// what the catalog says: when this fails, a catalog item was added or changed, and the table's line for it needs the same numbers.

describe('the shared item sizes are the catalog', () => {
  // the pack pieces join the catalog (and the size table) when their lists load
  beforeAll(() => ensurePacks());

  it('has exactly the catalog items', () => {
    expect(Object.keys(ITEM_SIZES).sort()).toEqual(DECOR.map((d) => d.id).sort());
  });

  it('gives every item and every view the picture size the catalog draws, and the kind', () => {
    for (const d of DECOR) {
      const k = d.kind === 'stand' ? 's' : d.kind === 'floor' ? 'f' : 'w';
      for (let t = 0; t < decorTurns(d); t++) {
        const p = decorPic(d, t);
        expect(itemSize(d.id, t), `${d.id} view ${t}`).toEqual({ w: p.w, h: p.h, k });
      }
      // a stretched table takes its own size
      if (d.stretch) expect(itemSize(d.id, 0, 90, 60)).toMatchObject({ w: 90, h: 60 });
      else expect(itemSize(d.id, 0, 90, 60), d.id).toMatchObject({ w: d.w, h: d.h });
    }
  });

  it('blocks walking with the same boxes as the catalog, for every item and view', () => {
    for (const d of DECOR) {
      for (let t = 0; t < decorTurns(d); t++) {
        const want = decorSolids(d, 100, 200, t).map(([x, y, w, h]) => ({ x0: x, y0: y, x1: x + w, y1: y + h }));
        expect(itemSolids(d.id, 100, 200, t), `${d.id} view ${t}`).toEqual(want);
      }
    }
  });

  it('the under-house solids the migration knows are the map v2 ones', () => {
    A.useMap('v2');
    try {
      for (const s of UNDER_SOLIDS)
        expect(
          A.SOLIDS.some((q) => q.join() === s.join()),
          `solid ${s}`,
        ).toBe(true);
    } finally {
      A.useMap('v1');
    }
  });
});

describe('desks and tables block over their whole top', () => {
  it('a table blocks its picture but the back rows, a lamp or a chair keeps its 6 px foot', () => {
    // 'desk-plain' is 32 x 21 and 'table-wood' 46 x 39: both are walked around, not through
    const [desk] = itemSolids('desk-plain', 100, 200);
    expect(desk).toEqual({ x0: 100, y0: 200 - 15, x1: 132, y1: 200 });
    const [wood] = itemSolids('table-wood', 0, 100);
    expect(wood!.y1 - wood!.y0).toBe(39 - TABLE_BACK_ROWS);
    // a stretched table's own size counts
    const [wide] = itemSolids('table-wood', 0, 100, 0, 80, 50);
    expect(wide).toEqual({ x0: 0, y0: 100 - (50 - TABLE_BACK_ROWS), x1: 80, y1: 100 });
    // not tables: the old foot
    const [lamp] = itemSolids('amp', 0, 50);
    expect(lamp!.y1 - lamp!.y0).toBe(6);
  });

  it('the client catalog blocks the same box as the house', () => {
    const d = DECOR.find((x) => x.id === 'desk-plain')!;
    const [foot] = decorSolids(d, 100, 200);
    expect(foot).toEqual([100, 200 - 15, 32, 15]);
  });
});
