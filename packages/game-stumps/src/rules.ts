import * as v from 'valibot';

/** ตัวเลือกเวลาตัดสินใจต่อรอบ (วินาที): `0` หมายถึงไม่จำกัดเวลา */
export const SECONDS_CHOICES = [0, 10, 15, 30] as const;

/**
 * กติกาโต๊ะของเกมตอไม้กลางป่า
 *
 * ทุกฟิลด์มีค่าเริ่มต้นครบ เพื่อให้ `parseStumpsRules({})` สร้างโต๊ะที่เล่นได้ทันที
 * และโต๊ะเก่าที่บันทึกไว้ยังโหลดพร้อมฟิลด์ใหม่ได้โดยไม่พัง
 */
export const StumpsRulesSchema = v.object({
  /** เวลาตัดสินใจต่อรอบเป็นวินาที (`0` = ไม่จำกัดเวลา) เมื่อหมดเวลาโต๊ะจะสุ่มเลือกให้คนที่ยังไม่เลือก */
  seconds: v.optional(v.picklist(SECONDS_CHOICES), 15),
});

export type StumpsRules = v.InferOutput<typeof StumpsRulesSchema>;

/** แปลงค่ากติกาโดยเติมค่าเริ่มต้นให้ฟิลด์ที่ขาด (throw หากข้อมูลไม่ตรง schema) */
export const parseStumpsRules = (input: unknown): StumpsRules => v.parse(StumpsRulesSchema, input ?? {});

/** แปลงค่ากติกาแบบปลอดภัย คืน `null` เมื่อข้อมูลไม่ถูกต้อง */
export function safeStumpsRules(input: unknown): StumpsRules | null {
  const r = v.safeParse(StumpsRulesSchema, input);
  return r.success ? r.output : null;
}

/** กติกาเริ่มต้นของโต๊ะ */
export const STUMPS_DEFAULTS: StumpsRules = parseStumpsRules({});
