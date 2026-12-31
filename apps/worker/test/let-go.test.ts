import { env, evictDurableObject, runInDurableObject } from 'cloudflare:test';
import type { PokState, PokView } from '@tangwong/games';
import { CLOSE_DISPLACED, CLOSE_SIGNED_OUT, type SpaceServerMsg, type TableServerMsg } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { endsLogin, issueSession, loginMark, SESSION_COOKIE } from '../src/auth';
import type { SpaceDO } from '../src/space-do';
import { givesWay } from '../src/space-rate';
import type { TableDO } from '../src/table-do';
import { api, type Client, connect, inviteAndJoin, LOOK, newHouse, signup, waitFor } from './helpers';

type House = SpaceServerMsg;
type Table = TableServerMsg<PokView>;

const closed = (c: Client<{ t: string }>) =>
  new Promise<number>((resolve) => c.ws.addEventListener('close', (e) => resolve(e.code), { once: true }));
const tableOf = (house: string) => env.TABLE.get(env.TABLE.idFromName(`${house}:pok-1`));
const spaceOf = (house: string) => env.SPACE.get(env.SPACE.idFromName(house));
const bankOf = (house: string) => env.BANK.get(env.BANK.idFromName(house));
const seated = (c: Client<Table>, uid: string, on = true) =>
  waitFor(() => {
    const view = c.msgs.filter((m) => m.t === 'state').at(-1)?.view;
    return !view || view.seats.some((s) => s?.id === uid) !== on ? undefined : view;
  });

async function twoAtTheTable() {
  const [owner, guest] = [await signup('ต้น'), await signup('บอย')];
  const house = await newHouse(owner.cookie);
  await inviteAndJoin(owner.cookie, guest.cookie, house.id);
  const path = `/api/houses/${house.id}/tables/pok-1/ws`;
  const [a, b] = [await connect<Table>(path, owner.cookie), await connect<Table>(path, guest.cookie)];
  a.send({ t: 'sit', seat: 0 });
  await seated(a, owner.uid);
  b.send({ t: 'sit', seat: 1 });
  await seated(a, guest.uid);
  const kick = () =>
    api(`/api/houses/${house.id}/members/${guest.uid}/kick`, { body: {}, cookie: owner.cookie }).then((r) => r.status);
  return { owner, guest, house, path, a, b, kick };
}

describe('somebody the house lets go', () => {
  it('leaves the card tables too: their sockets close and the seat and chips go back', async () => {
    const { owner, guest, house, path, a, b, kick } = await twoAtTheTable();
    const before = await bankOf(house.id).balance(guest.uid);
    const gone = closed(b);
    expect(await kick()).toBe(200);
    expect(await gone).toBe(4003);
    await seated(a, guest.uid, false);
    // what was at the table is in their account again, and the table's books agree
    await waitFor(async () => (await bankOf(house.id).balance(guest.uid)) > before);
    const s = (await tableOf(house.id).debugState()) as PokState;
    expect(await bankOf(house.id).balance('escrow:pok-1')).toBe(s.seats[0]!.chips);
    expect(await bankOf(house.id).audit()).toMatchObject({ sum: 0, negatives: 0 });
    // the table chat no longer reaches them, and they cannot come back
    a.send({ t: 'chat', text: 'เฉพาะคนในวง' });
    await a.next('chat');
    expect(b.msgs.some((m) => m.t === 'chat')).toBe(false);
    expect((await api(path, { cookie: guest.cookie, headers: { Upgrade: 'websocket' } })).status).toBe(403);
    // the person who did it is still seated
    expect(s.seats[0]!.id).toBe(owner.uid);
  });

  it('keeps the seat of a running round as someone away, and gives it back before the next', async () => {
    const { owner, guest, house, a, b, kick } = await twoAtTheTable();
    b.send({ t: 'bet', amount: 100 });
    a.send({ t: 'start' });
    await waitFor(() => a.msgs.some((m) => m.t === 'state' && m.view.round === 1) || undefined);
    const lobby = await connect<House>(`/api/houses/${house.id}/ws`, owner.cookie);
    await lobby.next('welcome');
    const gone = closed(b);
    expect(await kick()).toBe(200);
    expect(await gone).toBe(4003);
    const { tables } = await lobby.next(
      'tables',
      (m) => !!m.tables.find((t) => t.table === 'pok-1')?.players.some((p) => p.uid === guest.uid && p.away),
    );
    expect(tables.find((t) => t.table === 'pok-1')).toMatchObject({ live: true });
    const s = (await tableOf(house.id).debugState()) as PokState;
    await runInDurableObject(tableOf(house.id), (o: TableDO) => o.debugSet({ ...s, phase: 'settled', deadline: null }));
    a.send({ t: 'start' });
    await seated(a, guest.uid, false);
    expect(await bankOf(house.id).audit()).toMatchObject({ sum: 0, negatives: 0 });
  });

  it('has the same effect when a member leaves by themselves', async () => {
    const { guest, house, a, b } = await twoAtTheTable();
    const gone = closed(b);
    expect((await api(`/api/houses/${house.id}/leave`, { body: {}, cookie: guest.cookie })).status).toBe(200);
    expect(await gone).toBe(4003);
    await seated(a, guest.uid, false);
  });
});

