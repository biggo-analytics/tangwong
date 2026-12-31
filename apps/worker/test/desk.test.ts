import { env, runInDurableObject } from 'cloudflare:test';
import { DESK_OFFLINE_MS, isDeskItem, type SpaceServerMsg } from '@tangwong/protocol';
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
    const house = await newHouse(users[0]!.cookie, 'บ้านโต๊ะประจำ');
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
    const m = o as unknown as Record<string, Map<unknown, unknown>>;
    for (const k of ['layoutRate', 'deskTransfers']) m[k]?.clear();
  });
  const people = await Promise.all(users.map((u) => join(house, u)));
  const [owner, ton, praew, mod] = people as [Who, Who, Who, Who];
  owner.c.send({ t: 'land.add', x: 59, y: 0, w: 32, h: 32 });
  await ton.c.next('layout', (m) => m.did === 'land');
  owner.c.send({ t: 'room.prefab', prefab: 'office-8', x: 62, y: 2 });
  const batch = await ton.c.next('decor.batch');
  owner.c.send({ t: 'room.prefab', prefab: 'private-work', x: 62, y: 18 });
  const priv = await ton.c.next('decor.batch');
  const chairs = batch.decor.filter((d) => isDeskItem(d.item)).map((d) => d.id);
  const privChair = priv.decor.find((d) => isDeskItem(d.item))!.id;
  // let the others' copies settle
  await sleep(50);
  for (const w of people) w.c.msgs.length = 0;
  return { house, owner, ton, praew, mod, chairs, privChair, users };
}
async function join(house: { id: string }, u: { cookie: string; uid: string }): Promise<Who> {
  const c = await connect<M>(`/api/houses/${house.id}/ws`, u.cookie);
  open.push(c);
  return { ...u, sid: (await c.next('welcome')).sid, c };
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
const own = (w: Who, id: number, op: string, extra: Record<string, unknown> = {}) =>
  w.c.send({ t: 'desk.own', id, op, ...extra });
/** Sit at a desk the way the browser does: ask, then show the character seated. */
async function sit(w: Who, chair: number, over: Record<string, unknown> = {}) {
  w.c.send({ t: 'desk.sit', id: chair });
  const me = await w.c.next('desk.me');
  expect(me.id).toBe(chair);
  w.c.send(state('rm1', { sit: true, ...over }));
}
const stateOf = (w: Who, by: Who, pred: (m: Extract<M, { t: 'state' }>) => boolean) =>
  w.c.next('state', (m) => m.sid === by.sid && pred(m));

it('the office chairs are the desks: a claim shows the owner to everyone, one desk per person unless they swap', async () => {
  const { chairs, ton, praew } = await setup();
  expect(chairs).toHaveLength(8);
  own(ton, chairs[0]!, 'claim');
  const l = await praew.c.next('desks');
  expect(l.desks).toEqual([{ chair: chairs[0], owner: ton.uid, ownerName: 'ต้น' }]);
  own(praew, chairs[0]!, 'claim');
  expect((await praew.c.next('error')).code).toBe('desk_claimed');
  own(ton, chairs[1]!, 'claim');
  expect((await ton.c.next('error')).code).toBe('desk_has');
  own(ton, chairs[1]!, 'claim', { swap: true });
  const l2 = await praew.c.next('desks', (m) => m.desks[0]?.chair === chairs[1]);
  expect(l2.desks).toHaveLength(1);
});

it('only an office chair with a desk in front of it is a desk: armchairs and lone office chairs are not', async () => {
  const { owner, ton, chairs } = await setup();
  // an office chair in the open, and an armchair, both far from any desk
  owner.c.send({ t: 'decor.add', item: 'office-chair-grey', x: 62 * 16 + 20, y: 29 * 16, turn: 2 });
  const lone = (await owner.c.next('decor')).decor.id;
  owner.c.send({ t: 'decor.add', item: 'armchair-grey', x: 62 * 16 + 80, y: 29 * 16 });
  const arm = (await owner.c.next('decor')).decor.id;
  for (const id of [lone, arm]) {
    own(ton, id, 'claim');
    expect((await ton.c.next('error')).code).toBe('no_desk');
    ton.c.send({ t: 'desk.sit', id });
    expect((await ton.c.next('error')).code).toBe('no_desk');
  }
  // the chairs of the office still are desks
  own(ton, chairs[0]!, 'claim');
  expect((await ton.c.next('desks')).desks).toHaveLength(1);
});

it('a restored room has the names on its desks again, also for whoever came in while it was gone', async () => {
  const { chairs, house, owner, ton, praew } = await setup();
  own(ton, chairs[0]!, 'claim');
  await praew.c.next('desks');
  const [office] = await sql<{ id: number }>(house, 'SELECT id FROM rooms ORDER BY id LIMIT 1');
  owner.c.send({ t: 'room.del', id: office!.id });
  await praew.c.next('layout', (m) => m.did === 'room.del');
  const late = await connect<M>(`/api/houses/${house.id}/ws`, praew.cookie);
  open.push(late);
  expect((await late.next('welcome')).desks ?? []).toEqual([]);
  owner.c.send({ t: 'room.undo', id: office!.id });
  expect((await late.next('desks')).desks).toEqual([{ chair: chairs[0], owner: ton.uid, ownerName: 'ต้น' }]);
});

it('a chair in a private room is not a desk anyone can claim', async () => {
  const { privChair, ton } = await setup();
  own(ton, privChair, 'claim');
  expect((await ton.c.next('error')).code).toBe('desk_private');
});

it('release by the owner or staff; staff hand a desk to a member at once; the owner offers hers (accept or decline)', async () => {
  const { chairs, ton, praew, mod } = await setup();
  own(ton, chairs[0]!, 'claim');
  await praew.c.next('desks');
  own(praew, chairs[0]!, 'release');
  expect((await praew.c.next('error')).code).toBe('not_allowed');
  own(mod, chairs[0]!, 'release');
  expect((await praew.c.next('desks', (m) => m.desks.length === 0)).desks).toEqual([]);
  // staff give
  own(praew, chairs[2]!, 'give', { to: praew.uid });
  expect((await praew.c.next('error')).code).toBe('not_allowed');
  own(mod, chairs[2]!, 'give', { to: ton.uid });
  expect(await ton.c.next('desk.given')).toMatchObject({ id: chairs[2], by: 'ผู้ดูแล' });
  expect((await praew.c.next('desks', (m) => m.desks[0]?.owner === ton.uid)).desks[0]!.ownerName).toBe('ต้น');
  // the owner offers; nothing changes until accepted
  own(ton, chairs[2]!, 'give', { to: praew.uid });
  expect((await ton.c.next('error')).code).toBe('not_allowed');
  own(ton, chairs[2]!, 'transfer', { to: praew.uid });
  expect(await praew.c.next('desk.given')).toMatchObject({ id: chairs[2], by: 'ต้น', offer: true });
  own(praew, chairs[2]!, 'decline');
  own(praew, chairs[2]!, 'accept');
  expect((await praew.c.next('error')).code).toBe('no_offer');
  own(ton, chairs[2]!, 'transfer', { to: praew.uid });
  await praew.c.next('desk.given');
  own(praew, chairs[2]!, 'accept');
  expect((await ton.c.next('desks', (m) => m.desks[0]?.owner === praew.uid)).desks).toHaveLength(1);
});

it('sitting sets the status to "work" for everyone and standing up gives back what was picked; focus is never overwritten', async () => {
  const { chairs, ton, praew } = await setup();
  await sit(ton, chairs[0]!);
  expect((await stateOf(praew, ton, (m) => m.status === 'work')).sit).toBe(true);
  expect((await praew.c.next('desks')).desks[0]).toMatchObject({ chair: chairs[0], sit: ton.uid, sitName: 'ต้น' });
  // walking away (the browser stops sitting): the chair is free and the status is back
  ton.c.send(state('rm1', { sit: false, status: 'free' }));
  expect((await stateOf(praew, ton, (m) => m.status === 'free')).sit).toBe(false);
  expect(await ton.c.next('desk.me')).toMatchObject({ id: 0 });
  expect(await sql(shared!.house, 'SELECT * FROM desk_sit')).toHaveLength(0);
  // someone who picked focus keeps it, while the chair still counts as taken
  await sit(praew, chairs[1]!, { status: 'focus' });
  const f = await stateOf(ton, praew, (m) => m.sit);
  expect(f.status).toBe('focus');
  expect((await ton.c.next('desks', (m) => m.desks[0]?.sit === praew.uid)).desks).toHaveLength(1);
  // the stand-up message does the same as walking away
  praew.c.send({ t: 'desk.stand' });
  expect(await praew.c.next('desk.me')).toMatchObject({ id: 0 });
  expect((await stateOf(ton, praew, (m) => m.status === 'focus')).status).toBe('focus');
});

it('a client that sets its own status keeps what it picked while seated, and others never see the flag', async () => {
  const { chairs, ton, praew } = await setup();
  await sit(ton, chairs[0]!, { status: 'free', ownStatus: true });
  const seated = await stateOf(praew, ton, (m) => m.sit);
  expect(seated.status).toBe('free');
  ton.c.send(state('rm1', { sit: true, status: 'work', ownStatus: true }));
  expect((await stateOf(praew, ton, (m) => m.status === 'work')).sit).toBe(true);
  ton.c.send(state('rm1', { sit: true, status: 'away', ownStatus: true }));
  const away = await stateOf(praew, ton, (m) => m.status === 'away');
  expect(away.sit).toBe(true);
  expect(JSON.stringify(away)).not.toContain('ownStatus');
  // an older client does not send it: the house still shows "work" for it while it sits
  await sit(praew, chairs[1]!, { status: 'free' });
  expect((await stateOf(ton, praew, (m) => m.status === 'work')).sit).toBe(true);
});

it("somebody else's desk cannot be taken while its owner is online, and a chair in use cannot be shared", async () => {
  const { chairs, ton, praew, mod } = await setup();
  own(ton, chairs[0]!, 'claim');
  await praew.c.next('desks');
  praew.c.send({ t: 'desk.sit', id: chairs[0] });
  const err = await praew.c.next('error');
  expect(err).toMatchObject({ code: 'desk_taken', reason: 'ต้น' });
  // an unowned chair: first come, then busy for the next person
  await sit(praew, chairs[3]!);
  mod.c.send({ t: 'desk.sit', id: chairs[3] });
  expect(await mod.c.next('error')).toMatchObject({ code: 'desk_busy', reason: 'แพรว' });
  // not a chair at all
  mod.c.send({ t: 'desk.sit', id: 999_999 });
  expect((await mod.c.next('error')).code).toBe('no_desk');
});

it('while the owner is offline anyone may sit; when the owner comes back and sits, the sitter is stood up with a notice', async () => {
  const { chairs, ton, praew, house, users } = await setup();
  own(ton, chairs[0]!, 'claim');
  await praew.c.next('desks');
  ton.c.ws.close();
  await praew.c.next('leave', (m) => m.sid === ton.sid);
  await sit(praew, chairs[0]!);
  // the owner is back: she may not be told "taken" and, pressing sit, takes the chair
  const back = await join(house, users[1]!);
  const welcome = (await join(house, users[0]!)).c; // a second watcher to see the state changes
  await sleep(50);
  welcome.msgs.length = 0;
  back.c.send({ t: 'desk.sit', id: chairs[0] });
  expect(await praew.c.next('desk.me', (m) => m.id === 0)).toMatchObject({ out: 'ต้น' });
  expect(await back.c.next('desk.me')).toMatchObject({ id: chairs[0] });
  // the sitter's status goes back to what she picked
  expect((await welcome.next('state', (m) => m.sid === praew.sid && m.status === 'free')).status).toBe('free');
  const l = await welcome.next('desks', (m) => m.desks[0]?.sit === users[1]!.uid);
  expect(l.desks[0]).toMatchObject({ owner: users[1]!.uid, sit: users[1]!.uid });
  // the evicted person cannot sit back down
  praew.c.send({ t: 'desk.sit', id: chairs[0] });
  expect((await praew.c.next('error')).code).toBe('desk_taken');
});

it('an owner who closed the tab while sitting leaves the desk free to anyone', async () => {
  const { chairs, ton, praew, mod } = await setup();
  own(ton, chairs[0]!, 'claim');
  await sit(ton, chairs[0]!);
  await mod.c.next('desks', (m) => m.desks[0]?.sit === ton.uid);
  ton.c.ws.close();
  await mod.c.next('leave', (m) => m.sid === ton.sid);
  await sit(praew, chairs[0]!);
  expect((await mod.c.next('desks', (m) => m.desks[0]?.sit === praew.uid)).desks[0]).toMatchObject({
    owner: ton.uid,
    sit: praew.uid,
  });
});

it('someone who closes the tab holds the chair for 5 minutes, then it is free; coming back before that starts standing', async () => {
  const { chairs, praew, mod, house, users } = await setup();
  await sit(praew, chairs[0]!);
  await mod.c.next('desks', (m) => m.desks[0]?.sit === praew.uid);
  praew.c.ws.close();
  await mod.c.next('leave', (m) => m.sid === praew.sid);
  mod.c.send({ t: 'desk.sit', id: chairs[0] });
  expect((await mod.c.next('error')).code).toBe('desk_busy');
  const rows = await sql<{ off_since: number }>(house, 'SELECT off_since FROM desk_sit');
  expect(rows[0]!.off_since).toBeGreaterThan(0);
  // the alarm is set for the end of the 5 minutes
  expect(DESK_OFFLINE_MS).toBe(5 * 60_000);
  await sql(house, 'UPDATE desk_sit SET off_since = ?', Date.now() - DESK_OFFLINE_MS - 1000);
  await runInDurableObject(stub(house), (o: SpaceDO) => o.alarm());
  expect((await mod.c.next('desks')).desks).toEqual([]);
  await sit(mod, chairs[0]!);
  // a sitter who reconnects within the time starts standing and the seat is let go
  mod.c.ws.close();
  await sleep(100);
  await join(house, users[3]!);
  expect(await sql(house, 'SELECT * FROM desk_sit')).toHaveLength(0);
});

it('a member who leaves the house gives up their desk', async () => {
  const { chairs, ton, praew, house } = await setup();
  own(ton, chairs[0]!, 'claim');
  await praew.c.next('desks');
  const left = await api(`/api/houses/${house.id}/leave`, { body: {}, cookie: ton.cookie });
  expect(left.status).toBe(200);
  expect((await praew.c.next('desks', (m) => m.desks.length === 0)).desks).toEqual([]);
});
