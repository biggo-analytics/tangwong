import { deskTable, isDeskItem, MAX_DECOR, ridersOf, tableSize } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { furniture } from '../scripts/activity-fixtures';
import { furnitureLinks, restoreSpots } from '../src/furniture-rust';
import { looseDeskChair } from '../src/layout-rust';
import { wasm } from '../src/wasm';

it('matches a desk snapshot including overlapping, loose and assigned riders in original order', () => {
  for (const n of [1, 4, 75, 76]) {
    const rows = furniture(n);
    if (n > 1) {
      rows[1]!.w = 120;
      rows[7]!.desk = rows[0]!.id;
    }
    const { chairs, contents } = furnitureLinks(rows);
    const desks = new Set(rows.filter((p) => isDeskItem(p.item)).map((c) => deskTable(c, rows)));
    for (const row of rows) {
      const chair = row.desk === undefined ? looseDeskChair(row, rows) : rows.find((c) => c.id === row.desk);
      expect(chairs.get(row.id)).toBe(chair);
      if (tableSize(row.item))
        expect(contents.get(row.id)).toEqual(ridersOf(row, rows, desks.has(row)).map((q) => q.id));
      if (isDeskItem(row.item))
        expect(contents.get(row.id) ?? []).toEqual(rows.filter((p) => p.desk === row.id).map((q) => q.id));
    }
  }
  expect(wasm.furniture_links(301, 1)).toBe(-1);
});

it('preserves rider order across full bytes, empty bytes and a partially filled final byte', () => {
  const [chair, table, plant] = furniture(1);
  for (const n of [8, 9, 16, 17, 31, 298]) {
    const riders = Array.from({ length: n }, (_, i) => ({
      ...plant!,
      id: plant!.id + i,
      x: plant!.x + (i < 8 || i === n - 1 || i === 16 ? 0 : 999),
    }));
    const rows = [chair!, table!, ...riders];
    const expected = ridersOf(table!, rows, true).map((p) => p.id);
    expect(expected.length).toBeGreaterThanOrEqual(8);
    expect(furnitureLinks(rows).contents.get(table!.id)).toEqual(expected);
  }
});

it('reserves successful restores only, with exact catalog and foot matches across the cap', () => {
  const rows = furniture(75);
  for (const n of [0, 7, 8, 200, 300, 301]) {
    const candidates = Array.from({ length: n }, (_, i) => ({
      id: i + 10,
      item: i === 0 ? 'desk-plain' : 'lamp',
      x: Math.floor(i / 2),
      y: 5,
    }));
    for (const count of [0, 100, 299, 300]) {
      const live = rows.slice(0, count);
      const spots = live.filter((p) => p.desk === undefined);
      const ids = [];
      for (const c of candidates) {
        if (count + ids.length >= MAX_DECOR) break;
        if (!spots.some((p) => p.x === c.x && p.y === c.y && p.item === c.item)) {
          spots.push(c);
          ids.push(c.id);
        }
      }
      expect([...restoreSpots(live, candidates)]).toEqual(ids);
    }
  }
  expect(wasm.furniture_restore(301, 1, 2)).toBe(-1);
});

it('retains chair precedence and ignores orphaned child references on older layouts', () => {
  for (const n of [1, 4]) {
    const rows = furniture(n);
    rows[0]!.item = 'office-chair-table';
    rows.push({ id: 2, item: 'plant', x: 0, y: 0, desk: rows[2]!.id });
    const links = furnitureLinks(rows);
    expect(links.contents.get(rows[0]!.id)).toEqual([rows[3]!.id]);
    expect(links.contents.has(rows[2]!.id)).toBe(false);
  }
});
