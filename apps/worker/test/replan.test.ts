import { env, runInDurableObject } from 'cloudflare:test';
import { deskTable, isOfficeChair } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { newHouse, signup } from './helpers';

type Row = { id: number; item: string; x: number; y: number; turn: number; flip: number };

async function fixture() {
  const owner = await signup('เจ้าของ');
  const house = await newHouse(owner.cookie, 'บ้านผังใหม่', 'v2');
  const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
  return { owner, house, stub };
}

/** Claim `n` desks of the house's first plan, each with two pieces on it (offsets from the chair kept for the checks). */
function claim(sql: SqlStorage, uid: string, n: number) {
  const live = sql
    .exec<Row>('SELECT id, item, x, y, turn, flip FROM decor WHERE gone_with IS NULL ORDER BY id')
    .toArray();
  const chairs = live
    .filter(
      (d) =>
        isOfficeChair(d.item) &&
        deskTable(
          { ...d, flip: !!d.flip },
          live.map((l) => ({ ...l, flip: !!l.flip })),
        ),
    )
    .slice(0, n);
  const out: { chair: Row; items: { id: number; dx: number; dy: number }[] }[] = [];
  for (const chair of chairs) {
    sql.exec('INSERT OR REPLACE INTO desks(chair, owner) VALUES (?, ?)', chair.id, uid);
    const items = [
      { dx: 6, dy: -20 },
      { dx: 14, dy: -22 },
    ].map((o) => ({
      id: sql
        .exec<{ id: number }>(
          "INSERT INTO decor(item, x, y, turn, flip, desk, by, at) VALUES ('mug', ?, ?, 0, 0, ?, ?, 1) RETURNING id",
          chair.x + o.dx,
          chair.y + o.dy,
          chair.id,
          uid,
        )
        .one().id,
      ...o,
    }));
    out.push({ chair, items });
  }
  return out;
}

it('a dry run only counts: the rooms, desks and pieces stay as they were', async () => {
  const { owner, stub } = await fixture();
  await runInDurableObject(stub, async (o: SpaceDO, state) => {
    const sql = state.storage.sql;
    claim(sql, owner.uid, 2);
    const snap = () =>
      JSON.stringify([
        sql.exec('SELECT id, deleted_at FROM rooms ORDER BY id').toArray(),
        sql.exec('SELECT id, x, y, desk, gone_with FROM decor ORDER BY id').toArray(),
        sql.exec('SELECT chair, owner FROM desks ORDER BY chair').toArray(),
      ]);
    const before = snap();
    const r = await o.replanHouse('compact-c', false);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.applied).toBe(false);
    expect(r.report.rooms).toBeGreaterThan(0);
    expect(r.report.desksMoved).toBe(2);
    expect(r.report.itemsMoved).toBe(4);
    expect(snap()).toBe(before);
  });
});

