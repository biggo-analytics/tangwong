import { type GameCtx, type Result, seededRng } from '@tangwong/game-sdk';
import { checkGameModule } from '@tangwong/game-sdk/testing';
import { describe, expect, it } from 'vitest';
import {
  applyMakruk,
  createMakruk,
  MAKRUK_BOT_BORED,
  MAKRUK_BOT_QUIET,
  MAKRUK_START_FEN,
  type MakrukAction,
  type MakrukState,
  makruk,
  makrukBotMove,
  makrukBotStep,
  makrukEval,
  makrukFromFen,
  makrukKey,
  makrukMake,
  makrukMateInOne,
  makrukMoves,
  makrukSan,
  makrukSquareOf,
  makrukStart,
  parseMakrukRules,
} from '../src/index';

const now = 1_000;
const ctx = (seed = 1): GameCtx => ({ rng: seededRng(seed), now });
const must = (r: Result<MakrukState>) => {
  if (!r.ok) throw new Error(`${r.code}: ${r.message}`);
  return r.state;
};
const act = (s: MakrukState, a: MakrukAction) => must(applyMakruk(s, a, ctx()));
const sq = makrukSquareOf;
const BUSY = [
  MAKRUK_START_FEN,
  'r1sk1s1r/3nm1n1/1pp1pppp/p2p4/4P3/PPPP1PPP/2N1M3/R1SK1SNR w',
  'r3k3/1F6/2N1s3/8/3p4/4R3/8/4K3 b',
];

/** Bot (seat 1, black on board one) against a person (seat 0). */
function vsBot(fen?: string): MakrukState {
  let s = createMakruk(parseMakrukRules({}));
  s = act(s, { t: 'sit', seat: 0, id: 'a', name: 'ก', chips: 0, bot: null });
  s = act(s, { t: 'sit', seat: 1, id: 'bot:easy-1', name: 'ไอ้ด่าง', chips: 0, bot: 'easy' });
  s = act(s, { t: 'start', id: 'a' });
  if (!fen) return s;
  const pos = makrukFromFen(fen);
  return { ...s, pos, turn: pos.side === 0 ? 0 : 1, keys: [makrukKey(pos)] };
}

describe('the bot', () => {
  it('plays only legal moves', () => {
    for (const fen of BUSY) {
      const p = makrukFromFen(fen);
      for (let seed = 1; seed <= 5; seed++) {
        const m = makrukBotMove(p, ctx(seed))!;
        expect(makrukMoves(p).some((x) => x.from === m.from && x.to === m.to)).toBe(true);
      }
    }
  });
  it('takes a mate in one, takes a free เรือ, and has no move when mated', () => {
    const mate = makrukFromFen('k7/8/1K6/8/8/8/8/7R w');
    expect(makrukSan(mate, makrukMateInOne(mate)!)).toBe('Rh8#');
    for (let seed = 1; seed <= 5; seed++) expect(makrukSan(mate, makrukBotMove(mate, ctx(seed))!)).toBe('Rh8#');
    const rook = makrukFromFen('4k3/8/8/3r4/8/8/8/3RK3 w');
    for (let seed = 1; seed <= 5; seed++) expect(makrukSan(rook, makrukBotMove(rook, ctx(seed))!)).toBe('Rxd5');
    expect(makrukBotMove(makrukFromFen('k7/2M5/1K6/8/8/8/8/8 b'), ctx())).toBeNull();
    expect(makrukMateInOne(makrukStart())).toBeNull();
  });
  it('does not leave its เรือ where a pawn takes it next move', () => {
    // d5 is guarded by the c6 pawn: Rxd5 would lose the เรือ
    const p = makrukFromFen('4k3/8/2p5/3p4/8/8/3R4/4K3 w');
    for (let seed = 1; seed <= 5; seed++) {
      const next = makrukMake(p, makrukBotMove(p, ctx(seed))!);
      expect(makrukMoves(next).some((r) => r.cap === 'R')).toBe(false);
    }
  });
  it('scores material from white’s side', () => {
    expect(makrukEval(makrukStart().board)).toBe(0);
    expect(makrukEval(makrukFromFen('4k3/8/8/8/8/8/8/R3K3 w').board)).toBeGreaterThan(400);
    expect(makrukEval(makrukFromFen('r3k3/8/8/8/8/8/8/4K3 w').board)).toBeLessThan(-400);
  });
  it('answers in well under 300 ms in busy positions', () => {
    for (const fen of BUSY) {
      const p = makrukFromFen(fen);
      makrukBotMove(p, ctx(3)); // warm up
      // the fastest of three: a shared CI runner busy with every other package once took 315 ms for one call
      let best = Number.POSITIVE_INFINITY;
      for (let i = 0; i < 3; i++) {
        const t0 = performance.now();
        makrukBotMove(p, ctx(4 + i));
        best = Math.min(best, performance.now() - t0);
      }
      expect(best).toBeLessThan(300);
    }
  });
});

