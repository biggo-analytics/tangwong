import { env, runInDurableObject } from 'cloudflare:test';
import {
  DECOR_UNDO_MS,
  type Decor,
  deskSurface,
  deskTable,
  isDeskItem,
  MAX_DECOR,
  type SpaceServerMsg,
} from '@tangwong/protocol';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { api, type Client, connect, grant, inviteAndJoin, newHouse, resetRoles, signup, sleep } from './helpers';

type M = SpaceServerMsg;
type Who = { uid: string; cookie: string; sid: number; c: Client<M> };

const stub = (house: { id: string }) => env.SPACE.get(env.SPACE.idFromName(house.id));
const sql = <T>(house: { id: string }, q: string, ...args: (string | number)[]) =>
  runInDurableObject(
    stub(house),
    (_o: SpaceDO, state) => state.storage.sql.exec<Record<string, never>>(q, ...args).toArray() as T[],
  );

// Sign-ups and invites are rate limited: the same four people share one house, wiped before every test.
let shared: { house: { id: string }; users: { cookie: string; uid: string }[] } | undefined;
const open: Client<M>[] = [];
async function setup() {
  if (!shared) {
    const users = [];
    for (const n of ['เจ้าของ', 'ต้น', 'แพรว', 'ผู้ดูแล']) users.push(await signup(n));
    const house = await newHouse(users[0]!.cookie, 'บ้านเลิกทำ');
    for (const u of users.slice(1)) await inviteAndJoin(users[0]!.cookie, u.cookie, house.id);
    await api(`/api/houses/${house.id}/members/${users[3]!.uid}/role`, {
      body: { role: 'mod' },
      cookie: users[0]!.cookie,
    });
    shared = { house, users };
  }
  const { house, users } = shared;
  for (const c of open.splice(0)) c.ws.close();
  await sleep(30);
  await runInDurableObject(stub(house), (o: SpaceDO, state) => {
    for (const t of ['rooms', 'decor', 'walls', 'doors', 'land', 'corridors', 'room_pass', 'desks', 'desk_sit'])
      state.storage.sql.exec(`DELETE FROM ${t}`);
    resetRoles(state.storage.sql);
    const m = o as unknown as Record<string, Map<unknown, unknown>>;
    for (const k of ['layoutRate', 'deskTransfers', 'transfers']) m[k]?.clear();
  });
  const people: Who[] = [];
  for (const u of users) {
    const c = await connect<M>(`/api/houses/${house.id}/ws`, u.cookie);
    open.push(c);
    people.push({ ...u, sid: (await c.next('welcome')).sid, c });
  }
  const [owner, ton, praew, mod] = people as [Who, Who, Who, Who];
  owner.c.send({ t: 'land.add', x: 59, y: 0, w: 32, h: 32 });
  await ton.c.next('layout', (m) => m.did === 'land');
  owner.c.send({ t: 'room.prefab', prefab: 'office-8', x: 62, y: 2 });
  await ton.c.next('layout', (m) => m.did === 'prefab');
  const batch = await ton.c.next('decor.batch');
  owner.c.send({ t: 'room.prefab', prefab: 'private-work', x: 62, y: 18 });
  const lay = await ton.c.next('layout', (m) => m.did === 'prefab');
  const priv = await ton.c.next('decor.batch');
  const chairs = batch.decor.filter((d) => isDeskItem(d.item)).map((d) => d.id);
  const privChair = priv.decor.find((d) => isDeskItem(d.item))!.id;
  const decor = [...batch.decor, ...priv.decor];
  await sleep(50);
  for (const w of people) w.c.msgs.length = 0;
  return { house, owner, ton, praew, mod, chairs, privChair, room: lay.room!, decor, users };
}
/** Free spots on a chair's desk top at the back (the PC set stands further forward): `k` steps along. */
function spot(decor: Decor[], chair: number, k: number) {
  const c = decor.find((d) => d.id === chair)!;
  const t = deskTable(c, decor)!;
  const s = deskSurface(t);
  return { x: s.x0 + 1 + k * 13, y: s.baseMin };
}
const own = (w: Who, id: number, op: string, extra: Record<string, unknown> = {}) =>
  w.c.send({ t: 'desk.own', id, op, ...extra });
