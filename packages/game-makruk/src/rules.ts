import { intIn } from '@tangwong/game-sdk';
import * as v from 'valibot';

/** `turnSeconds` value for "no time limit". */
export const MAKRUK_NO_TURN_LIMIT = 0;
/** The longest time per move that can be chosen. */
export const MAKRUK_MAX_TURN_SECONDS = 600;

/** House rules. Every field has a default, so `parseMakrukRules({})` is a playable table. */
export const MakrukRulesSchema = v.object({
  /** Boards a player must win to take the match (1 = a single board). */
  target: v.optional(intIn(1, 5), 2),
  /**
   * Seconds per move before the table moves for you; 0 = no limit (a board then waits for the player however long it
   * takes). Tables saved before 0 existed hold 10, 300 and keep reading as they did.
   */
  turnSeconds: v.optional(v.union([v.literal(MAKRUK_NO_TURN_LIMIT), intIn(10, MAKRUK_MAX_TURN_SECONDS)]), 60),
});
export type MakrukRules = v.InferOutput<typeof MakrukRulesSchema>;
export const parseMakrukRules = (input: unknown): MakrukRules => v.parse(MakrukRulesSchema, input ?? {});
export function safeMakrukRules(input: unknown): MakrukRules | null {
  const r = v.safeParse(MakrukRulesSchema, input);
  return r.success ? r.output : null;
}
export const MAKRUK_DEFAULTS: MakrukRules = parseMakrukRules({});

/** When the player to move runs out of time (`null`: the table has no time limit). */
export const makrukTurnDeadline = (rules: MakrukRules, now: number): number | null =>
  rules.turnSeconds === MAKRUK_NO_TURN_LIMIT ? null : now + rules.turnSeconds * 1000;
