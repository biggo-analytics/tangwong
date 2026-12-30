import { accept, type BotStyle, type CoreAction, type GameCtx, type Result, reject } from '@tangwong/game-sdk';
import {
  type MakrukColor,
  type MakrukMove,
  type MakrukPosition,
  type MakrukSq,
  makrukBareKings,
  makrukHasPawns,
  makrukInCheck,
  makrukKey,
  makrukKingSquare,
  makrukLoneKing,
  makrukMake,
  makrukMaterial,
  makrukMoves,
  makrukPieceCount,
  makrukPieceLimit,
  makrukSan,
  makrukStart,
} from './engine';
import { type MakrukRules, makrukTurnDeadline, safeMakrukRules } from './rules';

/**
 * หมากรุกไทย (Makruk). Two seats; the seat with white moves first and the colours swap every board.
 * The move rules live in engine.ts. A board ends by checkmate, stalemate (a draw), resignation, an agreed draw,
 * threefold repetition (an online rule), two bare ขุน, or the counting rules running out:
 *
 * - นับศักดิ์กระดาน (board's honour): once no เบี้ยคว่ำ is left, the side that is not ahead may start counting its own
 *   moves from 1 (`count`), and stop again (`stopCount`). After its 64th counted move the other side has one more move
 *   to mate; then the board is drawn. Mating the other side while still counting is also a draw.
 * - นับศักดิ์หมาก (pieces' honour): once no เบี้ยคว่ำ is left and one side has only its ขุน, the count starts by
 *   itself (it replaces a board's honour count): from the number of pieces on the board, up to a limit set by the
 *   other side's strongest pieces (`makrukPieceLimit`). The limit never changes afterwards.
 *
 * A move is sent as `{ from, to }` (squares 0–63); a pawn reaching its sixth row turns over by itself.
 */
export type MakrukPhase = 'waiting' | 'play' | 'gameover' | 'matchover';
export type MakrukReason =
  | 'mate'
  | 'resign'
  | 'agreed'
  | 'stalemate'
  | 'material'
  | 'repeat'
  /** Nobody took a piece or moved a เบี้ย for MAKRUK_IDLE_PLIES moves. */
  | 'idle'
  /** The count reached its limit without a mate. */
  | 'counted'
  /** The counting side mated while still counting: a draw by the counting rules. */
  | 'countmate';

export interface MakrukSeat {
  id: string;
  name: string;
  bot: BotStyle | null;
  wins: number;
}

export interface MakrukCount {
  /** board = นับศักดิ์กระดาน (started by the player), piece = นับศักดิ์หมาก (starts by itself). */
  kind: 'board' | 'piece';
  /** The colour that counts: the side being chased. */
  by: MakrukColor;
  /** The last number counted. Board's honour starts at 0 (the first counted move says 1); pieces' honour at the number of pieces on the board. */
  n: number;
  /** Once the count has reached this, the other side has one more move to mate, and then it is a draw. */
  limit: number;
}

export interface MakrukState {
  v: 1;
  rules: MakrukRules;
  next: MakrukRules | null;
  phase: MakrukPhase;
  round: number;
  seats: [MakrukSeat | null, MakrukSeat | null];
  pos: MakrukPosition;
  /** Position keys since the last capture or pawn move (the current one last), for threefold repetition. */
  keys: string[];
  /** The seat that plays white on this board (the last one played, while waiting for the next). */
  white: 0 | 1;
  /** The seat to move. */
  turn: 0 | 1 | null;
  deadline: number | null;
  winner: 0 | 1 | null;
  reason: MakrukReason | null;
  /** From and to of the last move, for the highlight. */
  last: [number, number] | null;
  /** Short algebraic moves so far. */
  moves: string[];
  /** Pieces taken so far, in order. */
  caps: MakrukSq[];
  /** The seat whose draw offer is waiting for an answer. */
  offer: 0 | 1 | null;
  /** The move number (moves.length) of the last draw offer: one offer per move, so a refused offer is not repeated at once. */
  offered: number | null;
  /** The count running now, or null. */
  count: MakrukCount | null;
}

export type MakrukAction =
  | CoreAction<MakrukRules>
  | { t: 'move'; id: string; from: number; to: number }
  | { t: 'count'; id: string }
  | { t: 'stopCount'; id: string }
  | { t: 'offerDraw'; id: string }
  | { t: 'acceptDraw'; id: string }
  | { t: 'declineDraw'; id: string }
  | { t: 'resign'; id: string };

/** The board's honour count: the other side must mate before the 64th counted move has been answered. */
export const MAKRUK_BOARD_LIMIT = 64;

export function createMakruk(rules: MakrukRules): MakrukState {
  return {
    v: 1,
    rules,
    next: null,
    phase: 'waiting',
    round: 0,
    seats: [null, null],
    pos: makrukStart(),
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
    offered: null,
    count: null,
  };
}

