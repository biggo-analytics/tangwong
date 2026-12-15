import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import type { MusicState, SpaceServerMsg } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import {
  type DirectoryDO,
  MUSIC_PLAYLIST_UNITS,
  MUSIC_PLAYLISTS_PER_UID,
  MUSIC_SEARCH_UNITS,
  MUSIC_SEARCHES_PER_IP,
  MUSIC_SEARCHES_PER_UID,
  MUSIC_UNITS_PER_DAY,
} from '../src/directory-do';
import { connect, inviteAndJoin, newHouse, signup, sleep } from './helpers';

// House music: late presses, the saved song clock and the site-wide search quota (music.test.ts has the rest; a
// file of its own keeps each file under the signup rate limit).
type M = SpaceServerMsg;
const V1 = 'dQw4w9WgXcQ';
const V2 = 'aaaaaaaaaa2';
const V3 = 'aaaaaaaaaa3';

async function crew() {
  const a = await signup('ต้น');
  const b = await signup('แพรว');
  const house = await newHouse(a.cookie, 'บ้านเพลง');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const path = `/api/houses/${house.id}/ws`;
  const ca = await connect<M>(path, a.cookie);
  await ca.next('welcome');
  const cb = await connect<M>(path, b.cookie);
  await cb.next('welcome');
  return { a, b, house, ca, cb };
}
const song = (vid: string) => ({ t: 'music.add', vid, title: `เพลง ${vid}`, channel: 'ช่อง' });

/** Make the current song look as if it has played for `ms` already. */
async function playedFor(houseId: string, ms: number) {
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(houseId)), (_o, state) => {
    const sql = state.storage.sql;
    const st = JSON.parse(sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'music'").one().v) as MusicState;
    sql.exec("UPDATE kv SET v = ? WHERE k = 'music'", JSON.stringify({ ...st, pos: 0, at: Date.now() - ms }));
  });
}

it('moves on once when two people press next on the same song together', async () => {
  const x = await crew();
  for (const v of [V1, V2, V3]) x.ca.send(song(v));
  await x.cb.next('music', (m) => m.st.queue.length === 3);
  // both saw song 1 playing
  x.ca.send({ t: 'music.next', id: 1 });
  x.cb.send({ t: 'music.next', id: 1 });
  await x.ca.next('music', (m) => m.st.cur === 2);
  await sleep(150);
  expect(x.ca.msgs.filter((m) => m.t === 'music' && m.st.cur === 3)).toHaveLength(0);
  // a seek or previous meant for song 1 does not touch song 2
  const seen = x.ca.msgs.length;
  x.cb.send({ t: 'music.seek', ms: 90_000, id: 1 });
  x.cb.send({ t: 'music.prev', id: 1 });
  await sleep(150);
  expect(x.ca.msgs.slice(seen).filter((m) => m.t === 'music')).toHaveLength(0);
  // without an id (an older page) next still works
  x.cb.send({ t: 'music.next' });
  expect((await x.ca.next('music', (m) => m.st.cur === 3)).st.cur).toBe(3);
});

it('saves where the song is every so often while somebody listens, so a restart does not rewind it', async () => {
  const x = await crew();
  x.ca.send(song(V1));
  await x.cb.next('music');
  x.cb.send({ t: 'music.listen', on: true });
  await x.ca.next('music.who');
  await playedFor(x.house.id, 40_000);
  const stub = env.SPACE.get(env.SPACE.idFromName(x.house.id));
  expect(await runDurableObjectAlarm(stub)).toBe(true);
  await runInDurableObject(stub, (_o, state) => {
    const st = JSON.parse(
      state.storage.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'music'").one().v,
    ) as MusicState;
    // rebased to now with the 40 s that played, so a listener after a restart picks up from there
    expect(st.pos).toBeGreaterThanOrEqual(40_000);
    expect(st.pos).toBeLessThan(45_000);
    expect(Math.abs(st.at - Date.now())).toBeLessThan(5000);
  });
  // and the next save is planned
  await runInDurableObject(stub, async (_o, state) => {
    expect(await state.storage.getAlarm()).not.toBeNull();
  });
});

