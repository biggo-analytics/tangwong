import {
  type BotStyle,
  type Card,
  code,
  commitDeck,
  type DealProof,
  deckString,
  freshDeck,
  type GameCtx,
  parseCode,
  type Result,
  randomHex,
  reject,
  shuffle,
} from '@tangwong/game-sdk';
import * as v from 'valibot';
import {
  cardPoints,
  cards,
  codes,
  cover,
  isSpeto,
  layoffGroup,
  meldKind,
  meldsWith,
  sortMeld,
  sumPoints,
  without,
} from './meld';

/**
 * Dummy (ดัมมี่), the Thai rummy, as a pure reducer. Default rules follow docs/design/games/dummy.md:
 * the points game played in apps and at home, with the head card, สเปโต, born rule, knock types and
 * the common discard penalties. Scores are match points, never chips.
 */
const int = (min: number, max: number) => v.pipe(v.number(), v.integer(), v.minValue(min), v.maxValue(max));
export const DummyRulesSchema = v.object({
  maxSeats: v.optional(int(2, 4), 4),
  turnSeconds: v.optional(int(15, 180), 45),
  /** First player to reach this total wins the match. */
  target: v.optional(int(100, 5000), 500),
  knockBonus: v.optional(int(0, 200), 50),
  headBonus: v.optional(int(0, 200), 50),
  penalty: v.optional(int(0, 200), 50),
  /** Variant: allow laying down melds from hand before being born. */
  meldBeforeBorn: v.optional(v.boolean(), false),
});
export type DummyRules = v.InferOutput<typeof DummyRulesSchema>;
export const parseDummyRules = (input: unknown): DummyRules => v.parse(DummyRulesSchema, input ?? {});
/** Validate rules that came from outside, or null when they are out of range. */
export function safeDummyRules(input: unknown): DummyRules | null {
  const r = v.safeParse(DummyRulesSchema, input);
  return r.success ? r.output : null;
}

export const DEAL_SIZE: Record<number, number> = { 2: 11, 3: 9, 4: 7 };
const LOG_LIMIT = 300;

export interface DSeat {
  id: string;
  name: string;
  bot: BotStyle | null;
  hand: string[];
  /** Became "born" (เกิด) by melding a card picked from the discard pile. */
  born: boolean;
  bornTurn: number;
  gotHead: boolean;
  /** Penalties this hand (each costs `rules.penalty`). */
  pen: number;
  total: number;
}
/** A meld on the table. `by[i]` is the seat that placed `cards[i]`; points go to whoever placed the card. */
export interface DMeld {
  owner: number;
  cards: string[];
  by: number[];
}
/** A discarded card. `open` is the penalty window, which closes when the discarder's next turn starts. */
export interface DPile {
  c: string;
  by: number;
  open: boolean;
  /** The card could have been laid off on a meld when it was discarded (ทิ้งมี่). */
  mi: boolean;
}
export type DPhase = 'waiting' | 'play' | 'handover' | 'matchover';
export type DStep = 'take' | 'play' | 'last';

export interface DResultRow {
  seat: number;
  id: string;
  name: string;
  table: number;
  bonus: number;
  deadwood: number;
  pen: number;
  score: number;
  total: number;
  hand: string[];
}
export interface DHandResult {
  hand: number;
  how: 'knock' | 'stock';
  knocker: number | null;
  label: string;
  mult: number;
  last: string | null;
  rows: DResultRow[];
  winner: number;
}
export interface DLog {
  hand: number;
  k: 'deal' | 'draw' | 'pick' | 'meld' | 'layoff' | 'discard' | 'knock' | 'stock' | 'penalty' | 'auto';
  seat?: number;
  c?: string;
  n?: number;
  label?: string;
}

export interface DummyState {
  v: 1;
  rules: DummyRules;
  /** Rules the house set during a hand. They take over when the hand ends. */
  next: DummyRules | null;
  hand: number;
  phase: DPhase;
  seats: (DSeat | null)[];
  /** Server-only until the hand is revealed. */
  stock: string[];
  pile: DPile[];
  melds: DMeld[];
  head: string;
  turn: number | null;
  step: DStep;
  turnNo: number;
  deadline: number | null;
  starter: number;
  /** What the current player took this turn, for the fool-discard penalty. */
  took: { at: number; count: number; from: number } | null;
  preDeck: string;
  salt: string;
  commit: string;
  reveal: (DealProof & { hand: number }) | null;
  result: DHandResult | null;
  winner: number | null;
  log: DLog[];
}

