import { PREFABS } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { DECOR_BY_ID, decorTurns } from '../src/art/decor';

// The templates live in the protocol package and carry the picture size and kind they were authored with (the server
// does not know the catalog). This keeps them honest against the real catalog.
describe('prefab templates against the decor catalog', () => {
  for (const p of PREFABS) {
    it(`${p.id}: every piece is a real catalog item with the size, kind and view it says`, () => {
      for (const q of p.pieces) {
        const d = DECOR_BY_ID.get(q.item);
        expect(d, `${q.item} is in the catalog`).toBeTruthy();
        if (!d) continue;
        const turn = q.turn ?? 0;
        expect(turn).toBeLessThan(decorTurns(d));
        const pic = turn === 0 ? d : d.turns![turn - 1]!;
        expect({ item: q.item, w: q.w, h: q.h }).toEqual({ item: q.item, w: pic.w, h: pic.h });
        expect({ item: q.item, kind: q.kind }).toEqual({ item: q.item, kind: d.kind });
      }
    });
  }

  it('seats at desks face the desk, and nothing is a growing tree (those change over time)', () => {
    const office = PREFABS.find((p) => p.id === 'office-8')!;
    const chairs = office.pieces.filter((q) => q.item.startsWith('office-chair'));
    expect(chairs).toHaveLength(8);
    for (const c of chairs) expect(c.turn).toBe(2);
    // the suite's work half has a desk with its chair turned to it too
    const suite = PREFABS.find((p) => p.id === 'private-suite')!;
    const suiteChairs = suite.pieces.filter((q) => q.item.startsWith('office-chair'));
    expect(suiteChairs).toHaveLength(1);
    expect(suiteChairs[0]!.turn).toBe(2);
    for (const p of PREFABS) for (const q of p.pieces) expect(DECOR_BY_ID.get(q.item)?.grow).toBeUndefined();
  });
});
