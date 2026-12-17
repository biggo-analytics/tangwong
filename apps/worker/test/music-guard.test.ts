import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import type { MusicState, SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { connect, inviteAndJoin, newHouse, signup, sleep } from './helpers';

type M = SpaceServerMsg;

async function crew() {
  const a = await signup('ต้น');
  const b = await signup('แพรว');
  const house = await newHouse(a.cookie, 'บ้านเพลงกันพลาด');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const path = `/api/houses/${house.id}/ws`;
  const ca = await connect<M>(path, a.cookie);
  await ca.next('welcome');
  const cb = await connect<M>(path, b.cookie);
  await cb.next('welcome');
  return { a, b, house, ca, cb };
}
const stub = (houseId: string) => env.SPACE.get(env.SPACE.idFromName(houseId));
const song = (vid: string, dur?: number) => ({
  t: 'music.add',
  vid,
  title: `เพลง ${vid}`,
  channel: 'ช่อง',
  ...(dur ? { dur } : {}),
});
const readMusic = (houseId: string) =>
  runInDurableObject(stub(houseId), (_o, state) =>
    JSON.parse(state.storage.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'music'").one().v),
  ) as Promise<MusicState>;

/** The current song looks as if it has played for `ms` already. */
async function playedFor(houseId: string, ms: number) {
  await runInDurableObject(stub(houseId), (_o, state) => {
    const sql = state.storage.sql;
    const st = JSON.parse(sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'music'").one().v) as MusicState;
    sql.exec("UPDATE kv SET v = ? WHERE k = 'music'", JSON.stringify({ ...st, pos: 0, at: Date.now() - ms }));
  });
}

/** Everyone who listens now has been listening for `ms`. */
async function listeningFor(houseId: string, uid: string, ms: number) {
  await runInDurableObject(stub(houseId), (_o, state) => {
    for (const ws of state.getWebSockets(`uid:${uid}`)) {
      const p = ws.deserializeAttachment() as { listenAt?: number };
      p.listenAt = Date.now() - ms;
      ws.serializeAttachment(p);
    }
  });
}

it('does not believe an end or a fault reported by somebody who has just begun to listen, while others listen', async () => {
  const x = await crew();
  x.ca.send(song('aaaaaaaaaa1'));
  x.ca.send(song('aaaaaaaaaa2'));
  x.ca.send({ t: 'music.listen', on: true });
  await x.cb.next('music.who', (m) => m.uids.length === 1);
  await listeningFor(x.house.id, x.a.uid, 60_000);
  await playedFor(x.house.id, 60_000);

  // the newcomer's player was started where the house clock stands (past the end): it says "ended" at once, then "bad"
  x.cb.send({ t: 'music.listen', on: true });
  await x.ca.next('music.who', (m) => m.uids.length === 2);
  x.cb.send({ t: 'music.ended', id: 1 });
  x.cb.send({ t: 'music.bad', id: 1 });
  await sleep(300);
  expect((await readMusic(x.house.id)).cur).toBe(1);

  // the one who has listened for long is believed
  x.ca.send({ t: 'music.ended', id: 1 });
  expect((await x.cb.next('music', (m) => m.st.cur === 2)).st.cur).toBe(2);

  // and the newcomer too once they are no longer new
  await listeningFor(x.house.id, x.b.uid, 60_000);
  await playedFor(x.house.id, 60_000);
  x.cb.send({ t: 'music.ended', id: 2 });
  expect((await x.ca.next('music', (m) => m.st.cur === null)).st.queue).toEqual([]);
});

it('still believes a newcomer who is the only one listening', async () => {
  const x = await crew();
  x.ca.send(song('aaaaaaaaaa1'));
  x.ca.send(song('aaaaaaaaaa2'));
  await x.cb.next('music', (m) => m.st.queue.length === 2);
  x.cb.send({ t: 'music.listen', on: true });
  await x.ca.next('music.who', (m) => m.uids.length === 1);
  await playedFor(x.house.id, 60_000);
  x.cb.send({ t: 'music.ended', id: 1 });
  expect((await x.ca.next('music', (m) => m.st.cur === 2)).st.cur).toBe(2);
  x.cb.send({ t: 'music.bad', id: 2 });
  expect((await x.ca.next('music', (m) => m.st.cur === null)).st.queue).toEqual([]);
});

it('goes on to the next song when the clock runs well past the known length and nobody says it ended', async () => {
  const x = await crew();
  x.ca.send(song('aaaaaaaaaa1', 100));
  x.ca.send(song('aaaaaaaaaa2', 100));
  x.ca.send({ t: 'music.listen', on: true });
  await x.cb.next('music.who', (m) => m.uids.length === 1);

  // a little past the end: listeners are given time to report it
  await playedFor(x.house.id, 105_000);
  await runDurableObjectAlarm(stub(x.house.id));
  expect((await readMusic(x.house.id)).cur).toBe(1);

  // 10 seconds past: the house goes on by itself, and everybody is told
  await playedFor(x.house.id, 111_000);
  await runDurableObjectAlarm(stub(x.house.id));
  expect((await x.cb.next('music', (m) => m.st.cur === 2)).st.cur).toBe(2);
  const st = await readMusic(x.house.id);
  expect(st.playing).toBe(true);
  expect(st.pos).toBeLessThan(5000);

  // a song whose length is not known is left to the listeners
  await playedFor(x.house.id, 100_000_000);
  await runInDurableObject(stub(x.house.id), (_o, state) => {
    const s = JSON.parse(
      state.storage.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'music'").one().v,
    ) as MusicState;
    s.queue = s.queue.map(({ dur: _d, ...t }) => t);
    state.storage.sql.exec("UPDATE kv SET v = ? WHERE k = 'music'", JSON.stringify(s));
  });
  await runDurableObjectAlarm(stub(x.house.id));
  expect((await readMusic(x.house.id)).cur).toBe(2);
});