describe('a socket the server has closed', () => {
  // The runtime lists such a socket, and passes on what it sends, until the client answers the close. In these tests the
  // client side answers by itself, so the listing is looked at in the same moment, from a freshly woken object.
  it('is nobody in the house, not even after it slept', async () => {
    const [owner, guest] = [await signup('ต้น'), await signup('บอย')];
    const house = await newHouse(owner.cookie);
    await inviteAndJoin(owner.cookie, guest.cookie, house.id);
    const a = await connect<House>(`/api/houses/${house.id}/ws`, owner.cookie);
    await a.next('welcome');
    const b = await connect<House>(`/api/houses/${house.id}/ws`, guest.cookie);
    await b.next('welcome');
    // the house sleeps and wakes with both of them inside
    await evictDurableObject(spaceOf(house.id));
    await runInDurableObject(spaceOf(house.id), async (o: SpaceDO, state) => {
      const ghost = state.getWebSockets(`uid:${guest.uid}`)[0]!;
      ghost.close(4003, 'kicked');
      expect(ghost.readyState).not.toBe(WebSocket.OPEN);
      const woken = new (o.constructor as new (s: DurableObjectState, e: Env) => SpaceDO)(state, env as Env);
      const inside = woken as unknown as { peers(): { p: { uid: string } }[]; online(uid: string): boolean };
      expect(inside.peers().map(({ p }) => p.uid)).toEqual([owner.uid]);
      expect(inside.online(guest.uid)).toBe(false);
      await woken.webSocketMessage(ghost, JSON.stringify({ v: 1, t: 'say', text: 'ยังอยู่นะ' }));
    });
    a.send({ t: 'say', text: 'จบ' });
    await a.next('say', (m) => m.text === 'จบ');
    expect(a.msgs.some((m) => m.t === 'say')).toBe(false);
  });

  it('is nobody at a table either', async () => {
    const { owner, guest, house, a } = await twoAtTheTable();
    await runInDurableObject(tableOf(house.id), async (o: TableDO, state) => {
      const ghost = state
        .getWebSockets()
        .find((ws) => (ws.deserializeAttachment() as { pid: string }).pid === guest.uid)!;
      ghost.close(4003, 'left');
      const woken = new (o.constructor as new (s: DurableObjectState, e: Env) => TableDO)(state, env as Env);
      const at = woken as unknown as { online(): Set<string> };
      expect([...at.online()]).toEqual([owner.uid]);
      await woken.webSocketMessage(ghost, JSON.stringify({ v: 1, t: 'chat', text: 'ยังอยู่นะ' }));
    });
    a.send({ t: 'chat', text: 'จบ' });
    expect((await a.next('chat')).msg.text).toBe('จบ');
  });
});

