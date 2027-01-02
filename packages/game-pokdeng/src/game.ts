import {
  type BotStyle,
  type Card,
  code,
  commitDeck,
  cutDeck,
  deckString,
  freshDeck,
  type GameCtx,
  parseCode,
  type Result,
  randomHex,
  reject,
  shuffle,
} from '@tangwong/game-sdk';
import {
  DEFAULT_RULES,
  evaluate,
  type HandEval,
  type HouseRules,
  parseRules,
  payout,
  rulesProblem,
  safeRules,
} from './rules';

export interface PokCalculations {
  evaluate(cards: readonly Card[], rules: HouseRules): HandEval;
  payout: typeof payout;
}
const shared: PokCalculations = { evaluate, payout };

export interface Seat {
  id: string;
  name: string;
  bot: BotStyle | null;
  chips: number;
  bet: number;
  hand: Card[];
  /** Took part in the current round (dealer, or a player with a valid bet at start). */
  inRound: boolean;
  done: boolean;
  revealed: boolean;
  /** Lets spectators see this seat's cards (teaching mode). */
  peek: boolean;
}

export type Phase = 'waiting' | 'cut' | 'deciding' | 'dealer' | 'settled';

export interface Reveal {
  round: number;
  commit: string;
  preDeck: string;
  salt: string;
  cut: number;
  dealt: string;
}

export interface RoundResult {
  seat: number;
  id: string;
  label: string;
  delta: number;
}

export interface LogEvent {
  round: number;
  k: 'deal' | 'draw' | 'stand' | 'auto' | 'cut' | 'knock' | 'reshuffle' | 'pok' | 'catch' | 'settle';
  seat?: number;
  c?: string;
  n?: number;
  delta?: number;
  label?: string;
}

export interface PokState {
  v: 1;
  rules: HouseRules;
  /** Rules the house set during a round. They take over as soon as the round settles. */
  next: HouseRules | null;
  round: number;
  phase: Phase;
  /** Saved since ten seats became the start (see restoreTable). */
  tenSeats?: true;
  seats: (Seat | null)[];
  dealer: number;
  /** Card codes in dealing order after the cut. Server-only. */
  deck: string[];
  ptr: number;
  /** Shuffled order before the cut and its salt. Server-only until the round is revealed. */
  preDeck: string;
  salt: string;
  commit: string;
  cut: number | null;
  cutter: number | null;
  lastCutter: number | null;
  reshuffles: number;
  order: number[];
  turn: number | null;
  deadline: number | null;
  results: RoundResult[];
  reveal: Reveal | null;
  log: LogEvent[];
}

export type PokAction =
  | { t: 'sit'; seat: number; id: string; name: string; chips: number; bot?: BotStyle | null }
  | { t: 'leave'; id: string }
  | { t: 'bet'; id: string; amount: number }
  | { t: 'peek'; id: string; on: boolean }
  | { t: 'start'; id: string }
  | { t: 'reshuffle'; id: string }
  | { t: 'cut'; id: string; at: number }
  | { t: 'draw'; id: string }
  | { t: 'stand'; id: string }
  /** The dealer, still on two cards, settles every player holding `group` cards now (เจ้ามือจับ). */
  | { t: 'catch'; id: string; group: 2 | 3 }
  /** The house owner (or a moderator) changes the table rules. Applies now between rounds, else after this round. */
  | { t: 'rules'; rules: HouseRules }
  | { t: 'timeout' };

const LOG_LIMIT = 400;

export function createTable(rules: HouseRules = DEFAULT_RULES): PokState {
  return {
    v: 1,
    tenSeats: true,
    rules,
    next: null,
    round: 0,
    phase: 'waiting',
    seats: Array.from({ length: rules.maxSeats }, () => null),
    dealer: 0,
    deck: [],
    ptr: 0,
    preDeck: '',
    salt: '',
    commit: '',
    cut: null,
    cutter: null,
    lastCutter: null,
    reshuffles: 0,
    order: [],
    turn: null,
    deadline: null,
    results: [],
    reveal: null,
    log: [],
  };
}

/**
 * A table saved by an older version: fill in house rules added since (and convert renamed ones). A table saved when six
 * seats were the start (no `tenSeats` mark) and still on six opens to ten; the new seats are added at the end, so no
 * seat number moves. A table set back to six afterwards keeps it.
 */
