import { env, runInDurableObject } from 'cloudflare:test';
import { encodeMove, FIGHT_HP, type SpaceServerMsg } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { api, type Client, connect, inviteAndJoin, newHouse, signup, sleep } from './helpers';

type M = SpaceServerMsg;
/** Where everyone arrives on the first map: two people who have not walked stand on the same spot. */
const HOME = { x: 344, y: 404 };
const STATE = { zone: 'yard', status: 'free', mic: false, cam: false, share: false, sit: false, lock: false };

async function pair(on = true) {
  const [a, b] = [await signup('ต้น'), await signup('แพรว')];
  const house = await newHouse(a.cookie, 'บ้านต่อสู้');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const path = `/api/houses/${house.id}`;
  const ca = await connect<M>(`${path}/ws`, a.cookie);
  const sa = (await ca.next('welcome')).sid;
  const cb = await connect<M>(`${path}/ws`, b.cookie);
  const sb = (await cb.next('welcome')).sid;
  if (on) {
    ca.send({ t: 'fight.set', on: true });
    cb.send({ t: 'fight.set', on: true });
    await ca.next('fight.peer', (m) => m.sid === sb);
    await cb.next('fight.peer', (m) => m.sid === sa);
  }
  const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
  const settings = (cookie: string, body: unknown) => api(`${path}/fight`, { method: 'PATCH', cookie, body });
  return { a, b, house, path, ca, cb, sa, sb, stub, settings };
}

const hits = (c: Client<M>) => c.msgs.filter((m) => m.t === 'fight.hit');

/** `c` hits once, past its own cooldown; says whether it landed. */
async function swing(c: Client<M>): Promise<boolean> {
  await sleep(520);
  const before = hits(c).length;
  c.send({ t: 'fight.hit' });
  await sleep(80);
  return hits(c).length > before;
}

/** Walk: the house takes the way someone faces from these steps. */
async function walk(c: Client<M>, ...points: [number, number][]) {
  for (const [x, y] of points) c.ws.send(encodeMove({ x, y, dir: 'down' }));
  await sleep(60);
}

