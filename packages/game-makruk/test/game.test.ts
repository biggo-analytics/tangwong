import { type GameCtx, type Result, seededRng } from '@tangwong/game-sdk';
import { describe, expect, it } from 'vitest';
import {
  applyMakruk,
  createMakruk,
  MAKRUK_BOARD_LIMIT,
  MAKRUK_IDLE_PLIES,
  type MakrukAction,
  type MakrukCount,
  type MakrukState,
  makrukFromFen,
  makrukKey,
  makrukSquareOf,
  parseMakrukRules,
  restoreMakruk,
  viewMakruk,
} from '../src/index';

const now = 1_000;
const ctx = (seed = 1): GameCtx => ({ rng: seededRng(seed), now });
const must = (r: Result<MakrukState>) => {
  if (!r.ok) throw new Error(`${r.code}: ${r.message}`);
  return r.state;
};
const act = (s: MakrukState, a: MakrukAction) => must(applyMakruk(s, a, ctx()));
const sq = makrukSquareOf;

function started(target = 2): MakrukState {
  let s = createMakruk(parseMakrukRules({ target }));
  s = act(s, { t: 'sit', seat: 0, id: 'a', name: 'ก', chips: 0, bot: null });
  s = act(s, { t: 'sit', seat: 1, id: 'b', name: 'ข', chips: 0, bot: null });
  return act(s, { t: 'start', id: 'a' });
}
/** Seat 0 plays white on the first board: put a position on the board, the right seat to move. */
const withFen = (s: MakrukState, fen: string, count: MakrukCount | null = null): MakrukState => {
  const pos = makrukFromFen(fen);
  return { ...s, pos, turn: pos.side === 0 ? s.white : s.white === 0 ? 1 : 0, keys: [makrukKey(pos)], count };
};
const mv = (s: MakrukState, id: string, from: string, to: string) =>
  applyMakruk(s, { t: 'move', id, from: sq(from), to: sq(to) }, ctx());
const play = (s: MakrukState, ...steps: [string, string, string][]) =>
  steps.reduce((x, [who, a, b]) => must(mv(x, who, a, b)), s);

