import {
  accept,
  type BotStyle,
  type CoreAction,
  type GameCtx,
  type Result,
  type Rng,
  reject,
} from '@tangwong/game-sdk';
import { STUMPS_DEFAULTS, type StumpsRules, safeStumpsRules } from './rules';

/**
 * ตอไม้กลางป่า (stumps). 3–6 players round `players − 1` stumps. Every round all choose in secret and at once: take
 * a stump, steal another player's basket, or store the basket in the burrow (โพรง, safe). A player who stored must
 * rest the next round. Everything resolves together from a snapshot of the baskets at the start of the round.
 *
 *  - A stump picked by exactly one player: that player takes everything on it. Two or more: nobody, it stays.
 *  - A player picked as the target by exactly one thief: the thief takes the target's basket as it was at the start of
 *    the round (what the target gained this round stays theirs). Two or more thieves: nobody. A target that stored
 *    this round has nothing to take.
 *  - Storing moves the start-of-round basket into the burrow.
 *  - Refill: an empty stump gets 2 items from the bag, a stump with items 1. When the bag runs short, which stumps get
 *    the last ones is random. When the last item leaves the bag, one more round is played, then the game ends.
 *  - Score (basket + burrow): each set of แอปเปิ้ล + โอ๊ก + พลัม is worth 5, leftover singles 1 each, ลูกสนทอง 2 each.
 *    A tie goes to more ลูกสนทอง; still tied, the win is shared.
 *
 * Like every module this is a pure reducer: randomness and time come only from `ctx`. The bag order, every player's
 * choice before the reveal and every burrow's contents are secrets that `view` keeps from the others.
 */
export const STUMPS_SEATS = 6;
export const STUMPS_MIN_PLAYERS = 3;
/** The kinds of fruit, in the order every count array uses: แอปเปิ้ล, โอ๊ก, พลัม, ลูกสนทอง. */
export const STUMPS_KINDS = 4;
export const STUMPS_BAG: StumpsCounts = [18, 18, 18, 6];
/** Items on every stump at the start. */
export const STUMPS_START_PER_STUMP = 2;
/** Extra milliseconds on the first deadline after a reveal, so the screen can show the flip. */
export const STUMPS_REVEAL_MS = 3000;
/** Burrow pile stages other players see: 0 empty, 1 = 1–4, 2 = 5–15, 3 = 16–25, 4 = 26 or more. */
export const burrowStage = (n: number): number => (n <= 0 ? 0 : n <= 4 ? 1 : n <= 15 ? 2 : n <= 25 ? 3 : 4);

/** StumpsCounts per kind: [แอปเปิ้ล, โอ๊ก, พลัม, ลูกสนทอง]. */
export type StumpsCounts = [number, number, number, number];
export const zeroCounts = (): StumpsCounts => [0, 0, 0, 0];
export const countTotal = (c: readonly number[]): number => c.reduce((a, b) => a + b, 0);
const add = (a: StumpsCounts, b: StumpsCounts): StumpsCounts => [a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3]];
const sub = (a: StumpsCounts, b: StumpsCounts): StumpsCounts => [a[0] - b[0], a[1] - b[1], a[2] - b[2], a[3] - b[3]];

export type StumpsChoice = { k: 'stump'; n: number } | { k: 'steal'; n: number } | { k: 'store' };
export type StumpsPhase = 'waiting' | 'choose' | 'over';

export interface StumpsSeat {
  id: string;
  name: string;
  bot: BotStyle | null;
}

/** What one round did, public after the reveal. */
export interface StumpsReveal {
  /** In-game round number (1, 2 …). */
  turn: number;
  /** Everyone's choice as revealed (null: rested or not playing). Indexed by seat. */
  choices: (StumpsChoice | null)[];
  /** Per stump: who picked it and what the sole picker took (null: nobody took it). */
  stumps: { by: number[]; took: StumpsCounts | null }[];
  /** Per steal attempt: the thief, the target, what moved, and why nothing moved if so. */
  steals: { thief: number; target: number; got: StumpsCounts; why: 'ok' | 'clash' | 'stored' | 'empty' }[];
  /** Seats whose basket went into the burrow. */
  stored: number[];
  /** Seats that rested. */
  rested: number[];
  /** What each stump got from the bag afterwards. */
  added: StumpsCounts[];
}

