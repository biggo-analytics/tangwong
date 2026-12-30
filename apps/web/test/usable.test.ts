import { describe, expect, it } from 'vitest';
import { DECOR_BY_ID } from '../src/art/decor';
import type { PlacedDecor } from '../src/world/engine';
import { nearestUse } from '../src/world/usable';

/** Garden soil in rows and columns, this far apart (map px). */
const soil = (step: number) => {
  const d = { ...DECOR_BY_ID.get('bench-wood-long')!, id: 'fm-soil-wet-1', w: 16, h: 16 };
  return [0, 1, 2].flatMap((r) =>
    [0, 1, 2].map((c) => ({
      p: { id: r * 3 + c + 1, item: d.id, x: 100 + c * step, y: 100 + r * step } as PlacedDecor,
      d,
    })),
  );
};

describe('what E is for', () => {
  // soil that touches, and the beds of the ready-made garden
  for (const step of [16, 24])
    it(`is the plot I stand at, in rows ${step} px apart`, () => {
      const plots = soil(step);
      // where the engine puts somebody who works at a plot: at its back edge
      for (const { p } of plots) expect(nearestUse(plots, { x: p.x + 8, y: p.y - 12 }, () => 'รดน้ำ')?.p.id).toBe(p.id);
    });

  it('leaves out soil that is not one of the plots of the garden, and what is out of reach', () => {
    const plots = soil(24);
    const only = (id: number) => (p: PlacedDecor) => (p.id === id ? 'รดน้ำ' : null);
    expect(nearestUse(plots, { x: 108, y: 100 }, only(2))?.p.id).toBe(2);
    expect(nearestUse(plots, { x: 108, y: 100 }, only(9))).toBeNull();
    expect(nearestUse(plots, { x: 108, y: 40 }, () => 'รดน้ำ')).toBeNull();
  });
});
