import * as v from 'valibot';

/**
 * Rules the table host keeps for every game, beside the game's own. They travel in the same flat rules object as the
 * game's (the house's rules patch, `TableReport.rules` and `next`), so the house edits and shows them with the rest,
 * but the host takes them out before the game sees the rules, and a game must not use these names.
 *
 * - `bots`: anyone seated may add a bot (default). `false`: people only, the table refuses `addBot`.
 *
 * They apply at once, also mid-round: they only gate what the host does, never the round being played. A table saved
 * before a rule existed gets its default.
 */
export const TableRulesSchema = v.object({ bots: v.optional(v.boolean(), true) });
export type TableRules = v.InferOutput<typeof TableRulesSchema>;
export const TABLE_RULE_DEFAULTS: TableRules = { bots: true };
/** The rule names the host owns. */
export const TABLE_RULE_KEYS: readonly string[] = Object.keys(TABLE_RULE_DEFAULTS);

/** Split a rules patch from the house into the host's part and the game's part. */
export function splitRules(patch: Readonly<Record<string, unknown>>): {
  table: Record<string, unknown>;
  game: Record<string, unknown>;
} {
  const table: Record<string, unknown> = {};
  const game: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(patch)) (TABLE_RULE_KEYS.includes(k) ? table : game)[k] = x;
  return { table, game };
}

/** May people add bots at a table with these rules? Rules without the field (older tables and reports) say yes. */
export const botsAllowed = (rules: Readonly<Record<string, unknown>> | null | undefined): boolean =>
  rules?.bots !== false;
