import { accept, type BotStyle, type CoreAction, type GameCtx, type Result, reject } from '@tangwong/game-sdk';
import { type HosRules, hosTurnDeadline, safeHosRules } from './rules';

/**
 * หมากฮอสไทย (Thai checkers). Two seats on an 8x8 board, play on the dark squares.
 * Seat 0 (cream) starts on the bottom two rows and moves up; seat 1 (red) starts on the top two rows and moves down.
 *
 * - Men step one square diagonally forward and capture forward only.
 * - A man reaching the far row becomes a ฮอส (king), and that ends the move.
 * - A ฮอส slides any distance along a diagonal. It captures by jumping exactly one enemy piece and must land on
 *   the square right behind it.
 * - Capturing is compulsory and a capture chain must be finished. Captured pieces leave the board when the move ends,
 *   so they block until then and cannot be jumped twice.
 * - Win: the other side has no pieces or no legal move. Draw: 30 plies with no capture and no man move.
 *
 * A move is sent as the whole path of squares (`[from, land, land …]`), so a chain is one action.
 */
export type Piece = 0 | 1 | 2 | 3 | 4; // empty, cream man, red man, cream king, red king
export type HosPhase = 'waiting' | 'play' | 'gameover' | 'matchover';
export type HosReason = 'wiped' | 'blocked' | 'draw' | 'resign';

export interface HosSeat {
  id: string;
  name: string;
  bot: BotStyle | null;
  wins: number;
}

export interface Move {
  /** Squares the piece visits: the start, then each landing. */
  path: number[];
  /** Squares of the captured pieces, in order. */
  caps: number[];
}

export interface HosState {
  v: 1;
  rules: HosRules;
  next: HosRules | null;
  phase: HosPhase;
  round: number;
  seats: [HosSeat | null, HosSeat | null];
  board: Piece[];
  turn: 0 | 1 | null;
  starter: 0 | 1;
  deadline: number | null;
  winner: 0 | 1 | null;
  reason: HosReason | null;
  /** Plies since the last capture or man move. */
  quiet: number;
  /** The last move's path and captured squares, for the highlight. */
  last: number[] | null;
  lastCaps: number[];
}

export type HosAction = CoreAction<HosRules> | { t: 'move'; id: string; path: number[] } | { t: 'resign'; id: string };

/** Plies without a capture or a man move before the board is drawn. */
export const DRAW_PLIES = 30;

export const owner = (p: Piece): 0 | 1 | null => (p === 0 ? null : (((p - 1) % 2) as 0 | 1));
export const isKing = (p: Piece): boolean => p > 2;
const row = (i: number) => i >> 3;
const col = (i: number) => i & 7;
const onBoard = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;
const DIRS = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
] as const;
/** The row a man must reach to become a ฮอส. */
const promoRow = (seat: 0 | 1) => (seat === 0 ? 0 : 7);
const forward = (seat: 0 | 1) => (seat === 0 ? -1 : 1);

export function startBoard(): Piece[] {
  const b: Piece[] = Array.from({ length: 64 }, () => 0 as Piece);
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      if ((r + c) % 2 === 0) continue;
      if (r < 2) b[r * 8 + c] = 2;
      if (r > 5) b[r * 8 + c] = 1;
    }
  return b;
}

/** Every single capture step from `pos`: where the piece lands and which enemy it jumps. */
function steps(board: readonly Piece[], pos: number, seat: 0 | 1, king: boolean, taken: readonly number[]) {
  const out: { to: number; cap: number }[] = [];
  const r = row(pos);
  const c = col(pos);
  const enemy = (i: number) => owner(board[i]!) === (seat === 0 ? 1 : 0) && !taken.includes(i);
  for (const [dr, dc] of DIRS) {
    if (!king && dr !== forward(seat)) continue;
    let rr = r + dr;
    let cc = c + dc;
    if (king) while (onBoard(rr, cc) && board[rr * 8 + cc] === 0) [rr, cc] = [rr + dr, cc + dc];
    if (!onBoard(rr, cc) || !enemy(rr * 8 + cc)) continue;
    const lr = rr + dr;
    const lc = cc + dc;
    if (onBoard(lr, lc) && board[lr * 8 + lc] === 0) out.push({ to: lr * 8 + lc, cap: rr * 8 + cc });
  }
  return out;
}

function captureMoves(board: readonly Piece[], from: number, seat: 0 | 1): Move[] {
  const king = isKing(board[from]!);
  const work = [...board];
  work[from] = 0; // the piece has left its square
  const found: Move[] = [];
  const walk = (pos: number, path: number[], caps: number[]) => {
    const next = steps(work, pos, seat, king, caps);
    if (next.length === 0) {
      if (caps.length) found.push({ path, caps });
      return;
    }
    for (const s of next) {
      const p = [...path, s.to];
      const k = [...caps, s.cap];
      // a man that reaches the far row is crowned and the move ends there
      if (!king && row(s.to) === promoRow(seat)) found.push({ path: p, caps: k });
      else walk(s.to, p, k);
    }
  };
  walk(from, [from], []);
  return found;
}