export function restoreTable(saved: PokState): PokState {
  const widen = (r: HouseRules): HouseRules => (!saved.tenSeats && r.maxSeats === 6 ? { ...r, maxSeats: 10 } : r);
  const rules = widen(parseRules(saved.rules));
  return {
    ...saved,
    tenSeats: true,
    rules,
    next: saved.next ? widen(parseRules(saved.next)) : null,
    seats: Array.from({ length: Math.max(saved.seats.length, rules.maxSeats) }, (_, i) => saved.seats[i] ?? null),
  };
}

export const seatIndex = (s: PokState, id: string): number => s.seats.findIndex((x) => x?.id === id);
const between = (s: PokState) => s.phase === 'waiting' || s.phase === 'settled';

/** Players taking part this round, in turn order starting left of the dealer. */
export function participants(s: PokState): number[] {
  const n = s.seats.length;
  const out: number[] = [];
  for (let k = 1; k < n; k++) {
    const i = (s.dealer + k) % n;
    if (s.seats[i]?.inRound) out.push(i);
  }
  return out;
}

function nextOccupied(s: PokState, from: number): number | null {
  const n = s.seats.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    if (s.seats[i]) return i;
  }
  return null;
}

function log(s: PokState, e: Omit<LogEvent, 'round'>) {
  s.log.push({ round: s.round, ...e });
  if (s.log.length > LOG_LIMIT) s.log.splice(0, s.log.length - LOG_LIMIT);
}

function shuffleNew(s: PokState, ctx: GameCtx) {
  s.preDeck = deckString(shuffle(freshDeck(), ctx.rng));
  s.salt = randomHex(ctx.rng, 16);
  s.commit = commitDeck(s.preDeck, s.salt);
  s.deck = [];
  s.ptr = 0;
}

function nextCutter(s: PokState, players: number[]): number {
  if (s.lastCutter !== null) {
    const n = s.seats.length;
    for (let k = 1; k <= n; k++) {
      const j = (s.lastCutter + k) % n;
      if (players.includes(j)) return j;
    }
  }
  return players[0]!;
}

function drawCode(s: PokState): string {
  const c = s.deck[s.ptr];
  if (!c) throw new Error('deck exhausted');
  s.ptr += 1;
  return c;
}

function doCut(s: PokState, n: number, ctx: GameCtx, calc: PokCalculations) {
  s.deck = cutDeck(s.preDeck.split(','), n);
  s.ptr = 0;
  s.cut = n;
  log(s, { k: n ? 'cut' : 'knock', ...(s.cutter !== null ? { seat: s.cutter } : {}), n });
  const players = participants(s);
  const order = [...players, s.dealer];
  for (let pass = 0; pass < 2; pass++) {
    for (const j of order) {
      const c = drawCode(s);
      s.seats[j]!.hand.push(parseCode(c));
      log(s, { k: 'deal', seat: j, c });
    }
  }
  const dealer = s.seats[s.dealer]!;
  if (calc.evaluate(dealer.hand, s.rules).pok) {
    log(s, { k: 'pok', seat: s.dealer });
    settle(s, calc);
    return;
  }
  for (const j of players) {
    const seat = s.seats[j]!;
    if (calc.evaluate(seat.hand, s.rules).pok) {
      seat.revealed = true;
      seat.done = true;
      log(s, { k: 'pok', seat: j });
    }
  }
  s.order = players.filter((j) => !s.seats[j]!.done);
  if (s.order.length) {
    s.phase = 'deciding';
    s.turn = s.order[0]!;
    s.deadline = ctx.now + s.rules.turnSeconds * 1000;
  } else startDealerTurn(s, ctx);
}

function startDealerTurn(s: PokState, ctx: GameCtx) {
  s.phase = 'dealer';
  s.turn = s.dealer;
  s.deadline = ctx.now + s.rules.turnSeconds * 1000;
}

function endTurn(s: PokState, i: number, ctx: GameCtx, calc: PokCalculations) {
  s.seats[i]!.done = true;
  if (s.phase === 'dealer') {
    settle(s, calc);
    return;
  }
  const next = s.order.find((j) => !s.seats[j]!.done);
  if (next === undefined) startDealerTurn(s, ctx);
  else {
    s.turn = next;
    s.deadline = ctx.now + s.rules.turnSeconds * 1000;
  }
}

const unsettled = (s: PokState) => participants(s).filter((j) => !s.results.some((r) => r.seat === j));
const isPok = (s: PokState, j: number, calc: PokCalculations) => calc.evaluate(s.seats[j]!.hand, s.rules).pok;

