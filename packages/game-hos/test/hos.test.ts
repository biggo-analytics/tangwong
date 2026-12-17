import { type GameCtx, type Result, seededRng } from '@tangwong/game-sdk';
import { checkGameModule } from '@tangwong/game-sdk/testing';
import { describe, expect, it } from 'vitest';
import {
  applyHos,
  createHos,
  DRAW_PLIES,
  type HosAction,
  type HosState,
  hos,
  hosBotMove,
  hosBotStep,
  hosSearchMove,
  legalMoves,
  type Piece,
  parseHosRules,
  playMove,
  restoreHos,
  startBoard,
  viewHos,
} from '../src/index';

let now = 1_000;
const ctx = (seed = 1): GameCtx => ({ rng: seededRng(seed), now });
const must = (r: Result<HosState>) => {
  if (!r.ok) throw new Error(`${r.code}: ${r.message}`);
  return r.state;
};
const act = (s: HosState, a: HosAction) => must(applyHos(s, a, ctx()));
const sq = (r: number, c: number) => r * 8 + c;
/** A board from [row, col, piece] triples. */
const B = (...ps: [number, number, Piece][]) => {
  const b: Piece[] = Array.from({ length: 64 }, () => 0 as Piece);
  for (const [r, c, p] of ps) b[sq(r, c)] = p;
  return b;
};
const paths = (b: Piece[], seat: 0 | 1) => legalMoves(b, seat).map((m) => m.path);

/** Two people seated and board 1 started (cream = ก to move). */
function started(target = 2): HosState {
  let s = createHos(parseHosRules({ target }));
  s = act(s, { t: 'sit', seat: 0, id: 'a', name: 'ก', chips: 0, bot: null });
  s = act(s, { t: 'sit', seat: 1, id: 'b', name: 'ข', chips: 0, bot: null });
  return act(s, { t: 'start', id: 'a' });
}
const withBoard = (s: HosState, board: Piece[], turn: 0 | 1 = 0, quiet = 0): HosState => ({ ...s, board, turn, quiet });

