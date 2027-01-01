import { type Card, type Reject, reject } from '@tangwong/game-sdk';
import * as v from 'valibot';

const int = (min: number, max: number) => v.pipe(v.number(), v.integer(), v.minValue(min), v.maxValue(max));

/**
 * House rules. Every point where sources disagree is a setting here. Defaults follow the majority of the
 * 13 sources in docs/design/games/pokdeng.md.
 */
export const HouseRulesSchema = v.object({
  /** Multiplier for two cards of the same suit or a pair (สองเด้ง). */
  dengTwo: v.optional(int(1, 5), 2),
  /** Multiplier for three cards of the same suit (สามเด้ง). */
  dengThree: v.optional(int(1, 5), 3),
  /** Three of a kind (ตอง). */
  tong: v.optional(int(1, 10), 5),
  /** Three consecutive ranks (เรียง). */
  straight: v.optional(int(1, 10), 3),
  /** Straight in one suit. */
  straightFlush: v.optional(int(1, 10), 5),
  /** Three picture cards, J-Q-K included (สามเหลือง). */
  sian: v.optional(int(1, 10), 3),
  /** Which ace straights count: Q-K-A ('high'), A-2-3 ('low') or both. K-A-2 never does. */
  aceStraight: v.optional(v.picklist(['both', 'high', 'low']), 'both'),
  /** The dealer may settle everyone holding three (or two) cards before drawing (เจ้ามือจับ). */
  dealerCatch: v.optional(v.boolean(), true),
  /** Offer the cut (ตัดไพ่) to a rotating player before dealing. */
  cut: v.optional(v.boolean(), true),
  /** How many reshuffles the cutter may request per round. */
  reshufflePerRound: v.optional(int(0, 3), 1),
  /** Rotate the dealer every N rounds (0 = never). */
  rotateDealerEvery: v.optional(int(0, 50), 5),
  turnSeconds: v.optional(int(5, 60), 12),
  cutSeconds: v.optional(int(5, 60), 15),
  minBet: v.optional(int(1, 10_000), 10),
  maxBet: v.optional(int(1, 100_000), 500),
  buyIn: v.optional(int(10, 1_000_000), 1000),
  maxSeats: v.optional(int(2, 10), 10),
});

export type HouseRules = v.InferOutput<typeof HouseRulesSchema>;
export function parseRules(input: unknown): HouseRules {
  const raw = (input ?? {}) as Record<string, unknown>;
  // tables saved before `aceStraight` existed stored `allowQKA: false` to turn Q-K-A off
  if (raw.allowQKA === false && raw.aceStraight === undefined)
    return v.parse(HouseRulesSchema, { ...raw, aceStraight: 'low' });
  return v.parse(HouseRulesSchema, raw);
}
export const DEFAULT_RULES: HouseRules = parseRules({});
/** Validate rules that came from outside (a request or a saved table), or null when they are out of range. */
export function safeRules(input: unknown): HouseRules | null {
  const r = v.safeParse(HouseRulesSchema, input);
  return r.success ? r.output : null;
}

/**
 * Limits that span more than one field. A bet can never exceed the chips a player sits down with,
 * so the table maximum must fit inside the buy-in. Returns an error code, or null when the rules hold.
 */
export function checkRules(r: HouseRules): 'bet_order' | 'bet_over_buyin' | null {
  if (r.minBet > r.maxBet) return 'bet_order';
  if (r.maxBet > r.buyIn) return 'bet_over_buyin';
  return null;
}

const RULE_MESSAGES: Record<NonNullable<ReturnType<typeof checkRules>>, string> = {
  bet_order: 'ลงต่ำสุดต้องไม่มากกว่าลงสูงสุด',
  bet_over_buyin: 'ลงสูงสุดต้องไม่เกินชิปที่ใช้นั่ง',
};
/** `checkRules` as a rejection with a Thai message. */
export function rulesProblem(r: HouseRules): Reject | null {
  const code = checkRules(r);
  return code ? reject(code, RULE_MESSAGES[code]) : null;
}

