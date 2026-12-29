import { FIGHT_ITEM_IDS } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { ITEM_PICS } from '../src/art/fight-items';

describe('fight item pictures', () => {
  it('has a picture for every item, with rows of one length and every letter in the palette', () => {
    for (const id of FIGHT_ITEM_IDS) {
      const pic = ITEM_PICS[id];
      expect(pic, id).toBeTruthy();
      const w = pic.rows[0]!.length;
      for (const row of pic.rows) {
        expect(row.length, `${id}: ${row}`).toBe(w);
        for (const c of row) if (c !== '.') expect(pic.pal[c], `${id}: ${c}`).toBeTruthy();
      }
    }
  });
});
