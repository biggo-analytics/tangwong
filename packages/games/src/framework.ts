import type { Rng } from './rng';

/** Everything a reducer may depend on besides state and action. Randomness only comes from `rng`. */
export interface GameCtx {
  rng: Rng;
  now: number;
}

export interface Reject {
  ok: false;
  code: string;
  message: string;
}
export type Result<S> = { ok: true; state: S } | Reject;

export const reject = (code: string, message: string): Reject => ({ ok: false, code, message });

export interface ChipDelta {
  playerId: string;
  delta: number;
}

export type BotStyle = 'easy' | 'bold' | 'hard';

/** Contract every game plugin implements (see docs/design/games/framework.md). */
export interface GameDef<S, A, V, R> {
  id: string;
  name: string;
  minPlayers: number;
  maxPlayers: number;
  parseRules(input: unknown): R;
  setup(rules: R): S;
  apply(state: S, action: A, ctx: GameCtx): Result<S>;
  /** The only representation sent to a client. Must never contain hidden information. */
  playerView(state: S, playerId: string | null): V;
  isRoundOver(state: S): boolean;
  score(state: S): ChipDelta[];
  bot: { step(state: S, ctx: GameCtx): A | null };
}

export const defineGame = <S, A, V, R>(def: GameDef<S, A, V, R>): GameDef<S, A, V, R> => def;