describe('the bot at the table', () => {
  it('moves on its turn only, and answers a draw offer (no in an even position, yes when clearly worse)', () => {
    let s = createMakruk(parseMakrukRules({}));
    s = act(s, { t: 'sit', seat: 0, id: 'a', name: 'ก', chips: 0, bot: null });
    s = act(s, { t: 'sit', seat: 1, id: 'bot:easy-1', name: 'ไอ้ด่าง', chips: 0, bot: 'easy' });
    expect(makrukBotStep(s, ctx())).toBeNull();
    s = act(s, { t: 'start', id: 'a' });
    expect(makrukBotStep(s, ctx())).toBeNull(); // the person moves first
    s = act(s, { t: 'move', id: 'a', from: sq('e3'), to: sq('e4') });
    const a = makrukBotStep(s, ctx())!;
    expect(a.t).toBe('move');
    s = act(s, a);
    expect(s.turn).toBe(0);
    s = act(s, { t: 'offerDraw', id: 'a' });
    expect(makrukBotStep(s, ctx())).toMatchObject({ t: 'declineDraw', id: 'bot:easy-1' });
    const losing = { ...s, pos: makrukFromFen('4k3/8/8/8/8/8/8/R3K3 w') };
    expect(makrukBotStep(losing, ctx())).toMatchObject({ t: 'acceptDraw' });
    // a long quiet board: it takes the draw in an even position, and whatever the position once bored
    const quiet = { ...s, keys: Array.from({ length: MAKRUK_BOT_QUIET + 1 }, () => 'x') };
    expect(makrukBotStep(quiet, ctx())).toMatchObject({ t: 'acceptDraw' });
    const bored = {
      ...losing,
      pos: makrukFromFen('r3k3/8/8/8/8/8/8/4K3 w'),
      keys: Array.from({ length: MAKRUK_BOT_BORED + 1 }, () => 'x'),
    };
    expect(makrukBotStep(bored, ctx())).toMatchObject({ t: 'acceptDraw' });
    // nothing to do after the board
    expect(makrukBotStep(act(s, { t: 'resign', id: 'a' }), ctx())).toBeNull();
  });
  it('offers a draw itself on a long quiet even board, once per move', () => {
    const s = vsBot('r3k3/8/8/8/8/8/8/R3K3 b');
    // black to move, equal material: it would count first; make it count already
    const counting = { ...s, count: { kind: 'board' as const, by: 1 as const, n: 3, limit: 64 } };
    const quiet = { ...counting, keys: Array.from({ length: MAKRUK_BOT_QUIET + 1 }, () => 'x') };
    const offer = makrukBotStep(quiet, ctx())!;
    expect(offer).toMatchObject({ t: 'offerDraw', id: 'bot:easy-1' });
    const offered = act(quiet, offer);
    const declined = act(offered, { t: 'declineDraw', id: 'a' });
    expect(makrukBotStep(declined, ctx())!.t).toBe('move');
    // while its own offer waits for the person, it just moves
    expect(makrukBotStep(offered, ctx())!.t).toBe('move');
  });
  it('starts the board’s honour count when it is not ahead and no เบี้ยคว่ำ is left', () => {
    const s = vsBot('r3k3/8/8/8/8/8/8/R3K2N b');
    expect(makrukBotStep(s, ctx())).toEqual({ t: 'count', id: 'bot:easy-1' });
    const counting = act(s, { t: 'count', id: 'bot:easy-1' });
    expect(makrukBotStep(counting, ctx())!.t).toBe('move');
    // ahead: it plays on to win instead
    const ahead = vsBot('r3k1n1/8/8/8/8/8/8/R3K3 b');
    expect(makrukBotStep(ahead, ctx())!.t).toBe('move');
  });
  it('stops counting once it is clearly ahead, and before a mate (a mate while counting is only a draw)', () => {
    const ahead = vsBot('r3k1n1/8/8/8/8/8/8/R3K3 b');
    const was = { ...ahead, count: { kind: 'board' as const, by: 1 as const, n: 10, limit: 64 } };
    expect(makrukBotStep(was, ctx())).toEqual({ t: 'stopCount', id: 'bot:easy-1' });
    const mate = vsBot('r3S1NN/8/8/8/8/6m1/5k2/7K b');
    const counting = act(mate, { t: 'count', id: 'bot:easy-1' });
    expect(makrukBotStep(counting, ctx())).toEqual({ t: 'stopCount', id: 'bot:easy-1' });
    const stopped = act(counting, { t: 'stopCount', id: 'bot:easy-1' });
    const m = makrukBotStep(stopped, ctx())!;
    expect(m).toEqual({ t: 'move', id: 'bot:easy-1', from: sq('a8'), to: sq('a1') });
    expect(act(stopped, m)).toMatchObject({ reason: 'mate', winner: 1 });
  });
  it('two bots finish their boards: mate, a draw by the counting rules, repetition or agreement', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const rng = seededRng(seed);
      let t = now;
      let s = createMakruk(parseMakrukRules({ target: 1 }));
      const go = (a: MakrukAction) => {
        s = must(applyMakruk(s, a, { rng, now: t }));
      };
      go({ t: 'sit', seat: 0, id: 'bot:easy-0', name: 'ก', chips: 0, bot: 'easy' });
      go({ t: 'sit', seat: 1, id: 'bot:hard-1', name: 'ข', chips: 0, bot: 'hard' });
      go({ t: 'start', id: 'bot:easy-0' });
      for (let i = 0; i < 3000 && s.phase === 'play'; i++) {
        go(makrukBotStep(s, { rng, now: t })!);
        t += 500;
      }
      expect(s.phase).not.toBe('play');
      expect(['mate', 'counted', 'repeat', 'idle', 'agreed', 'stalemate', 'material', 'countmate']).toContain(s.reason);
    }
  }, 60_000);
});