describe('ฮอส move rules', () => {
  it('starts with 8 men per side on the first two rows of dark squares', () => {
    const b = startBoard();
    expect(b.filter((p) => p === 1)).toHaveLength(8);
    expect(b.filter((p) => p === 2)).toHaveLength(8);
    for (let i = 0; i < 64; i++) if (b[i]) expect((i >> 3) + (i & 7)).toSatisfy((n: number) => n % 2 === 1);
    expect(legalMoves(b, 0)).toHaveLength(7); // only the front row can step
  });

  it('men step one square diagonally forward and never backward', () => {
    const b = B([4, 3, 1], [1, 0, 2]);
    expect(paths(b, 0)).toEqual(expect.arrayContaining([[sq(4, 3), sq(3, 2)]]));
    expect(paths(b, 0).some((p) => p[1]! >> 3 > 4)).toBe(false);
    expect(paths(b, 0)).toHaveLength(2);
    // red moves down the board
    expect(paths(B([3, 4, 2]), 1).sort()).toEqual(
      [
        [sq(3, 4), sq(4, 3)],
        [sq(3, 4), sq(4, 5)],
      ].sort(),
    );
  });

  it('men capture forward only', () => {
    const forwardOnly = B([4, 3, 1], [5, 4, 2]); // the enemy is behind
    expect(legalMoves(forwardOnly, 0).every((m) => m.caps.length === 0)).toBe(true);
    const ahead = B([4, 3, 1], [3, 4, 2]);
    expect(legalMoves(ahead, 0)).toEqual([{ path: [sq(4, 3), sq(2, 5)], caps: [sq(3, 4)] }]);
  });

  it('capturing is compulsory, and the player picks which capture', () => {
    const b = B([5, 2, 1], [4, 3, 2], [5, 6, 1], [4, 5, 2], [7, 0, 1]);
    const m = legalMoves(b, 0);
    expect(m.every((x) => x.caps.length === 1)).toBe(true);
    expect(m.map((x) => x.path[0]).sort()).toEqual([sq(5, 2), sq(5, 6)].sort());
    let s = withBoard(started(), b);
    expect(applyHos(s, { t: 'move', id: 'a', path: [sq(7, 0), sq(6, 1)] }, ctx())).toMatchObject({
      ok: false,
      code: 'must_capture',
    });
    expect(viewHos(s, 'a').forced).toBe(true);
    s = act(s, { t: 'move', id: 'a', path: [sq(5, 6), sq(3, 4)] });
    expect(s.board[sq(4, 5)]).toBe(0);
  });

  it('a capture chain must continue, through the captured pieces only once', () => {
    const b = B([6, 1, 1], [5, 2, 2], [3, 4, 2], [1, 6, 2]);
    expect(legalMoves(b, 0)).toEqual([
      { path: [sq(6, 1), sq(4, 3), sq(2, 5), sq(0, 7)], caps: [sq(5, 2), sq(3, 4), sq(1, 6)] },
    ]);
    const after = playMove(b, legalMoves(b, 0)[0]!);
    expect(after.filter((p) => p === 2)).toHaveLength(0);
    expect(after[sq(0, 7)]).toBe(3); // crowned at the far row
  });

  it('promotion ends the move even when a king could keep capturing', () => {
    // the man jumps into row 0 and is crowned; a king would then have another capture along row 0's diagonal
    const b = B([2, 3, 1], [1, 4, 2], [1, 2, 2], [3, 6, 2]);
    const caps = legalMoves(b, 0);
    expect(caps).toHaveLength(2);
    for (const m of caps) {
      expect(m.path).toHaveLength(2);
      expect(m.path[1]! >> 3).toBe(0);
    }
  });

  it('a ฮอส moves any distance along a diagonal, forward or back', () => {
    const b = B([4, 3, 3]);
    const m = paths(b, 0);
    expect(m).toHaveLength(13);
    expect(m).toEqual(
      expect.arrayContaining([
        [sq(4, 3), sq(0, 7)],
        [sq(4, 3), sq(7, 0)],
        [sq(4, 3), sq(5, 4)],
      ]),
    );
    expect(paths(B([4, 3, 3], [2, 5, 1]), 0).some((p) => p[0] === sq(4, 3) && p[1] === sq(1, 6))).toBe(false); // blocked by own piece
  });

  it('a ฮอส captures from afar but must land right behind the piece', () => {
    const b = B([7, 0, 3], [4, 3, 2]); // gap squares (6,1) (5,2), enemy at (4,3)
    expect(legalMoves(b, 0)).toEqual([{ path: [sq(7, 0), sq(3, 4)], caps: [sq(4, 3)] }]);
    const far = B([7, 0, 3], [4, 3, 2], [3, 4, 2]); // two pieces in a row: cannot jump
    expect(legalMoves(far, 0).every((m) => m.caps.length === 0)).toBe(true);
  });

  it('a ฮอส chain lands directly behind each captured piece', () => {
    const b = B([7, 0, 3], [4, 3, 2], [5, 6, 2]);
    const m = legalMoves(b, 0);
    expect(m).toEqual([{ path: [sq(7, 0), sq(3, 4), sq(6, 7)], caps: [sq(4, 3), sq(5, 6)] }]);
    for (const x of m)
      for (let i = 0; i < x.caps.length; i++) expect(Math.abs((x.path[i + 1]! >> 3) - (x.caps[i]! >> 3))).toBe(1);
  });
});

