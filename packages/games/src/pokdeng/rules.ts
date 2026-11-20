import * as v from 'valibot';
import type { Card } from '../cards';

const int = (min: number, max: number) => v.pipe(v.number(), v.integer(), v.minValue(min), v.maxValue(max));

/**
 * House rules. Every point where sources disagree is a setting here.
 * Defaults follow the simplified rules used in prototype v3 and are pending the Phase 2 research
 * (docs/design/games/pokdeng.md).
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
  /** Three picture cards that are not a straight (ผี / เซียน). */
  sian: v.optional(int(1, 10), 3),
  /** Whether Q-K-A counts as a straight. */
  allowQKA: v.optional(v.boolean(), true),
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
  maxSeats: v.optional(int(2, 9), 6),
});

export type HouseRules = v.InferOutput<typeof HouseRulesSchema>;
export const parseRules = (input: unknown): HouseRules => v.parse(HouseRulesSchema, input ?? {});
export const DEFAULT_RULES: HouseRules = parseRules({});

/** 1 normal points · 2 sian · 3 straight · 4 three of a kind · 5 pok. */
export type Category = 1 | 2 | 3 | 4 | 5;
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

export function evaluate(cards: readonly Card[], rules: HouseRules = DEFAULT_RULES): HandEval {
  if (cards.length < 2 || cards.length > 3) throw new RangeError('a pok deng hand has 2 or 3 cards');
  const pts = points(cards);
  const first = cards[0]!;
  const sameSuit = cards.every((c) => c.s === first.s);
  if (cards.length === 2) {
    const deng = sameSuit || first.r === cards[1]!.r;
    const mult = deng ? rules.dengTwo : 1;
    if (pts >= 8) return { cat: 5, pts, mult, pok: true, label: `ป๊อก${POK_WORDS[pts]}${deng ? ' สองเด้ง' : ''}` };
    return { cat: 1, pts, mult, pok: false, label: ptsLabel(pts) + (deng ? ' · สองเด้ง' : '') };
  }
  const rs = cards.map((c) => c.r).sort((a, b) => a - b);
  const [a, b, c] = rs as [number, number, number];
  if (a === c) return { cat: 4, pts: a, mult: rules.tong, pok: false, label: 'ตอง' };
  const run = b === a + 1 && c === b + 1;
  const qka = rules.allowQKA && a === 1 && b === 12 && c === 13;
  if (run || qka) {
    return {
      cat: 3,
      pts: qka ? 14 : c,
      mult: sameSuit ? rules.straightFlush : rules.straight,
      pok: false,
      label: sameSuit ? 'เรียงดอกเดียวกัน' : 'เรียง',
    };
  }
  if (a >= 11) return { cat: 2, pts: 0, mult: rules.sian, pok: false, label: 'ผี (เซียน)' };
  return {
    cat: 1,
    pts,
    mult: sameSuit ? rules.dengThree : 1,
    pok: false,
    label: ptsLabel(pts) + (sameSuit ? ' · สามเด้ง' : ''),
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
