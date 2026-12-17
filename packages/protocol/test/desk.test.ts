import { describe, expect, it } from 'vitest';
import {
  DESK_TOP,
  deskPlace,
  deskSpot,
  deskSurface,
  deskTableInFront,
  deskTopWidth,
  officeChairFace,
  onDeskTop,
  ridersOf,
  tableSize,
  turnOffset,
} from '../src/desk';

// the office-8 layout: a desk (41 x 23) with its chair tucked in below it, the chair facing up (turn 2)
const desk = { item: 'desk-wide-beige', x: 72, y: 136 };
const chair = { item: 'office-chair-orange', x: 84, y: 153, turn: 2 };

describe('desk seats', () => {
  it('an office chair with a desk right in front of it (the way it faces) is a desk seat', () => {
    expect(officeChairFace('office-chair-orange', 2)).toBe('up');
    expect(deskTableInFront(chair, [desk])).toBe(true);
  });
  it('an office chair with nothing in front, a desk behind it or far away is not', () => {
    expect(deskTableInFront(chair, [])).toBe(false);
    expect(deskTableInFront({ ...chair, turn: 0 }, [desk])).toBe(false); // facing down: the desk is behind it
    expect(deskTableInFront({ ...chair, y: chair.y + 40 }, [desk])).toBe(false);
    expect(deskTableInFront({ ...chair, x: chair.x + 60 }, [desk])).toBe(false);
  });
  it('armchairs, sofas, dining chairs and stools are never desk seats', () => {
    for (const item of ['armchair-grey', 'sofa-grey', 'chair-side-red', 'chair-wood', 'stool-round-tan'])
      expect(deskTableInFront({ ...chair, item }, [desk])).toBe(false);
  });
  it('knows desks and tables but not lamps, phones or side tables', () => {
    expect(tableSize('desk-wide-white')).toEqual({ w: 41, h: 23 });
    expect(tableSize('table-wood')).toEqual({ w: 46, h: 39 });
    for (const item of ['desk-lamp', 'desk-phone', 'side-table', 'pc-setup-1', 'sofa-grey'])
      expect(tableSize(item)).toBeNull();
  });
  it('works for side views too', () => {
    // facing right (turn 3): a desk whose left edge is just in front of the chair
    const c = { item: 'office-chair-grey', x: 100, y: 80, turn: 3 };
    expect(deskTableInFront(c, [{ item: 'desk-straight-cream', x: 114, y: 78 }])).toBe(true);
    expect(deskTableInFront(c, [{ item: 'desk-straight-cream', x: 150, y: 78 }])).toBe(false);
  });
});

describe('a desk top', () => {
  const chairIn = { id: 5, item: 'office-chair-grey', x: 84, y: 153, turn: 2 };
  const table = { id: 4, item: 'desk-wide-beige', x: 72, y: 136 };
  it('the surface is the picture of the table minus its edge and its front', () => {
    expect(deskSurface(table)).toEqual({ x0: 73, x1: 112, y0: 114, y1: 130, baseMin: 119, baseMax: 129 });
  });
  it('a piece snaps inside the surface; outside the pointer it is not on the desk at all', () => {
    const s = deskSurface(table);
    expect(deskSpot(s, 12, 74, 120)).toEqual({ x: 73, base: 120, inside: true }); // pushed in from the left edge
    expect(deskSpot(s, 12, 200, 120).inside).toBe(false);
    expect(deskSpot(s, 12, 90, 60).inside).toBe(false);
    expect(deskSpot(s, 12, 90, 114).base).toBe(119); // the back edge: base line kept in range
  });
  it('only the feet count: tall pieces may reach over each other, feet may not share ground', () => {
    const s = deskSurface(table);
    const a = { x: 80, base: 125, w: 12 };
    expect(deskPlace(s, { x: 90, base: 125, w: 12 }, [a])).toBe('desk_overlap');
    expect(deskPlace(s, { x: 80, base: 120, w: 12 }, [a])).toBe('ok'); // same columns, other depth
    expect(deskPlace(s, { x: 93, base: 125, w: 12 }, [a])).toBe('ok');
    expect(deskPlace(s, { x: 60, base: 125, w: 12 }, [])).toBe('off_desk');
    expect(deskPlace(s, { x: 80, base: 140, w: 12 }, [])).toBe('off_desk');
  });
  it('the list knows the pieces that may lie on a desk, and a PC set of the room counts as on it', () => {
    expect(deskTopWidth('cactus-flower')).toBe(10);
    expect(deskTopWidth('pc-setup-2')).toBe(42); // ready-made rooms only
    expect(deskTopWidth('sofa-grey')).toBeUndefined();
    expect(new Set(DESK_TOP.map(([id]) => id)).size).toBe(DESK_TOP.length);
    const pc = { id: 6, item: 'pc-setup-1', x: 75, y: 127 };
    const all = [table, chairIn, pc];
    expect(onDeskTop(chairIn, all).map((p) => p.item)).toEqual(['pc-setup-1']);
    // a piece put there for another desk is not on this one
    expect(onDeskTop(chairIn, [table, chairIn, { ...pc, desk: 99 }])).toEqual([]);
    expect(ridersOf(table, all, true)).toEqual([pc]);
    expect(ridersOf(table, all, false)).toEqual([]); // a table that is nobody's desk carries nothing unless put there
  });
});

describe('turning an offset with a chair', () => {
  it('keeps it when the facing is the same and turns it with the chair otherwise', () => {
    expect(turnOffset('up', 'up', 6, -20)).toEqual({ dx: 6, dy: -20 });
    expect(turnOffset('up', 'down', 6, -20)).toEqual({ dx: -6, dy: 20 });
    // a piece in front of the chair stays in front, a piece to its right stays to its right
    expect(turnOffset('up', 'right', 0, -20)).toEqual({ dx: 20, dy: 0 });
    expect(turnOffset('up', 'right', 10, 0)).toEqual({ dx: 0, dy: 10 });
    expect(turnOffset('left', 'up', -20, 0)).toEqual({ dx: 0, dy: -20 });
  });
});
