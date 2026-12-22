import { defineGame, intIn, type MessageOf } from '@tangwong/game-sdk';
import * as v from 'valibot';
import { stumpsBotStep } from './bot';
import {
  applyStumps,
  createStumps,
  restoreStumps,
  STUMPS_SEATS,
  type StumpsAction,
  type StumpsState,
  type StumpsView,
  viewStumps,
} from './game';
import { STUMPS_DEFAULTS, type StumpsRules, StumpsRulesSchema } from './rules';

/**
 * ข้อความเฉพาะของเกมตอไม้กลางป่าที่ฝั่ง client ส่งเข้ามาได้
 *
 * เป็นการเลือกแบบลับในรอบนั้น (แก้ได้เรื่อย ๆ จนกว่าทุกคนจะเลือกครบ):
 * - `stump`: เลือกตอไม้หมายเลข `n`
 * - `steal`: ขโมยตะกร้าของที่นั่งหมายเลข `n`
 * - `store`: เก็บตะกร้าเข้าโพรง
 */
export const STUMPS_MESSAGES = [
  v.object({
    t: v.literal('pick'),
    k: v.picklist(['stump', 'steal', 'store']),
    n: v.optional(intIn(0, STUMPS_SEATS - 1)),
  }),
] as const;

export type StumpsMessage = MessageOf<typeof STUMPS_MESSAGES>;

/** ข้อมูลพื้นฐานของโมดูลเกมตอไม้กลางป่า */
export const stumpsInfo = {
  id: 'stumps',
  prefix: 'stp',
  name: 'ตอไม้กลางป่า',
  maxTables: 4,
  economy: 'points',
  // ปุ่มบนโต๊ะให้ผู้เล่นนั่งช่องว่างแรกตามมุมมองของตัวเองได้ทันที
  anySeat: true,
  rules: { defaults: STUMPS_DEFAULTS },
} as const;

/** โมดูลเกมตอไม้กลางป่าสำหรับลงทะเบียนกับ host */
export const stumps = /* @__PURE__ */ defineGame<StumpsState, StumpsAction, StumpsView, StumpsRules>({
  ...stumpsInfo,
  rules: { ...stumpsInfo.rules, schema: StumpsRulesSchema },
  messages: STUMPS_MESSAGES,
  setup: createStumps,
  restore: restoreStumps,
  apply: applyStumps,
  view: viewStumps,
  seats: (s) => s.seats.map((x) => x && { id: x.id, name: x.name, bot: x.bot, chips: 0 }),
  status: (s) => ({
    phase: s.phase,
    round: s.round,
    live: s.phase === 'choose',
    deadline: s.deadline,
    rules: s.rules,
    next: s.next,
  }),
  bot: { step: stumpsBotStep },
});