export type DummyAction =
  | { t: 'sit'; seat: number; id: string; name: string; bot?: BotStyle | null }
  | { t: 'leave'; id: string }
  | { t: 'start'; id: string }
  | { t: 'draw'; id: string }
  | { t: 'pick'; id: string; at: number; with: string[] }
  | { t: 'meld'; id: string; cards: string[] }
  | { t: 'layoff'; id: string; meld: number; cards: string[] }
  | { t: 'discard'; id: string; card: string }
  | {
      t: 'knock';
      id: string;
      pick?: { at: number; with: string[] } | undefined;
      melds: string[][];
      layoffs: { meld: number; cards: string[] }[];
      last: string;
    }
  | { t: 'end'; id: string }
  /** The house owner (or a moderator) changes the rules. Applies now between hands, else when this hand ends. */
  | { t: 'rules'; rules: DummyRules }
  | { t: 'timeout' };

export function createDummy(rules: DummyRules = parseDummyRules({})): DummyState {
  return {
    v: 1,
    rules,
    next: null,
    hand: 0,
    phase: 'waiting',
    seats: Array.from({ length: rules.maxSeats }, () => null),
    stock: [],
    pile: [],
    melds: [],
    head: '',
    turn: null,
    step: 'take',
    turnNo: 0,
    deadline: null,
    starter: 0,
    took: null,
    preDeck: '',
    salt: '',
    commit: '',
    reveal: null,
    result: null,
    winner: null,
    log: [],
  };
}

/** A table saved by an older version: fill in rules added since. */
export const restoreDummy = (saved: DummyState): DummyState => ({
  ...saved,
  rules: parseDummyRules(saved.rules),
  next: saved.next ? parseDummyRules(saved.next) : null,
});

export const dummySeat = (s: DummyState, id: string): number => s.seats.findIndex((x) => x?.id === id);
const seated = (s: DummyState) => s.seats.flatMap((x, i) => (x ? [i] : []));
const between = (s: DummyState) => s.phase !== 'play';

function nextSeat(s: DummyState, from: number): number {
  const n = s.seats.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    if (s.seats[i]) return i;
  }
  return from;
}

function log(s: DummyState, e: Omit<DLog, 'hand'>): DLog[] {
  const out = [...s.log, { hand: s.hand, ...e }];
  return out.length > LOG_LIMIT ? out.slice(-LOG_LIMIT) : out;
}

function setSeat(s: DummyState, i: number, patch: Partial<DSeat>): DummyState {
  return { ...s, seats: s.seats.map((x, k) => (k === i && x ? { ...x, ...patch } : x)) };
}

function penalize(s: DummyState, seat: number, label: string): DummyState {
  const x = s.seats[seat];
  if (!x) return s;
  return { ...setSeat(s, seat, { pen: x.pen + 1 }), log: log(s, { k: 'penalty', seat, label, n: -s.rules.penalty }) };
}

function beginTurn(s: DummyState, seat: number, now: number): DummyState {
  return {
    ...s,
    turn: seat,
    step: s.stock.length > 0 ? 'take' : 'last',
    turnNo: s.turnNo + 1,
    deadline: now + s.rules.turnSeconds * 1000,
    took: null,
    // A discarder's penalty windows close when their own next turn starts.
    pile: s.pile.map((p) => (p.by === seat && p.open ? { ...p, open: false } : p)),
  };
}

function start(s: DummyState, id: string, ctx: GameCtx): Result<DummyState> {
  if (!between(s)) return reject('in_progress', 'กำลังเล่นอยู่');
  const me = dummySeat(s, id);
  if (me < 0) return reject('not_seated', 'ต้องนั่งที่วงก่อน');
  const players = seated(s);
  if (players.length < 2) return reject('need_players', 'ต้องมีอย่างน้อย 2 คน เติมบอทได้');
  const fresh = s.phase === 'matchover' || s.phase === 'waiting';
  const starter = fresh
    ? me
    : s.result && s.seats[s.result.knocker ?? s.result.winner]
      ? (s.result.knocker ?? s.result.winner)
      : me;
  const preDeck = deckString(shuffle(freshDeck(), ctx.rng));
  const salt = randomHex(ctx.rng, 16);
  const deck = preDeck.split(',');
  const order = [starter];
  for (let i = nextSeat(s, starter); i !== starter; i = nextSeat(s, i)) order.push(i);
  const size = DEAL_SIZE[order.length] ?? 7;
  const hands = new Map<number, string[]>(order.map((i) => [i, []]));
  let ptr = 0;
  for (let k = 0; k < size; k++) for (const i of order) hands.get(i)!.push(deck[ptr++]!);
  const head = deck[ptr++]!;
  const hand = s.hand + 1;
  let next: DummyState = {
    ...s,
    hand,
    phase: 'play',
    seats: s.seats.map((x, i) =>
      x
        ? {
            ...x,
            hand: hands.get(i) ?? [],
            born: false,
            bornTurn: -1,
            gotHead: false,
            pen: 0,
            total: fresh ? 0 : x.total,
          }
        : x,
    ),
    stock: deck.slice(ptr),
    pile: [{ c: head, by: -1, open: false, mi: false }],
    melds: [],
    head,
    starter,
    turnNo: 0,
    preDeck,
    salt,
    commit: commitDeck(preDeck, salt),
    reveal: null,
    result: null,
    winner: null,
  };
  next = { ...next, log: log(next, { k: 'deal', seat: starter, c: head, n: size }) };
  return { ok: true, state: beginTurn(next, starter, ctx.now) };
}

