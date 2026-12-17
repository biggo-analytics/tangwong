import { env, runInDurableObject } from 'cloudflare:test';
import type { MusicState, SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { connect, inviteAndJoin, newHouse, signup, sleep } from './helpers';

type M = SpaceServerMsg;

async function crew() {
  const a = await signup('ต้น');
  const b = await signup('แพรว');
  const house = await newHouse(a.cookie, 'บ้านเพลงต่อเอง');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const path = `/api/houses/${house.id}/ws`;
  const ca = await connect<M>(path, a.cookie);
  await ca.next('welcome');
  const cb = await connect<M>(path, b.cookie);
  await cb.next('welcome');
  return { a, b, house, ca, cb };
}
type Crew = Awaited<ReturnType<typeof crew>>;
const song = (vid: string, title = `เพลง ${vid}`) => ({ t: 'music.add', vid, title, channel: 'ช่อง' });
const latest = async (c: Crew['ca'], pred?: (m: Extract<M, { t: 'music' }>) => boolean) => c.next('music', pred);

/** Make the current song look as if it has played for `ms` already. */
async function playedFor(houseId: string, ms: number) {
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(houseId)), (_o, state) => {
    const sql = state.storage.sql;
    const st = JSON.parse(sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'music'").one().v) as MusicState;
    sql.exec("UPDATE kv SET v = ? WHERE k = 'music'", JSON.stringify({ ...st, pos: 0, at: Date.now() - ms }));
  });
}

/** The test house's SpaceDO, told that YouTube is the fixed-answer stand-in (the e2e seam). */
async function fakeYouTube(houseId: string) {
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(houseId)), (o) => {
    (o as unknown as { env: Record<string, unknown> }).env = { ...env, E2E_FAKE_YOUTUBE: '1' };
  });
}

it('adds similar songs by itself when the queue runs out, only when the switch is on, a few at a time', async () => {
  const x = await crew();
  await fakeYouTube(x.house.id);

  // a listener is the one who reports an ending
  x.ca.send({ t: 'music.listen', on: true });
  await x.cb.next('music.who', (m) => m.uids.length === 1);

  // off by default: the queue just ends
  x.ca.send(song('fakeVideo01', 'เพลงแรก'));
  await latest(x.ca, (m) => m.st.queue.length === 1);
  await playedFor(x.house.id, 60_000);
  x.ca.send({ t: 'music.ended', id: 1 });
  expect((await latest(x.ca, (m) => m.st.cur === null)).st.auto).toBeUndefined();

  // on: the switch reaches both people; the next song to end is followed by songs from the same channel
  x.ca.send({ t: 'music.auto', on: true });
  expect((await latest(x.cb, (m) => m.st.auto === true)).st.auto).toBe(true);
  x.ca.send(song('fakeVideo01', 'เพลงแรก'));
  await latest(x.ca, (m) => m.st.seq === 2 && m.st.cur === 2);
  await playedFor(x.house.id, 60_000);
  const cur = 2;
  x.ca.send({ t: 'music.ended', id: cur });
  const filled = await latest(x.ca, (m) => m.st.queue.length > 0 && m.st.queue[0]?.uid === 'auto');
  // the search words were the channel of the song that ended, and the song that just played is not queued again
  expect(filled.st.queue.map((t) => t.vid)).toEqual(['fakeVideo02', 'fakeVideo03']);
  expect(filled.st.queue[0]).toMatchObject({ name: 'เพลงที่คล้ายกัน', title: 'ช่อง เพลงที่ 2' });
  expect(filled.st.cur).toBe(filled.st.queue[0]!.id);
  expect(filled.st.playing).toBe(true);
  expect(filled.st.auto).toBe(true);
  const units = async () =>
    runInDurableObject(env.DIRECTORY.get(env.DIRECTORY.idFromName('directory')), (_o, state) =>
      state.storage.sql
        .exec<{ k: string; n: number }>(
          'SELECT k, n FROM music_quota WHERE k IN (?, ?) ORDER BY k',
          `house:${x.house.id}`,
          `uid:${x.a.uid}`,
        )
        .toArray()
        .map((r) => r.n),
    );
  // it asked once, charged to the house and to the person whose action ran the queue out; not again while songs wait
  await sleep(100);
  expect(await units()).toEqual([1, 1]);

  // the house's day is used up: the queue is left to end
  await runInDurableObject(env.DIRECTORY.get(env.DIRECTORY.idFromName('directory')), (_o, state) => {
    state.storage.sql.exec('UPDATE music_quota SET n = 20 WHERE k = ?', `house:${x.house.id}`);
  });
  x.ca.send({ t: 'music.rm', id: filled.st.queue[1]!.id });
  await playedFor(x.house.id, 60_000);
  x.ca.send({ t: 'music.ended', id: filled.st.cur! });
  const ended = await latest(x.ca, (m) => m.st.cur === null);
  expect(ended.st.queue).toEqual([]);

  // and it can be switched off again
  x.ca.send({ t: 'music.auto', on: false });
  expect((await latest(x.cb, (m) => m.st.auto === false)).st.auto).toBe(false);
});
