import { env, runInDurableObject } from 'cloudflare:test';
import { derive, type Layout, planById } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { newHouse, signup } from './helpers';

type L = { land: R[]; rooms: R[]; walls: R[]; doors?: R[]; corridors: R[] };
type R = { id: number; x: number; y: number; w: number; h: number };
type Priv = { layout: () => L; autoFix: (only?: string) => Promise<void> };

async function fixture() {
  const owner = await signup('เจ้าของ');
  const house = await newHouse(owner.cookie, 'บ้านแก้ผัง', 'v2');
  return { owner, house, stub: env.SPACE.get(env.SPACE.idFromName(house.id)) };
}
const keys = (a: R[] = []) => a.map((r) => `${r.x},${r.y},${r.w},${r.h}`).sort();
const tiles = (a: R[]) => {
  const out = new Set<string>();
  for (const r of a) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) out.add(`${x},${y}`);
  return [...out].sort();
};
/** The shape of a layout that a fresh placement of the plan fixes: rooms, walls, doors, corridors, and land as tiles. */
const shape = (l: L) => ({
  rooms: keys(l.rooms),
  walls: keys(l.walls),
  doors: keys(l.doors),
  corridors: keys(l.corridors),
  land: tiles(l.land),
});

/** The house after the replan, then the things the old house left behind (what the real house has). */
async function leftovers(o: SpaceDO, sql: SqlStorage) {
  expect((await o.replanHouse('compact-c', true, 'replan:compact-c')).ok).toBe(true);
  // what a fresh placement has: the plan's rooms with their walls and doors, its corridors, its plots of land (the house's
  // own older corridors and land are not in it)
  const plan = planById('compact-c', 'v2')!;
  const fresh = {
    ...shape((o as unknown as Priv).layout()),
    corridors: keys(plan.corridors.map((c, i) => ({ id: i, ...c }))),
    land: tiles(plan.land.map((c, i) => ({ id: i, ...c }))),
  };
  const ins = (t: string, x: number, y: number, w: number, h: number) =>
    sql.exec(`INSERT INTO ${t}(x, y, w, h, by, at) VALUES (?, ?, ?, ?, 'old', 1)`, x, y, w, h);
  // land ring around the building and a plot across the edge of the block
  ins('land', -6, -30, 6, 40);
  ins('land', 37, -30, 8, 40);
  ins('land', -3, -10, 6, 6);
  // a wall and a door drawn by hand, a doorway twice, a corridor that is not the plan's
  ins('walls', 12, -5, 3, 1);
  ins('doors', 8, -10, 2, 1);
  ins('doors', 7, -3, 1, 2);
  sql.exec("INSERT INTO corridors(x, y, w, h, floor, by, at) VALUES (14, -8, 2, 2, 1, 'old', 1)");
  // a piece on the ring (pixels), and one inside a plot of the plan
  const mug = (x: number, y: number) =>
    sql
      .exec("INSERT INTO decor(item, x, y, turn, flip, by, at) VALUES ('mug', ?, ?, 0, 0, 'old', 1) RETURNING id", x, y)
      .one().id as number;
  return { fresh, outside: mug(-60, -100), inside: mug(6 * 16, 0 * 16 + 8) };
}

it('after the fix the layout is the one a fresh placement gives, and nothing of the plan is touched', async () => {
  const { stub } = await fixture();
  await runInDurableObject(stub, async (o: SpaceDO, state) => {
    const sql = state.storage.sql;
    const { fresh, outside, inside } = await leftovers(o, sql);
    expect(shape((o as unknown as Priv).layout())).not.toEqual(fresh);
    const doorsOf = () =>
      derive((o as unknown as { layout: () => Layout }).layout())
        .autoDoors.map((a) => `${a.side}${a.x},${a.y}`)
        .sort();
    const messy = doorsOf();
    // the old corridors cut extra doorways through the new walls: more automatic doors than the plan has
    expect(messy.length).toBeGreaterThan(16);
    const r = await o.fixPlanArea('compact-c', true);
    expect(doorsOf()).toHaveLength(16);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.report).toMatchObject({ walls: 1, doors: 2, desksOutside: 0 });
    // (a replan clears the house's own older corridors and land itself: only what was added here is left)
    expect(r.report.corridors).toBe(1);
    expect(r.report.landCut).toBe(3);
    expect(shape((o as unknown as Priv).layout())).toEqual(fresh);
    const gone = (id: number) => sql.exec('SELECT gone_with FROM decor WHERE id = ?', id).one().gone_with;
    expect(gone(outside)).not.toBeNull();
    expect(gone(inside)).toBeNull();
  });
});

