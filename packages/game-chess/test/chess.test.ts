import { type GameCtx, type Result, seededRng } from '@tangwong/game-sdk';
import { checkGameModule } from '@tangwong/game-sdk/testing';
import { describe, expect, it } from 'vitest';
import {
  applyChess,
  CHESS_FIFTY_PLIES,
  type ChessAction,
  type ChessMove,
  type ChessState,
  chess,
  chessBotMove,
  chessBotStep,
  chessFromFen,
  chessInCheck,
  chessInsufficient,
  chessMake,
  chessMoves,
  chessPerft,
  chessSan,
  chessStart,
  chessToFen,
  createChess,
  parseChessRules,
  restoreChess,
  squareName,
  squareOf,
  viewChess,
} from '../src/index';

const now = 1_000;
const ctx = (seed = 1): GameCtx => ({ rng: seededRng(seed), now });
const must = (r: Result<ChessState>) => {
  if (!r.ok) throw new Error(`${r.code}: ${r.message}`);
  return r.state;
};
const act = (s: ChessState, a: ChessAction) => must(applyChess(s, a, ctx()));

const sq = squareOf;
const movesOf = (fen: string) => chessMoves(chessFromFen(fen));
const has = (ms: ChessMove[], from: string, to: string) => ms.some((m) => m.from === sq(from) && m.to === sq(to));
const tos = (ms: ChessMove[], from: string) =>
  ms
    .filter((m) => m.from === sq(from))
    .map((m) => squareName(m.to))
    .sort();
const play = (fen: string, ...sans: string[]) => {
  let p = chessFromFen(fen);
  for (const san of sans) {
    const m = chessMoves(p).find((x) => chessSan(p, x) === san);
    if (!m) throw new Error(`no ${san} in ${chessToFen(p)}`);
    p = chessMake(p, m);
  }
  return p;
};

describe('perft: the move generator counts exactly the legal positions', () => {
  const cases: [string, string, number[]][] = [
    ['start position', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', [20, 400, 8902, 197_281]],
    [
      'Kiwipete (castling, pins, en passant, promotion)',
      'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
      [48, 2039, 97_862],
    ],
    [
      'position 3 (pins, en passant, discovered check)',
      '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',
      [14, 191, 2812, 43_238],
    ],
    [
      'position 4 (promotion, check evasions)',
      'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1',
      [6, 264, 9467],
    ],
    ['position 5', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62_379]],
  ];
  for (const [name, fen, counts] of cases)
    it(name, () => {
      const p = chessFromFen(fen);
      counts.forEach((n, i) => {
        expect(chessPerft(p, i + 1)).toBe(n);
      });
    });
  it('the start position has the numbers every engine knows: 20, 400, 8902', () => {
    const p = chessStart();
    expect([1, 2, 3].map((d) => chessPerft(p, d))).toEqual([20, 400, 8902]);
  });
  it('FEN round-trips', () => {
    for (const [, fen] of cases) expect(chessToFen(chessFromFen(fen))).toBe(fen);
  });
});

