import { checkRules, type DummyRules, type HouseRules, parseDummyRules, parseRules } from '@tangwong/games';
import type { TableSummary } from '@tangwong/protocol';
import { fmt } from './util';

export const POK_DEFAULTS: HouseRules = parseRules({});
export const DUMMY_DEFAULTS: DummyRules = parseDummyRules({});

/** One-tap stake levels. The middle one is the default table. Chips have no cash value. */
export const STAKES = [
  { id: 'small', label: 'เล็ก', hint: 'เล่นขำ ๆ', buyIn: 500, minBet: 5, maxBet: 100 },
  { id: 'mid', label: 'กลาง', hint: 'มาตรฐาน', buyIn: 1000, minBet: 10, maxBet: 500 },
  { id: 'big', label: 'ใหญ่', hint: 'เดิมพันสูง', buyIn: 5000, minBet: 50, maxBet: 2000 },
] as const;
export type StakeId = (typeof STAKES)[number]['id'] | 'custom';

export function stakeOf(r: Pick<HouseRules, 'buyIn' | 'minBet' | 'maxBet'>): StakeId {
  return STAKES.find((p) => p.buyIn === r.buyIn && p.minBet === r.minBet && p.maxBet === r.maxBet)?.id ?? 'custom';
}

/** Number ranges the server accepts (packages/games HouseRulesSchema). */
const LIMITS = {
  buyIn: [10, 1_000_000],
  minBet: [1, 10_000],
  maxBet: [1, 100_000],
} as const;
const LIMIT_TEXT = { buyIn: 'ชิปที่ใช้นั่ง', minBet: 'ลงต่ำสุด', maxBet: 'ลงสูงสุด' } as const;

/** What is wrong with these Pok Deng rules, in Thai, or null when the server will take them. */
export function pokError(r: HouseRules): string | null {
  for (const k of ['buyIn', 'minBet', 'maxBet'] as const) {
    const [lo, hi] = LIMITS[k];
    const n = r[k];
    if (!Number.isInteger(n) || n < lo || n > hi) return `${LIMIT_TEXT[k]}ต้องเป็นเลข ${fmt(lo)}–${fmt(hi)}`;
  }
  const bad = checkRules(r);
  if (bad === 'bet_order') return 'ลงต่ำสุดต้องไม่มากกว่าลงสูงสุด';
  if (bad === 'bet_over_buyin') return 'ลงสูงสุดต้องไม่เกินชิปที่ใช้นั่ง';
  return null;
}

/**
 * Bet buttons for a table: the minimum, round numbers in between (1-2-5 steps) and the maximum,
 * at most `count` of them, leaving out what the player cannot afford.
 */
export function betSteps(min: number, max: number, chips: number, count = 6): number[] {
  const nice: number[] = [];
  for (let p = 1; p <= 100_000; p *= 10)
    for (const k of [1, 2, 5]) {
      const n = k * p;
      if (n > min && n < max) nice.push(n);
    }
  const room = Math.max(0, count - 2);
  const mids =
    nice.length <= room
      ? nice
      : Array.from({ length: room }, (_, i) => nice[Math.round(((i + 1) * (nice.length + 1)) / (room + 1)) - 1]!);
  return [...new Set([min, ...mids, max])].filter((b) => b >= min && b <= max && b <= chips);
}

export const stakeText = (r: HouseRules) => `ลง ${fmt(r.minBet)}–${fmt(r.maxBet)} · นั่ง ${fmt(r.buyIn)} ชิป`;

/** The short line under a table's name in the house list. */
export function tableLine(t: TableSummary): string {
  return t.game === 'pokdeng' ? stakeText(t.rules) : `เล่นถึง ${fmt(t.rules.target)} แต้ม · ไม่ใช้ชิป`;
}

export const ACE_TEXT: Record<HouseRules['aceStraight'], string> = {
  both: 'A-2-3 และ Q-K-A',
  high: 'Q-K-A เท่านั้น',
  low: 'A-2-3 เท่านั้น',
};
export const dealerText = (n: number) => (n === 0 ? 'ไม่เปลี่ยน' : n === 1 ? 'ทุกตา' : `ทุก ${n} ตา`);

/** Every Pok Deng rule as [label, value] lines, for the read-only sheet and change notices. */
export function pokLines(r: HouseRules): [string, string][] {
  const lines: [string, string][] = [
    ['ลงต่อตา', `${fmt(r.minBet)}–${fmt(r.maxBet)} ชิป`],
    ['ชิปที่ใช้นั่ง', `${fmt(r.buyIn)} ชิป`],
    ['ที่นั่ง', `${r.maxSeats} ที่ (รวมเจ้ามือ)`],
    ['เวลาคิดต่อตา', `${r.turnSeconds} วินาที`],
    ['เปลี่ยนเจ้ามือ', dealerText(r.rotateDealerEvery)],
    ['เจ้ามือจับ', r.dealerCatch ? 'ได้' : 'ไม่ได้'],
    ['ตัดไพ่ก่อนแจก', r.cut ? `ได้ · ขอสับใหม่ได้ ${r.reshufflePerRound} ครั้ง` : 'ไม่ตัด'],
    ['สองเด้ง / สามเด้ง', `×${r.dengTwo} / ×${r.dengThree}`],
    ['ตอง', `×${r.tong}`],
    ['สเตรทฟลัช', `×${r.straightFlush}`],
    ['เรียง', `×${r.straight} · นับ ${ACE_TEXT[r.aceStraight]}`],
    ['สามเหลือง', `×${r.sian}`],
  ];
  return lines;
}

export function dummyLines(r: DummyRules): [string, string][] {
  return [
    ['เล่นถึง', `${fmt(r.target)} แต้ม`],
    ['ที่นั่ง', `${r.maxSeats} ที่`],
    ['เวลาคิดต่อตา', `${r.turnSeconds} วินาที`],
    ['ลงไพ่ก่อนเกิด', r.meldBeforeBorn ? 'ได้' : 'ไม่ได้ (ต้องเกิดก่อน)'],
    ['โบนัสน็อค', `${r.knockBonus} แต้ม`],
    ['โบนัสหัว', `${r.headBonus} แต้ม`],
    ['ค่าปรับ', `${r.penalty} แต้ม`],
  ];
}

/** "ลงต่อตา 5–100 ชิป · เวลาคิดต่อตา 20 วินาที": what changed, for the toast players see. */
export function changeText(before: [string, string][], after: [string, string][], max = 3): string {
  const was = new Map(before);
  const diff = after.filter(([k, v]) => was.get(k) !== v).map(([k, v]) => `${k} ${v}`);
  return diff.length > max ? `${diff.slice(0, max).join(' · ')} และอื่น ๆ` : diff.join(' · ');
}
