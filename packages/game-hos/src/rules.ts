import { intIn } from '@tangwong/game-sdk';
import * as v from 'valibot';

/** House rules. Every field has a default, so `parseHosRules({})` is a playable table. */
export const HosRulesSchema = v.object({
  /** Boards a player must win to take the match (1 = a single board). */
  target: v.optional(intIn(1, 5), 2),
  /** Seconds per move before the table moves for you. */
  turnSeconds: v.optional(intIn(10, 120), 45),
});
export type HosRules = v.InferOutput<typeof HosRulesSchema>;
export const parseHosRules = (input: unknown): HosRules => v.parse(HosRulesSchema, input ?? {});
export function safeHosRules(input: unknown): HosRules | null {
  const r = v.safeParse(HosRulesSchema, input);
  return r.success ? r.output : null;
}
export const HOS_DEFAULTS: HosRules = parseHosRules({});