function plainMoves(board: readonly Piece[], from: number, seat: 0 | 1): Move[] {
  const king = isKing(board[from]!);
  const out: Move[] = [];
  for (const [dr, dc] of DIRS) {
    if (!king && dr !== forward(seat)) continue;
    let r = row(from) + dr;
    let c = col(from) + dc;
    while (onBoard(r, c) && board[r * 8 + c] === 0) {
      out.push({ path: [from, r * 8 + c], caps: [] });
      if (!king) break;
      r += dr;
      c += dc;
    }
  }
  return out;
}

/** Every legal move for `seat`. If any capture exists, only captures are legal (บังคับกิน). */
export function legalMoves(board: readonly Piece[], seat: 0 | 1): Move[] {
  const own = board.flatMap((p, i) => (owner(p) === seat ? [i] : []));
  const caps = own.flatMap((i) => captureMoves(board, i, seat));
  return caps.length ? caps : own.flatMap((i) => plainMoves(board, i, seat));
}

/** The board after a move: captured pieces gone, the mover relocated and crowned if it reached the far row. */
export function playMove(board: readonly Piece[], m: Move): Piece[] {
  const next = [...board];
  const from = m.path[0]!;
  const to = m.path[m.path.length - 1]!;
  const piece = next[from]!;
  for (const i of m.caps) next[i] = 0;
  next[from] = 0;
  const seat = owner(piece)!;
  next[to] = !isKing(piece) && row(to) === promoRow(seat) ? ((seat + 3) as Piece) : piece;
  return next;
}

// A timeout selects the first legal path. The Worker combines validation,
// transition and reply generation without changing the saved board.
export interface HosEngine {
  legalMoves: typeof legalMoves;
  advance(
    board: readonly Piece[],
    seat: 0 | 1,
    path: number[] | null,
  ): 'forced' | 'illegal' | { board: Piece[]; move: Move; wiped: boolean; blocked: boolean };
}

const engine: HosEngine = {
  legalMoves,
  advance(board, seat, path) {
    const legal = legalMoves(board, seat);
    const move =
      path === null
        ? legal[0]
        : legal.find((x) => x.path.length === path.length && x.path.every((q, i) => q === path[i]));
    if (!move) return legal.some((x) => x.caps.length > 0) ? 'forced' : 'illegal';
    const next = playMove(board, move);
    const other = seat === 0 ? 1 : 0;
    const wiped = !next.some((p) => owner(p) === other);
    return { board: next, move, wiped, blocked: !wiped && legalMoves(next, other).length === 0 };
  },
};

export function createHos(rules: HosRules): HosState {
  return {
    v: 1,
    rules,
    next: null,
    phase: 'waiting',
    round: 0,
    seats: [null, null],
    board: startBoard(),
    turn: null,
    starter: 0,
    deadline: null,
    winner: null,
    reason: null,
    quiet: 0,
    last: null,
    lastCaps: [],
  };
}

export const restoreHos = (saved: HosState): HosState => ({ ...saved, next: saved.next ?? null });

export const hosSeat = (s: HosState, id: string): number => s.seats.findIndex((x) => x?.id === id);
const live = (s: HosState) => s.phase === 'play';

function endBoard(s: HosState, winner: 0 | 1 | null, reason: HosReason): HosState {
  const seats = s.seats.map((x, i) => (x && i === winner ? { ...x, wins: x.wins + 1 } : x)) as HosState['seats'];
  const over = winner !== null && seats[winner]!.wins >= s.rules.target;
  const ended: HosState = {
    ...s,
    seats,
    phase: over ? 'matchover' : 'gameover',
    turn: null,
    deadline: null,
    winner,
    reason,
    starter: s.starter === 0 ? 1 : 0,
  };
  return ended.next ? { ...ended, rules: ended.next, next: null } : ended;
}

function move(s: HosState, seat: 0 | 1, path: number[] | null, now: number, boardEngine: HosEngine): Result<HosState> {
  const result = boardEngine.advance(s.board, seat, path);
  if (result === 'forced') return reject('must_capture', 'ต้องกิน');
  if (result === 'illegal') return reject('bad_move', path === null ? 'เดินไม่ได้' : 'เดินแบบนี้ไม่ได้');
  const { board, move: m, wiped, blocked } = result;
  const wasMan = !isKing(s.board[m.path[0]!]!);
  const other = seat === 0 ? 1 : 0;
  const quiet = m.caps.length > 0 || wasMan ? 0 : s.quiet + 1;
  const moved: HosState = { ...s, board, quiet, last: m.path, lastCaps: m.caps };
  if (wiped) return accept(endBoard(moved, seat, 'wiped'));
  if (blocked) return accept(endBoard(moved, seat, 'blocked'));
  if (quiet >= DRAW_PLIES) return accept(endBoard(moved, null, 'draw'));
  return accept({ ...moved, turn: other, deadline: hosTurnDeadline(s.rules, now) });
}

