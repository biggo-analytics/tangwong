import type * as v from 'valibot';
import type { Rng } from './rng';

/** Everything a reducer may depend on besides state and action. Randomness and time only come from here. */
export interface GameCtx {
  rng: Rng;
  now: number;
}

export interface Reject {
  ok: false;
  /** Stable machine code (snake_case). The web app may translate it. */
  code: string;
  /** Thai message shown to the player when the web app has no translation. */
  message: string;
}
export type Result<S> = { ok: true; state: S } | Reject;

export const reject = (code: string, message: string): Reject => ({ ok: false, code, message });
export const accept = <S>(state: S): Result<S> => ({ ok: true, state });

export type BotStyle = 'easy' | 'bold' | 'hard';

/**
 * House rules are one flat object of numbers, booleans and short strings, so the house can store them,
 * send partial changes, and show them without knowing the game.
 */
export type RulesShape = Record<string, number | boolean | string>;

/**
 * Actions the table host sends to every game. A module must handle all of them in `apply`.
 * The host fills `id` from the authenticated connection, never from the client.
 */
export type CoreAction<R> =
  /** Take a seat. `chips` is the buy-in already moved to escrow (0 for points games); `bot` is set for bots. */
  | { t: 'sit'; seat: number; id: string; name: string; chips: number; bot: BotStyle | null }
  /** Give the seat back. Only between rounds; the host refunds the chips the seat held. */
  | { t: 'leave'; id: string }
  /** Start the next round (or a new match) — any seated player may ask. */
  | { t: 'start'; id: string }
  /**
   * The house owner changed the rules (already validated against `rules.schema` and `rules.check`).
   * Apply at once between rounds; during a round keep them and apply when the round ends.
   */
  | { t: 'rules'; rules: R }
  /** The deadline the module reported has passed: act for whoever is late. */
  | { t: 'timeout' };

/** One seat as the host needs to see it. */
export interface SeatSummary {
  id: string;
  name: string;
  bot: BotStyle | null;
  /** Chips on the seat (always 0 in points games). */
  chips: number;
}

/** What the host needs to know about the table right now. */
export interface TableStatus<R> {
  /** Free-form phase name, shown nowhere but useful in logs and tests. */
  phase: string;
  /** Rounds (or hands) started so far. */
  round: number;
  /** A round is being played: nobody may leave and the table cannot close. */
  live: boolean;
  /** When the host should send `timeout`, or null. */
  deadline: number | null;
  rules: R;
  /** Rules waiting for the round to end. */
  next: R | null;
}

/** A finished round the host keeps for replays and, in chips games, records in the house league. */
export interface FinishedRound {
  /** Unique and stable for this round (the league uses it to ignore repeats). */
  key: string;
  round: number;
  /** Anything JSON: served back by the replay API. */
  record: unknown;
  /** Human players' results for the league. Leave bots out here: the host passes the list on as it is. */
  results: { id: string; name: string; delta: number; label: string }[];
}

/** A Valibot object schema for one client message: `{ t: literal, ...fields }`. */
// biome-ignore lint/suspicious/noExplicitAny: message fields are game-defined
export type MessageSchema = v.ObjectSchema<{ t: v.LiteralSchema<string, undefined> } & v.ObjectEntries, any>;

/**
 * A game module (plug-in). Everything here is pure and synchronous: no I/O, no clocks, no Math.random.
 * The table host (a Durable Object) stores the state, runs timers and bots, moves chips and talks to players.
 * See docs/games/module-contract.md.
 *
 * - `S` state: JSON-serialisable, holds secrets (deck, hands) the server never sends.
 * - `A` the game's own actions (draw, bet, mark …), each with `t` and the player's `id`.
 * - `V` the view one viewer may see.
 * - `R` house rules.
 */
export interface GameModule<S, A extends { t: string }, V, R extends RulesShape> {
  /** Stable id stored with every table, e.g. 'pokdeng'. Never change it once shipped. */
  id: string;
  /** Table ids are `<prefix>-<n>` (pok-1, dum-2). Never change it once shipped: it names stored objects. */
  prefix: string;
  /** Thai name shown in the house, e.g. 'ป๊อกเด้ง'. */
  name: string;
  /** How many tables of this game one house may run. */
  maxTables: number;
  /** 'chips' games take a buy-in and settle in house chips; 'points' games never touch chips. */
  economy: 'chips' | 'points';
  /** New houses open one table of this game. */
  starter?: boolean;
  /**
   * Seats are only an order (the table offers "sit" and "add a bot", not a choice of seat): someone asking for a seat
   * that was taken meanwhile, as when two people press at once, gets the next free one instead of a refusal.
   */
  anySeat?: boolean;
  rules: {
    schema: v.GenericSchema<unknown, R>;
    defaults: R;
    /** Limits across fields; returns a code (and a Thai message) when the rules cannot work. */
    check?(rules: R): Reject | null;
  };
  /** Client messages for this game's own actions (the host adds sit, leave, start, bots, say, throw and chat). */
  messages: readonly MessageSchema[];
  setup(rules: R): S;
  /** Load a state saved by an older version (fill in fields added since). */
  restore(saved: S): S;
  apply(state: S, action: A | CoreAction<R>, ctx: GameCtx): Result<S>;
  /** The only thing a client receives. `viewer` null is a spectator. Must never contain hidden information. */
  view(state: S, viewer: string | null): V;
  seats(state: S): readonly (SeatSummary | null)[];
  status(state: S): TableStatus<R>;
  /**
   * Board games: the position as a short string (one character per square), put in the table's report so everyone in
   * the house can draw a live mini-board. Public information only. Leave it out for games without a board.
   */
  position?(state: S): string;
  /** Chips a player brings to a seat (chips games only). */
  buyIn?(rules: R): number;
  /** Chips games: cards are out with stakes on them, so the table cannot start over before the round is settled. */
  mustFinish?(state: S): boolean;
  bot?: {
    /** Optional cheap scheduling check. Must equal step(state, ctx) !== null for every ctx. */
    due?(state: S): boolean;
    /** The next bot action, if a bot is due to act. The host waits a moment, then applies it. */
    step(state: S, ctx: GameCtx): A | CoreAction<R> | null;
    /** Bot actions to apply right before a round starts (Pok Deng: bots place bets). */
    beforeStart?(state: S, ctx: GameCtx): (A | CoreAction<R>)[];
  };
  /** After every change: a round that just finished, or null. */
  finished?(prev: S, next: S, table: string): FinishedRound | null;
}

/** Define a module with full type inference. */
export const defineGame = <S, A extends { t: string }, V, R extends RulesShape>(
  m: GameModule<S, A, V, R>,
): GameModule<S, A, V, R> => m;

/** Any module, for registries. */
// biome-ignore lint/suspicious/noExplicitAny: registries hold modules of every game
export type AnyGameModule = GameModule<any, any, any, any>;