type Turn = { s: DummyState; me: number; seat: DSeat };
function myTurn(s: DummyState, id: string): Turn | ReturnType<typeof reject> {
  if (s.phase !== 'play') return reject('not_playing', 'ยังไม่เริ่มตา');
  const me = dummySeat(s, id);
  if (me < 0) return reject('not_seated', 'ต้องนั่งที่วงก่อน');
  if (s.turn !== me) return reject('not_your_turn', 'ยังไม่ถึงตาคุณ');
  return { s, me, seat: s.seats[me]! };
}

function parseAll(list: readonly string[]): Card[] | null {
  try {
    return cards(list);
  } catch {
    return null;
  }
}

/** Ways to meld pile card `at` with cards from hand (plus the cards above it, which come along). */
export function pickOptions(s: DummyState, seat: number, at: number): string[][] {
  const x = s.seats[seat];
  if (!x || at < 0 || at >= s.pile.length) return [];
  const hand = cards(x.hand);
  const target = parseCode(s.pile[at]!.c);
  const above = s.pile.slice(at + 1).map((p) => parseCode(p.c));
  const pool = [target, ...hand, ...above];
  const out: string[][] = [];
  const seen = new Set<string>();
  for (const m of meldsWith(target, pool)) {
    const others = m.filter((c) => !(c.r === target.r && c.s === target.s));
    if (!others.some((c) => hand.some((h) => h.r === c.r && h.s === c.s))) continue;
    const key = codes(sortMeld(others)).join(',');
    if (!seen.has(key)) {
      seen.add(key);
      out.push(codes(sortMeld(others)));
    }
  }
  return out;
}

/** The reducer owns rejection precedence and attribution, even for atomic
 * knocks. A null result means a malformed card code. A missing card and an
 * invalid group are separate facts: different actions check them in different orders. */
function placement(hand: string[], list: string[], fixed: string[], above: string[]) {
  const added = parseAll(list);
  if (!added) return null;
  const pool = cards([...hand, ...above]);
  const rest = without(pool, added);
  const group = [...cards(fixed), ...added];
  return {
    fromHand: list.some((c) => hand.includes(c)),
    rest: rest && codes(rest),
    sorted: meldKind(group) ? codes(sortMeld(group)) : null,
  };
}

export interface DummyCalculations {
  placement: typeof placement;
  batch?: (
    hand: string[],
    table: DummyState['melds'],
    action: Extract<DummyAction, { t: 'knock' }>,
  ) => { rest: string[]; sorted: string[] }[] | null;
  score: typeof scoreHand;
}

function doPick(
  t: Turn,
  at: number,
  withCodes: string[],
  forKnock: boolean,
  calc: DummyCalculations,
): Result<DummyState> {
  let { s } = t;
  const { me, seat } = t;
  if (s.step !== 'take' && !(s.step === 'last' && forKnock))
    return reject(
      s.step === 'last' ? 'stock_out' : 'already_took',
      s.step === 'last' ? 'กองจั่วหมดแล้ว เก็บได้เฉพาะเพื่อน็อค' : 'จั่วหรือเก็บไปแล้วในตานี้',
    );
  if (!Number.isInteger(at) || at < 0 || at >= s.pile.length) return reject('bad_pick', 'ไม่มีไพ่ใบนี้ในกองกลาง');
  const taken = s.pile.slice(at);
  const placed = calc.placement(
    seat.hand,
    withCodes,
    [taken[0]!.c],
    taken.slice(1).map((p) => p.c),
  );
  if (!placed || withCodes.length < 2) return reject('bad_pick', 'ต้องเลือกไพ่ในมืออย่างน้อย 2 ใบมาเกิดกับใบที่เก็บ');
  const { rest, sorted, fromHand } = placed;
  if (!rest) return reject('bad_pick', 'ไพ่ที่เลือกไม่อยู่ในมือ');
  if (!fromHand) return reject('bad_pick', 'ต้องใช้ไพ่ในมืออย่างน้อย 1 ใบ');
  if (!sorted) return reject('bad_meld', 'ไพ่ที่เลือกเกิดกับใบนี้ไม่ได้');
  if (!forKnock && rest.length < 1) return reject('keep_one', 'ต้องเหลือไพ่ไว้ทิ้งอย่างน้อย 1 ใบ');

  // Penalties for discarders whose cards fed this meld (their windows must still be open).
  const fromPile = taken.flatMap((p, i) =>
    i === 0 || withCodes.includes(p.c) ? [{ idx: at + i, c: parseCode(p.c) }] : [],
  );
  const isHead = (idx: number) => idx === 0 && s.pile[0]?.by === -1;
  const special = fromPile.find((p) => isHead(p.idx) || isSpeto(p.c));
  if (special && fromPile.length >= 2)
    for (const p of fromPile.slice(1)) {
      const e = s.pile[p.idx]!;
      if (e.open && e.by >= 0) s = penalize(s, e.by, isHead(special.idx) ? 'ทิ้งปี้หัว' : 'ทิ้งปี้สเปโต');
    }
  const te = s.pile[at]!;
  if (te.mi && te.open && te.by >= 0) s = penalize(s, te.by, 'ทิ้งมี่');

  const x = s.seats[me]!;
  s = setSeat(s, me, {
    hand: rest,
    born: true,
    bornTurn: x.born ? x.bornTurn : s.turnNo,
    gotHead: x.gotHead || isHead(at),
  });
  return {
    ok: true,
    state: {
      ...s,
      pile: s.pile.slice(0, at),
      melds: [...s.melds, { owner: me, cards: sorted, by: sorted.map(() => me) }],
      step: 'play',
      took: { at, count: taken.length, from: taken.length === 1 ? te.by : -1 },
      log: log(s, { k: 'pick', seat: me, c: te.c, n: taken.length, label: isHead(at) ? 'เก็บหัว' : undefined }),
    },
  };
}

