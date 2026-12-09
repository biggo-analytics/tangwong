import { describe, expect, it } from 'vitest';
import {
  deskTable,
  LEGACY_BY,
  LEGACY_MAP2_V1,
  LEGACY_MAP2_V1_WIDE,
  LEGACY_MAP2_V2,
  LEGACY_MAP2_V2_WIDE,
  planUnderHouse,
  UNDER_NEW,
  type UnderRow,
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
    const bin = row('legacy-fan', 470, 205, LEGACY_BY);
    expect(planUnderHouse([], [bin]).moves).toEqual([{ id: bin.id, x: 446, y: 205, why: 'seed' }]);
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