it('a dry run changes nothing, and restore brings every hidden or removed thing back', async () => {
  const { stub } = await fixture();
  await runInDurableObject(stub, async (o: SpaceDO, state) => {
    const sql = state.storage.sql;
    const { outside } = await leftovers(o, sql);
    const before = shape((o as unknown as Priv).layout());
    const dry = await o.fixPlanArea('compact-c', false);
    expect(dry.ok).toBe(true);
    expect(shape((o as unknown as Priv).layout())).toEqual(before);
    await o.fixPlanArea('compact-c', true);
    expect(shape((o as unknown as Priv).layout())).not.toEqual(before);
    expect(await o.fixPlanRestore()).toEqual({ ok: true });
    expect(shape((o as unknown as Priv).layout())).toEqual(before);
    expect(sql.exec('SELECT gone_with FROM decor WHERE id = ?', outside).one().gone_with).toBeNull();
    expect(await o.fixPlanRestore()).toEqual({ ok: false, reason: 'none' });
  });
});

it('a claimed desk outside the plots keeps its chair, its pieces and the tile of land under it; unowned pieces there go', async () => {
  const { owner, stub } = await fixture();
  await runInDurableObject(stub, async (o: SpaceDO, state) => {
    const sql = state.storage.sql;
    await leftovers(o, sql);
    const chair = sql
      .exec(
        "INSERT INTO decor(item, x, y, turn, flip, by, at) VALUES ('office_chair', -60, -100, 0, 0, 'old', 1) RETURNING id",
      )
      .one().id as number;
    sql.exec('INSERT INTO desks(chair, owner) VALUES (?, ?)', chair, owner.uid);
    const item = sql
      .exec(
        "INSERT INTO decor(item, x, y, turn, flip, desk, by, at) VALUES ('mug', -50, -110, 0, 0, ?, 'old', 1) RETURNING id",
        chair,
      )
      .one().id as number;
    const r = await o.fixPlanArea('compact-c', true);
    if (!r.ok) throw new Error(r.reason);
    expect(r.report.desksOutside).toBe(1);
    for (const id of [chair, item])
      expect(sql.exec('SELECT gone_with FROM decor WHERE id = ?', id).one().gone_with).toBeNull();
    expect(sql.exec('SELECT owner FROM desks WHERE chair = ?', chair).one().owner).toBe(owner.uid);
    // the tile under the chair (tile -4, -7) is still land
    expect(tiles((o as unknown as Priv).layout().land)).toContain('-4,-7');
  });
});

it('the follow-up one-off waits for the replan, runs once for its house only, and a house without the plan is refused', async () => {
  const mine = await fixture();
  const other = await fixture();
  const flag = (sql: SqlStorage) => sql.exec("SELECT v FROM kv WHERE k = 'replan:compact-c-fix1'").toArray();
  await runInDurableObject(other.stub, async (o: SpaceDO, state) => {
    await (o as unknown as Priv).autoFix(mine.house.id);
    expect(flag(state.storage.sql)).toHaveLength(0);
  });
  await runInDurableObject(mine.stub, async (o: SpaceDO, state) => {
    const sql = state.storage.sql;
    const auto = o as unknown as Priv;
    // the replan has not run: nothing yet, and no flag
    await auto.autoFix(mine.house.id);
    expect(flag(sql)).toHaveLength(0);
    await leftovers(o, sql);
    await auto.autoFix(mine.house.id);
    expect(flag(sql)).toHaveLength(1);
    const after = shape(auto.layout());
    await auto.autoFix(mine.house.id);
    expect(shape(auto.layout())).toEqual(after);
  });
  // a house whose rooms are not the plan's
  const bare = await fixture();
  await runInDurableObject(bare.stub, async (o: SpaceDO) => {
    expect(await o.fixPlanArea('compact-c', true)).toEqual({ ok: false, reason: 'no_plan' });
  });
});

it('a replan leaves no older corridors or land behind, and replanRestore puts them back', async () => {
  const { stub } = await fixture();
  await runInDurableObject(stub, async (o: SpaceDO, state) => {
    const sql = state.storage.sql;
    const lay = () => (o as unknown as Priv).layout();
    const before = shape(lay());
    expect(before.corridors.length).toBeGreaterThan(2);
    expect((await o.replanHouse('compact-c', true)).ok).toBe(true);
    const plan = planById('compact-c', 'v2')!;
    const now = shape(lay());
    expect(now.corridors).toEqual(keys(plan.corridors.map((c, i) => ({ id: i, ...c }))));
    expect(now.land).toEqual(tiles(plan.land.map((c, i) => ({ id: i, ...c }))));
    expect(
      derive(lay() as unknown as Layout)
        .autoDoors.map((a) => `${a.x},${a.y}`)
        .sort(),
    ).toHaveLength(16);
    expect(await o.replanRestore()).toEqual({ ok: true });
    const back = shape(lay());
    expect(back.corridors).toEqual(before.corridors);
    expect(back.land).toEqual(before.land);
    expect(back.walls).toEqual(before.walls);
    expect(back.doors).toEqual(before.doors);
    expect(sql.exec("SELECT 1 FROM kv WHERE k = 'replan_fix_last'").toArray()).toHaveLength(0);
  });
});
