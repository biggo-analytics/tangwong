import { intIn } from '@tangwong/game-sdk';
import * as v from 'valibot';

/** House rules. Every field has a default, so `parseMakrukRules({})` is a playable table. */
export const MakrukRulesSchema = v.object({
  /** Boards a player must win to take the match (1 = a single board). */
  target: v.optional(intIn(1, 5), 2),
  /** Seconds per move before the table moves for you. */
  turnSeconds: v.optional(intIn(10, 300), 60),
});
export type MakrukRules = v.InferOutput<typeof MakrukRulesSchema>;
export const parseMakrukRules = (input: unknown): MakrukRules => v.parse(MakrukRulesSchema, input ?? {});
export function safeMakrukRules(input: unknown): MakrukRules | null {
  const r = v.safeParse(MakrukRulesSchema, input);
  return r.success ? r.output : null;
}
export const MAKRUK_DEFAULTS: MakrukRules = parseMakrukRules({});
