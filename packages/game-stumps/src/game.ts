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
 * เกมตอไม้กลางป่า (Stumps)
 *
 * เล่น 3–6 คน กับตอไม้จำนวน `จำนวนผู้เล่น − 1` ตอ ทุกรอบทุกคนเลือกพร้อมกันแบบลับ:
 * หยิบของจากตอไม้, ขโมยตะกร้าคนอื่น, หรือเก็บตะกร้าเข้าโพรง (ปลอดภัยจากขโมย)
 * คนที่เก็บเข้าโพรงจะถูกบังคับพักในรอบถัดไป ทุกอย่างคิดผลพร้อมกันจากสภาพตะกร้า ณ ต้นรอบ:
 *
 * - **ตอไม้:** มีคนเลือกคนเดียวได้ของหมดตอ ถ้าชนกัน 2 คนขึ้นไป ไม่มีใครได้ ของอยู่เหมือนเดิม
 * - **ขโมย:** มีโจรคนเดียวถึงจะได้ตะกร้าต้นรอบของเป้าหมาย (ของที่เป้าหมายเพิ่งเก็บได้รอบนี้ยังเป็นของเขา)
 *   ถ้าโจรชนกัน 2 คนขึ้นไปไม่มีใครได้ และถ้าเป้าหมายเก็บเข้าโพรงรอบนี้ก็ไม่มีของให้ขโมย
 * - **เก็บเข้าโพรง:** ย้ายตะกร้าต้นรอบเข้าโพรง
 * - **เติมของ:** ตอว่างเติม 2 ชิ้น ตอที่ยังมีของเติม 1 ชิ้น ถ้าของในถุงไม่พอจะสุ่มแบ่ง เมื่อของชิ้นสุดท้ายออกจากถุง
 *   จะเล่นอีก 1 รอบแล้วจบเกม
 * - **นับแต้ม (ตะกร้า + โพรง):** ครบชุด แอปเปิ้ล + โอ๊ก + พลัม ชุดละ 5 แต้ม, เศษที่เหลือชิ้นละ 1, ลูกสนทองลูกละ 2
 *   เสมอตัดสินด้วยจำนวนลูกสนทอง ถ้ายังเท่ากันชนะร่วม
 *
 * Reducer นี้เป็น pure function: ความสุ่มและเวลาต้องมาจาก `ctx` เท่านั้น
 * ลำดับในถุง ตัวเลือกก่อนเฉลย และจำนวนผลไม้ในโพรงของคนอื่นเป็นความลับที่ `viewStumps` กันไม่ให้หลุด
 */

// ---------------------------------------------------------------------------
// ค่าคงที่ของเกม
// ---------------------------------------------------------------------------

/** จำนวนที่นั่งสูงสุดของโต๊ะ */
export const STUMPS_SEATS = 6;
/** จำนวนผู้เล่นขั้นต่ำในการเริ่มเกม */
export const STUMPS_MIN_PLAYERS = 3;
/** จำนวนชนิดผลไม้ ตามลำดับอาร์เรย์: แอปเปิ้ล, โอ๊ก, พลัม, ลูกสนทอง */
export const STUMPS_KINDS = 4;
/** จำนวนผลไม้เริ่มต้นในถุง: [แอปเปิ้ล, โอ๊ก, พลัม, ลูกสนทอง] */
export const STUMPS_BAG: StumpsCounts = [18, 18, 18, 6];
/** จำนวนผลไม้ที่วางบนตอไม้ทุกตอตอนเริ่มเกม */
export const STUMPS_START_PER_STUMP = 2;
/** เวลาเผื่อหลังเฉลยผล (มิลลิวินาที) ให้หน้าจอมีจังหวะแสดงอนิเมชันเปิดไพ่ก่อนเริ่มนับถอยหลังรอบถัดไป */
export const STUMPS_REVEAL_MS = 3000;