describe('the daily YouTube search quota (one count for the whole site)', () => {
  const dir = () => env.DIRECTORY.get(env.DIRECTORY.idFromName('directory'));
  const reset = () =>
    runInDurableObject(dir(), (_o: DirectoryDO, state) => {
      state.storage.sql.exec('DELETE FROM music_quota');
    });
  const DAY1 = Date.UTC(2026, 11, 2, 10);
  const DAY2 = Date.UTC(2026, 11, 3, 10);

  it('gives each person a few searches a day, then says no until the next day', async () => {
    await reset();
    for (let i = 0; i < MUSIC_SEARCHES_PER_UID; i++)
      expect(await dir().musicSearch('u-a', `10.0.0.${i}`, DAY1)).toBe(true);
    expect(await dir().musicSearch('u-a', '10.0.1.1', DAY1)).toBe(false);
    // someone else still can
    expect(await dir().musicSearch('u-b', '10.0.1.1', DAY1)).toBe(true);
    // a new day starts over, and the old day's counts are dropped
    expect(await dir().musicSearch('u-a', '10.0.1.1', DAY2)).toBe(true);
    await runInDurableObject(dir(), (_o: DirectoryDO, state) => {
      const days = state.storage.sql.exec<{ day: string }>('SELECT DISTINCT day FROM music_quota').toArray();
      expect(days.map((d) => d.day)).toEqual(['2026-12-03']);
    });
  });

  it('counts a playlist read in the site day and gives each person a share of them, apart from searches', async () => {
    await reset();
    for (let i = 0; i < MUSIC_PLAYLISTS_PER_UID; i++) expect(await dir().musicPlaylist('u-a', DAY1)).toBe(true);
    expect(await dir().musicPlaylist('u-a', DAY1)).toBe(false);
    expect(await dir().musicPlaylist('u-b', DAY1)).toBe(true);
    // searches are a share of their own
    expect(await dir().musicSearch('u-a', '10.0.0.1', DAY1)).toBe(true);
    await runInDurableObject(dir(), (_o: DirectoryDO, state) => {
      const units = state.storage.sql.exec<{ n: number }>("SELECT n FROM music_quota WHERE k = 'units'").one().n;
      expect(units).toBe((MUSIC_PLAYLISTS_PER_UID + 1) * MUSIC_PLAYLIST_UNITS + MUSIC_SEARCH_UNITS);
    });
    // the site's day: nobody reads one once there is no room, and the refusal is not counted
    await runInDurableObject(dir(), (_o: DirectoryDO, state) => {
      state.storage.sql.exec(
        "UPDATE music_quota SET n = ? WHERE k = 'units'",
        MUSIC_UNITS_PER_DAY - MUSIC_PLAYLIST_UNITS + 1,
      );
    });
    expect(await dir().musicPlaylist('u-c', DAY1)).toBe(false);
    expect(await dir().musicPlaylist('u-c', DAY2)).toBe(true);
  });

  it('counts a search the house makes by itself in the site, the house and the person, the units once', async () => {
    await reset();
    for (let i = 0; i < MUSIC_SEARCHES_PER_UID; i++)
      expect(await dir().musicAutoSearch('h1', `u-${i}`, DAY1)).toBe(true);
    // the house's day is used up, whoever acts
    expect(await dir().musicAutoSearch('h1', 'u-new', DAY1)).toBe(false);
    // the person's own day is used up (shared with their searches), in any house
    for (let i = 0; i < MUSIC_SEARCHES_PER_UID; i++)
      expect(await dir().musicAutoSearch(`h-${i}`, 'u-busy', DAY1)).toBe(true);
    expect(await dir().musicAutoSearch('h-fresh', 'u-busy', DAY1)).toBe(false);
    expect(await dir().musicSearch('u-busy', '10.0.0.1', DAY1)).toBe(false);
    expect(await dir().musicAutoSearch('h-fresh', 'u-other', DAY1)).toBe(true);
    await runInDurableObject(dir(), (_o: DirectoryDO, state) => {
      const units = state.storage.sql.exec<{ n: number }>("SELECT n FROM music_quota WHERE k = 'units'").one().n;
      expect(units).toBe((MUSIC_SEARCHES_PER_UID * 2 + 1) * MUSIC_SEARCH_UNITS);
    });
  });

  it('caps one address however many guest accounts it makes', async () => {
    await reset();
    for (let i = 0; i < MUSIC_SEARCHES_PER_IP; i++)
      expect(await dir().musicSearch(`guest-${i}`, '10.9.9.9', DAY1)).toBe(true);
    expect(await dir().musicSearch('guest-new', '10.9.9.9', DAY1)).toBe(false);
    expect(await dir().musicSearch('guest-new', '10.9.9.10', DAY1)).toBe(true);
  });

  it('stops the whole site before the key runs out of units, and a refused search is not counted', async () => {
    await reset();
    await runInDurableObject(dir(), (_o: DirectoryDO, state) => {
      state.storage.sql.exec(
        "INSERT INTO music_quota(day, k, n) VALUES ('2026-12-02', 'units', ?)",
        MUSIC_UNITS_PER_DAY - MUSIC_SEARCH_UNITS,
      );
    });
    expect(await dir().musicSearch('u-a', '10.0.0.1', DAY1)).toBe(true);
    expect(await dir().musicSearch('u-b', '10.0.0.2', DAY1)).toBe(false);
    await runInDurableObject(dir(), (_o: DirectoryDO, state) => {
      const n = (k: string) =>
        state.storage.sql.exec<{ n: number }>('SELECT n FROM music_quota WHERE k = ?', k).toArray()[0]?.n ?? 0;
      expect(n('units')).toBe(MUSIC_UNITS_PER_DAY);
      expect(n('uid:u-b')).toBe(0);
    });
  });
});
