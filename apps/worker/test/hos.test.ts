import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import {
  type BotStyle,
  type GameCtx,
  HOS_DEFAULTS,
  type HosState,
  type HosView,
  hos,
  legalMoves,
  type Piece,
  playMove,
  seededRng,
  startBoard,
} from '@tangwong/games';
import type { SpaceServerMsg, TableServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { rustGame } from '../src/games-rust';
import { hosWasm } from '../src/hos';
import { api, type Client, connect, inviteAndJoin, newHouse, signup, waitFor } from './helpers';

type M = TableServerMsg<HosView>;
const lastView = (c: Client<M>): HosView | undefined => {
  for (let i = c.msgs.length - 1; i >= 0; i--) {
    const m = c.msgs[i]!;
    if (m.t === 'state') return m.view;
  }
  return undefined;
};
const viewWhere = (c: Client<M>, pred: (v: HosView) => boolean) =>
  waitFor(() => {
    const v = lastView(c);
    return v && pred(v) ? v : undefined;
  });

it('หมากฮอส runs on the shared table host: a move over WebSocket, the bot answers', async () => {
  const p = await signup('ต้น');
  const house = await newHouse(p.cookie);
  const add = await api(`/api/houses/${house.id}/tables`, {
    body: { game: 'hos', name: 'ฮอสหน้าบ้าน', rules: { target: 1 } },
    cookie: p.cookie,
  });
  expect(add.status).toBe(201);
  const stub = () => env.TABLE.get(env.TABLE.idFromName(`${house.id}:hos-1`));
  const t = await connect<M>(`/api/houses/${house.id}/tables/hos-1/ws`, p.cookie);
  expect((await t.next('welcome')).you).toBe(p.uid);
  t.send({ t: 'sit', seat: 0 });
  await viewWhere(t, (v) => v.you === 0);
  t.send({ t: 'addBot', seat: 1, style: 'easy' });
  await viewWhere(t, (v) => v.seats[1]?.bot === 'easy');
  // the host validates the game's own message with the module's schema
  t.send({ t: 'move', path: [1] });
  expect((await t.next('error')).code).toBe('bad_message');
  t.send({ t: 'move', path: [49, 42] });
  expect((await t.next('error')).code).toBe('not_playing');
  t.send({ t: 'start' });
  const v = await viewWhere(t, (x) => x.phase === 'play');
  expect(v.legal.length).toBe(7);
  // a move that is not legal is refused with the module's code
  t.send({ t: 'move', path: [49, 28] });
  expect((await t.next('error')).code).toBe('bad_move');
  t.send({ t: 'move', path: [49, 42] });
  await viewWhere(t, (x) => x.board[42] === 1 && x.turn === 1);
  await runDurableObjectAlarm(stub());
  await waitFor(async () => (((await stub().debugState()) as HosState).turn === 0 ? true : undefined));
  const s = (await stub().debugState()) as HosState;
  expect(s.board.filter((x) => x === 2)).toHaveLength(8);
  expect(s.last).not.toBeNull();
});

it('hos: a table with no time limit sets no timer, and the limit can be changed by the owner within 10 to 600 seconds', async () => {
  const p = await signup('ต้น');
  const friend = await signup('แพรว');
  const house = await newHouse(p.cookie);
  await inviteAndJoin(p.cookie, friend.cookie, house.id);
  const add = await api(`/api/houses/${house.id}/tables`, {
    body: { game: 'hos', name: 'ไม่จับเวลา', rules: { target: 1, turnSeconds: 0 } },
    cookie: p.cookie,
  });
  expect(add.status).toBe(201);
  const stub = () => env.TABLE.get(env.TABLE.idFromName(`${house.id}:hos-1`));
  const a = await connect<M>(`/api/houses/${house.id}/tables/hos-1/ws`, p.cookie);
  const b = await connect<M>(`/api/houses/${house.id}/tables/hos-1/ws`, friend.cookie);
  await a.next('welcome');
  await b.next('welcome');
  a.send({ t: 'sit', seat: 0 });
  await viewWhere(a, (v) => v.you === 0);
  b.send({ t: 'sit', seat: 1 });
  await viewWhere(b, (v) => v.you === 1);
  a.send({ t: 'start' });
  const v = await viewWhere(a, (x) => x.phase === 'play');
  expect(v.rules.turnSeconds).toBe(0);
  expect(v.deadline).toBeNull();
  // two people and no deadline: the table keeps no alarm, so it never moves for anyone
  expect(await runInDurableObject(stub(), (_o, state) => state.storage.getAlarm())).toBeNull();
  expect({ ...((await stub().debugState()) as HosState) }.deadline).toBeNull();
  // the owner's rule changes: 601 is refused, a new time waits for the end of the board
  const edit = (turnSeconds: number) =>
    api(`/api/houses/${house.id}/tables/hos-1`, { body: { rules: { turnSeconds } }, cookie: p.cookie });
  expect((await edit(601)).status).toBe(400);
  expect((await edit(300)).status).toBe(200);
  const waiting = await viewWhere(a, (x) => x.next?.turnSeconds === 300);
  expect(waiting.rules.turnSeconds).toBe(0);
  a.ws.close();
  b.ws.close();
});

/** A hos table with no time limit and two people seated and playing; returns what the tests need. */
async function noLimitBoard(limit = 0) {
  const p = await signup('ต้น');
  const friend = await signup('แพรว');
  const house = await newHouse(p.cookie);
  await inviteAndJoin(p.cookie, friend.cookie, house.id);
  await api(`/api/houses/${house.id}/tables`, {
    body: { game: 'hos', name: 'ขอชนะ', rules: { target: 1, turnSeconds: limit } },
    cookie: p.cookie,
  });
  const stub = () => env.TABLE.get(env.TABLE.idFromName(`${house.id}:hos-1`));
  const path = `/api/houses/${house.id}/tables/hos-1/ws`;
  const lobby = await connect<SpaceServerMsg>(`/api/houses/${house.id}/ws`, p.cookie);
  await lobby.next('welcome');
  const a = await connect<M>(path, p.cookie);
  const b = await connect<M>(path, friend.cookie);
  await a.next('welcome');
  await b.next('welcome');
  a.send({ t: 'sit', seat: 0 });
  await viewWhere(a, (v) => v.you === 0);
  b.send({ t: 'sit', seat: 1 });
  await viewWhere(b, (v) => v.you === 1);
  a.send({ t: 'start' });
  await viewWhere(a, (x) => x.phase === 'play');
  /** Pretend the friend has been away for `ms`: the table keeps the time they went away in its storage. */
  const awayFor = (ms: number) =>
    runInDurableObject(stub(), (_o, state) => {
      const row = state.storage.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'away'").toArray()[0];
      const away = JSON.parse(row!.v) as Record<string, number>;
      for (const uid of Object.keys(away)) away[uid] = Date.now() - ms;
      state.storage.sql.exec("INSERT OR REPLACE INTO kv(k, v) VALUES ('away', ?)", JSON.stringify(away));
    });
  return { p, friend, house, path, lobby, a, b, awayFor };
}

it('hos: the one who stays can claim the board once the other has been away for 5 minutes, and not before', async () => {
  const { friend, path, lobby, a, b, awayFor, p } = await noLimitBoard();
  // while the friend is connected nothing can be claimed
  a.send({ t: 'claimWin' });
  expect((await a.next('error')).code).toBe('not_away');
  // the friend closes the screen: the house hears when, so a screen can count the five minutes
  const before = Date.now();
  b.ws.close();
  const tables = await lobby.next('tables', (m) =>
    m.tables.some((t) => t.players.some((x) => x.uid === friend.uid && x.awayAt)),
  );
  const gone = tables.tables.find((t) => t.table === 'hos-1')!.players.find((x) => x.uid === friend.uid)!;
  expect(gone.away).toBe(true);
  expect(gone.awayAt).toBeGreaterThanOrEqual(before - 1000);
  // too early
  a.send({ t: 'claimWin' });
  expect((await a.next('error', (m) => m.code === 'not_away')).message).toContain('5 นาที');
  await awayFor(4 * 60_000);
  a.send({ t: 'claimWin' });
  expect((await a.next('error', (m) => m.code === 'not_away')).code).toBe('not_away');
  // five minutes: the board is mine, by resignation of the one who is away
  await awayFor(5 * 60_000 + 1000);
  a.send({ t: 'claimWin' });
  const done = await viewWhere(a, (x) => x.phase === 'matchover');
  expect(done).toMatchObject({ winner: 0, reason: 'resign' });
  // the seat the one who left held is theirs still; nothing else changed
  expect(done.seats[1]?.id).toBe(friend.uid);
  expect(done.seats[0]?.id).toBe(p.uid);
  // the friend coming back clears the mark
  const back = await connect<M>(path, friend.cookie);
  await back.next('welcome');
  await lobby.next('tables', (m) => m.tables.every((t) => t.players.every((x) => x.away === undefined)));
  a.ws.close();
  back.ws.close();
});

it('hos: claimWin is refused for someone who is not seated, and on a table with a time limit', async () => {
  const { a, b, awayFor, path, p, house } = await noLimitBoard();
  const watcher = await signup('คนดู');
  await inviteAndJoin(p.cookie, watcher.cookie, house.id);
  b.ws.close();
  await waitFor(
    async () =>
      (await runInDurableObject(
        env.TABLE.get(env.TABLE.idFromName(`${house.id}:hos-1`)),
        (_o, st) => st.storage.sql.exec("SELECT v FROM kv WHERE k = 'away'").toArray().length,
      )) || undefined,
  );
  await awayFor(6 * 60_000);
  // a member who only watches cannot claim a board of two others, even one whose player is long gone
  const w = await connect<M>(path, watcher.cookie);
  await w.next('welcome');
  w.send({ t: 'claimWin' });
  expect((await w.next('error')).code).toBe('not_seated');
  w.ws.close();
  a.ws.close();

  const timed = await noLimitBoard(30);
  timed.a.send({ t: 'claimWin' });
  expect((await timed.a.next('error')).code).toBe('cannot_claim');
  timed.a.ws.close();
  timed.b.ws.close();
});

function position(board: Piece[], turn: 0 | 1, bot: BotStyle | null): HosState {
  return {
    ...hos.setup(HOS_DEFAULTS),
    board,
    turn,
    phase: 'play',
    round: 1,
    deadline: 1000,
    seats: [
      { id: 'a', name: 'A', wins: 0, bot },
      { id: 'b', name: 'B', wins: 0, bot },
    ],
  };
}

function boardOf(...pieces: [number, Piece][]) {
  const board = Array<Piece>(64).fill(0);
  for (const [square, piece] of pieces) board[square] = piece;
  return board;
}

function traced(seed: number) {
  const rng = seededRng(seed);
  const bounds: number[] = [];
  const ctx: GameCtx = {
    now: 1000,
    rng: {
      int(n) {
        bounds.push(n);
        return rng.int(n);
      },
    },
  };
  return { ctx, bounds };
}

function compareBot(s: HosState, seed: number) {
  const a = traced(seed);
  const b = traced(seed);
  const expected = hos.bot!.step(s, a.ctx);
  expect(hosWasm.bot.due(s)).toBe(expected !== null);
  const actual = hosWasm.bot.step(s, b.ctx);
  expect(actual).toEqual(expected);
  expect(b.bounds).toEqual(a.bounds);
  if (actual && expected) expect(hosWasm.apply(s, actual, b.ctx)).toEqual(hos.apply(s, expected, a.ctx));
}

it('hos: the Worker installs the Wasm module and only schedules playable bot positions', () => {
  expect(rustGame(hos)).toBe(hosWasm);
  compareBot(hos.setup(HOS_DEFAULTS), 1);
  compareBot(position(startBoard(), 1, null), 2);
  compareBot(position(boardOf([1, 1], [44, 2]), 0, 'hard'), 3);
  compareBot(position([], 0, 'easy'), 4);
  compareBot({ ...position(startBoard(), 0, 'bold'), phase: 'matchover' }, 5);
});

it('hos: Wasm preserves forced captures, king chains, promotion, draw, timeout and rejection semantics', () => {
  const ctx = { now: 1000, rng: seededRng(1) };
  for (const board of [
    startBoard(),
    boardOf([49, 1], [42, 2], [28, 2], [14, 2]),
    boardOf([56, 3], [35, 2], [46, 2]),
    boardOf([35, 3], [26, 2], [44, 2]),
    boardOf([19, 1], [10, 2], [12, 2], [30, 2]),
    boardOf([1, 3], [62, 4]),
    boardOf([58, 2], [35, 1]),
  ]) {
    for (const turn of [0, 1] as const) {
      const s = { ...position(board, turn, 'bold'), quiet: 29 };
      const id = s.seats[turn]!.id;
      expect(hosWasm.view(s, id)).toEqual(hos.view(s, id));
      expect(hosWasm.view(s, null)).toEqual(hos.view(s, null));
      expect(hosWasm.apply(s, { t: 'timeout' }, ctx)).toEqual(hos.apply(s, { t: 'timeout' }, ctx));
      for (const path of [[], [1, 1], [49, 35], [305, 42], [49, 42.5], Array(10).fill(1), ...hos.view(s, id).legal]) {
        const move = { t: 'move' as const, id, path };
        const result = hosWasm.apply(s, move, ctx);
        expect(result).toEqual(hos.apply(s, move, ctx));
        if (result.ok) {
          hosWasm.view(s, id);
          for (const viewer of ['a', 'b', null])
            expect(hosWasm.view(result.state, viewer)).toEqual(hos.view(result.state, viewer));
          // Both seats are bots, and a blocked position must have ended.
          expect(hosWasm.bot.due(result.state)).toBe(result.state.phase === 'play');
        }
      }
    }
  }
});

it('hos: all three Wasm bots consume the same RNG sequence and choose the same paths', () => {
  for (const style of ['easy', 'bold', 'hard'] as const) {
    for (const board of [
      startBoard(),
      boardOf([56, 3], [35, 2], [46, 2]),
      boardOf([19, 1], [10, 2], [12, 2], [30, 2]),
      boardOf([35, 3], [26, 4], [44, 2], [53, 4], [49, 1]),
    ]) {
      for (const turn of [0, 1] as const) compareBot(position(board, turn, style), turn + 17);
    }
  }
}, 30_000);

it('hos: seeded legal playouts match the reference ordering and reducer across saved positions', () => {
  const rng = seededRng(398);
  for (let game = 0; game < 3; game++) {
    let board = startBoard();
    for (let ply = 0; ply < 48; ply++) {
      const turn = (ply % 2) as 0 | 1;
      const s = hosWasm.restore(JSON.parse(JSON.stringify(position(board, turn, ply % 8 ? 'easy' : 'bold'))));
      const id = s.seats[turn]!.id;
      const moves = legalMoves(board, turn);
      expect(hosWasm.view(s, id).legal).toEqual(moves.map((m) => m.path));
      compareBot(s, rng.int(1_000_000));
      if (!moves.length) break;
      board = playMove(board, moves[rng.int(moves.length)]!);
    }
  }
}, 30_000);
