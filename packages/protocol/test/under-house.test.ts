import { describe, expect, it } from 'vitest';
import {
  deskTable,
  FUSE_GAP,
  fuseFits,
  itemPicture,
  LEGACY_BY,
  LEGACY_MAP2_V1,
  LEGACY_MAP2_V1_WIDE,
  LEGACY_MAP2_V2,
  LEGACY_MAP2_V2_WIDE,
  planFuse,
  planUnderHouse,
  UNDER_KEEP_OUT,
  UNDER_NEW,
  type UnderRow,
  underFits,
  underSeedMoves,
  underValid,
} from '../src';

let next = 1;
const row = (item: string, x: number, y: number, by = 'someone', more: Partial<UnderRow> = {}): UnderRow => ({
  id: next++,
  item,
  x,
  y,
  turn: 0,
  by,
  ...more,
});
const apply = (rows: UnderRow[], plan: ReturnType<typeof planUnderHouse>) =>
  rows.map((r) => {
    const m = plan.moves.find((q) => q.id === r.id);
    return m ? { ...r, x: m.x, y: m.y } : r;
  });
const oldSeeds = () => underSeedMoves().map((s) => row(s.item, s.from.x, s.from.y, LEGACY_BY));

describe('the under-house migration plan', () => {
  it('the old and the new first-house lists line up entry by entry', () => {
    expect(LEGACY_MAP2_V1_WIDE).toHaveLength(LEGACY_MAP2_V1.length);
    expect(LEGACY_MAP2_V2_WIDE).toHaveLength(LEGACY_MAP2_V2.length);
    for (const s of underSeedMoves()) expect(s.from.item).toBe(s.to.item);
  });

  it('moves every house piece from its old place to the new place of the same entry, and nothing else', () => {
    const rows = oldSeeds();
    const plan = planUnderHouse(rows);
    const moved = apply(rows, plan);
    expect(moved.map((r) => [r.item, r.x, r.y])).toEqual(underSeedMoves().map((s) => [s.item, s.to.x, s.to.y]));
    expect(plan.moves.every((m) => m.why === 'seed')).toBe(true);
    expect(plan.hide).toEqual([]);
    // the entries that did not change (the wall calendar and clock) are not touched
    expect(plan.moves.length).toBe(underSeedMoves().filter((s) => s.from.x !== s.to.x || s.from.y !== s.to.y).length);
  });

  it('leaves a house made after the shrink alone (its seeds are at the new places, even inside the whisper room)', () => {
    const rows = underSeedMoves().map((s) => row(s.item, s.to.x, s.to.y, LEGACY_BY));
    expect(planUnderHouse(rows)).toEqual({ moves: [], hide: [], kept: [] });
  });

  it('is idempotent: a second run over the result moves nothing', () => {
    const rows = [...oldSeeds(), row('sofa-1', 500, 200), row('plant-1', 420, 120), row('desk-plain', 470, 300)];
    const once = apply(rows, planUnderHouse(rows));
    expect(planUnderHouse(once)).toEqual({ moves: [], hide: [], kept: [] });
  });

  it('a house piece a person moved is judged like any other piece (and one on valid floor stays)', () => {
    const away = row('legacy-cooler', 500, 100, LEGACY_BY);
    const fine = row('legacy-stool-red', 150, 250, LEGACY_BY);
    const plan = planUnderHouse([away, fine]);
    expect(plan.moves.map((m) => [m.id, m.why])).toEqual([[away.id, 'off']]);
  });

  it('a piece off the smaller floor or on the moved whisper room goes to the nearest free valid spot; valid pieces stay', () => {
    const right = row('sofa-1', 500, 200);
    const whisper = row('plant-1', 420, 120);
    const bottom = row('plant-2', 200, 316);
    const stairs = row('plant-3', 456, 200);
    const fine = row('plant-4', 150, 200);
    const yard = row('plant-5', 560, 380);
    const rows = [right, whisper, bottom, stairs, fine, yard];
    const plan = planUnderHouse(rows);
    const moved = new Map(apply(rows, plan).map((r) => [r.id, r]));
    for (const p of [right, whisper, bottom, stairs]) {
      const r = moved.get(p.id)!;
      expect(underValid(r.x, r.y), p.item).toBe(true);
      expect(Math.hypot(r.x - p.x, r.y - p.y), `${p.item} stays near`).toBeLessThan(80);
    }
    expect(moved.get(fine.id)).toMatchObject({ x: 150, y: 200 });
    // outside the old floor (the yard) nothing is judged
    expect(moved.get(yard.id)).toMatchObject({ x: 560, y: 380 });
    expect(plan.moves.map((m) => m.id).sort()).toEqual([right.id, whisper.id, bottom.id, stairs.id].sort());
  });

  it('two pieces never share a spot, and a spot already taken is skipped', () => {
    const a = row('plant-1', 500, 200);
    const b = row('plant-2', 504, 204);
    const moved = apply([a, b], planUnderHouse([a, b]));
    expect(Math.abs(moved[0]!.x - moved[1]!.x) >= 16 || Math.abs(moved[0]!.y - moved[1]!.y) >= 12).toBe(true);
  });

  it('a picture hung over the new entrance, or past the new right edge, slides along the wall at its own height', () => {
    const gap = row('certificate-2', 350, 58);
    const far = row('photo-small-1', 500, 54);
    const ok = row('certificate-2', 200, 58);
    const plan = planUnderHouse([gap, far, ok]);
    const moved = new Map(apply([gap, far, ok], plan).map((r) => [r.id, r]));
    expect(moved.get(gap.id)!.y).toBe(58);
    expect(moved.get(far.id)!.y).toBe(54);
    for (const id of [gap.id, far.id]) expect(underValid(moved.get(id)!.x, moved.get(id)!.y)).toBe(true);
    expect(moved.get(ok.id)).toMatchObject({ x: 200, y: 58 });
  });

  it('a desk moves as one unit: the chair, the table in front of it and what lies on it keep their distances', () => {
    const chair = row('office-chair', 480, 250, 'ann');
    const table = row('desk-plain', 480, 271, 'ann');
    const top = row('keyboard', 486, 266, 'ann', { desk: chair.id });
    const loose = row('plant-1', 150, 200);
    const rows = [chair, table, top, loose];
    expect(deskTable(chair, rows)?.id).toBe(table.id);
    const plan = planUnderHouse(rows);
    const moved = apply(rows, plan);
    const [c, t, k] = moved;
    expect(c!.x - t!.x).toBe(chair.x - table.x);
    expect(c!.y - t!.y).toBe(chair.y - table.y);
    expect(k!.x - t!.x).toBe(top.x - table.x);
    expect(k!.y - t!.y).toBe(top.y - table.y);
    expect(underValid(c!.x, c!.y) && underValid(t!.x, t!.y)).toBe(true);
    expect(deskTable(c!, moved)?.id).toBe(table.id);
    // the loose plant did not move
    expect(moved[3]).toMatchObject({ x: 150, y: 200 });
  });

  it('a table that people put things on takes them along', () => {
    const table = row('table-wood', 490, 200);
    const cup = row('pencil-cup', 500, 190, 'ann', { desk: 99 });
    const plan = planUnderHouse([table, cup]);
    const [t, c] = apply([table, cup], plan);
    expect([c!.x - t!.x, c!.y - t!.y]).toEqual([cup.x - table.x, cup.y - table.y]);
  });

  it('a piece that is only a desk-top piece is never judged on its own (it follows its desk)', () => {
    const top = row('keyboard', 500, 200, 'ann', { desk: 12345 });
    expect(planUnderHouse([top])).toEqual({ moves: [], hide: [], kept: [] });
  });

  it('with no free spot a piece is hidden (kept in the undo bin), except one bound to a game table, which stays and is reported', () => {
    const lost = row('plant-1', 500, 200);
    const set = row('board-xo', 500, 250, 'ann', { tbl: 'xo-2' });
    const plan = planUnderHouse([lost, set], [], () => false);
    expect(plan.hide).toEqual([lost.id]);
    expect(plan.kept).toEqual([set.id]);
    expect(plan.moves).toEqual([]);
  });

  it('house pieces in the undo bin are moved with the rest, so an undo does not bring one back to the old floor', () => {
    const bin = row('legacy-pok-set', 88, 240, LEGACY_BY);
    expect(planUnderHouse([], [bin]).moves).toEqual([{ id: bin.id, x: 88, y: 232, why: 'seed' }]);
  });

  it('every new first-house piece is valid on the new floor, except those the whisper room keeps', () => {
    const inRoom = new Set(['legacy-zaisu']);
    for (const s of underSeedMoves()) {
      if (inRoom.has(s.item)) continue;
      expect(underValid(s.to.x, s.to.y), `${s.item} ${s.to.x},${s.to.y}`).toBe(true);
    }
    expect(UNDER_NEW.x1).toBe(464);
  });
});