/** Players still waiting for the dealer who hold `group` cards. A ป๊อก is already face up and beats the dealer anyway. */
export function catchable(s: PokState, group: 2 | 3, calc = shared): number[] {
  return unsettled(s).filter((j) => s.seats[j]!.hand.length === group && !isPok(s, j, calc));
}

/**
 * Pay out `seats` against the dealer's hand as it is now. Chips move one way or the other, never created.
 * Between a person and a bot, the person wins no more than they had at risk: a player their own stack, the
 * dealer (over all bot hands of the round together) the stack they started the round with. A bot's chips are
 * new to the house, so without this a short stack could lose little and win much.
 */
function settleSeats(s: PokState, seats: number[], calc: PokCalculations) {
  const dealer = s.seats[s.dealer]!;
  const dEval = calc.evaluate(dealer.hand, s.rules);
  dealer.revealed = true;
  for (const j of seats) {
    const p = s.seats[j]!;
    p.revealed = true;
    const ev = calc.evaluate(p.hand, s.rules);
    let d = calc.payout(ev, dEval, p.bet);
    if (d < 0) d = 0 - Math.min(-d, p.chips, p.bot && !dealer.bot ? dealerRoomFromBots(s) : Infinity);
    else if (d > 0) d = Math.min(d, dealer.chips, dealer.bot && !p.bot ? p.chips : Infinity);
    p.chips += d;
    dealer.chips -= d;
    s.results.push({ seat: j, id: p.id, label: ev.label, delta: d });
    log(s, { k: 'settle', seat: j, delta: d, label: ev.label });
  }
}

/** How much more a dealer who is a person may take from bots this round, from the hands settled so far. */
function dealerRoomFromBots(s: PokState): number {
  let all = 0;
  let bots = 0;
  for (const r of s.results) {
    all += r.delta;
    if (s.seats[r.seat]?.bot) bots += r.delta;
  }
  const start = s.seats[s.dealer]!.chips + all;
  return Math.max(0, start + bots);
}

/** Settle everyone the dealer has not caught yet, then close the round. */
function settle(s: PokState, calc: PokCalculations) {
  const dealer = s.seats[s.dealer]!;
  settleSeats(s, unsettled(s), calc);
  const dEval = calc.evaluate(dealer.hand, s.rules);
  const delta = -s.results.reduce((a, r) => a + r.delta, 0);
  s.results.push({ seat: s.dealer, id: dealer.id, label: dEval.label, delta });
  log(s, { k: 'settle', seat: s.dealer, delta, label: dEval.label });
  s.phase = 'settled';
  s.turn = null;
  s.deadline = null;
  s.lastCutter = s.cutter;
  s.reveal = {
    round: s.round,
    commit: s.commit,
    preDeck: s.preDeck,
    salt: s.salt,
    cut: s.cut ?? 0,
    dealt: s.deck.slice(0, s.ptr).join(','),
  };
  for (const seat of s.seats) {
    if (seat && seat.bet > seat.chips) seat.bet = seat.chips >= s.rules.minBet ? seat.chips : 0;
  }
  if (s.rules.rotateDealerEvery > 0 && s.round % s.rules.rotateDealerEvery === 0) {
    const n = nextOccupied(s, s.dealer);
    if (n !== null) s.dealer = n;
  }
  if (s.next) useRules(s, s.next);
}

const seatedCount = (s: PokState) => s.seats.filter((x) => x !== null).length;

/**
 * Put new house rules in place between rounds. When the number of seats changes and someone sits past the
 * new end, everyone moves up in order (keeping their chips). Bets that no longer fit move to the nearest
 * allowed amount, or to 0 (sitting out) when the player cannot cover the new minimum.
 */
