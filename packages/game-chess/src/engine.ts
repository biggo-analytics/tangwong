/**
 * The chess position and its rules (FIDE): move generation, check, castling, en passant, promotion, the draws.
 * Pure functions on plain data. Squares are 0–63 row by row from the top-left, so a8 = 0, h8 = 7, a1 = 56, h1 = 63.
 * A piece is its FEN letter: uppercase for white, lowercase for black, '' for an empty square.
 */
export type ChessSq = '' | 'P' | 'N' | 'B' | 'R' | 'Q' | 'K' | 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type ChessColor = 0 | 1; // 0 white, 1 black
export type ChessPromo = 'Q' | 'R' | 'B' | 'N';

export interface ChessPosition {
  board: ChessSq[];
  /** The colour to move. */
  side: ChessColor;
  /** Castling rights as FEN letters: any of K Q k q, in that order ('' when none). */
  castle: string;
  /** The square a pawn just passed over with a double step (the en passant target), or -1. */
  ep: number;
  /** Plies since the last capture or pawn move. */
  half: number;
  /** Move number, from 1, +1 after black moves. */
  full: number;
}

export type ChessMoveKind = 'move' | 'double' | 'ep' | 'castleK' | 'castleQ' | 'promo';
export interface ChessMove {
  from: number;
  to: number;
  /** The piece that moves (as on the board). */
  piece: ChessSq;
  /** The piece taken ('' if none; for en passant the pawn that is removed). */
  cap: ChessSq;
  kind: ChessMoveKind;
  promo?: ChessPromo;
}

export const CHESS_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const PROMOS: readonly ChessPromo[] = ['Q', 'R', 'B', 'N'];

export const chessColorOf = (p: ChessSq): ChessColor | null => (p === '' ? null : p === p.toUpperCase() ? 0 : 1);
const kind = (p: ChessSq) => p.toUpperCase();
const row = (i: number) => i >> 3;
const col = (i: number) => i & 7;

export const squareName = (i: number): string => `${'abcdefgh'[col(i)]}${8 - row(i)}`;
export const squareOf = (name: string): number => 'abcdefgh'.indexOf(name[0]!) + (8 - Number(name[1])) * 8;

export function chessFromFen(fen: string): ChessPosition {
  const [pieces = '', side = 'w', castle = '-', ep = '-', half = '0', full = '1'] = fen.trim().split(/\s+/);
  const board: ChessSq[] = [];
  for (const ch of pieces) {
    if (ch === '/') continue;
    if (ch >= '1' && ch <= '8') for (let i = 0; i < Number(ch); i++) board.push('');
    else board.push(ch as ChessSq);
  }
  if (board.length !== 64) throw new Error(`bad FEN: ${fen}`);
  return {
    board,
    side: side === 'b' ? 1 : 0,
    castle: castle === '-' ? '' : castle,
    ep: ep === '-' ? -1 : squareOf(ep),
    half: Number(half),
    full: Number(full),
  };
}

export function chessToFen(p: ChessPosition): string {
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
  return `${rows.join('/')} ${p.side ? 'b' : 'w'} ${p.castle || '-'} ${p.ep < 0 ? '-' : squareName(p.ep)} ${p.half} ${p.full}`;
}

export const chessStart = (): ChessPosition => chessFromFen(CHESS_START_FEN);

const KNIGHT = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
] as const;
const KING = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
] as const;
const DIAG = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
] as const;
const ORTHO = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;

/** Is `sq` attacked by any piece of colour `by`? */
export function chessAttacked(board: readonly ChessSq[], sq: number, by: ChessColor): boolean {
  const r = row(sq);
  const c = col(sq);
  const own = (p: ChessSq, k: string) => p === (by === 0 ? k : k.toLowerCase());
  // pawns attack diagonally forward: a white pawn on row r+1 attacks row r
  const pr = by === 0 ? r + 1 : r - 1;
  if (pr >= 0 && pr < 8)
    for (const dc of [-1, 1]) {
      const pc = c + dc;
      if (pc >= 0 && pc < 8 && own(board[pr * 8 + pc]!, 'P')) return true;
    }
  for (const [dr, dc] of KNIGHT) {
    const rr = r + dr;
    const cc = c + dc;
    if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && own(board[rr * 8 + cc]!, 'N')) return true;
  }
  for (const [dr, dc] of KING) {
    const rr = r + dr;
    const cc = c + dc;
    if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && own(board[rr * 8 + cc]!, 'K')) return true;
  }
  const slide = (dirs: readonly (readonly [number, number])[], a: string, b: string) => {
    for (const [dr, dc] of dirs) {
      let rr = r + dr;
      let cc = c + dc;
      while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
        const p = board[rr * 8 + cc]!;
        if (p) {
          if (own(p, a) || own(p, b)) return true;
          break;
        }
        rr += dr;
        cc += dc;
      }
    }
    return false;
  };
  return slide(DIAG, 'B', 'Q') || slide(ORTHO, 'R', 'Q');
}

