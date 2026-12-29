import { PREFABS } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { DECOR_BY_ID, decorPic } from '../src/art/decor';
import space from '../src/art/space.json';

describe('the space theme', () => {
  it('has its own furniture on one sheet, no two pictures over each other', () => {
    const [w, h] = space.sheet as [number, number];
    for (const [i, a] of space.items.entries()) {
      expect(DECOR_BY_ID.get(a.id)?.own?.w).toBe(w);
      expect(a.x + a.w).toBeLessThanOrEqual(w);
      expect(a.y + a.h).toBeLessThanOrEqual(h);
      for (const b of space.items.slice(i + 1))
        expect(a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y).toBe(false);
    }
  });

  it('places only catalog pieces, each at the size of its picture', () => {
    const rooms = PREFABS.filter((p) => p.id.startsWith('space-'));
    expect(rooms).toHaveLength(6);
    for (const q of rooms.flatMap((p) => p.pieces)) {
      const d = DECOR_BY_ID.get(q.item);
      expect(d, q.item).toBeTruthy();
      const pic = decorPic(d!, q.turn ?? 0);
      expect([q.item, q.w, q.h, q.kind]).toEqual([q.item, pic.w, pic.h, d!.kind]);
    }
  });
});