const errorCode = async (w: Who) => (await w.c.next('error')).code;
const alive = (house: { id: string }) =>
  sql<{ id: number }>(house, 'SELECT id FROM decor WHERE gone_with IS NULL ORDER BY id');
const hidden = (house: { id: string }) =>
  sql<{ id: number; gone_by: string }>(house, 'SELECT id, gone_by FROM decor WHERE gone_with = 0 ORDER BY id');
/** Floor pieces on the open grass (outside the prefab rooms), placed by `w`. */
async function place(w: Who, watcher: Who, n: number, x0 = 400) {
  const ids: number[] = [];
  for (let i = 0; i < n; i++) {
    w.c.send({ t: 'decor.add', item: 'plant-a', x: x0 + i * 20, y: 300 });
    ids.push((await watcher.c.next('decor', (m) => m.decor.x === x0 + i * 20 && m.decor.y === 300)).decor.id);
  }
  return ids;
}

it('delMany hides the pieces for everyone, in one batch, and undo brings the whole batch back', async () => {
  const { house, owner, ton } = await setup();
  const ids = await place(owner, ton, 4);
  owner.c.send({ t: 'decor.delMany', ids: ids.slice(0, 3) });
  const gone = await ton.c.next('decor.batch', (m) => m.gone.length === 3);
  expect(gone.gone.sort()).toEqual(ids.slice(0, 3).sort());
  const res = await owner.c.next('decor.result');
  expect(res.op).toBe('delMany');
  expect(res.done).toHaveLength(3);
  expect(res.skipped).toEqual([]);
  expect((await hidden(house)).map((r) => r.id)).toEqual(ids.slice(0, 3));
  expect(await alive(house)).toContainEqual({ id: ids[3] });
  // the hidden rows are not in what a new screen is told
  owner.c.send({ t: 'decor.undo' });
  const back = await ton.c.next('decor.batch', (m) => m.decor.length === 3);
  expect(back.decor.map((d) => d.id).sort()).toEqual(ids.slice(0, 3).sort());
  const r = await owner.c.next('decor.result', (m) => m.op === 'undo');
  expect(r.done).toHaveLength(3);
  expect(await hidden(house)).toHaveLength(0);
  // nothing left to undo
  owner.c.send({ t: 'decor.undo' });
  expect(await errorCode(owner)).toBe('nothing_to_undo');
});

it('a single delete is undone one at a time, newest first, and only by the person who deleted it', async () => {
  const { owner, ton, mod } = await setup();
  const [a, b] = await place(owner, ton, 2);
  owner.c.send({ t: 'decor.del', id: a! });
  await ton.c.next('decor.gone', (m) => m.id === a);
  owner.c.send({ t: 'decor.del', id: b! });
  await ton.c.next('decor.gone', (m) => m.id === b);
  // somebody else's undo does nothing
  mod.c.send({ t: 'decor.undo' });
  expect(await errorCode(mod)).toBe('nothing_to_undo');
  owner.c.send({ t: 'decor.undo' });
  expect((await ton.c.next('decor.batch', (m) => m.decor.length === 1)).decor[0]!.id).toBe(b);
  owner.c.send({ t: 'decor.undo' });
  expect((await ton.c.next('decor.batch', (m) => m.decor.some((d) => d.id === a))).decor).toHaveLength(1);
});

it('undo respects the cap: it restores what fits and reports the rest', async () => {
  const { house, owner, ton } = await setup();
  const ids = await place(owner, ton, 3);
  owner.c.send({ t: 'decor.delMany', ids });
  await owner.c.next('decor.result');
  // fill the house to one below the cap
  await runInDurableObject(stub(house), (_o: SpaceDO, state) => {
    const n = state.storage.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM decor WHERE gone_with IS NULL').one().n;
    for (let i = 0; i < MAX_DECOR - 1 - n; i++)
      state.storage.sql.exec("INSERT INTO decor(item, x, y, by, at) VALUES ('plant-a', ?, 900, 'x', 0)", i * 3);
  });
  owner.c.send({ t: 'decor.undo' });
  const res = await owner.c.next('decor.result', (m) => m.op === 'undo');
  expect(res.done).toEqual([ids[0]]);
  expect(res.skipped).toEqual([ids[1], ids[2]]);
  expect(await alive(house)).toHaveLength(MAX_DECOR);
  // what did not fit is forgotten, not offered again
  expect(await hidden(house)).toHaveLength(0);
});