describe('signing out', () => {
  it('of every device closes the screens in every house and at the tables at once', async () => {
    const { owner, guest, house, a, b } = await twoAtTheTable();
    const other = await newHouse(guest.cookie, 'บ้านที่สอง');
    const here = await connect<House>(`/api/houses/${house.id}/ws`, guest.cookie);
    const there = await connect<House>(`/api/houses/${other.id}/ws`, guest.cookie);
    const friend = await connect<House>(`/api/houses/${house.id}/ws`, owner.cookie);
    await friend.next('welcome');
    const codes = Promise.all([closed(b), closed(here), closed(there)]);
    expect((await api('/api/logout/all', { body: {}, cookie: guest.cookie })).status).toBe(200);
    expect(await codes).toEqual([CLOSE_SIGNED_OUT, CLOSE_SIGNED_OUT, CLOSE_SIGNED_OUT]);
    // signing out is not leaving: the seat waits, and nobody else was touched
    expect((await seated(a, guest.uid)).seats[1]!.id).toBe(guest.uid);
    friend.send({ t: 'say', text: 'ยังอยู่' });
    expect((await friend.next('say')).text).toBe('ยังอยู่');
  });

  it('of one login leaves the other logins of the account alone', async () => {
    const { cookie, uid } = await signup('นุ่น');
    const second = `${SESSION_COOKIE}=${await issueSession(env.SESSION_SECRET, { uid, name: 'นุ่น', look: LOOK })}`;
    const house = await newHouse(cookie);
    const first = await connect<House>(`/api/houses/${house.id}/ws`, cookie);
    const phone = await connect<House>(`/api/houses/${house.id}/ws`, second);
    await phone.next('welcome');
    const code = closed(first);
    expect((await api('/api/logout', { body: {}, cookie })).status).toBe(200);
    expect(await code).toBe(CLOSE_SIGNED_OUT);
    phone.send({ t: 'say', text: 'เครื่องนี้ยังอยู่' });
    expect((await phone.next('say')).text).toBe('เครื่องนี้ยังอยู่');
  });
});

describe('which logins a sign-out ends', () => {
  const at = (issued: number, sid = 'abcdefghijklmnopqrstuvwxyz') => loginMark({ sid, issued, expires: issued + 1 });

  it('goes by the mark for one, and by the moment for all, so a login made right after stays', () => {
    const now = Date.now();
    expect(endsLogin(at(now), at(now))).toBe(true);
    expect(endsLogin(at(now), at(now, 'zyxwvutsrqponmlkjihgfedcba'))).toBe(false);
    expect(endsLogin(at(now), undefined)).toBe(false);
    expect(endsLogin(now, at(now - 1))).toBe(true);
    expect(endsLogin(now, at(now + 1))).toBe(false);
    // a socket from before logins were marked
    expect(endsLogin(now, undefined)).toBe(true);
  });
});

describe('a full table', () => {
  it('makes room for someone new from whoever holds the most places', async () => {
    const [owner, guest] = [await signup('ต้น'), await signup('บอย')];
    const house = await newHouse(owner.cookie);
    await inviteAndJoin(owner.cookie, guest.cookie, house.id);
    const path = `/api/houses/${house.id}/tables/pok-1/ws`;
    const mine: Client<Table>[] = [];
    // 24 places, all taken by one person
    for (let i = 0; i < 24; i++) mine.push(await connect<Table>(path, owner.cookie));
    await expect(connect<Table>(path, owner.cookie)).rejects.toThrow('503');
    const quiet = closed(mine[0]!);
    const b = await connect<Table>(path, guest.cookie);
    expect((await b.next('welcome')).you).toBe(guest.uid);
    expect(await quiet).toBe(CLOSE_DISPLACED);
    // the newcomer has one place, so a second person holds nobody else out, and cannot take another of theirs
    await expect(connect<Table>(path, guest.cookie)).rejects.toThrow('503');
    for (const c of [...mine, b]) c.ws.close();
  });

  it('gives way by the quietest connection, never by somebody’s only one', () => {
    const at = (uid: string, seen: number) => ({ uid, seen });
    expect(givesWay([], 'x')).toBeUndefined();
    expect(givesWay([at('a', 1), at('b', 2)], 'x')).toBeUndefined();
    const crowd = [at('a', 5), at('b', 1), at('a', 3), at('a', 9), at('b', 2)];
    expect(givesWay(crowd, 'x')).toBe(crowd[2]);
    expect(givesWay(crowd, 'b')).toBeUndefined();
  });
});