function doMeld(
  s: DummyState,
  me: number,
  list: string[],
  forKnock: boolean,
  calc: DummyCalculations,
  prepared?: { rest: string[]; sorted: string[] },
): Result<DummyState> {
  const x = s.seats[me]!;
  if (!x.born && !forKnock && !s.rules.meldBeforeBorn) return reject('not_born', 'ต้องเกิดก่อน (เก็บไพ่จากกองกลางมาเกิด)');
  const placed = prepared ?? calc.placement(x.hand, list, [], []);
  const sorted = placed?.sorted;
  if (!placed || !sorted) return reject('bad_meld', 'ไพ่ชุดนี้เกิดไม่ได้');
  const rest = placed.rest;
  if (!rest) return reject('not_in_hand', 'ไพ่ไม่อยู่ในมือ');
  if (!forKnock && rest.length < 1) return reject('keep_one', 'ต้องเหลือไพ่ไว้ทิ้งอย่างน้อย 1 ใบ');
  return {
    ok: true,
    state: {
      ...setSeat(s, me, { hand: rest, born: true, bornTurn: x.born ? x.bornTurn : s.turnNo }),
      melds: [...s.melds, { owner: me, cards: sorted, by: sorted.map(() => me) }],
      log: log(s, { k: 'meld', seat: me, c: sorted.join(' ') }),
    },
  };
}

function doLayoff(
  s: DummyState,
  me: number,
  idx: number,
  list: string[],
  forKnock: boolean,
  calc: DummyCalculations,
  prepared?: { rest: string[]; sorted: string[] },
): Result<DummyState> {
  const x = s.seats[me]!;
  if (!x.born && !forKnock) return reject('not_born', 'ต้องเกิดก่อนถึงจะฝากได้');
  const meld = s.melds[idx];
  if (!meld) return reject('no_meld', 'ไม่มีชุดนี้บนโต๊ะ');
  const placed = prepared ?? calc.placement(x.hand, list, meld.cards, []);
  if (!placed || list.length === 0) return reject('bad_layoff', 'เลือกไพ่ที่จะฝาก');
  const { rest, sorted } = placed;
  if (!rest) return reject('not_in_hand', 'ไพ่ไม่อยู่ในมือ');
  if (!forKnock && rest.length < 1) return reject('keep_one', 'ต้องเหลือไพ่ไว้ทิ้งอย่างน้อย 1 ใบ');
  if (!sorted) return reject('bad_layoff', 'ฝากใบนี้กับชุดนี้ไม่ได้');
  const by = sorted.map((c) => {
    const i = meld.cards.indexOf(c);
    return i < 0 ? me : meld.by[i]!;
  });
  let next: DummyState = {
    ...setSeat(s, me, { hand: rest }),
    melds: s.melds.map((m, i) => (i === idx ? { ...m, cards: sorted, by } : m)),
    log: log(s, { k: 'layoff', seat: me, c: list.join(' '), n: idx }),
  };
  for (const c of list) if (isSpeto(parseCode(c)) && meld.owner !== me) next = penalize(next, meld.owner, 'ถูกฝากสเปโต');
  return { ok: true, state: next };
}

function discardFlags(s: DummyState, c: Card) {
  const pileCards = s.pile.map((p) => parseCode(p.c));
  const full = meldsWith(c, [c, ...pileCards]).length > 0;
  const mi = s.melds.some((m) => layoffGroup(c, cards(m.cards), []) !== null);
  return { full, mi };
}

