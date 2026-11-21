import { intIn } from '@tangwong/game-sdk';
import * as v from 'valibot';

/**
 * House rules. Every field has a default, so `parseXoRules({})` is a playable table and tables saved by
 * an older version pick up new fields on load.
 */
export const XoRulesSchema = v.object({
  /** Games a player must win to take the match (1 = a single game). */
  target: v.optional(intIn(1, 5), 2),
  /** Seconds per move before the table moves for you. */
  turnSeconds: v.optional(intIn(5, 60), 15),
});
export type XoRules = v.InferOutput<typeof XoRulesSchema>;
export const parseXoRules = (input: unknown): XoRules => v.parse(XoRulesSchema, input ?? {});
export function safeXoRules(input: unknown): XoRules | null {
  const r = v.safeParse(XoRulesSchema, input);
  return r.success ? r.output : null;
}
export const XO_DEFAULTS: XoRules = parseXoRules({});
