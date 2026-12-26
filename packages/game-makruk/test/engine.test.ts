import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  MAKRUK_START_FEN,
  type MakrukMove,
  makrukAttacked,
  makrukBareKings,
  makrukFromFen,
  makrukHasPawns,
  makrukInCheck,
  makrukLoneKing,
  makrukMake,
  makrukMaterial,
  makrukMoves,
  makrukPerft,
  makrukPieceCount,
  makrukPieceLimit,
  makrukSan,
  makrukSquareName,
  makrukSquareOf,
  makrukStart,
  makrukToFen,
} from '../src/index';

const sq = makrukSquareOf;
const movesOf = (fen: string) => makrukMoves(makrukFromFen(fen));
const tos = (ms: MakrukMove[], from: string) =>
  ms
    .filter((m) => m.from === sq(from))
    .map((m) => makrukSquareName(m.to))
    .sort();
const sansOf = (fen: string) => {
  const p = makrukFromFen(fen);
  return makrukMoves(p).map((m) => makrukSan(p, m));
};

describe('the start position', () => {
  it('pawns on each side’s third row; ขุน and เม็ด on opposite sides, so each ขุน faces the other side’s เม็ด', () => {
    const p = makrukStart();
    const at = (n: string) => p.board[sq(n)];
    expect(['a1', 'b1', 'c1', 'd1', 'e1', 'f1', 'g1', 'h1'].map(at).join('')).toBe('RNSKMSNR');
    expect(['a8', 'b8', 'c8', 'd8', 'e8', 'f8', 'g8', 'h8'].map(at).join('')).toBe('rnsmksnr');
    // white ขุน d1 faces the black เม็ด d8; the black ขุน e8 faces the white เม็ด e1
    expect([at('d1'), at('d8'), at('e1'), at('e8')]).toEqual(['K', 'm', 'M', 'k']);
    for (const f of 'abcdefgh') {
      expect(at(`${f}3`)).toBe('P');
      expect(at(`${f}6`)).toBe('p');
      expect([at(`${f}2`), at(`${f}4`), at(`${f}5`), at(`${f}7`)]).toEqual(['', '', '', '']);
    }
    expect(p.side).toBe(0);
    expect(makrukToFen(p)).toBe(MAKRUK_START_FEN);
  });
});

describe('perft: the move generator counts exactly the legal positions', () => {
  it('from the start: 23, 529, 12 012, 273 026 (the numbers in Fairy-Stockfish’s own perft tests)', () => {
    const p = makrukStart();
    expect([1, 2, 3, 4].map((d) => makrukPerft(p, d))).toEqual([23, 529, 12_012, 273_026]);
  });
  it('the 23 first moves by hand: 8 pawns, 4 ม้า (d2 e2 only), the โคน and เม็ด step into the second row, the ขุน too', () => {
    const ms = makrukMoves(makrukStart());
    expect(ms.filter((m) => m.piece === 'P')).toHaveLength(8);
    expect(tos(ms, 'b1')).toEqual(['d2']);
    expect(tos(ms, 'g1')).toEqual(['e2']);
    expect(tos(ms, 'c1')).toEqual(['b2', 'c2', 'd2']);
    expect(tos(ms, 'f1')).toEqual(['e2', 'f2', 'g2']);
    expect(tos(ms, 'e1')).toEqual(['d2', 'f2']); // the เม็ด: diagonals only
    expect(tos(ms, 'd1')).toEqual(['c2', 'd2', 'e2']); // the ขุน
    expect(tos(ms, 'a1')).toEqual(['a2']);
    expect(tos(ms, 'h1')).toEqual(['h2']);
    expect(ms).toHaveLength(8 + 2 + 3 + 3 + 2 + 3 + 1 + 1);
  });
  it('FEN round-trips, with เบี้ยหงาย and the side to move', () => {
    for (const fen of [MAKRUK_START_FEN, '4k3/8/2F5/8/8/5f2/8/4K3 b', 'r3k3/8/8/8/8/8/8/R3K2N b'])
      expect(makrukToFen(makrukFromFen(fen))).toBe(fen);
    expect(() => makrukFromFen('8/8/8 w')).toThrow();
    expect(() => makrukFromFen('rnbqkbnr/8/8/8/8/8/8/8 w')).toThrow(); // b and q are chess pieces
  });
});