function discard(
  t: Turn,
  card: string,
  now: number,
  inspect: typeof discardFlags,
  calc: DummyCalculations,
): Result<DummyState> {
  let { s } = t;
  const { me, seat } = t;
  if (s.step !== 'play') return reject('take_first', 'ต้องจั่วหรือเก็บก่อนทิ้ง');
  const c = parseAll([card])?.[0];
  const rest = c && without(cards(seat.hand), [c]);
  if (!c || !rest) return reject('not_in_hand', 'ไพ่ไม่อยู่ในมือ');
  if (rest.length === 0) return knockOut(s, me, card, calc);
  // ทิ้งเต็ม: the discard makes a meld with two or more cards already in the pile.
  const { full, mi } = inspect(s, c);
  if (full) s = penalize(s, me, 'ทิ้งเต็ม');
  s = {
    ...setSeat(s, me, { hand: codes(rest) }),
    pile: [...s.pile, { c: card, by: me, open: true, mi }],
    log: log(s, { k: 'discard', seat: me, c: card }),
  };
  return { ok: true, state: beginTurn(s, nextSeat(s, me), now) };
}

/** The last card goes face down: knock (น็อค). */
function knockOut(s0: DummyState, me: number, last: string, calc: DummyCalculations): Result<DummyState> {
  let s = s0;
  if (s.took && s.took.count === 1 && s.took.from >= 0) s = penalize(s, s.took.from, 'ทิ้งโง่ (ให้เก็บน็อค)');
  return { ok: true, state: settle(setSeat(s, me, { hand: [] }), me, last, calc) };
}

function scoreHand(s: DummyState, knocker: number | null, last: string | null) {
  const dark = knocker !== null && s.seats[knocker]!.bornTurn === s.turnNo;
  const mine =
    knocker === null ? [] : s.melds.flatMap((m) => m.cards.filter((_, i) => m.by[i] === knocker)).map(parseCode);
  const suit = mine.length > 0 && mine.every((c) => c.s === mine[0]!.s);
  const mult = (dark ? 2 : 1) * (suit ? 2 : 1);
  const r = s.rules;
  const rows: Pick<DResultRow, 'seat' | 'table' | 'bonus' | 'deadwood' | 'score'>[] = [];
  for (const i of seated(s)) {
    const x = s.seats[i]!;
    const table = s.melds.reduce(
      (a, m) => a + m.cards.reduce((b, c, k) => b + (m.by[k] === i ? cardPoints(parseCode(c)) : 0), 0),
      0,
    );
    const bonus = x.gotHead ? r.headBonus : 0;
    const deadwood = sumPoints(cards(x.hand));
    let score: number;
    if (i === knocker) {
      const lastBonus = last && isSpeto(parseCode(last)) ? 50 : 0;
      score = (table + bonus + r.knockBonus + lastBonus) * mult - x.pen * r.penalty;
    } else {
      // ตกตึก: never born when someone knocks doubles what is left in hand.
      const factor = knocker !== null && !x.born ? 2 : 1;
      score = table + bonus - x.pen * r.penalty - deadwood * factor;
    }
    rows.push({ seat: i, table, bonus, deadwood, score });
  }
  return { mult, dark, suit, rows };
}

const shared: DummyCalculations = { placement, score: scoreHand };

function settle(s: DummyState, knocker: number | null, last: string | null, calc: DummyCalculations): DummyState {
  const r = s.rules;
  const how = knocker === null ? 'stock' : 'knock';
  const { mult, dark, suit, rows: scores } = calc.score(s, knocker, last);
  const label = knocker === null ? 'กองจั่วหมด' : dark && suit ? 'น็อคมืดสี' : dark ? 'น็อคมืด' : suit ? 'น็อคสี' : 'น็อค';
  const rows: DResultRow[] = scores.map(({ seat, table, bonus, deadwood, score }) => {
    const x = s.seats[seat]!;
    return {
      seat,
      id: x.id,
      name: x.name,
      table,
      bonus,
      deadwood,
      pen: x.pen,
      score,
      total: x.total + score,
      hand: x.hand,
    };
  });
  const order = [s.starter];
  for (let i = nextSeat(s, s.starter); i !== s.starter; i = nextSeat(s, i)) order.push(i);
  const best = (key: (row: DResultRow) => number) =>
    order.reduce((a, i) => {
      const ra = rows.find((x) => x.seat === a)!;
      const ri = rows.find((x) => x.seat === i)!;
      return key(ri) > key(ra) ? i : a;
    }, order[0]!);
  const winner = knocker ?? best((x) => x.score);
  const over = rows.some((x) => x.total >= r.target);
  const totals = new Map(rows.map((x) => [x.seat, x.total]));
  return withNextRules({
    ...s,
    phase: over ? 'matchover' : 'handover',
    seats: s.seats.map((x, i) => (x ? { ...x, total: totals.get(i) ?? x.total } : x)),
    turn: null,
    deadline: null,
    took: null,
    result: { hand: s.hand, how, knocker, label, mult, last, rows, winner },
    winner: over ? best((x) => x.total) : null,
    reveal: { hand: s.hand, commit: s.commit, preDeck: s.preDeck, salt: s.salt, cut: 0, dealt: s.preDeck },
    log:
      knocker === null
        ? log(s, { k: 'stock', label })
        : log(s, { k: 'knock', seat: knocker, c: last!, label, n: mult }),
  });
}

