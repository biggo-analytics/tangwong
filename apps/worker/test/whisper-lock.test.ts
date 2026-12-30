import { env, runInDurableObject } from 'cloudflare:test';
import { PASS_MS, type SpaceServerMsg } from '@tangwong/protocol';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { mayWhisper, whisperList } from '../src/whisper';
import { api, type Client, connect, inviteAndJoin, newHouse, signup, sleep, waitFor } from './helpers';

type M = SpaceServerMsg;
type Who = { uid: string; cookie: string; sid: number; c: Client<M> };

let house: { id: string };
const users: { cookie: string; uid: string }[] = [];
const open: Client<M>[] = [];
const stub = () => env.SPACE.get(env.SPACE.idFromName(house.id));
const list = () =>
  runInDurableObject(stub(), (_o: SpaceDO, state) => {
    const row = state.storage.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'whisper'").toArray()[0];
    return row ? (JSON.parse(row.v) as Record<string, number>) : null;
  });

async function join(u: { cookie: string; uid: string }): Promise<Who> {
  const c = await connect<M>(`/api/houses/${house.id}/ws`, u.cookie);
  open.push(c);
  return { ...u, sid: (await c.next('welcome')).sid, c };
}
const state = (zone: string, lock = false) => ({
  t: 'state',
  zone,
  status: 'free',
  mic: false,
  cam: false,
  share: false,
  sit: false,
  lock,
  call: false,
});
/** Send a state and return the zone the others then see. */
async function zoneAfter(w: Who, seen: Who, zone: string, lock = false) {
  seen.c.msgs.length = 0;
  w.c.send(state(zone, lock));
  const m = await seen.c.next('state', (x) => x.sid === w.sid);
  return m.zone;
}

beforeAll(async () => {
  for (const name of ['ต้น', 'แพรว', 'บอย']) users.push(await signup(name));
  house = await newHouse(users[0]!.cookie, 'บ้านห้องกระซิบ');
  for (const u of users.slice(1)) await inviteAndJoin(users[0]!.cookie, u.cookie, house.id);
});
beforeEach(async () => {
  for (const c of open.splice(0)) c.ws.close();
  await sleep(30);
  await runInDurableObject(stub(), (_o: SpaceDO, s) => {
    s.storage.sql.exec("DELETE FROM kv WHERE k = 'whisper'");
  });
});