/** 1 points · 2 สามเหลือง · 3 straight · 4 straight flush · 5 three of a kind (ตอง) · 6 pok. */
export type Category = 1 | 2 | 3 | 4 | 5 | 6;
export interface HandEval {
  cat: Category;
  /** Tie-breaker within the category (points, or rank for straights and tong). */
  pts: number;
  mult: number;
  pok: boolean;
  label: string;
}

export const cardValue = (c: Card): number => (c.r >= 10 ? 0 : c.r);
export const points = (cards: readonly Card[]): number => cards.reduce((a, c) => a + cardValue(c), 0) % 10;
const ptsLabel = (p: number) => (p === 0 ? 'บอด' : `${p} แต้ม`);
const POK_WORDS: Record<number, string> = { 8: 'แปด', 9: 'เก้า' };

/** Keep Thai descriptions independent of the multiplier configured by the house. */
export function pokLabel(cat: Category, pts: number, deng: number): string {
  switch (cat) {
    case 6:
      return `ป๊อก${POK_WORDS[pts]}${deng ? ' สองเด้ง' : ''}`;
    case 5:
      return 'ตอง';
    case 4:
      return 'สเตรทฟลัช';
    case 3:
      return 'เรียง';
    case 2:
      return 'สามเหลือง';
    case 1:
      return ptsLabel(pts) + (deng === 2 ? ' · สองเด้ง' : deng === 3 ? ' · สามเด้ง' : '');
  }
}

export function evaluate(cards: readonly Card[], rules: HouseRules = DEFAULT_RULES): HandEval {
  if (cards.length < 2 || cards.length > 3) throw new RangeError('a pok deng hand has 2 or 3 cards');
  const pts = points(cards);
  const first = cards[0]!;
  const sameSuit = cards.every((c) => c.s === first.s);
  if (cards.length === 2) {
    const deng = sameSuit || first.r === cards[1]!.r;
    const mult = deng ? rules.dengTwo : 1;
    const cat = pts >= 8 ? 6 : 1;
    return { cat, pts, mult, pok: cat === 6, label: pokLabel(cat, pts, deng ? 2 : 0) };
  }
  const rs = cards.map((c) => c.r).sort((a, b) => a - b);
  const [a, b, c] = rs as [number, number, number];
  if (a === c) return { cat: 5, pts: a, mult: rules.tong, pok: false, label: pokLabel(5, 0, 0) };
  // J-Q-K is three picture cards (สามเหลือง), not a straight; A-2-3 and Q-K-A depend on the house
  const run = b === a + 1 && c === b + 1 && a !== 11 && !(a === 1 && rules.aceStraight === 'high');
  const qka = rules.aceStraight !== 'low' && a === 1 && b === 12 && c === 13;
  if (run || qka) {
    const top = qka ? 14 : c;
    if (sameSuit) return { cat: 4, pts: top, mult: rules.straightFlush, pok: false, label: pokLabel(4, 0, 0) };
    return { cat: 3, pts: top, mult: rules.straight, pok: false, label: pokLabel(3, 0, 0) };
  }
  if (a >= 11) return { cat: 2, pts: 0, mult: rules.sian, pok: false, label: pokLabel(2, 0, 0) };
  return {
    cat: 1,
    pts,
    mult: sameSuit ? rules.dengThree : 1,
    pok: false,
    label: pokLabel(1, pts, sameSuit ? 3 : 0),
  };
}

/** Positive when `a` beats `b`, negative when it loses, 0 on a tie. */
export const compare = (a: HandEval, b: HandEval): number => Math.sign(a.cat !== b.cat ? a.cat - b.cat : a.pts - b.pts);

/** Chips the player wins (positive) or loses (negative) against the dealer, before table caps. */
export function payout(player: HandEval, dealer: HandEval, bet: number): number {
  const c = compare(player, dealer);
  if (c > 0) return bet * player.mult;
  if (c < 0) return -bet * dealer.mult;
  return 0;
}