describe('piece moves', () => {
  it('knights jump, bishops and rooks slide and stop at the first piece, pawns step and capture diagonally', () => {
    const ms = movesOf('4k3/8/8/3p4/2P5/1N6/8/R3K2B w - - 0 1');
    expect(tos(ms, 'b3')).toEqual(['a5', 'c1', 'c5', 'd2', 'd4']); // a1 holds our own rook
    expect(tos(ms, 'c4')).toEqual(['c5', 'd5']);
    expect(tos(ms, 'a1')).toEqual(['a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'b1', 'c1', 'd1']);
    expect(tos(ms, 'h1')).toEqual(['d5', 'e4', 'f3', 'g2']); // stops on the black pawn it can take
  });
  it('a pawn on its start row can step two squares unless something blocks either square', () => {
    expect(tos(movesOf('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'), 'e2')).toEqual(['e3', 'e4']);
    expect(tos(movesOf('4k3/8/8/8/8/4n3/4P3/4K3 w - - 0 1'), 'e2')).toEqual([]);
    expect(tos(movesOf('4k3/8/8/8/4n3/8/4P3/4K3 w - - 0 1'), 'e2')).toEqual(['e3']);
    expect(tos(movesOf('4k3/4p3/8/8/8/8/8/4K3 b - - 0 1'), 'e7')).toEqual(['e5', 'e6']);
  });
  it('the king cannot step next to the other king or onto an attacked square', () => {
    const ms = movesOf('8/8/8/8/8/4k3/8/4K3 w - - 0 1');
    expect(tos(ms, 'e1')).toEqual(['d1', 'f1']);
  });
});

describe('check, pins, mate, stalemate', () => {
  it('a king in check must escape, block or capture; other moves are illegal', () => {
    const p = chessFromFen('4k3/8/8/8/8/8/3r4/R3K3 w - - 0 1');
    expect(chessInCheck(p)).toBe(false);
    const checked = chessFromFen('4k3/8/8/8/8/8/8/R3K2r w - - 0 1');
    expect(chessInCheck(checked)).toBe(true);
    const ms = chessMoves(checked);
    // Rook a1 cannot capture h1 through the king; the king can go to d2/e2/f2 (not d1/f1 on the attacked rank)
    expect(tos(ms, 'e1')).toEqual(['d2', 'e2', 'f2']);
    expect(ms.filter((m) => m.from !== sq('e1'))).toHaveLength(0);
    // block with a piece
    const block = movesOf('4k3/8/8/8/8/8/8/R3K2r w - - 0 1');
    expect(block.every((m) => m.from === sq('e1'))).toBe(true);
    const blockable = movesOf('4k3/8/8/8/8/3Q4/8/4K2r w - - 0 1');
    expect(has(blockable, 'd3', 'f1')).toBe(true);
    expect(has(blockable, 'd3', 'd2')).toBe(false);
  });
  it('a pinned piece may only move along the pin', () => {
    const ms = movesOf('4r1k1/8/8/8/8/8/4B3/4K3 w - - 0 1');
    expect(tos(ms, 'e2')).toEqual([]); // a pinned bishop cannot leave the file at all
    const rookPin = movesOf('4r1k1/8/8/8/8/8/4R3/4K3 w - - 0 1');
    expect(tos(rookPin, 'e2')).toEqual(['e3', 'e4', 'e5', 'e6', 'e7', 'e8']);
    const knightPin = movesOf('4r1k1/8/8/8/8/8/4N3/4K3 w - - 0 1');
    expect(tos(knightPin, 'e2')).toEqual([]);
  });
  it('en passant cannot be played when it exposes the king along the rank', () => {
    // both pawns would leave the 4th rank at once, opening the queen's line to the king on a4
    expect(has(movesOf('8/8/8/8/k2pP2Q/8/8/4K3 b - e3 0 1'), 'd4', 'e3')).toBe(false);
    expect(has(movesOf('8/8/8/8/k2pP3/8/8/4K3 b - e3 0 1'), 'd4', 'e3')).toBe(true);
  });
  it("fool's mate is checkmate with no moves, and stalemate is no moves without check", () => {
    const mate = play('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'f3', 'e5', 'g4', 'Qh4#');
    expect(chessInCheck(mate)).toBe(true);
    expect(chessMoves(mate)).toHaveLength(0);
    const stale = chessFromFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
    expect(chessInCheck(stale)).toBe(false);
    expect(chessMoves(stale)).toHaveLength(0);
  });
});

describe('castling', () => {
  const base = 'r3k2r/8/8/8/8/8/8/R3K2R';
  it('both sides are available when the rights, rooks and squares are all in order', () => {
    const ms = movesOf(`${base} w KQkq - 0 1`);
    expect(tos(ms, 'e1')).toEqual(['c1', 'd1', 'd2', 'e2', 'f1', 'f2', 'g1']);
    const black = movesOf(`${base} b KQkq - 0 1`);
    expect(tos(black, 'e8')).toEqual(['c8', 'd7', 'd8', 'e7', 'f7', 'f8', 'g8']);
  });
  it('castling moves the rook as well', () => {
    const p = play(`${base} w KQkq - 0 1`, 'O-O');
    expect(chessToFen(p)).toBe('r3k2r/8/8/8/8/8/8/R4RK1 b kq - 1 1');
    const q = play(`${base} w KQkq - 0 1`, 'O-O-O');
    expect(chessToFen(q)).toBe('r3k2r/8/8/8/8/8/8/2KR3R b kq - 1 1');
    const b = play(`${base} b KQkq - 0 1`, 'O-O-O');
    expect(chessToFen(b)).toBe('2kr3r/8/8/8/8/8/8/R3K2R w KQ - 1 2');
  });
  it('no rights, no castling: a moved king or rook loses it for good', () => {
    expect(has(movesOf(`${base} w - - 0 1`), 'e1', 'g1')).toBe(false);
    expect(has(movesOf(`${base} w Qkq - 0 1`), 'e1', 'g1')).toBe(false);
    expect(has(movesOf(`${base} w Qkq - 0 1`), 'e1', 'c1')).toBe(true);
    // rook out and back
    const p = play(`${base} w KQkq - 0 1`, 'Rh2', 'Kd7', 'Rh1', 'Ke8');
    expect(p.castle).toBe('Q'); // the h-rook moved and the black king moved
    expect(has(chessMoves(p), 'e1', 'g1')).toBe(false);
    // king out and back
    const k = play(`${base} w KQkq - 0 1`, 'Kd1', 'Kd8', 'Ke1', 'Ke8');
    expect(k.castle).toBe(''); // both kings moved
    expect(has(chessMoves(k), 'e1', 'c1')).toBe(false);
  });
  it('capturing a rook on its home square removes that right', () => {
    const p = play('r3k2r/8/8/8/8/8/6B1/R3K2R w KQkq - 0 1', 'Bb7');
    expect(p.castle).toBe('KQkq');
    const q = play('r3k2r/1B6/8/8/8/8/8/R3K2R w KQkq - 0 1', 'Bxa8');
    expect(q.castle).toBe('KQk');
  });
  it('not while in check, not through an attacked square, not into check', () => {
    expect(has(movesOf('r3k2r/8/8/8/4r3/8/8/R3K2R w KQkq - 0 1'), 'e1', 'g1')).toBe(false); // in check
    expect(has(movesOf('r3k2r/8/8/8/5r2/8/8/R3K2R w KQkq - 0 1'), 'e1', 'g1')).toBe(false); // f1 attacked
    expect(has(movesOf('r3k2r/8/8/8/5r2/8/8/R3K2R w KQkq - 0 1'), 'e1', 'c1')).toBe(true);
    expect(has(movesOf('r3k2r/8/8/8/6r1/8/8/R3K2R w KQkq - 0 1'), 'e1', 'g1')).toBe(false); // g1 attacked
    expect(has(movesOf('r3k2r/8/8/8/3r4/8/8/R3K2R w KQkq - 0 1'), 'e1', 'c1')).toBe(false); // d1 attacked
    expect(has(movesOf('r3k2r/8/8/8/2r5/8/8/R3K2R w KQkq - 0 1'), 'e1', 'c1')).toBe(false); // c1 attacked
  });
  it('the rook may pass through an attacked b1 (only the king path matters); pieces in between block', () => {
    expect(has(movesOf('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'), 'e1', 'c1')).toBe(true);
    expect(has(movesOf('r3k2r/8/8/8/1r6/8/8/R3K2R w KQkq - 0 1'), 'e1', 'c1')).toBe(true);
    expect(has(movesOf('r3k2r/8/8/8/8/8/8/RN2K2R w KQkq - 0 1'), 'e1', 'c1')).toBe(false);
    expect(has(movesOf('r3k2r/8/8/8/8/8/8/R3KN1R w KQkq - 0 1'), 'e1', 'g1')).toBe(false);
  });
});

describe('en passant', () => {
  it('is possible only on the very next move, and removes the passed pawn', () => {
    const p = play('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e4', 'a6', 'e5', 'd5');
    expect(squareName(p.ep)).toBe('d6');
    const ms = chessMoves(p);
    expect(has(ms, 'e5', 'd6')).toBe(true);
    const after = play(chessToFen(p), 'exd6');
    expect(after.board[sq('d5')]).toBe('');
    expect(after.board[sq('d6')]).toBe('P');
    // wait a move and the chance is gone
    const later = play(chessToFen(p), 'Nf3', 'Nf6');
    expect(later.ep).toBe(-1);
    expect(has(chessMoves(later), 'e5', 'd6')).toBe(false);
  });
  it('works for black as well, and notates as a pawn capture', () => {
    const p = play('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'a3', 'd5', 'a4', 'd4', 'e4');
    expect(has(chessMoves(p), 'd4', 'e3')).toBe(true);
    const q = chessFromFen(chessToFen(p));
    const m = chessMoves(q).find((x) => x.kind === 'ep')!;
    expect(chessSan(q, m)).toBe('dxe3');
    expect(chessMake(q, m).board[sq('e4')]).toBe('');
  });
});

describe('promotion', () => {
  it('a pawn reaching the last row becomes Q, R, B or N (four moves per square)', () => {
    const ms = movesOf('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    const to = ms.filter((m) => m.from === sq('a7'));
    expect(to.map((m) => m.promo).sort()).toEqual(['B', 'N', 'Q', 'R']);
    const p = chessMake(chessFromFen('4k3/P7/8/8/8/8/8/4K3 w - - 0 1'), to.find((m) => m.promo === 'N')!);
    expect(p.board[sq('a8')]).toBe('N');
  });
  it('captures promote too, and black promotes to lowercase', () => {
    const ms = movesOf('1r2k3/P7/8/8/8/8/p7/4K2R b - - 0 1');
    expect(ms.filter((m) => m.from === sq('a2') && m.to === sq('a1'))).toHaveLength(4);
    const w = movesOf('1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    expect(w.filter((m) => m.from === sq('a7') && m.to === sq('b8'))).toHaveLength(4);
    const p = chessMake(
      chessFromFen('4k3/8/8/8/8/8/p7/4K3 b - - 0 1'),
      chessMoves(chessFromFen('4k3/8/8/8/8/8/p7/4K3 b - - 0 1')).find((m) => m.promo === 'Q')!,
    );
    expect(p.board[sq('a1')]).toBe('q');
  });
  it('notation shows promotion, check and mate', () => {
    const p = chessFromFen('6k1/4P1pp/8/8/8/8/8/R3K3 w - - 0 1');
    const san = chessMoves(p)
      .filter((m) => m.from === sq('e7'))
      .map((m) => chessSan(p, m));
    expect(san).toContain('e8=Q#');
    expect(san).toContain('e8=N');
  });
});

describe('notation', () => {
  const sansOf = (fen: string) => {
    const p = chessFromFen(fen);
    return chessMoves(p).map((m) => chessSan(p, m));
  };
  it('names the file when two pieces can go to a square, the rank when they share a file, both when needed', () => {
    expect(sansOf('4k3/8/8/8/8/8/8/R6R w - - 0 1')).toEqual(expect.arrayContaining(['Rad1', 'Rhd1']));
    expect(sansOf('4k3/8/8/R7/8/8/8/R3K3 w - - 0 1')).toEqual(expect.arrayContaining(['R1a3', 'R5a3']));
    expect(sansOf('4k3/8/8/8/8/Q7/8/Q1Q1K3 w - - 0 1')).toEqual(expect.arrayContaining(['Qa1c3', 'Qcc3', 'Q3c3']));
  });
  it('marks captures, checks and mates; a lone piece needs no disambiguation', () => {
    expect(sansOf('4k3/8/8/3p4/8/8/8/3RK3 w - - 0 1')).toContain('Rxd5');
    expect(sansOf('4k3/8/8/8/8/8/8/3RK3 w - - 0 1')).toContain('Rd8+');
    expect(sansOf('6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1')).toContain('Ra8#');
    expect(sansOf('4k3/8/8/8/8/8/8/4K2N w - - 0 1')).toContain('Nf2');
  });
});

describe('draws', () => {
  it('insufficient material: K v K, K+B v K, K+N v K; not with a pawn, rook, queen or two knights', () => {
    const f = (fen: string) => chessInsufficient(chessFromFen(fen).board);
    expect(f('8/8/4k3/8/8/3K4/8/8 w - - 0 1')).toBe(true);
    expect(f('8/8/4k3/8/8/3KB3/8/8 w - - 0 1')).toBe(true);
    expect(f('8/8/4k3/8/8/3KN3/8/8 w - - 0 1')).toBe(true);
    expect(f('8/8/4k3/8/8/3KP3/8/8 w - - 0 1')).toBe(false);
    expect(f('8/8/4k3/8/8/3KR3/8/8 w - - 0 1')).toBe(false);
    expect(f('8/8/4k3/8/8/3KQ3/8/8 w - - 0 1')).toBe(false);
    expect(f('8/8/4k3/8/8/2NKN3/8/8 w - - 0 1')).toBe(false);
    expect(f('8/8/4kn2/8/8/3KN3/8/8 w - - 0 1')).toBe(false);
  });
  it('K+B v K+B counts only when both bishops stand on the same colour of square', () => {
    // c1 (dark) and f8 (dark): same colour
    expect(chessInsufficient(chessFromFen('5b2/8/4k3/8/8/3K4/8/2B5 w - - 0 1').board)).toBe(true);
    // c1 (dark) and c8 (light): opposite colours can still mate
    expect(chessInsufficient(chessFromFen('2b5/8/4k3/8/8/3K4/8/2B5 w - - 0 1').board)).toBe(false);
  });
});

function started(target = 2): ChessState {
  let s = createChess(parseChessRules({ target }));
  s = act(s, { t: 'sit', seat: 0, id: 'a', name: 'ก', chips: 0, bot: null });
  s = act(s, { t: 'sit', seat: 1, id: 'b', name: 'ข', chips: 0, bot: null });
  return act(s, { t: 'start', id: 'a' });
}
const withFen = (s: ChessState, fen: string, keys?: string[]): ChessState => {
  const pos = chessFromFen(fen);
  return { ...s, pos, turn: s.white === 0 ? (pos.side === 0 ? 0 : 1) : pos.side === 0 ? 1 : 0, keys: keys ?? [] };
};
const mv = (s: ChessState, id: string, from: string, to: string, promo?: 'Q' | 'R' | 'B' | 'N') =>
  applyChess(s, { t: 'move', id, from: sq(from), to: sq(to), ...(promo ? { promo } : {}) }, ctx());

describe('the board and the match', () => {
  it('white (seat 0 on the first board) moves first; a move records notation and passes the turn', () => {
    const s = started();
    expect(s.turn).toBe(0);
    expect(s.pos.board.filter((p) => p === 'P')).toHaveLength(8);
    const r = must(mv(s, 'a', 'e2', 'e4'));
    expect(r.turn).toBe(1);
    expect(r.moves).toEqual(['e4']);
    expect(r.last).toEqual([sq('e2'), sq('e4')]);
    expect(r.deadline).toBe(ctx().now + 60_000);
  });
  it('refuses wrong turn, illegal moves, missing promotion, and non-players', () => {
    const s = started();
    expect(mv(s, 'b', 'e7', 'e5')).toMatchObject({ ok: false, code: 'not_your_turn' });
    expect(mv(s, 'a', 'e2', 'e5')).toMatchObject({ ok: false, code: 'bad_move' });
    expect(mv(s, 'a', 'e1', 'e2')).toMatchObject({ ok: false, code: 'bad_move' });
    expect(mv(s, 'zz', 'e2', 'e4')).toMatchObject({ ok: false, code: 'not_seated' });
    const promo = withFen(s, '4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    expect(mv(promo, 'a', 'a7', 'a8')).toMatchObject({ ok: false, code: 'need_promo' });
    expect(mv(s, 'a', 'e2', 'e4', 'Q')).toMatchObject({ ok: false, code: 'bad_move' });
    const q = must(mv(promo, 'a', 'a7', 'a8', 'Q'));
    expect(q.pos.board[sq('a8')]).toBe('Q');
    expect(q.moves).toEqual(['a8=Q+']);
  });
  it('checkmate ends the board and scores the winner', () => {
    let s = started(2);
    for (const [who, a, b] of [
      ['a', 'f2', 'f3'],
      ['b', 'e7', 'e5'],
      ['a', 'g2', 'g4'],
    ] as const)
      s = must(mv(s, who, a, b));
    s = must(mv(s, 'b', 'd8', 'h4'));
    expect(s.phase).toBe('gameover');
    expect(s.reason).toBe('mate');
    expect(s.winner).toBe(1);
    expect(s.seats[1]!.wins).toBe(1);
    expect(s.moves.at(-1)).toBe('Qh4#');
    expect(s.turn).toBeNull();
    expect(viewChess(s, 'a').check).toBe(sq('e1'));
  });
  it('stalemate draws, and nobody scores', () => {
    const s0 = started();
    const s = withFen(s0, '7k/8/5K2/8/8/8/8/6Q1 w - - 0 1');
    const r = must(mv(s, 'a', 'g1', 'g6'));
    expect(r.phase).toBe('gameover');
    expect(r.reason).toBe('stalemate');
    expect(r.winner).toBeNull();
    expect(r.seats.map((x) => x?.wins)).toEqual([0, 0]);
  });
  it('the 50-move rule draws at 100 quiet plies, but a capture or pawn move resets the count', () => {
    const s0 = started();
    const edge = withFen(s0, `4k3/8/8/8/8/8/8/R3K3 w - - ${CHESS_FIFTY_PLIES - 1} 60`);
    const r = must(mv(edge, 'a', 'a1', 'a2'));
    expect(r.reason).toBe('fifty');
    expect(r.winner).toBeNull();
    const reset = withFen(s0, `4k3/8/8/8/8/8/P7/4K3 w - - ${CHESS_FIFTY_PLIES - 1} 60`);
    const ok = must(mv(reset, 'a', 'a2', 'a3'));
    expect(ok.phase).toBe('play');
    expect(ok.pos.half).toBe(0);
    // mate on the 100th ply still wins
    const mate = withFen(s0, `7k/8/6K1/8/8/8/8/R7 w - - ${CHESS_FIFTY_PLIES - 1} 60`);
    const m = must(mv(mate, 'a', 'a1', 'a8'));
    expect(m.reason).toBe('mate');
  });
  it('threefold repetition draws (the same position, side to move and rights three times)', () => {
    let s = started();
    const shuffle: [string, string, string][] = [
      ['a', 'g1', 'f3'],
      ['b', 'g8', 'f6'],
      ['a', 'f3', 'g1'],
      ['b', 'f6', 'g8'],
    ];
    for (let round = 0; round < 2; round++)
      for (const [who, a, b] of shuffle) {
        expect(s.phase).toBe('play');
        s = must(mv(s, who, a, b));
      }
    expect(s.phase).toBe('gameover');
    expect(s.reason).toBe('repeat');
    expect(s.moves).toHaveLength(8);
  });
  it('repetition is not counted across a capture or pawn move, or when the rights differ', () => {
    let s = started();
    for (const [who, a, b] of [
      ['a', 'g1', 'f3'],
      ['b', 'g8', 'f6'],
      ['a', 'f3', 'g1'],
      ['b', 'f6', 'g8'],
      ['a', 'e2', 'e4'],
      ['b', 'e7', 'e5'],
      ['a', 'g1', 'f3'],
      ['b', 'g8', 'f6'],
      ['a', 'f3', 'g1'],
      ['b', 'f6', 'g8'],
    ] as const)
      s = must(mv(s, who, a, b));
    expect(s.phase).toBe('play');
    expect(s.keys.length).toBeLessThan(10);
  });
  it('insufficient material draws the moment it arises', () => {
    const s = withFen(started(), '4k3/8/8/8/8/8/n7/R3K3 w - - 0 1');
    expect(must(mv(s, 'a', 'a1', 'a2')).phase).toBe('play'); // K+R v K can still mate
    const s2 = withFen(started(), '4k3/8/8/8/8/8/n7/1B2K3 w - - 0 1');
    const cap = must(mv(s2, 'a', 'b1', 'a2'));
    expect(cap.phase).toBe('gameover');
    expect(cap.reason).toBe('material');
  });
  it('resigning loses; a draw offer waits for an answer, lapses when the other side moves, and can be accepted', () => {
    const s = started();
    const r = act(s, { t: 'resign', id: 'a' });
    expect(r.winner).toBe(1);
    expect(r.reason).toBe('resign');
    expect(applyChess(r, { t: 'resign', id: 'a' }, ctx())).toMatchObject({ ok: false, code: 'not_playing' });
    const o = act(s, { t: 'offerDraw', id: 'a' });
    expect(o.offer).toBe(0);
    expect(applyChess(o, { t: 'offerDraw', id: 'b' }, ctx())).toMatchObject({ ok: false, code: 'offer_pending' });
    expect(applyChess(o, { t: 'acceptDraw', id: 'a' }, ctx())).toMatchObject({ ok: false, code: 'no_offer' });
    expect(viewChess(o, 'b').offer).toBe(0);
    const lapsed = must(mv(o, 'a', 'e2', 'e4'));
    expect(lapsed.offer).toBeNull();
    const declined = act(o, { t: 'declineDraw', id: 'b' });
    expect(declined.offer).toBeNull();
    const agreed = act(o, { t: 'acceptDraw', id: 'b' });
    expect(agreed.phase).toBe('gameover');
    expect(agreed.reason).toBe('agreed');
    expect(agreed.winner).toBeNull();
  });
  it('colours swap every board and the match goes to the first to the target', () => {
    let s = started(2);
    s = act(s, { t: 'resign', id: 'b' }); // a wins board 1 (a was white)
    expect(s.phase).toBe('gameover');
    expect(s.white).toBe(0); // the board just played still shows its own colours
    s = act(s, { t: 'start', id: 'a' });
    expect(s.white).toBe(1);
    expect(s.turn).toBe(1); // b is white on board 2 and moves first
    expect(viewChess(s, 'b').legal.length).toBe(20);
    expect(viewChess(s, 'a').legal.length).toBe(0);
    s = act(s, { t: 'resign', id: 'b' });
    expect(s.phase).toBe('matchover');
    expect(s.seats[0]!.wins).toBe(2);
    s = act(s, { t: 'start', id: 'a' });
    expect(s.seats.map((x) => x?.wins)).toEqual([0, 0]);
    expect(s.round).toBe(3);
    expect(s.white).toBe(0); // and the swapping goes on across matches
  });
  it('house rules: a change mid-board waits for the board to end', () => {
    const s = started();
    const w = act(s, { t: 'rules', rules: parseChessRules({ target: 3, pieces: 'gk' }) });
    expect(w.rules.target).toBe(2);
    expect(w.next?.pieces).toBe('gk');
    const done = act(w, { t: 'resign', id: 'a' });
    expect(done.rules.pieces).toBe('gk');
    expect(done.next).toBeNull();
    expect(applyChess(s, { t: 'rules', rules: { target: 9 } as never }, ctx())).toMatchObject({
      ok: false,
      code: 'bad_rules',
    });
    expect(parseChessRules({}).pieces).toBe('wb');
  });
  it('timeout plays the first legal move, only when due', () => {
    const s = started();
    expect(applyChess(s, { t: 'timeout' }, { rng: seededRng(1), now: s.deadline! - 1 })).toMatchObject({
      code: 'not_due',
    });
    const r = must(applyChess(s, { t: 'timeout' }, { rng: seededRng(1), now: s.deadline! }));
    expect(r.moves).toHaveLength(1);
    expect(r.turn).toBe(1);
  });
  it('you cannot sit or leave mid-board, and restoring fills fields added later', () => {
    const s = started();
    expect(applyChess(s, { t: 'leave', id: 'a' }, ctx())).toMatchObject({ code: 'in_round' });
    expect(applyChess(s, { t: 'start', id: 'a' }, ctx())).toMatchObject({ code: 'in_round' });
    const old = JSON.parse(JSON.stringify(s)) as Record<string, unknown>;
    old.offer = undefined;
    old.next = undefined;
    const back = restoreChess(old as unknown as ChessState);
    expect(back.offer).toBeNull();
    expect(back.next).toBeNull();
  });
  it('the spectator sees the board but no legal moves; the player on turn gets destination pairs', () => {
    const s = started();
    expect(viewChess(s, null).legal).toEqual([]);
    expect(viewChess(s, 'a').legal).toHaveLength(20);
    expect(viewChess(s, 'a').you).toBe(0);
    expect(viewChess(s, null).you).toBeNull();
    const promo = withFen(s, '4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    expect(viewChess(promo, 'a').legal.filter(([f]) => f === sq('a7'))).toHaveLength(1);
  });
  it('captured pieces are listed in order', () => {
    let s = started();
    for (const [who, a, b] of [
      ['a', 'e2', 'e4'],
      ['b', 'd7', 'd5'],
      ['a', 'e4', 'd5'],
      ['b', 'd8', 'd5'],
    ] as const)
      s = must(mv(s, who, a, b));
    expect(s.caps).toEqual(['p', 'P']);
    expect(s.moves).toEqual(['e4', 'd5', 'exd5', 'Qxd5']);
  });
});

describe('the bot', () => {
  it('plays only legal moves', () => {
    for (const fen of [
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
      '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',
    ]) {
      const p = chessFromFen(fen);
      for (let seed = 1; seed <= 5; seed++) {
        const m = chessBotMove(p, ctx(seed))!;
        expect(chessMoves(p).some((x) => x.from === m.from && x.to === m.to && x.promo === m.promo)).toBe(true);
      }
    }
  });
  it('takes a mate in one, takes a free queen, promotes to a queen, and has no move when mated', () => {
    const mate = chessFromFen('6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1');
    for (let seed = 1; seed <= 5; seed++) {
      const m = chessBotMove(mate, ctx(seed))!;
      expect(chessSan(mate, m)).toBe('Ra8#');
    }
    const queen = chessFromFen('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1');
    for (let seed = 1; seed <= 5; seed++) expect(chessSan(queen, chessBotMove(queen, ctx(seed))!)).toBe('Rxd5');
    const promo = chessFromFen('8/P3k3/8/8/8/8/8/4K3 w - - 0 1');
    expect(chessBotMove(promo, ctx(2))!.promo).toBe('Q');
    expect(chessBotMove(chessFromFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'), ctx())).toBeNull();
  });
  it('does not hang its queen to a one-move capture when a safe move exists', () => {
    const p = chessFromFen('4k3/8/8/3p4/8/8/3Q4/4K3 w - - 0 1');
    for (let seed = 1; seed <= 5; seed++) {
      const m = chessBotMove(p, ctx(seed))!;
      const next = chessMake(p, m);
      const worst = chessMoves(next).some((r) => r.cap === 'Q');
      expect(worst).toBe(false);
    }
  });
  it('answers in well under 300 ms in busy positions', () => {
    for (const fen of [
      'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
      'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8',
      'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1',
    ]) {
      const p = chessFromFen(fen);
      chessBotMove(p, ctx(3)); // warm up
      // the quickest of a few tries: on a busy machine any one of them can be slow
      let best = Number.POSITIVE_INFINITY;
      for (let i = 0; i < 5 && best >= 300; i++) {
        const t0 = performance.now();
        chessBotMove(p, ctx(4 + i));
        best = Math.min(best, performance.now() - t0);
      }
      expect(best).toBeLessThan(300);
    }
  });
  it('acts through the host: a move when it is its turn, an answer to a draw offer, nothing otherwise', () => {
    let s = createChess(parseChessRules({}));
    s = act(s, { t: 'sit', seat: 0, id: 'a', name: 'ก', chips: 0, bot: null });
    s = act(s, { t: 'sit', seat: 1, id: 'bot:easy-1', name: 'ไอ้ด่าง', chips: 0, bot: 'easy' });
    expect(chessBotStep(s, ctx())).toBeNull();
    s = act(s, { t: 'start', id: 'a' });
    expect(chessBotStep(s, ctx())).toBeNull(); // human to move
    s = must(mv(s, 'a', 'e2', 'e4'));
    const a = chessBotStep(s, ctx())!;
    expect(a.t).toBe('move');
    s = act(s, a);
    expect(s.turn).toBe(0);
    s = act(s, { t: 'offerDraw', id: 'a' });
    expect(chessBotStep(s, ctx())).toMatchObject({ t: 'declineDraw', id: 'bot:easy-1' }); // equal position
    const losing = { ...s, pos: chessFromFen('4k3/8/8/8/8/8/8/Q3K3 w - - 0 1') };
    expect(chessBotStep(losing, ctx())).toMatchObject({ t: 'acceptDraw' });
  });
});

describe('the module', () => {
  it('follows the module contract (whole boards of bot against bot, rules change mid-board)', () => {
    const report = checkGameModule(chess, {
      rounds: 3,
      maxSteps: 4000,
      otherRules: parseChessRules({ target: 3, turnSeconds: 90, pieces: 'gk' }),
    });
    expect(report.rounds).toBe(3);
  }, 60_000);
  it('has the identity the registry relies on', () => {
    expect([chess.id, chess.prefix, chess.maxTables, chess.economy]).toEqual(['chess', 'chs', 8, 'points']);
    expect(chess.starter).toBeUndefined();
  });
});