describe('the whisper room, locked by someone inside', () => {
  it('stays shut to everyone outside, whatever their client says, and opens with the lock', async () => {
    const [owner, praew, boy] = [await join(users[0]!), await join(users[1]!), await join(users[2]!)];
    expect(await zoneAfter(praew, owner, 'whisper', true)).toBe('whisper');
    // not even the owner of the house gets in, and the refused person is told
    for (const w of [boy, owner]) {
      expect(await zoneAfter(w, praew, 'whisper')).toBe('yard');
      expect(await w.c.next('zone.denied')).toMatchObject({ zone: 'whisper' });
    }
    // so what is whispered stays inside: near chat goes by the zone the house holds
    praew.c.send({ t: 'chat', text: 'ความลับ', scope: 'near' });
    await praew.c.next('chat', (m) => m.msg.text === 'ความลับ');
    boy.c.send({ t: 'chat', text: 'ปกติ', scope: 'all' });
    await boy.c.next('chat', (m) => m.msg.text === 'ปกติ');
    expect(boy.c.msgs.some((m) => m.t === 'chat' && m.msg.text === 'ความลับ')).toBe(false);
    // the lock is turned off: in they come
    expect(await zoneAfter(praew, owner, 'whisper', false)).toBe('whisper');
    expect(await zoneAfter(boy, owner, 'whisper')).toBe('whisper');
    expect(boy.c.msgs.some((m) => m.t === 'zone.denied')).toBe(false);
    expect(await list()).toBeNull();
  });

  it('keeps the people inside when one of them locks it, and lets someone who walked out knock again', async () => {
    const [owner, praew, boy] = [await join(users[0]!), await join(users[1]!), await join(users[2]!)];
    await zoneAfter(praew, owner, 'whisper');
    await zoneAfter(boy, owner, 'whisper');
    await zoneAfter(praew, owner, 'whisper', true);
    // still inside: turning my own microphone on is no new entry
    boy.c.send({ ...state('whisper'), mic: true });
    expect((await owner.c.next('state', (m) => m.sid === boy.sid && m.mic)).zone).toBe('whisper');
    expect(await zoneAfter(boy, owner, 'under')).toBe('under');
    expect(await zoneAfter(boy, owner, 'whisper')).toBe('under');
    // the one who locked it walks out: the lock goes with them
    expect(await zoneAfter(praew, owner, 'under')).toBe('under');
    expect(await zoneAfter(boy, owner, 'whisper')).toBe('whisper');
  });

  it('takes back someone whose connection dropped inside it, also after a restart, but not for ever', async () => {
    const [owner, praew] = [await join(users[0]!), await join(users[1]!)];
    let boy = await join(users[2]!);
    await zoneAfter(boy, owner, 'whisper');
    await zoneAfter(praew, owner, 'whisper', true);
    boy.c.ws.close();
    await owner.c.next('leave', (m) => m.sid === boy.sid);
    boy = await join(users[2]!);
    expect(await zoneAfter(boy, owner, 'whisper')).toBe('whisper');
    expect(await list()).toEqual({ [praew.uid]: 0, [boy.uid]: 0 });
    // a restart sends no close events: everyone is gone at once, and the first one back brings the lock along
    for (const w of [owner, praew, boy]) w.c.ws.close();
    await waitFor(async () => (await runInDurableObject(stub(), (_o, s) => s.getWebSockets().length)) === 0);
    await runInDurableObject(stub(), (_o: SpaceDO, s) => {
      s.storage.sql.exec(
        "INSERT OR REPLACE INTO kv(k, v) VALUES ('whisper', ?)",
        JSON.stringify({ [praew.uid]: 0, [boy.uid]: 0 }),
      );
    });
    const [watcher, first] = [await join(users[0]!), await join(users[1]!)];
    expect(Object.values((await list())!).every((until) => until > Date.now())).toBe(true);
    await zoneAfter(first, watcher, 'whisper', true);
    const second = await join(users[2]!);
    expect(await zoneAfter(second, watcher, 'whisper')).toBe('whisper');
    // the owner was never inside
    expect(await zoneAfter(watcher, first, 'whisper')).toBe('yard');
  });

  it('forgets someone the house removed', async () => {
    const extra = await signup('มะลิ');
    await inviteAndJoin(users[0]!.cookie, extra.cookie, house.id);
    const [owner, praew, guest] = [await join(users[0]!), await join(users[1]!), await join(extra)];
    await zoneAfter(guest, owner, 'whisper');
    await zoneAfter(praew, owner, 'whisper', true);
    const kick = await api(`/api/houses/${house.id}/members/${extra.uid}/kick`, { body: {}, cookie: users[0]!.cookie });
    expect(kick.status).toBe(200);
    expect(await list()).toEqual({ [praew.uid]: 0 });
  });
});

describe('the list of who may be in it', () => {
  const now = 1_000_000;
  const p = (uid: string, zone: string, lock = false) => ({ uid, zone, lock });

  it('is needed only while someone inside holds the lock', () => {
    expect(whisperList({}, [p('a', 'whisper'), p('b', 'yard', true)], now)).toBeNull();
    expect(whisperList({}, [p('a', 'whisper', true), p('b', 'yard')], now)).toEqual({ a: 0 });
    expect(whisperList({ a: 0, b: 0 }, [p('b', 'whisper')], now, { left: 'a' })).toBeNull();
    expect(whisperList({ a: 0 }, [p('a', 'whisper')], now, { opened: true })).toBeNull();
  });

  it('gives a dropped person a while to come back, once', () => {
    const dropped = whisperList({ a: 0, b: 0 }, [p('a', 'whisper', true)], now)!;
    expect(dropped).toEqual({ a: 0, b: now + PASS_MS });
    // the time runs from the drop, not from the last look
    expect(whisperList(dropped, [p('a', 'whisper', true)], now + 1000)).toEqual(dropped);
    expect(mayWhisper(dropped, [p('a', 'whisper', true)], 'b', now + PASS_MS - 1)).toBe(true);
    expect(mayWhisper(dropped, [p('a', 'whisper', true)], 'b', now + PASS_MS)).toBe(false);
    expect(whisperList(dropped, [p('a', 'whisper', true)], now + PASS_MS)).toEqual({ a: 0 });
    // the person who held the lock drops too: the others stay on the list until they are back
    expect(whisperList(dropped, [], now + 1000)).toEqual({ a: now + 1000 + PASS_MS, b: now + PASS_MS });
  });

  it('knows a second connection of someone inside', () => {
    expect(mayWhisper({ a: 0 }, [p('a', 'whisper', true)], 'a', now)).toBe(true);
    expect(mayWhisper({ a: 0 }, [p('a', 'whisper', true)], 'c', now)).toBe(false);
    expect(mayWhisper({}, [p('a', 'whisper')], 'c', now)).toBe(true);
  });
});
