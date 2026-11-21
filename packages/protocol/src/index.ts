import { type BotStyle, BotStyleSchema, type RulesShape, type ThrowItem, ThrowItemSchema } from '@tangwong/game-sdk';
import type { DrawGuessView, LogEvent, Reveal, RoundResult } from '@tangwong/games';
import {
  CHAT_TEXT_MAX,
  ITEM_TEXT_MAX,
  type MeetChat,
  type MeetView,
  TURN_CHOICES,
  UPDATE_TEXT_MAX,
  WHO_MAX,
} from '@tangwong/meeting';
import * as v from 'valibot';
import type { Look } from './look';
import type { Dir } from './move';

export * from './look';
export * from './move';

/** Every JSON message carries `v`. Bump it on breaking changes; servers reject unknown versions. */
export const PROTOCOL_VERSION = 1 as const;
/** Table frames are small. */
export const MAX_MESSAGE_BYTES = 4096;
/** House frames may carry WebRTC session descriptions. */
export const MAX_SPACE_MESSAGE_BYTES = 16_384;

const V = v.literal(PROTOCOL_VERSION);
const intIn = (min: number, max: number) => v.pipe(v.number(), v.integer(), v.minValue(min), v.maxValue(max));
const shortText = (max: number) =>
  v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(max), v.regex(/^[^\p{Cc}]*$/u));
const sid = intIn(1, 65_535);
/** Several lines of text (may be empty): newlines and tabs allowed, other control characters not. */
const longText = (max: number) => v.pipe(v.string(), v.trim(), v.maxLength(max), v.regex(/^(?:[^\p{Cc}]|[\n\t])*$/u));

export { type BotStyle, BotStyleSchema, type RulesShape, type ThrowItem, ThrowItemSchema };
export const EMOTES = ['wave', 'laugh', 'clap', 'heart', 'fire', 'cry', 'wow', 'pray'] as const;
export type Emote = (typeof EMOTES)[number];
export const STATUSES = ['free', 'busy', 'away'] as const;
export type Status = (typeof STATUSES)[number];
/** What a scheduled get-together is for (the schedule calls them all "วง"). */
export const GAMES = ['pokdeng', 'dummy', 'board', 'hangout', 'meeting'] as const;
export type GameKind = (typeof GAMES)[number];
export const GAME_LABELS: Record<GameKind, string> = {
  pokdeng: 'ป๊อกเด้ง',
  dummy: 'ดัมมี่',
  board: 'บอร์ดเกม',
  hangout: 'คอลคุยเล่น',
  meeting: 'ประชุม',
};
export const RSVPS = ['yes', 'maybe', 'no'] as const;
export type Rsvp = (typeof RSVPS)[number];
export const ROLES = ['owner', 'mod', 'member'] as const;
export type Role = (typeof ROLES)[number];

/** Chips a member gets on joining a house, and the daily salary on top (no real-money value). */
export const START_CHIPS = 1000;
export const DAILY_CHIPS = 200;

// ---- card tables ----
/*
 * Which games exist, their table ids (pok-1, dum-2 …) and default names come from the game registry
 * in @tangwong/games (GAMES, gameOfTable, tableIdsOf, defaultTableName). The wire shapes live here.
 */
export const TableNameSchema = v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(30), v.regex(/^[^\p{Cc}]*$/u));
/** One table the house runs. */
export interface TableConf {
  table: string;
  /** A game id from the registry (pokdeng, dummy, xo …). */
  game: string;
  name: string;
}

/*
 * Client → table messages are defined by each game module (GameModule.messages) on top of the core table
 * messages in @tangwong/game-sdk (sit, leave, start, addBot, kickBot, say, throw). Every frame carries `v`.
 */

const IceSchema = v.object({
  candidate: v.pipe(v.string(), v.maxLength(1024)),
  sdpMid: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(64)))),
  sdpMLineIndex: v.optional(v.nullable(intIn(0, 64))),
  usernameFragment: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(256)))),
});
export const RtcSignalSchema = v.variant('kind', [
  v.object({
    kind: v.literal('sdp'),
    type: v.picklist(['offer', 'answer']),
    sdp: v.pipe(v.string(), v.maxLength(15_000)),
  }),
  v.object({ kind: v.literal('ice'), candidate: v.nullable(IceSchema) }),
  v.object({ kind: v.literal('bye') }),
  /** "Please call me": the peer with the lower session id always makes the offer. */
  v.object({ kind: v.literal('hi') }),
]);
export type RtcSignal = v.InferOutput<typeof RtcSignalSchema>;

