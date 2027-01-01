import {
  accept,
  type BotStyle,
  type CoreAction,
  type GameCtx,
  type Result,
  type Rng,
  reject,
} from '@tangwong/game-sdk';
import { COLS, type ColorCell, inBoard, ROWS, sameCell } from './board';
import {
  COLORCUE_MIN_PLAYERS,
  COLORCUE_SEATS,
  COLORCUE_SECONDS,
  type ColorCueRules,
  clueProblem,
  REVEAL_WAIT_SECONDS,
  safeColorCueRules,
  tidyClue,
  type Way,
} from './rules';

/**
 * สีไหนเอ่ย: one player (the hinter) picks one of four secret colours and gives a clue; everyone else pins a cell; an
 * optional second clue; a second pin; then the reveal. The secret and the four choices stay on the server until the
 * view says otherwise.
 *
 * A match is a "round" to the host; each hinter's go is a "turn". Once somebody has reached the goal the match plays on
 * until everyone has hinted the same number of times (see `matchDone`), and the highest score wins.
 */
export type ColorCuePhase = 'waiting' | 'pick' | 'guess1' | 'hint2' | 'guess2' | 'reveal' | 'over';

export interface ColorCueSeat {
  id: string;
  name: string;
  bot: BotStyle | null;
}

export interface Pin extends ColorCell {
  seat: number;
  /** The first or the second pin of the turn. */
  n: 1 | 2;
}

export interface Gain {
  sum: number;
  /** A guesser's points for each pin; a hinter's is 0, 0. */
  pins: [number, number];
  /** The hinter: how many pins were inside the 5x5 frame. */
  near: number;
}

export interface TurnLog extends ColorCell {
  name: string;
  clue: string;
  extra: string;
}

export interface ColorCueState {
  v: 1;
  rules: ColorCueRules;
  next: ColorCueRules | null;
  phase: ColorCuePhase;
  /** Matches started at this table. */
  round: number;
  /** Turns of this match, from 1. */
  turn: number;
  seats: (ColorCueSeat | null)[];
  /** Who sets the table up: the first person who sat, then the next person. */
  host: string | null;
  players: number[];
  hinter: number;
  deadline: number | null;
  options: ColorCell[];
  secret: ColorCell | null;
  clue: string;
  extraClue: string;
  /** Whether a second clue was given, once that step is over. */
  extra: 'given' | 'none' | null;
  pins: Pin[];
  /** The cell each guesser has marked but not pinned: pinned for them when the time runs out. */
  aims: (ColorCell | null)[];
  scores: number[];
  gain: (Gain | null)[] | null;
  log: TurnLog[];
  /** A person has done something this turn. */
  acted: boolean;
  /** Turns in a row in which nobody did anything: after everyone's go, the match is abandoned. */
  idle: number;
  /** The seat whose turn was skipped because they gave no clue. */
  skipped: number | null;
  winners: number[];
}

export type ColorCueAction =
  | CoreAction<ColorCueRules>
  | { t: 'setup'; id: string; way?: Way; goal?: number }
  | { t: 'clue'; id: string; opt: number; text?: string }
  | { t: 'more'; id: string; text?: string; skip?: boolean }
  | { t: 'aim'; id: string; c: number; r: number }
  | { t: 'pin'; id: string; c: number; r: number }
  | { t: 'next'; id: string };

const seatsOf = <T>(make: () => T): T[] => Array.from({ length: COLORCUE_SEATS }, make);

export function createColorCue(rules: ColorCueRules): ColorCueState {
  return {
    v: 1,
    rules,
    next: null,
    phase: 'waiting',
    round: 0,
    turn: 0,
    seats: seatsOf(() => null),
    host: null,
    players: [],
    hinter: 0,
    deadline: null,
    options: [],
    secret: null,
    clue: '',
    extraClue: '',
    extra: null,
    pins: [],
    aims: seatsOf(() => null),
    scores: seatsOf(() => 0),
    gain: null,
    log: [],
    acted: false,
    idle: 0,
    skipped: null,
    winners: [],
  };
}