export const chessKingSquare = (board: readonly ChessSq[], color: ChessColor): number =>
  board.indexOf(color === 0 ? 'K' : 'k');

/** Is the side to move in check? */
export const chessInCheck = (p: ChessPosition): boolean => {
  const k = chessKingSquare(p.board, p.side);
  return k >= 0 && chessAttacked(p.board, k, p.side === 0 ? 1 : 0);
};

/** Moves that follow the piece rules but may leave the own king in check. */
function pseudoMoves(p: ChessPosition): ChessMove[] {
  const out: ChessMove[] = [];
  const { board, side } = p;
  const foe = side === 0 ? 1 : 0;
  const push = (from: number, to: number, piece: ChessSq, cap: ChessSq, k: ChessMoveKind = 'move') =>
    out.push({ from, to, piece, cap, kind: k });
  for (let from = 0; from < 64; from++) {
    const piece = board[from]!;
    if (!piece || chessColorOf(piece) !== side) continue;
    const r = row(from);
    const c = col(from);
    const k = kind(piece);
    if (k === 'P') {
      const dir = side === 0 ? -1 : 1;
      const startRow = side === 0 ? 6 : 1;
      const lastRow = side === 0 ? 0 : 7;
      const add = (to: number, cap: ChessSq, kd: ChessMoveKind) => {
        if (row(to) === lastRow) for (const pr of PROMOS) out.push({ from, to, piece, cap, kind: 'promo', promo: pr });
        else push(from, to, piece, cap, kd);
      };
      const one = from + dir * 8;
      if (!board[one]) {
        add(one, '', 'move');
        const two = one + dir * 8;
        if (r === startRow && !board[two]) push(from, two, piece, '', 'double');
      }
      for (const dc of [-1, 1]) {
        const cc = c + dc;
        if (cc < 0 || cc > 7) continue;
        const to = one + dc;
        const t = board[to]!;
        if (t && chessColorOf(t) === foe) add(to, t, 'move');
        else if (to === p.ep && !t) push(from, to, piece, side === 0 ? 'p' : 'P', 'ep');
      }
    } else if (k === 'N' || k === 'K') {
      for (const [dr, dc] of k === 'N' ? KNIGHT : KING) {
        const rr = r + dr;
        const cc = c + dc;
        if (rr < 0 || rr > 7 || cc < 0 || cc > 7) continue;
        const t = board[rr * 8 + cc]!;
        if (!t || chessColorOf(t) === foe) push(from, rr * 8 + cc, piece, t);
      }
      if (k === 'K') castling(p, from, push);
    } else {
      const dirs = k === 'B' ? DIAG : k === 'R' ? ORTHO : [...DIAG, ...ORTHO];
      for (const [dr, dc] of dirs) {
        let rr = r + dr;
        let cc = c + dc;
        while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
          const t = board[rr * 8 + cc]!;
          if (!t) push(from, rr * 8 + cc, piece, '');
          else {
            if (chessColorOf(t) === foe) push(from, rr * 8 + cc, piece, t);
            break;
          }
          rr += dr;
          cc += dc;
        }
      }
    }
  }
  return out;
}

/** Castling: the king and rook have not moved, the squares between are empty, and the king is not in, through or into check. */
function castling(
  p: ChessPosition,
  from: number,
  push: (from: number, to: number, piece: ChessSq, cap: ChessSq, k?: ChessMoveKind) => void,
) {
  const { board, side } = p;
  const home = side === 0 ? 60 : 4;
  if (from !== home) return;
  const foe = side === 0 ? 1 : 0;
  const king = board[from]!;
  const rook = side === 0 ? 'R' : 'r';
  const sideK = side === 0 ? 'K' : 'k';
  const sideQ = side === 0 ? 'Q' : 'q';
  if (p.castle.includes(sideK) && board[home + 3] === rook && !board[home + 1] && !board[home + 2]) {
    if (
      !chessAttacked(board, home, foe) &&
      !chessAttacked(board, home + 1, foe) &&
      !chessAttacked(board, home + 2, foe)
    )
      push(from, home + 2, king, '', 'castleK');
  }
  if (
    p.castle.includes(sideQ) &&
    board[home - 4] === rook &&
    !board[home - 1] &&
    !board[home - 2] &&
    !board[home - 3]
  ) {
    if (
      !chessAttacked(board, home, foe) &&
      !chessAttacked(board, home - 1, foe) &&
      !chessAttacked(board, home - 2, foe)
    )
      push(from, home - 2, king, '', 'castleQ');
  }
}

