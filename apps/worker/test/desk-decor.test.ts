import { env, runInDurableObject } from 'cloudflare:test';
import {
  DESK_MAX_ITEMS,
  type Decor,
  deskSurface,
  deskTable,
  isDeskItem,
  type SpaceServerMsg,
} from '@tangwong/protocol';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { api, type Client, connect, inviteAndJoin, newHouse, signup, sleep } from './helpers';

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
    const house = await newHouse(users[0]!.cookie, 'บ้านแต่งโต๊ะ');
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
    state.storage.sql.exec('UPDATE members SET decor = 0');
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
const put = (w: Who, desk: number, item: string, p: { x: number; y: number }) =>
  w.c.send({ t: 'decor.add', item, x: p.x, y: p.y, desk });
const onDesk = (house: { id: string }, chair: number) =>
  sql<{ id: number; item: string }>(house, 'SELECT id, item FROM decor WHERE desk = ? AND gone_with IS NULL', chair);
const errorCode = async (w: Who) => (await w.c.next('error')).code;

it('only the desk owner puts things on the desk top, moves or removes them; staff cannot, and the table going takes them along', async () => {
  const { house, owner, ton, praew, mod, chairs, decor } = await setup();
  const chair = chairs[0]!;
  own(ton, chair, 'claim');
  await praew.c.next('desks');
  // nobody else may put a thing there, not even staff
  for (const w of [praew, owner, mod]) {
    put(w, chair, 'cactus-flower', spot(decor, chair, 0));
    expect(await errorCode(w)).toBe('not_allowed');
  }
  put(ton, chair, 'cactus-flower', spot(decor, chair, 0));
  const placed = (await praew.c.next('decor', (m) => m.decor.item === 'cactus-flower')).decor;
  expect(placed.desk).toBe(chair);
  // the house owner and a mod cannot move or delete it
  for (const w of [praew, owner, mod]) {
    w.c.send({ t: 'decor.move', id: placed.id, x: placed.x + 5, y: placed.y });
    expect(await errorCode(w)).toBe('not_allowed');
    w.c.send({ t: 'decor.del', id: placed.id });
    expect(await errorCode(w)).toBe('not_allowed');
  }
  expect(await onDesk(house, chair)).toHaveLength(1);
  // the owner: off the desk, on top of another thing, then a good move
  ton.c.send({ t: 'decor.move', id: placed.id, x: placed.x, y: placed.y + 40 });
  expect(await errorCode(ton)).toBe('off_desk');
  put(ton, chair, 'pencil-cup', spot(decor, chair, 1));
  const cup = (await praew.c.next('decor', (m) => m.decor.item === 'pencil-cup')).decor;
  ton.c.send({ t: 'decor.move', id: cup.id, x: placed.x + 1, y: placed.y });
  expect(await errorCode(ton)).toBe('desk_overlap');
  ton.c.send({ t: 'decor.move', id: cup.id, x: cup.x + 4, y: cup.y });
  expect((await praew.c.next('decor', (m) => m.decor.id === cup.id)).decor.x).toBe(cup.x + 4);
  // an item that is not for a desk top
  put(ton, chair, 'sofa-grey', spot(decor, chair, 3));
  expect(await errorCode(ton)).toBe('bad_item');
  // the owner deletes
  ton.c.send({ t: 'decor.del', id: cup.id });
  expect((await praew.c.next('decor.gone')).id).toBe(cup.id);
  // a lamp (or anything) can still be switched by anyone: only turning and moving are the owner's
  put(ton, chair, 'lamp-cream', spot(decor, chair, 2));
  const lamp = (await praew.c.next('decor', (m) => m.decor.item === 'lamp-cream')).decor;
  praew.c.send({ t: 'decor.set', id: lamp.id, on: true });
  expect((await ton.c.next('decor', (m) => m.decor.id === lamp.id && m.decor.on === true)).decor.on).toBe(true);
  // moving the table moves what lies on it; deleting it deletes them
  const table = deskTable(decor.find((d) => d.id === chair)!, decor)!;
  owner.c.send({ t: 'decor.move', id: table.id, x: table.x + 8, y: table.y });
  const moved = await ton.c.next('decor.batch', (m) => m.decor.some((d) => d.id === placed.id));
  expect(moved.decor.find((d) => d.id === placed.id)!.x).toBe(placed.x + 8);
  owner.c.send({ t: 'decor.del', id: table.id });
  const gone = await ton.c.next('decor.batch', (m) => m.gone.includes(placed.id));
  expect(gone.gone).toContain(lamp.id);
  expect(await onDesk(house, chair)).toHaveLength(0);
});

it('a desk holds at most 40 small things: the 41st is refused with desk_full', async () => {
  const { house, ton, chairs, decor } = await setup();
  const chair = chairs[0]!;
  own(ton, chair, 'claim');
  await ton.c.next('desks');
  await runInDurableObject(stub(house), (_o: SpaceDO, state) => {
    for (let i = 0; i < DESK_MAX_ITEMS; i++)
      state.storage.sql.exec("INSERT INTO decor(item, x, y, desk, by, at) VALUES ('bonsai', 1, 1, ?, 'x', 0)", chair);
  });
  put(ton, chair, 'cactus-flower', spot(decor, chair, 0));
  expect(await errorCode(ton)).toBe('desk_full');
});

