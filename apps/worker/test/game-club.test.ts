import { env, runInDurableObject } from 'cloudflare:test';
import { legalMoves, type PokView, type XoView } from '@tangwong/games';
import {
  type ClubEvent,
  type ClubView,
  type SpaceServerMsg,
  START_CHIPS,
  type TableServerMsg,
} from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { clubAct, expireClub, nextClubWake } from '../src/game-club';
import { api, connect, grant, inviteAndJoin, json, newHouse, signup } from './helpers';

async function friends() {
  const owner = await signup('ผู้จัด');
  const b = await signup('ผู้เล่น');
  const c = await signup('ผู้ดู');
  const house = await newHouse(owner.cookie);
  await inviteAndJoin(owner.cookie, b.cookie, house.id);
  await inviteAndJoin(owner.cookie, c.cookie, house.id);
  const path = `/api/houses/${house.id}`;
  const club = (cookie: string, body?: unknown) => api(`${path}/game-club`, { cookie, body });
  return { owner, b, c, id: house.id, path, club };
}

describe('private tables', () => {
  it('restricts live sockets, snapshots, invites and replay history; removing access closes spectators', async () => {
    const { owner, b, c, path } = await friends();
    const table = `${path}/tables/pok-1`;
    const access = { private: true, allow: [owner.uid, b.uid], deny: [] };
    expect((await api(table, { cookie: b.cookie, body: { access } })).status).toBe(403);
    const watcher = await connect(`${table}/ws`, c.cookie);
    expect((await api(table, { cookie: owner.cookie, body: { access } })).status).toBe(200);
    await watcher.next('closed');
    await expect(connect(`${table}/ws`, c.cookie)).rejects.toThrow('403');
    expect((await api(`${table}/rounds`, { cookie: c.cookie })).status).toBe(403);
    expect((await api(`${table}/rounds`, { cookie: b.cookie })).status).toBe(200);
    const lobby = await connect<SpaceServerMsg>(`${path}/ws`, c.cookie);
    const hidden = await lobby.next('welcome');
    expect(hidden.tables[0]).toMatchObject({ locked: true, private: true, players: [] });
    expect(hidden.tables[0]).not.toHaveProperty('access');
    const allowed = await connect<SpaceServerMsg>(`${path}/ws`, owner.cookie);
    expect((await allowed.next('welcome')).tables[0]!.access).toEqual(access);
    allowed.send({ t: 'game.invite', to: hidden.sid, table: 'pok-1', op: 'ask' });
    expect((await allowed.next('error')).code).toBe('no_target');
    const deny = { private: false, allow: [], deny: [c.uid] };
    await api(table, { cookie: owner.cookie, body: { access: deny } });
    await expect(connect(`${table}/ws`, c.cookie)).rejects.toThrow('403');
    await connect(`${table}/ws`, b.cookie);
  });

  it('keeps denials across a departure, revokes private grants and refunds seated players', async () => {
    const { owner, b, c, id, path, club } = await friends();
    const table = `${path}/tables/pok-1`;
    const bank = env.BANK.get(env.BANK.idFromName(id));
    const seated = await connect<TableServerMsg<PokView>>(`${table}/ws`, b.cookie);
    seated.send({ t: 'sit', seat: 0 });
    await seated.next('state', (m) => m.view.seats[0]?.id === b.uid);
    expect(await bank.balance(b.uid)).toBe(0);
    const deny = { private: false, allow: [] as string[], deny: [b.uid] };
    const edit = (access: typeof deny) => api(table, { cookie: owner.cookie, body: { access } });
    expect((await edit(deny)).status).toBe(200);
    await seated.next('closed');
    expect(await bank.balance(b.uid)).toBe(START_CHIPS);
    expect(await bank.audit()).toMatchObject({ sum: 0, negatives: 0 });
    await club(owner.cookie, { t: 'block', uid: b.uid, on: true });
    const privateAccess = { private: true, allow: [owner.uid, b.uid], deny: [] };
    expect((await api(`${path}/tables/xo-1`, { cookie: owner.cookie, body: { access: privateAccess } })).status).toBe(
      200,
    );
    expect((await api(`${path}/leave`, { cookie: b.cookie, body: {} })).status).toBe(200);
    expect((await edit({ ...deny, deny: [b.uid, c.uid] })).status).toBe(200);
    await inviteAndJoin(owner.cookie, b.cookie, id);
    await expect(connect(`${table}/ws`, b.cookie)).rejects.toThrow('403');
    await expect(connect(`${path}/tables/xo-1/ws`, b.cookie)).rejects.toThrow('403');
    expect((await json<ClubView>(club(owner.cookie))).blocked).toEqual([b.uid]);
    expect((await club(b.cookie, { t: 'create', game: 'xo', hours: 24, invite: [owner.uid] })).status).toBe(409);
    expect((await api(`${path}/forget-me`, { cookie: b.cookie, body: {} })).status).toBe(200);
    expect((await json<ClubView>(club(owner.cookie))).blocked).toEqual([]);
    await inviteAndJoin(owner.cookie, b.cookie, id);
    await connect(`${table}/ws`, b.cookie);
  });

  it('closes pending invitations and refreshes table permissions for online managers', async () => {
    const { owner, b, id, path, club } = await friends();
    const host = await connect<SpaceServerMsg>(`${path}/ws`, owner.cookie);
    const peer = await connect<SpaceServerMsg>(`${path}/ws`, b.cookie);
    const hostId = (await host.next('welcome')).sid;
    const peerId = (await peer.next('welcome')).sid;
    peer.send({ t: 'game.invite', to: hostId, table: 'pok-1', op: 'ask' });
    await host.next('game.invite', (m) => m.op === 'ask');
    await club(owner.cookie, { t: 'block', uid: b.uid, on: true });
    await host.next('game.invite', (m) => m.op === 'end');
    await peer.next('game.invite', (m) => m.op === 'no');
    expect(await host.next('club.changed')).not.toHaveProperty('notice');
    await club(owner.cookie, { t: 'block', uid: b.uid, on: false });
    host.send({ t: 'game.invite', to: peerId, table: 'pok-1', op: 'ask' });
    await peer.next('game.invite', (m) => m.op === 'ask');
    const access = { private: true, allow: [owner.uid], deny: [] };
    const table = `${path}/tables/pok-1`;
    expect((await api(table, { cookie: owner.cookie, body: { access } })).status).toBe(200);
    await peer.next('game.invite', (m) => m.op === 'end');
    const role = await grant(owner.cookie, id, b.uid, ['tables']);
    expect((await peer.next('tables', (m) => !!m.tables[0]?.access)).tables[0]?.access).toEqual(access);
    peer.msgs.length = 0;
    await api(`${path}/members/${b.uid}/roles`, { cookie: owner.cookie, body: { role, on: false } });
    await peer.next('tables', (m) => !m.tables[0]?.access);
    expect((await api(table, { cookie: b.cookie, body: { access } })).status).toBe(403);
  });

  it('protects the last board and chat when a private table expands, without losing the seats', async () => {
    const { owner, b, c, path } = await friends();
    const table = `${path}/tables/xo-1`;
    const set = (allow: string[]) =>
      api(table, { cookie: owner.cookie, body: { access: { private: true, allow, deny: [] } } });
    expect((await set([owner.uid, b.uid])).status).toBe(200);
    const a = await connect<TableServerMsg<XoView>>(`${table}/ws`, owner.cookie);
    const p = await connect<TableServerMsg<XoView>>(`${table}/ws`, b.cookie);
    a.send({ t: 'sit', seat: 0 });
    p.send({ t: 'sit', seat: 1 });
    await a.next('state', (m) => m.view.you === 0 && m.view.seats[1]?.id === b.uid);
    a.send({ t: 'chat', text: 'วงเดิม' });
    await p.next('chat');
    a.send({ t: 'start' });
    await a.next('state', (m) => m.view.phase === 'play');
    expect((await set([owner.uid, b.uid, c.uid])).status).toBe(409);
    await expect(connect(`${table}/ws`, c.cookie)).rejects.toThrow('403');
    for (const [i, cell] of [0, 3, 1, 4, 2].entries()) {
      (i % 2 ? p : a).send({ t: 'mark', cell });
      await a.next('state', (m) => !!m.view.board[cell]);
    }
    expect((await set([owner.uid, b.uid, c.uid])).status).toBe(200);
    const joined = await connect<TableServerMsg<XoView>>(`${table}/ws`, c.cookie);
    const { view } = await joined.next('state');
    expect(view.board.every((v) => !v)).toBe(true);
    expect(view.seats.map((s) => s?.id)).toEqual([owner.uid, b.uid]);
    expect((await joined.next('chats')).msgs).toEqual([]);
    a.send({ t: 'chat', text: 'วงใหม่' });
    expect((await joined.next('chat')).msg.text).toBe('วงใหม่');
  });

  it('notifies other tabs and commits an expired game even when a late move is rejected', async () => {
    const { owner, b, id: house, path, club } = await friends();
    const other = await connect<SpaceServerMsg>(`${path}/ws`, owner.cookie);
    await other.next('welcome');
    const created = await json<ClubView>(club(owner.cookie, { t: 'create', game: 'xo', hours: 24, invite: [b.uid] }));
    const id = created.events[0]!.id;
    expect(await other.next('club.changed')).not.toHaveProperty('notice');
    await club(b.cookie, { t: 'accept', id });
    expect((await other.next('club.changed')).notice).toContain('ถึงตา');
    const stub = env.SPACE.get(env.SPACE.idFromName(house));
    await runInDurableObject(stub, (_, state) => {
      const sql = state.storage.sql;
      const events = JSON.parse(sql.exec<{ v: string }>("SELECT v FROM kv WHERE k='game-club'").one().v) as ClubEvent[];
      events[0]!.rounds[0]![0]!.due = 10;
      sql.exec("UPDATE kv SET v = ? WHERE k='game-club'", JSON.stringify(events));
      sql.exec("UPDATE kv SET v = '10' WHERE k='game-wake'");
    });
    expect((await club(owner.cookie, { t: 'play', id, round: 0, revision: 0, path: [2] })).status).toBe(409);
    expect((await other.next('club.changed')).notice).toContain('แข่งจบ');
    const after = await json<ClubView>(club(owner.cookie));
    expect(after.events[0]?.champion).toBe(b.uid);
    expect(after.events[0]?.rounds[0]?.[0]?.reason).toBe('timeout');
  });

  it('creates a private game without exposing names to observers and enforces blocks across live invitations and challenges', async () => {
    const { owner, b, c, path, club } = await friends();
    const create = { t: 'create', game: 'xo', hours: 24, invite: [owner.uid] };
    const first = (await json<ClubView>(club(b.cookie, create))).events[0]!;
    expect((await json<ClubView>(club(c.cookie))).events).toEqual([]);
    expect((await club(c.cookie, { t: 'accept', id: first.id })).status).toBe(409);
    const host = await connect<SpaceServerMsg>(`${path}/ws`, owner.cookie);
    const peer = await connect<SpaceServerMsg>(`${path}/ws`, b.cookie);
    const sid = (await host.next('welcome')).sid;
    await peer.next('welcome');
    expect((await json<ClubView>(club(owner.cookie, { t: 'block', uid: b.uid, on: true }))).events).toEqual([]);
    peer.send({ t: 'game.invite', to: sid, table: 'pok-1', op: 'ask' });
    expect((await peer.next('error')).code).toBe('no_target');
    expect((await club(b.cookie, create)).status).toBe(409);
    await club(owner.cookie, { t: 'block', uid: b.uid, on: false });
    const id = (await json<ClubView>(club(b.cookie, create))).events[0]!.id;
    expect((await host.next('club.changed', (m) => !!m.notice)).notice).toContain('ข้ามวัน');
    await club(owner.cookie, { t: 'accept', id });
    const move = { t: 'play', id, round: 0, revision: 0, path: [2] };
    expect((await club(owner.cookie, move)).status).toBe(409);
    expect((await club(b.cookie, move)).status).toBe(200);
    expect((await club(b.cookie, move)).status).toBe(409);
    const latest = await json<ClubView>(club(owner.cookie));
    expect(latest.events[0]!.rounds[0]![0]!.state.board[2]).toBe(1);
    expect((await api(`${path}/leave`, { cookie: b.cookie, body: {} })).status).toBe(200);
    expect((await json<ClubView>(club(owner.cookie))).events).toEqual([]);
  });
});

