import { describe, expect, it } from 'vitest';
import catalog from '../src/art/decor.json';

// The sink first shipped as the top 10 of its 14 rows, so its catalog tile showed a cut-off basin.
describe('the counter-top sink basin', () => {
  it('is the whole picture of the pack, basin and front edge included', () => {
    const d = catalog.items.find((i) => i.id === 'sink-basin-top')!;
    expect(d).toMatchObject({ w: 24, h: 14 });
    // inside the atlas, or the tile would be cut again
    expect(d.x + d.w).toBeLessThanOrEqual(catalog.size[0]!);
    expect(d.y + d.h).toBeLessThanOrEqual(catalog.size[1]!);
  });
});