export const restoreMakruk = (saved: MakrukState): MakrukState => ({
  ...saved,
  next: saved.next ?? null,
  offer: saved.offer ?? null,
  offered: saved.offered ?? null,
  count: saved.count ?? null,
});

export const makrukSeat = (s: MakrukState, id: string): number => s.seats.findIndex((x) => x?.id === id);
const live = (s: MakrukState) => s.phase === 'play';
const other = (x: 0 | 1): 0 | 1 => (x === 0 ? 1 : 0);
/** The seat that plays a colour on this board. */
export const makrukSeatOfColor = (s: MakrukState, color: MakrukColor): 0 | 1 =>
  color === 0 ? s.white : other(s.white);
/** The colour a seat plays on this board. */
export const makrukColorOfSeat = (s: MakrukState, seat: 0 | 1): MakrukColor => (seat === s.white ? 0 : 1);

// Bit 0 is white, bit 1 black. Both can count when material is even.
function countableSides(b: MakrukSq[]): number {
  if (makrukHasPawns(b) || makrukPieceCount(b, 0) < 2 || makrukPieceCount(b, 1) < 2) return 0;
  const diff = makrukMaterial(b, 0) - makrukMaterial(b, 1);
  return diff < 0 ? 1 : diff > 0 ? 2 : 3;
}

function makrukViewFacts(pos: MakrukPosition, myTurn: boolean) {
  return {
    check: makrukInCheck(pos) ? makrukKingSquare(pos.board, pos.side) : -1,
    countable: myTurn ? countableSides(pos.board) : 0,
  };
}

function makrukFacts(pos: MakrukPosition) {
  const b = pos.board;
  const lone = makrukLoneKing(b);
  return {
    ...makrukViewFacts(pos, true),
    insufficient: makrukBareKings(b),
    lone,
    pieces: lone === null ? 0 : makrukPieceCount(b, 0) + makrukPieceCount(b, 1),
    limit: lone === null ? 0 : makrukPieceLimit(b, other(lone)),
  };
}

/** Board honour requires a pawnless position, no lone king, and a side not ahead or already counting. */
export function makrukCanCount(s: MakrukState, color: MakrukColor, sides = countableSides(s.pos.board)): boolean {
  if (s.count?.kind === 'piece' || (s.count?.kind === 'board' && s.count.by === color)) return false;
  return (sides & (1 << color)) !== 0;
}

