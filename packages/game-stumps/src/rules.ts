import * as v from 'valibot';

/** Seconds a round's choice may take: 0 = no limit. The table host picks one when opening the table. */
export const SECONDS_CHOICES = [0, 10, 15, 30] as const;

/**
 * House rules. Every field has a default, so `parseStumpsRules({})` is a playable table and tables saved by an older
 * version pick up new fields on load.
 */
export const StumpsRulesSchema = v.object({
  /** Seconds to choose each round (0 = no limit). When it runs out the table chooses at random for whoever is late. */
  seconds: v.optional(v.picklist(SECONDS_CHOICES), 15),
});
export type StumpsRules = v.InferOutput<typeof StumpsRulesSchema>;
export const parseStumpsRules = (input: unknown): StumpsRules => v.parse(StumpsRulesSchema, input ?? {});
export function safeStumpsRules(input: unknown): StumpsRules | null {
  const r = v.safeParse(StumpsRulesSchema, input);
  return r.success ? r.output : null;
}
export const STUMPS_DEFAULTS: StumpsRules = parseStumpsRules({});
