import * as v from 'valibot';
import type { MessageSchema } from './module';

export const intIn = (min: number, max: number) => v.pipe(v.number(), v.integer(), v.minValue(min), v.maxValue(max));
/** One line of text without control characters. */
export const shortText = (max: number) =>
  v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(max), v.regex(/^[^\p{Cc}]*$/u));

/** Longest line of table chat, in characters. */
export const TABLE_CHAT_MAX = 300;

export const BOT_STYLES = ['easy', 'bold', 'hard'] as const;
export const BotStyleSchema = v.picklist(BOT_STYLES);
export const THROW_ITEMS = ['egg', 'slipper', 'flower', 'heart'] as const;
export const ThrowItemSchema = v.picklist(THROW_ITEMS);
export type ThrowItem = (typeof THROW_ITEMS)[number];

/** A card on the wire: rank then suit, e.g. "10H", "QS", "AC". */
export const CardCodeSchema = v.pipe(v.string(), v.regex(/^(A|[2-9]|10|J|Q|K)[SHDC]$/));
export const cardList = (min: number, max: number) =>
  v.pipe(v.array(CardCodeSchema), v.minLength(min), v.maxLength(max));

/** Seat numbers on the wire. Each game checks the real range for its table. */
export const SeatSchema = intIn(0, 15);

/** How long a seated person may have no connection to the table before the other side can claim the board. */
export const CLAIM_AFTER_MS = 5 * 60_000;

/**
 * Messages every table understands; the host handles them (with the module's help) for every game.
 * A game adds its own in `GameModule.messages` and must not reuse these `t` values.
 */
export const CORE_MESSAGES = [
  v.object({ t: v.literal('sit'), seat: SeatSchema }),
  v.object({ t: v.literal('leave') }),
  v.object({ t: v.literal('start') }),
  v.object({ t: v.literal('addBot'), seat: SeatSchema, style: BotStyleSchema }),
  v.object({ t: v.literal('kickBot'), seat: SeatSchema }),
  v.object({ t: v.literal('say'), text: shortText(60) }),
  v.object({ t: v.literal('throw'), item: ThrowItemSchema, seat: SeatSchema }),
  /** A line in the table-only chat (seen by everyone connected to this table, never by the house). */
  v.object({ t: v.literal('chat'), text: shortText(TABLE_CHAT_MAX) }),
  /**
   * Win a round the other person has walked away from: allowed once they have had no connection to the table for
   * CLAIM_AFTER_MS while a round with no time limit is on. The host checks it and plays the game's `resign` for them.
   */
  v.object({ t: v.literal('claimWin') }),
  /**
   * Start the game over: board and win counts back to 0, everybody keeps their seat. A seated player asks, every
   * other seated person answers yes or no, the asker may withdraw. No `op` means ask.
   */
  v.object({ t: v.literal('reset'), op: v.optional(v.picklist(['ask', 'yes', 'no', 'end'])) }),
] as const;
export const CORE_TYPES: readonly string[] = CORE_MESSAGES.map((m) => m.entries.t.literal);
export type CoreMessage = v.InferOutput<(typeof CORE_MESSAGES)[number]>;

/** A message a game's client sends: one of the module's message schemas, without the `v` envelope. */
export type MessageOf<M extends readonly MessageSchema[]> = v.InferOutput<M[number]>;

export type TableMessage = { t: string } & Record<string, unknown>;

/** The wire protocol version every table frame carries as `v`. */
export const TABLE_PROTOCOL = 1;

/**
 * Every message a client may send to a table of one game: core first, then the game's own,
 * each wrapped in the `{ v: 1 }` envelope.
 */
export function tableMessageSchema(messages: readonly MessageSchema[]): v.GenericSchema<unknown, TableMessage> {
  const wrap = (m: MessageSchema) => v.object({ ...m.entries, v: v.literal(TABLE_PROTOCOL) });
  return v.variant('t', [...CORE_MESSAGES, ...messages].map(wrap)) as unknown as v.GenericSchema<unknown, TableMessage>;
}