function useRules(s: PokState, rules: HouseRules) {
  const r = seatedCount(s) > rules.maxSeats ? { ...rules, maxSeats: s.seats.length } : rules;
  if (r.maxSeats !== s.seats.length) {
    const seated = s.seats.flatMap((x, i) => (x ? [i] : []));
    const pack = seated.some((i) => i >= r.maxSeats);
    const map = new Map(seated.map((i, k) => [i, pack ? k : i]));
    const seats: (Seat | null)[] = Array.from({ length: r.maxSeats }, () => null);
    for (const [from, to] of map) seats[to] = s.seats[from]!;
    const at = (i: number | null) => (i === null ? null : (map.get(i) ?? null));
    s.seats = seats;
    s.dealer = at(s.dealer) ?? (seated.length ? map.get(seated[0]!)! : 0);
    s.cutter = at(s.cutter);
    s.lastCutter = at(s.lastCutter);
    s.order = [];
    s.results = s.results.flatMap((x) => (map.has(x.seat) ? [{ ...x, seat: map.get(x.seat)! }] : []));
    if (pack)
      s.log = s.log.map((e) => (e.seat === undefined || !map.has(e.seat) ? e : { ...e, seat: map.get(e.seat)! }));
  }
  s.seats.forEach((x, i) => {
    if (!x || i === s.dealer || x.bet === 0) return;
    const fit = Math.min(Math.max(x.bet, r.minBet), r.maxBet, x.chips);
    x.bet = fit >= r.minBet ? fit : 0;
  });
  s.rules = r;
  s.next = null;
}

const ok = (state: PokState): Result<PokState> => ({ ok: true, state });

