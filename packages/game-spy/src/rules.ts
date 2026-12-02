import { intIn } from '@tangwong/game-sdk';
import * as v from 'valibot';

/** How many places a round plays with: 20, 30, or the whole pool (40). */
export const LOCATION_CHOICES = [20, 30, 40] as const;

/**
 * House rules. Every field has a default, so `parseSpyRules({})` is a playable table. Both can also be changed by any
 * seated player before a round (the `setup` message), since หาสายลับ is set up round by round.
 */
export const SpyRulesSchema = v.object({
  /** Places in play each round, drawn at random from the pool (40 = all of them). */
  locations: v.optional(v.picklist(LOCATION_CHOICES), 30),
  /** Minutes of the round timer. */
  minutes: v.optional(intIn(3, 15), 8),
});
export type SpyRules = v.InferOutput<typeof SpyRulesSchema>;
export const parseSpyRules = (input: unknown): SpyRules => v.parse(SpyRulesSchema, input ?? {});
export function safeSpyRules(input: unknown): SpyRules | null {
  const r = v.safeParse(SpyRulesSchema, input);
  return r.success ? r.output : null;
}
export const SPY_DEFAULTS: SpyRules = parseSpyRules({});
