import { env, runInDurableObject } from 'cloudflare:test';
import { encodeMove, NEAR_CHAT_RADIUS, nearChatReaches, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { canHear } from '../src/space-do';
import { migrateHouse } from '../src/space-schema';
import { connect, inviteAndJoin, newHouse, setSchemaBefore, signup, sleep } from './helpers';

type M = SpaceServerMsg;

async function crew() {
  const a = await signup('ต้น');
  const [b, c] = [await signup('แพรว'), await signup('บอย')];
  const house = await newHouse(a.cookie, 'บ้านคนใกล้');
  for (const m of [b, c]) await inviteAndJoin(a.cookie, m.cookie, house.id);
  const path = `/api/houses/${house.id}/ws`;
  const open = async (cookie: string) => {
    const w = await connect<M>(path, cookie);
    await w.next('welcome');
    return w;
  };
  const [ca, cb, cc] = [await open(a.cookie), await open(b.cookie), await open(c.cookie)];
  // a and b stand together, c far away
  ca.ws.send(encodeMove({ x: 300, y: 380, dir: 'left' }));
  cb.ws.send(encodeMove({ x: 340, y: 380, dir: 'left' }));
  cc.ws.send(encodeMove({ x: 3000, y: 3000, dir: 'left' }));
  await sleep(150);
  const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
  const stored = () =>
    runInDurableObject(
      stub,
      (_o, state) =>
        state.storage.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM chat WHERE scope = 'near'").one().n,
    );
  return { a, b, c, house, path, ca, cb, cc, stub, stored, open };
}

it('a message to the people nearby reaches only them, says who, and is not stored', async () => {
  const x = await crew();
  x.ca.send({ t: 'chat', text: 'ใครว่างไหม', scope: 'near' });
  const mine = (await x.ca.next('chat', (m) => m.msg.scope === 'near')).msg;
  const theirs = (await x.cb.next('chat', (m) => m.msg.scope === 'near')).msg;
  for (const m of [mine, theirs]) expect(m).toMatchObject({ uid: x.a.uid, text: 'ใครว่างไหม', to: [x.b.uid] });
  expect(mine.id).toBeLessThan(0);
  expect(mine.id).toBe(theirs.id);
  await sleep(150);
  expect(x.cc.msgs.some((m) => m.t === 'chat')).toBe(false);
  expect(await x.stored()).toBe(0);
  // two messages never share an id
  x.ca.send({ t: 'chat', text: 'อีกข้อความ', scope: 'near' });
  const again = (await x.ca.next('chat', (m) => m.msg.text === 'อีกข้อความ')).msg;
  expect(again.id).not.toBe(mine.id);
  expect(await x.stored()).toBe(0);
  // a person who joins later never sees it: not in the welcome, not in the history
  const late = await connect<M>(x.path, x.c.cookie);
  const w = await late.next('welcome');
  expect(w.chat.some((m) => m.text === 'ใครว่างไหม')).toBe(false);
});

it('with nobody in range the writer still gets their own message, with an empty list', async () => {
  const x = await crew();
  x.cc.send({ t: 'chat', text: 'มีใครไหม', scope: 'near' });
  const m = (await x.cc.next('chat', (e) => e.msg.scope === 'near')).msg;
  expect(m.to).toEqual([]);
  await sleep(100);
  expect(x.ca.msgs.some((e) => e.t === 'chat')).toBe(false);
});

it('a house message is still stored and sent to everyone', async () => {
  const x = await crew();
  x.ca.send({ t: 'chat', text: 'ถึงทั้งบ้าน', scope: 'all' });
  const got = (await x.cc.next('chat', (m) => m.msg.text === 'ถึงทั้งบ้าน')).msg;
  expect(got.id).toBeGreaterThan(0);
  expect(got.to).toBeUndefined();
});

it('the client rule for who a message reaches is the worker rule', () => {
  const zones = ['', 'whisper', 'meet', 'x'];
  const pts = [0, 100, 159, 160, 161, 400];
  let n = 0;
  for (const za of zones)
    for (const zb of zones)
      for (const dx of pts)
        for (const dy of [0, 120]) {
          const a = { x: 50, y: 50, zone: za, sid: 1, call: false };
          const b = { x: 50 + dx, y: 50 + dy, zone: zb, sid: 2, call: false };
          expect(nearChatReaches(a, b), `${za}|${zb}|${dx},${dy}`).toBe(canHear(a, b));
          n++;
        }
  expect(n).toBeGreaterThan(100);
  expect(NEAR_CHAT_RADIUS).toBe(160);
});

it('removes the near messages stored by an older version, with their reactions', async () => {
  const x = await crew();
  await runInDurableObject(x.stub, (_o, state) => {
    const sql = state.storage.sql;
    sql.exec("INSERT INTO chat(uid, name, text, scope, at, ch) VALUES ('u', 'ก', 'เก่าใกล้ๆ', 'near', 1, 0)");
    const id = sql.exec<{ id: number }>("SELECT id FROM chat WHERE text = 'เก่าใกล้ๆ'").one().id;
    sql.exec("INSERT INTO chat(uid, name, text, scope, at, ch) VALUES ('u', 'ก', 'เก่าทั้งบ้าน', 'all', 2, 0)");
    sql.exec("INSERT INTO reactions(kind, id, emoji, uid, at) VALUES ('c', ?, '👍', 'u', 1)", id);
    setSchemaBefore(sql, 'nearNotStored');
    migrateHouse(state.storage);
    migrateHouse(state.storage);
  });
  const left = await runInDurableObject(x.stub, (_o, state) => ({
    near: state.storage.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM chat WHERE scope = 'near'").one().n,
    all: state.storage.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM chat WHERE text = 'เก่าทั้งบ้าน'").one().n,
    rx: state.storage.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM reactions').one().n,
  }));
  expect(left).toEqual({ near: 0, all: 1, rx: 0 });
});