it('undo does not put a piece on a spot somebody has taken since, and the screen can say which spots it knows are taken', async () => {
  const { owner, ton } = await setup();
  const ids = await place(owner, ton, 3);
  owner.c.send({ t: 'decor.delMany', ids });
  await owner.c.next('decor.result');
  // the same piece now stands on the first spot
  owner.c.send({ t: 'decor.add', item: 'plant-a', x: 400, y: 300 });
  await ton.c.next('decor', (m) => m.decor.x === 400);
  owner.c.send({ t: 'decor.undo', skip: [ids[2]!] });
  const res = await owner.c.next('decor.result', (m) => m.op === 'undo');
  expect(res.done).toEqual([ids[1]]);
  expect(res.skipped.sort()).toEqual([ids[0]!, ids[2]!].sort());
});

it('undo is open for ten minutes and old deletions are forgotten like old rooms', async () => {
  const { house, owner, ton } = await setup();
  const ids = await place(owner, ton, 2);
  owner.c.send({ t: 'decor.delMany', ids });
  await owner.c.next('decor.result');
  // eleven minutes later
  await runInDurableObject(stub(house), (_o: SpaceDO, state) => {
    state.storage.sql.exec('UPDATE decor SET gone_at = ? WHERE gone_with = 0', Date.now() - DECOR_UNDO_MS - 60_000);
  });
  owner.c.send({ t: 'decor.undo' });
  expect(await errorCode(owner)).toBe('nothing_to_undo');
  // the next delete (or any layout change) purges what nobody can undo any more
  expect(await hidden(house)).toHaveLength(0);
  expect((await alive(house)).map((r) => r.id)).not.toContain(ids[0]);
});

it('delMany skips what the person may not delete: a room of someone else, and general permission', async () => {
  const { house, owner, ton, praew, mod, room } = await setup();
  // an ordinary member without the right cannot delete anything
  const [mine] = await place(owner, ton, 1, 500);
  praew.c.send({ t: 'decor.delMany', ids: [mine!] });
  const none = await praew.c.next('decor.result');
  expect(none.done).toEqual([]);
  expect(none.skipped).toEqual([mine]);
  // ton owns the private room: inside it only ton and staff delete
  ton.c.send({ t: 'room.own', id: room, op: 'claim' });
  await praew.c.next('layout', (m) => m.did === 'own');
  const roomRect = (
    await sql<{ x: number; y: number; w: number; h: number }>(house, 'SELECT x, y, w, h FROM rooms WHERE id = ?', room)
  )[0]!;
  const inRoom = { x: (roomRect.x + 1) * 16 + 4, y: (roomRect.y + 2) * 16 };
  owner.c.send({ t: 'decor.add', item: 'plant-a', ...inRoom });
  const inside = (await ton.c.next('decor', (m) => m.decor.x === inRoom.x && m.decor.y === inRoom.y)).decor.id;
  // a member allowed to decorate, but not in this room
  await grant(owner.cookie, house.id, praew.uid, ['decor']);
  await praew.c.next('mroles');
  praew.c.send({ t: 'decor.delMany', ids: [inside, mine!] });
  const r = await praew.c.next('decor.result');
  expect(r.skipped).toEqual([inside]);
  expect(r.done).toEqual([mine]);
  // the room owner deletes inside their own room without the general right
  ton.c.send({ t: 'decor.delMany', ids: [inside] });
  expect((await ton.c.next('decor.result')).done).toEqual([inside]);
  // undo of praew's batch is hers: staff cannot restore somebody else's batch
  mod.c.send({ t: 'decor.undo' });
  expect(await errorCode(mod)).toBe('nothing_to_undo');
  praew.c.send({ t: 'decor.undo' });
  expect((await praew.c.next('decor.result', (m) => m.op === 'undo')).done).toEqual([mine]);
});