describe('piece moves', () => {
  it('the ขุน steps one square any way, but never onto an attacked square', () => {
    expect(tos(movesOf('7k/8/8/8/3K4/8/8/8 w'), 'd4')).toEqual(['c3', 'c4', 'c5', 'd3', 'd5', 'e3', 'e4', 'e5']);
    // the black rook holds the whole 5th row
    expect(tos(movesOf('7k/8/8/r7/3K4/8/8/8 w'), 'd4')).toEqual(['c3', 'c4', 'd3', 'e3', 'e4']);
  });
  it('the เม็ด and the เบี้ยหงาย step one square diagonally, either colour', () => {
    expect(tos(movesOf('7k/8/8/8/3M4/8/8/K7 w'), 'd4')).toEqual(['c3', 'c5', 'e3', 'e5']);
    expect(tos(movesOf('7k/8/8/8/3F4/8/8/K7 w'), 'd4')).toEqual(['c3', 'c5', 'e3', 'e5']);
    expect(tos(movesOf('7k/8/8/8/3f4/8/8/K7 b'), 'd4')).toEqual(['c3', 'c5', 'e3', 'e5']);
  });
  it('the โคน steps diagonally or straight ahead; ahead is up for white and down for black', () => {
    expect(tos(movesOf('7k/8/8/8/3S4/8/8/K7 w'), 'd4')).toEqual(['c3', 'c5', 'd5', 'e3', 'e5']);
    expect(tos(movesOf('7k/8/8/8/3s4/8/8/K7 b'), 'd4')).toEqual(['c3', 'c5', 'd3', 'e3', 'e5']);
  });
  it('the ม้า jumps like a knight, over anything in between', () => {
    expect(tos(movesOf('7k/8/8/8/3N4/8/8/K7 w'), 'd4')).toEqual(['b3', 'b5', 'c2', 'c6', 'e2', 'e6', 'f3', 'f5']);
    expect(tos(movesOf('7k/8/8/8/8/PPP5/1N6/K7 w'), 'b2')).toEqual(['a4', 'c4', 'd1', 'd3']);
  });
  it('the เรือ slides along rows and columns and stops at the first piece (taking it if it is the other side’s)', () => {
    expect(tos(movesOf('7k/8/3p4/8/1P1R4/8/8/K7 w'), 'd4')).toEqual([
      'c4',
      'd1',
      'd2',
      'd3',
      'd5',
      'd6',
      'e4',
      'f4',
      'g4',
      'h4',
    ]);
  });
  it('the เบี้ย steps one square straight ahead (never two), and takes one square diagonally ahead', () => {
    expect(tos(movesOf('7k/8/8/8/8/4P3/8/K7 w'), 'e3')).toEqual(['e4']);
    expect(tos(movesOf('7k/8/8/8/4n3/4P3/8/K7 w'), 'e3')).toEqual([]); // blocked
    expect(tos(movesOf('7k/8/8/8/3nn3/4P3/8/K7 w'), 'e3')).toEqual(['d4']); // takes, never straight
    expect(tos(movesOf('7k/8/4p3/8/8/8/8/K7 b'), 'e6')).toEqual(['e5']);
    expect(tos(movesOf('7k/8/4p3/3N1N2/8/8/8/K7 b'), 'e6')).toEqual(['d5', 'e5', 'f5']);
  });
  it('a เบี้ย on its sixth row turns over into a เบี้ยหงาย, also when it takes; black turns over on the third row', () => {
    const w = makrukFromFen('7k/8/1r6/P7/8/8/8/K7 w');
    const steps = makrukMoves(w).filter((m) => m.from === sq('a5'));
    expect(steps.map((m) => [makrukSquareName(m.to), m.promo])).toEqual([
      ['a6', true],
      ['b6', true],
    ]);
    expect(makrukMake(w, steps[0]!).board[sq('a6')]).toBe('F');
    expect(makrukMake(w, steps[1]!).board[sq('b6')]).toBe('F');
    // a white pawn on the 4th row is not there yet
    expect(makrukMoves(makrukFromFen('7k/8/8/8/P7/8/8/K7 w')).find((m) => m.from === sq('a4'))?.promo).toBe(false);
    const b = makrukFromFen('7k/8/8/8/p7/8/8/K7 b');
    const m = makrukMoves(b).find((x) => x.from === sq('a4'))!;
    expect(m.promo).toBe(true);
    expect(makrukMake(b, m).board[sq('a3')]).toBe('f');
  });
  it('there is no castling, no double step and no en passant', () => {
    const p = makrukFromFen('r3k2r/8/8/8/8/8/8/R2K3R w');
    expect(tos(makrukMoves(p), 'd1')).toEqual(['c1', 'c2', 'd2', 'e1', 'e2']);
    // a pawn next to one that just stepped cannot take it in passing: only straight ahead and diagonal captures exist
    expect(tos(movesOf('7k/8/8/3Pp3/8/8/8/K7 w'), 'd5')).toEqual(['d6']);
  });
});