/** Whiteboard coordinates are normalised to 0..1000 so every screen size draws the same picture. */
export const StrokeSchema = v.object({
  c: intIn(0, 7),
  w: intIn(1, 24),
  e: v.boolean(),
  p: v.pipe(v.array(intIn(0, 1000)), v.minLength(2), v.maxLength(400)),
});
export type Stroke = v.InferOutput<typeof StrokeSchema>;

/** Client → SpaceDO (JSON). Movement uses the binary format in move.ts. */
export const SpaceClientSchema = v.variant('t', [
  v.object({ v: V, t: v.literal('chat'), text: shortText(300), scope: v.picklist(['all', 'near']) }),
  v.object({ v: V, t: v.literal('say'), text: shortText(60) }),
  v.object({
    v: V,
    t: v.literal('state'),
    zone: v.pipe(v.string(), v.regex(/^[a-z0-9-]{0,20}$/)),
    status: v.picklist(STATUSES),
    mic: v.boolean(),
    cam: v.boolean(),
    share: v.boolean(),
    sit: v.boolean(),
    lock: v.boolean(),
    call: v.boolean(),
  }),
  v.object({ v: V, t: v.literal('throw'), item: ThrowItemSchema, to: sid }),
  v.object({ v: V, t: v.literal('emote'), e: v.picklist(EMOTES) }),
  v.object({ v: V, t: v.literal('knock'), to: sid }),
  v.object({ v: V, t: v.literal('rtc'), to: sid, data: RtcSignalSchema }),
  v.object({ v: V, t: v.literal('note.add'), text: shortText(200), color: intIn(0, 4) }),
  v.object({ v: V, t: v.literal('note.del'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  v.object({
    v: V,
    t: v.literal('event.add'),
    game: v.picklist(GAMES),
    at: intIn(0, 8_640_000_000_000),
    note: v.pipe(v.string(), v.trim(), v.maxLength(120), v.regex(/^[^\p{Cc}]*$/u)),
  }),
  v.object({ v: V, t: v.literal('event.rsvp'), id: intIn(1, Number.MAX_SAFE_INTEGER), rsvp: v.picklist(RSVPS) }),
  v.object({ v: V, t: v.literal('event.del'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  v.object({ v: V, t: v.literal('wb.stroke'), stroke: StrokeSchema }),
  v.object({ v: V, t: v.literal('wb.clear') }),
  // Draw & guess (วาดทายคำ). The server owns the secret word, the timer and the scores.
  v.object({ v: V, t: v.literal('dg.join') }),
  v.object({ v: V, t: v.literal('dg.leave') }),
  v.object({ v: V, t: v.literal('dg.start'), laps: intIn(1, 3) }),
  v.object({ v: V, t: v.literal('dg.stroke'), stroke: StrokeSchema }),
  v.object({ v: V, t: v.literal('dg.clear') }),
  v.object({ v: V, t: v.literal('dg.guess'), text: shortText(40) }),
  v.object({ v: V, t: v.literal('dg.skip') }),
  v.object({ v: V, t: v.literal('dg.stop') }),
  // Meeting room (ห้องประชุม). The house checks who stands in the room; see @tangwong/meeting.
  v.object({
    v: V,
    t: v.literal('mt.start'),
    shuffle: v.boolean(),
    secs: v.picklist(TURN_CHOICES),
  }),
  v.object({ v: V, t: v.literal('mt.next') }),
  v.object({ v: V, t: v.literal('mt.skip') }),
  v.object({ v: V, t: v.literal('mt.join') }),
  v.object({ v: V, t: v.literal('mt.end') }),
  v.object({
    v: V,
    t: v.literal('mt.update'),
    yesterday: longText(UPDATE_TEXT_MAX),
    today: longText(UPDATE_TEXT_MAX),
    blockers: longText(UPDATE_TEXT_MAX),
  }),
  v.object({
    v: V,
    t: v.literal('mt.add'),
    list: v.picklist(['agenda', 'todo']),
    text: shortText(ITEM_TEXT_MAX),
    who: v.pipe(v.string(), v.trim(), v.maxLength(WHO_MAX), v.regex(/^[^\p{Cc}]*$/u)),
  }),
  v.object({ v: V, t: v.literal('mt.done'), id: intIn(1, Number.MAX_SAFE_INTEGER), done: v.boolean() }),
  v.object({ v: V, t: v.literal('mt.del'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  v.object({ v: V, t: v.literal('mt.hand'), up: v.boolean() }),
  v.object({ v: V, t: v.literal('mt.hands.clear') }),
  v.object({
    v: V,
    t: v.literal('mt.config'),
    daily: v.pipe(v.string(), v.regex(/^(|([01]\d|2[0-3]):[0-5]\d)$/)),
    days: v.pipe(v.array(intIn(0, 6)), v.maxLength(7)),
    turnSecs: v.picklist(TURN_CHOICES),
  }),
  v.object({ v: V, t: v.literal('mt.stroke'), stroke: StrokeSchema }),
  v.object({ v: V, t: v.literal('mt.wb.clear') }),
  /** Ask for the meeting whiteboard (sent when someone opens it). */
  v.object({ v: V, t: v.literal('mt.wb.sync') }),
  /** The meeting chat: people in the room only; the history comes on request when they walk in. */
  v.object({ v: V, t: v.literal('mt.chat'), text: shortText(CHAT_TEXT_MAX) }),
  v.object({ v: V, t: v.literal('mt.chat.sync') }),
]);
export type SpaceClientMsg = v.InferOutput<typeof SpaceClientSchema>;

// ---- shared files ----
/** Largest single upload. Files live in the house's FileDO (Durable Object SQLite), not R2. */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
/** Total bytes kept per house; the oldest files are removed first. */
export const HOUSE_FILE_QUOTA = 100 * 1024 * 1024;
export const FILE_KEEP_DAYS = 30;
/** Raster images are shown inline. Everything else (including SVG and HTML) is served as a download. */
export const INLINE_IMAGE_TYPES: readonly string[] = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/avif',
];
export const FILE_ID = /^f[A-Za-z0-9]{15}$/;
export const FileNameSchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1),
  v.maxLength(120),
  v.regex(/^[^\p{Cc}/\\]*$/u, 'bad_name'),
);
export const FileTypeSchema = v.pipe(
  v.string(),
  v.toLowerCase(),
  v.maxLength(100),
  v.regex(/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/),
);

export type Parsed<T> = { ok: true; msg: T } | { ok: false; error: string };

/** Size-limit, JSON-parse and validate one incoming text frame. */
export function parseMessage<S extends v.GenericSchema>(
  schema: S,
  raw: string,
  maxBytes = MAX_MESSAGE_BYTES,
): Parsed<v.InferOutput<S>> {
  if (raw.length > maxBytes) return { ok: false, error: 'too_large' };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'bad_json' };
  }
  const r = v.safeParse(schema, data);
  if (!r.success) return { ok: false, error: r.issues[0]?.message ?? 'invalid' };
  return { ok: true, msg: r.output };
}

// ---- shared shapes (server builds them, client reads them) ----
export interface PeerInfo {
  sid: number;
  uid: string;
  name: string;
  look: Look;
  role: Role;
  x: number;
  y: number;
  dir: Dir;
  zone: string;
  status: Status;
  mic: boolean;
  cam: boolean;
  share: boolean;
  sit: boolean;
  lock: boolean;
  call: boolean;
}
export interface SharedFile {
  id: string;
  name: string;
  type: string;
  size: number;
  uid: string;
  by: string;
  at: number;
}
export interface ChatMsg {
  id: number;
  uid: string;
  name: string;
  text: string;
  scope: 'all' | 'near';
  at: number;
  /** Set when the message announces a shared file. */
  file?: SharedFile;
}
export interface Note {
  id: number;
  uid: string;
  name: string;
  text: string;
  color: number;
  at: number;
}
export interface HouseEvent {
  id: number;
  uid: string;
  name: string;
  game: GameKind;
  at: number;
  note: string;
  rsvp: Record<string, Rsvp>;
}
/**
 * What a table tells its house: who sits there and the rules in force (and any waiting for the round to end).
 * `rules` belong to the table's game; each game's screen knows their shape.
 */
export interface TableReport {
  table: string;
  game: string;
  phase: string;
  /** A round is being played. */
  live: boolean;
  round: number;
  players: { name: string; bot: boolean }[];
  seats: number;
  rules: RulesShape;
  next: RulesShape | null;
}
/** A table as the house lists it: the report plus the name the owner gave it. */
export type TableSummary = TableReport & { name: string };
export interface Member {
  uid: string;
  name: string;
  look: Look;
  role: Role;
  joined: number;
}
export interface HouseInfo {
  id: string;
  name: string;
  owner: string;
  created: number;
}

export type SpaceServerMsg =
  | {
      v: 1;
      t: 'welcome';
      sid: number;
      house: HouseInfo;
      role: Role;
      peers: PeerInfo[];
      chat: ChatMsg[];
      notes: Note[];
      events: HouseEvent[];
      strokes: Stroke[];
      tables: TableSummary[];
      dg: DrawGuessView;
      dgStrokes: Stroke[];
      /** The meeting room (its whiteboard comes on request: mt.wb.sync). */
      meet: MeetView;
    }
  | { v: 1; t: 'join'; peer: PeerInfo }
  | { v: 1; t: 'leave'; sid: number }
  | { v: 1; t: 'chat'; msg: ChatMsg }
  | { v: 1; t: 'say'; sid: number; text: string }
  | ({ v: 1; t: 'state'; sid: number } & Pick<
      PeerInfo,
      'zone' | 'status' | 'mic' | 'cam' | 'share' | 'sit' | 'lock' | 'call'
    >)
  | { v: 1; t: 'throw'; from: number; to: number; item: ThrowItem }
  | { v: 1; t: 'emote'; sid: number; e: Emote }
  | { v: 1; t: 'knock'; from: number }
  | { v: 1; t: 'rtc'; from: number; data: RtcSignal }
  | { v: 1; t: 'note'; note: Note }
  | { v: 1; t: 'note.del'; id: number }
  | { v: 1; t: 'event'; event: HouseEvent }
  | { v: 1; t: 'event.del'; id: number }
  | { v: 1; t: 'wb.stroke'; stroke: Stroke; sid: number }
  | { v: 1; t: 'wb.clear' }
  | { v: 1; t: 'tables'; tables: TableSummary[] }
  | { v: 1; t: 'file.del'; ids: string[] }
  | { v: 1; t: 'dg'; game: DrawGuessView }
  | { v: 1; t: 'dg.stroke'; stroke: Stroke }
  | { v: 1; t: 'dg.clear' }
  | { v: 1; t: 'dg.guess'; uid: string; name: string; text: string; ok: boolean }
  | { v: 1; t: 'mt'; meet: MeetView }
  | { v: 1; t: 'mt.stroke'; stroke: Stroke }
  | { v: 1; t: 'mt.wb.clear' }
  | { v: 1; t: 'mt.strokes'; strokes: Stroke[] }
  | { v: 1; t: 'mt.chat'; msg: MeetChat }
  | { v: 1; t: 'mt.chats'; msgs: MeetChat[] }
  | { v: 1; t: 'role'; uid: string; role: Role }
  /** A member left and erased their messages, notes, events and replies. */
  | { v: 1; t: 'purge'; uid: string }
  | { v: 1; t: 'kicked' }
  | { v: 1; t: 'deleted' }
  | { v: 1; t: 'error'; code: string };

/** Table → client, for every game. `view` is the game module's view for this connection. */
export type TableServerMsg<V = unknown> =
  | { v: 1; t: 'welcome'; you: string }
  /** The house removed this table (or the whole house). The socket closes next. */
  | { v: 1; t: 'closed' }
  | { v: 1; t: 'state'; view: V }
  | { v: 1; t: 'say'; seat: number; text: string }
  | { v: 1; t: 'throw'; from: number; seat: number; item: ThrowItem }
  | { v: 1; t: 'error'; code: string; message: string };

// ---- HTTP API shapes ----
export interface Me {
  uid: string;
  name: string;
  look: Look;
  /** Signed in with Google or LINE; absent for guests. */
  provider?: 'google' | 'line' | undefined;
}
export interface HouseView extends HouseInfo {
  role: Role;
  members: Member[];
}
export interface BankView {
  balance: number;
  salaryToday: boolean;
  history: { tx: string; amount: number; at: number }[];
}
export interface LeagueRow {
  uid: string;
  name: string;
  look: Look | null;
  balance: number;
  rounds: number;
  wins: number;
  net: number;
  best: number;
  bestLabel: string | null;
  today: { rounds: number; wins: number; net: number };
}
export interface RoundRecord {
  round: number;
  at: number;
  log: LogEvent[];
  results: RoundResult[];
  reveal: Reveal | null;
}
export interface ApiError {
  error: string;
  message?: string;
}