export interface StumpsScore {
  /** Basket + burrow per kind. */
  totals: StumpsCounts;
  sets: number;
  points: number;
}

export interface StumpsState {
  v: 1;
  rules: StumpsRules;
  /** Rules set during a game; they take over when it ends. */
  next: StumpsRules | null;
  phase: StumpsPhase;
  /** Games started so far. */
  round: number;
  /** In-game round (1 …), 0 before a game. */
  turn: number;
  seats: (StumpsSeat | null)[];
  /** Seats playing this game, in seat order. */
  players: number[];
  deadline: number | null;
  /** Public: the items on each stump. */
  stumps: StumpsCounts[];
  /** Public: each seat's basket (indexed by seat). */
  baskets: StumpsCounts[];
  /** SECRET (others see a stage only): each seat's burrow. */
  burrows: StumpsCounts[];
  /** Seats that stored last round and must rest this round. */
  rest: boolean[];
  /** SECRET until the reveal: each seat's choice this round. */
  choices: (StumpsChoice | null)[];
  /** SECRET: the bag, next item first (kind numbers 0–3). */
  bag: number[];
  /** The bag has run empty: this is the one last round. */
  lastTurn: boolean;
  last: StumpsReveal | null;
  /** Filled when the game ends. */
  scores: (StumpsScore | null)[] | null;
  winners: number[];
}

export type StumpsAction =
  | CoreAction<StumpsRules>
  // Only TableDO can send this after checking the absent player's connections and grace period.
  | { t: 'resign'; id: string }
  | { t: 'pick'; id: string; k: StumpsChoice['k']; n?: number };

const blanks = <T>(f: () => T): T[] => Array.from({ length: STUMPS_SEATS }, f);

export function createStumps(rules: StumpsRules): StumpsState {
  return {
    v: 1,
    rules,
    next: null,
    phase: 'waiting',
    round: 0,
    turn: 0,
    seats: blanks(() => null),
    players: [],
    deadline: null,
    stumps: [],
    baskets: blanks(zeroCounts),
    burrows: blanks(zeroCounts),
    rest: blanks(() => false),
    choices: blanks(() => null),
    bag: [],
    lastTurn: false,
    last: null,
    scores: null,
    winners: [],
  };
}

/** Tables saved by an older version: nothing to fill in yet, but keep the hook for later fields. */
export const restoreStumps = (saved: StumpsState): StumpsState => ({ ...saved, next: saved.next ?? null });

export const stumpsSeat = (s: StumpsState, id: string): number => s.seats.findIndex((x) => x?.id === id);
const seated = (s: StumpsState): number[] => s.seats.flatMap((x, i) => (x ? [i] : []));
const isLive = (s: StumpsState) => s.phase === 'choose';
const limit = (s: StumpsState, now: number, extra = 0): number | null =>
  s.rules.seconds ? now + s.rules.seconds * 1000 + extra : null;