export function applyPok(state: PokState, action: PokAction, ctx: GameCtx, calc = shared): Result<PokState> {
  const s = structuredClone(state);
  switch (action.t) {
    case 'sit': {
      if (!between(s)) return reject('in_round', 'รอจบตานี้ก่อนค่อยนั่ง');
      const i = action.seat;
      if (!Number.isInteger(i) || i < 0 || i >= s.seats.length) return reject('bad_seat', 'ไม่มีที่นั่งนี้');
      if (s.seats[i]) return reject('seat_taken', 'มีคนนั่งที่นี่แล้ว');
      if (seatIndex(s, action.id) >= 0) return reject('already_seated', 'คุณนั่งอยู่ที่โต๊ะแล้ว');
      if (!Number.isInteger(action.chips) || action.chips < 0) return reject('bad_chips', 'จำนวนชิปไม่ถูกต้อง');
      const defaultBet = Math.min(s.rules.minBet * 5, s.rules.maxBet, action.chips);
      s.seats[i] = {
        id: action.id,
        name: action.name.slice(0, 40),
        bot: action.bot ?? null,
        chips: action.chips,
        bet: defaultBet >= s.rules.minBet ? defaultBet : 0,
        hand: [],
        inRound: false,
        done: false,
        revealed: false,
        peek: false,
      };
      if (!s.seats[s.dealer]) s.dealer = i;
      return ok(s);
    }
    case 'leave': {
      const i = seatIndex(s, action.id);
      if (i < 0) return reject('not_seated', 'คุณไม่ได้นั่งอยู่ที่โต๊ะ');
      if (!between(s) && s.seats[i]!.inRound) return reject('in_round', 'รอจบตานี้ก่อนค่อยลุก');
      s.seats[i] = null;
      if (i === s.dealer) s.dealer = nextOccupied(s, i) ?? 0;
      return ok(s);
    }
    case 'bet': {
      const i = seatIndex(s, action.id);
      if (i < 0) return reject('not_seated', 'คุณไม่ได้นั่งอยู่ที่โต๊ะ');
      if (!between(s)) return reject('in_round', 'ลงชิปได้ตอนรอแจกเท่านั้น');
      if (i === s.dealer) return reject('dealer_no_bet', 'เจ้ามือไม่ต้องลงชิป');
      const a = action.amount;
      if (!Number.isInteger(a) || (a !== 0 && (a < s.rules.minBet || a > s.rules.maxBet)))
        return reject('bet_range', `ลงชิปได้ ${s.rules.minBet}–${s.rules.maxBet}`);
      if (a > s.seats[i]!.chips) return reject('not_enough', 'ชิปไม่พอ');
      s.seats[i]!.bet = a;
      return ok(s);
    }
    case 'peek': {
      const i = seatIndex(s, action.id);
      if (i < 0) return reject('not_seated', 'คุณไม่ได้นั่งอยู่ที่โต๊ะ');
      s.seats[i]!.peek = action.on;
      return ok(s);
    }
    case 'start': {
      if (!between(s)) return reject('in_round', 'ตานี้เริ่มไปแล้ว');
      if (seatIndex(s, action.id) < 0) return reject('not_seated', 'ต้องนั่งที่โต๊ะก่อน');
      const dealer = s.seats[s.dealer];
      if (!dealer) return reject('no_dealer', 'ยังไม่มีเจ้ามือ');
      if (dealer.chips <= 0) return reject('dealer_broke', 'เจ้ามือชิปหมด');
      s.seats.forEach((x, j) => {
        if (!x) return;
        x.hand = [];
        x.done = false;
        x.revealed = false;
        x.inRound = j === s.dealer || (x.bet >= s.rules.minBet && x.bet <= x.chips);
      });
      const players = participants(s);
      if (!players.length) return reject('no_players', 'ต้องมีผู้เล่นลงชิปอย่างน้อย 1 คน');
      s.round += 1;
      s.results = [];
      s.cut = null;
      s.reshuffles = 0;
      s.order = [];
      shuffleNew(s, ctx);
      if (s.rules.cut) {
        s.cutter = nextCutter(s, players);
        s.phase = 'cut';
        s.turn = s.cutter;
        s.deadline = ctx.now + s.rules.cutSeconds * 1000;
      } else {
        s.cutter = null;
        doCut(s, 0, ctx, calc);
      }
      return ok(s);
    }
    case 'reshuffle': {
      const i = seatIndex(s, action.id);
      if (s.phase !== 'cut' || i !== s.cutter) return reject('not_cutter', 'คนตัดไพ่เท่านั้นที่ขอสับใหม่ได้');
      if (s.reshuffles >= s.rules.reshufflePerRound) return reject('no_reshuffle', 'ขอสับใหม่ครบแล้ว');
      shuffleNew(s, ctx);
      s.reshuffles += 1;
      s.deadline = ctx.now + s.rules.cutSeconds * 1000;
      log(s, { k: 'reshuffle', seat: i });
      return ok(s);
    }
    case 'cut': {
      const i = seatIndex(s, action.id);
      if (s.phase !== 'cut' || i !== s.cutter) return reject('not_cutter', 'ตานี้คุณไม่ได้เป็นคนตัดไพ่');
      if (!Number.isInteger(action.at) || action.at < 0 || action.at > 51) return reject('bad_cut', 'ตัดได้ที่ใบ 0–51');
      doCut(s, action.at, ctx, calc);
      return ok(s);
    }
    case 'draw':
    case 'stand': {
      const i = seatIndex(s, action.id);
      if (i < 0) return reject('not_seated', 'คุณไม่ได้นั่งอยู่ที่โต๊ะ');
      if (!(s.phase === 'deciding' || s.phase === 'dealer') || s.turn !== i)
        return reject('not_your_turn', 'ยังไม่ถึงตาคุณ');
      const seat = s.seats[i]!;
      if (action.t === 'draw') {
        if (seat.hand.length !== 2) return reject('cannot_draw', 'จั่วได้อีกแค่ใบเดียว');
        const c = drawCode(s);
        seat.hand.push(parseCode(c));
        log(s, { k: 'draw', seat: i, c });
      } else log(s, { k: 'stand', seat: i });
      endTurn(s, i, ctx, calc);
      return ok(s);
    }
    case 'catch': {
      const i = seatIndex(s, action.id);
      if (i < 0 || s.phase !== 'dealer' || s.turn !== i) return reject('not_your_turn', 'ยังไม่ถึงตาเจ้ามือ');
      if (!s.rules.dealerCatch) return reject('no_catch', 'วงนี้ไม่ได้เปิดให้เจ้ามือจับ');
      if (s.seats[i]!.hand.length !== 2) return reject('cannot_catch', 'จับได้ก่อนจั่วใบที่สามเท่านั้น');
      if (action.group !== 2 && action.group !== 3) return reject('bad_group', 'จับได้เฉพาะคนที่ถือไพ่ 2 หรือ 3 ใบ');
      const group = catchable(s, action.group, calc);
      if (!group.length) return reject('nobody_to_catch', `ไม่มีคนถือ${action.group === 3 ? 'สาม' : 'สอง'}ใบให้จับ`);
      log(s, { k: 'catch', seat: i, n: action.group });
      settleSeats(s, group, calc);
      // only ป๊อก hands left: the dealer's third card cannot change their result
      if (unsettled(s).every((j) => isPok(s, j, calc))) {
        s.seats[i]!.done = true;
        settle(s, calc);
      } else s.deadline = ctx.now + s.rules.turnSeconds * 1000;
      return ok(s);
    }
    case 'rules': {
      const r = safeRules(action.rules);
      if (!r) return reject('bad_rules', 'กติกาไม่ถูกต้อง');
      const bad = rulesProblem(r);
      if (bad) return bad;
      const seated = seatedCount(s);
      if (seated > r.maxSeats) return reject('too_many_seated', `มีคนนั่งอยู่ ${seated} คน ลดที่นั่งเหลือ ${r.maxSeats} ที่ไม่ได้`);
      if (between(s)) useRules(s, r);
      else s.next = JSON.stringify(r) === JSON.stringify(s.rules) ? null : r;
      return ok(s);
    }
    case 'timeout': {
      if (s.deadline === null || ctx.now < s.deadline) return reject('not_due', 'ยังไม่หมดเวลา');
      if (s.phase === 'cut') {
        doCut(s, 0, ctx, calc);
        return ok(s);
      }
      if ((s.phase === 'deciding' || s.phase === 'dealer') && s.turn !== null) {
        log(s, { k: 'auto', seat: s.turn });
        endTurn(s, s.turn, ctx, calc);
        return ok(s);
      }
      return reject('nothing_due', 'ตอนนี้ไม่มีตาที่ต้องจับเวลา');
    }
    default:
      return reject('unknown_action', 'ไม่รู้จักคำสั่งนี้');
  }
}

