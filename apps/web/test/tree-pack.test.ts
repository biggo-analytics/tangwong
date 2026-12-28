import { describe, expect, it } from 'vitest';
import { DECOR_BY_ID, decorAs, GROW_STAGES } from '../src/art/decor';
import pack from '../src/art/trees.json';

// trees.json is written by tangwong-art/tools/pack_trees.py from the LimeZu pictures; the game reads sizes from it
// instead of from the (private) pictures, so these checks hold with placeholder art too.
describe('the pack trees', () => {
  it('grow through four stages, never shrinking, each as the catalog says', () => {
    expect(pack.kinds.length).toBeGreaterThanOrEqual(15);
    for (const k of pack.kinds) {
      expect(k.sizes, k.id).toHaveLength(GROW_STAGES);
      for (let i = 1; i < k.sizes.length; i++) {
        expect(k.sizes[i]![0]!, `${k.id} stage ${i + 1} width`).toBeGreaterThanOrEqual(k.sizes[i - 1]![0]!);
        expect(k.sizes[i]![1]!, `${k.id} stage ${i + 1} height`).toBeGreaterThanOrEqual(k.sizes[i - 1]![1]!);
      }
      const grows = DECOR_BY_ID.get(
        k.id === 'oak-green' ? 'tree-round' : k.id === 'pine-green' ? 'tree-pine' : `tree-${k.id}`,
      )!;
      expect(grows.grow).toBe(k.id);
      expect(decorAs(grows, 0, 0)).toMatchObject({ w: k.sizes[0]![0], h: k.sizes[0]![1], stage: 1 });
      expect(decorAs(grows, undefined, 0)).toMatchObject({ w: k.sizes[3]![0], h: k.sizes[3]![1] });
      expect(DECOR_BY_ID.get(`${grows.id}-sized`)).toMatchObject({ sized: true, grow: k.id });
    }
  });

  it('keep the old two ids: the green oak and the green pine', () => {
    expect(DECOR_BY_ID.get('tree-round')?.grow).toBe('oak-green');
    expect(DECOR_BY_ID.get('tree-pine')?.grow).toBe('pine-green');
  });

  it('put every tree that does not grow on one sheet, inside it and apart from each other', () => {
    const [sw, sh] = pack.sheet as [number, number];
    expect(pack.statics.length).toBeGreaterThan(100);
    expect(new Set(pack.statics.map((s) => s.id)).size).toBe(pack.statics.length);
    for (const s of pack.statics) {
      expect(s.x + s.w, s.id).toBeLessThanOrEqual(sw);
      expect(s.y + s.h, s.id).toBeLessThanOrEqual(sh);
      const d = DECOR_BY_ID.get(`tree-${s.id}`)!;
      expect(d, s.id).toMatchObject({ cat: 'plant', kind: 'stand', x: s.x, y: s.y, w: s.w, h: s.h });
      expect(d.own).toMatchObject({ w: sw, h: sh });
    }
    for (let i = 0; i < pack.statics.length; i++)
      for (let j = i + 1; j < pack.statics.length; j++) {
        const a = pack.statics[i]!;
        const b = pack.statics[j]!;
        const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
        expect(apart, `${a.id} and ${b.id} overlap on the sheet`).toBe(true);
      }
  });
});
