import type { GameCtx, Rng } from '@tangwong/game-sdk';
import {
  countTotal,
  type StumpsAction,
  type StumpsChoice,
  type StumpsCounts,
  type StumpsState,
  stumpsChoosers,
} from './game';

const BOT_STORE_MIN_ITEMS = 5;
const BOT_STORE_CHANCE = 35;
const BOT_STEAL_CHANCE = 55;
const BOT_STEAL_TARGET_MIN_ITEMS = 4;

/** หาคู่แข่งที่มีของในตะกร้ามากที่สุด (หากเสมอกันเลือกคนแรกที่เจอตามลำดับที่นั่ง) */
function findRichestOpponent(s: StumpsState, seat: number): number {
  const others = s.players.filter((p) => p !== seat);
  return others.reduce((best, p) => (countTotal(s.baskets[p]!) > countTotal(s.baskets[best]!) ? p : best), others[0]!);
}

/** สุ่มเลือกตอไม้โดยให้น้ำหนักตามจำนวนผลไม้บนตอ (+1 เพื่อไม่ให้ตอว่างโอกาสเป็นศูนย์) */
function pickWeightedStump(stumps: readonly StumpsCounts[], rng: Rng): number {
  const weights = stumps.map((st) => countTotal(st) + 1);
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  let r = rng.int(totalWeight);
  for (let n = 0; n < weights.length - 1; n++) {
    if (r < weights[n]!) return n;
    r -= weights[n]!;
  }
  return weights.length - 1;
}

/** ตัดสินใจเลือก action ให้บอท: เก็บเข้าโพรงเมื่อของเยอะ, ขโมยคนตะกร้าหนา, ที่เหลือเน้นตอไม้ */
function decideBotChoice(s: StumpsState, seat: number, rng: Rng): StumpsChoice {
  const myItems = countTotal(s.baskets[seat]!);
  const roll = rng.int(100);
  if (myItems >= BOT_STORE_MIN_ITEMS && roll < BOT_STORE_CHANCE) return { k: 'store' };

  const richest = findRichestOpponent(s, seat);
  if (roll < BOT_STEAL_CHANCE && countTotal(s.baskets[richest]!) >= BOT_STEAL_TARGET_MIN_ITEMS) {
    return { k: 'steal', n: richest };
  }
  return { k: 'stump', n: pickWeightedStump(s.stumps, rng) };
}

/**
 * ให้บอทที่ยังไม่เลือกตัดสินใจหนึ่งตา
 *
 * หมายเหตุสำคัญ: การตรวจว่ามีบอทต้องเล่นหรือไม่ขึ้นกับ state ล้วน ๆ (host อาจเรียกด้วย seed คงที่เพื่อเช็กว่าจะตั้ง alarm หรือไม่)
 * ตัวเลขสุ่มจาก `ctx.rng` จะถูกใช้เฉพาะตอนตัดสินใจเลือกเท่านั้น
 */
export function stumpsBotStep(s: StumpsState, ctx: GameCtx): StumpsAction | null {
  if (s.phase !== 'choose') return null;
  const seat = stumpsChoosers(s).find((p) => s.seats[p]?.bot && s.choices[p] === null);
  if (seat === undefined) return null;

  const bot = s.seats[seat]!;
  const choice = decideBotChoice(s, seat, ctx.rng);
  return choice.k === 'store'
    ? { t: 'pick', id: bot.id, k: 'store' }
    : { t: 'pick', id: bot.id, k: choice.k, n: choice.n };
}
