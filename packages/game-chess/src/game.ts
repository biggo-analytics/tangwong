import { accept, type BotStyle, type CoreAction, type GameCtx, type Result, reject } from '@tangwong/game-sdk';
import {
  type ChessEnd,
  type ChessMove,
  type ChessPosition,
  type ChessPromo,
  type ChessSq,
  chessInCheck,
  chessInsufficient,
  chessKey,
  chessKingSquare,
  chessMake,
  chessMoves,
  chessSan,
  chessStart,
} from './engine';
import { type ChessRules, safeChessRules } from './rules';

/**
 * หมากรุกสากล (international chess). Two seats; the seat with white moves first and the colours swap every board.
 * Full FIDE move rules live in engine.ts. A board ends by checkmate, stalemate, resignation, an agreed draw, the
 * 50-move rule (100 plies without a capture or pawn move), threefold repetition or insufficient material.
 * A move is sent as `{ from, to, promo? }` (squares 0–63, promo only when a pawn reaches the last row).
 */
export type ChessPhase = 'waiting' | 'play' | 'gameover' | 'matchover';
export type ChessReason = 'mate' | 'resign' | 'agreed' | Exclude<ChessEnd, 'mate'>;

export interface ChessSeat {
  id: string;
  name: string;
  bot: BotStyle | null;
  wins: number;
}

export interface ChessState {
  v: 1;
  rules: ChessRules;
  next: ChessRules | null;
  phase: ChessPhase;
  round: number;
  seats: [ChessSeat | null, ChessSeat | null];
  pos: ChessPosition;
  /** Position keys since the last capture or pawn move (the current one last), for threefold repetition. */
  keys: string[];
  /** The seat that plays white on this board (the last one played, while waiting for the next). */
  white: 0 | 1;
  /** The seat to move. */
  turn: 0 | 1 | null;
  deadline: number | null;
  winner: 0 | 1 | null;
  reason: ChessReason | null;
  /** From and to of the last move, for the highlight. */
  last: [number, number] | null;
  /** Short algebraic moves so far. */
  moves: string[];
  /** Pieces taken so far, in order. */
  caps: ChessSq[];
  /** The seat whose draw offer is waiting for an answer. */
  offer: 0 | 1 | null;
}

export type ChessAction =
  | CoreAction<ChessRules>
  | { t: 'move'; id: string; from: number; to: number; promo?: ChessPromo }
  | { t: 'offerDraw'; id: string }
  | { t: 'acceptDraw'; id: string }
  | { t: 'declineDraw'; id: string }
  | { t: 'resign'; id: string };

/** Plies without a capture or pawn move before the board is drawn (the 50-move rule). */
export const CHESS_FIFTY_PLIES = 100;

export function createChess(rules: ChessRules): ChessState {
  return {
    v: 1,
    rules,
    next: null,
    phase: 'waiting',
    round: 0,
    seats: [null, null],
    pos: chessStart(),
    keys: [],
    white: 0,
    turn: null,
    deadline: null,
    winner: null,
    reason: null,
    last: null,
    moves: [],
    caps: [],
    offer: null,
  };
}

export const restoreChess = (saved: ChessState): ChessState => ({
  ...saved,
  next: saved.next ?? null,
  offer: saved.offer ?? null,
});

export const chessSeat = (s: ChessState, id: string): number => s.seats.findIndex((x) => x?.id === id);
const live = (s: ChessState) => s.phase === 'play';
/** The seat that plays a colour on this board. */
export const seatOfColor = (s: ChessState, color: 0 | 1): 0 | 1 => (color === 0 ? s.white : s.white === 0 ? 1 : 0);

function endBoard(s: ChessState, winner: 0 | 1 | null, reason: ChessReason): ChessState {
  const seats = s.seats.map((x, i) => (x && i === winner ? { ...x, wins: x.wins + 1 } : x)) as ChessState['seats'];
  const over = winner !== null && seats[winner]!.wins >= s.rules.target;
  const ended: ChessState = {
    ...s,
    seats,
    phase: over ? 'matchover' : 'gameover',
    turn: null,
    deadline: null,
    offer: null,
    winner,
    reason,
  };
  return ended.next ? { ...ended, rules: ended.next, next: null } : ended;
}

function chessViewFacts(pos: ChessPosition) {
  return { check: chessInCheck(pos) ? chessKingSquare(pos.board, pos.side) : -1 };
}

function chessFacts(pos: ChessPosition) {
  return { ...chessViewFacts(pos), insufficient: chessInsufficient(pos.board) };
}