describe('correspondence tournaments', () => {
  const day = 86_400_000;
  function setup(game: 'hos' | 'xo', users: string[]) {
    const events: ClubEvent[] = [];
    const go = (user: string, action: Parameters<typeof clubAct>[2], at = 1) =>
      clubAct(events, user, action, at, () => true);
    expect(go(users[0]!, { t: 'create', game, hours: 24, invite: users.slice(1) })).toBeNull();
    const id = events[0]!.id;
    for (const user of users.slice(1)) expect(go(user, { t: 'accept', id })).toBeNull();
    return { events, id, go, e: events[0]! };
  }
  it('bounds concurrent fields and expires unanswered invitations after a week', () => {
    const events: ClubEvent[] = [];
    const create = (invite: string[]) =>
      clubAct(events, 'a', { t: 'create', game: 'xo', hours: 72, invite }, 7, () => true);
    expect(create(['a'])).toBe('club_size');
    expect(create(['b', 'c'])).toBe('club_size');
    for (let i = 0; i < 8; i++) expect(create(['b'])).toBeNull();
    expect(create(['c'])).toBe('club_full');
    expect(nextClubWake(events)).toBe(7 + 7 * day);
    expireClub(events, 7 + 7 * day);
    expect(nextClubWake(events)).toBeNull();
    expect(events).toHaveLength(0);
  });

  it('handles simultaneous timeouts across an eight-player bracket and gives each new round a full 72 hours', () => {
    const events: ClubEvent[] = [];
    const invite = ['b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const go = (who: string, action: Parameters<typeof clubAct>[2], at = 10) =>
      clubAct(events, who, action, at, () => true);
    expect(go('a', { t: 'create', game: 'xo', hours: 72, invite })).toBeNull();
    const e = events[0]!;
    const { id } = e;
    for (const who of invite) expect(go(who, { t: 'accept', id })).toBeNull();
    const play = { t: 'play' as const, id, round: 0, path: [0], revision: 0 };
    expect(go('a', { ...play, revision: 2 ** 32 })).toBe('club_changed');
    expect(go('a', play, 10 + 3 * day)).toBe('club_changed');
    expect(go('a', play, 10 + day)).toBeNull();
    expect(nextClubWake(events)).toBe(10 + 3 * day);
    expireClub(events, 10 + 3 * day);
    expect(e.rounds).toHaveLength(1);
    expect(nextClubWake(events)).toBe(10 + 4 * day);
    expireClub(events, 10 + 10 * day);
    expect(e.rounds[1]?.map((m) => m.players)).toEqual([
      ['a', 'd'],
      ['f', 'h'],
    ]);
    expect(nextClubWake(events)).toBe(10 + 13 * day);
    expireClub(events, 10 + 13 * day);
    expect(e.rounds[2]?.[0]?.players).toEqual(['d', 'h']);
    expireClub(events, 10 + 16 * day);
    expect(e.champion).toBe('h');
  });

  it('advances a bracket automatically, rejects stale turns and awards a winner on expiry', () => {
    const { events, id, go, e } = setup('xo', ['a', 'b', 'c', 'd']);
    let revision = 0;
    for (const cell of [0, 3, 1, 5, 2]) {
      const by = revision % 2 ? 'b' : 'a';
      expect(go(by, { t: 'play', id, path: [cell], round: 0, revision: revision++ })).toBeNull();
    }
    expect(e.rounds[0]![0]!.winner).toBe('a');
    expect(go('d', { t: 'resign', id, round: 0, revision: 0 })).toBeNull();
    expect(e.rounds[1]![0]!.players).toEqual(['a', 'c']);
    expect(go('a', { t: 'play', id, round: 0, revision: 0, path: [5] })).toBe('club_changed');
    expect(nextClubWake(events)).toBe(1 + day);
    expireClub(events, 1 + day);
    expect(e.champion).toBe('c');
    expect(nextClubWake(events)).toBe(1 + 31 * day);
    expireClub(events, 1 + 31 * day);
    expect(events).toEqual([]);
  });

  it('replays a draw with the other player starting and persists a legal Thai checkers move overnight', () => {
    const { e, id, go } = setup('xo', ['a', 'b']);
    let revision = 0;
    for (const cell of [0, 1, 2, 4, 3, 5, 7, 6, 8]) {
      const by = revision % 2 ? 'b' : 'a';
      expect(go(by, { t: 'play', id, path: [cell], round: 0, revision: revision++ })).toBeNull();
    }
    expect(e.rounds[0]![0]!.state).toMatchObject({ round: 2, turn: 1 });
    const hos = setup('hos', ['a', 'b']);
    const m = hos.e.rounds[0]![0]!;
    if (!('quiet' in m.state)) throw new Error('wrong board');
    const path = legalMoves(m.state.board, 0)[0]!.path;
    const move = { t: 'play' as const, id: hos.id, round: 0, revision: 0 };
    expect(hos.go('a', { ...move, path: [0, 1] })).toBe('club_move');
    expect(hos.go('a', { ...move, path }, day - 1)).toBeNull();
    expect(m.state.turn).toBe(1);
    expect(m.due).toBe(2 * day - 1);
  });
});

it('rechecks the table policy even on an already approved visit', async () => {
  const { owner, path } = await friends();
  const visitor = await signup('ผู้เยี่ยมชม');
  type Visit = import('@tangwong/protocol').VisitMessage;
  const host = await connect<Visit>(`${path}/visit?visit=new&table=xo-1`, owner.cookie);
  const { code } = await host.next('visit');
  const guest = await connect<Visit>(`${path}/visit?visit=${code}`, visitor.cookie);
  const { sid } = await guest.next('visit');
  host.send({ t: 'admit', to: sid });
  await guest.next('visit', (m) => !m.waiting);
  const url = `${path}/tables/xo-1/ws?visit=${code}`;
  const table = await connect(url, visitor.cookie);
  await table.next('welcome');
  const access = { private: true, allow: [owner.uid], deny: [] };
  expect((await api(`${path}/tables/xo-1`, { cookie: owner.cookie, body: { access } })).status).toBe(200);
  await table.next('closed');
  await expect(connect(url, visitor.cookie)).rejects.toThrow('403');
  expect((await api(`${path}/game-club`, { cookie: visitor.cookie })).status).toBe(403);
  host.ws.close();
});