it('apply moves each claimed desk with all its pieces to a new desk spot, keeping the owner and the offsets; restore brings it all back', async () => {
  const { owner, stub } = await fixture();
  await runInDurableObject(stub, async (o: SpaceDO, state) => {
    const sql = state.storage.sql;
    const claimed = claim(sql, owner.uid, 3);
    const start = JSON.stringify(
      sql.exec('SELECT id, x, y, desk, gone_with FROM decor WHERE gone_with IS NULL ORDER BY id').toArray(),
    );
    const r = await o.replanHouse('compact-c', true);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.applied).toBe(true);
    expect(r.report.desksMoved).toBe(3);
    expect(
      sql
        .exec(
          'SELECT COUNT(*) AS n FROM rooms WHERE deleted_at IS NULL AND id IN (SELECT id FROM rooms WHERE deleted_at IS NULL)',
        )
        .one().n,
    ).toBeGreaterThan(0);
    for (const c of claimed) {
      // the old chair no longer holds the claim, a new one does, owned by the same person
      expect(sql.exec('SELECT 1 FROM desks WHERE chair = ?', c.chair.id).toArray()).toHaveLength(0);
      const first = sql
        .exec<{ x: number; y: number; desk: number; gone_with: number | null }>(
          'SELECT x, y, desk, gone_with FROM decor WHERE id = ?',
          c.items[0]!.id,
        )
        .one();
      expect(first.gone_with).toBeNull();
      const chair = sql.exec<{ x: number; y: number }>('SELECT x, y FROM decor WHERE id = ?', first.desk).one();
      expect(sql.exec<{ owner: string }>('SELECT owner FROM desks WHERE chair = ?', first.desk).one().owner).toBe(
        owner.uid,
      );
      for (const it of c.items) {
        const row = sql
          .exec<{ x: number; y: number; desk: number }>('SELECT x, y, desk FROM decor WHERE id = ?', it.id)
          .one();
        expect(row.desk).toBe(first.desk);
        expect(row.x - chair.x).toBe(it.dx);
        expect(row.y - chair.y).toBe(it.dy);
      }
    }
    const back = await o.replanRestore();
    expect(back).toEqual({ ok: true });
    expect(
      JSON.stringify(
        sql.exec('SELECT id, x, y, desk, gone_with FROM decor WHERE gone_with IS NULL ORDER BY id').toArray(),
      ),
    ).toBe(start);
    for (const c of claimed)
      expect(sql.exec<{ owner: string }>('SELECT owner FROM desks WHERE chair = ?', c.chair.id).one().owner).toBe(
        owner.uid,
      );
    expect(await o.replanRestore()).toEqual({ ok: false, reason: 'none' });
  });
});

it('more claimed desks than free spots: the rest are released and their pieces stay recoverable', async () => {
  const { owner, stub } = await fixture();
  await runInDurableObject(stub, async (o: SpaceDO, state) => {
    const sql = state.storage.sql;
    const dry = await o.replanHouse('compact-c', false);
    expect(dry.ok).toBe(true);
    if (!dry.ok) return;
    const spots = dry.report.spots;
    expect(spots).toBeGreaterThan(0);
    // extra claimed chairs standing inside an existing room, each with a piece on it
    const room = sql
      .exec<{ x: number; y: number }>('SELECT x, y FROM rooms WHERE deleted_at IS NULL ORDER BY id')
      .toArray()[0]!;
    const extra: { chair: number; piece: number }[] = [];
    for (let i = 0; i < spots + 1; i++) {
      const x = (room.x + 1) * 16 + 4;
      const y = (room.y + 2) * 16 - 2 + (i % 3);
      const chair = sql
        .exec<{ id: number }>(
          "INSERT INTO decor(item, x, y, turn, flip, by, at) VALUES ('office-chair', ?, ?, 0, 0, ?, 1) RETURNING id",
          x,
          y,
          owner.uid,
        )
        .one().id;
      sql.exec('INSERT INTO desks(chair, owner) VALUES (?, ?)', chair, owner.uid);
      const piece = sql
        .exec<{ id: number }>(
          "INSERT INTO decor(item, x, y, turn, flip, desk, by, at) VALUES ('mug', ?, ?, 0, 0, ?, ?, 1) RETURNING id",
          x + 5,
          y - 20,
          chair,
          owner.uid,
        )
        .one().id;
      extra.push({ chair, piece });
    }
    const r = await o.replanHouse('compact-c', true);
    expect(r.ok && r.report.desksMoved).toBe(spots);
    expect(r.ok && r.report.desksReleased).toBe(extra.length - spots);
    expect(sql.exec('SELECT COUNT(*) AS n FROM desks').one().n).toBe(spots);
    // the pieces of a released desk are hidden, not deleted
    const lost = extra.slice(spots);
    for (const c of lost)
      expect(
        sql.exec<{ g: number | null }>('SELECT gone_with AS g FROM decor WHERE id = ?', c.piece).one().g,
      ).not.toBeNull();
    await o.replanRestore();
    expect(sql.exec('SELECT COUNT(*) AS n FROM desks').one().n).toBe(extra.length);
    for (const c of extra)
      expect(
        sql.exec<{ g: number | null }>('SELECT gone_with AS g FROM decor WHERE id = ?', c.piece).one().g,
      ).toBeNull();
  });
});