describe('the board and the match', () => {
  it('white (seat 0 on the first board) moves first; a move records notation and passes the turn', () => {
    const s = started();
    expect(s.turn).toBe(0);
    expect(s.pos.board.filter((p) => p === 'P')).toHaveLength(8);
    const r = must(mv(s, 'a', 'e3', 'e4'));
    expect(r.turn).toBe(1);
    expect(r.moves).toEqual(['e4']);
    expect(r.last).toEqual([sq('e3'), sq('e4')]);
    expect(r.deadline).toBe(now + 60_000);
  });
  it('refuses the wrong turn, illegal moves, non-players, and moves before the board starts', () => {
    const s = started();
    expect(mv(s, 'b', 'e6', 'e5')).toMatchObject({ ok: false, code: 'not_your_turn' });
    expect(mv(s, 'a', 'e3', 'e5')).toMatchObject({ ok: false, code: 'bad_move' }); // no double step
    expect(mv(s, 'a', 'd1', 'd1')).toMatchObject({ ok: false, code: 'bad_move' });
    expect(mv(s, 'zz', 'e3', 'e4')).toMatchObject({ ok: false, code: 'not_seated' });
    const waiting = createMakruk(parseMakrukRules({}));
    const seated = act(waiting, { t: 'sit', seat: 0, id: 'a', name: 'ก', chips: 0, bot: null });
    expect(mv(seated, 'a', 'e3', 'e4')).toMatchObject({ ok: false, code: 'not_playing' });
    expect(applyMakruk(seated, { t: 'start', id: 'a' }, ctx())).toMatchObject({ ok: false, code: 'need_players' });
    expect(applyMakruk(seated, { t: 'start', id: 'zz' }, ctx())).toMatchObject({ ok: false, code: 'not_seated' });
  });
  it('a pawn reaching its sixth row turns over by itself; the move is noted =F', () => {
    const s = withFen(started(), '4k3/8/8/P7/8/8/8/4K3 w');
    const r = must(mv(s, 'a', 'a5', 'a6'));
    expect(r.pos.board[sq('a6')]).toBe('F');
    expect(r.moves).toEqual(['a6=F']);
    // and it moves like a เม็ด from then on
    const back = play(r, ['b', 'e8', 'd8'], ['a', 'a6', 'b5']);
    expect(back.pos.board[sq('b5')]).toBe('F');
  });
  it('checkmate ends the board and scores the winner; the view shows the checked ขุน', () => {
    const s = withFen(started(2), 'k7/8/1K6/8/8/8/8/7R w');
    const r = must(mv(s, 'a', 'h1', 'h8'));
    expect(r.phase).toBe('gameover');
    expect(r.reason).toBe('mate');
    expect(r.winner).toBe(0);
    expect(r.seats[0]!.wins).toBe(1);
    expect(r.moves.at(-1)).toBe('Rh8#');
    expect(r.turn).toBeNull();
    expect(viewMakruk(r, 'b').check).toBe(sq('a8'));
  });
  it('stalemate (อับ) is a draw, and nobody scores', () => {
    const s = withFen(started(), 'k2M4/8/1K6/8/8/8/8/8 w');
    const r = must(mv(s, 'a', 'd8', 'c7'));
    expect(r.phase).toBe('gameover');
    expect(r.reason).toBe('stalemate');
    expect(r.winner).toBeNull();
    expect(r.seats.map((x) => x?.wins)).toEqual([0, 0]);
  });
  it('two bare ขุน draw at once', () => {
    const s = withFen(started(), '4k3/8/8/8/8/8/3r4/4K3 w');
    const r = must(mv(s, 'a', 'e1', 'd2'));
    expect(r.reason).toBe('material');
    expect(r.winner).toBeNull();
  });
  it('the same position three times (pieces and side to move) is a draw', () => {
    let s = started();
    const shuffle: [string, string, string][] = [
      ['a', 'b1', 'd2'],
      ['b', 'b8', 'd7'],
      ['a', 'd2', 'b1'],
      ['b', 'd7', 'b8'],
    ];
    for (let round = 0; round < 2; round++)
      for (const step of shuffle) {
        expect(s.phase).toBe('play');
        s = play(s, step);
      }
    expect(s.phase).toBe('gameover');
    expect(s.reason).toBe('repeat');
    expect(s.moves).toHaveLength(8);
  });
  it('a board on which nobody takes a piece or moves a pawn any more is a draw', () => {
    const quiet = (n: number) => ({ ...started(), keys: Array.from({ length: n }, (_, i) => `position ${i}`) });
    const almost = play(quiet(MAKRUK_IDLE_PLIES - 1), ['a', 'b1', 'd2']);
    expect([almost.phase, almost.keys.length]).toEqual(['play', MAKRUK_IDLE_PLIES]);
    expect(play(almost, ['b', 'b8', 'd7'])).toMatchObject({ phase: 'gameover', reason: 'idle', winner: null });
    // a pawn move starts the count again
    expect(play(almost, ['b', 'a6', 'a5'])).toMatchObject({ phase: 'play', keys: [expect.any(String)] });
  });
  it('a capture or pawn move starts the repetition count again', () => {
    const s = play(
      started(),
      ['a', 'b1', 'd2'],
      ['b', 'b8', 'd7'],
      ['a', 'd2', 'b1'],
      ['b', 'd7', 'b8'],
      ['a', 'a3', 'a4'],
      ['b', 'b8', 'd7'],
      ['a', 'b1', 'd2'],
      ['b', 'd7', 'b8'],
      ['a', 'd2', 'b1'],
    );
    expect(s.phase).toBe('play');
    expect(s.keys.length).toBeLessThan(6);
  });
  it('resigning loses; a draw offer waits for an answer, lapses when the other side moves, and can be accepted', () => {
    const s = started();
    const r = act(s, { t: 'resign', id: 'a' });
    expect(r.winner).toBe(1);
    expect(r.reason).toBe('resign');
    expect(applyMakruk(r, { t: 'resign', id: 'a' }, ctx())).toMatchObject({ ok: false, code: 'not_playing' });
    const o = act(s, { t: 'offerDraw', id: 'a' });
    expect(o.offer).toBe(0);
    expect(applyMakruk(o, { t: 'offerDraw', id: 'b' }, ctx())).toMatchObject({ ok: false, code: 'offer_pending' });
    expect(applyMakruk(o, { t: 'offerDraw', id: 'a' }, ctx())).toMatchObject({ ok: false, code: 'offer_pending' });
    expect(applyMakruk(o, { t: 'acceptDraw', id: 'a' }, ctx())).toMatchObject({ ok: false, code: 'no_offer' });
    expect(applyMakruk(o, { t: 'declineDraw', id: 'a' }, ctx())).toMatchObject({ ok: false, code: 'no_offer' });
    expect(viewMakruk(o, 'b').offer).toBe(0);
    const lapsed = must(mv(o, 'a', 'e3', 'e4'));
    expect(lapsed.offer).toBeNull();
    const declined = act(o, { t: 'declineDraw', id: 'b' });
    expect(declined.offer).toBeNull();
    expect([viewMakruk(s, 'a').canOffer, viewMakruk(o, 'b').canOffer, viewMakruk(declined, 'a').canOffer]).toEqual([
      true,
      false,
      false,
    ]);
    expect(viewMakruk(s, null).canOffer).toBe(false);
    // one offer per move: after a refusal nobody can ask again until someone has moved
    expect(applyMakruk(declined, { t: 'offerDraw', id: 'a' }, ctx())).toMatchObject({ ok: false, code: 'offer_wait' });
    expect(applyMakruk(declined, { t: 'offerDraw', id: 'b' }, ctx())).toMatchObject({ ok: false, code: 'offer_wait' });
    const moved = must(mv(declined, 'a', 'e3', 'e4'));
    expect(act(moved, { t: 'offerDraw', id: 'b' }).offer).toBe(1);
    const agreed = act(o, { t: 'acceptDraw', id: 'b' });
    expect(agreed.phase).toBe('gameover');
    expect(agreed.reason).toBe('agreed');
    expect(agreed.winner).toBeNull();
    for (const t of ['offerDraw', 'acceptDraw', 'declineDraw', 'resign', 'count', 'stopCount'] as const)
      expect(applyMakruk(s, { t, id: 'zz' }, ctx())).toMatchObject({ ok: false, code: 'not_seated' });
  });
  it('colours swap every board and the match goes to the first to the target', () => {
    let s = started(2);
    s = act(s, { t: 'resign', id: 'b' }); // a wins board 1 (a was white)
    expect(s.phase).toBe('gameover');
    expect(s.white).toBe(0);
    s = act(s, { t: 'start', id: 'a' });
    expect(s.white).toBe(1);
    expect(s.turn).toBe(1); // b is white on board 2 and moves first
    expect(viewMakruk(s, 'b').legal).toHaveLength(23);
    expect(viewMakruk(s, 'a').legal).toHaveLength(0);
    s = act(s, { t: 'resign', id: 'b' });
    expect(s.phase).toBe('matchover');
    expect(s.seats[0]!.wins).toBe(2);
    s = act(s, { t: 'start', id: 'a' });
    expect(s.seats.map((x) => x?.wins)).toEqual([0, 0]);
    expect(s.round).toBe(3);
    expect(s.white).toBe(0);
  });
  it('house rules: a change mid-board waits for the board to end; the same rules again clear the wait', () => {
    const s = started();
    const w = act(s, { t: 'rules', rules: parseMakrukRules({ target: 3, turnSeconds: 90 }) });
    expect(w.rules.target).toBe(2);
    expect(w.next?.turnSeconds).toBe(90);
    expect(act(w, { t: 'rules', rules: parseMakrukRules({ target: 2 }) }).next).toBeNull();
    const done = act(w, { t: 'resign', id: 'a' });
    expect(done.rules.turnSeconds).toBe(90);
    expect(done.next).toBeNull();
    expect(applyMakruk(s, { t: 'rules', rules: { target: 9 } as never }, ctx())).toMatchObject({
      ok: false,
      code: 'bad_rules',
    });
    const idle = act(createMakruk(parseMakrukRules({})), { t: 'rules', rules: parseMakrukRules({ target: 1 }) });
    expect(idle.rules.target).toBe(1);
  });
  it('turnSeconds 0 means no limit: no deadline on any move, and the table never moves for anyone', () => {
    let s = createMakruk(parseMakrukRules({ turnSeconds: 0 }));
    s = act(s, { t: 'sit', seat: 0, id: 'a', name: 'ก', chips: 0, bot: null });
    s = act(s, { t: 'sit', seat: 1, id: 'b', name: 'ข', chips: 0, bot: null });
    s = act(s, { t: 'start', id: 'a' });
    expect(s.phase).toBe('play');
    expect(s.deadline).toBeNull();
    expect(applyMakruk(s, { t: 'timeout' }, { rng: seededRng(1), now: 1e12 })).toMatchObject({
      ok: false,
      code: 'not_due',
    });
    const r = must(mv(s, 'a', 'e3', 'e4'));
    expect(r.turn).toBe(1);
    expect(r.deadline).toBeNull();
    expect(viewMakruk(r, 'b').deadline).toBeNull();
    // the person who stays can still end a board whose opponent has gone: resigning needs nobody else
    const over = act(r, { t: 'resign', id: 'a' });
    expect(over.phase).not.toBe('play');
  });

  it('takes more times per move; 0 and 10 to 600 are the only values; a table saved with a limit reads as before', () => {
    for (const ok of [0, 10, 60, 180, 600]) expect(parseMakrukRules({ turnSeconds: ok }).turnSeconds).toBe(ok);
    for (const bad of [-1, 1, 9, 601, 1.5, '30', null]) expect(() => parseMakrukRules({ turnSeconds: bad })).toThrow();
    expect(parseMakrukRules({}).turnSeconds).toBe(60);
    const saved = started();
    expect(restoreMakruk(JSON.parse(JSON.stringify(saved))).deadline).toBe(saved.deadline);
  });

  it('timeout plays the first legal move, only when due', () => {
    const s = started();
    expect(applyMakruk(s, { t: 'timeout' }, { rng: seededRng(1), now: s.deadline! - 1 })).toMatchObject({
      code: 'not_due',
    });
    const r = must(applyMakruk(s, { t: 'timeout' }, { rng: seededRng(1), now: s.deadline! }));
    expect(r.moves).toHaveLength(1);
    expect(r.turn).toBe(1);
  });
  it('sitting and leaving: not mid-board, not twice, not on a taken or missing seat; leaving resets the match', () => {
    const s = started();
    expect(applyMakruk(s, { t: 'leave', id: 'a' }, ctx())).toMatchObject({ code: 'in_round' });
    expect(applyMakruk(s, { t: 'start', id: 'a' }, ctx())).toMatchObject({ code: 'in_round' });
    expect(applyMakruk(s, { t: 'sit', seat: 0, id: 'c', name: 'ค', chips: 0, bot: null }, ctx())).toMatchObject({
      code: 'in_round',
    });
    const over = act(s, { t: 'resign', id: 'a' });
    expect(applyMakruk(over, { t: 'sit', seat: 1, id: 'c', name: 'ค', chips: 0, bot: null }, ctx())).toMatchObject({
      code: 'seat_taken',
    });
    expect(applyMakruk(over, { t: 'sit', seat: 2, id: 'c', name: 'ค', chips: 0, bot: null }, ctx())).toMatchObject({
      code: 'bad_seat',
    });
    const left = act(over, { t: 'leave', id: 'a' });
    expect(left.seats[0]).toBeNull();
    expect(left.seats[1]!.wins).toBe(0);
    expect(left.phase).toBe('waiting');
    expect(applyMakruk(left, { t: 'leave', id: 'a' }, ctx())).toMatchObject({ code: 'not_seated' });
    expect(applyMakruk(left, { t: 'sit', seat: 0, id: 'b', name: 'ข', chips: 0, bot: null }, ctx())).toMatchObject({
      code: 'already_seated',
    });
    expect(applyMakruk(left, { t: 'nope', id: 'b' } as never, ctx())).toMatchObject({ code: 'unknown_action' });
  });
  it('restoring an older save fills the fields added later', () => {
    const old = JSON.parse(JSON.stringify(started())) as Record<string, unknown>;
    old.offer = undefined;
    old.offered = undefined;
    old.next = undefined;
    old.count = undefined;
    const back = restoreMakruk(old as unknown as MakrukState);
    expect([back.offer, back.offered, back.next, back.count]).toEqual([null, null, null, null]);
  });
  it('the spectator sees the board but no legal moves; the player on turn gets [from, to] pairs', () => {
    const s = started();
    expect(viewMakruk(s, null).legal).toEqual([]);
    expect(viewMakruk(s, null).you).toBeNull();
    expect(viewMakruk(s, 'a').legal).toHaveLength(23);
    expect(viewMakruk(s, 'a').you).toBe(0);
    expect(viewMakruk(s, 'a').check).toBe(-1);
    expect(viewMakruk(createMakruk(parseMakrukRules({})), null).check).toBe(-1);
  });
  it('captured pieces are listed in order', () => {
    const s = play(started(), ['a', 'e3', 'e4'], ['b', 'd6', 'd5'], ['a', 'e4', 'd5'], ['b', 'b8', 'd7']);
    expect(play(s, ['a', 'd5', 'c6'])).toMatchObject({
      caps: ['p', 'p'],
      moves: ['e4', 'd5', 'exd5', 'Nd7', 'dxc6=F'],
    });
  });
});