function play(
  s: ChessState,
  m: ChessMove,
  now: number,
  legal: ChessMove[],
  moves: typeof chessMoves,
  inspect: typeof chessFacts,
  make: typeof chessMake,
): ChessState {
  const pos = make(s.pos, m);
  const replies = moves(pos);
  const facts = inspect(pos);
  const san = chessSan(s.pos, m, legal, replies, facts.check >= 0);
  const mover = s.turn!;
  const other = mover === 0 ? 1 : 0;
  const irreversible = pos.half === 0;
  const keys = [...(irreversible ? [] : s.keys), chessKey(pos, replies)];
  const moved: ChessState = {
    ...s,
    pos,
    keys,
    last: [m.from, m.to],
    moves: [...s.moves, san],
    caps: m.cap ? [...s.caps, m.cap] : s.caps,
    offer: null, // a draw offer lapses when the other side moves
  };
  const hasMoves = replies.length > 0;
  if (!hasMoves) return facts.check >= 0 ? endBoard(moved, mover, 'mate') : endBoard(moved, null, 'stalemate');
  if (facts.insufficient) return endBoard(moved, null, 'material');
  if (keys.filter((k) => k === keys[keys.length - 1]).length >= 3) return endBoard(moved, null, 'repeat');
  if (pos.half >= CHESS_FIFTY_PLIES) return endBoard(moved, null, 'fifty');
  return { ...moved, turn: other, deadline: now + s.rules.turnSeconds * 1000 };
}

function move(
  s: ChessState,
  from: number,
  to: number,
  promo: ChessPromo | undefined,
  now: number,
  moves: typeof chessMoves,
  inspect: typeof chessFacts,
  make: typeof chessMake,
): Result<ChessState> {
  const legal = moves(s.pos);
  const found = legal.filter((m) => m.from === from && m.to === to);
  if (found.length === 0) return reject('bad_move', 'เดินแบบนี้ไม่ได้');
  const first = found[0]!;
  if (first.kind === 'promo' && !promo) return reject('need_promo', 'เลือกตัวที่จะเลื่อนขั้นก่อน');
  const m = found.find((x) => x.promo === promo);
  if (!m) return reject('bad_move', 'เดินแบบนี้ไม่ได้');
  return accept(play(s, m, now, legal, moves, inspect, make));
}

export function applyChess(
  s: ChessState,
  a: ChessAction,
  ctx: GameCtx,
  moves = chessMoves,
  inspect = chessFacts,
  make = chessMake,
): Result<ChessState> {
  switch (a.t) {
    case 'sit': {
      if (live(s)) return reject('in_round', 'รอจบกระดานนี้ก่อนค่อยนั่ง');
      if (a.seat !== 0 && a.seat !== 1) return reject('bad_seat', 'ไม่มีที่นั่งนี้');
      if (s.seats[a.seat]) return reject('seat_taken', 'มีคนนั่งที่นี่แล้ว');
      if (chessSeat(s, a.id) >= 0) return reject('already_seated', 'คุณนั่งอยู่แล้ว');
      const seats = [...s.seats] as ChessState['seats'];
      seats[a.seat] = { id: a.id, name: a.name.slice(0, 40), bot: a.bot, wins: 0 };
      return accept({ ...s, seats });
    }
    case 'leave': {
      const me = chessSeat(s, a.id);
      if (me < 0) return reject('not_seated', 'คุณไม่ได้นั่งอยู่');
      if (live(s)) return reject('in_round', 'รอจบกระดานนี้ก่อนค่อยลุก');
      const seats = s.seats.map((x, i) => (i === me || !x ? null : { ...x, wins: 0 })) as ChessState['seats'];
      return accept({ ...s, seats, phase: 'waiting', winner: null, reason: null, last: null });
    }
    case 'start': {
      if (live(s)) return reject('in_round', 'กำลังเล่นอยู่');
      if (chessSeat(s, a.id) < 0) return reject('not_seated', 'ต้องนั่งก่อน');
      if (!s.seats[0] || !s.seats[1]) return reject('need_players', 'ต้องมีสองคน เติมบอทได้');
      const fresh = s.phase === 'matchover' || s.phase === 'waiting';
      const seats = fresh ? (s.seats.map((x) => x && { ...x, wins: 0 }) as ChessState['seats']) : s.seats;
      const pos = chessStart();
      // the colours swap every board (the very first board: seat 0 has white)
      const white = s.round === 0 ? s.white : s.white === 0 ? 1 : 0;
      return accept({
        ...s,
        seats,
        phase: 'play',
        round: s.round + 1,
        white,
        pos,
        keys: [chessKey(pos)],
        turn: white,
        deadline: ctx.now + s.rules.turnSeconds * 1000,
        winner: null,
        reason: null,
        last: null,
        moves: [],
        caps: [],
        offer: null,
      });
    }
    case 'rules': {
      const rules = safeChessRules(a.rules);
      if (!rules) return reject('bad_rules', 'กติกาไม่ถูกต้อง');
      if (!live(s)) return accept({ ...s, rules, next: null });
      return accept({ ...s, next: JSON.stringify(rules) === JSON.stringify(s.rules) ? null : rules });
    }
    case 'timeout': {
      if (!live(s) || s.turn === null || s.deadline === null || ctx.now < s.deadline)
        return reject('not_due', 'ยังไม่หมดเวลา');
      // the table moves for a player who ran out of time: the first legal move
      const legal = moves(s.pos);
      const first = legal[0];
      return first ? accept(play(s, first, ctx.now, legal, moves, inspect, make)) : reject('bad_move', 'เดินไม่ได้');
    }
    case 'move': {
      const me = chessSeat(s, a.id);
      if (me < 0) return reject('not_seated', 'ต้องนั่งก่อน');
      if (!live(s)) return reject('not_playing', 'ยังไม่เริ่มกระดาน');
      if (s.turn !== me) return reject('not_your_turn', 'ยังไม่ถึงตาคุณ');
      return move(s, a.from, a.to, a.promo, ctx.now, moves, inspect, make);
    }
    case 'resign': {
      const me = chessSeat(s, a.id);
      if (me < 0) return reject('not_seated', 'ต้องนั่งก่อน');
      if (!live(s)) return reject('not_playing', 'ยังไม่เริ่มกระดาน');
      return accept(endBoard(s, me === 0 ? 1 : 0, 'resign'));
    }
    case 'offerDraw': {
      const me = chessSeat(s, a.id);
      if (me < 0) return reject('not_seated', 'ต้องนั่งก่อน');
      if (!live(s)) return reject('not_playing', 'ยังไม่เริ่มกระดาน');
      if (s.offer !== null)
        return reject('offer_pending', s.offer === me ? 'เสนอเสมอไปแล้ว รออีกฝั่งตอบ' : 'อีกฝั่งเสนอเสมออยู่ ตอบก่อน');
      return accept({ ...s, offer: me as 0 | 1 });
    }
    case 'acceptDraw': {
      const me = chessSeat(s, a.id);
      if (me < 0) return reject('not_seated', 'ต้องนั่งก่อน');
      if (!live(s)) return reject('not_playing', 'ยังไม่เริ่มกระดาน');
      if (s.offer === null || s.offer === me) return reject('no_offer', 'ไม่มีใครเสนอเสมอ');
      return accept(endBoard(s, null, 'agreed'));
    }
    case 'declineDraw': {
      const me = chessSeat(s, a.id);
      if (me < 0) return reject('not_seated', 'ต้องนั่งก่อน');
      if (!live(s)) return reject('not_playing', 'ยังไม่เริ่มกระดาน');
      if (s.offer === null || s.offer === me) return reject('no_offer', 'ไม่มีใครเสนอเสมอ');
      return accept({ ...s, offer: null });
    }
    default:
      return reject('unknown_action', 'ไม่รู้จักคำสั่งนี้');
  }
}