// Use the actual method contract so a refusal can never silently become a successful test stub.
type SetCloser = { closeSetsInRooms: SpaceDO['closeSetsInRooms'] };
it.each(['set_playing', 'set_restricted'] as const)('%s blocks the apply and nothing changes', async (reason) => {
  const { stub } = await fixture();
  await runInDurableObject(stub, async (o: SpaceDO, state) => {
    const sql = state.storage.sql;
    (o as unknown as SetCloser).closeSetsInRooms = async () => reason;
    const before = JSON.stringify(sql.exec('SELECT id, deleted_at FROM rooms ORDER BY id').toArray());
    expect(await o.replanHouse('compact-c', true)).toEqual({ ok: false, reason });
    expect(JSON.stringify(sql.exec('SELECT id, deleted_at FROM rooms ORDER BY id').toArray())).toBe(before);
    expect(sql.exec("SELECT 1 FROM kv WHERE k = 'replan_last'").toArray()).toHaveLength(0);
  });
});

it('a bad plan name is refused and changes nothing', async () => {
  const { stub } = await fixture();
  await runInDurableObject(stub, async (o: SpaceDO) => {
    expect(await o.replanHouse('nope', true)).toEqual({ ok: false, reason: 'bad_plan' });
  });
});

type Auto = { autoReplan: (only?: string) => Promise<void> };
const roomsLive = (sql: SqlStorage) =>
  sql
    .exec('SELECT id FROM rooms WHERE deleted_at IS NULL ORDER BY id')
    .toArray()
    .map((r) => r.id);

it('the one-off runs for its own house only, waits while a game runs, and runs once', async () => {
  const mine = await fixture();
  const other = await fixture();
  await runInDurableObject(other.stub, async (o: SpaceDO, state) => {
    const before = JSON.stringify(roomsLive(state.storage.sql));
    await (o as unknown as Auto).autoReplan(mine.house.id);
    expect(JSON.stringify(roomsLive(state.storage.sql))).toBe(before);
    expect(state.storage.sql.exec("SELECT 1 FROM kv WHERE k = 'replan:compact-c'").toArray()).toHaveLength(0);
  });
  await runInDurableObject(mine.stub, async (o: SpaceDO, state) => {
    const sql = state.storage.sql;
    const flag = () => sql.exec("SELECT 1 FROM kv WHERE k = 'replan:compact-c'").toArray().length;
    const auto = o as unknown as Auto & SetCloser;
    const real = auto.closeSetsInRooms;
    const old = JSON.stringify(roomsLive(sql));
    auto.closeSetsInRooms = async () => 'set_playing' as const;
    await auto.autoReplan(mine.house.id);
    expect(flag()).toBe(0);
    expect(JSON.stringify(roomsLive(sql))).toBe(old);
    auto.closeSetsInRooms = real;
    await auto.autoReplan(mine.house.id);
    expect(flag()).toBe(1);
    const after = JSON.stringify(roomsLive(sql));
    expect(after).not.toBe(old);
    await auto.autoReplan(mine.house.id);
    expect(JSON.stringify(roomsLive(sql))).toBe(after);
  });
});