export const restoreColorCue = (saved: ColorCueState): ColorCueState => ({ ...saved, next: saved.next ?? null });

export const colorCueLive = (s: ColorCueState): boolean => s.phase !== 'waiting' && s.phase !== 'over';
export const colorCueSeat = (s: ColorCueState, id: string): number => s.seats.findIndex((x) => x?.id === id);
export const guessersOf = (s: ColorCueState): number[] => s.players.filter((p) => p !== s.hinter);
/** Which pin the current guessing step is about. */
export const pinRound = (phase: ColorCuePhase): 1 | 2 => (phase === 'guess2' || phase === 'reveal' ? 2 : 1);
export const hasPinned = (pins: readonly Pin[], seat: number, n: 1 | 2): boolean =>
  pins.some((p) => p.seat === seat && p.n === n);

/** 3 on the cell, 2 inside the 3x3 frame, 1 inside the 5x5 frame. */
export function pinPoints(pin: ColorCell, secret: ColorCell): number {
  return Math.max(0, 3 - Math.max(Math.abs(pin.c - secret.c), Math.abs(pin.r - secret.r)));
}

/** The match ends once somebody has the goal and everyone has hinted the same number of times. */
export function matchDone(s: ColorCueState): boolean {
  if (s.idle >= s.players.length) return true;
  return s.turn % s.players.length === 0 && s.players.some((p) => s.scores[p]! >= s.rules.goal);
}

/** Turns still to play before everyone has hinted as often as everyone else. */
export const turnsToEven = (s: ColorCueState): number =>
  s.players.length ? (s.players.length - (s.turn % s.players.length)) % s.players.length : 0;

/** Four cells that are easy to tell apart: well apart in hue, and not in the palest or darkest rows. */
function fourOptions(rng: Rng): ColorCell[] {
  const span = COLS - 1;
  const start = rng.int(span);
  return [0, 1, 2, 3].map((i) => ({
    c: (start + Math.floor((i * span) / 4) + rng.int(3)) % span,
    r: 2 + rng.int(ROWS - 4),
  }));
}

const after = (now: number, seconds: number): number => now + seconds * 1000;

function startTurn(s: ColorCueState, ctx: GameCtx): ColorCueState {
  const turn = s.turn + 1;
  return {
    ...s,
    phase: 'pick',
    turn,
    hinter: s.players[(turn - 1) % s.players.length]!,
    deadline: after(ctx.now, s.rules.way === 'say' ? COLORCUE_SECONDS.say : COLORCUE_SECONDS.pick),
    options: fourOptions(ctx.rng),
    secret: null,
    clue: '',
    extraClue: '',
    extra: null,
    pins: [],
    aims: seatsOf(() => null),
    gain: null,
    acted: false,
  };
}

function finish(s: ColorCueState): ColorCueState {
  const top = Math.max(0, ...s.players.map((p) => s.scores[p]!));
  const over: ColorCueState = {
    ...s,
    phase: 'over',
    deadline: null,
    options: [],
    aims: seatsOf(() => null),
    winners: top > 0 ? s.players.filter((p) => s.scores[p] === top) : [],
  };
  return over.next ? { ...over, rules: over.next, next: null } : over;
}

const nextTurn = (s: ColorCueState, ctx: GameCtx): ColorCueState => (matchDone(s) ? finish(s) : startTurn(s, ctx));

