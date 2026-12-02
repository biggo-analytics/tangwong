import { intIn } from '@tangwong/game-sdk';
import * as v from 'valibot';

/** Colour pairs: the white side's set first. wb white–blue, wk white–black, gk gold–black, gb gold–blue. */
export const CHESS_PAIRS = ['wb', 'wk', 'gk', 'gb'] as const;
export type ChessPair = (typeof CHESS_PAIRS)[number];

/** House rules. Every field has a default, so `parseChessRules({})` is a playable table. */
export const ChessRulesSchema = v.object({
  /** Boards a player must win to take the match (1 = a single board). */
  target: v.optional(intIn(1, 5), 2),
  /** Seconds per move before the table moves for you. */
  turnSeconds: v.optional(intIn(10, 300), 60),
  /** The piece colours: the first one is the side that moves first. */
  pieces: v.optional(v.picklist(CHESS_PAIRS), 'wb'),
});
export type ChessRules = v.InferOutput<typeof ChessRulesSchema>;
export const parseChessRules = (input: unknown): ChessRules => v.parse(ChessRulesSchema, input ?? {});
export function safeChessRules(input: unknown): ChessRules | null {
  const r = v.safeParse(ChessRulesSchema, input);
  return r.success ? r.output : null;
}
export const CHESS_DEFAULTS: ChessRules = parseChessRules({});