// every swing waits out the cooldown, so these take longer than most
describe('fight mode', { timeout: 20_000 }, () => {
  it('is off until switched on, and nobody who has it off is hit', async () => {
    const w = await pair(false);
    w.ca.send({ t: 'fight.hit' });
    w.ca.send({ t: 'fight.set', on: true });
    expect(await w.cb.next('fight.peer')).toMatchObject({ sid: w.sa, fighter: { hp: FIGHT_HP, down: 0 } });
    expect(await swing(w.ca)).toBe(false);
    w.cb.send({ t: 'fight.set', on: true });
    await w.ca.next('fight.peer', (m) => m.sid === w.sb);
    expect(await swing(w.ca)).toBe(true);
    expect(await w.cb.next('fight.hit')).toMatchObject({ from: w.sa, to: w.sb, fighter: { hp: 95 } });
    // switched off again: the bar goes, and hits stop both ways
    w.cb.send({ t: 'fight.set', on: false });
    const off = await w.ca.next('fight.peer', (m) => m.sid === w.sb && !m.fighter);
    expect(off.fighter).toBeUndefined();
    w.ca.msgs.length = 0;
    expect(await swing(w.ca)).toBe(false);
    expect(await swing(w.cb)).toBe(false);
  });

  it('leaves people in a car out of it: they neither swing nor get hit', async () => {
    const w = await pair();
    w.ca.send({ t: 'decor.add', item: 'car-1', x: HOME.x - 20, y: HOME.y + 10 });
    const car = (await w.ca.next('decor', (m) => m.decor.item === 'car-1')).decor;
    w.cb.send({ t: 'car.in', id: car.id });
    await w.ca.next('car.seats');
    expect(await swing(w.ca)).toBe(false);
    expect(await swing(w.cb)).toBe(false);
    w.cb.send({ t: 'car.out' });
    await w.ca.next('car.seats', (m) => m.seats.every((s) => s === null));
    expect(await swing(w.ca)).toBe(true);
  });

  it('hits only in front, within a fist, judged from the walking the house has seen', async () => {
    const w = await pair();
    const { x, y } = HOME;
    // walked rightwards up to 20 px short of the friend
    await walk(w.ca, [x - 40, y], [x - 20, y]);
    expect(await swing(w.ca)).toBe(true);
    // now walking away: the back is turned
    await walk(w.ca, [x - 30, y]);
    expect(await swing(w.ca)).toBe(false);
    // facing again but too far
    await walk(w.ca, [x - 80, y], [x - 70, y]);
    expect(await swing(w.ca)).toBe(false);
    // a tile and a half short is still too far; right next to the friend is a hit
    await walk(w.ca, [x - 40, y], [x - 24, y]);
    expect(await swing(w.ca)).toBe(false);
    await walk(w.ca, [x - 18, y], [x - 16, y]);
    expect(await swing(w.ca)).toBe(true);
  });

  it('keeps the gap between two hits and takes no target or damage from the message', async () => {
    const w = await pair();
    w.ca.send({ t: 'fight.hit', to: w.sb, dmg: 100 });
    expect((await w.ca.next('error')).code).toBe('bad_message');
    w.ca.send({ t: 'fight.hit' });
    w.ca.send({ t: 'fight.hit' });
    w.ca.send({ t: 'fight.hit' });
    await sleep(120);
    expect(hits(w.cb)).toHaveLength(1);
  });

  it('knocks down at no power, leaves the fallen alone, and does not let a fallen person hit', async () => {
    const w = await pair();
    await runInDurableObject(w.stub, (_, ctx) => {
      for (const ws of ctx.getWebSockets(`sid:${w.sb}`))
        ws.serializeAttachment({
          ...ws.deserializeAttachment(),
          fs: { hp: 5, hurtAt: Date.now(), downUntil: 0, safeUntil: 0 },
        });
    });
    expect(await swing(w.ca)).toBe(true);
    const fall = await w.cb.next('fight.hit');
    expect(fall.fighter.hp).toBe(0);
    expect(fall.fighter.down).toBeGreaterThan(3000);
    expect(await swing(w.ca)).toBe(false);
    expect(await swing(w.cb)).toBe(false);
    // someone arriving sees the fall as it is now
    const again = await connect<M>(`${w.path}/ws`, w.a.cookie);
    const welcome = await again.next('welcome');
    expect(welcome.fighter).toMatchObject({ hp: FIGHT_HP });
    expect(welcome.peers.find((p) => p.sid === w.sb)?.fighter).toMatchObject({ hp: 0 });
  });

  it('pauses both ways for do not disturb, focus and a call', async () => {
    const w = await pair();
    const both = async () => [await swing(w.ca), await swing(w.cb)];
    w.cb.send({ t: 'dnd', until: Date.now() + 60_000 });
    expect(await both()).toEqual([false, false]);
    w.cb.send({ t: 'dnd', until: 0 });
    w.cb.send({ t: 'state', ...STATE, status: 'focus', call: false });
    expect(await both()).toEqual([false, false]);
    w.cb.send({ t: 'state', ...STATE, call: true });
    expect(await both()).toEqual([false, false]);
    w.cb.send({ t: 'state', ...STATE, call: false, pair: w.sa });
    expect(await both()).toEqual([false, false]);
    w.cb.send({ t: 'state', ...STATE, call: false });
    expect(await both()).toEqual([true, true]);
  });

  it('is off in meeting and work rooms until the house allows each, and never goes through a private wall', async () => {
    const w = await pair();
    const inZone = async (zone: string, other = zone) => {
      w.ca.send({ t: 'state', ...STATE, zone, call: false });
      w.cb.send({ t: 'state', ...STATE, zone: other, call: false });
      await sleep(60);
    };
    await inZone('meet');
    expect(await swing(w.ca)).toBe(false);
    expect((await w.settings(w.a.cookie, { meet: true })).status).toBe(200);
    expect((await w.cb.next('house')).house.fight).toEqual({ meet: true });
    expect(await swing(w.ca)).toBe(true);
    await inZone('meet', 'yard');
    expect(await swing(w.ca)).toBe(false);

    // a built room with a desk chair on its floor is a work room; the same room without one is not
    await runInDurableObject(w.stub, (_, ctx) => {
      ctx.storage.sql.exec(
        "INSERT INTO rooms(id, x, y, w, h, by, at) VALUES (1, 60, 1, 8, 8, 'x', 0), (2, 70, 1, 8, 8, 'x', 0)",
      );
      ctx.storage.sql.exec(
        "INSERT INTO decor(item, x, y, by, at) VALUES ('office-chair-grey', ?, ?, 'x', 0)",
        63 * 16,
        6 * 16,
      );
    });
    await inZone('rm2');
    expect(await swing(w.ca)).toBe(true);
    await inZone('rm1');
    expect(await swing(w.ca)).toBe(false);
    expect((await w.settings(w.a.cookie, { work: true })).status).toBe(200);
    expect(await swing(w.ca)).toBe(true);
    expect((await w.settings(w.a.cookie, { work: false, meet: false })).status).toBe(200);
    expect(await swing(w.ca)).toBe(false);
  });

  it('lets only the owner and co-owners switch it off for the whole house', async () => {
    const w = await pair();
    expect((await w.settings(w.b.cookie, { on: false })).status).toBe(403);
    expect((await w.stub.setFight(w.b.uid, { on: false })).ok).toBe(false);
    expect((await w.settings(w.a.cookie, { on: 'no' })).status).toBe(400);
    expect((await w.settings(w.a.cookie, { on: false })).status).toBe(200);
    expect((await w.cb.next('house')).house.fight).toEqual({ off: true });
    expect(await swing(w.ca)).toBe(false);
    expect((await w.settings(w.a.cookie, { on: true })).status).toBe(200);
    expect(await swing(w.ca)).toBe(true);
  });

  it('remembers each person’s switch across visits', async () => {
    const w = await pair();
    w.cb.ws.close();
    await w.ca.next('leave', (m) => m.sid === w.sb);
    const again = await connect<M>(`${w.path}/ws`, w.b.cookie);
    const welcome = await again.next('welcome');
    expect(welcome.fighter).toMatchObject({ hp: FIGHT_HP });
    const back = await w.ca.next('join', (m) => m.peer.sid === welcome.sid);
    expect(back.peer.fighter).toMatchObject({ hp: FIGHT_HP });
  });

  it('restores the slots and gear on switching back on after joining with fighting off', async () => {
    const w = await pair();
    w.cb.send({ t: 'fight.buy', item: 'bat', at: 'quick', key: 'first_bat' });
    await w.cb.next('fight.bag', (m) => m.bag.left.bat === 25);
    w.cb.send({ t: 'fight.buy', item: 'helmet', at: 'quick', key: 'first_helmet' });
    await w.cb.next('fight.bag', (m) => m.bag.left.helmet === 40);
    w.cb.send({ t: 'fight.set', on: false });
    await w.ca.next('fight.peer', (m) => m.sid === w.sb && !m.fighter);
    w.cb.ws.close();
    await w.ca.next('leave', (m) => m.sid === w.sb);
    const again = await connect<M>(`${w.path}/ws`, w.b.cookie);
    const welcome = await again.next('welcome');
    expect(welcome.fighter).toBeUndefined();
    again.send({ t: 'fight.set', on: true });
    const bag = await again.next('fight.bag');
    expect(bag.bag).toMatchObject({ slots: ['bat', null], sel: 1, left: { bat: 25, helmet: 40 } });
    const back = await w.ca.next('fight.peer', (m) => m.sid === welcome.sid);
    expect(back.fighter).toMatchObject({ item: 'bat', hat: 1 });
  });

  it('the last shot and the last helmet use leave no stale equipment in a hit or a subsequent welcome', async () => {
    const w = await pair();
    await runInDurableObject(w.stub, (_, ctx) => {
      const bag = { sel: 1, slots: ['balloon', null], left: { balloon: 1 } };
      const armour = { sel: 0, slots: [null, null], left: { helmet: 1 } };
      ctx.storage.sql.exec(
        'INSERT INTO kv(k,v) VALUES (?,?),(?,?)',
        `fbag:${w.a.uid}`,
        JSON.stringify({ bag }),
        `fbag:${w.b.uid}`,
        JSON.stringify({ bag: armour }),
      );
    });
    w.ca.send({ t: 'fight.set', on: true });
    w.cb.send({ t: 'fight.set', on: true });
    await w.ca.next('fight.peer', (m) => m.sid === w.sb && m.fighter?.hat === 1);
    await w.cb.next('fight.peer', (m) => m.sid === w.sa && m.fighter?.item === 'balloon');
    await walk(w.ca, [HOME.x - 40, HOME.y], [HOME.x - 20, HOME.y]);
    w.ca.send({ t: 'fight.hit' });
    const hit = await w.cb.next('fight.hit');
    expect(hit.fighter.hat).toBeUndefined();
    const third = await signup('ไผ่');
    await inviteAndJoin(w.a.cookie, third.cookie, w.house.id);
    const visitor = await connect<M>(`${w.path}/ws`, third.cookie);
    const welcome = await visitor.next('welcome');
    const attacker = welcome.peers.find((p) => p.sid === w.sa);
    expect(attacker?.fighter).toBeTruthy();
    expect(attacker?.fighter?.item).toBeUndefined();
  });

  it('forgets the switch when the person leaves the house', async () => {
    const w = await pair();
    const kept = () =>
      runInDurableObject(w.stub, (_, ctx) =>
        ctx.storage.sql.exec<{ k: string }>("SELECT k FROM kv WHERE k LIKE 'fight:%' ORDER BY k").toArray(),
      );
    expect(await kept()).toHaveLength(2);
    expect((await api(`${w.path}/leave`, { cookie: w.b.cookie, body: {} })).status).toBe(200);
    expect(await kept()).toEqual([{ k: `fight:${w.a.uid}` }]);
    expect((await api(`${w.path}/forget-me`, { cookie: w.a.cookie, body: {} })).status).toBeLessThan(500);
  });
});