export interface SeatView {
  seat: number;
  id: string;
  name: string;
  bot: BotStyle | null;
  chips: number;
  bet: number;
  /** Card codes; `null` is a face-down card. */
  cards: (string | null)[];
  label: string | null;
  inRound: boolean;
  done: boolean;
  peek: boolean;
  dealer: boolean;
}

export interface PokView {
  v: 1;
  you: number | null;
  round: number;
  phase: Phase;
  dealer: number;
  seats: (SeatView | null)[];
  turn: number | null;
  deadline: number | null;
  commit: string | null;
  cutter: number | null;
  cut: number | null;
  reshufflesLeft: number;
  results: RoundResult[];
  reveal: Reveal | null;
  rules: HouseRules;
  /** Rules waiting for this round to end, or null. */
  next: HouseRules | null;
  /** How many players the dealer could catch right now, by cards held (0 when catching is not possible). */
  catchable: { 2: number; 3: number };
  log: LogEvent[];
}

/** What one viewer may see. `viewerId = null` is a spectator. Never includes the deck, salt or hidden hands. */
export function viewPok(
  s: PokState,
  viewerId: string | null,
  calc = shared,
  facts?: { labels: (string | null)[]; catchable: PokView['catchable'] },
): PokView {
  const you = viewerId === null ? -1 : seatIndex(s, viewerId);
  const visible = (i: number) => {
    const x = s.seats[i];
    return !!x && (i === you || x.revealed || (you < 0 && x.peek));
  };
  const seats = s.seats.map((x, i): SeatView | null => {
    if (!x) return null;
    const show = visible(i);
    return {
      seat: i,
      id: x.id,
      name: x.name,
      bot: x.bot,
      chips: x.chips,
      bet: x.bet,
      cards: x.hand.map((c) => (show ? code(c) : null)),
      label: show && x.hand.length >= 2 ? (facts?.labels[i] ?? calc.evaluate(x.hand, s.rules).label) : null,
      inRound: x.inRound,
      done: x.done,
      peek: x.peek,
      dealer: i === s.dealer,
    };
  });
  const log = s.log.slice(-80).map((e) => {
    if (e.c === undefined || (e.seat !== undefined && visible(e.seat))) return { ...e };
    const { c: _hidden, ...rest } = e;
    return rest;
  });
  return {
    v: 1,
    you: you >= 0 ? you : null,
    round: s.round,
    phase: s.phase,
    dealer: s.dealer,
    seats,
    turn: s.turn,
    deadline: s.deadline,
    commit: s.phase === 'waiting' ? null : s.commit,
    cutter: s.cutter,
    cut: s.cut,
    reshufflesLeft: Math.max(0, s.rules.reshufflePerRound - s.reshuffles),
    results: s.results.map((r) => ({ ...r })),
    reveal: s.reveal ? { ...s.reveal } : null,
    rules: s.rules,
    next: s.next,
    catchable:
      s.phase === 'dealer' && s.rules.dealerCatch && s.seats[s.dealer]?.hand.length === 2
        ? (facts?.catchable ?? { 2: catchable(s, 2, calc).length, 3: catchable(s, 3, calc).length })
        : { 2: 0, 3: 0 },
    log,
  };
}