describe('counting: นับศักดิ์กระดาน (board’s honour)', () => {
  // white R + N against black r: no pawns, black is behind and may count; white may not
  const A = 'r3k3/8/8/8/8/8/8/R3K2N b';
  it('only once no เบี้ยคว่ำ is left, only by the side that is not ahead, only on its own turn', () => {
    const s = started();
    expect(applyMakruk(s, { t: 'count', id: 'a' }, ctx())).toMatchObject({ ok: false, code: 'cannot_count' });
    const a = withFen(s, A);
    expect(viewMakruk(a, 'b').canCount).toBe(true);
    expect(viewMakruk(a, 'a').canCount).toBe(false);
    expect(applyMakruk(a, { t: 'count', id: 'a' }, ctx())).toMatchObject({ ok: false, code: 'not_your_turn' });
    const w = withFen(s, 'r3k3/8/8/8/8/8/8/R3K2N w');
    expect(applyMakruk(w, { t: 'count', id: 'a' }, ctx())).toMatchObject({ ok: false, code: 'cannot_count' });
    // a เบี้ยหงาย is fine, a เบี้ยคว่ำ is not
    expect(viewMakruk(withFen(s, 'r3k3/8/8/8/8/F7/8/R3K2N b'), 'b').canCount).toBe(true);
    expect(viewMakruk(withFen(s, 'r3k3/8/8/8/8/P7/8/R3K2N b'), 'b').canCount).toBe(false);
  });
  it('counts the counter’s own moves from 1; the other side’s moves do not count; stopping ends it', () => {
    let s = act(withFen(started(), A), { t: 'count', id: 'b' });
    expect(s.count).toEqual({ kind: 'board', by: 1, n: 0, limit: MAKRUK_BOARD_LIMIT });
    expect(viewMakruk(s, null).count).toEqual({ kind: 'board', seat: 1, n: 0, limit: 64 });
    expect(viewMakruk(s, 'b').canStop).toBe(true);
    expect(viewMakruk(s, 'b').canCount).toBe(false);
    expect(applyMakruk(s, { t: 'count', id: 'b' }, ctx())).toMatchObject({ code: 'cannot_count' });
    s = play(s, ['b', 'a8', 'a7']);
    expect(s.count?.n).toBe(1);
    s = play(s, ['a', 'h1', 'g3']);
    expect(s.count?.n).toBe(1);
    s = play(s, ['b', 'a7', 'a8']);
    expect(s.count?.n).toBe(2);
    expect(applyMakruk(s, { t: 'stopCount', id: 'b' }, ctx())).toMatchObject({ code: 'not_your_turn' });
    s = play(s, ['a', 'g3', 'h1']);
    s = act(s, { t: 'stopCount', id: 'b' });
    expect(s.count).toBeNull();
    expect(applyMakruk(s, { t: 'stopCount', id: 'b' }, ctx())).toMatchObject({ code: 'not_counting' });
    // starting again begins from 1 again
    s = act(s, { t: 'count', id: 'b' });
    expect(s.count?.n).toBe(0);
  });
  it('after the 64th counted move the other side has one more move: a mate wins, anything else is a draw', () => {
    // black (counting) has just counted 64; white to move
    const at64 = withFen(started(), 'k7/8/1K6/8/8/8/8/m6R w', { kind: 'board', by: 1, n: 64, limit: 64 });
    const draw = must(mv(at64, 'a', 'h1', 'h2'));
    expect(draw.phase).toBe('gameover');
    expect(draw.reason).toBe('counted');
    expect(draw.winner).toBeNull();
    const win = must(mv(at64, 'a', 'h1', 'h8'));
    expect(win.reason).toBe('mate');
    expect(win.winner).toBe(0);
    // at 63 the counter still has a move to make
    const at63 = withFen(started(), 'k7/8/1K6/8/8/8/8/m6R w', { kind: 'board', by: 1, n: 63, limit: 64 });
    const on = must(mv(at63, 'a', 'h1', 'h2'));
    expect(on.phase).toBe('play');
    expect(must(mv(on, 'b', 'a1', 'b2')).count?.n).toBe(64);
  });
  it('the counting side mating while it still counts only draws; with the count stopped it wins', () => {
    // black is behind (r + m against two ม้า and a โคน) but mates with ra1
    const fen = 'r3S1NN/8/8/8/8/6m1/5k2/7K b';
    const s = withFen(started(), fen);
    expect(viewMakruk(s, 'b').canCount).toBe(true);
    const counting = act(s, { t: 'count', id: 'b' });
    const drawn = must(mv(counting, 'b', 'a8', 'a1'));
    expect(drawn.reason).toBe('countmate');
    expect(drawn.winner).toBeNull();
    const won = must(mv(s, 'b', 'a8', 'a1'));
    expect(won.reason).toBe('mate');
    expect(won.winner).toBe(1);
  });
  it('when the material swings, the other side may start its own count from 1 (it replaces the old one)', () => {
    // equal material: either side may count
    let s = withFen(started(), 'r3k3/8/8/8/8/8/8/R3K3 w');
    s = act(s, { t: 'count', id: 'a' });
    s = play(s, ['a', 'a1', 'a2']);
    expect(s.count).toMatchObject({ by: 0, n: 1 });
    expect(viewMakruk(s, 'b').canCount).toBe(true);
    s = act(s, { t: 'count', id: 'b' });
    expect(s.count).toEqual({ kind: 'board', by: 1, n: 0, limit: 64 });
  });
});