const withNextRules = (s: DummyState): DummyState => (s.next ? useRules(s, s.next) : s);

/**
 * Put new rules in place between hands. When the table shrinks and someone sits past the new end, everyone
 * moves up in order, keeping their match points; the last hand's melds, discards and results follow them.
 */
function useRules(s: DummyState, rules: DummyRules): DummyState {
  const seatedNow = seated(s);
  const r = seatedNow.length > rules.maxSeats ? { ...rules, maxSeats: s.seats.length } : rules;
  if (r.maxSeats === s.seats.length) return { ...s, rules: r, next: null };
  const pack = seatedNow.some((i) => i >= r.maxSeats);
  const map = new Map(seatedNow.map((i, k) => [i, pack ? k : i]));
  const to = (i: number) => map.get(i) ?? i;
  const seats: (DSeat | null)[] = Array.from({ length: r.maxSeats }, () => null);
  for (const [from, at] of map) seats[at] = s.seats[from]!;
  return {
    ...s,
    rules: r,
    next: null,
    seats,
    starter: map.get(s.starter) ?? seatedNow.map(to)[0] ?? 0,
    turn: null,
    took: null,
    pile: s.pile.map((p) => ({ ...p, by: to(p.by) })),
    melds: s.melds.map((m) => ({ ...m, owner: to(m.owner), by: m.by.map(to) })),
    result: s.result && {
      ...s.result,
      knocker: s.result.knocker === null ? null : to(s.result.knocker),
      winner: to(s.result.winner),
      rows: s.result.rows.map((x) => ({ ...x, seat: to(x.seat) })),
    },
    winner: s.winner === null ? null : to(s.winner),
    log: s.log.map((e) => (e.seat === undefined ? e : { ...e, seat: to(e.seat) })),
  };
}

/** Atomic knock: optional pick, then melds, then lay-offs, leaving exactly the face-down card. */
function knock(t: Turn, a: Extract<DummyAction, { t: 'knock' }>, calc: DummyCalculations): Result<DummyState> {
  let s = t.s;
  const me = t.me;
  if (a.pick) {
    const r = doPick({ s, me, seat: s.seats[me]! }, a.pick.at, a.pick.with, true, calc);
    if (!r.ok) return r;
    s = r.state;
  } else if (s.step !== 'play') return reject('take_first', 'ต้องจั่วหรือเก็บก่อน');
  // Prepared rows contain only card placement facts. The reducer still
  // attributes each layoff, penalty and log entry in action order.
  const rows = calc.batch?.(s.seats[me]!.hand, s.melds, a);
  let step = 0;
  for (const m of a.melds) {
    const r = doMeld(s, me, m, true, calc, rows?.[step++]);
    if (!r.ok) return r;
    s = r.state;
  }
  for (const l of a.layoffs) {
    const r = doLayoff(s, me, l.meld, l.cards, true, calc, rows?.[step++]);
    if (!r.ok) return r;
    s = r.state;
  }
  const x = s.seats[me]!;
  if (x.hand.length !== 1 || x.hand[0] !== a.last) return reject('cannot_knock', 'ยังน็อคไม่ได้ ต้องเหลือไพ่ใบเดียว');
  if (!x.born) s = setSeat(s, me, { born: true, bornTurn: s.turnNo });
  return knockOut(s, me, a.last, calc);
}

/** A sensible discard for timeouts and simple bots: high deadwood that is safe and not part of a near-meld. */
export function autoDiscard(s: DummyState, seat: number): string {
  const x = s.seats[seat]!;
  const hand = cards(x.hand);
  const pile = s.pile.map((p) => parseCode(p.c));
  let best = x.hand[0]!;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const c of hand) {
    let score = cardPoints(c);
    if (isSpeto(c)) score -= 200;
    if (s.melds.some((m) => layoffGroup(c, cards(m.cards), []) !== null)) score -= 60;
    if (meldsWith(c, [c, ...pile]).length > 0) score -= 80;
    const near = hand.filter(
      (h) => h !== c && (h.r === c.r || (h.s === c.s && Math.abs(ordOf(h) - ordOf(c)) <= 2)),
    ).length;
    score -= near * 12;
    if (
      pile.some(
        (p) => (isSpeto(p) || p === pile[0]) && (p.r === c.r || (p.s === c.s && Math.abs(ordOf(p) - ordOf(c)) <= 2)),
      )
    )
      score -= 25;
    if (score > bestScore) {
      bestScore = score;
      best = code(c);
    }
  }
  return best;
}
const ordOf = (c: Card) => (c.r === 1 ? 14 : c.r);

export interface KnockPlan {
  pick?: { at: number; with: string[] };
  melds: string[][];
  layoffs: { meld: number; cards: string[] }[];
  last: string;
}

