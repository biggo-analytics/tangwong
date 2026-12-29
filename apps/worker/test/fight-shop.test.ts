import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { encodeMove, FIGHT_HP, type SpaceServerMsg } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { type Client, connect, inviteAndJoin, newHouse, signup, sleep, waitFor } from './helpers';

type M = SpaceServerMsg;
const HOME = { x: 344, y: 404 };
const key = () => `k${Math.random().toString(36).slice(2, 12)}`;

async function pair() {
  const [a, b] = [await signup('ต้น'), await signup('แพรว')];
  const house = await newHouse(a.cookie, 'บ้านร้านค้า');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const path = `/api/houses/${house.id}`;
  const ca = await connect<M>(`${path}/ws`, a.cookie);
  const sa = (await ca.next('welcome')).sid;
  const cb = await connect<M>(`${path}/ws`, b.cookie);
  const sb = (await cb.next('welcome')).sid;
  ca.send({ t: 'fight.set', on: true });
  cb.send({ t: 'fight.set', on: true });
  await ca.next('fight.peer', (m) => m.sid === sb);
  await cb.next('fight.peer', (m) => m.sid === sa);
  const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
  const bank = env.BANK.get(env.BANK.idFromName(house.id));
  return { a, b, house, path, ca, cb, sa, sb, stub, bank };
}
const bags = (c: Client<M>) => c.msgs.filter((m) => m.t === 'fight.bag');
const hits = (c: Client<M>) => c.msgs.filter((m) => m.t === 'fight.hit');
async function walk(c: Client<M>, ...points: [number, number][]) {
  for (const [x, y] of points) c.ws.send(encodeMove({ x, y, dir: 'down' }));
  await sleep(60);
}
async function buy(c: Client<M>, item: string, at: 'stall' | 'quick' = 'quick', k = key()) {
  const before = bags(c).length;
  c.send({ t: 'fight.buy', item, at, key: k });
  const reply = await waitFor(() => bags(c).slice(before).at(-1));
  return { reply, key: k };
}

/** Simulate a crash after the durable purchase intent, with or without its bank debit. */
async function interrupted(w: Awaited<ReturnType<typeof pair>>, paid = true, request = key()) {
  const account = w.b.uid;
  const pending = { key: `fb:${account}:${request}:bat:quick`, receipt: crypto.randomUUID(), item: 'bat', amount: 300 };
  await runInDurableObject(w.stub, (_, ctx) => {
    ctx.storage.sql.exec('INSERT INTO kv(k,v) VALUES (?,?)', `fpend:${account}`, JSON.stringify(pending));
  });
  const debit = { account, key: pending.key, amount: pending.amount, receipt: pending.receipt };
  if (paid) expect(await w.bank.spend(debit)).toMatchObject({ ok: true, grant: true });
  return { debit, request };
}

