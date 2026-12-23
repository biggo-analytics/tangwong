/**
 * The หมากรุกไทย (Makruk) position and its move rules. Pure functions on plain data.
 * Squares are 0–63 row by row from the top-left, as in the chess package: a8 = 0, h8 = 7, a1 = 56, h1 = 63.
 * White (ฝ่ายขาว, colour 0) starts at the bottom and moves first.
 *
 * A piece is one letter, uppercase for white and lowercase for black:
 * K ขุน (king) · M เม็ด (one step diagonally) · S โคน (one step diagonally or straight ahead) · N ม้า (knight) ·
 * R เรือ (rook) · P เบี้ย (pawn) · F เบี้ยหงาย (a promoted pawn: moves like เม็ด).
 *
 * The start (docs/design/games/makruk.md): pawns on the third row of each side, and the ขุน and เม็ด on opposite
 * sides for the two players, so each ขุน faces the other side's เม็ด: white K d1 M e1, black M d8 K e8.
 * No castling, no double step, no en passant. A pawn that reaches the sixth row (the other side's pawn row) always
 * turns into a เบี้ยหงาย.
 */
export type MakrukSq = '' | 'K' | 'M' | 'S' | 'N' | 'R' | 'P' | 'F' | 'k' | 'm' | 's' | 'n' | 'r' | 'p' | 'f';
export type MakrukColor = 0 | 1; // 0 white, 1 black
export type MakrukKind = 'K' | 'M' | 'S' | 'N' | 'R' | 'P' | 'F';

export interface MakrukPosition {
  board: MakrukSq[];
  /** The colour to move. */
  side: MakrukColor;
}

export interface MakrukMove {
  from: number;
  to: number;
  /** The piece that moves (as on the board). */
  piece: MakrukSq;
  /** The piece taken ('' if none). */
  cap: MakrukSq;
  /** A pawn reaching its sixth row: it becomes a เบี้ยหงาย. */
  promo: boolean;
}

export const MAKRUK_START_FEN = 'rnsmksnr/8/pppppppp/8/8/PPPPPPPP/8/RNSKMSNR w';

export const makrukColorOf = (p: MakrukSq): MakrukColor | null => (p === '' ? null : p === p.toUpperCase() ? 0 : 1);
export const makrukKindOf = (p: MakrukSq): MakrukKind => p.toUpperCase() as MakrukKind;
const row = (i: number) => i >> 3;
const col = (i: number) => i & 7;
const own = (color: MakrukColor, k: MakrukKind): MakrukSq => (color === 0 ? k : (k.toLowerCase() as MakrukSq));
/** The row a pawn of this colour turns over on (white: the sixth row from its side = row index 2). */
export const makrukPromoRow = (color: MakrukColor): number => (color === 0 ? 2 : 5);

export const makrukSquareName = (i: number): string => `${'abcdefgh'[col(i)]}${8 - row(i)}`;
export const makrukSquareOf = (name: string): number => 'abcdefgh'.indexOf(name[0]!) + (8 - Number(name[1])) * 8;

const LETTERS = 'KMSNRPFkmsnrpf';
export function makrukFromFen(fen: string): MakrukPosition {
  const [pieces = '', side = 'w'] = fen.trim().split(/\s+/);
  const board: MakrukSq[] = [];
  for (const ch of pieces) {
    if (ch === '/') continue;
    if (ch >= '1' && ch <= '8') for (let i = 0; i < Number(ch); i++) board.push('');
    else if (LETTERS.includes(ch)) board.push(ch as MakrukSq);
    else throw new Error(`bad FEN piece ${ch}: ${fen}`);
  }
  if (board.length !== 64) throw new Error(`bad FEN: ${fen}`);
  return { board, side: side === 'b' ? 1 : 0 };
}

export function makrukToFen(p: MakrukPosition): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let s = '';
    let n = 0;
    for (let c = 0; c < 8; c++) {
      const v = p.board[r * 8 + c]!;
      if (!v) n++;
      else {
        if (n) s += n;
        n = 0;
        s += v;
      }
    }
    rows.push(s + (n || ''));
  }
  return `${rows.join('/')} ${p.side ? 'b' : 'w'}`;
}

export const makrukStart = (): MakrukPosition => makrukFromFen(MAKRUK_START_FEN);

type Steps = readonly (readonly [number, number])[];
const KNIGHT: Steps = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
];
const DIAG: Steps = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];
const ORTHO: Steps = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];
const KING: Steps = [...DIAG, ...ORTHO];
/** The one-step moves of a piece kind for a colour (the โคน also steps straight ahead; ahead is up for white). */
function stepsOf(k: MakrukKind, color: MakrukColor): Steps {
  if (k === 'K') return KING;
  if (k === 'M' || k === 'F') return DIAG;
  if (k === 'S') return [...DIAG, [color === 0 ? -1 : 1, 0]];
  return KNIGHT;
}

