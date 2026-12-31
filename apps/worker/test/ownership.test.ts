import { env, runInDurableObject } from 'cloudflare:test';
import { KNOCK_WAIT_MS, type Layout, PASS_MS, plateText, prefabById, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { api, type Client, connect, grant, inviteAndJoin, newHouse, resetRoles, signup, sleep } from './helpers';

type M = SpaceServerMsg;
type Who = { uid: string; cookie: string; sid: number; c: Client<M> };

const stub = (house: { id: string }) => env.SPACE.get(env.SPACE.idFromName(house.id));
const resetRate = (house: { id: string }) =>
  runInDurableObject(stub(house), (o: SpaceDO) => {
    (o as unknown as { layoutRate: Map<string, unknown> }).layoutRate.clear();
  });
const sql = <T>(house: { id: string }, q: string, ...args: (string | number)[]) =>
  runInDurableObject(
    stub(house),
    (_o: SpaceDO, state) => state.storage.sql.exec<Record<string, never>>(q, ...args).toArray() as T[],
  );

/** A house with new land and a private room (room 1) placed by its owner; people: owner, two members and a mod. */
// Sign-ups and invites are rate limited, so the four people share one house; every test starts from a clean map.
let shared: { house: { id: string }; users: { cookie: string; uid: string }[] } | undefined;
const open: Client<M>[] = [];
async function setup(prefab = 'private-work') {
  if (!shared) {
    const users = [];
    for (const n of ['เจ้าของ', 'ต้น', 'แพรว', 'ผู้ดูแล']) users.push(await signup(n));
    const house = await newHouse(users[0]!.cookie, 'บ้านเจ้าของห้อง');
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
    for (const t of ['rooms', 'decor', 'walls', 'doors', 'land', 'corridors', 'room_pass'])
      state.storage.sql.exec(`DELETE FROM ${t}`);
    resetRoles(state.storage.sql);
    const m = o as unknown as Record<string, Map<unknown, unknown>>;
    for (const k of ['knocks', 'knockWait', 'transfers', 'layoutRate']) m[k]?.clear();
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
  owner.c.send({ t: 'room.prefab', prefab, x: 62, y: 2 });
  const lay = await ton.c.next('layout', (m) => m.did === 'prefab');
  await ton.c.next('decor.batch');
  return { house, owner, ton, praew, mod, room: lay.room!, layout: lay.layout };
}
const state = (zone: string, over: Record<string, unknown> = {}) => ({
  t: 'state',
  zone,
  status: 'free',
  mic: false,
  cam: false,
  share: false,
  sit: false,
  lock: false,
  call: false,
  ...over,
});
const roomOf = (l: { layout: Layout }, id: number) => l.layout.rooms.find((r) => r.id === id)!;
const owned = (w: Who, id: number, op: string, extra: Record<string, unknown> = {}) =>
  w.c.send({ t: 'room.own', id, op, ...extra });

it('a private room starts vacant ("ว่าง · ให้จอง"); a plain room cannot be owned', async () => {
  const { room, layout, owner } = await setup();
  expect(layout.rooms.find((r) => r.id === room)).toMatchObject({ priv: true });
  expect(layout.rooms.find((r) => r.id === room)!.owner).toBeUndefined();
  expect(plateText(layout.rooms[0]!)).toBe('ว่าง · ให้จอง');
  // a pantry is not a private room: no owner, no lock
  owner.c.send({ t: 'room.prefab', prefab: 'pantry', x: 62, y: 16 });
  const pan = await owner.c.next('layout', (m) => m.did === 'prefab' && m.room !== room);
  const pantry = pan.layout.rooms.find((r) => r.id === pan.room)!;
  expect(pantry.priv).toBeUndefined();
  owned(owner, pantry.id, 'claim');
  expect((await owner.c.next('error')).code).toBe('no_room');
});

it('a member claims a vacant room in one step; one room per person unless they agree to swap; release keeps the decor', async () => {
  const { room, ton, praew, owner, house } = await setup();
  const decorBefore = (await sql<{ n: number }>(house, 'SELECT COUNT(*) AS n FROM decor'))[0]!.n;
  expect(decorBefore).toBeGreaterThan(0);
  owned(ton, room, 'claim');
  const l1 = await praew.c.next('layout', (m) => m.did === 'own');
  expect(roomOf(l1, room)).toMatchObject({ owner: ton.uid, ownerName: 'ต้น' });
  expect(plateText(roomOf(l1, room))).toBe('ห้องของต้น');
  // taken: nobody else can claim it
  owned(praew, room, 'claim');
  expect((await praew.c.next('error')).code).toBe('room_taken');
  // a second room: refused for ต้น without the swap flag
  owner.c.send({ t: 'room.prefab', prefab: 'private-rest', x: 75, y: 2 });
  const second = (await owner.c.next('layout', (m) => m.did === 'prefab' && m.room !== room)).room!;
  owned(ton, second, 'claim');
  expect((await ton.c.next('error')).code).toBe('has_room');
  owned(ton, second, 'claim', { swap: true });
  const l2 = await praew.c.next('layout', (m) => m.did === 'own' && roomOf(m, second).owner === ton.uid);
  expect(roomOf(l2, room).owner).toBeUndefined();
  // only the owner (or staff) releases; decor stays
  owned(praew, second, 'release');
  expect((await praew.c.next('error')).code).toBe('not_allowed');
  owned(ton, second, 'release');
  const l3 = await praew.c.next('layout', (m) => m.did === 'own' && roomOf(m, second).owner === undefined);
  expect(roomOf(l3, second).priv).toBe(true);
  const decorAfter = (await sql<{ n: number }>(house, 'SELECT COUNT(*) AS n FROM decor WHERE gone_with IS NULL'))[0]!.n;
  expect(decorAfter).toBe(decorBefore + prefabById('private-rest')!.pieces.length);
});

it('the house owner and mods hand a room to a member (and take it back); members cannot', async () => {
  const { room, ton, praew, owner, mod } = await setup();
  owned(praew, room, 'give', { to: ton.uid });
  expect((await praew.c.next('error')).code).toBe('not_allowed');
  owned(mod, room, 'give', { to: ton.uid });
  const given = await ton.c.next('room.given');
  expect(given).toMatchObject({ id: room, by: 'ผู้ดูแล' });
  expect(given.offer).toBeUndefined();
  const l = await praew.c.next('layout', (m) => m.did === 'own');
  expect(roomOf(l, room).owner).toBe(ton.uid);
  // handing to someone who has a room needs the swap flag only when they hold another room
  owned(owner, room, 'give', { to: praew.uid });
  expect((await praew.c.next('room.given')).id).toBe(room);
  // the staff take it back
  owned(mod, room, 'release');
  const back = await ton.c.next('layout', (m) => m.did === 'own' && roomOf(m, room).owner === undefined);
  expect(roomOf(back, room).priv).toBe(true);
});

it('the owner offers a room to someone, who has to accept; declining leaves it with the owner', async () => {
  const { room, ton, praew } = await setup();
  owned(ton, room, 'claim');
  await praew.c.next('layout', (m) => m.did === 'own');
  owned(ton, room, 'transfer', { to: praew.uid });
  expect(await praew.c.next('room.given')).toMatchObject({ id: room, by: 'ต้น', offer: true });
  owned(praew, room, 'decline');
  owned(praew, room, 'accept');
  expect((await praew.c.next('error')).code).toBe('no_offer');
  owned(ton, room, 'transfer', { to: praew.uid });
  await praew.c.next('room.given');
  owned(praew, room, 'accept');
  const l = await ton.c.next('layout', (m) => m.did === 'own' && roomOf(m, room).owner === praew.uid);
  expect(roomOf(l, room).ownerName).toBe('แพรว');
});

it('only the owner locks, unlocks and names the plate; releasing unlocks and clears the plate', async () => {
  const { room, ton, praew, mod } = await setup();
  owned(ton, room, 'claim');
  await praew.c.next('layout', (m) => m.did === 'own');
  for (const w of [praew, mod]) {
    owned(w, room, 'lock');
    expect((await w.c.next('error')).code).toBe('not_allowed');
  }
  owned(ton, room, 'lock');
  expect(roomOf(await praew.c.next('layout', (m) => m.did === 'own'), room).locked).toBe(true);
  owned(ton, room, 'plate', { text: 'ห้องทำงานต้น' });
  const named = await praew.c.next('layout', (m) => m.did === 'own' && roomOf(m, room).plate !== undefined);
  expect(plateText(roomOf(named, room))).toBe('ห้องทำงานต้น');
  owned(mod, room, 'release');
  const gone = await praew.c.next('layout', (m) => m.did === 'own' && roomOf(m, room).owner === undefined);
  expect(roomOf(gone, room).locked).toBeUndefined();
  expect(roomOf(gone, room).plate).toBeUndefined();
});

it('an unlocked owned room takes anyone; a locked one stops the way in for everyone but the owner', async () => {
  const { room, ton, praew, owner, mod, house } = await setup();
  owned(ton, room, 'claim');
  await praew.c.next('layout', (m) => m.did === 'own');
  praew.c.send(state(`rm${room}`));
  expect((await owner.c.next('state', (m) => m.sid === praew.sid)).zone).toBe(`rm${room}`);
  praew.c.send(state('yard'));
  await owner.c.next('state', (m) => m.sid === praew.sid && m.zone === 'yard');
  owned(ton, room, 'lock');
  await praew.c.next('layout', (m) => m.did === 'own' && roomOf(m, room).locked === true);
  // the house owner, a mod and a member all have to knock: walking in is refused and nobody else hears them
  ton.c.msgs.length = 0;
  for (const w of [owner, mod, praew]) {
    w.c.send(state(`rm${room}`));
    expect(await w.c.next('room.denied')).toMatchObject({ id: room });
    const seen = await ton.c.next('state', (m) => m.sid === w.sid);
    expect(seen.zone).not.toBe(`rm${room}`);
  }
  // the room's owner walks in without knocking
  ton.c.send(state(`rm${room}`));
  expect((await owner.c.next('state', (m) => m.sid === ton.sid)).zone).toBe(`rm${room}`);
  void house;
});

it('knock, "ให้เข้า", walk in within 5 minutes, stay as long as you like, walk out and you must knock again', async () => {
  const { room, ton, praew, house } = await setup();
  owned(ton, room, 'claim');
  owned(ton, room, 'lock');
  await praew.c.next('layout', (m) => m.did === 'own' && roomOf(m, room).locked === true);
  praew.c.send({ t: 'room.knock', id: room });
  const knock = await ton.c.next('room.knock');
  expect(knock).toMatchObject({ id: room, from: praew.sid, name: 'แพรว' });
  // a second knock while one is waiting does not pile up
  praew.c.send({ t: 'room.knock', id: room });
  await sleep(80);
  expect(ton.c.msgs.some((m) => m.t === 'room.knock')).toBe(false);
  // someone else cannot answer for the owner
  praew.c.send({ t: 'room.answer', id: room, sid: praew.sid, allow: true });
  expect((await praew.c.next('error')).code).toBe('not_allowed');
  ton.c.send({ t: 'room.answer', id: room, sid: praew.sid, allow: true });
  expect(await praew.c.next('room.reply')).toMatchObject({ id: room, result: 'allow', name: 'ต้น', ms: PASS_MS });
  await ton.c.next('room.knock.end');
  // walk in: accepted, and the pass is spent
  praew.c.send(state(`rm${room}`));
  expect((await ton.c.next('state', (m) => m.sid === praew.sid)).zone).toBe(`rm${room}`);
  expect(await sql(house, 'SELECT * FROM room_pass')).toHaveLength(0);
  // stays: other state changes inside the room go through (mic, status), however long
  praew.c.send(state(`rm${room}`, { mic: true }));
  expect((await ton.c.next('state', (m) => m.sid === praew.sid && m.mic)).zone).toBe(`rm${room}`);
  // walks out, then tries to walk back in: refused until a new knock
  praew.c.send(state('yard'));
  await ton.c.next('state', (m) => m.sid === praew.sid && m.zone === 'yard');
  praew.c.send(state(`rm${room}`));
  expect((await praew.c.next('room.denied')).id).toBe(room);
});

it('a pass runs out after 5 minutes if the visitor does not walk in', async () => {
  const { room, ton, praew, house } = await setup();
  owned(ton, room, 'claim');
  owned(ton, room, 'lock');
  await praew.c.next('layout', (m) => m.did === 'own' && roomOf(m, room).locked === true);
  praew.c.send({ t: 'room.knock', id: room });
  await ton.c.next('room.knock');
  ton.c.send({ t: 'room.answer', id: room, sid: praew.sid, allow: true });
  await praew.c.next('room.reply');
  // still good a moment later: the visitor can tell how long is left when asking again
  praew.c.send({ t: 'room.knock', id: room });
  const again = await praew.c.next('room.reply');
  expect(again.result).toBe('allow');
  expect(again.ms).toBeGreaterThan(PASS_MS - 5000);
  // five minutes pass
  await sql(house, 'UPDATE room_pass SET expires = ?', Date.now() - 1);
  praew.c.send(state(`rm${room}`));
  expect((await praew.c.next('room.denied')).id).toBe(room);
});

it('"ไว้ก่อน" tells the visitor, who may knock again after a minute', async () => {
  const { room, ton, praew, house } = await setup();
  owned(ton, room, 'claim');
  owned(ton, room, 'lock');
  await praew.c.next('layout', (m) => m.did === 'own' && roomOf(m, room).locked === true);
  praew.c.send({ t: 'room.knock', id: room });
  await ton.c.next('room.knock');
  ton.c.send({ t: 'room.answer', id: room, sid: praew.sid, allow: false });
  expect(await praew.c.next('room.reply')).toMatchObject({ result: 'deny', name: 'ต้น' });
  // too soon
  expect(KNOCK_WAIT_MS).toBe(60_000);
  praew.c.send({ t: 'room.knock', id: room });
  const wait = await praew.c.next('error');
  expect(wait.code).toBe('knock_wait');
  expect(Number(wait.reason)).toBeGreaterThan(50);
  expect(Number(wait.reason)).toBeLessThanOrEqual(60);
  await sleep(80);
  expect(ton.c.msgs.some((m) => m.t === 'room.knock')).toBe(false);
  // a minute later
  await runInDurableObject(stub(house), (o: SpaceDO) => {
    (o as unknown as { knockWait: Map<string, number> }).knockWait.clear();
  });
  praew.c.send({ t: 'room.knock', id: room });
  expect((await ton.c.next('room.knock')).from).toBe(praew.sid);
  // and the walk in is still refused after "ไว้ก่อน"
  praew.c.send(state(`rm${room}`));
  expect((await praew.c.next('room.denied')).id).toBe(room);
});

it('an owner who is offline or in focus mode is not disturbed: the visitor hears it straight away', async () => {
  const { room, ton, praew, mod } = await setup();
  owned(ton, room, 'claim');
  owned(ton, room, 'lock');
  await praew.c.next('layout', (m) => m.did === 'own' && roomOf(m, room).locked === true);
  ton.c.send(state('yard', { status: 'focus' }));
  await praew.c.next('state', (m) => m.sid === ton.sid && m.status === 'focus');
  praew.c.send({ t: 'room.knock', id: room });
  expect(await praew.c.next('room.reply')).toMatchObject({ result: 'busy', name: 'ต้น' });
  await sleep(80);
  expect(ton.c.msgs.some((m) => m.t === 'room.knock')).toBe(false);
  ton.c.ws.close();
  await praew.c.next('leave', (m) => m.sid === ton.sid);
  mod.c.send({ t: 'room.knock', id: room });
  expect(await mod.c.next('room.reply')).toMatchObject({ result: 'away', name: 'ต้น' });
});

it('knocking needs a locked, owned room and not your own', async () => {
  const { room, ton, praew } = await setup();
  praew.c.send({ t: 'room.knock', id: room });
  expect((await praew.c.next('error')).code).toBe('no_room');
  owned(ton, room, 'claim');
  owned(ton, room, 'lock');
  await praew.c.next('layout', (m) => m.did === 'own' && roomOf(m, room).locked === true);
  ton.c.send({ t: 'room.knock', id: room });
  expect((await ton.c.next('error')).code).toBe('not_allowed');
});

it('furniture in an owned room: only its owner and the staff change it; the owner needs no decorating right', async () => {
  const { room, ton, praew, owner, mod, house } = await setup();
  owned(ton, room, 'claim');
  await praew.c.next('layout', (m) => m.did === 'own');
  const spot = { x: 62 * 16 + 40, y: 2 * 16 + 120 };
  // ต้น is an ordinary member (no decorating right) but may furnish their own room
  ton.c.send({ t: 'decor.add', item: 'plant-office', ...spot });
  const mine = (await owner.c.next('decor')).decor;
  expect(mine.by).toBe(ton.uid);
  // another member can not touch it, and the same goes for adding in it
  praew.c.send({ t: 'room.own', id: room, op: 'plate', text: 'x' });
  expect((await praew.c.next('error')).code).toBe('not_allowed');
  praew.c.send({ t: 'decor.add', item: 'plant-office', ...spot });
  expect((await praew.c.next('error')).code).toBe('room_owned');
  // a member with the decorating right still may not furnish someone else's room
  await grant(owner.cookie, house.id, praew.uid, ['decor']);
  await praew.c.next('mroles');
  praew.c.send({ t: 'decor.move', id: mine.id, x: spot.x + 8, y: spot.y });
  expect((await praew.c.next('error')).code).toBe('room_owned');
  praew.c.send({ t: 'decor.del', id: mine.id });
  expect((await praew.c.next('error')).code).toBe('room_owned');
  // decorating alone does not let her reshape rooms (that is the build permission)
  praew.c.send({ t: 'room.move', id: room, x: 63, y: 2 });
  expect((await praew.c.next('error')).code).toBe('not_allowed');
  // but outside the room she may, and the staff may inside
  praew.c.send({ t: 'decor.add', item: 'plant-office', x: 62 * 16, y: 28 * 16 });
  expect((await praew.c.next('decor', (m) => m.decor.by === praew.uid)).decor.by).toBe(praew.uid);
  mod.c.send({ t: 'decor.move', id: mine.id, x: spot.x + 8, y: spot.y });
  expect((await mod.c.next('decor', (m) => m.decor.id === mine.id && m.decor.x === spot.x + 8)).decor).toMatchObject({
    id: mine.id,
  });
  // an ordinary member cannot add furniture outside an owned room either
  ton.c.send({ t: 'decor.add', item: 'plant-office', x: 62 * 16, y: 29 * 16 });
  expect((await ton.c.next('error')).code).toBe('not_allowed');
  // once released the room is open to decorators again and the furniture is still there
  owned(ton, room, 'release');
  await praew.c.next('layout', (m) => m.did === 'own' && roomOf(m, room).owner === undefined);
  praew.c.send({ t: 'decor.move', id: mine.id, x: spot.x + 16, y: spot.y });
  expect((await praew.c.next('decor', (m) => m.decor.id === mine.id && m.decor.x === spot.x + 16)).decor.id).toBe(
    mine.id,
  );
  expect(await sql(house, 'SELECT id FROM decor WHERE id = ?', mine.id)).toHaveLength(1);
});

it('a suite (one room with an inner wall) has one owner', async () => {
  const { room, ton, praew, layout } = await setup('private-suite');
  expect(layout.rooms.filter((r) => r.priv)).toHaveLength(1);
  expect(prefabById('private-suite')!.walls.length).toBeGreaterThan(0);
  owned(ton, room, 'claim');
  await praew.c.next('layout', (m) => m.did === 'own');
  owned(praew, room, 'claim');
  expect((await praew.c.next('error')).code).toBe('room_taken');
});

it('staff who own a room offer it like anyone (transfer); "give" is only for rooms that are not theirs', async () => {
  const { room, praew, mod } = await setup();
  owned(mod, room, 'claim');
  await praew.c.next('layout', (m) => m.did === 'own');
  owned(mod, room, 'give', { to: praew.uid });
  expect((await mod.c.next('error')).code).toBe('not_allowed');
  owned(mod, room, 'transfer', { to: praew.uid });
  expect(await praew.c.next('room.given')).toMatchObject({ id: room, offer: true });
  owned(praew, room, 'accept');
  const l = await mod.c.next('layout', (m) => m.did === 'own' && roomOf(m, room).owner === praew.uid);
  expect(roomOf(l, room).ownerName).toBe('แพรว');
});

it('a deleted room comes back to its owner, or free when they have taken another one meanwhile', async () => {
  const { room, owner, ton, praew } = await setup();
  owned(ton, room, 'claim');
  owned(ton, room, 'plate', { text: 'ห้องอ่านหนังสือ' });
  owned(ton, room, 'lock');
  await praew.c.next('layout', (m) => m.did === 'own' && roomOf(m, room).locked === true);
  owner.c.send({ t: 'room.del', id: room });
  await praew.c.next('layout', (m) => m.did === 'room.del');
  owner.c.send({ t: 'room.gone' });
  expect((await owner.c.next('rooms.gone')).rooms).toMatchObject([
    { id: room, owner: ton.uid, ownerName: 'ต้น', plate: 'ห้องอ่านหนังสือ' },
  ]);
  owner.c.send({ t: 'room.undo', id: room });
  const back = await praew.c.next('layout', (m) => m.did === 'room.undo');
  expect(roomOf(back, room)).toMatchObject({ owner: ton.uid, plate: 'ห้องอ่านหนังสือ', locked: true });

  owner.c.send({ t: 'room.del', id: room });
  await praew.c.next('layout', (m) => m.did === 'room.del');
  owner.c.send({ t: 'room.prefab', prefab: 'private-rest', x: 75, y: 2 });
  const second = (await owner.c.next('layout', (m) => m.did === 'prefab' && m.room !== room)).room!;
  owned(ton, second, 'claim');
  await praew.c.next('layout', (m) => m.did === 'own' && roomOf(m, second)?.owner === ton.uid);
  owner.c.send({ t: 'room.undo', id: room });
  const free = await praew.c.next('layout', (m) => m.did === 'room.undo');
  expect(roomOf(free, second).owner).toBe(ton.uid);
  expect(plateText(roomOf(free, room))).toBe('ว่าง · ให้จอง');
  expect(roomOf(free, room).locked).toBeUndefined();
});

it('a pass given before reconnecting is handed back on connecting', async () => {
  const { room, ton, praew, house } = await setup();
  owned(ton, room, 'claim');
  owned(ton, room, 'lock');
  await praew.c.next('layout', (m) => m.did === 'own' && roomOf(m, room).locked === true);
  praew.c.send({ t: 'room.knock', id: room });
  await ton.c.next('room.knock');
  ton.c.send({ t: 'room.answer', id: room, sid: praew.sid, allow: true });
  await praew.c.next('room.reply');
  praew.c.ws.close();
  await sleep(100);
  const again = await connect<M>(`/api/houses/${house.id}/ws`, praew.cookie);
  await again.next('welcome');
  const passes = await again.next('room.passes');
  expect(passes.passes).toHaveLength(1);
  expect(passes.passes[0]!.id).toBe(room);
  expect(passes.passes[0]!.ms).toBeGreaterThan(PASS_MS - 5000);
  void resetRate;
});

it('the owner of a private room may restyle it but cannot resize, rename or restyle a neighbour', async () => {
  const { room, ton, praew, layout } = await setup();
  owned(ton, room, 'claim');
  await ton.c.next('layout', (m) => m.did === 'own');
  const { x, y, w, h } = layout.rooms.find((r) => r.id === room)!;
  const update = { t: 'room.edit', id: room, x, y, w, h, floor: 1, wall: 2 };
  ton.c.send(update);
  expect(roomOf(await praew.c.next('layout', (m) => m.did === 'room.edit'), room)).toMatchObject({
    floor: 1,
    wall: 2,
    x,
    y,
    w,
    h,
  });
  for (const change of [{ w: w + 1 }, { name: 'เปลี่ยนชื่อ' }, { x: x + 1 }]) {
    ton.c.send({ ...update, ...change });
    expect((await ton.c.next('error')).code).toBe('not_allowed');
  }
  praew.c.send({ ...update, floor: 3 });
  expect((await praew.c.next('error')).code).toBe('not_allowed');
});

it('a member who leaves the house frees their room at once; the decor stays', async () => {
  const { room, ton, praew, house } = await setup();
  owned(ton, room, 'claim');
  owned(ton, room, 'lock');
  await praew.c.next('layout', (m) => m.did === 'own' && roomOf(m, room).locked === true);
  const before = (await sql<{ n: number }>(house, 'SELECT COUNT(*) AS n FROM decor'))[0]!.n;
  const left = await api(`/api/houses/${house.id}/leave`, { body: {}, cookie: ton.cookie });
  expect(left.status).toBe(200);
  const l = await praew.c.next('layout', (m) => m.did === 'own' && roomOf(m, room).owner === undefined);
  expect(roomOf(l, room).locked).toBeUndefined();
  expect((await sql<{ n: number }>(house, 'SELECT COUNT(*) AS n FROM decor'))[0]!.n).toBe(before);
});
