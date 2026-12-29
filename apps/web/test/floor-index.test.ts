import { derive, EMPTY_LAYOUT } from '@tangwong/protocol';
import { expect, it, vi } from 'vitest';
import { DAY_MS } from '../src/art/decor';
import { type PlacedDecor, World } from '../src/world/engine';
import { type FootPiece, footBlocked, indexFeet } from '../src/world/table-top';

it('matches a full scan across row edges, multiple feet, carried pieces and table tops', () => {
  const items: FootPiece[] = [
    { id: 1, item: 'table-wood', x: 100, y: 32, w: 56, h: 96, solids: [[100, -60, 56, 92]] },
    {
      id: 2,
      item: 'chair',
      x: 162,
      y: 80,
      w: 64,
      h: 96,
      solids: [
        [162, -12.5, 6, 6],
        [204, 60, 8, 20],
        [200, 61, 4, 20],
      ],
    },
    { id: 3, item: 'rug', x: 0, y: 0, w: 200, h: 200, solids: [] },
  ];
  const blocked = indexFeet(items.map((p) => ({ p, w: p.w, h: p.h, solids: p.solids })));
  const check = (foot: [number, number, number, number]) => {
    for (const top of [false, true]) {
      for (const skip of [undefined, 1, 2]) {
        expect(blocked(foot, top, skip)).toBe(footBlocked(foot, top, items, skip));
      }
    }
  };
  for (const x of [90, 90.25, 100, 146, 146.5, 156, 165, 204]) {
    for (const y of [-64, -63.9, -32, -13, -6.5, -0.5, 28, 32, 59, 64, 80]) check([x, y, 10, 4]);
  }
  check([170, -100, 60, 180]);
});

// Exercise the real world queries without starting the renderer or opening a connection.
function scene(decor: PlacedDecor[]) {
  const send = vi.fn();
  const world: World = Object.create(World.prototype);
  Object.assign(world, {
    c: { house: { send, area: { value: 0 } }, me: { uid: 'me' } },
    layout: EMPTY_LAYOUT,
    geo: derive(EMPTY_LAYOUT),
    doors: [],
    zone: { value: { id: 'under' } },
    decor,
    liveCars: new Set(),
  });
  world.setDecorScope({ uid: 'me', canDecorate: true, staff: false });
  const view = world as unknown as { hits(x: number, y: number): boolean };
  return { world, send, view };
}

it('keeps duplicate order and live restore permissions while walking ignores only the carried piece', () => {
  const table = { id: 1, item: 'table-wood', x: 180, y: 160 };
  const right = { ...table, id: 2, x: 226 };
  const { world, send, view } = scene([table, right]);
  expect(world.duplicate(1)).toBe('ok');
  expect(send).toHaveBeenCalledWith({ t: 'decor.add', item: 'table-wood', x: 134, y: 160 });
  const left = { ...table, id: 3, x: 134 };
  expect(world.restoreBlocked([left, right, { ...table, desk: 4 }])).toEqual([2]);
  expect(view.hits(192, 159)).toBe(true);
  Object.assign(world, { carry: { piece: table } });
  expect(view.hits(192, 159)).toBe(false);
  expect(view.hits(232, 159)).toBe(true);
  world.setDecorScope({ uid: 'me', canDecorate: false, staff: false });
  expect(world.restoreBlocked([left])).toEqual([3]);
  world.setDecorScope({ uid: 'me', canDecorate: true, staff: false });
  Object.assign(world, { decor: [left], carry: null });
  expect(world.restoreBlocked([left, right])).toEqual([3]);
  expect(view.hits(192, 159)).toBe(false);
});

it('moves the trunk when the growth stage changes even with the same list', () => {
  const before = window.__decorNow;
  try {
    window.__decorNow = 0;
    const { view } = scene([{ id: 1, item: 'tree-round', x: 180, y: 160, at: Date.now() }]);
    expect(view.hits(211, 159)).toBe(true);
    window.__decorNow = 3 * DAY_MS;
    expect(view.hits(211, 159)).toBe(false);
    expect(view.hits(237, 159)).toBe(true);
  } finally {
    window.__decorNow = before;
  }
});