it('desk pieces: only the desk owner deletes them (staff cannot, even in a batch), and undo checks the desk again', async () => {
  const { house, owner, ton, praew, mod, chairs, decor } = await setup();
  const chair = chairs[0]!;
  own(ton, chair, 'claim');
  await praew.c.next('desks');
  const s0 = spot(decor, chair, 0);
  ton.c.send({ t: 'decor.add', item: 'cactus-flower', x: s0.x, y: s0.y, desk: chair });
  const cactus = (await praew.c.next('decor', (m) => m.decor.item === 'cactus-flower')).decor;
  for (const w of [owner, mod]) {
    w.c.send({ t: 'decor.delMany', ids: [cactus.id] });
    const r = await w.c.next('decor.result');
    expect(r.done).toEqual([]);
    expect(r.skipped).toEqual([cactus.id]);
  }
  expect((await alive(house)).map((r) => r.id)).toContain(cactus.id);
  ton.c.send({ t: 'decor.delMany', ids: [cactus.id] });
  expect((await ton.c.next('decor.result')).done).toEqual([cactus.id]);
  // someone puts another thing on the very spot meanwhile (the owner of the desk, since only they may)
  ton.c.send({ t: 'decor.add', item: 'pencil-cup', x: s0.x + 1, y: s0.y, desk: chair });
  await praew.c.next('decor', (m) => m.decor.item === 'pencil-cup');
  ton.c.send({ t: 'decor.undo' });
  const res = await ton.c.next('decor.result', (m) => m.op === 'undo');
  expect(res.done).toEqual([]);
  expect(res.skipped).toEqual([cactus.id]);
  // once the spot is free it comes back; a table or chair deleted takes its things along and brings them back together
  const [cup] = await sql<{ id: number }>(
    house,
    "SELECT id FROM decor WHERE item = 'pencil-cup' AND gone_with IS NULL",
  );
  ton.c.send({ t: 'decor.del', id: cup!.id });
  await ton.c.next('decor.gone');
  ton.c.send({ t: 'decor.undo' });
  expect((await ton.c.next('decor.result', (m) => m.op === 'undo')).done).toEqual([cup!.id]);
  // the desk owner letting go means the next undo is the desk's new owner's business: nobody else gets it back
  ton.c.send({ t: 'decor.del', id: cup!.id });
  await ton.c.next('decor.gone');
  own(ton, chair, 'release');
  await praew.c.next('desks', (m) => m.desks.length === 0);
  ton.c.send({ t: 'decor.undo' });
  const late = await ton.c.next('decor.result', (m) => m.op === 'undo');
  expect(late.done).toEqual([]);
});

it('deletes 200 ordinary pieces from a full house and restores them once in id order', async () => {
  const { house, owner } = await setup();
  const ids = await runInDurableObject(stub(house), (_o: SpaceDO, state) => {
    const db = state.storage.sql;
    db.exec('DELETE FROM decor');
    const ids = [];
    for (let i = 0; i < MAX_DECOR; i++) {
      ids.push(
        db
          .exec<{ id: number }>("INSERT INTO decor(item,x,y,by,at) VALUES ('lamp', ?, 900, 'x', 0) RETURNING id", i)
          .one().id,
      );
    }
    return ids.slice(0, 200);
  });
  owner.c.send({ t: 'decor.delMany', ids: [...ids].reverse() });
  const deleted = await owner.c.next('decor.result', (m) => m.op === 'delMany');
  expect(deleted.done).toEqual([...ids].reverse());
  expect(deleted.skipped).toEqual([]);
  expect(await alive(house)).toHaveLength(100);
  await sql(house, "INSERT INTO decor(item,x,y,by,at) VALUES ('lamp', 5, 900, 'x', 0)");
  owner.c.send({ t: 'decor.undo', skip: [ids[6]!] });
  const restored = await owner.c.next('decor.result', (m) => m.op === 'undo');
  expect(restored.done).toEqual(ids.filter((_, i) => i !== 5 && i !== 6));
  expect(restored.skipped).toEqual(ids.slice(5, 7));
  expect(await alive(house)).toHaveLength(299);
  expect(await hidden(house)).toEqual([]);
});