export interface ChessView {
  phase: ChessPhase;
  round: number;
  rules: ChessRules;
  next: ChessRules | null;
  you: 0 | 1 | null;
  seats: ChessState['seats'];
  board: ChessSq[];
  /** The colour to move (0 white, 1 black). */
  side: 0 | 1;
  /** The seat with white on this board (the board just played, once it is over). */
  white: 0 | 1;
  turn: 0 | 1 | null;
  deadline: number | null;
  winner: 0 | 1 | null;
  reason: ChessReason | null;
  last: [number, number] | null;
  /** The square of the king that is in check (the side to move), or -1. */
  check: number;
  /** Your legal moves as [from, to] when it is your turn (a promotion is listed once), else empty. */
  legal: [number, number][];
  moves: string[];
  caps: ChessSq[];
  offer: 0 | 1 | null;
  half: number;
}

/** Chess has no secrets: everyone sees the board. The viewer also gets their own legal moves. */
export function viewChess(
  s: ChessState,
  viewer: string | null,
  moves = chessMoves,
  inspect = chessViewFacts,
): ChessView {
  const me = viewer === null ? -1 : chessSeat(s, viewer);
  const you = me === 0 || me === 1 ? me : null;
  const playing = live(s);
  const legal: [number, number][] = [];
  if (playing && you !== null && s.turn === you)
    for (const m of moves(s.pos)) if (!legal.some((x) => x[0] === m.from && x[1] === m.to)) legal.push([m.from, m.to]);
  return {
    phase: s.phase,
    round: s.round,
    rules: s.rules,
    next: s.next,
    you,
    seats: s.seats,
    board: s.pos.board,
    side: s.pos.side,
    white: s.white,
    turn: s.turn,
    deadline: s.deadline,
    winner: s.winner,
    reason: s.reason,
    last: s.last,
    check: s.round > 0 ? inspect(s.pos).check : -1,
    legal,
    moves: s.moves,
    caps: s.caps,
    offer: s.offer,
    half: s.pos.half,
  };
}
