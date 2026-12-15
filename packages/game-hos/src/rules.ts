import { intIn } from '@tangwong/game-sdk';
import * as v from 'valibot';

/** `turnSeconds` value for "no time limit". */
export const HOS_NO_TURN_LIMIT = 0;
/** The longest time per move that can be chosen. */
export const HOS_MAX_TURN_SECONDS = 600;

/** House rules. Every field has a default, so `parseHosRules({})` is a playable table. */
export const HosRulesSchema = v.object({
  /** Boards a player must win to take the match (1 = a single board). */
  target: v.optional(intIn(1, 5), 2),
  /**
   * Seconds per move before the table moves for you; 0 = no limit (a board then waits for the player however long it
   * takes). Tables saved before 0 existed hold 10, 120 and keep reading as they did.
   */
  turnSeconds: v.optional(v.union([v.literal(HOS_NO_TURN_LIMIT), intIn(10, HOS_MAX_TURN_SECONDS)]), 45),
});
export type HosRules = v.InferOutput<typeof HosRulesSchema>;
export const parseHosRules = (input: unknown): HosRules => v.parse(HosRulesSchema, input ?? {});
export function safeHosRules(input: unknown): HosRules | null {
  const r = v.safeParse(HosRulesSchema, input);
  return r.success ? r.output : null;
}
export const HOS_DEFAULTS: HosRules = parseHosRules({});

/** When the player to move runs out of time (`null`: the table has no time limit). */
export const hosTurnDeadline = (rules: HosRules, now: number): number | null =>
  rules.turnSeconds === HOS_NO_TURN_LIMIT ? null : now + rules.turnSeconds * 1000;