it('release and handing over delete the desk top only when asked; letting go by staff or leaving keeps it', async () => {
  const { house, ton, praew, mod, chairs, decor } = await setup();
  const [a, b, c, d] = chairs as [number, number, number, number];
  // with "ลบของบนโต๊ะ": the things put there and the PC set that came with the room go
  own(ton, a, 'claim');
  await ton.c.next('desks');
  put(ton, a, 'cactus-flower', spot(decor, a, 0));
  await ton.c.next('decor', (m) => m.decor.item === 'cactus-flower');
  own(ton, a, 'release', { wipe: true });
  const wiped = await ton.c.next('decor.batch', (m) => m.gone.length > 0);
  expect(wiped.gone).toHaveLength(2);
  // without it the things stay, and whoever claims the desk next owns them
  own(ton, b, 'claim');
  await ton.c.next('desks');
  put(ton, b, 'cactus-flower', spot(decor, b, 0));
  await ton.c.next('decor', (m) => m.decor.item === 'cactus-flower');
  own(ton, b, 'release');
  await ton.c.next('desks', (m) => m.desks.length === 0);
  expect(await onDesk(house, b)).toHaveLength(1);
  own(praew, b, 'claim');
  await praew.c.next('desks', (m) => m.desks.length === 1);
  const mine = (await onDesk(house, b))[0]!;
  praew.c.msgs.length = 0;
  praew.c.send({ t: 'decor.move', id: mine.id, x: spot(decor, b, 2).x, y: spot(decor, b, 2).y });
  expect((await praew.c.next('decor', (m) => m.decor.id === mine.id)).decor.x).toBe(spot(decor, b, 2).x);
  // staff letting a desk go cannot wipe it, even if they ask
  own(mod, b, 'release', { wipe: true });
  await praew.c.next('desks', (m) => m.desks.length === 0);
  expect(await onDesk(house, b)).toHaveLength(1);
  // an offer: the things go only when the other person accepts
  own(ton, c, 'claim');
  await ton.c.next('desks');
  put(ton, c, 'bonsai', spot(decor, c, 0));
  await ton.c.next('decor', (m) => m.decor.item === 'bonsai');
  own(ton, c, 'transfer', { to: praew.uid, wipe: true });
  await praew.c.next('desk.given');
  expect(await onDesk(house, c)).toHaveLength(1);
  own(praew, c, 'accept');
  await praew.c.next('decor.batch', (m) => m.gone.length > 0);
  expect(await onDesk(house, c)).toHaveLength(0);
  void d;
});

it('a desk in my own private room needs no claim and is not counted: I may still claim one shared desk', async () => {
  const { house, ton, praew, owner, chairs, privChair, room, decor } = await setup();
  // before the room has an owner nobody can decorate its desk
  put(ton, privChair, 'cactus-flower', spot(decor, privChair, 0));
  expect(await errorCode(ton)).toBe('not_allowed');
  ton.c.send({ t: 'room.own', id: room, op: 'claim' });
  const l = await praew.c.next('desks', (m) => m.desks.some((x) => x.chair === privChair));
  expect(l.desks.find((x) => x.chair === privChair)).toMatchObject({ owner: ton.uid, ownerName: 'ต้น', room: true });
  // not claimable or releasable on its own
  own(ton, privChair, 'release');
  expect(await errorCode(ton)).toBe('desk_private');
  // a shared desk is still available to claim (no desk_has, no swap)
  own(ton, chairs[0]!, 'claim');
  const both = await praew.c.next('desks', (m) => m.desks.some((x) => x.chair === chairs[0]));
  expect(both.desks.filter((x) => x.owner === ton.uid)).toHaveLength(2);
  // decorating the room's desk straight away; others, staff included, cannot
  put(ton, privChair, 'cactus-flower', spot(decor, privChair, 0));
  const it1 = (await praew.c.next('decor', (m) => m.decor.item === 'cactus-flower')).decor;
  expect(it1.desk).toBe(privChair);
  owner.c.send({ t: 'decor.del', id: it1.id });
  expect(await errorCode(owner)).toBe('not_allowed');
  expect(await onDesk(house, privChair)).toHaveLength(1);
});

it('giving the room away takes its desks and the things on them to the new owner', async () => {
  const { house, ton, praew, owner, privChair, room, decor } = await setup();
  ton.c.send({ t: 'room.own', id: room, op: 'claim' });
  await praew.c.next('desks', (m) => m.desks.some((x) => x.chair === privChair));
  put(ton, privChair, 'bonsai', spot(decor, privChair, 0));
  const it1 = (await praew.c.next('decor', (m) => m.decor.item === 'bonsai')).decor;
  owner.c.send({ t: 'room.own', id: room, op: 'give', to: praew.uid });
  const l = await ton.c.next('desks', (m) => m.desks.some((x) => x.chair === privChair && x.owner === praew.uid));
  expect(l.desks.find((x) => x.chair === privChair)).toMatchObject({ owner: praew.uid, room: true });
  expect(await onDesk(house, privChair)).toHaveLength(1);
  // the old owner may no longer touch them; the new owner may
  ton.c.send({ t: 'decor.del', id: it1.id });
  expect(await errorCode(ton)).toBe('not_allowed');
  praew.c.send({ t: 'decor.del', id: it1.id });
  expect((await ton.c.next('decor.gone')).id).toBe(it1.id);
});