describe('the migration judges a piece by its whole footprint, not its anchor', () => {
  const cross = (a: { x0: number; y0: number; x1: number; y1: number }, b: typeof a) =>
    a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  const WHISPER_ROOM = { x0: 396, y0: 71, x1: 464, y1: 167 };
  const moveOne = (r: UnderRow) => {
    const plan = planUnderHouse([r]);
    const m = plan.moves.find((q) => q.id === r.id);
    return { plan, at: m ? { ...r, x: m.x, y: m.y } : r };
  };

  it('a potted plant left of the whisper room, whose anchor is outside it but whose picture reaches in, is moved clear of it', () => {
    const plant = row('plant-big', 390, 150);
    // (the glitch: by its anchor alone this spot passes)
    expect(underValid(plant.x, plant.y)).toBe(true);
    expect(cross(itemPicture('plant-big', 390, 150), WHISPER_ROOM)).toBe(true);
    expect(underFits(plant)).toBe(false);
    const { plan, at } = moveOne(plant);
    expect(plan.moves.map((m) => m.why)).toEqual(['off']);
    expect(underFits(at)).toBe(true);
    expect(cross(itemPicture('plant-big', at.x, at.y), WHISPER_ROOM)).toBe(false);
    expect(Math.hypot(at.x - 390, at.y - 150)).toBeLessThan(60);
  });

  it('a palm anchored inside the whisper room is moved out (its picture too)', () => {
    const plant = row('palm', 396, 100);
    expect(underFits(plant)).toBe(false);
    const { at } = moveOne(plant);
    expect(underFits(at)).toBe(true);
    expect(cross(itemPicture('palm', at.x, at.y), WHISPER_ROOM)).toBe(false);
  });

  it('a table whose anchor is on the floor but whose picture hangs over its right edge and the stairs label is moved onto the floor', () => {
    const table = row('table-wood', 420, 262, 'someone', { w: 46, h: 39 });
    expect(underValid(table.x, table.y)).toBe(true);
    expect(underFits(table)).toBe(false);
    const { plan, at } = moveOne(table);
    expect(plan.moves.map((m) => m.why)).toEqual(['off']);
    const pic = itemPicture('table-wood', at.x, at.y, 0, 46, 39);
    expect(underFits(at)).toBe(true);
    expect(pic.x1).toBeLessThanOrEqual(UNDER_NEW.x1);
    // clear of the stairs' landing and the label
    for (const k of UNDER_KEEP_OUT)
      expect(cross({ ...pic, y0: pic.y1 - 24 }, { x0: k[0], y0: k[1], x1: k[0] + k[2], y1: k[1] + k[3] })).toBe(false);
  });

  it('a sofa, a cooler and a plant that reach past the right edge or into the stairs landing are moved; those that fit stay', () => {
    const sofa = row('sofa-grey', 440, 200); // 31 wide: ends at 471, past the floor
    const cooler = row('legacy-cooler', 448, 180); // 12 wide: its right part is on the stairs landing
    const okSofa = row('sofa-grey', 400, 270);
    const okCooler = row('legacy-cooler', 300, 280);
    for (const r of [sofa, cooler]) {
      expect(underValid(r.x, r.y), r.item).toBe(true);
      expect(underFits(r), r.item).toBe(false);
    }
    const rows = [sofa, cooler, okSofa, okCooler];
    const moved = new Map(apply(rows, planUnderHouse(rows)).map((r) => [r.id, r]));
    for (const r of [sofa, cooler]) expect(underFits(moved.get(r.id)!), r.item).toBe(true);
    expect(moved.get(okSofa.id)).toMatchObject({ x: 400, y: 270 });
    expect(moved.get(okCooler.id)).toMatchObject({ x: 300, y: 280 });
  });

  it('a hung picture that is wide enough to reach over the entrance or past the right edge slides along the wall', () => {
    const over = row('certificate-2', 328, 58); // anchor left of the entrance, picture reaches into it
    expect(underFits(over)).toBe(false);
    const { at } = moveOne(over);
    expect(at.y).toBe(58);
    expect(underFits(at)).toBe(true);
  });

  it('a moved piece does not land on the feet of another, and a second run moves nothing', () => {
    const a = row('sofa-grey', 440, 200);
    const b = row('sofa-grey', 440, 204);
    const rows = [a, b];
    const once = apply(rows, planUnderHouse(rows));
    expect(once.every((r) => underFits(r))).toBe(true);
    expect(Math.abs(once[0]!.x - once[1]!.x) >= 31 || Math.abs(once[0]!.y - once[1]!.y) >= 6).toBe(true);
    expect(planUnderHouse(once)).toEqual({ moves: [], hide: [], kept: [] });
  });

  it('a piece not in the table is taken as a small standing thing (never crashes, never overlooked)', () => {
    const odd = row('no-such-item', 456, 200);
    expect(underFits(odd)).toBe(false);
    expect(underFits(row('no-such-item', 200, 200))).toBe(true);
  });
});

