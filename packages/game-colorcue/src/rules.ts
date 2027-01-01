import { intIn } from '@tangwong/game-sdk';
import * as v from 'valibot';

export const COLORCUE_SEATS = 8;
export const COLORCUE_MIN_PLAYERS = 3;
/** How the clue is given: typed on screen, or said in the house call. */
export const WAYS = ['type', 'say'] as const;
export type Way = (typeof WAYS)[number];
export const GOALS = [15, 20, 30] as const;
export const GOAL_MIN = 5;
export const GOAL_MAX = 100;

/** Seconds per step. `say` is how long a speaking hinter has before the step is skipped. */
export const COLORCUE_SECONDS = { pick: 60, guess1: 45, hint2: 45, guess2: 30, say: 120 } as const;
/** A reveal nobody moves on from moves on by itself. */
export const REVEAL_WAIT_SECONDS = 60;

export const CLUE_MAX = 20;
export const EXTRA_MAX = 30;

export const ColorCueRulesSchema = v.object({
  way: v.optional(v.picklist(WAYS), 'type'),
  goal: v.optional(intIn(GOAL_MIN, GOAL_MAX), 20),
});
export type ColorCueRules = v.InferOutput<typeof ColorCueRulesSchema>;
export const COLORCUE_DEFAULTS: ColorCueRules = v.parse(ColorCueRulesSchema, {});
export function safeColorCueRules(input: unknown): ColorCueRules | null {
  const r = v.safeParse(ColorCueRulesSchema, input);
  return r.success ? r.output : null;
}

const COLOUR_WORD = /^(สี)?(แดง|ส้ม|เหลือง|เขียว|ฟ้า|น้ำเงิน|คราม|ม่วง|ชมพู|น้ำตาล|เทา|ดำ|ขาว|ครีม)(อ่อน|เข้ม|สด|แก่|อม.*)?$/;
const COORDINATE = /^[ก-ฮ]?\s*[0-9๐-๙]+$/;

export const tidyClue = (text: string): string => text.trim().replace(/\s+/g, ' ');

/**
 * Why a typed clue is refused, in Thai, or null when it is fine. The first clue is one word; the extra one up to two.
 * Thai is written without spaces, so words are counted by spaces only.
 */
export function clueProblem(text: string, extra: boolean): string | null {
  const clue = tidyClue(text);
  const words = clue ? clue.split(' ') : [];
  if (!words.length) return extra ? 'พิมพ์คำใบ้ หรือกดไม่ใบ้เพิ่ม' : 'พิมพ์คำใบ้ก่อน';
  if (!extra && words.length > 1) return 'รอบแรกใบ้ได้ 1 คำ เว้นวรรคไม่ได้';
  if (extra && words.length > 2) return 'ใบ้เพิ่มได้ไม่เกิน 2 คำ';
  const max = extra ? EXTRA_MAX : CLUE_MAX;
  if (clue.length > max) return `คำใบ้ยาวได้ไม่เกิน ${max} ตัวอักษร`;
  if (words.some((w) => COLOUR_WORD.test(w))) return 'ใช้ชื่อสีไม่ได้ ลองใช้ชื่อสิ่งของ';
  if (words.some((w) => COORDINATE.test(w)) || COORDINATE.test(words.join(''))) return 'ใช้พิกัดไม่ได้';
  return null;
}