export function applyHos(s: HosState, a: HosAction, ctx: GameCtx, boardEngine = engine): Result<HosState> {
  switch (a.t) {
    case 'sit': {
      if (live(s)) return reject('in_round', 'รอจบกระดานนี้ก่อนค่อยนั่ง');
      if (a.seat !== 0 && a.seat !== 1) return reject('bad_seat', 'ไม่มีที่นั่งนี้');
      if (s.seats[a.seat]) return reject('seat_taken', 'มีคนนั่งที่นี่แล้ว');
      if (hosSeat(s, a.id) >= 0) return reject('already_seated', 'คุณนั่งอยู่แล้ว');
      const seats = [...s.seats] as HosState['seats'];
      seats[a.seat] = { id: a.id, name: a.name.slice(0, 40), bot: a.bot, wins: 0 };
      return accept({ ...s, seats });
    }
    case 'leave': {
      const me = hosSeat(s, a.id);
      if (me < 0) return reject('not_seated', 'คุณไม่ได้นั่งอยู่');
      if (live(s)) return reject('in_round', 'รอจบกระดานนี้ก่อนค่อยลุก');
      const seats = s.seats.map((x, i) => (i === me || !x ? null : { ...x, wins: 0 })) as HosState['seats'];
      return accept({ ...s, seats, phase: 'waiting', winner: null, reason: null, last: null, lastCaps: [] });
    }
    case 'start': {
      if (live(s)) return reject('in_round', 'กำลังเล่นอยู่');
      if (hosSeat(s, a.id) < 0) return reject('not_seated', 'ต้องนั่งก่อน');
      if (!s.seats[0] || !s.seats[1]) return reject('need_players', 'ต้องมีสองคน เติมบอทได้');
      const fresh = s.phase === 'matchover' || s.phase === 'waiting';
      const seats = fresh ? (s.seats.map((x) => x && { ...x, wins: 0 }) as HosState['seats']) : s.seats;
      return accept({
        ...s,
        seats,
        phase: 'play',
        round: s.round + 1,
        board: startBoard(),
        turn: s.starter,
        deadline: hosTurnDeadline(s.rules, ctx.now),
        winner: null,
        reason: null,
        quiet: 0,
        last: null,
        lastCaps: [],
      });
    }
    case 'rules': {
      const rules = safeHosRules(a.rules);
      if (!rules) return reject('bad_rules', 'กติกาไม่ถูกต้อง');
      if (!live(s)) return accept({ ...s, rules, next: null });
      return accept({ ...s, next: JSON.stringify(rules) === JSON.stringify(s.rules) ? null : rules });
    }
    case 'timeout': {
      if (!live(s) || s.turn === null || s.deadline === null || ctx.now < s.deadline)
        return reject('not_due', 'ยังไม่หมดเวลา');
      // the table moves for a player who ran out of time: the first legal move
      return move(s, s.turn, null, ctx.now, boardEngine);
    }
    case 'resign': {
      // also what the table plays for a person who walked away from a board with no time limit ("claim the win")
      const me = hosSeat(s, a.id);
      if (me < 0) return reject('not_seated', 'ต้องนั่งก่อน');
      if (!live(s)) return reject('not_playing', 'ยังไม่เริ่มกระดาน');
      return accept(endBoard(s, me === 0 ? 1 : 0, 'resign'));
    }
    case 'move': {
      const me = hosSeat(s, a.id);
      if (me < 0) return reject('not_seated', 'ต้องนั่งก่อน');
      if (!live(s)) return reject('not_playing', 'ยังไม่เริ่มกระดาน');
      if (s.turn !== me) return reject('not_your_turn', 'ยังไม่ถึงตาคุณ');
      return move(s, me as 0 | 1, a.path, ctx.now, boardEngine);
    }
    default:
      return reject('unknown_action', 'ไม่รู้จักคำสั่งนี้');
  }
}

export interface HosView {
  phase: HosPhase;
  round: number;
  rules: HosRules;
  next: HosRules | null;
  you: 0 | 1 | null;
  seats: HosState['seats'];
  board: Piece[];
  turn: 0 | 1 | null;
  deadline: number | null;
  winner: 0 | 1 | null;
  reason: HosReason | null;
  quiet: number;
  last: number[] | null;
  lastCaps: number[];
  /** Your legal moves (paths) when it is your turn, else empty. Every move is a capture when a capture exists. */
  legal: number[][];
  /** Your turn and a capture is compulsory. */
  forced: boolean;
}

/** Checkers has no secrets: everyone sees the board. The viewer also gets their own legal moves. */
export function viewHos(s: HosState, viewer: string | null, boardEngine = engine): HosView {
  const me = viewer === null ? -1 : hosSeat(s, viewer);
  const you = me === 0 || me === 1 ? me : null;
  const legal = live(s) && you !== null && s.turn === you ? boardEngine.legalMoves(s.board, you) : [];
  return {
    phase: s.phase,
    round: s.round,
    rules: s.rules,
    next: s.next,
    you,
    seats: s.seats,
    board: s.board,
    turn: s.turn,
    deadline: s.deadline,
    winner: s.winner,
    reason: s.reason,
    quiet: s.quiet,
    last: s.last,
    lastCaps: s.lastCaps,
    legal: legal.map((m) => m.path),
    forced: legal.some((m) => m.caps.length > 0),
  };
}