const GOLDEN_CONE_INDEX = 3;
const SET_POINTS = 5;
const SINGLE_POINTS = 1;
const GOLDEN_CONE_POINTS = 2;
const REFILL_EMPTY = 2;
const REFILL_OCCUPIED = 1;
const MAX_PLAYER_NAME_LENGTH = 40;

/**
 * แปลงจำนวนผลไม้รวมในโพรงเป็นระดับกอง (0–4) ที่ผู้เล่นอื่นมองเห็น
 *
 * `0` = ว่าง, `1` = 1–4, `2` = 5–15, `3` = 16–25, `4` = 26 ขึ้นไป
 */
export const burrowStage = (n: number): number => (n <= 0 ? 0 : n <= 4 ? 1 : n <= 15 ? 2 : n <= 25 ? 3 : 4);

// ---------------------------------------------------------------------------
// ชนิดข้อมูลและการคำนวณจำนวนผลไม้
// ---------------------------------------------------------------------------

/** จำนวนผลไม้แยกชนิดตามลำดับ `[แอปเปิ้ล, โอ๊ก, พลัม, ลูกสนทอง]` */
export type StumpsCounts = [number, number, number, number];

/** สร้างชุดจำนวนผลไม้ที่เป็นศูนย์ทั้งหมด */
export const zeroCounts = (): StumpsCounts => [0, 0, 0, 0];

/** ผลรวมจำนวนผลไม้ทุกชนิด */
export const countTotal = (c: readonly number[]): number => c.reduce((a, b) => a + b, 0);

const cloneCounts = (c: StumpsCounts): StumpsCounts => [...c] as StumpsCounts;
const add = (a: StumpsCounts, b: StumpsCounts): StumpsCounts => [a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3]];
const sub = (a: StumpsCounts, b: StumpsCounts): StumpsCounts => [a[0] - b[0], a[1] - b[1], a[2] - b[2], a[3] - b[3]];
const blanks = <T>(make: () => T): T[] => Array.from({ length: STUMPS_SEATS }, make);

/** ตัวเลือกของผู้เล่นในหนึ่งรอบ */
export type StumpsChoice = { k: 'stump'; n: number } | { k: 'steal'; n: number } | { k: 'store' };

/** สถานะหลักของโต๊ะ */
export type StumpsPhase = 'waiting' | 'choose' | 'over';

/** เหตุผลที่การขโมยสำเร็จหรือไม่ได้ของ */
export type StumpsStealReason = 'ok' | 'clash' | 'stored' | 'empty';

/** ข้อมูลผู้เล่นที่นั่งอยู่ */
export interface StumpsSeat {
  id: string;
  name: string;
  bot: BotStyle | null;
}

/** ผลการแย่งตอไม้หนึ่งตอ */
export interface StumpsStumpOutcome {
  /** ที่นั่งทั้งหมดที่เลือกตอนี้ */
  by: number[];
  /** ผลไม้ที่คนเลือกเดียวได้ไป (`null` หากชนกันหรือไม่มีคนเลือก) */
  took: StumpsCounts | null;
}

/** ผลการขโมยหนึ่งครั้ง */
export interface StumpsStealOutcome {
  thief: number;
  target: number;
  got: StumpsCounts;
  why: StumpsStealReason;
}

/** สรุปผลของรอบที่เพิ่งเฉลย (เปิดเผยให้ทุกคนเห็นหลังเฉลย) */
export interface StumpsReveal {
  /** เลขรอบในเกม (1, 2, …) */
  turn: number;
  /** ตัวเลือกของทุกที่นั่งหลังเฉลย (`null` หากพักหรือไม่เล่นรอบนี้) */
  choices: (StumpsChoice | null)[];
  /** ผลของแต่ละตอไม้ */
  stumps: StumpsStumpOutcome[];
  /** ผลการขโมยทั้งหมดที่เกิดขึ้นในรอบ */
  steals: StumpsStealOutcome[];
  /** ที่นั่งที่เก็บตะกร้าเข้าโพรง */
  stored: number[];
  /** ที่นั่งที่ต้องพักในรอบนี้ */
  rested: number[];
  /** ผลไม้ที่เติมลงแต่ละตอหลังคิดผลรอบ */
  added: StumpsCounts[];
}