/** The position after a move (the move is assumed to be at least pseudo-legal). */
export function chessMake(p: ChessPosition, m: ChessMove): ChessPosition {
  const board = p.board.slice();
  board[m.from] = '';
  board[m.to] = m.kind === 'promo' ? (p.side === 0 ? m.promo! : (m.promo!.toLowerCase() as ChessSq)) : m.piece;
  if (m.kind === 'ep') board[m.to + (p.side === 0 ? 8 : -8)] = '';
  if (m.kind === 'castleK') {
    board[m.to + 1] = '';
    board[m.to - 1] = p.side === 0 ? 'R' : 'r';
  } else if (m.kind === 'castleQ') {
    board[m.to - 2] = '';
    board[m.to + 1] = p.side === 0 ? 'R' : 'r';
  }
  let castle = p.castle;
  const drop = (letters: string) => {
    for (const l of letters) castle = castle.replace(l, '');
  };
  const pieceKind = kind(m.piece);
  if (pieceKind === 'K') drop(p.side === 0 ? 'KQ' : 'kq');
  for (const sq of [m.from, m.to]) {
    if (sq === 63) drop('K');
    if (sq === 56) drop('Q');
    if (sq === 7) drop('k');
    if (sq === 0) drop('q');
  }
  return {
    board,
    side: p.side === 0 ? 1 : 0,
    castle,
    ep: m.kind === 'double' ? (m.from + m.to) / 2 : -1,
    half: pieceKind === 'P' || m.cap ? 0 : p.half + 1,
    full: p.side === 1 ? p.full + 1 : p.full,
  };
}

/** Every legal move for the side to move. */
export function chessMoves(p: ChessPosition): ChessMove[] {
  const mover = p.side;
  const foe = mover === 0 ? 1 : 0;
  return pseudoMoves(p).filter((m) => {
    const next = chessMake(p, m);
    const k = chessKingSquare(next.board, mover);
    return k < 0 || !chessAttacked(next.board, k, foe);
  });
}

/** Count the leaf positions `depth` plies down (the standard move generator test). */
export function chessPerft(p: ChessPosition, depth: number): number {
  if (depth === 0) return 1;
  const moves = chessMoves(p);
  if (depth === 1) return moves.length;
  let n = 0;
  for (const m of moves) n += chessPerft(chessMake(p, m), depth - 1);
  return n;
}

export type ChessEnd = 'mate' | 'stalemate' | 'material' | 'fifty' | 'repeat';

/** True when neither side can ever mate: K v K, K+B v K, K+N v K, or only bishops that all stand on one colour of square. */
export function chessInsufficient(board: readonly ChessSq[]): boolean {
  const minors: { k: string; sq: number }[] = [];
  for (let i = 0; i < 64; i++) {
    const v = board[i]!;
    const k = kind(v);
    if (!v || k === 'K') continue;
    if (k === 'N' || k === 'B') minors.push({ k, sq: i });
    else return false; // a pawn, rook or queen can still mate
  }
  if (minors.length <= 1) return true;
  if (minors.every((m) => m.k === 'B')) {
    const shade = (sq: number) => (row(sq) + col(sq)) % 2;
    // all bishops on the same colour of square, and they belong to both sides (K+B v K+B)
    const sameShade = minors.every((m) => shade(m.sq) === shade(minors[0]!.sq));
    const colours = new Set(minors.map((m) => chessColorOf(board[m.sq]!)));
    return sameShade && colours.size === 2;
  }
  return false;
}

/**
 * The key a position is counted by for threefold repetition: pieces, side to move, castling rights and the en passant
 * square only when a pawn can really take there.
 */
export function chessKey(p: ChessPosition, legal?: readonly ChessMove[]): string {
  let ep = '-';
  if (p.ep >= 0 && (legal ?? chessMoves(p)).some((m) => m.kind === 'ep')) ep = String(p.ep);
  return `${p.board.map((v) => v || '.').join('')} ${p.side} ${p.castle} ${ep}`;
}

/** Short algebraic notation of a legal move in position `p` (Nf3, exd5, O-O, e8=Q+, Qh5#). */
export function chessSan(
  p: ChessPosition,
  m: ChessMove,
  legal: readonly ChessMove[] = chessMoves(p),
  replies?: readonly ChessMove[],
): string {
  const next = chessMake(p, m);
  const check = chessInCheck(next);
  const mate = check && (replies ?? chessMoves(next)).length === 0;
  const suffix = mate ? '#' : check ? '+' : '';
  if (m.kind === 'castleK') return `O-O${suffix}`;
  if (m.kind === 'castleQ') return `O-O-O${suffix}`;
  const k = kind(m.piece);
  const to = squareName(m.to);
  const x = m.cap ? 'x' : '';
  if (k === 'P') return `${m.cap ? `${'abcdefgh'[col(m.from)]}x` : ''}${to}${m.promo ? `=${m.promo}` : ''}${suffix}`;
  const twins = legal.filter((o) => o.piece === m.piece && o.to === m.to && o.from !== m.from);
  let dis = '';
  if (twins.length) {
    const sameFile = twins.some((o) => col(o.from) === col(m.from));
    const sameRank = twins.some((o) => row(o.from) === row(m.from));
    dis = !sameFile ? 'abcdefgh'[col(m.from)]! : !sameRank ? String(8 - row(m.from)) : squareName(m.from);
  }
  return `${k}${dis}${x}${to}${suffix}`;
}