describe('the fused building: what a fused plan takes away of the old map v2 moves onto the floor', () => {
  const settle = (rows: UnderRow[]) => apply(rows, planFuse(rows));
  it('moves a piece from the yard, the stairs, the lawn and the right of the floor onto the floor, each where it fits', () => {
    const rows = [
      row('plant-office', 300, 380), // the yard
      row('plant-office', 500, 200), // the stairs
      row('plant-office', 40, 150), // the lawn on the left
      row('plant-office', 520, 60), // the lawn on the right of the back wall
      row('sofa-grey', 470, 250), // the old floor's right part
    ];
    const moved = settle(rows);
    for (const r of moved) expect(fuseFits(r), `${r.item} at ${r.x},${r.y}`).toBe(true);
    // a second run moves nothing
    expect(planFuse(moved)).toEqual({ moves: [], hide: [], kept: [] });
  });
  it('leaves a piece that is already on the floor where it is, even beside the keep-out places', () => {
    const rows = [row('plant-office', 150, 200), row('plant-office', 300, 280), row('plant-office', 430, 290)];
    expect(planFuse(rows)).toEqual({ moves: [], hide: [], kept: [] });
  });
  it('does not touch land above the old map (y 0 and less) or beyond its east edge', () => {
    const rows = [row('plant-office', 200, -40), row('plant-office', 700, 200), row('plant-office', 300, 0)];
    expect(planFuse(rows)).toEqual({ moves: [], hide: [], kept: [] });
  });
  it('a picture hung above the back wall (in the strip the block takes) or over the narrower entrance comes down onto the wall', () => {
    const high = row('certificate-2', 200, 40);
    const gap = row('certificate-2', 390, 58);
    const ok = row('certificate-2', 200, 58);
    const rows = [high, gap, ok];
    const moved = new Map(settle(rows).map((r) => [r.id, r]));
    for (const id of [high.id, gap.id]) {
      const r = moved.get(id)!;
      expect(r.y).toBeGreaterThanOrEqual(48);
      expect(r.y).toBeLessThanOrEqual(64);
      const pic = itemPicture(r.item, r.x, r.y, 0);
      expect(pic.y0).toBeGreaterThanOrEqual(32);
      expect(pic.x1 > FUSE_GAP[0] && pic.x0 < FUSE_GAP[1]).toBe(false);
    }
    expect(moved.get(ok.id)).toMatchObject({ x: 200, y: 58 });
  });
  it('a piece may stand where the stairs landing was, now that there are no stairs', () => {
    const edge = row('plant-office', 440, 200);
    expect(planFuse([edge])).toEqual({ moves: [], hide: [], kept: [] });
  });
  it('keeps off-grid anchors, tie order and edge contact across consecutive moves', () => {
    const fixed = row('plant-office', 201, 304);
    const first = row('plant-office', 201, 320);
    const second = row('plant-office', 201, 336);
    const plan = planFuse([fixed, first, second], [], (_x, y) => y === 304);
    expect(plan.moves).toEqual([
      { id: first.id, x: 185, y: 304, why: 'off' },
      { id: second.id, x: 217, y: 304, why: 'off' },
    ]);
    expect([first.y, second.y]).toEqual([320, 336]);
  });

  it('blocks a whole table body beyond its anchor but allows touching its far edge', () => {
    const fixed = row('table-wood', 170, 304);
    const plant = row('plant-office', 200, 328);
    expect(planFuse([fixed, plant], [], (_x, y) => y === 304).moves).toEqual([
      { id: plant.id, x: 216, y: 304, why: 'off' },
    ]);
  });

  it('checks the desk rider against the allowed area before accepting a group translation', () => {
    const chair = row('office-chair', 520, 250);
    const table = row('desk-plain', 520, 271);
    const top = row('keyboard', 526, 266, 'someone', { desk: chair.id });
    const rows = [chair, table, top];
    const first = planFuse(rows).moves.find((m) => m.id === top.id)!;
    const plan = planFuse(rows, [], (x, y) => x !== first.x || y !== first.y);
    expect(plan.moves).toHaveLength(3);
    expect(plan.moves.find((m) => m.id === top.id)).not.toEqual(first);
    expect(new Set(plan.moves.map((m, i) => [m.x - rows[i]!.x, m.y - rows[i]!.y].join(','))).size).toBe(1);
  });

  it('a desk moves as one unit', () => {
    const chair = row('office-chair', 520, 250, 'ann');
    const table = row('desk-plain', 520, 271, 'ann');
    const top = row('keyboard', 526, 266, 'ann', { desk: chair.id });
    const moved = settle([chair, table, top]);
    const [c, t, k] = moved;
    expect([c!.x - t!.x, c!.y - t!.y]).toEqual([chair.x - table.x, chair.y - table.y]);
    expect([k!.x - t!.x, k!.y - t!.y]).toEqual([top.x - table.x, top.y - table.y]);
    expect(fuseFits(c!) && fuseFits(t!)).toBe(true);
  });
  it('with no free spot a piece is hidden (undo bin), except one bound to a game table, which stays and is reported', () => {
    const lost = row('plant-office', 300, 380);
    const set = row('board-xo', 500, 250, 'ann', { tbl: 'xo-2' });
    const plan = planFuse([lost, set], [], () => false);
    expect(plan.hide).toEqual([lost.id]);
    expect(plan.kept).toEqual([set.id]);
    expect(plan.moves).toEqual([]);
  });
  it('a moved piece never lands on the feet of another', () => {
    const rows = [row('table-wood', 300, 380), row('table-wood', 302, 382), row('table-wood', 304, 384)];
    const moved = settle(rows);
    const keys = new Set(moved.map((r) => `${r.x},${r.y}`));
    expect(keys.size).toBe(3);
  });
});