describe('counting: นับศักดิ์หมาก (pieces’ honour)', () => {
  it('starts by itself against a lone ขุน, from the number of pieces on the board, up to the limit of the pieces', () => {
    let s = withFen(started(), '4k3/8/8/8/8/8/8/R3K2R w');
    expect(s.count).toBeNull();
    s = play(s, ['a', 'a1', 'a2']);
    // four pieces on the board: the lone ขุน says 5 on its first move, and white must mate before it says 9
    expect(s.count).toEqual({ kind: 'piece', by: 1, n: 4, limit: 8 });
    expect(viewMakruk(s, 'b').canCount).toBe(false);
    expect(viewMakruk(s, 'b').canStop).toBe(false);
    s = play(s, ['b', 'e8', 'd8']);
    expect(s.count?.n).toBe(5);
    s = play(s, ['a', 'a2', 'a3'], ['b', 'd8', 'e8'], ['a', 'a3', 'a4'], ['b', 'e8', 'd8'], ['a', 'a4', 'a5']);
    s = play(s, ['b', 'd8', 'e8']);
    expect(s.count?.n).toBe(8);
    expect(s.phase).toBe('play');
    const r = must(mv(s, 'a', 'a5', 'a6'));
    expect(r.reason).toBe('counted');
    expect(r.winner).toBeNull();
  });
  it('a mate on the last move still wins', () => {
    const s = withFen(started(), '4k3/R7/8/8/8/8/8/4K2R w', { kind: 'piece', by: 1, n: 8, limit: 8 });
    const r = must(mv(s, 'a', 'h1', 'h8'));
    expect(r.reason).toBe('mate');
    expect(r.winner).toBe(0);
  });
  it('the limit is set once: the lone ขุน taking a piece does not change it', () => {
    const s = withFen(started(), '4k3/3R4/8/8/8/8/8/K6R b', { kind: 'piece', by: 1, n: 5, limit: 8 });
    const r = must(mv(s, 'b', 'e8', 'd7'));
    expect(r.count).toEqual({ kind: 'piece', by: 1, n: 6, limit: 8 });
  });
  it('waits while any เบี้ยคว่ำ is left, and starts when the last one turns over', () => {
    let s = withFen(started(), '4k3/8/8/P7/8/8/8/R3K3 w');
    s = play(s, ['a', 'a1', 'b1']);
    expect(s.count).toBeNull();
    s = play(s, ['b', 'e8', 'd8'], ['a', 'a5', 'a6']);
    // K R F against k: four pieces, one เรือ
    expect(s.count).toEqual({ kind: 'piece', by: 1, n: 4, limit: 16 });
  });
  it('a board’s honour count turns into a pieces’ honour count when the counter is down to its ขุน', () => {
    const s = withFen(started(), 'k7/7m/1K6/8/8/8/8/7R w', { kind: 'board', by: 1, n: 50, limit: 64 });
    const r = must(mv(s, 'a', 'h1', 'h7'));
    expect(r.count).toEqual({ kind: 'piece', by: 1, n: 3, limit: 16 });
    expect(r.phase).toBe('play');
  });
  it('a count already over the limit draws as soon as it starts (more pieces on the board than the limit)', () => {
    const s = withFen(started(), '4k3/8/8/8/8/8/FFFFF2r/R3K2R w');
    const r = must(mv(s, 'a', 'h1', 'h2'));
    expect(r.reason).toBe('counted');
  });
});