describe('ฮอส match', () => {
  it('cream moves first on board 1, then the start alternates', () => {
    const s = started();
    expect(s.turn).toBe(0);
    const won = act(withBoard(s, B([2, 3, 1], [1, 4, 2])), { t: 'move', id: 'a', path: [sq(2, 3), sq(0, 5)] });
    expect(won).toMatchObject({ phase: 'gameover', winner: 0, reason: 'wiped', starter: 1 });
    expect(won.seats[0]!.wins).toBe(1);
    expect(act(won, { t: 'start', id: 'b' })).toMatchObject({ phase: 'play', round: 2, turn: 1 });
  });

  it('wins when the other side has no legal move', () => {
    // red's only man is on its last row: it cannot step or capture, so it is stuck
    const s = act(withBoard(started(), B([7, 2, 2], [4, 3, 1])), { t: 'move', id: 'a', path: [sq(4, 3), sq(3, 4)] });
    expect(s).toMatchObject({ phase: 'gameover', winner: 0, reason: 'blocked' });
  });

  it('draws after 30 plies without a capture or a man move', () => {
    let s = withBoard(started(), B([0, 1, 3], [7, 6, 4]), 0, DRAW_PLIES - 2);
    s = act(s, { t: 'move', id: 'a', path: [sq(0, 1), sq(1, 2)] });
    expect(s).toMatchObject({ phase: 'play', quiet: DRAW_PLIES - 1, turn: 1 });
    s = act(s, { t: 'move', id: 'b', path: [sq(7, 6), sq(6, 5)] });
    expect(s).toMatchObject({ phase: 'gameover', winner: null, reason: 'draw' });
    expect(s.seats.map((x) => x!.wins)).toEqual([0, 0]);
    // a man move or a capture resets the count
    const reset = act(withBoard(started(), B([0, 1, 3], [7, 6, 4], [5, 0, 1]), 0, 20), {
      t: 'move',
      id: 'a',
      path: [sq(5, 0), sq(4, 1)],
    });
    expect(reset.quiet).toBe(0);
  });

  it('reaching the target ends the match and a new match starts from zero', () => {
    let s = act(withBoard(started(1), B([2, 3, 1], [1, 4, 2])), { t: 'move', id: 'a', path: [sq(2, 3), sq(0, 5)] });
    expect(s.phase).toBe('matchover');
    s = act(s, { t: 'start', id: 'a' });
    expect(s.seats.map((x) => x!.wins)).toEqual([0, 0]);
  });

  it('rejects bad moves, out-of-turn moves and moves before a board starts', () => {
    const s = started();
    const no = (a: HosAction) => applyHos(s, a, ctx());
    expect(no({ t: 'move', id: 'b', path: [sq(2, 1), sq(3, 0)] })).toMatchObject({ ok: false, code: 'not_your_turn' });
    expect(no({ t: 'move', id: 'z', path: [0, 9] })).toMatchObject({ ok: false, code: 'not_seated' });
    expect(no({ t: 'move', id: 'a', path: [sq(6, 1), sq(3, 4)] })).toMatchObject({ ok: false, code: 'bad_move' });
    expect(no({ t: 'move', id: 'a', path: [sq(6, 1), sq(5, 2), sq(4, 3)] })).toMatchObject({
      ok: false,
      code: 'bad_move',
    });
    expect(no({ t: 'leave', id: 'a' })).toMatchObject({ ok: false, code: 'in_round' });
    expect(no({ t: 'sit', seat: 1, id: 'c', name: 'c', chips: 0, bot: null })).toMatchObject({ ok: false });
    const empty = createHos(parseHosRules({}));
    expect(applyHos(empty, { t: 'move', id: 'a', path: [0, 9] }, ctx())).toMatchObject({
      ok: false,
      code: 'not_seated',
    });
    const one = act(empty, { t: 'sit', seat: 0, id: 'a', name: 'ก', chips: 0, bot: null });
    expect(applyHos(one, { t: 'move', id: 'a', path: [0, 9] }, ctx())).toMatchObject({
      ok: false,
      code: 'not_playing',
    });
    expect(applyHos(one, { t: 'start', id: 'a' }, ctx())).toMatchObject({ ok: false, code: 'need_players' });
    expect(applyHos(one, { t: 'sit', seat: 5, id: 'b', name: 'ข', chips: 0, bot: null }, ctx())).toMatchObject({
      ok: false,
      code: 'bad_seat',
    });
    expect(applyHos(one, { t: 'sit', seat: 1, id: 'a', name: 'ก', chips: 0, bot: null }, ctx())).toMatchObject({
      ok: false,
      code: 'already_seated',
    });
    expect(applyHos(one, { t: 'sit', seat: 0, id: 'q', name: 'ก', chips: 0, bot: null }, ctx())).toMatchObject({
      ok: false,
      code: 'seat_taken',
    });
    expect(applyHos(one, { t: 'leave', id: 'q' }, ctx())).toMatchObject({ ok: false, code: 'not_seated' });
  });

  it('plays the first legal move for a player who runs out of time', () => {
    const s = started();
    expect(applyHos(s, { t: 'timeout' }, ctx())).toMatchObject({ ok: false, code: 'not_due' });
    now = s.deadline!;
    const t = act(s, { t: 'timeout' });
    expect(t.turn).toBe(1);
    expect(t.last).toEqual(legalMoves(s.board, 0)[0]!.path);
  });

  it('turnSeconds 0 means no limit: no deadline on any move, and the table never moves for anyone', () => {
    let s = createHos(parseHosRules({ turnSeconds: 0 }));
    s = act(s, { t: 'sit', seat: 0, id: 'a', name: 'ก', chips: 0, bot: null });
    s = act(s, { t: 'sit', seat: 1, id: 'b', name: 'ข', chips: 0, bot: null });
    s = act(s, { t: 'start', id: 'a' });
    expect(s.phase).toBe('play');
    expect(s.deadline).toBeNull();
    expect(applyHos(s, { t: 'timeout' }, { rng: seededRng(1), now: 1e12 })).toMatchObject({
      ok: false,
      code: 'not_due',
    });
    const first = legalMoves(s.board, 0)[0]!;
    const after = act(s, { t: 'move', id: 'a', path: first.path });
    expect(after.turn).toBe(1);
    expect(after.deadline).toBeNull();
    expect(viewHos(after, 'b').deadline).toBeNull();
  });

  it('takes more times per move; 0 and 10 to 600 are the only values; a table saved with a limit reads as before', () => {
    for (const ok of [0, 10, 45, 180, 600]) expect(parseHosRules({ turnSeconds: ok }).turnSeconds).toBe(ok);
    for (const bad of [-1, 1, 9, 601, 1.5, '30', null]) expect(() => parseHosRules({ turnSeconds: bad })).toThrow();
    expect(parseHosRules({}).turnSeconds).toBe(45);
    const saved = started();
    expect(saved.rules.turnSeconds).toBe(45);
    expect(restoreHos(JSON.parse(JSON.stringify(saved))).deadline).toBe(saved.deadline);
  });

  it('the owner can switch to no limit and back; mid-board it waits for the next board', () => {
    const s = started();
    const w = act(s, { t: 'rules', rules: parseHosRules({ turnSeconds: 0 }) });
    expect(w.rules.turnSeconds).toBe(45);
    expect(w.next?.turnSeconds).toBe(0);
    expect(w.deadline).toBe(s.deadline);
  });

  it('resigning gives the board to the other side, and the match when that was the last board needed', () => {
    const s = started(1);
    const lost = act(s, { t: 'resign', id: 'a' });
    expect(lost).toMatchObject({ phase: 'matchover', winner: 1, reason: 'resign', turn: null, deadline: null });
    expect(lost.seats[1]!.wins).toBe(1);
    const more = act(started(2), { t: 'resign', id: 'b' });
    expect(more).toMatchObject({ phase: 'gameover', winner: 0, reason: 'resign' });
    // either seat may resign at any time in a board, not only on their own turn
    expect(act(started(), { t: 'resign', id: 'b' }).winner).toBe(0);
    expect(viewHos(lost, 'a').reason).toBe('resign');
  });

  it('only a seated person can resign, and only while a board is on', () => {
    const s = started();
    expect(applyHos(s, { t: 'resign', id: 'stranger' }, ctx())).toMatchObject({ ok: false, code: 'not_seated' });
    const over = act(s, { t: 'resign', id: 'a' });
    expect(applyHos(over, { t: 'resign', id: 'a' }, ctx())).toMatchObject({ ok: false, code: 'not_playing' });
    const waiting = act(createHos(parseHosRules({})), { t: 'sit', seat: 0, id: 'a', name: 'ก', chips: 0, bot: null });
    expect(applyHos(waiting, { t: 'resign', id: 'a' }, ctx())).toMatchObject({ ok: false, code: 'not_playing' });
  });

  it('leaving between boards ends the match for the one who stays', () => {
    let s = act(withBoard(started(), B([2, 3, 1], [1, 4, 2])), { t: 'move', id: 'a', path: [sq(2, 3), sq(0, 5)] });
    s = act(s, { t: 'leave', id: 'b' });
    expect(s.seats[1]).toBeNull();
    expect(s.seats[0]!.wins).toBe(0);
    expect(s.phase).toBe('waiting');
  });

  it('new rules wait for the board to end', () => {
    let s = started();
    s = act(s, { t: 'rules', rules: parseHosRules({ target: 3, turnSeconds: 30 }) });
    expect(s.rules.target).toBe(2);
    expect(viewHos(s, null).next?.target).toBe(3);
    s = act(withBoard(s, B([2, 3, 1], [1, 4, 2])), { t: 'move', id: 'a', path: [sq(2, 3), sq(0, 5)] });
    expect(s.rules).toEqual({ target: 3, turnSeconds: 30 });
    expect(s.next).toBeNull();
    let t = act(started(), { t: 'rules', rules: parseHosRules({ target: 4 }) });
    t = act(t, { t: 'rules', rules: parseHosRules({ target: 2 }) });
    expect(t.next).toBeNull();
    expect(applyHos(t, { t: 'rules', rules: { target: 9, turnSeconds: 15 } }, ctx())).toMatchObject({
      ok: false,
      code: 'bad_rules',
    });
    expect(act(createHos(parseHosRules({})), { t: 'rules', rules: parseHosRules({ target: 5 }) }).rules.target).toBe(5);
  });

  it('shows everyone the same board, and the mover their legal moves', () => {
    const s = started();
    expect(viewHos(s, 'a')).toMatchObject({ you: 0, forced: false });
    expect(viewHos(s, 'a').legal).toHaveLength(7);
    expect(viewHos(s, 'b').legal).toEqual([]);
    expect(viewHos(s, null).you).toBeNull();
    expect(restoreHos(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });
});

describe('ฮอส bot', () => {
  it('always plays a legal move and prefers the bigger capture', () => {
    const b = B([6, 1, 1], [5, 2, 2], [3, 4, 2], [5, 6, 1], [4, 5, 2]);
    const m = hosBotMove(b, 0, ctx())!;
    expect(legalMoves(b, 0).map((x) => x.path)).toContainEqual(m.path);
    expect(m.caps.length).toBe(2);
    expect(hosBotMove(B(), 0, ctx())).toBeNull();
  });

  it('does not walk into an immediate capture when a safe move exists', () => {
    // moving the (4,3) man to (3,2) or (3,4) is taken; the other man's step is safe
    const b = B([4, 3, 1], [2, 3, 2], [7, 0, 1]);
    for (let seed = 1; seed < 20; seed++) expect(hosBotMove(b, 0, ctx(seed))!.path[0]).toBe(sq(7, 0));
  });

  it('only the bot whose turn it is moves', () => {
    let s = createHos(parseHosRules({}));
    s = act(s, { t: 'sit', seat: 0, id: 'a', name: 'ก', chips: 0, bot: null });
    s = act(s, { t: 'sit', seat: 1, id: 'bot:easy-1', name: 'ไอ้ด่าง', chips: 0, bot: 'easy' });
    expect(hosBotStep(s, ctx())).toBeNull();
    s = act(s, { t: 'start', id: 'a' });
    expect(hosBotStep(s, ctx())).toBeNull();
    s = act(s, { t: 'move', id: 'a', path: legalMoves(s.board, 0)[0]!.path });
    expect(hosBotStep(s, ctx())).toMatchObject({ t: 'move', id: 'bot:easy-1' });
  });

  it('plays whole games against itself to the end', () => {
    for (let seed = 1; seed < 8; seed++) {
      let s = createHos(parseHosRules({ target: 1 }));
      s = act(s, { t: 'sit', seat: 0, id: 'bot:easy-0', name: 'ก', chips: 0, bot: 'easy' });
      s = act(s, { t: 'sit', seat: 1, id: 'bot:easy-1', name: 'ข', chips: 0, bot: 'easy' });
      s = act(s, { t: 'start', id: 'bot:easy-0' });
      for (let i = 0; i < 600 && s.phase === 'play'; i++) {
        const a = hosBotStep(s, ctx(seed * 1000 + i))!;
        s = must(applyHos(s, a, ctx()));
      }
      expect(s.phase).not.toBe('play');
    }
  });
});

/** One whole board between two bot levels (seat 0 starts); the winner's seat, or null for a draw, and the slowest turn. */
function botGame(a: 'easy' | 'bold' | 'hard', b: 'easy' | 'bold' | 'hard', seed: number) {
  let s = createHos(parseHosRules({ target: 1 }));
  s = act(s, { t: 'sit', seat: 0, id: `bot:${a}-0`, name: 'ก', chips: 0, bot: a });
  s = act(s, { t: 'sit', seat: 1, id: `bot:${b}-1`, name: 'ข', chips: 0, bot: b });
  s = act(s, { t: 'start', id: `bot:${a}-0` });
  for (let i = 0; i < 400 && s.phase === 'play'; i++) {
    s = must(applyHos(s, hosBotStep(s, ctx(seed * 1000 + i))!, ctx()));
  }
  return { winner: s.phase === 'play' ? null : s.winner };
}

describe('ฮอส bot levels', () => {
  it('ใจถึง and เซียน play legal moves and take the bigger capture', () => {
    const b = B([6, 1, 1], [5, 2, 2], [3, 4, 2], [5, 6, 1], [4, 5, 2]);
    for (const style of ['bold', 'hard'] as const) {
      const m = hosSearchMove(b, 0, style, ctx())!;
      expect(legalMoves(b, 0).map((x) => x.path)).toContainEqual(m.path);
      expect(m.caps.length).toBe(2);
      expect(hosSearchMove(B(), 0, style, ctx())).toBeNull();
    }
  });

  it('each level beats the one below it more often than not', () => {
    const score = (strong: 'bold' | 'hard', weak: 'easy' | 'bold') => {
      let wins = 0;
      let losses = 0;
      for (let seed = 1; seed <= 6; seed++) {
        // half the games with the stronger bot moving first, half second
        const first = seed % 2 === 0;
        const g = first ? botGame(strong, weak, seed) : botGame(weak, strong, seed);
        const strongSeat = first ? 0 : 1;
        if (g.winner === strongSeat) wins++;
        else if (g.winner !== null) losses++;
      }
      return { wins, losses };
    };
    const boldVsEasy = score('bold', 'easy');
    expect(boldVsEasy.wins).toBeGreaterThan(boldVsEasy.losses);
    const hardVsBold = score('hard', 'bold');
    expect(hardVsBold.wins).toBeGreaterThan(hardVsBold.losses);
    // no wall-clock check: the shared CI runner with coverage is several times slower than a worker,
    // and a turn is already capped by the search budget in bot.ts, not by time
  }, 120_000);
});

describe('ฮอส as a module', () => {
  it('follows the module contract', () => {
    const r = checkGameModule(hos, { rounds: 4, otherRules: parseHosRules({ target: 3 }) });
    expect(r.rounds).toBe(4);
  });
});
