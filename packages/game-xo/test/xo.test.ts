import { type GameCtx, type Result, seededRng } from '@tangwong/game-sdk';
import { checkGameModule } from '@tangwong/game-sdk/testing';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  applyXo,
  type Cell,
  createXo,
  lineOf,
  parseXoRules,
  restoreXo,
  viewXo,
  type XoAction,
  type XoState,
  xo,
  xoBotCell,
  xoBotStep,
} from '../src/index';

let now = 1_000;
const ctx = (seed = 1): GameCtx => ({ rng: seededRng(seed), now });
const must = (r: Result<XoState>) => {
  if (!r.ok) throw new Error(`${r.code}: ${r.message}`);
  return r.state;
};
const act = (s: XoState, a: XoAction) => must(applyXo(s, a, ctx()));

/** Two people seated, game 1 started (X = ก to move). */
function started(target = 2): XoState {
  let s = createXo(parseXoRules({ target }));
  s = act(s, { t: 'sit', seat: 0, id: 'a', name: 'ก', chips: 0, bot: null });
  s = act(s, { t: 'sit', seat: 1, id: 'b', name: 'ข', chips: 0, bot: null });
  return act(s, { t: 'start', id: 'a' });
}
const play = (s: XoState, cells: number[]) =>
  cells.reduce((t, cell) => act(t, { t: 'mark', id: t.turn === 0 ? 'a' : 'b', cell }), s);