describe('fight shop', { timeout: 30_000 }, () => {
  it('sells at the button for the full price, takes the chips once and puts the item in a slot', async () => {
    const w = await pair();
    const { reply, key: k } = await buy(w.ca, 'bat');
    expect(reply?.t === 'fight.bag' && reply.bag).toMatchObject({ sel: 1, slots: ['bat', null], left: { bat: 25 } });
    const chips = reply?.t === 'fight.bag' ? reply.chips : undefined;
    expect(chips).toBeGreaterThan(0);
    // the same key again gives nothing more and costs nothing more
    w.ca.send({ t: 'fight.buy', item: 'bat', at: 'quick', key: k });
    await sleep(150);
    const again = bags(w.ca).at(-1);
    expect(again?.t === 'fight.bag' && again.chips).toBeUndefined();
    const r = await env.BANK.get(env.BANK.idFromName(w.house.id)).balance(w.a.uid);
    expect(r).toBe(chips);
  });

  it('refuses what is not sold there, a shop piece that is not close, and what the chips cannot pay', async () => {
    const w = await pair();
    expect((await buy(w.ca, 'pan')).reply).toMatchObject({ error: 'not_sold' });
    expect((await buy(w.ca, 'bat', 'stall')).reply).toMatchObject({ error: 'far' });
    expect((await buy(w.ca, 'hand')).reply).toMatchObject({ error: 'not_sold' });
    expect((await buy(w.ca, 'gun')).reply).toMatchObject({ chips: 400 });
    expect((await buy(w.ca, 'bat')).reply).toMatchObject({ chips: 100 });
    expect((await buy(w.ca, 'helmet')).reply).toMatchObject({ error: 'chips' });
  });

  it('charges once for two rapid clicks with different keys and allows a refill after use', async () => {
    const w = await pair();
    const count = bags(w.ca).length;
    for (const k of ['first_click', 'second_click']) w.ca.send({ t: 'fight.buy', item: 'bat', at: 'quick', key: k });
    await waitFor(() => bags(w.ca).length >= count + 2);
    expect(bags(w.ca).at(-1)).toMatchObject({ bag: { left: { bat: 25 } } });
    expect(await w.bank.balance(w.a.uid)).toBe(700);
    w.ca.send({ t: 'fight.hit' });
    await w.ca.next('fight.bag', (m) => m.bag.left.bat === 24);
    expect((await buy(w.ca, 'bat')).reply).toMatchObject({ chips: 400, bag: { left: { bat: 25 } } });
    expect(await w.bank.balance(w.a.uid)).toBe(400);
  });

  it('a buy sent again with the same key is neither paid nor given twice, even after other buys', async () => {
    const w = await pair();
    const first = await buy(w.ca, 'bat');
    await buy(w.ca, 'pillow');
    const again = await buy(w.ca, 'bat', 'quick', first.key);
    const bag = again.reply?.t === 'fight.bag' ? again.reply.bag : null;
    expect(bag?.left.bat).toBe(25);
    const left = await env.BANK.get(env.BANK.idFromName(w.house.id)).balance(w.a.uid);
    expect(left).toBe(1000 - 300 - 100);
  });

  it('resumes a paid purchase on reconnect and a replay of that key cannot refill an item', async () => {
    const w = await pair();
    w.cb.ws.close();
    await w.ca.next('leave', (m) => m.sid === w.sb);
    const { request } = await interrupted(w);
    const again = await connect<M>(`${w.path}/ws`, w.b.cookie);
    const restored = await again.next('fight.bag', (m) => m.chips !== undefined);
    expect(restored).toMatchObject({ chips: 700, bag: { left: { bat: 25 } } });
    again.send({ t: 'fight.hit' });
    await again.next('fight.bag', (m) => m.bag.left.bat === 24);
    // Even a crash during a replay must not cause a new grant on recovery.
    await interrupted(w, false, request);
    again.send({ t: 'fight.buy', item: 'pillow', at: 'quick', key: key() });
    const next = await again.next('fight.bag', (m) => m.chips === 600);
    expect(next.bag.left).toEqual({ bat: 24, pillow: 30 });
    expect(await w.bank.balance(w.b.uid)).toBe(600);
  });

  it('recovers a dropped reply from the house alarm even if the player does not reconnect', async () => {
    const w = await pair();
    await interrupted(w);
    await runInDurableObject(w.stub, (_, ctx) => ctx.storage.setAlarm(Date.now() + 30_000));
    await runDurableObjectAlarm(w.stub);
    const result = await w.cb.next('fight.bag', (m) => m.chips === 700);
    expect(result.bag.left.bat).toBe(25);
    expect(await w.bank.balance(w.b.uid)).toBe(700);
  });

  it('serializes distinct purchases while a previous debit is still pending', async () => {
    const w = await pair();
    const first = await interrupted(w, false);
    w.cb.send({ t: 'fight.buy', item: 'pillow', at: 'quick', key: key() });
    w.cb.send({ t: 'fight.buy', item: 'helmet', at: 'quick', key: key() });
    w.cb.send({ t: 'fight.buy', item: 'bat', at: 'quick', key: first.request });
    const settled = await w.cb.next('fight.bag', (m) => m.chips === 400);
    expect(settled.bag.left).toEqual({ bat: 25, pillow: 30, helmet: 40 });
    expect(await w.bank.balance(w.b.uid)).toBe(400);
    expect(await w.bank.audit()).toMatchObject({ sum: 0, negatives: 0 });
  });

  for (const action of ['kick', 'forget'] as const) {
    it(`clears the bag on ${action} and reverses only the undelivered purchase, once`, async () => {
      const w = await pair();
      await buy(w.cb, 'helmet');
      const { debit } = await interrupted(w);
      expect(await w.bank.balance(w.b.uid)).toBe(500);
      const removed = action === 'kick' ? await w.stub.remove(w.a.uid, w.b.uid, true) : await w.stub.forget(w.b.uid);
      expect(removed.ok).toBe(true);
      await waitFor(async () => (await w.bank.balance(w.b.uid)) === 800);
      await w.bank.cancelSpend(debit.receipt);
      expect(await w.bank.spend(debit)).toMatchObject({ ok: false, code: 'cancelled' });
      expect(await w.bank.balance(w.b.uid)).toBe(800);
      expect(await w.bank.audit()).toMatchObject({ sum: 0, negatives: 0 });
      expect(
        await runInDurableObject(w.stub, (_, ctx) =>
          ctx.storage.sql
            .exec(
              "SELECT k FROM kv WHERE k IN (?, ?, ?) OR k GLOB 'frefund:*'",
              `fight:${w.b.uid}`,
              `fbag:${w.b.uid}`,
              `fpend:${w.b.uid}`,
            )
            .toArray(),
        ),
      ).toEqual([]);
    });
  }

  it('blocks a late debit when cancellation reached the bank before the purchase', async () => {
    const bank = env.BANK.get(env.BANK.newUniqueId());
    const debit = { account: 'test', key: 'fb:test:late:bat:quick', receipt: crypto.randomUUID(), amount: 300 };
    await bank.cancelSpend(debit.receipt);
    expect(await bank.spend(debit)).toMatchObject({ ok: false, code: 'cancelled' });
    expect(await bank.balance(debit.account)).toBe(1000);
  });

  it('the shop piece in the house sells 20% cheaper and has the special items, to whoever stands next to it', async () => {
    const w = await pair();
    w.ca.send({ t: 'decor.add', item: 'shop-table-glass', x: HOME.x + 10, y: HOME.y, turn: 0, flip: false });
    await sleep(300);
    const bat = await buy(w.cb, 'bat', 'stall');
    expect(bat.reply).toMatchObject({ chips: 1000 - 240, bag: { left: { bat: 25 } } });
    const pan = await buy(w.cb, 'pan', 'stall');
    expect(pan.reply).toMatchObject({ chips: 1000 - 240 - 450, bag: { left: { pan: 25 } } });
    // away from the piece it is just a button's price list
    await walk(w.cb, [HOME.x + 400, HOME.y]);
    expect((await buy(w.cb, 'knife', 'stall')).reply).toMatchObject({ error: 'far' });
  });

  it('judges the hit by the item: a bat takes 15, uses itself up, and the others see what is held', async () => {
    const w = await pair();
    const { x, y } = HOME;
    await buy(w.ca, 'bat');
    expect(await w.cb.next('fight.peer', (m) => m.sid === w.sa && m.fighter?.item === 'bat')).toBeTruthy();
    await walk(w.ca, [x - 40, y], [x - 20, y]);
    await sleep(850);
    w.ca.send({ t: 'fight.hit' });
    const hit = await w.cb.next('fight.hit');
    expect(hit).toMatchObject({ from: w.sa, to: w.sb, item: 'bat', dmg: 15, fighter: { hp: FIGHT_HP - 15 } });
    await sleep(100);
    expect(bags(w.ca).at(-1)).toMatchObject({ bag: { left: { bat: 24 } } });
    // slot 0 is bare hands again
    w.ca.send({ t: 'fight.slot', i: 0 });
    await sleep(100);
    expect(bags(w.ca).at(-1)).toMatchObject({ bag: { sel: 0 } });
  });

  it('a gun hits along the line it faces from far away, and a miss still costs a shot', async () => {
    const w = await pair();
    const { x, y } = HOME;
    await buy(w.ca, 'gun');
    await walk(w.ca, [x - 250, y], [x - 240, y]);
    await sleep(900);
    w.ca.send({ t: 'fight.hit' });
    expect(await w.cb.next('fight.hit')).toMatchObject({ item: 'gun', dmg: 10 });
    await walk(w.ca, [x - 250, y + 60], [x - 240, y + 60]);
    // this walk turned the shooter down-right; there is nobody on that line
    await sleep(900);
    const before = hits(w.cb).length;
    w.ca.send({ t: 'fight.hit' });
    await sleep(150);
    expect(hits(w.cb).length).toBe(before);
    expect(bags(w.ca).at(-1)).toMatchObject({ bag: { left: { gun: 28 } } });
  });

  it('a guard cuts the hit to a fifth, lasts 3 seconds at most, then rests; a guarding person cannot hit', async () => {
    const w = await pair();
    const { x, y } = HOME;
    await walk(w.ca, [x - 40, y], [x - 20, y]);
    w.cb.send({ t: 'fight.block', on: true });
    expect(await w.ca.next('fight.peer', (m) => m.sid === w.sb && !!m.fighter?.guard)).toBeTruthy();
    await sleep(520);
    w.ca.send({ t: 'fight.hit' });
    expect((await w.cb.next('fight.hit')).fighter.hp).toBe(FIGHT_HP - 1);
    // the guarding one does not hit back
    w.cb.send({ t: 'fight.hit' });
    await sleep(150);
    expect(hits(w.ca).filter((m) => m.t === 'fight.hit' && m.from === w.sb)).toHaveLength(0);
    // stopping starts the rest: a new guard is not accepted at once
    w.cb.send({ t: 'fight.block', on: false });
    const rest = await w.ca.next('fight.peer', (m) => m.sid === w.sb && !!m.fighter?.rest);
    expect(rest.fighter?.rest).toBeGreaterThan(1000);
    w.cb.send({ t: 'fight.block', on: true });
    await sleep(120);
    expect(w.ca.msgs.filter((m) => m.t === 'fight.peer' && m.sid === w.sb && m.fighter?.guard).length).toBe(0);
  });

  it('worn gear and running shoes show on the person for everybody', async () => {
    const w = await pair();
    await buy(w.ca, 'helmet');
    expect(await w.cb.next('fight.peer', (m) => m.sid === w.sa && m.fighter?.hat === 1)).toBeTruthy();
    await buy(w.ca, 'speed');
    w.ca.send({ t: 'fight.hit' });
    const peer = await w.cb.next('fight.peer', (m) => m.sid === w.sa && (m.fighter?.fast ?? 0) > 9000);
    expect(peer).toBeTruthy();
    // the shoes are used up: the bag has none left
    await sleep(150);
    const last = bags(w.ca).at(-1);
    expect(last?.t === 'fight.bag' && (last.bag.left.speed ?? 0)).toBe(0);
  });

  it('a helmet takes a fifth off and wears out with the hits', async () => {
    const w = await pair();
    const { x, y } = HOME;
    await buy(w.cb, 'helmet');
    await walk(w.ca, [x - 40, y], [x - 20, y]);
    await sleep(520);
    w.ca.send({ t: 'fight.hit' });
    expect((await w.cb.next('fight.hit')).dmg).toBe(4);
    await sleep(100);
    expect(bags(w.cb).at(-1)).toMatchObject({ bag: { left: { helmet: 39 } } });
  });
});