/** Best way to knock from `hand` with `table` melds, trying each card as the face-down one. */
function planFrom(hand: Card[], table: Card[][], budget: { n: number }): Omit<KnockPlan, 'pick'> | null {
  let best: { plan: Omit<KnockPlan, 'pick'>; value: number } | null = null;
  const tried = new Set<string>();
  for (const last of [...hand].sort((a, b) => cardPoints(a) - cardPoints(b))) {
    const k = code(last);
    if (tried.has(k)) continue;
    tried.add(k);
    const rest = without(hand, [last])!;
    const plan = cover(rest, table, budget);
    if (!plan) continue;
    const value = sumPoints(rest) + (isSpeto(last) ? 50 : 0);
    if (!best || value > best.value)
      best = {
        value,
        plan: {
          melds: plan.melds.map((m) => codes(sortMeld(m))),
          layoffs: plan.layoffs.map((l) => ({ meld: l.meld, cards: codes(l.cards) })),
          last: k,
        },
      };
    if (budget.n < 0) break;
  }
  return best?.plan ?? null;
}

/**
 * Can `seat` knock now? In the play step it plans from the current hand; in the take/last step it
 * tries picking up from the discard pile (top `depth` positions). Used by bots and the client hint.
 */
export function findKnock(s: DummyState, seat: number, depth = 8): KnockPlan | null {
  const x = s.seats[seat];
  if (!x || s.phase !== 'play' || s.turn !== seat) return null;
  const table = s.melds.map((m) => cards(m.cards));
  const budget = { n: 30_000 };
  if (s.step === 'play') return planFrom(cards(x.hand), table, budget);
  for (let at = s.pile.length - 1; at >= Math.max(0, s.pile.length - depth); at--) {
    for (const w of pickOptions(s, seat, at)) {
      const target = parseCode(s.pile[at]!.c);
      const pool = [...cards(x.hand), ...s.pile.slice(at + 1).map((p) => parseCode(p.c))];
      const rest = without(pool, cards(w));
      if (!rest || rest.length === 0) continue;
      const plan = planFrom(rest, [...table, sortMeld([target, ...cards(w)])], budget);
      if (plan) return { pick: { at, with: w }, ...plan };
      if (budget.n < 0) return null;
    }
  }
  return null;
}

export function applyDummy(
  s: DummyState,
  a: DummyAction,
  ctx: GameCtx,
  chooseDiscard = autoDiscard,
  inspect = discardFlags,
  calc = shared,
): Result<DummyState> {
  switch (a.t) {
    case 'sit': {
      if (!Number.isInteger(a.seat) || a.seat < 0 || a.seat >= s.seats.length) return reject('bad_seat', 'ไม่มีที่นั่งนี้');
      if (s.seats[a.seat]) return reject('seat_taken', 'มีคนนั่งที่นี่แล้ว');
      if (dummySeat(s, a.id) >= 0) return reject('already_seated', 'คุณนั่งอยู่แล้ว');
      if (s.phase === 'play') return reject('in_progress', 'รอจบตานี้ก่อนค่อยนั่ง');
      const seat: DSeat = {
        id: a.id,
        name: a.name,
        bot: a.bot ?? null,
        hand: [],
        born: false,
        bornTurn: -1,
        gotHead: false,
        pen: 0,
        total: 0,
      };
      return { ok: true, state: { ...s, seats: s.seats.map((x, i) => (i === a.seat ? seat : x)) } };
    }
    case 'leave': {
      const me = dummySeat(s, a.id);
      if (me < 0) return reject('not_seated', 'ไม่ได้นั่งอยู่');
      if (s.phase === 'play') return reject('in_progress', 'ออกได้หลังจบตานี้');
      return { ok: true, state: { ...s, seats: s.seats.map((x, i) => (i === me ? null : x)) } };
    }
    case 'start':
      return start(s, a.id, ctx);
    case 'rules': {
      const r = safeDummyRules(a.rules);
      if (!r) return reject('bad_rules', 'กติกาไม่ถูกต้อง');
      const n = seated(s).length;
      if (n > r.maxSeats) return reject('too_many_seated', `มีคนนั่งอยู่ ${n} คน ลดที่นั่งเหลือ ${r.maxSeats} ที่ไม่ได้`);
      if (between(s)) return { ok: true, state: useRules(s, r) };
      return { ok: true, state: { ...s, next: JSON.stringify(r) === JSON.stringify(s.rules) ? null : r } };
    }
    case 'timeout': {
      if (s.phase !== 'play' || s.turn === null || s.deadline === null || ctx.now < s.deadline)
        return reject('not_due', 'ยังไม่หมดเวลา');
      const x = s.seats[s.turn]!;
      const auto = { ...s, log: log(s, { k: 'auto', seat: s.turn }) };
      if (s.step === 'last') return applyDummy(auto, { t: 'end', id: x.id }, ctx, chooseDiscard, inspect, calc);
      if (s.step === 'take') {
        const r = applyDummy(auto, { t: 'draw', id: x.id }, ctx, chooseDiscard, inspect, calc);
        if (!r.ok) return r;
        return applyDummy(
          r.state,
          { t: 'discard', id: x.id, card: chooseDiscard(r.state, s.turn) },
          ctx,
          chooseDiscard,
          inspect,
          calc,
        );
      }
      return applyDummy(
        auto,
        { t: 'discard', id: x.id, card: chooseDiscard(s, s.turn) },
        ctx,
        chooseDiscard,
        inspect,
        calc,
      );
    }
    default: {
      const t = myTurn(s, a.id);
      if ('ok' in t) return t;
      switch (a.t) {
        case 'draw': {
          if (s.step !== 'take') return reject(s.step === 'last' ? 'stock_out' : 'already_took', 'จั่วไม่ได้ตอนนี้');
          const c = s.stock[0]!;
          return {
            ok: true,
            state: {
              ...setSeat(s, t.me, { hand: [...t.seat.hand, c] }),
              stock: s.stock.slice(1),
              step: 'play',
              took: null,
              log: log(s, { k: 'draw', seat: t.me }),
            },
          };
        }
        case 'pick':
          return doPick(t, a.at, a.with, false, calc);
        case 'meld':
          if (s.step !== 'play') return reject('take_first', 'ต้องจั่วหรือเก็บก่อน');
          return doMeld(s, t.me, a.cards, false, calc);
        case 'layoff':
          if (s.step !== 'play') return reject('take_first', 'ต้องจั่วหรือเก็บก่อน');
          return doLayoff(s, t.me, a.meld, a.cards, false, calc);
        case 'discard':
          return discard(t, a.card, ctx.now, inspect, calc);
        case 'knock':
          return knock(t, a, calc);
        case 'end':
          if (s.step !== 'last') return reject('not_stock_out', 'ยังมีไพ่ในกองจั่ว');
          return { ok: true, state: settle(s, null, null, calc) };
        default:
          return reject('unknown_action', 'ไม่รู้จักคำสั่งนี้');
      }
    }
  }
}