describe('XO rules', () => {
  it('X wins a row; the win counts and the other player starts next', () => {
    const s = play(started(), [0, 3, 1, 4, 2]);
    expect(s).toMatchObject({ phase: 'gameover', winner: 0, line: [0, 1, 2], starter: 1, turn: null });
    expect(s.seats[0]!.wins).toBe(1);
    const next = act(s, { t: 'start', id: 'b' });
    expect(next).toMatchObject({ phase: 'play', round: 2, turn: 1 });
    expect(next.seats[0]!.wins).toBe(1);
  });

  it('a full board with no line is a draw', () => {
    const s = play(started(), [0, 1, 2, 4, 3, 5, 7, 6, 8]);
    expect(s).toMatchObject({ phase: 'gameover', winner: null, line: null });
    expect(s.seats.map((x) => x!.wins)).toEqual([0, 0]);
  });

  it('reaching the target ends the match, and a new match starts from zero', () => {
    let s = play(started(1), [0, 3, 1, 4, 2]);
    expect(s.phase).toBe('matchover');
    s = act(s, { t: 'start', id: 'a' });
    expect(s.seats.map((x) => x!.wins)).toEqual([0, 0]);
  });

  it('rejects moves out of turn, on taken cells, and before a game starts', () => {
    const s = started();
    const no = (a: XoAction) => applyXo(s, a, ctx());
    expect(no({ t: 'mark', id: 'b', cell: 0 })).toMatchObject({ ok: false, code: 'not_your_turn' });
    expect(no({ t: 'mark', id: 'z', cell: 0 })).toMatchObject({ ok: false, code: 'not_seated' });
    expect(no({ t: 'mark', id: 'a', cell: 9 })).toMatchObject({ ok: false, code: 'bad_cell' });
    const t = act(s, { t: 'mark', id: 'a', cell: 4 });
    expect(applyXo(t, { t: 'mark', id: 'b', cell: 4 }, ctx())).toMatchObject({ ok: false, code: 'cell_taken' });
    expect(no({ t: 'leave', id: 'a' })).toMatchObject({ ok: false, code: 'in_round' });
    expect(no({ t: 'sit', seat: 1, id: 'c', name: 'c', chips: 0, bot: null })).toMatchObject({ ok: false });
    const empty = createXo(parseXoRules({}));
    expect(applyXo(empty, { t: 'mark', id: 'a', cell: 0 }, ctx())).toMatchObject({ ok: false, code: 'not_seated' });
    const one = act(empty, { t: 'sit', seat: 0, id: 'a', name: 'ก', chips: 0, bot: null });
    expect(applyXo(one, { t: 'start', id: 'a' }, ctx())).toMatchObject({ ok: false, code: 'need_players' });
    expect(applyXo(one, { t: 'sit', seat: 5, id: 'b', name: 'ข', chips: 0, bot: null }, ctx())).toMatchObject({
      ok: false,
      code: 'bad_seat',
    });
  });

  it('moves for a player who runs out of time', () => {
    const s = started();
    expect(applyXo(s, { t: 'timeout' }, ctx())).toMatchObject({ ok: false, code: 'not_due' });
    now = s.deadline!;
    const t = act(s, { t: 'timeout' });
    expect(t.board[0]).toBe(1);
    expect(t.turn).toBe(1);
  });

  it('leaving between games ends the match for the one who stays', () => {
    let s = play(started(), [0, 3, 1, 4, 2]);
    s = act(s, { t: 'leave', id: 'b' });
    expect(s.seats[1]).toBeNull();
    expect(s.seats[0]!.wins).toBe(0);
    expect(s.phase).toBe('waiting');
  });

  it('new rules wait for the game to end', () => {
    let s = started();
    s = act(s, { t: 'rules', rules: parseXoRules({ target: 3, turnSeconds: 30 }) });
    expect(s.rules.target).toBe(2);
    expect(viewXo(s, null).next?.target).toBe(3);
    s = play(s, [0, 3, 1, 4, 2]);
    expect(s.rules).toEqual({ target: 3, turnSeconds: 30 });
    expect(s.next).toBeNull();
    // the same rules again cancel a waiting change; bad rules are refused
    let t = act(started(), { t: 'rules', rules: parseXoRules({ target: 4 }) });
    t = act(t, { t: 'rules', rules: parseXoRules({ target: 2 }) });
    expect(t.next).toBeNull();
    expect(applyXo(t, { t: 'rules', rules: { target: 9, turnSeconds: 15 } }, ctx())).toMatchObject({
      ok: false,
      code: 'bad_rules',
    });
    // between games they apply at once
    expect(act(createXo(parseXoRules({})), { t: 'rules', rules: parseXoRules({ target: 5 }) }).rules.target).toBe(5);
  });

  it('shows everyone the same table, and which seat is theirs', () => {
    const s = started();
    expect(viewXo(s, 'a').you).toBe(0);
    expect(viewXo(s, 'b').you).toBe(1);
    expect(viewXo(s, null).you).toBeNull();
    expect(restoreXo(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });
});

describe('XO bots', () => {
  it('bold and hard bots take a win and block a loss', () => {
    const board: Cell[] = [1, 1, 0, 2, 2, 0, 0, 0, 0];
    expect(xoBotCell(board, 1, 'bold', ctx())).toBe(2);
    expect(xoBotCell(board, 2, 'hard', ctx())).toBe(5);
    const block: Cell[] = [1, 1, 0, 0, 2, 0, 0, 0, 0];
    expect(xoBotCell(block, 2, 'bold', ctx())).toBe(2);
  });

  it('the hard bot never loses, whatever the other side plays', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 10_000 }), fc.boolean(), (seed, botFirst) => {
        const rng = seededRng(seed);
        const board: Cell[] = Array(9).fill(0);
        const bot: 1 | 2 = botFirst ? 1 : 2;
        let mark: 1 | 2 = 1;
        while (!lineOf(board, 1) && !lineOf(board, 2) && board.includes(0)) {
          const free = board.flatMap((c, i) => (c === 0 ? [i] : []));
          const cell = mark === bot ? xoBotCell(board, mark, 'hard', { rng, now }) : free[rng.int(free.length)]!;
          board[cell] = mark;
          mark = mark === 1 ? 2 : 1;
        }
        return lineOf(board, bot === 1 ? 2 : 1) === null;
      }),
      { numRuns: 300 },
    );
  });

  it('only the bot whose turn it is moves', () => {
    let s = createXo(parseXoRules({}));
    s = act(s, { t: 'sit', seat: 0, id: 'a', name: 'ก', chips: 0, bot: null });
    s = act(s, { t: 'sit', seat: 1, id: 'bot:hard-1', name: 'ป้าแจ่ม', chips: 0, bot: 'hard' });
    expect(xoBotStep(s, ctx())).toBeNull();
    s = act(s, { t: 'start', id: 'a' });
    expect(xoBotStep(s, ctx())).toBeNull();
    s = act(s, { t: 'mark', id: 'a', cell: 0 });
    expect(xoBotStep(s, ctx())).toMatchObject({ t: 'mark', id: 'bot:hard-1' });
  });
});

describe('XO as a module', () => {
  it('follows the module contract', () => {
    const r = checkGameModule(xo, { rounds: 5, otherRules: parseXoRules({ target: 3 }) });
    expect(r.rounds).toBe(5);
  });
});