/** Is `sq` attacked by any piece of colour `by`? */
export function makrukAttacked(board: readonly MakrukSq[], sq: number, by: MakrukColor): boolean {
  const r = row(sq);
  const c = col(sq);
  const at = (dr: number, dc: number) => {
    const rr = r + dr;
    const cc = c + dc;
    return rr >= 0 && rr < 8 && cc >= 0 && cc < 8 ? board[rr * 8 + cc]! : '';
  };
  const ahead = by === 0 ? -1 : 1; // the direction `by` moves forward
  // a pawn or a โคน attacks from one row behind the square (seen from its own side); the โคน also from straight behind
  for (const dc of [-1, 1]) if (at(-ahead, dc) === own(by, 'P')) return true;
  if (at(-ahead, 0) === own(by, 'S')) return true;
  for (const [dr, dc] of DIAG) {
    const p = at(dr, dc);
    if (p === own(by, 'M') || p === own(by, 'F') || p === own(by, 'S') || p === own(by, 'K')) return true;
  }
  for (const [dr, dc] of ORTHO) if (at(dr, dc) === own(by, 'K')) return true;
  for (const [dr, dc] of KNIGHT) if (at(dr, dc) === own(by, 'N')) return true;
  const rook = own(by, 'R');
  for (const [dr, dc] of ORTHO) {
    let rr = r + dr;
    let cc = c + dc;
    while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
      const p = board[rr * 8 + cc]!;
      if (p) {
        if (p === rook) return true;
        break;
      }
      rr += dr;
      cc += dc;
    }
  }
  return false;
}

export const makrukKingSquare = (board: readonly MakrukSq[], color: MakrukColor): number =>
  board.indexOf(color === 0 ? 'K' : 'k');

/** Is the side to move in check? */
export const makrukInCheck = (p: MakrukPosition): boolean => {
  const k = makrukKingSquare(p.board, p.side);
  return k >= 0 && makrukAttacked(p.board, k, p.side === 0 ? 1 : 0);
};

/** Moves that follow the piece rules but may leave the own ขุน in check. */
function pseudoMoves(p: MakrukPosition): MakrukMove[] {
  const out: MakrukMove[] = [];
  const { board, side } = p;
  const foe: MakrukColor = side === 0 ? 1 : 0;
  const push = (from: number, to: number, piece: MakrukSq, cap: MakrukSq, promo = false) =>
    out.push({ from, to, piece, cap, promo });
  for (let from = 0; from < 64; from++) {
    const piece = board[from]!;
    if (!piece || makrukColorOf(piece) !== side) continue;
    const r = row(from);
    const c = col(from);
    const k = makrukKindOf(piece);
    if (k === 'P') {
      const dir = side === 0 ? -1 : 1;
      const rr = r + dir;
      if (rr < 0 || rr > 7) continue; // cannot happen: a pawn turns over long before the edge
      // the sixth row or beyond (a set-up position may hold a pawn past it)
      const promo = side === 0 ? rr <= makrukPromoRow(0) : rr >= makrukPromoRow(1);
      if (!board[rr * 8 + c]) push(from, rr * 8 + c, piece, '', promo);
      for (const dc of [-1, 1]) {
        const cc = c + dc;
        if (cc < 0 || cc > 7) continue;
        const t = board[rr * 8 + cc]!;
        if (t && makrukColorOf(t) === foe) push(from, rr * 8 + cc, piece, t, promo);
      }
    } else if (k === 'R') {
      for (const [dr, dc] of ORTHO) {
        let rr = r + dr;
        let cc = c + dc;
        while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
          const t = board[rr * 8 + cc]!;
          if (!t) push(from, rr * 8 + cc, piece, '');
          else {
            if (makrukColorOf(t) === foe) push(from, rr * 8 + cc, piece, t);
            break;
          }
          rr += dr;
          cc += dc;
        }
      }
    } else {
      for (const [dr, dc] of stepsOf(k, side)) {
        const rr = r + dr;
        const cc = c + dc;
        if (rr < 0 || rr > 7 || cc < 0 || cc > 7) continue;
        const t = board[rr * 8 + cc]!;
        if (!t || makrukColorOf(t) === foe) push(from, rr * 8 + cc, piece, t);
      }
    }
  }
  return out;
}

/** The position after a move (the move is assumed to be at least pseudo-legal). */
export function makrukMake(p: MakrukPosition, m: MakrukMove): MakrukPosition {
  const board = p.board.slice();
  board[m.from] = '';
  board[m.to] = m.promo ? own(p.side, 'F') : m.piece;
  return { board, side: p.side === 0 ? 1 : 0 };
}