/** คะแนนสรุปของผู้เล่นหนึ่งคน */
export interface StumpsScore {
  /** จำนวนผลไม้รวมจากตะกร้าและโพรงแยกตามชนิด */
  totals: StumpsCounts;
  /** จำนวนชุดครบ (แอปเปิ้ล + โอ๊ก + พลัม) */
  sets: number;
  points: number;
}

/** สถานะทั้งหมดของโต๊ะเกมตอไม้กลางป่า (เก็บฝั่ง server) */
export interface StumpsState {
  v: 1;
  rules: StumpsRules;
  /** กติกาที่ถูกแก้ระหว่างเกม จะมีผลเมื่อเกมปัจจุบันจบ */
  next: StumpsRules | null;
  phase: StumpsPhase;
  /** จำนวนเกมที่เริ่มเล่นไปแล้วบนโต๊ะนี้ */
  round: number;
  /** เลขรอบภายในเกมปัจจุบัน (เริ่มที่ 1, เป็น 0 ก่อนเริ่มเกม) */
  turn: number;
  seats: (StumpsSeat | null)[];
  /** ลำดับที่นั่งที่กำลังเล่นในเกมนี้ */
  players: number[];
  deadline: number | null;
  /** เปิดเผย: ผลไม้บนแต่ละตอ */
  stumps: StumpsCounts[];
  /** เปิดเผย: ตะกร้าของแต่ละที่นั่ง */
  baskets: StumpsCounts[];
  /** ความลับ (คนอื่นเห็นแค่ระดับ 0–4): โพรงของแต่ละที่นั่ง */
  burrows: StumpsCounts[];
  /** ที่นั่งที่เก็บของรอบก่อนและต้องพักรอบนี้ */
  rest: boolean[];
  /** ความลับจนกว่าจะเฉลย: ตัวเลือกของแต่ละที่นั่งในรอบนี้ */
  choices: (StumpsChoice | null)[];
  /** ความลับ: ถุงผลไม้เรียงจากชิ้นถัดไปที่อยู่หน้าสุด (รหัสชนิด 0–3) */
  bag: number[];
  /** ของในถุงหมดแล้ว รอบนี้คือรอบสุดท้ายของเกม */
  lastTurn: boolean;
  last: StumpsReveal | null;
  /** ผลคะแนนเมื่อเกมจบ */
  scores: (StumpsScore | null)[] | null;
  winners: number[];
}

/** คำสั่งทั้งหมดที่ reducer รับได้ */
export type StumpsAction =
  | CoreAction<StumpsRules>
  // Host (TableDO) เป็นคนเดียวที่ส่งคำสั่งนี้ได้ หลังตรวจว่าผู้เล่นขาดการเชื่อมต่อเกินเวลาผ่อนผันแล้ว
  | { t: 'resign'; id: string }
  | { t: 'pick'; id: string; k: StumpsChoice['k']; n?: number };

// ---------------------------------------------------------------------------
// การสร้าง, กู้คืน และ query สถานะโต๊ะ
// ---------------------------------------------------------------------------

/** สร้างสถานะโต๊ะว่างที่พร้อมรอผู้เล่นมานั่ง */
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

/** กู้คืนโต๊ะจากข้อมูลที่บันทึกไว้ (เผื่อรองรับฟิลด์ใหม่ในอนาคต) */
export const restoreStumps = (saved: StumpsState): StumpsState => ({ ...saved, next: saved.next ?? null });

/** หาหมายเลขที่นั่งจากรหัสผู้เล่น คืน `-1` ถ้าไม่ได้นั่งอยู่ */
export const stumpsSeat = (s: StumpsState, id: string): number => s.seats.findIndex((x) => x?.id === id);

const seated = (s: StumpsState): number[] => s.seats.flatMap((x, i) => (x ? [i] : []));
const isLive = (s: StumpsState): boolean => s.phase === 'choose';
const limit = (s: StumpsState, now: number, extra = 0): number | null =>
  s.rules.seconds ? now + s.rules.seconds * 1000 + extra : null;