export interface DummySeatView {
  id: string;
  name: string;
  bot: BotStyle | null;
  cards: number;
  born: boolean;
  pen: number;
  total: number;
}
export interface DummyView {
  phase: DPhase;
  hand: number;
  rules: DummyRules;
  /** Rules waiting for this hand to end, or null. */
  next: DummyRules | null;
  you: number | null;
  seats: (DummySeatView | null)[];
  myHand: string[];
  stock: number;
  pile: { c: string; by: number }[];
  melds: DMeld[];
  head: string;
  turn: number | null;
  step: DStep;
  turnNo: number;
  deadline: number | null;
  starter: number;
  commit: string;
  reveal: (DealProof & { hand: number }) | null;
  result: DHandResult | null;
  winner: number | null;
  log: DLog[];
}

/** The only thing a client receives: other hands are counts, the stock is a count, the deck stays secret. */
export function viewDummy(s: DummyState, id: string | null): DummyView {
  const you = id === null ? -1 : dummySeat(s, id);
  return {
    phase: s.phase,
    hand: s.hand,
    rules: s.rules,
    next: s.next,
    you: you >= 0 ? you : null,
    seats: s.seats.map((x) =>
      x ? { id: x.id, name: x.name, bot: x.bot, cards: x.hand.length, born: x.born, pen: x.pen, total: x.total } : null,
    ),
    myHand: you >= 0 ? s.seats[you]!.hand : [],
    stock: s.stock.length,
    pile: s.pile.map((p) => ({ c: p.c, by: p.by })),
    melds: s.melds,
    head: s.head,
    turn: s.turn,
    step: s.step,
    turnNo: s.turnNo,
    deadline: s.deadline,
    starter: s.starter,
    commit: s.commit,
    reveal: s.phase === 'play' ? null : s.reveal,
    result: s.result,
    winner: s.winner,
    log: s.log.slice(-40),
  };
}

/** Rebuild a state with the view's public data and a hand, so the client can run `findKnock`/`pickOptions`. */
export function stateFromView(view: DummyView): DummyState {
  const s = createDummy(view.rules);
  return {
    ...s,
    phase: view.phase,
    hand: view.hand,
    seats: view.seats.map((x, i) =>
      x
        ? {
            id: x.id,
            name: x.name,
            bot: x.bot,
            hand: i === view.you ? view.myHand : [],
            born: x.born,
            bornTurn: -1,
            gotHead: false,
            pen: x.pen,
            total: x.total,
          }
        : null,
    ),
    pile: view.pile.map((p) => ({ ...p, open: false, mi: false })),
    melds: view.melds,
    head: view.head,
    turn: view.turn,
    step: view.step,
    turnNo: view.turnNo,
    stock: Array.from({ length: view.stock }, () => '2S'),
  };
}