describe('attacks, check, pins, mate and stalemate', () => {
  it('a โคน attacks the squares it can step to: ahead and the four diagonals, not sideways or straight back', () => {
    const b = makrukFromFen('7k/8/8/8/4S3/8/8/K7 w').board;
    const hit = (n: string) => makrukAttacked(b, sq(n), 0);
    expect(['e5', 'd5', 'f5', 'd3', 'f3'].map(hit)).toEqual([true, true, true, true, true]);
    expect(['e3', 'd4', 'f4', 'e6'].map(hit)).toEqual([false, false, false, false]);
    const k = makrukFromFen('7k/8/8/8/4s3/8/8/K7 b').board;
    expect(makrukAttacked(k, sq('e3'), 1)).toBe(true);
    expect(makrukAttacked(k, sq('e5'), 1)).toBe(false);
  });
  it('a pawn attacks diagonally forward only; a rook’s line stops at the first piece', () => {
    const b = makrukFromFen('7k/8/8/8/8/4P3/8/r1N4K w').board;
    expect(makrukAttacked(b, sq('d4'), 0)).toBe(true);
    expect(makrukAttacked(b, sq('e4'), 0)).toBe(false);
    expect(makrukAttacked(b, sq('d2'), 0)).toBe(false);
    expect(makrukAttacked(b, sq('b1'), 1)).toBe(true);
    expect(makrukAttacked(b, sq('h1'), 1)).toBe(false); // the ม้า on c1 is in the way
  });
  it('a ขุน in check must get out of it; a pinned piece only moves along the pin', () => {
    const p = makrukFromFen('3r3k/8/8/8/8/8/3R4/3K4 w');
    expect(makrukInCheck(p)).toBe(false);
    expect(tos(makrukMoves(p), 'd2')).toEqual(['d3', 'd4', 'd5', 'd6', 'd7', 'd8']);
    const checked = makrukFromFen('3r3k/8/8/8/8/8/8/3K3N w');
    expect(makrukInCheck(checked)).toBe(true);
    // the ม้า cannot help; the ขุน steps off the column
    expect(makrukMoves(checked).every((m) => m.from === sq('d1'))).toBe(true);
    expect(tos(makrukMoves(checked), 'd1')).toEqual(['c1', 'c2', 'e1', 'e2']);
  });
  it('mate: checked with nowhere to go; stalemate: no move and not in check', () => {
    const mate = makrukMake(
      makrukFromFen('k7/8/1K6/8/8/8/8/7R w'),
      makrukMoves(makrukFromFen('k7/8/1K6/8/8/8/8/7R w')).find((m) => m.to === sq('h8'))!,
    );
    expect(makrukInCheck(mate)).toBe(true);
    expect(makrukMoves(mate)).toHaveLength(0);
    const stale = makrukFromFen('k7/2M5/1K6/8/8/8/8/8 b');
    expect(makrukInCheck(stale)).toBe(false);
    expect(makrukMoves(stale)).toHaveLength(0);
  });
});