function shuffled<T>(items: T[], rng: Rng): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

/** คำนวณคะแนนจากผลไม้รวม (ตะกร้า + โพรง): ครบชุดได้ 5, เศษชิ้นละ 1, ลูกสนทองลูกละ 2 */
export function stumpsScoreOf(totals: StumpsCounts): StumpsScore {
  const sets = Math.min(totals[0], totals[1], totals[2]);
  const singles = totals[0] - sets + (totals[1] - sets) + (totals[2] - sets);
  const points = sets * SET_POINTS + singles * SINGLE_POINTS + totals[GOLDEN_CONE_INDEX] * GOLDEN_CONE_POINTS;
  return { totals, sets, points };
}

/** รายชื่อที่นั่งที่มีสิทธิ์เลือกในรอบนี้ (ผู้เล่นที่ไม่ได้พัก) */
export const stumpsChoosers = (s: StumpsState): number[] => s.players.filter((p) => !s.rest[p]);

/** ตัวเลือกทั้งหมดที่ถูกกติกาสำหรับที่นั่ง `seat` ในรอบนี้ */
export function stumpsOptions(s: StumpsState, seat: number): StumpsChoice[] {
  const out: StumpsChoice[] = s.stumps.map((_, n) => ({ k: 'stump', n }));
  for (const p of s.players) if (p !== seat) out.push({ k: 'steal', n: p });
  out.push({ k: 'store' });
  return out;
}

// ---------------------------------------------------------------------------
// การดำเนินเกมและคิดผลรอบ
// ---------------------------------------------------------------------------