it("furniture outside the rooms but in the new plan's corridor goes too (recoverable), and a claimed desk there moves", async () => {
  const { owner, stub } = await fixture();
  await runInDurableObject(stub, async (o: SpaceDO, state) => {
    const sql = state.storage.sql;
    // compact-c's west hallway is tiles x 8..9, y -25..1
    const put = (item: string, desk: number | null) =>
      sql
        .exec<{ id: number }>(
          'INSERT INTO decor(item, x, y, turn, flip, desk, by, at) VALUES (?, 136, -40, 0, 0, ?, ?, 1) RETURNING id',
          item,
          desk,
          owner.uid,
        )
        .one().id;
    const plant = put('plant', null);
    const chair = put('office-chair', null);
    sql.exec('INSERT INTO desks(chair, owner) VALUES (?, ?)', chair, owner.uid);
    const mug = sql
      .exec<{ id: number }>(
        "INSERT INTO decor(item, x, y, turn, flip, desk, by, at) VALUES ('mug', 140, -60, 0, 0, ?, ?, 1) RETURNING id",
        chair,
        owner.uid,
      )
      .one().id;
    const r = await o.replanHouse('compact-c', true);
    expect(r.ok).toBe(true);
    const g = (id: number) =>
      sql.exec<{ g: number | null }>('SELECT gone_with AS g FROM decor WHERE id = ?', id).one().g;
    expect(g(plant)).not.toBeNull();
    // the claimed chair's piece moved with the desk and is live again
    expect(g(mug)).toBeNull();
    expect(sql.exec('SELECT 1 FROM desks WHERE chair = ?', chair).toArray()).toHaveLength(0);
    expect(
      sql
        .exec<{ owner: string }>('SELECT owner FROM desks WHERE chair = (SELECT desk FROM decor WHERE id = ?)', mug)
        .one().owner,
    ).toBe(owner.uid);
    await o.replanRestore();
    expect(g(plant)).toBeNull();
    expect(sql.exec<{ owner: string }>('SELECT owner FROM desks WHERE chair = ?', chair).one().owner).toBe(owner.uid);
  });
});

it('desks move room to room and keep their place in reading order (1st, 3rd, 5th desk of the office stay the 1st, 3rd, 5th)', async () => {
  const { owner, stub } = await fixture();
  await runInDurableObject(stub, async (o: SpaceDO, state) => {
    const sql = state.storage.sql;
    type R = { id: number; name: string; x: number; y: number; w: number; h: number };
    const room = (name: string) =>
      sql.exec<R>('SELECT id, name, x, y, w, h FROM rooms WHERE deleted_at IS NULL AND name = ?', name).toArray()[0]!;
    const seatsIn = (r: R) => {
      const live = sql
        .exec<Row>('SELECT id, item, x, y, turn, flip FROM decor WHERE gone_with IS NULL ORDER BY id')
        .toArray();
      const all = live.map((l) => ({ ...l, flip: !!l.flip }));
      return all
        .filter((d) => isOfficeChair(d.item) && deskTable(d, all))
        .filter((d) => {
          const tx = Math.floor(d.x / 16);
          const ty = Math.floor((d.y - 1) / 16);
          return tx >= r.x && tx < r.x + r.w && ty >= r.y && ty < r.y + r.h;
        })
        .sort((a, b) => a.y - b.y || a.x - b.x);
    };
    const office = seatsIn(room('ออฟฟิศ 8 ที่นั่ง'));
    expect(office.length).toBeGreaterThanOrEqual(6);
    const picks = [0, 2, 4];
    const people = ['u1', 'u2', 'u3'];
    for (const [i, p] of picks.entries())
      sql.exec('INSERT INTO desks(chair, owner) VALUES (?, ?)', office[p]!.id, people[i]!);
    const private3 = seatsIn(room('ห้องส่วนตัว 3'));
    expect(private3.length).toBeGreaterThan(0);
    sql.exec('INSERT INTO desks(chair, owner) VALUES (?, ?)', private3[0]!.id, 'u4');
    const r = await o.replanHouse('compact-c', true);
    expect(r.ok && r.report.desksMoved).toBe(4);
    const newOffice = seatsIn(room('ออฟฟิศ 8 ที่นั่ง (เล็ก)'));
    const ownerAt = (c: { id: number }) =>
      sql.exec<{ owner: string }>('SELECT owner FROM desks WHERE chair = ?', c.id).toArray()[0]?.owner;
    expect(newOffice.map(ownerAt)).toEqual(
      office.map((_, i) => (picks.includes(i) ? people[picks.indexOf(i)] : undefined)).slice(0, newOffice.length),
    );
    // the private room 3 of the old plan pairs with the private room of the same name
    const newPrivate3 = seatsIn(room('ห้องส่วนตัว 3'));
    expect(newPrivate3.map(ownerAt)).toContain('u4');
    void owner;
  });
});