describe('counting helpers', () => {
  const limit = (fen: string, strong: 0 | 1 = 0) => makrukPieceLimit(makrukFromFen(fen).board, strong);
  it('the pieces’ honour limits: two เรือ 8, one 16, two โคน 22, one 44, two ม้า 32, one 64, เม็ด only 64', () => {
    expect(limit('4k3/8/8/8/8/8/8/R2K3R w')).toBe(8);
    expect(limit('4k3/8/8/8/8/8/8/R2KS3 w')).toBe(16);
    expect(limit('4k3/8/8/8/8/8/8/2SKS3 w')).toBe(22);
    expect(limit('4k3/8/8/8/8/8/8/3KS3 w')).toBe(44);
    expect(limit('4k3/8/8/8/8/8/8/1N1K2N1 w')).toBe(32);
    expect(limit('4k3/8/8/8/8/8/8/1N1K4 w')).toBe(64);
    expect(limit('4k3/8/8/8/8/2F5/8/3KM3 w')).toBe(64);
    expect(limit('4K3/8/8/8/8/8/8/r2k3r b', 1)).toBe(8);
  });
  it('the highest honour goes first: a เรือ with anything is 16, a โคน with two ม้า is 44 (not 32)', () => {
    expect(limit('4k3/8/8/8/8/8/8/RNSK1SN1 w')).toBe(16);
    expect(limit('4k3/8/8/8/8/8/8/1NSK2N1 w')).toBe(44);
    expect(limit('4k3/8/8/8/8/8/FF6/1N1K2N1 w')).toBe(32);
  });
  it('who is a lone ขุน (only once no เบี้ยคว่ำ is left), bare kings, pawns, pieces and material', () => {
    expect(makrukLoneKing(makrukFromFen('4k3/8/8/8/8/8/8/R2K4 w').board)).toBe(1);
    expect(makrukLoneKing(makrukFromFen('4k2r/8/8/8/8/8/8/3K4 w').board)).toBe(0);
    expect(makrukLoneKing(makrukFromFen('4k3/8/8/8/8/P7/8/R2K4 w').board)).toBeNull(); // a เบี้ยคว่ำ is left
    expect(makrukLoneKing(makrukFromFen('4k3/8/8/8/8/F7/8/R2K4 w').board)).toBe(1); // a เบี้ยหงาย does not count
    expect(makrukLoneKing(makrukFromFen('4k3/8/8/8/8/8/8/3K4 w').board)).toBeNull();
    expect(makrukLoneKing(makrukFromFen('4k2r/8/8/8/8/8/8/R2K4 w').board)).toBeNull();
    expect(makrukBareKings(makrukFromFen('4k3/8/8/8/8/8/8/3K4 w').board)).toBe(true);
    expect(makrukBareKings(makrukFromFen('4k3/8/8/8/8/8/8/3KF3 w').board)).toBe(false);
    expect(makrukHasPawns(makrukStart().board)).toBe(true);
    expect(makrukPieceCount(makrukStart().board, 0)).toBe(16);
    expect(makrukMaterial(makrukFromFen('4k3/8/8/8/8/8/8/RNSKMF2 w').board, 0)).toBe(500 + 320 + 260 + 160 + 160);
  });
});

describe('notation', () => {
  it('names the piece by letter (pawns have none), x for a take, =F for a pawn turning over, + check, # mate', () => {
    expect(makrukSan(makrukStart(), makrukMoves(makrukStart()).find((m) => m.from === sq('b1'))!)).toBe('Nd2');
    expect(sansOf('7k/8/1r6/P7/8/8/8/K7 w')).toEqual(expect.arrayContaining(['a6=F', 'axb6=F']));
    expect(sansOf('4k3/8/8/8/8/8/8/3RK3 w')).toContain('Rd8+');
    expect(sansOf('k7/8/1K6/8/8/8/8/7R w')).toContain('Rh8#');
    expect(sansOf('4k3/8/8/8/8/2F5/8/4K3 w')).toContain('Fd4');
    expect(sansOf('4k3/8/8/3r4/8/8/8/3RK3 w')).toContain('Rxd5');
  });
  it('tells two pieces apart by file, then by rank', () => {
    expect(sansOf('4k3/8/8/8/8/8/8/R6R w')).toEqual(expect.arrayContaining(['Rad1', 'Rhd1']));
    expect(sansOf('4k3/8/8/R7/8/8/8/R3K3 w')).toEqual(expect.arrayContaining(['R1a3', 'R5a3']));
    expect(sansOf('4k3/8/8/8/8/8/1M1M4/4K3 w')).toEqual(expect.arrayContaining(['Mbc3', 'Mdc3']));
  });
});

describe('random games (property)', () => {
  it('every reachable position keeps one ขุน a side, never leaves the mover in check, and round-trips through FEN', async () => {
    await fc.assert(
      fc.property(fc.array(fc.nat(), { minLength: 1, maxLength: 120 }), (picks) => {
        let p = makrukStart();
        for (const pick of picks) {
          const ms = makrukMoves(p);
          if (!ms.length) break;
          const m = ms[pick % ms.length]!;
          const next = makrukMake(p, m);
          expect(next.board.filter((c) => c === 'K')).toHaveLength(1);
          expect(next.board.filter((c) => c === 'k')).toHaveLength(1);
          // the side that just moved is never left in check
          expect(makrukInCheck({ board: next.board, side: p.side })).toBe(false);
          // no เบี้ยคว่ำ ever stands on its own sixth row or beyond
          expect(next.board.slice(0, 24).includes('P')).toBe(false);
          expect(next.board.slice(40).includes('p')).toBe(false);
          expect(makrukToFen(makrukFromFen(makrukToFen(next)))).toBe(makrukToFen(next));
          p = next;
        }
      }),
      { numRuns: 60, seed: 7 },
    );
  });
});