function deal(s: StumpsState, ctx: GameCtx): StumpsState {
  const players = seated(s);
  const bag = shuffled(
    STUMPS_BAG.flatMap((n, k) => Array.from({ length: n }, () => k)),
    ctx.rng,
  );
  const stumps: StumpsCounts[] = players.slice(1).map(() => zeroCounts());
  for (const st of stumps) {
    for (let i = 0; i < STUMPS_START_PER_STUMP; i++) st[bag.shift()!]!++;
  }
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

/** คิดผลตอไม้: มีคนเลือกคนเดียวได้ของทั้งหมดบนตอ ถ้าชนกันของอยู่เหมือนเดิม */
function resolveStumps(
  players: readonly number[],
  choiceOf: (p: number) => StumpsChoice | null,
  stumps: StumpsCounts[],
  baskets: StumpsCounts[],
): StumpsStumpOutcome[] {
  return stumps.map((items, n) => {
    const by = players.filter((p) => {
      const c = choiceOf(p);
      return c?.k === 'stump' && c.n === n;
    });
    if (by.length !== 1) return { by, took: null };
    const winner = by[0]!;
    baskets[winner] = add(baskets[winner]!, items);
    stumps[n] = zeroCounts();
    return { by, took: items };
  });
}

/** คิดผลการขโมยจาก snapshot ต้นรอบ: โจรต้องไม่ชนกันและเป้าหมายต้องไม่เก็บเข้าโพรงในรอบนี้ */
function resolveSteals(
  players: readonly number[],
  choiceOf: (p: number) => StumpsChoice | null,
  startBaskets: readonly StumpsCounts[],
  baskets: StumpsCounts[],
): StumpsStealOutcome[] {
  const outcomes: StumpsStealOutcome[] = [];
  for (const target of players) {
    const thieves = players.filter((p) => {
      const c = choiceOf(p);
      return c?.k === 'steal' && c.n === target;
    });
    const storing = choiceOf(target)?.k === 'store';
    for (const thief of thieves) {
      let why: StumpsStealReason = 'ok';
      if (thieves.length > 1) why = 'clash';
      else if (storing) why = 'stored';
      else if (countTotal(startBaskets[target]!) === 0) why = 'empty';

      const got = why === 'ok' ? startBaskets[target]! : zeroCounts();
      if (why === 'ok') {
        baskets[thief] = add(baskets[thief]!, got);
        baskets[target] = sub(baskets[target]!, got);
      }
      outcomes.push({ thief, target, got, why });
    }
  }
  return outcomes;
}

/** ย้ายตะกร้าต้นรอบเข้าโพรงสำหรับคนที่เลือกเก็บ และคืนรายชื่อคนที่ต้องพักรอบถัดไป */
function resolveStores(
  players: readonly number[],
  choiceOf: (p: number) => StumpsChoice | null,
  startBaskets: readonly StumpsCounts[],
  baskets: StumpsCounts[],
  burrows: StumpsCounts[],
): number[] {
  const stored: number[] = [];
  for (const p of players) {
    if (choiceOf(p)?.k !== 'store') continue;
    burrows[p] = add(burrows[p]!, startBaskets[p]!);
    baskets[p] = sub(baskets[p]!, startBaskets[p]!);
    stored.push(p);
  }
  return stored;
}

/** เติมผลไม้จากถุงลงตอไม้ (ตอว่าง +2, ตอมีของ +1; ถ้าของไม่พอสุ่มแบ่งช่องที่ได้) */
function refillStumps(stumps: StumpsCounts[], bag: number[], rng: Rng): StumpsCounts[] {
  const want = stumps.flatMap((items, n) =>
    Array.from({ length: countTotal(items) === 0 ? REFILL_EMPTY : REFILL_OCCUPIED }, () => n),
  );
  const slots = want.length > bag.length ? shuffled(want, rng).slice(0, bag.length) : want;
  const added = stumps.map(zeroCounts);
  for (const n of slots) {
    const kind = bag.shift()!;
    stumps[n]![kind]!++;
    added[n]![kind]!++;
  }
  return added;
}

export interface StumpsResolution {
  baskets: StumpsCounts[];
  burrows: StumpsCounts[];
  stumps: StumpsCounts[];
  stumpOutcomes: StumpsStumpOutcome[];
  stealOutcomes: StumpsStealOutcome[];
  stored: number[];
  final?: { scores: (StumpsScore | null)[]; winners: number[] };
}

type StumpsResolver = (s: StumpsState, choices: (StumpsChoice | null)[]) => StumpsResolution | null;

function resolveChoices(s: StumpsState, choices: (StumpsChoice | null)[]): StumpsResolution {
  const baskets = s.baskets.map(cloneCounts);
  const burrows = s.burrows.map(cloneCounts);
  const stumps = s.stumps.map(cloneCounts);
  const choiceOf = (p: number) => choices[p]!;
  const stumpOutcomes = resolveStumps(s.players, choiceOf, stumps, baskets);
  const stealOutcomes = resolveSteals(s.players, choiceOf, s.baskets, baskets);
  const stored = resolveStores(s.players, choiceOf, s.baskets, baskets, burrows);
  return { baskets, burrows, stumps, stumpOutcomes, stealOutcomes, stored };
}

/** คิดผลรอบปัจจุบันจาก snapshot ต้นรอบ เติมตอไม้ แล้วขึ้นรอบถัดไปหรือจบเกม */
function resolve(s: StumpsState, ctx: GameCtx, calculate: StumpsResolver): StumpsState {
  const revealedChoices = blanks<StumpsChoice | null>(() => null);
  for (const p of s.players) if (!s.rest[p]) revealedChoices[p] = s.choices[p]!;
  const { baskets, burrows, stumps, stumpOutcomes, stealOutcomes, stored, final } =
    calculate(s, revealedChoices) ?? resolveChoices(s, revealedChoices);
  const rested = s.players.filter((p) => s.rest[p]);

  const rest = blanks(() => false);
  for (const p of stored) rest[p] = true;

  const reveal: StumpsReveal = {
    turn: s.turn,
    choices: revealedChoices,
    stumps: stumpOutcomes,
    steals: stealOutcomes,
    stored,
    rested,
    added: [],
  };

  if (s.lastTurn) {
    return finish({ ...s, baskets, burrows, stumps, rest, last: { ...reveal, added: stumps.map(zeroCounts) } }, final);
  }

  const bag = [...s.bag];
  const added = refillStumps(stumps, bag, ctx.rng);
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

  // ถ้ารอบถัดไปทุกคนต้องพักหมด ให้ผ่านรอบนั้นทันทีโดยไม่ต้องรอ
  return stumpsChoosers(next).length === 0 ? resolve(next, ctx, calculate) : next;
}

function finalScores(s: StumpsState) {
  const scores: (StumpsScore | null)[] = blanks(() => null);
  for (const p of s.players) scores[p] = stumpsScoreOf(add(s.baskets[p]!, s.burrows[p]!));

  const topPoints = Math.max(...s.players.map((p) => scores[p]!.points));
  const tied = s.players.filter((p) => scores[p]!.points === topPoints);
  const topCones = Math.max(...tied.map((p) => scores[p]!.totals[GOLDEN_CONE_INDEX]));
  const winners = tied.filter((p) => scores[p]!.totals[GOLDEN_CONE_INDEX] === topCones);

  return { scores, winners };
}

function finish(s: StumpsState, { scores, winners } = finalScores(s)): StumpsState {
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

/** สุ่มตัวเลือกที่ถูกกติกาให้คนที่ยังไม่ได้เลือก (ใช้ตอนหมดเวลา) */
function fillRandom(s: StumpsState, ctx: GameCtx): StumpsState {
  const choices = [...s.choices];
  for (const p of stumpsChoosers(s)) {
    if (choices[p]) continue;
    const opts = stumpsOptions(s, p);
    choices[p] = opts[ctx.rng.int(opts.length)]!;
  }
  return { ...s, choices };
}

function validateChoice(s: StumpsState, me: number, k: string, n: number | undefined): StumpsChoice | null {
  if (k === 'store') return { k: 'store' };
  if (n === undefined || !Number.isInteger(n)) return null;
  if (k === 'stump') return n >= 0 && n < s.stumps.length ? { k: 'stump', n } : null;
  if (k === 'steal') return n !== me && s.players.includes(n) ? { k: 'steal', n } : null;
  return null;
}

/** Reducer หลักของเกมตอไม้กลางป่า */
export function applyStumps(
  s: StumpsState,
  a: StumpsAction,
  ctx: GameCtx,
  calculate: StumpsResolver = resolveChoices,
): Result<StumpsState> {
  switch (a.t) {
    case 'sit': {
      if (isLive(s)) return reject('in_round', 'รอจบเกมนี้ก่อนค่อยนั่ง');
      if (!Number.isInteger(a.seat) || a.seat < 0 || a.seat >= STUMPS_SEATS) return reject('bad_seat', 'ไม่มีที่นั่งนี้');
      if (s.seats[a.seat]) return reject('seat_taken', 'มีคนนั่งที่นี่แล้ว');
      if (stumpsSeat(s, a.id) >= 0) return reject('already_seated', 'คุณนั่งอยู่แล้ว');
      const seats = [...s.seats];
      seats[a.seat] = { id: a.id, name: a.name.slice(0, MAX_PLAYER_NAME_LENGTH), bot: a.bot };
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
        return reject('need_players', `ต้องมีอย่างน้อย ${STUMPS_MIN_PLAYERS}  คนจึงจะเริ่มได้`);
      return accept(deal(s, ctx));
    }
    case 'rules': {
      const rules = safeStumpsRules(a.rules);
      if (!rules) return reject('bad_rules', 'กติกาไม่ถูกต้อง');
      if (!isLive(s)) return accept({ ...s, rules, next: null });
      return accept({ ...s, next: JSON.stringify(rules) === JSON.stringify(s.rules) ? null : rules });
    }
    case 'resign': {
      // โต๊ะหลายคนไม่มีคู่แข่งเดี่ยวให้ปรับชนะ จึงเปิดนาฬิกามาตรฐานเฉพาะเกมนี้แทน
      // โดยเก็บตัวเลือกที่เลือกไว้แล้ว และจำกติกาเดิมไว้ใน `next` เพื่อให้เกมถัดไปกลับไปใช้ค่าเดิม
      const seat = stumpsSeat(s, a.id);
      if (!isLive(s) || s.deadline !== null || !s.players.includes(seat) || s.seats[seat]?.bot)
        return reject('cannot_claim', 'เริ่มจับเวลาแทนผู้เล่นที่ไม่อยู่ไม่ได้');
      const timed = { ...s, rules: STUMPS_DEFAULTS, next: s.next ?? s.rules };
      return accept({ ...timed, deadline: limit(timed, ctx.now) });
    }
    case 'timeout': {
      if (!isLive(s) || s.deadline === null || ctx.now < s.deadline) return reject('not_due', 'ยังไม่หมดเวลา');
      return accept(resolve(fillRandom(s, ctx), ctx, calculate));
    }
    case 'pick': {
      const me = stumpsSeat(s, a.id);
      if (me < 0) return reject('not_seated', 'ต้องนั่งก่อน');
      if (!isLive(s)) return reject('not_playing', 'ยังไม่เริ่มเกม');
      if (!s.players.includes(me)) return reject('not_playing', 'คุณไม่ได้เล่นเกมนี้');
      if (s.rest[me]) return reject('resting', 'รอบนี้คุณต้องพัก (เพิ่งเก็บเข้าโพรง)');
      const choice = validateChoice(s, me, a.k, a.n);
      if (!choice) return reject('bad_choice', 'เลือกแบบนี้ไม่ได้');
      const choices = [...s.choices];
      choices[me] = choice;
      const placed = { ...s, choices };
      // เปิดเฉลยทันทีที่ทุกคนที่มีสิทธิ์เลือกกดครบ
      return accept(stumpsChoosers(placed).every((p) => choices[p]) ? resolve(placed, ctx, calculate) : placed);
    }
    default:
      return reject('unknown_action', 'ไม่รู้จักคำสั่งนี้');
  }
}

// ---------------------------------------------------------------------------
// มุมมองสำหรับฝั่ง client (กันข้อมูลลับ)
// ---------------------------------------------------------------------------

/** ข้อมูลโต๊ะที่ส่งให้ผู้ชมหรือผู้เล่นหนึ่งคน */
export interface StumpsView {
  phase: StumpsPhase;
  round: number;
  turn: number;
  rules: StumpsRules;
  next: StumpsRules | null;
  /** ที่นั่งของตัวเอง (`null` สำหรับคนดู) */
  you: number | null;
  seats: (StumpsSeat | null)[];
  players: number[];
  deadline: number | null;
  stumps: StumpsCounts[];
  baskets: StumpsCounts[];
  /** โพรงของตัวเองแยกตามชนิด (`null` สำหรับคนดู) */
  mine: StumpsCounts | null;
  /** ระดับกองในโพรง 0–4 ของทุกที่นั่ง */
  stages: number[];
  /** โพรงของทุกที่นั่งแยกตามชนิด เปิดเผยเมื่อจบเกมเท่านั้น */
  burrows: StumpsCounts[] | null;
  rest: boolean[];
  /** ใครเลือกแล้วในรอบนี้ (ไม่บอกว่าเลือกอะไร) */
  chosen: boolean[];
  /** ตัวเลือกของตัวเองในรอบนี้ */
  choice: StumpsChoice | null;
  /** จำนวนผลไม้ที่เหลือในถุง (ไม่บอกชนิด) */
  bagLeft: number;
  lastTurn: boolean;
  last: StumpsReveal | null;
  scores: (StumpsScore | null)[] | null;
  winners: number[];
}

/** สร้างมุมมองเฉพาะผู้ชม `viewer`: เห็นตอไม้และตะกร้าทุกคน แต่เห็นโพรงและตัวเลือกแบบเต็มเฉพาะของตัวเอง */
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