/** Every legal move for the side to move. */
export function makrukMoves(p: MakrukPosition): MakrukMove[] {
  const mover = p.side;
  const foe: MakrukColor = mover === 0 ? 1 : 0;
  return pseudoMoves(p).filter((m) => {
    const next = makrukMake(p, m);
    const k = makrukKingSquare(next.board, mover);
    return k < 0 || !makrukAttacked(next.board, k, foe);
  });
}

/** Count the leaf positions `depth` plies down (the standard move generator test). */
export function makrukPerft(p: MakrukPosition, depth: number): number {
  if (depth === 0) return 1;
  const moves = makrukMoves(p);
  if (depth === 1) return moves.length;
  let n = 0;
  for (const m of moves) n += makrukPerft(makrukMake(p, m), depth - 1);
  return n;
}

/** Pawns not yet turned over (เบี้ยคว่ำ) of either side: while any is left, no counting can start. */
export const makrukHasPawns = (board: readonly MakrukSq[]): boolean => board.some((v) => v === 'P' || v === 'p');

/** Pieces of a colour, the ขุน included. */
export const makrukPieceCount = (board: readonly MakrukSq[], color: MakrukColor): number =>
  board.reduce((n, v) => (v && makrukColorOf(v) === color ? n + 1 : n), 0);

/** Material in centipawns, the ขุน not counted (used to tell which side is behind, and by the bot). */
export const MAKRUK_VALUE: Record<MakrukKind, number> = { P: 100, F: 160, M: 160, S: 260, N: 320, R: 500, K: 0 };
export const makrukMaterial = (board: readonly MakrukSq[], color: MakrukColor): number =>
  board.reduce((n, v) => (v && makrukColorOf(v) === color ? n + MAKRUK_VALUE[makrukKindOf(v)] : n), 0);

/**
 * The limit of the pieces' honour count (นับศักดิ์หมาก) against a lone ขุน, by the strongest pieces the other side
 * (`strong`) has, highest honour first: two เรือ 8, one เรือ 16, two โคน 22, one โคน 44, two ม้า 32, one ม้า 64,
 * otherwise (เม็ด and เบี้ยหงาย only) 64. One โคน with two ม้า counts 44: the โคน ranks above the ม้า
 * (Thai Wikipedia; PyChess and Fairy-Stockfish take the smaller 32 there, see docs/design/games/makruk.md).
 */
export function makrukPieceLimit(board: readonly MakrukSq[], strong: MakrukColor): number {
  const n = (k: MakrukKind) => board.filter((v) => v === own(strong, k)).length;
  const rooks = n('R');
  if (rooks >= 2) return 8;
  if (rooks === 1) return 16;
  const khons = n('S');
  if (khons >= 2) return 22;
  if (khons === 1) return 44;
  const knights = n('N');
  if (knights >= 2) return 32;
  return 64;
}

/** The pieces' honour count starts once no เบี้ยคว่ำ is left and one side is down to its ขุน: that side, or null. */
export function makrukLoneKing(board: readonly MakrukSq[]): MakrukColor | null {
  if (makrukHasPawns(board)) return null;
  const w = makrukPieceCount(board, 0);
  const b = makrukPieceCount(board, 1);
  if (w === 1 && b > 1) return 0;
  if (b === 1 && w > 1) return 1;
  return null;
}

/** Only the two ขุน are left: nobody can ever mate. */
export const makrukBareKings = (board: readonly MakrukSq[]): boolean =>
  board.every((v) => !v || v === 'K' || v === 'k');

/** The key a position is counted by for threefold repetition: the pieces and the side to move. */
export const makrukKey = (p: MakrukPosition): string => `${p.board.map((v) => v || '.').join('')} ${p.side}`;

/** Short algebraic notation of a legal move: Nc3, Sxd4, e6=F (a pawn turning over), Rd8+, Fe7#. */
export function makrukSan(
  p: MakrukPosition,
  m: MakrukMove,
  legal: readonly MakrukMove[] = makrukMoves(p),
  replies?: readonly MakrukMove[],
): string {
  const next = makrukMake(p, m);
  const check = makrukInCheck(next);
  const mate = check && (replies ?? makrukMoves(next)).length === 0;
  const suffix = mate ? '#' : check ? '+' : '';
  const k = makrukKindOf(m.piece);
  const to = makrukSquareName(m.to);
  if (k === 'P') return `${m.cap ? `${'abcdefgh'[col(m.from)]}x` : ''}${to}${m.promo ? '=F' : ''}${suffix}`;
  const twins = legal.filter((o) => o.piece === m.piece && o.to === m.to && o.from !== m.from);
  let dis = '';
  if (twins.length) {
    const sameFile = twins.some((o) => col(o.from) === col(m.from));
    const sameRank = twins.some((o) => row(o.from) === row(m.from));
    dis = !sameFile ? 'abcdefgh'[col(m.from)]! : !sameRank ? String(8 - row(m.from)) : makrukSquareName(m.from);
  }
  return `${k}${dis}${m.cap ? 'x' : ''}${to}${suffix}`;
}
