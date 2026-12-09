import { ITEM_SIZES, itemSize, itemSolids, UNDER_SOLIDS } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import * as A from '../src/art/art.js';
import { DECOR, decorPic, decorSolids, decorTurns } from '../src/art/decor';

// The house server judges furniture by its footprint without the catalog (packages/protocol/src/item-sizes.ts). Its table must say
// what the catalog says: when this fails, a catalog item was added or changed, and the table's line for it needs the same numbers.

describe('the shared item sizes are the catalog', () => {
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