function endBoard(s: MakrukState, winner: 0 | 1 | null, reason: MakrukReason): MakrukState {
  const seats = s.seats.map((x, i) => (x && i === winner ? { ...x, wins: x.wins + 1 } : x)) as MakrukState['seats'];
  const over = winner !== null && seats[winner]!.wins >= s.rules.target;
  const ended: MakrukState = {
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

/**
 * Moves (both sides together) without a capture or a เบี้ย move after which the board is a draw: more than twice what a
 * full count takes. Without an end two people could move back and forth until the board is too big to save.
 */
export const MAKRUK_IDLE_PLIES = 300;

/** The count after `mover` moved: the counter's move is counted, and a lone ขุน starts its own count. */
function nextCount(
  count: MakrukCount | null,
  facts: ReturnType<typeof makrukFacts>,
  mover: MakrukColor,
): MakrukCount | null {
  let c = count && count.by === mover ? { ...count, n: count.n + 1 } : count;
  const { lone, pieces, limit } = facts;
  if (lone !== null && !(c?.kind === 'piece' && c.by === lone)) {
    c = { kind: 'piece', by: lone, n: pieces, limit };
  }
  return c;
}

function play(
  s: MakrukState,
  m: MakrukMove,
  now: number,
  legal: MakrukMove[],
  moves: typeof makrukMoves,
  inspect: typeof makrukFacts,
  make: typeof makrukMake,
): MakrukState {
  const pos = make(s.pos, m);
  const replies = moves(pos);
  const facts = inspect(pos);
  const san = makrukSan(s.pos, m, legal, replies, facts.check >= 0);
  const mover = s.turn!;
  const moverColor = s.pos.side;
  const irreversible = !!m.cap || m.piece === 'P' || m.piece === 'p';
  const keys = [...(irreversible ? [] : s.keys), makrukKey(pos)];
  const moved: MakrukState = {
    ...s,
    pos,
    keys,
    last: [m.from, m.to],
    moves: [...s.moves, san],
    caps: m.cap ? [...s.caps, m.cap] : s.caps,
    offer: null, // a draw offer lapses when the other side moves
  };
  if (replies.length === 0) {
    if (facts.check < 0) return endBoard(moved, null, 'stalemate');
    // the side that counts asked only for a draw: mating while the count runs is a draw too
    if (s.count?.kind === 'board' && s.count.by === moverColor) return endBoard(moved, null, 'countmate');
    return endBoard(moved, mover, 'mate');
  }
  if (facts.insufficient) return endBoard(moved, null, 'material');
  const count = nextCount(s.count, facts, moverColor);
  const counted: MakrukState = { ...moved, count };
  // the chasing side has had its last move after the count reached the limit
  if (count && count.by !== moverColor && count.n >= count.limit) return endBoard(counted, null, 'counted');
  if (keys.filter((k) => k === keys[keys.length - 1]).length >= 3) return endBoard(counted, null, 'repeat');
  if (keys.length > MAKRUK_IDLE_PLIES) return endBoard(counted, null, 'idle');
  return { ...counted, turn: other(mover), deadline: makrukTurnDeadline(s.rules, now) };
}

/** The checks every in-board action shares: seated, a board running. Returns the seat or a refusal. */
function player(s: MakrukState, id: string): 0 | 1 | Result<MakrukState> {
  const me = makrukSeat(s, id);
  if (me < 0) return reject('not_seated', 'ต้องนั่งก่อน');
  if (!live(s)) return reject('not_playing', 'ยังไม่เริ่มกระดาน');
  return me as 0 | 1;
}

export function applyMakruk(
  s: MakrukState,
  a: MakrukAction,
  ctx: GameCtx,
  moves = makrukMoves,
  inspect = makrukFacts,
  make = makrukMake,
): Result<MakrukState> {
  switch (a.t) {
    case 'sit': {
      if (live(s)) return reject('in_round', 'รอจบกระดานนี้ก่อนค่อยนั่ง');
      if (a.seat !== 0 && a.seat !== 1) return reject('bad_seat', 'ไม่มีที่นั่งนี้');
      if (s.seats[a.seat]) return reject('seat_taken', 'มีคนนั่งที่นี่แล้ว');
      if (makrukSeat(s, a.id) >= 0) return reject('already_seated', 'คุณนั่งอยู่แล้ว');
      const seats = [...s.seats] as MakrukState['seats'];
      seats[a.seat] = { id: a.id, name: a.name.slice(0, 40), bot: a.bot, wins: 0 };
      return accept({ ...s, seats });
    }
    case 'leave': {
      const me = makrukSeat(s, a.id);
      if (me < 0) return reject('not_seated', 'คุณไม่ได้นั่งอยู่');
      if (live(s)) return reject('in_round', 'รอจบกระดานนี้ก่อนค่อยลุก');
      const seats = s.seats.map((x, i) => (i === me || !x ? null : { ...x, wins: 0 })) as MakrukState['seats'];
      return accept({ ...s, seats, phase: 'waiting', winner: null, reason: null, last: null });
    }
    case 'start': {
      if (live(s)) return reject('in_round', 'กำลังเล่นอยู่');
      if (makrukSeat(s, a.id) < 0) return reject('not_seated', 'ต้องนั่งก่อน');
      if (!s.seats[0] || !s.seats[1]) return reject('need_players', 'ต้องมีผู้เล่นครบ 2 คน');
      const fresh = s.phase === 'matchover' || s.phase === 'waiting';
      const seats = fresh ? (s.seats.map((x) => x && { ...x, wins: 0 }) as MakrukState['seats']) : s.seats;
      const pos = makrukStart();
      // the colours swap every board (the very first board: seat 0 has white)
      const white = s.round === 0 ? s.white : other(s.white);
      return accept({
        ...s,
        seats,
        phase: 'play',
        round: s.round + 1,
        white,
        pos,
        keys: [makrukKey(pos)],
        turn: white,
        deadline: makrukTurnDeadline(s.rules, ctx.now),
        winner: null,
        reason: null,
        last: null,
        moves: [],
        caps: [],
        offer: null,
        offered: null,
        count: null,
      });
    }
    case 'rules': {
      const rules = safeMakrukRules(a.rules);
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
      const me = player(s, a.id);
      if (typeof me !== 'number') return me;
      if (s.turn !== me) return reject('not_your_turn', 'ยังไม่ถึงตาคุณ');
      const legal = moves(s.pos);
      const m = legal.find((x) => x.from === a.from && x.to === a.to);
      if (!m) return reject('bad_move', 'เดินแบบนี้ไม่ได้');
      return accept(play(s, m, ctx.now, legal, moves, inspect, make));
    }
    case 'count': {
      const me = player(s, a.id);
      if (typeof me !== 'number') return me;
      if (s.turn !== me) return reject('not_your_turn', 'นับได้ในตาของคุณ');
      const color = makrukColorOfSeat(s, me);
      if (!makrukCanCount(s, color, inspect(s.pos).countable))
        return reject('cannot_count', 'นับได้เมื่อไม่มีเบี้ยคว่ำและคุณไม่ได้เปรียบ');
      // a new board's honour count starts from 1 (it replaces one the other side forgot to stop)
      return accept({ ...s, count: { kind: 'board', by: color, n: 0, limit: MAKRUK_BOARD_LIMIT } });
    }
    case 'stopCount': {
      const me = player(s, a.id);
      if (typeof me !== 'number') return me;
      if (s.turn !== me) return reject('not_your_turn', 'หยุดนับได้ในตาของคุณ');
      if (s.count?.kind !== 'board' || s.count.by !== makrukColorOfSeat(s, me))
        return reject('not_counting', 'คุณไม่ได้นับอยู่');
      return accept({ ...s, count: null });
    }
    case 'resign': {
      const me = player(s, a.id);
      if (typeof me !== 'number') return me;
      return accept(endBoard(s, other(me), 'resign'));
    }
    case 'offerDraw': {
      const me = player(s, a.id);
      if (typeof me !== 'number') return me;
      if (s.offer !== null)
        return reject('offer_pending', s.offer === me ? 'เสนอเสมอไปแล้ว รออีกฝั่งตอบ' : 'ตอบข้อเสนอเสมอของอีกฝ่ายก่อน');
      if (s.offered === s.moves.length) return reject('offer_wait', 'เสนอเสมอได้อีกครั้งหลังเดินตาถัดไป');
      return accept({ ...s, offer: me, offered: s.moves.length });
    }
    case 'acceptDraw': {
      const me = player(s, a.id);
      if (typeof me !== 'number') return me;
      if (s.offer === null || s.offer === me) return reject('no_offer', 'ไม่มีใครเสนอเสมอ');
      return accept(endBoard(s, null, 'agreed'));
    }
    case 'declineDraw': {
      const me = player(s, a.id);
      if (typeof me !== 'number') return me;
      if (s.offer === null || s.offer === me) return reject('no_offer', 'ไม่มีใครเสนอเสมอ');
      return accept({ ...s, offer: null });
    }
    default:
      return reject('unknown_action', 'ไม่รู้จักคำสั่งนี้');
  }
}

/** The count as a viewer sees it: who counts (a seat), how far, and up to what. */
export interface MakrukCountView {
  kind: 'board' | 'piece';
  seat: 0 | 1;
  n: number;
  limit: number;
}

export interface MakrukView {
  phase: MakrukPhase;
  round: number;
  rules: MakrukRules;
  next: MakrukRules | null;
  you: 0 | 1 | null;
  seats: MakrukState['seats'];
  board: MakrukSq[];
  /** The colour to move (0 white, 1 black). */
  side: MakrukColor;
  /** The seat with white on this board (the board just played, once it is over). */
  white: 0 | 1;
  turn: 0 | 1 | null;
  deadline: number | null;
  winner: 0 | 1 | null;
  reason: MakrukReason | null;
  last: [number, number] | null;
  /** The square of the ขุน that is in check (the side to move), or -1. */
  check: number;
  /** Your legal moves as [from, to] when it is your turn, else empty. */
  legal: [number, number][];
  moves: string[];
  caps: MakrukSq[];
  offer: 0 | 1 | null;
  count: MakrukCountView | null;
  /** You may start the board's honour count now (your turn). */
  canCount: boolean;
  /** You are counting the board's honour and may stop (your turn). */
  canStop: boolean;
  /** You may offer a draw now (nobody has an offer out, and none was made since the last move). */
  canOffer: boolean;
}

/** Makruk has no secrets: everyone sees the board. The viewer also gets their own legal moves and count buttons. */
export function viewMakruk(
  s: MakrukState,
  viewer: string | null,
  moves = makrukMoves,
  inspect = makrukViewFacts,
): MakrukView {
  const me = viewer === null ? -1 : makrukSeat(s, viewer);
  const you = me === 0 || me === 1 ? me : null;
  const myTurn = live(s) && you !== null && s.turn === you;
  const legal: [number, number][] = myTurn ? moves(s.pos).map((m) => [m.from, m.to]) : [];
  const facts = inspect(s.pos, myTurn);
  const myColor = you === null ? null : makrukColorOfSeat(s, you);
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
    check: s.round > 0 ? facts.check : -1,
    legal,
    moves: s.moves,
    caps: s.caps,
    offer: s.offer,
    count: s.count
      ? { kind: s.count.kind, seat: makrukSeatOfColor(s, s.count.by), n: s.count.n, limit: s.count.limit }
      : null,
    canCount: myTurn && myColor !== null && makrukCanCount(s, myColor, facts.countable),
    canStop: myTurn && s.count?.kind === 'board' && s.count.by === myColor,
    canOffer: live(s) && you !== null && s.offer === null && s.offered !== s.moves.length,
  };
}