function reveal(s: ColorCueState, ctx: GameCtx): ColorCueState {
  const secret = s.secret!;
  const gain: (Gain | null)[] = seatsOf(() => null);
  for (const p of guessersOf(s)) {
    const of = (n: 1 | 2) => {
      const pin = s.pins.find((x) => x.seat === p && x.n === n);
      return pin ? pinPoints(pin, secret) : 0;
    };
    const pins: [number, number] = [of(1), of(2)];
    gain[p] = { sum: pins[0] + pins[1], pins, near: 0 };
  }
  const near = s.pins.filter((pin) => pinPoints(pin, secret) > 0).length;
  gain[s.hinter] = { sum: near, pins: [0, 0], near };
  return {
    ...s,
    phase: 'reveal',
    deadline: after(ctx.now, REVEAL_WAIT_SECONDS),
    gain,
    scores: s.scores.map((x, i) => x + (gain[i]?.sum ?? 0)),
    log: [...s.log, { ...secret, name: s.seats[s.hinter]!.name, clue: s.clue, extra: s.extraClue }],
    idle: s.acted ? 0 : s.idle + 1,
  };
}

/** Move on from a guessing step, whether everyone has pinned or the time is up. */
function closePins(s: ColorCueState, ctx: GameCtx): ColorCueState {
  if (s.phase === 'guess2') return reveal(s, ctx);
  return {
    ...s,
    phase: 'hint2',
    aims: seatsOf(() => null),
    deadline: after(ctx.now, s.rules.way === 'say' ? COLORCUE_SECONDS.say : COLORCUE_SECONDS.hint2),
  };
}

const toGuess2 = (s: ColorCueState, ctx: GameCtx, extraClue: string, extra: 'given' | 'none'): ColorCueState => ({
  ...s,
  phase: 'guess2',
  extraClue,
  extra,
  deadline: after(ctx.now, COLORCUE_SECONDS.guess2),
});

const acting = (s: ColorCueState, seat: number): boolean => s.acted || !s.seats[seat]?.bot;

/** Time is up: skip a hinter who gave nothing, or pin what each late guesser had marked. */
function timeout(s: ColorCueState, ctx: GameCtx): ColorCueState {
  if (s.phase === 'pick') return nextTurn({ ...s, skipped: s.hinter, idle: s.idle + 1 }, ctx);
  if (s.phase === 'hint2') return toGuess2(s, ctx, '', 'none');
  if (s.phase === 'reveal') return nextTurn(s, ctx);
  const n = pinRound(s.phase);
  const pins = [...s.pins];
  let acted = s.acted;
  for (const seat of guessersOf(s)) {
    const aim = s.aims[seat];
    if (!aim || hasPinned(pins, seat, n) || pins.some((p) => sameCell(p, aim))) continue;
    pins.push({ ...aim, seat, n });
    acted = true;
  }
  return closePins({ ...s, pins, acted }, ctx);
}