function shuffled<T>(items: T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Points for one seat: sets of three kinds are worth 5, leftover singles 1 each, golden cones 2 each. */
export function stumpsScoreOf(totals: StumpsCounts): StumpsScore {
  const sets = Math.min(totals[0], totals[1], totals[2]);
  const singles = totals[0] - sets + (totals[1] - sets) + (totals[2] - sets);
  return { totals, sets, points: sets * 5 + singles + totals[3] * 2 };
}

/** Seats that choose this round: the players who are not resting. */
export const stumpsChoosers = (s: StumpsState): number[] => s.players.filter((p) => !s.rest[p]);

/** Every valid choice a seat has this round. */
export function stumpsOptions(s: StumpsState, seat: number): StumpsChoice[] {
  const out: StumpsChoice[] = s.stumps.map((_, n) => ({ k: 'stump', n }));
  for (const p of s.players) if (p !== seat) out.push({ k: 'steal', n: p });
  out.push({ k: 'store' });
  return out;
}

function deal(s: StumpsState, ctx: GameCtx): StumpsState {
  const players = seated(s);
  const bag = shuffled(
    STUMPS_BAG.flatMap((n, k) => Array.from({ length: n }, () => k)),
    ctx.rng,
  );
  const stumps: StumpsCounts[] = players.slice(1).map(() => zeroCounts());
  for (const st of stumps) for (let i = 0; i < STUMPS_START_PER_STUMP; i++) st[bag.shift()!]!++;
  return {
    ...s,
    phase: 'choose',
    round: s.round + 1,
    turn: 1,
    players,
    deadline: limit(s, ctx.now),
    stumps,
    baskets: blanks(zeroCounts),
    burrows: blanks(zeroCounts),
    rest: blanks(() => false),
    choices: blanks(() => null),
    bag,
    lastTurn: false,
    last: null,
    scores: null,
    winners: [],
  };
}

/** Resolve the round from the snapshot, refill the stumps, then start the next round or end the game. */
function resolve(s: StumpsState, ctx: GameCtx): StumpsState {
  const start = s.baskets.map((b) => [...b] as StumpsCounts);
  const byPlayer = (p: number): StumpsChoice | null => (s.rest[p] ? null : s.choices[p]!);
  const baskets = s.baskets.map((b) => [...b] as StumpsCounts);
  const burrows = s.burrows.map((b) => [...b] as StumpsCounts);
  const stumps = s.stumps.map((c) => [...c] as StumpsCounts);
  const reveal: StumpsReveal = {
    turn: s.turn,
    choices: blanks(() => null),
    stumps: [],
    steals: [],
    stored: [],
    rested: s.players.filter((p) => s.rest[p]),
    added: [],
  };
  for (const p of s.players) reveal.choices[p] = byPlayer(p);

  // stumps: taken only when exactly one player picked them
  stumps.forEach((items, n) => {
    const by = s.players.filter((p) => {
      const c = byPlayer(p);
      return c?.k === 'stump' && c.n === n;
    });
    let took: StumpsCounts | null = null;
    if (by.length === 1) {
      took = items;
      baskets[by[0]!] = add(baskets[by[0]!]!, items);
      stumps[n] = zeroCounts();
    }
    reveal.stumps.push({ by, took });
  });
  // steals from the snapshot: exactly one thief, and the target did not store
  for (const target of s.players) {
    const thieves = s.players.filter((p) => {
      const c = byPlayer(p);
      return c?.k === 'steal' && c.n === target;
    });
    const storing = byPlayer(target)?.k === 'store';
    for (const thief of thieves) {
      let why: StumpsReveal['steals'][number]['why'] = 'ok';
      if (thieves.length > 1) why = 'clash';
      else if (storing) why = 'stored';
      else if (countTotal(start[target]!) === 0) why = 'empty';
      const got = why === 'ok' ? start[target]! : zeroCounts();
      if (why === 'ok') {
        baskets[thief] = add(baskets[thief]!, got);
        baskets[target] = sub(baskets[target]!, got);
      }
      reveal.steals.push({ thief, target, got, why });
    }
  }
  // storing: the start-of-round basket goes into the burrow
  for (const p of s.players) {
    if (byPlayer(p)?.k !== 'store') continue;
    burrows[p] = add(burrows[p]!, start[p]!);
    baskets[p] = sub(baskets[p]!, start[p]!);
    reveal.stored.push(p);
  }
  const rest = blanks(() => false);
  for (const p of reveal.stored) rest[p] = true;

  // the game was already on its last round: it ends here
  const bag = [...s.bag];
  if (s.lastTurn)
    return finish({ ...s, baskets, burrows, stumps, rest, last: { ...reveal, added: stumps.map(zeroCounts) } });
  // refill: 2 for an empty stump, 1 for one with items; a short bag is shared out at random
  const want = stumps.flatMap((items, n) => Array.from({ length: countTotal(items) === 0 ? 2 : 1 }, () => n));
  const slots = want.length > bag.length ? shuffled(want, ctx.rng).slice(0, bag.length) : want;
  const added: StumpsCounts[] = stumps.map(zeroCounts);
  for (const n of slots) {
    const kind = bag.shift()!;
    stumps[n]![kind]!++;
    added[n]![kind]!++;
  }
  const next: StumpsState = {
    ...s,
    baskets,
    burrows,
    stumps,
    rest,
    bag,
    choices: blanks(() => null),
    turn: s.turn + 1,
    lastTurn: bag.length === 0,
    last: { ...reveal, added },
    deadline: limit(s, ctx.now, STUMPS_REVEAL_MS),
  };
  // if nobody can choose (all of them are resting) that round passes at once
  return stumpsChoosers(next).length === 0 ? resolve(next, ctx) : next;
}

function finish(s: StumpsState): StumpsState {
  const scores: (StumpsScore | null)[] = blanks(() => null);
  for (const p of s.players) scores[p] = stumpsScoreOf(add(s.baskets[p]!, s.burrows[p]!));
  const top = Math.max(...s.players.map((p) => scores[p]!.points));
  const tied = s.players.filter((p) => scores[p]!.points === top);
  const cones = Math.max(...tied.map((p) => scores[p]!.totals[3]));
  const winners = tied.filter((p) => scores[p]!.totals[3] === cones);
  const over: StumpsState = {
    ...s,
    phase: 'over',
    deadline: null,
    choices: blanks(() => null),
    rest: blanks(() => false),
    scores,
    winners,
  };
  return over.next ? { ...over, rules: over.next, next: null } : over;
}

/** A random valid choice for every chooser who has not chosen (the timer ran out). */
function fillRandom(s: StumpsState, ctx: GameCtx): StumpsState {
  const choices = [...s.choices];
  for (const p of stumpsChoosers(s)) {
    if (choices[p]) continue;
    const opts = stumpsOptions(s, p);
    choices[p] = opts[ctx.rng.int(opts.length)]!;
  }
  return { ...s, choices };
}

function validate(s: StumpsState, me: number, k: string, n: number | undefined): StumpsChoice | null {
  if (k === 'store') return { k: 'store' };
  if (n === undefined || !Number.isInteger(n)) return null;
  if (k === 'stump') return n >= 0 && n < s.stumps.length ? { k: 'stump', n } : null;
  if (k === 'steal') return n !== me && s.players.includes(n) ? { k: 'steal', n } : null;
  return null;
}

export function applyStumps(s: StumpsState, a: StumpsAction, ctx: GameCtx): Result<StumpsState> {
  switch (a.t) {
    case 'sit': {
      if (isLive(s)) return reject('in_round', 'รอจบเกมนี้ก่อนค่อยนั่ง');
      if (!Number.isInteger(a.seat) || a.seat < 0 || a.seat >= STUMPS_SEATS) return reject('bad_seat', 'ไม่มีที่นั่งนี้');
      if (s.seats[a.seat]) return reject('seat_taken', 'มีคนนั่งที่นี่แล้ว');
      if (stumpsSeat(s, a.id) >= 0) return reject('already_seated', 'คุณนั่งอยู่แล้ว');
      const seats = [...s.seats];
      seats[a.seat] = { id: a.id, name: a.name.slice(0, 40), bot: a.bot };
      return accept({ ...s, seats });
    }
    case 'leave': {
      const me = stumpsSeat(s, a.id);
      if (me < 0) return reject('not_seated', 'คุณไม่ได้นั่งอยู่');
      if (isLive(s)) return reject('in_round', 'รอจบเกมนี้ก่อนค่อยลุก');
      return accept({ ...s, seats: s.seats.map((x, i) => (i === me ? null : x)) });
    }
    case 'start': {
      if (isLive(s)) return reject('in_round', 'กำลังเล่นอยู่');
      if (stumpsSeat(s, a.id) < 0) return reject('not_seated', 'ต้องนั่งก่อน');
      if (seated(s).length < STUMPS_MIN_PLAYERS)
        return reject('need_players', `ต้องมีอย่างน้อย ${STUMPS_MIN_PLAYERS} คน เติมบอทได้`);
      return accept(deal(s, ctx));
    }
    case 'rules': {
      const rules = safeStumpsRules(a.rules);
      if (!rules) return reject('bad_rules', 'กติกาไม่ถูกต้อง');
      if (!isLive(s)) return accept({ ...s, rules, next: null });
      return accept({ ...s, next: JSON.stringify(rules) === JSON.stringify(s.rules) ? null : rules });
    }
    case 'resign': {
      // A multiplayer table has no single opponent to award a win to. Keep all picks and resume with
      // the normal clock for this game only, including later turns if the absent player never returns.
      const seat = stumpsSeat(s, a.id);
      if (!isLive(s) || s.deadline !== null || !s.players.includes(seat) || s.seats[seat]?.bot)
        return reject('cannot_claim', 'เริ่มจับเวลาแทนผู้เล่นที่ไม่อยู่ไม่ได้');
      const timed = { ...s, rules: STUMPS_DEFAULTS, next: s.next ?? s.rules };
      return accept({ ...timed, deadline: limit(timed, ctx.now) });
    }
    case 'timeout': {
      if (!isLive(s) || s.deadline === null || ctx.now < s.deadline) return reject('not_due', 'ยังไม่หมดเวลา');
      return accept(resolve(fillRandom(s, ctx), ctx));
    }
    case 'pick': {
      const me = stumpsSeat(s, a.id);
      if (me < 0) return reject('not_seated', 'ต้องนั่งก่อน');
      if (!isLive(s)) return reject('not_playing', 'ยังไม่เริ่มเกม');
      if (!s.players.includes(me)) return reject('not_playing', 'คุณไม่ได้เล่นเกมนี้');
      if (s.rest[me]) return reject('resting', 'รอบนี้คุณต้องพัก (เพิ่งเก็บเข้าโพรง)');
      const choice = validate(s, me, a.k, a.n);
      if (!choice) return reject('bad_choice', 'เลือกแบบนี้ไม่ได้');
      const choices = [...s.choices];
      choices[me] = choice;
      const placed = { ...s, choices };
      // the round opens as soon as everyone who may choose has chosen
      return accept(stumpsChoosers(placed).every((p) => choices[p]) ? resolve(placed, ctx) : placed);
    }
    default:
      return reject('unknown_action', 'ไม่รู้จักคำสั่งนี้');
  }
}

export interface StumpsView {
  phase: StumpsPhase;
  round: number;
  turn: number;
  rules: StumpsRules;
  next: StumpsRules | null;
  /** Your seat, or null for a spectator. */
  you: number | null;
  seats: (StumpsSeat | null)[];
  players: number[];
  deadline: number | null;
  stumps: StumpsCounts[];
  baskets: StumpsCounts[];
  /** Your own burrow per kind (null for a spectator). */
  mine: StumpsCounts | null;
  /** The pile stage 0–4 of every seat's burrow. */
  stages: number[];
  /** Every burrow per kind: only once the game is over. */
  burrows: StumpsCounts[] | null;
  rest: boolean[];
  /** Who has chosen this round (not what). */
  chosen: boolean[];
  /** Your own choice so far. */
  choice: StumpsChoice | null;
  /** Items left in the bag (not their kinds). */
  bagLeft: number;
  lastTurn: boolean;
  last: StumpsReveal | null;
  scores: (StumpsScore | null)[] | null;
  winners: number[];
}

/** One viewer's table: public stumps and baskets, a burrow stage per seat, and only your own burrow and choice in full. */
export function viewStumps(s: StumpsState, viewer: string | null): StumpsView {
  const you = viewer === null ? -1 : stumpsSeat(s, viewer);
  const over = s.phase === 'over';
  return {
    phase: s.phase,
    round: s.round,
    turn: s.turn,
    rules: s.rules,
    next: s.next,
    you: you >= 0 ? you : null,
    seats: s.seats,
    players: s.players,
    deadline: s.deadline,
    stumps: s.stumps,
    baskets: s.baskets,
    mine: you >= 0 ? s.burrows[you]! : null,
    stages: s.burrows.map((b) => burrowStage(countTotal(b))),
    burrows: over ? s.burrows : null,
    rest: s.rest,
    chosen: s.choices.map((c) => c !== null),
    choice: you >= 0 ? s.choices[you]! : null,
    bagLeft: s.bag.length,
    lastTurn: s.lastTurn,
    last: s.last,
    scores: s.scores,
    winners: s.winners,
  };
}