describe('the module', () => {
  it('follows the module contract (whole boards of bot against bot, rules change mid-board)', () => {
    const report = checkGameModule(makruk, {
      rounds: 3,
      maxSteps: 4000,
      otherRules: parseMakrukRules({ target: 3, turnSeconds: 90 }),
    });
    expect(report.rounds).toBe(3);
  }, 120_000);
  it('has the identity the registry relies on, and a 64-letter position for the house’s mini board', () => {
    expect([makruk.id, makruk.prefix, makruk.maxTables, makruk.economy, makruk.name]).toEqual([
      'makruk',
      'mkr',
      8,
      'points',
      'หมากรุกไทย',
    ]);
    expect(makruk.starter).toBeUndefined();
    const s = vsBot();
    expect(makruk.position!(s)).toBe(
      `rnsmksnr${'.'.repeat(8)}${'p'.repeat(8)}${'.'.repeat(16)}${'P'.repeat(8)}${'.'.repeat(8)}RNSKMSNR`,
    );
    expect(makruk.seats(s)).toEqual([
      { id: 'a', name: 'ก', bot: null, chips: 0 },
      { id: 'bot:easy-1', name: 'ไอ้ด่าง', bot: 'easy', chips: 0 },
    ]);
    expect(makruk.status(s)).toMatchObject({ phase: 'play', live: true, round: 1 });
  });
});