export function applyColorCue(s: ColorCueState, a: ColorCueAction, ctx: GameCtx): Result<ColorCueState> {
  switch (a.t) {
    case 'sit': {
      if (colorCueLive(s)) return reject('in_round', 'รอจบเกมนี้ก่อนค่อยนั่ง');
      if (!Number.isInteger(a.seat) || a.seat < 0 || a.seat >= COLORCUE_SEATS) return reject('bad_seat', 'ไม่มีที่นั่งนี้');
      if (s.seats[a.seat]) return reject('seat_taken', 'มีคนนั่งที่นี่แล้ว');
      if (colorCueSeat(s, a.id) >= 0) return reject('already_seated', 'คุณนั่งอยู่แล้ว');
      const seats = [...s.seats];
      seats[a.seat] = { id: a.id, name: a.name.slice(0, 40), bot: a.bot };
      // a seat that changes hands starts the next match from nothing
      const scores = s.scores.map((x, i) => (i === a.seat ? 0 : x));
      return accept({ ...s, seats, scores, host: s.host ?? (a.bot ? null : a.id) });
    }
    case 'leave': {
      const me = colorCueSeat(s, a.id);
      if (me < 0) return reject('not_seated', 'คุณไม่ได้นั่งอยู่');
      if (colorCueLive(s)) return reject('in_round', 'รอจบเกมนี้ก่อนค่อยลุก');
      const seats = s.seats.map((x, i) => (i === me ? null : x));
      const host = s.host === a.id ? (seats.find((x) => x && !x.bot)?.id ?? null) : s.host;
      return accept({ ...s, seats, host });
    }
    case 'start': {
      if (colorCueLive(s)) return reject('in_round', 'กำลังเล่นอยู่');
      if (colorCueSeat(s, a.id) < 0) return reject('not_seated', 'ต้องนั่งก่อน');
      const players = s.seats.flatMap((x, i) => (x ? [i] : []));
      if (players.length < COLORCUE_MIN_PLAYERS)
        return reject('need_players', `ต้องมีอย่างน้อย ${COLORCUE_MIN_PLAYERS} คนจึงจะเริ่มได้`);
      const fresh: ColorCueState = {
        ...s,
        round: s.round + 1,
        turn: 0,
        players,
        scores: seatsOf(() => 0),
        log: [],
        idle: 0,
        skipped: null,
        winners: [],
      };
      return accept(startTurn(fresh, ctx));
    }
    case 'rules': {
      const rules = safeColorCueRules(a.rules);
      if (!rules) return reject('bad_rules', 'กติกาไม่ถูกต้อง');
      if (!colorCueLive(s)) return accept({ ...s, rules, next: null });
      return accept({ ...s, next: JSON.stringify(rules) === JSON.stringify(s.rules) ? null : rules });
    }
    case 'setup': {
      if (colorCueLive(s)) return reject('in_round', 'เปลี่ยนได้ตอนตั้งวง');
      if (s.host !== a.id) return reject('not_host', 'เจ้าของวงเป็นคนเลือก');
      const rules = safeColorCueRules({ way: a.way ?? s.rules.way, goal: a.goal ?? s.rules.goal });
      return rules ? accept({ ...s, rules, next: null }) : reject('bad_rules', 'กติกาไม่ถูกต้อง');
    }
    case 'timeout': {
      if (!colorCueLive(s) || s.deadline === null || ctx.now < s.deadline) return reject('not_due', 'ยังไม่หมดเวลา');
      return accept(timeout(s, ctx));
    }
    case 'clue':
    case 'more':
    case 'aim':
    case 'pin':
    case 'next':
      return play(s, a, ctx);
    default:
      return reject('unknown_action', 'ไม่รู้จักคำสั่งนี้');
  }
}

function play(
  s: ColorCueState,
  a: Extract<ColorCueAction, { t: 'clue' | 'more' | 'aim' | 'pin' | 'next' }>,
  ctx: GameCtx,
): Result<ColorCueState> {
  const me = colorCueSeat(s, a.id);
  if (me < 0) return reject('not_seated', 'ต้องนั่งก่อน');
  if (!colorCueLive(s) || !s.players.includes(me)) return reject('not_playing', 'ยังไม่เริ่มเกม');
  const say = s.rules.way === 'say';
  switch (a.t) {
    case 'clue': {
      if (s.phase !== 'pick' || me !== s.hinter) return reject('not_your_turn', 'ยังไม่ถึงตาคุณใบ้');
      const secret = s.options[a.opt];
      if (!secret) return reject('bad_choice', 'เลือกสีลับก่อน');
      const clue = say ? '' : tidyClue(a.text ?? '');
      const problem = say ? null : clueProblem(clue, false);
      if (problem) return reject('bad_clue', problem);
      return accept({
        ...s,
        phase: 'guess1',
        secret,
        clue,
        skipped: null,
        acted: acting(s, me),
        deadline: after(ctx.now, COLORCUE_SECONDS.guess1),
      });
    }
    case 'more': {
      if (s.phase !== 'hint2' || me !== s.hinter) return reject('not_your_turn', 'ยังไม่ถึงตาคุณใบ้');
      const next = { ...s, acted: acting(s, me) };
      const text = say ? '' : tidyClue(a.text ?? '');
      if (a.skip) return accept(toGuess2(next, ctx, '', 'none'));
      const problem = say ? null : clueProblem(text, true);
      if (problem) return reject('bad_clue', problem);
      return accept(toGuess2(next, ctx, text, 'given'));
    }
    case 'aim':
    case 'pin': {
      if ((s.phase !== 'guess1' && s.phase !== 'guess2') || me === s.hinter)
        return reject('not_your_turn', 'ตอนนี้ยังวางหมุดไม่ได้');
      const n = pinRound(s.phase);
      if (hasPinned(s.pins, me, n)) return reject('already_pinned', 'คุณวางหมุดรอบนี้แล้ว');
      const cell = { c: a.c, r: a.r };
      if (!inBoard(cell)) return reject('bad_choice', 'ไม่มีช่องนี้');
      // whoever's pin arrives first has the cell
      if (s.pins.some((p) => sameCell(p, cell))) return reject('taken', 'มีคนวางช่องนี้แล้ว');
      if (a.t === 'aim') {
        const aims = [...s.aims];
        aims[me] = cell;
        return accept({ ...s, aims });
      }
      const placed = { ...s, pins: [...s.pins, { ...cell, seat: me, n }], acted: acting(s, me) };
      const everyone = guessersOf(placed).every((p) => hasPinned(placed.pins, p, n));
      return accept(everyone ? closePins(placed, ctx) : placed);
    }
    case 'next': {
      if (s.phase !== 'reveal') return reject('not_due', 'ยังไม่เฉลย');
      return accept(nextTurn(s, ctx));
    }
  }
}

export interface ColorCueView {
  phase: ColorCuePhase;
  round: number;
  turn: number;
  rules: ColorCueRules;
  next: ColorCueRules | null;
  you: number | null;
  /** The seat that sets the table up, or null. */
  host: number | null;
  seats: (ColorCueSeat | null)[];
  players: number[];
  hinter: number;
  deadline: number | null;
  /** The four secret choices, to the hinter only, while choosing. */
  options: ColorCell[] | null;
  /** To the hinter once chosen; to everyone at the reveal. */
  secret: ColorCell | null;
  clue: string;
  extraClue: string;
  extra: 'given' | 'none' | null;
  pins: Pin[];
  /** The cell I have marked and not yet pinned. */
  aim: ColorCell | null;
  scores: number[];
  gain: (Gain | null)[] | null;
  log: TurnLog[];
  skipped: number | null;
  /** At a reveal: the match ends when this one is left. */
  ending: boolean;
  /** Somebody has the goal and this many turns are left so that everyone has hinted equally; else null. */
  toEven: number | null;
  winners: number[];
}

export function viewColorCue(s: ColorCueState, viewer: string | null): ColorCueView {
  const you = viewer === null ? -1 : colorCueSeat(s, viewer);
  const hinting = colorCueLive(s) && you >= 0 && you === s.hinter;
  const shown = s.phase === 'reveal' || s.phase === 'over';
  const reached = colorCueLive(s) && s.players.some((p) => s.scores[p]! >= s.rules.goal);
  const host = s.seats.findIndex((x) => !!x && x.id === s.host);
  return {
    phase: s.phase,
    round: s.round,
    turn: s.turn,
    rules: s.rules,
    next: s.next,
    you: you >= 0 ? you : null,
    host: host >= 0 ? host : null,
    seats: s.seats,
    players: s.players,
    hinter: s.hinter,
    deadline: s.deadline,
    options: hinting && s.phase === 'pick' ? s.options : null,
    secret: hinting || shown ? s.secret : null,
    clue: s.clue,
    extraClue: s.extraClue,
    extra: s.extra,
    pins: s.pins,
    aim: you >= 0 ? (s.aims[you] ?? null) : null,
    scores: s.scores,
    gain: s.gain,
    log: s.log,
    skipped: s.skipped,
    ending: s.phase === 'reveal' && matchDone(s),
    toEven: reached ? turnsToEven(s) : null,
    winners: s.winners,
  };
}
