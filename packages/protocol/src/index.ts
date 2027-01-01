import type { TableAccess } from './game-club';

export * from './game-club';

import { CalActionSchema, type CalServerMsg } from './calendar';
import type { FightView, HouseFight } from './fight';
import { FIGHT_ITEM_IDS, type FightBag } from './fight-items';
import { GhActionSchema, type GhChatCard, type GhMeet, type GhState } from './gh-chat';
import {
  LvActionSchema,
  type LvAway,
  type LvCard,
  type LvDetail,
  type LvNotice,
  type LvPerson,
  type LvState,
} from './leave';
import { SocialActionSchema, type SocialView } from './social';

export * from './calendar';
export * from './leave';
export * from './social';
export * from './tasks';
export * from './votes';

import { LifeActionSchema, type LifeView } from './life';

export * from './life';

import { OfficeActionSchema, type OfficeView } from './office';

export * from './activity';
export * from './chat-notify';
export * from './dnd';
export * from './fight';
export * from './fight-items';
export * from './office';

import { type BotStyle, BotStyleSchema, type RulesShape, type ThrowItem, ThrowItemSchema } from '@tangwong/game-sdk';
import type { DrawGuessView, LogEvent, Reveal, RoundResult } from '@tangwong/games';
import {
  CHAT_TEXT_MAX,
  ITEM_TEXT_MAX,
  MAX_LIST,
  type MeetChat,
  type MeetView,
  TURN_CHOICES,
  UPDATE_TEXT_MAX,
  WHO_MAX,
  type WorkEvent,
  type WorkItem,
} from '@tangwong/meeting';
import * as v from 'valibot';
import {
  AREA_DOORS,
  AREA_FLOORS,
  AREA_ICONS,
  AREA_KINDS,
  AREA_NAME_MAX,
  AREA_NAME_PATTERN,
  AREA_SIZES,
  type Area,
  type AreaSize,
  type GoneArea,
} from './area';
import { CAR_DIR_COUNT, CAR_SEATS_MAX, type CarState } from './car';
import type { RoomNotify } from './chat-notify';
import type { FestivalState } from './festival';
import { HOUSE_BADGES, type HouseBadge, type HouseJournal } from './journal';
import { type GoneRoom, type Layout, MAX_PAINT_CELLS, PLATE_MAX, ROOM_NAME_MAX, STYLE_MAX } from './layout';
import type { LoanNotice } from './loan';
import type { Look, SignInProvider } from './look';
import type { MapVersion } from './map';
import type { Dir } from './move';
import { MUSIC_ADD_MANY_MAX, MUSIC_CHANNEL_MAX, MUSIC_TITLE_MAX, type MusicView, VIDEO_ID } from './music';
import { PEN_ERASE_MAX, PEN_ERASE_MIN, PEN_MAX, PEN_MAX_COORDS } from './pen';
import { PREFAB_ID } from './prefab';
import type { RoleDef } from './roles';
import { type SfuMessage, SfuRequest } from './sfu';
import { TaskClientSchema, type TaskServerMsg } from './tasks';
import { FEED_LEVELS, type FeedConfig, FeedConfigSchema, type FeedLevel } from './team-feed';

export * from './area';
export * from './car';
export * from './gh-chat';
export * from './item-sizes';
export * from './journal';
export * from './layout';
export * from './legacy';
export * from './loan';
export * from './look';
export * from './map';
export type {
  IncidentState,
  MonitorAnalytics,
  MonitorChange,
  MonitorCloud,
  MonitorDay,
  MonitorDetail,
  MonitorHistory,
  MonitorHouse,
  MonitorIncident,
  MonitorLive,
  MonitorMail,
  MonitorOperations,
  MonitorOverview,
  MonitorPeople,
  MonitorPerson,
  MonitorReport,
  MonitorReportPage,
  MyReport,
  ReplanReport,
  ReplanRestoreResult,
  ReplanResult,
  ReportStatus,
} from './monitor';
export * from './move';
export * from './music';
export * from './near';
export * from './pen';
export * from './prefab';
export * from './push';
export * from './roles';
export * from './sfu';
export * from './starter';
export type * from './team';
export * from './under-house';
export * from './wire';

/** Every JSON message carries `v`. Bump it on breaking changes; servers reject unknown versions. */
export const PROTOCOL_VERSION = 1 as const;
/** Table frames are small. */
export const MAX_MESSAGE_BYTES = 4096;
/** House frames may carry WebRTC session descriptions. */
export const MAX_SPACE_MESSAGE_BYTES = 16_384;
/**
 * Keep-alive of a house socket. The client sends the text `ping` every PING_MS and the house answers `pong` without
 * waking up. A socket that pinged before but went silent for STALE_MS, while the same person has a livelier socket,
 * is a ghost and the house lets it go (a person's only socket gets longer, see the house). Old clients never ping
 * and are never dropped for silence.
 */
export const PING_MS = 25_000;
export const STALE_MS = 90_000;
/** Room transcript text expires 90 days after each utterance. Audio isn't persisted. */
export const MEETING_SPEECH_TTL_MS = 90 * 24 * 60 * 60 * 1000;
/** X-Meeting-ASR on cloud audio only. Older tabs describe Paxa only and omit this capability. */
export const MEETING_GPU_CAPABILITY = 'gpu-v1';
/** The id a browser tab puts on the house socket URL (`?tab=`), so a reconnect of the same tab replaces its ghost. */
export const TAB_ID_RE = /^[A-Za-z0-9_-]{8,40}$/;
/** The id a browser keeps in localStorage for this device (`?dev=`): one account is let into a house from one device. */
export const DEVICE_ID_RE = TAB_ID_RE;
/** Close codes of the house socket for one-device-per-account: refused (another device is in) and replaced by another. */
export const CLOSE_BUSY = 4009;
export const CLOSE_DISPLACED = 4010;
/** The account signed out of this login (or of every device): its open screens close too. An older client only retries. */
export const CLOSE_SIGNED_OUT = 4011;

/** Most characters of a note on a desk. */
export const DESK_NOTE_MAX = 200;
/** Public notes on one desk; private notes on one desk per person; all of one person's notes in the house. */
export const DESK_NOTES_PUBLIC = 10;
export const DESK_NOTES_PRIVATE = 10;
export const DESK_NOTES_PER_PERSON = 30;
/** The id of a shared file (a picture of a note is one). */
export const FILE_ID = /^f[A-Za-z0-9]{15}$/;
/** A note carries at most this many pictures (uploaded first as quiet house files), and the house keeps this many notes pinned. */
export const NOTE_PICS = 3;
export const NOTE_PINS = 6;

/** A note on the house board: up to this many characters, line breaks allowed. */
export const BOARD_NOTE_MAX = 500;
/** Note text with line breaks: \r\n becomes \n, then trimmed; \n is the only control character allowed. */
const multilineText = (max: number) =>
  v.pipe(
    v.string(),
    v.transform((s) => s.replace(/\r\n?/g, '\n')),
    v.trim(),
    v.minLength(1),
    v.maxLength(max),
    v.regex(/^(?:[^\p{Cc}]|\n)*$/u),
  );
export const boardNoteText = () => multilineText(BOARD_NOTE_MAX);
/** Like {@link multilineText} but empty is allowed: a note or comment may be a picture alone (the server then wants the picture). */
const optionalMultilineText = (max: number) =>
  v.optional(
    v.pipe(
      v.string(),
      v.transform((s) => s.replace(/\r\n?/g, '\n')),
      v.trim(),
      v.maxLength(max),
      v.regex(/^(?:[^\p{Cc}]|\n)*$/u),
    ),
  );
/** A comment under a board note, and how many comments one note keeps. */
export const NOTE_COMMENT_MAX = 300;
export const NOTE_COMMENTS_MAX = 200;
export const noteCommentText = () => multilineText(NOTE_COMMENT_MAX);
const V = v.literal(PROTOCOL_VERSION);
const intIn = (min: number, max: number) => v.pipe(v.number(), v.integer(), v.minValue(min), v.maxValue(max));
const shortText = (max: number) =>
  v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(max), v.regex(/^[^\p{Cc}]*$/u));
const sid = intIn(1, 65_535);
/** Bytes of one media kind since the last report, [up, down]: at most a few GB, beyond any real minute of video. */
const netPair = v.tuple([intIn(0, 4_000_000_000), intIn(0, 4_000_000_000)]);
const NetKinds = v.strictObject({
  audio: v.optional(netPair),
  video: v.optional(netPair),
  screen: v.optional(netPair),
});
export const NET_PATHS = ['p2p', 'turn', 'sfu'] as const;
export const NET_KINDS = ['audio', 'video', 'screen'] as const;
export type NetPath = (typeof NET_PATHS)[number];
export type NetKind = (typeof NET_KINDS)[number];
export type NetReport = Partial<Record<NetPath, Partial<Record<NetKind, [number, number]>>>>;
/** The meeting room a meeting message is for: the built-in one ("meet") or a built room's zone (rm<id>). */
const MeetRoomId = v.pipe(v.string(), v.regex(/^(meet|rm[1-9]\d{0,14})$/));
const MT = { room: v.optional(MeetRoomId) };
/** A chat message: Markdown text, several lines allowed. */
export const MAX_MSG_CHARS = 4000;
const msgBody = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1),
  v.maxLength(MAX_MSG_CHARS),
  v.regex(/^(?:[^\p{Cc}]|[\n\t])*$/u),
);
/** Several lines of text (may be empty): newlines and tabs allowed, other control characters not. */
const longText = (max: number) => v.pipe(v.string(), v.trim(), v.maxLength(max), v.regex(/^(?:[^\p{Cc}]|[\n\t])*$/u));

/** Private HTTP review. No client-supplied identity, destination or time label. */
export const STANDUP_REVIEW_MAX = 60_000;
/** Includes the header and blank line. A reviewed message must never be truncated. */
export const LINE_REPORT_MAX = 4900;
const meetingRef = {
  room: v.pipe(v.string(), v.regex(/^(meet|rm[1-9]\d{0,14})$/)),
  /** Choose a provider only. Only the house knows the linked group's address. */
  provider: v.optional(v.literal('line')),
  sid: intIn(1, 65535),
  startedAt: intIn(1, Number.MAX_SAFE_INTEGER),
  ai: v.optional(v.boolean()),
};
const roundRef = { ...meetingRef, id: intIn(1, Number.MAX_SAFE_INTEGER) };
const windowRef = { ...meetingRef, endedAt: intIn(1, Number.MAX_SAFE_INTEGER) };
const approved = {
  revision: v.pipe(v.string(), v.regex(/^[\w-]{43}$/)),
  text: v.pipe(longText(STANDUP_REVIEW_MAX), v.minLength(1)),
};
export const StandupReviewSchema = v.variant('action', [
  v.strictObject({ ...roundRef, action: v.literal('preview') }),
  v.strictObject({ ...roundRef, action: v.literal('send'), ...approved }),
  v.strictObject({ ...windowRef, action: v.literal('meeting-preview') }),
  v.strictObject({ ...windowRef, action: v.literal('meeting-send'), ...approved }),
]);
export type StandupReviewRequest = v.InferOutput<typeof StandupReviewSchema>;
export interface StandupPreview {
  header: string;
  text: string;
  speakers: number;
  clips: number;
  partial: boolean;
  revision: string;
  /** Omitted unless the user requested an AI-assisted draft. */
  ai?: 'ready' | 'unavailable' | 'empty';
  /** Review only. Never included in the approved message. */
  unresolvedSpeakers?: string[];
  coverage?: { total: number; eligible: number; processed: number };
  evidence?: {
    name: string;
    label: string;
    text: string;
    sources: { at: number; text: string; corrections?: string[] }[];
    /** What others said just before, when the point takes its subject from there. */
    asked?: { name: string; text: string }[];
  }[];
  /** General meeting windows only. Daily approval remains with the round starter. */
  canSend?: boolean;
}

export { type BotStyle, BotStyleSchema, type RulesShape, type ThrowItem, ThrowItemSchema };
export const EMOTES = ['wave', 'laugh', 'clap', 'heart', 'fire', 'cry', 'wow', 'pray'] as const;
export type Emote = (typeof EMOTES)[number];
/** Poses a person can hold until they walk (the "ท่าทาง" row of the emotion menu); sleep is lying on a futon or bed. */
export const POSES = [
  'phone',
  'read',
  'carry',
  'pickup',
  'gift',
  'sleep',
  'water',
  'dig',
  'chop',
  'harvest',
  'fish',
] as const;
export type Pose = (typeof POSES)[number];
/** Voice changer effects (the "เปลี่ยนเสียง" setting); '' for the plain voice. Applied on the speaker's side, the state only labels it. */
export const VOICE_FX = ['robot', 'high', 'low', 'radio', 'echo'] as const;
export type VoiceFx = (typeof VOICE_FX)[number];
/** `busy` stays accepted for clients that still offer it; new clients pick focus, lunch or meeting instead. */
/** `work` is never picked: the house sets it while someone sits at a desk. */
export const STATUSES = ['free', 'busy', 'away', 'focus', 'lunch', 'meeting', 'work'] as const;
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
const eventTarget = v.union([
  v.strictObject({ meet: MeetRoomId }),
  v.strictObject({ table: v.pipe(v.string(), v.regex(/^[a-z]{2,8}-\d{1,4}$/)) }),
]);
export type EventTargetRef = v.InferOutput<typeof eventTarget>;
/**
 * A member is the owner or a member; what a member may do comes from the roles they hold (roles.ts). Houses from before
 * roles had a third value, 'mod': it is never sent any more, and the old role endpoint still takes it (see LEGACY_ROLES).
 */
export const ROLES = ['owner', 'member'] as const;
export type Role = (typeof ROLES)[number];
/** What the old "set role" endpoint accepts: 'mod' gives the default helper role, 'member' takes every role away. */
export const LEGACY_ROLES = ['mod', 'member'] as const;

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
  access?: TableAccess;
  table: string;
  /** A game id from the registry (pokdeng, dummy, xo …). */
  game: string;
  name: string;
}

/*
 * Client → table messages are defined by each game module (GameModule.messages) on top of the core table
 * messages in @tangwong/game-sdk (sit, leave, start, addBot, kickBot, say, throw, chat). Every frame carries `v`.
 */

const IceSchema = v.object({
  candidate: v.pipe(v.string(), v.maxLength(1024)),
  sdpMid: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(64)))),
  sdpMLineIndex: v.optional(v.nullable(intIn(0, 64))),
  usernameFragment: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(256)))),
});
/**
 * Generation of one connection: the offerer picks it when it creates the peer connection and every signal for that
 * connection carries it, so a late answer, candidate or bye from a connection that was already dropped is told apart
 * from the new one. Optional so a client from before it existed still works (no gen = accepted as before).
 */
const RtcGen = v.optional(intIn(1, 2_147_483_647));
export const RtcSignalSchema = v.variant('kind', [
  v.object({
    kind: v.literal('sdp'),
    type: v.picklist(['offer', 'answer']),
    sdp: v.pipe(v.string(), v.maxLength(15_000)),
    gen: RtcGen,
  }),
  v.object({ kind: v.literal('ice'), candidate: v.nullable(IceSchema), gen: RtcGen }),
  v.object({ kind: v.literal('bye'), gen: RtcGen }),
  /** "Please call me": the peer with the lower session id always makes the offer. */
  v.object({ kind: v.literal('hi') }),
]);
export type RtcSignal = v.InferOutput<typeof RtcSignalSchema>;

/** Whiteboard coordinates are normalised to 0..1000 so every screen size draws the same picture. */
/** `c` is a place in the palette of the drawing screens (apps/web lib/draw-pen.ts): 24 colours, the first eight as they always were. */
export const StrokeSchema = v.object({
  c: intIn(0, 23),
  w: intIn(1, 24),
  e: v.boolean(),
  p: v.pipe(v.array(intIn(0, 1000)), v.minLength(2), v.maxLength(400)),
});
export type Stroke = v.InferOutput<typeof StrokeSchema>;

export const CHANNEL_NAME_MAX = 30;
export const MAX_CHANNELS = 20;
/** A line about what an open room is for. */
export const CHANNEL_ABOUT_MAX = 120;
/** Open rooms one member who may not manage chat can have made at the same time. */
export const MAX_OPEN_PER_MEMBER = 3;
/** A private group chat: 3 to 8 people counting the one who made it. */
export const MIN_GROUP_MEMBERS = 3;
export const MAX_GROUP_MEMBERS = 8;
/** Group chats one house keeps at the same time. */
export const MAX_GROUPS = 100;
/** Group chats one member may have made at the same time. */
export const MAX_GROUPS_PER_MEMBER = 20;
/** What a group without a name of its own is called on the wire (the screen shows the people instead). */
export const GROUP_DEFAULT_NAME = 'กลุ่มส่วนตัว';
/** Most furniture pieces a house may hold. */
export const MAX_DECOR = 300;
/** How long a deleted piece can be brought back by `decor.undo` (it is forgotten for good after that). */
export const DECOR_UNDO_MS = 10 * 60_000;
/** Most pieces one `decor.delMany` may name. */
export const DECOR_DEL_MANY_MAX = 200;
/**
 * Board-game sets: a table with a game board on it and a chair on each side, placed as one piece of furniture.
 * The server knows only these ids (it opens a table of the game for each set placed); the pictures and the seat
 * places are the client's (apps/web/src/art/board-set.ts).
 */
export const BOARD_SET_GAMES: Readonly<Record<string, string>> = {
  'board-xo': 'xo',
  'board-hos': 'hos',
  'board-chess': 'chess',
  'board-makruk': 'makruk',
  // หาสายลับ: a sofa corner with eight seats (apps/web/src/art/spy-set.ts)
  'spy-set': 'spy',
  // the first house's game spots (packages/protocol/src/legacy.ts LEGACY_V2): placed again from the catalog they open a table too
  'legacy-xo-set': 'xo',
  'legacy-pok-set': 'pokdeng',
  'legacy-dummy-set': 'dummy',
};
/** The game a placed piece plays (its table is the piece's `table`), or undefined for ordinary furniture. */
export const boardSetGame = (item: string): string | undefined =>
  Object.hasOwn(BOARD_SET_GAMES, item) ? BOARD_SET_GAMES[item] : undefined;
/** Catalog item ids: the server does not know the catalog, clients ignore ids they cannot draw. */
const DecorItemId = v.pipe(v.string(), v.minLength(1), v.maxLength(40), v.regex(/^[a-z0-9-]+$/));
/** Negative too: land can grow to the left of and above the first house (see layout.ts). */
const decorPos = intIn(-1100, 4100);
/** Which way a piece faces (index into its views) and whether it is mirrored; both default to 0/false. */
const DecorLayer = v.picklist(['front', 'back']);
const decorTurn = v.optional(intIn(0, 7));
/** A tile coordinate of the room builder (signed). */
const tilePos = intIn(-300, 300);
/** Size bounds (map px) of a stretchable table; the client draws and clamps with the same numbers. */
export const STRETCH_MIN = { w: 20, h: 18 } as const;
export const STRETCH_MAX = { w: 240, h: 160 } as const;
const decorW = v.optional(intIn(STRETCH_MIN.w, STRETCH_MAX.w));
const decorH = v.optional(intIn(STRETCH_MIN.h, STRETCH_MAX.h));
/** Member uids who may see a room (staff always can). */
const ChannelMembersSchema = v.pipe(v.array(v.pipe(v.string(), v.minLength(1), v.maxLength(64))), v.maxLength(200));

const DmUid = v.pipe(v.string(), v.minLength(1), v.maxLength(64));
const workId = v.pipe(v.string(), v.uuid());
const editWork = { id: workId, revision: intIn(1, Number.MAX_SAFE_INTEGER) };
const workDue = v.pipe(v.string(), v.regex(/^(?:\d{4}-\d\d-\d\d)?$/));
const workTime = v.optional(v.pipe(v.string(), v.regex(/^(?:(?:[01]\d|2[0-3]):[0-5]\d)?$/)));
const workBody = longText(UPDATE_TEXT_MAX);
// Only confirmed work is sent. The house resolves identities and checks dates, ownership and revisions.
const WorkActionSchema = v.variant('kind', [
  v.strictObject({ kind: v.literal('list') }),
  v.strictObject({ kind: v.literal('history'), id: workId }),
  v.strictObject({ kind: v.literal('get'), id: workId }),
  v.strictObject({
    kind: v.literal('find'),
    q: shortText(80),
    month: v.optional(v.pipe(v.string(), v.regex(/^\d{4}-(0[1-9]|1[0-2])$/))),
  }),
  v.strictObject({
    kind: v.literal('create'),
    id: workId,
    zone: MeetRoomId,
    title: shortText(ITEM_TEXT_MAX),
    due: workDue,
    dueTime: workTime,
    blocker: workBody,
    incident: v.optional(v.boolean()),
  }),
  v.strictObject({
    kind: v.literal('report'),
    ...editWork,
    status: v.picklist(['working', 'blocked', 'done']),
    result: workBody,
    remaining: workBody,
    blocker: workBody,
    due: workDue,
    dueTime: workTime,
  }),
  v.strictObject({ kind: v.literal('ask'), ...editWork, help: workBody, target: v.optional(DmUid) }),
  v.strictObject({ kind: v.literal('handoff'), ...editWork, note: workBody, target: DmUid }),
  v.strictObject({
    kind: v.picklist(['accept', 'release', 'cancel', 'carry', 'reopen', 'remove', 'takeover', 'withdraw', 'decline']),
    ...editWork,
  }),
]);
export type WorkAction = v.InferOutput<typeof WorkActionSchema>;
/** One emoji (a flag, a keycap, a face with a skin tone, a ZWJ family...): at most 24 UTF-16 units, nothing else in it. */
const EMOJI_RE =
  /^(?:\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3|\p{Extended_Pictographic}(?:[\uFE0F\u{1F3FB}-\u{1F3FF}]|\u200D\p{Extended_Pictographic}|[\u{E0020}-\u{E007F}])*\uFE0F?)$/u;
export const isEmoji = (s: string) => s.length <= 24 && EMOJI_RE.test(s);
const EmojiSchema = v.pipe(v.string(), v.check(isEmoji, 'not an emoji'));
const MsgTarget = {
  ch: v.optional(intIn(0, Number.MAX_SAFE_INTEGER)),
  dm: v.optional(DmUid),
  id: intIn(1, Number.MAX_SAFE_INTEGER),
};
/** A message written now to be posted later: at most this far ahead, and at most this many waiting per person. */
export const SCHED_MAX_AHEAD_MS = 30 * 86_400_000;
export const SCHED_MAX_PENDING = 20;
/** Messages per page of history. */
export const HIST_PAGE = 60;
export type LinkType = 'gdoc' | 'gsheet' | 'gform' | 'gslide' | 'gdrive' | 'figma' | 'youtube' | 'link';
export interface LinkInfo {
  url: string;
  domain: string;
  /** Host without "www." plus the path, for showing. */
  label: string;
  type: LinkType;
}
/** The type of a web link by where it points: Google Docs, Sheets, Forms, Slides, Drive, Figma, YouTube or any other. */
export function classifyLink(url: string): LinkType {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return 'link';
  }
  const host = u.hostname.replace(/^www\./, '').toLowerCase();
  if (host === 'docs.google.com') {
    if (u.pathname.startsWith('/document')) return 'gdoc';
    if (u.pathname.startsWith('/spreadsheets')) return 'gsheet';
    if (u.pathname.startsWith('/forms')) return 'gform';
    if (u.pathname.startsWith('/presentation')) return 'gslide';
    return 'gdrive';
  }
  if (host === 'forms.gle') return 'gform';
  if (host === 'drive.google.com') return 'gdrive';
  if (host === 'figma.com' || host.endsWith('.figma.com')) return 'figma';
  if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be') return 'youtube';
  return 'link';
}
/** The http(s) links in a message, once each, at most 5. */
export function extractLinks(text: string): LinkInfo[] {
  const out: LinkInfo[] = [];
  for (const m of text.matchAll(/https?:\/\/[^\s<>"“”]+/g)) {
    // A single backward scan keeps trimming linear and preserves punctuation inside the link.
    const raw = m[0];
    let end = raw.length;
    while (end > 0 && ').,!?'.includes(raw.charAt(end - 1))) end--;
    const url = raw.slice(0, end);
    if (out.some((l) => l.url === url)) continue;
    let host = '';
    let path = '';
    try {
      const u = new URL(url);
      host = u.hostname.replace(/^www\./, '');
      path = u.pathname === '/' ? '' : u.pathname;
    } catch {
      continue;
    }
    out.push({ url: url.slice(0, 500), domain: host, label: `${host}${path}`.slice(0, 120), type: classifyLink(url) });
    if (out.length >= 5) break;
  }
  return out;
}
/** Most different emoji one message can carry. */
export const MAX_REACTIONS = 20;
/** Most pinned messages per conversation, and most saved messages per person. */
export const MAX_PINS = 20;
export const MAX_SAVED = 100;
/** "เตือนฉันทีหลัง": how far ahead, and how many one person can have waiting. */
export const REMIND_MAX_AHEAD_MS = 30 * 86_400_000;
export const REMIND_MAX_PENDING = 50;

/** Client → SpaceDO (JSON). Movement uses the binary format in move.ts. */
export const SpaceClientSchema = v.variant('t', [
  v.object({ v: V, t: v.literal('work'), req: intIn(0, 1_000_000_000), action: WorkActionSchema }),
  v.strictObject({ v: V, t: v.literal('social'), action: SocialActionSchema }),
  v.strictObject({ v: V, t: v.literal('life'), action: LifeActionSchema }),
  v.strictObject({ v: V, t: v.literal('office'), action: OfficeActionSchema }),
  SfuRequest,
  TaskClientSchema,
  /** `ch` picks a chat room (0 or left out = the whole-house chat, as older clients send). */
  v.object({
    v: V,
    t: v.literal('chat'),
    text: msgBody,
    scope: v.picklist(['all', 'near']),
    ch: v.optional(intIn(0, Number.MAX_SAFE_INTEGER), 0),
    /** A reply in the thread of this message; `also` shows the reply in the room too. */
    parent: v.optional(intIn(1, Number.MAX_SAFE_INTEGER)),
    also: v.optional(v.boolean()),
  }),
  /** Chat rooms: staff create, edit and delete them and pick who may see each one. */
  v.object({
    v: V,
    t: v.literal('ch.add'),
    name: shortText(CHANNEL_NAME_MAX),
    members: ChannelMembersSchema,
    /** An open room: any member may make one, and anyone may join it. A private room needs `channels.private`. */
    open: v.optional(v.boolean()),
    about: v.optional(shortText(CHANNEL_ABOUT_MAX)),
    /** A private group chat of 3 to 8 people (`members` are the others; the maker is added). */
    group: v.optional(v.boolean()),
  }),
  v.object({
    v: V,
    t: v.literal('ch.edit'),
    id: intIn(1, Number.MAX_SAFE_INTEGER),
    name: shortText(CHANNEL_NAME_MAX),
    members: ChannelMembersSchema,
    about: v.optional(v.union([shortText(CHANNEL_ABOUT_MAX), v.literal('')])),
  }),
  /** GitHub in the chat rooms (ADR 0040). */
  v.object({ v: V, t: v.literal('gh'), action: GhActionSchema }),
  v.object({ v: V, t: v.literal('lv'), action: LvActionSchema }),
  /** The calendar (ADR 0057). Answered under `req`. */
  v.object({ v: V, t: v.literal('cal'), req: intIn(0, 1_000_000_000), action: CalActionSchema }),
  /** The list of all open rooms, with how many joined and whether I did. */
  v.object({ v: V, t: v.literal('ch.browse') }),
  /** Join or leave an open room. */
  v.object({ v: V, t: v.literal('ch.join'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  v.object({ v: V, t: v.literal('ch.leave'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  v.object({ v: V, t: v.literal('ch.del'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  /** The history of a room, sent when someone opens it. */
  v.object({ v: V, t: v.literal('ch.sync'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  /** Private messages between two members: send, ask for the history with one person, mark it read. */
  v.object({
    v: V,
    t: v.literal('dm'),
    to: DmUid,
    text: msgBody,
    parent: v.optional(intIn(1, Number.MAX_SAFE_INTEGER)),
    also: v.optional(v.boolean()),
  }),
  v.object({ v: V, t: v.literal('dm.sync'), with: DmUid }),
  v.object({ v: V, t: v.literal('dm.read'), with: DmUid }),
  /** Message actions. A message is named by `ch` (0 or left out = the whole house, else a room) or `dm` (the other person), and its id. */
  v.object({ v: V, t: v.literal('msg.rx'), ...MsgTarget, emoji: EmojiSchema, on: v.boolean() }),
  v.object({ v: V, t: v.literal('msg.pin'), ...MsgTarget, on: v.boolean() }),
  v.object({ v: V, t: v.literal('msg.save'), ...MsgTarget, on: v.boolean() }),
  /** Write a message now and have it posted as me at `at` (ms, at most 30 days ahead). `ch`/`dm` name where. */
  v.object({
    v: V,
    t: v.literal('sched.add'),
    ch: v.optional(intIn(0, Number.MAX_SAFE_INTEGER)),
    dm: v.optional(DmUid),
    text: msgBody,
    at: intIn(0, Number.MAX_SAFE_INTEGER),
  }),
  /** Change the text and/or the time of one of my waiting messages. */
  v.object({
    v: V,
    t: v.literal('sched.edit'),
    id: intIn(1, Number.MAX_SAFE_INTEGER),
    text: v.optional(msgBody),
    at: v.optional(intIn(0, Number.MAX_SAFE_INTEGER)),
  }),
  /** Throw one of my waiting messages away. */
  v.object({ v: V, t: v.literal('sched.cancel'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  v.object({ v: V, t: v.literal('msg.unread'), ...MsgTarget }),
  v.object({ v: V, t: v.literal('msg.del'), ...MsgTarget }),
  /** Change the text of my own message (same checks as posting). Everyone who can read it sees the new text and "edited". */
  v.object({ v: V, t: v.literal('msg.edit'), ...MsgTarget, text: msgBody }),
  v.object({ v: V, t: v.literal('msg.remind'), ...MsgTarget, at: intIn(1, Number.MAX_SAFE_INTEGER) }),
  v.object({ v: V, t: v.literal('remind.cancel'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  v.object({ v: V, t: v.literal('remind.list') }),
  /**
   * Older or newer messages of one conversation (`ch`/`dm` as above). `before`/`after` = a message id to page from,
   * `around` = a page that contains that message (for a link or a search hit); none of them = the latest page.
   */
  v.object({
    v: V,
    t: v.literal('hist'),
    ch: v.optional(intIn(0, Number.MAX_SAFE_INTEGER)),
    dm: v.optional(DmUid),
    before: v.optional(intIn(1, Number.MAX_SAFE_INTEGER)),
    after: v.optional(intIn(1, Number.MAX_SAFE_INTEGER)),
    around: v.optional(intIn(1, Number.MAX_SAFE_INTEGER)),
  }),
  /** Files, pictures and links of one conversation (`ch`/`dm`) or of everything this person can see (neither). `req` comes back in the answer. */
  v.object({
    v: V,
    t: v.literal('items'),
    req: intIn(0, 1_000_000_000),
    ch: v.optional(intIn(0, Number.MAX_SAFE_INTEGER)),
    dm: v.optional(DmUid),
    kind: v.picklist(['all', 'file', 'media', 'link']),
    q: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(80))),
    sort: v.picklist(['new', 'old']),
    offset: v.optional(intIn(0, 100_000), 0),
  }),
  /** Search the whole history this person can see, or one conversation. */
  v.object({
    v: V,
    t: v.literal('search'),
    req: intIn(0, 1_000_000_000),
    q: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(80)),
    ch: v.optional(intIn(0, Number.MAX_SAFE_INTEGER)),
    dm: v.optional(DmUid),
  }),
  /** Open a thread: its parent message and all replies. `ch`/`dm` name the conversation as for other message actions. */
  v.object({
    v: V,
    t: v.literal('thr'),
    ch: v.optional(intIn(0, Number.MAX_SAFE_INTEGER)),
    dm: v.optional(DmUid),
    parent: intIn(1, Number.MAX_SAFE_INTEGER),
  }),
  /** Follow or stop following a thread (followers get its new replies in the activity feed). */
  v.object({
    v: V,
    t: v.literal('thr.follow'),
    ch: v.optional(intIn(0, Number.MAX_SAFE_INTEGER)),
    dm: v.optional(DmUid),
    parent: intIn(1, Number.MAX_SAFE_INTEGER),
    on: v.boolean(),
  }),
  /** The thread is on screen: its replies count as read. */
  v.object({
    v: V,
    t: v.literal('thr.read'),
    ch: v.optional(intIn(0, Number.MAX_SAFE_INTEGER)),
    dm: v.optional(DmUid),
    parent: intIn(1, Number.MAX_SAFE_INTEGER),
  }),
  /** Mark the whole activity feed read. */
  v.object({ v: V, t: v.literal('act.read') }),
  /** How loud a chat room is for this person (`default` takes the setting away). Kept by the server, per person and room. */
  v.object({
    v: V,
    t: v.literal('chat.notify'),
    /** A chat room, or `dm` (the other person) for a private chat: exactly one of the two. */
    ch: v.optional(intIn(0, Number.MAX_SAFE_INTEGER)),
    dm: v.optional(DmUid),
    mode: v.picklist(['all', 'mentions', 'mute', 'default']),
    until: v.optional(intIn(1, Number.MAX_SAFE_INTEGER)),
  }),
  /** Clear this person's "unread from here" marker of a conversation (it was opened). */
  v.object({
    v: V,
    t: v.literal('msg.read'),
    ch: v.optional(intIn(0, Number.MAX_SAFE_INTEGER)),
    dm: v.optional(DmUid),
  }),
  /** The owner adds an area beside the house (ADR 0053). */
  v.object({
    v: V,
    t: v.literal('area.add'),
    name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(AREA_NAME_MAX), v.regex(AREA_NAME_PATTERN)),
    icon: v.picklist(AREA_ICONS),
    size: v.picklist(Object.keys(AREA_SIZES) as AreaSize[]),
    door: v.picklist(AREA_DOORS),
    floor: v.picklist(AREA_FLOORS),
    /** What stands there to begin with (left out = nothing). */
    kind: v.optional(v.picklist(AREA_KINDS)),
  }),
  /** The owner renames an area; id 0 is the house itself, which has no icon. Left out, the icon stays as it is. */
  v.object({
    v: V,
    t: v.literal('area.edit'),
    id: intIn(0, Number.MAX_SAFE_INTEGER),
    name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(AREA_NAME_MAX), v.regex(AREA_NAME_PATTERN)),
    icon: v.optional(v.picklist(AREA_ICONS)),
  }),
  /** The owner deletes an area, or brings a deleted one back. */
  v.object({ v: V, t: v.literal('area.del'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  v.object({ v: V, t: v.literal('area.restore'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  /** What stands in an area, for its picture in the list: asked for without going there. */
  v.object({ v: V, t: v.literal('area.look'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  /** Walk into another area (0 = the house). */
  v.object({ v: V, t: v.literal('area.go'), id: intIn(0, Number.MAX_SAFE_INTEGER) }),
  /**
   * Decorate mode: people with the decor permission place, move and remove furniture. (x, y) = bottom-left of the picture
   * in map pixels. Somebody in an area furnishes that area, which is the owner's alone.
   */
  v.object({
    v: V,
    t: v.literal('decor.add'),
    item: DecorItemId,
    x: decorPos,
    y: decorPos,
    turn: decorTurn,
    flip: v.optional(v.boolean()),
    w: decorW,
    h: decorH,
    /** A small piece for the top of the desk whose office chair is placed furniture `desk`: only that desk's owner may. */
    desk: v.optional(intIn(1, Number.MAX_SAFE_INTEGER)),
    /** Which side of its neighbours it is drawn on: in front of them or behind them (left out = by its base line). */
    layer: v.optional(DecorLayer),
  }),
  v.object({
    v: V,
    t: v.literal('decor.move'),
    id: intIn(1, Number.MAX_SAFE_INTEGER),
    x: decorPos,
    y: decorPos,
    turn: decorTurn,
    flip: v.optional(v.boolean()),
    /** Resizing a table from its top-left corner moves its base line too, so size and place travel together. */
    w: decorW,
    h: decorH,
  }),
  /** Turn, mirror (decorators) or switch on (any member: lamps) a placed piece. */
  v.object({
    v: V,
    t: v.literal('decor.set'),
    id: intIn(1, Number.MAX_SAFE_INTEGER),
    turn: decorTurn,
    flip: v.optional(v.boolean()),
    on: v.optional(v.boolean()),
    /** Draw in front of or behind its neighbours; `auto` goes back to the base-line order (decorators only). */
    layer: v.optional(v.picklist(['front', 'back', 'auto'])),
    /** Resize a stretchable table (decorators only). */
    w: decorW,
    h: decorH,
  }),
  v.object({ v: V, t: v.literal('decor.del'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  /** Delete several pieces at once (a box selection); the ones this person may not delete are skipped. */
  v.object({
    v: V,
    t: v.literal('decor.delMany'),
    ids: v.pipe(v.array(intIn(1, Number.MAX_SAFE_INTEGER)), v.minLength(1), v.maxLength(DECOR_DEL_MANY_MAX)),
  }),
  /**
   * Bring back the last piece or batch this person deleted (within DECOR_UNDO_MS). `skip` = pieces the screen already
   * knows have no free spot any more (it checks overlaps, the house does not know the catalog).
   */
  v.object({
    v: V,
    t: v.literal('decor.undo'),
    skip: v.optional(v.pipe(v.array(intIn(1, Number.MAX_SAFE_INTEGER)), v.maxLength(DECOR_DEL_MANY_MAX))),
  }),
  /** Get into a car (or move to another of its seats); without a seat the first free one, the driver's first. */
  v.object({
    v: V,
    t: v.literal('car.in'),
    id: intIn(1, Number.MAX_SAFE_INTEGER),
    seat: v.optional(intIn(0, CAR_SEATS_MAX - 1)),
  }),
  /** Get out of the car I am in. */
  v.object({ v: V, t: v.literal('car.out') }),
  /** The driver's report of where the car is (its piece's x, y and view); `stop` = it has halted: keep it there. */
  v.object({
    v: V,
    t: v.literal('car.drive'),
    x: decorPos,
    y: decorPos,
    turn: intIn(0, CAR_DIR_COUNT - 1),
    stop: v.optional(v.boolean()),
  }),
  /** Room builder (decorators): all sizes and positions in tiles; the house checks them with layout.ts. */
  v.object({ v: V, t: v.literal('land.add'), x: tilePos, y: tilePos, w: intIn(1, 64), h: intIn(1, 64) }),
  /** Land painted with the brush: tiles to add and tiles to take away, checked tile by tile (checkLandPaint, ADR 0049). */
  v.object({
    v: V,
    t: v.literal('land.paint'),
    add: v.optional(v.pipe(v.array(v.tuple([tilePos, tilePos])), v.maxLength(MAX_PAINT_CELLS))),
    del: v.optional(v.pipe(v.array(v.tuple([tilePos, tilePos])), v.maxLength(MAX_PAINT_CELLS))),
  }),
  v.object({
    v: V,
    t: v.literal('room.add'),
    x: tilePos,
    y: tilePos,
    w: intIn(1, 64),
    h: intIn(1, 64),
    floor: v.optional(intIn(0, STYLE_MAX)),
    wall: v.optional(intIn(0, STYLE_MAX)),
    name: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(ROOM_NAME_MAX), v.regex(/^[^\p{Cc}]*$/u))),
  }),
  /** Resize and restyle a room: its new footprint in tiles (walls included), and optionally its name and styles. */
  v.object({
    v: V,
    t: v.literal('room.edit'),
    id: intIn(1, Number.MAX_SAFE_INTEGER),
    x: tilePos,
    y: tilePos,
    w: intIn(1, 64),
    h: intIn(1, 64),
    floor: v.optional(intIn(0, STYLE_MAX)),
    wall: v.optional(intIn(0, STYLE_MAX)),
    name: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(ROOM_NAME_MAX), v.regex(/^[^\p{Cc}]*$/u))),
  }),
  /** A ready-made room (see prefab.ts): its floor, walls, doors and furniture are placed in one step, or not at all. */
  v.object({
    v: V,
    t: v.literal('room.prefab'),
    prefab: v.pipe(v.string(), v.regex(PREFAB_ID)),
    x: tilePos,
    y: tilePos,
  }),
  /** A whole plan (see prefab.ts PLANS): its land, corridors, rooms, doors and furniture, placed in one step or not at all. */
  v.object({
    v: V,
    t: v.literal('room.plan'),
    plan: v.pipe(v.string(), v.regex(PREFAB_ID)),
    /** Map v3 only (a house with no first house): where the plan goes, as tiles from the place it is drawn at. Left out: 0. */
    dx: v.optional(tilePos),
    dy: v.optional(tilePos),
  }),
  /** Take a plan back: its rooms (kept for the usual undo window), corridors and land, where nothing else was built. */
  v.object({
    v: V,
    t: v.literal('room.unplan'),
    plan: v.pipe(v.string(), v.regex(PREFAB_ID)),
    dx: v.optional(tilePos),
    dy: v.optional(tilePos),
  }),
  /** Move a whole room (and the furniture in it) so its top-left tile is here. */
  v.object({ v: V, t: v.literal('room.move'), id: intIn(1, Number.MAX_SAFE_INTEGER), x: tilePos, y: tilePos }),
  v.object({ v: V, t: v.literal('land.del'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  v.object({ v: V, t: v.literal('room.del'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  v.object({ v: V, t: v.literal('room.undo'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  /** Which deleted rooms can still be brought back? The answer, `rooms.gone`, goes to whoever asked and may build. */
  v.object({ v: V, t: v.literal('room.gone') }),
  /**
   * Who owns a private room. claim: take a vacant one myself; give: staff hands it to `to` (a uid); release: owner
   * or staff lets it go (decor stays); lock/unlock/plate: the owner only; transfer: the owner offers it to `to`,
   * who answers accept or decline. `swap` agrees to give up the room I (or `to`) already have.
   */
  v.object({
    v: V,
    t: v.literal('room.own'),
    id: intIn(1, Number.MAX_SAFE_INTEGER),
    op: v.picklist(['claim', 'give', 'release', 'lock', 'unlock', 'plate', 'transfer', 'accept', 'decline']),
    to: v.optional(v.pipe(v.string(), v.maxLength(64))),
    text: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(PLATE_MAX), v.regex(/^[^\p{Cc}]*$/u))),
    swap: v.optional(v.boolean()),
  }),
  /** Voice setting of a built room: the room's owner (of a private room) or staff. */
  v.object({
    v: V,
    t: v.literal('room.voice'),
    id: intIn(1, Number.MAX_SAFE_INTEGER),
    voice: v.picklist(['room', 'near']),
    autoMute: v.boolean(),
  }),
  /** Sit at the desk whose office chair is placed furniture `id` ("นั่งทำงาน"), or stand up from it. */
  v.object({ v: V, t: v.literal('desk.sit'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  v.object({ v: V, t: v.literal('desk.stand') }),
  /** Who has a desk as their own (โต๊ะประจำ): same operations as room.own. */
  v.object({
    v: V,
    t: v.literal('desk.own'),
    id: intIn(1, Number.MAX_SAFE_INTEGER),
    op: v.picklist(['claim', 'release', 'give', 'transfer', 'accept', 'decline']),
    to: v.optional(v.pipe(v.string(), v.maxLength(64))),
    swap: v.optional(v.boolean()),
    /** release / transfer by the owner: also delete the small things on the desk top (otherwise they stay). */
    wipe: v.optional(v.boolean()),
  }),
  /**
   * Stick a note on the desk whose office chair is placed furniture `chair` (it must have an owner). `priv`: only the
   * writer sees it (it is never sent to anyone else); otherwise everybody does.
   */
  v.object({
    v: V,
    t: v.literal('desknote.add'),
    chair: intIn(1, Number.MAX_SAFE_INTEGER),
    text: multilineText(DESK_NOTE_MAX),
    priv: v.optional(v.boolean()),
  }),
  /** Take a note down: its writer, or (a public one) the owner of the desk. */
  v.object({ v: V, t: v.literal('desknote.del'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  /**
   * Show a public note's text on the map (`on`) or take it off again. One note per desk is pinned: pinning one unpins the
   * desk's other. Its writer or the desk's owner may; a private note never.
   */
  v.object({ v: V, t: v.literal('desknote.pin'), id: intIn(1, Number.MAX_SAFE_INTEGER), on: v.boolean() }),
  /** Knock on a locked private room. */
  v.object({ v: V, t: v.literal('room.knock'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  /** The owner answers a knock from session `sid`: let them in (5 minutes) or "ไว้ก่อน". */
  v.object({ v: V, t: v.literal('room.answer'), id: intIn(1, Number.MAX_SAFE_INTEGER), sid, allow: v.boolean() }),
  v.object({
    v: V,
    t: v.literal('corridor.add'),
    x: tilePos,
    y: tilePos,
    w: intIn(1, 64),
    h: intIn(1, 64),
    floor: v.optional(intIn(0, STYLE_MAX)),
  }),
  v.object({ v: V, t: v.literal('corridor.del'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  /** The ประตู tool: open a 2-tile door in the wall at this tile, or close the hand-made door there. */
  v.object({ v: V, t: v.literal('door.toggle'), x: tilePos, y: tilePos }),
  /** Interior walls: a straight run of tiles on one room's floor (w or h is 1), or the tiles to erase along a line. */
  v.object({ v: V, t: v.literal('wall.add'), x: tilePos, y: tilePos, w: intIn(1, 64), h: intIn(1, 64) }),
  v.object({ v: V, t: v.literal('wall.del'), x: tilePos, y: tilePos, w: intIn(1, 64), h: intIn(1, 64) }),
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
    /** "What I'm up to", shown above the name; older clients don't send it. */
    label: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(24), v.regex(/^[^\p{Cc}]*$/u)), ''),
    /** How far my voice circle reaches (world px); two people hear each other within the smaller of their two. */
    ring: v.optional(intIn(24, 240), 112),
    /** Who I talk with one-to-one (sid; 0 for nobody). Voice is private only when both name each other. */
    pair: v.optional(intIn(0, 65_535), 0),
    /** The pose I hold until I walk ('' for none); older clients don't send it. */
    pose: v.optional(v.picklist(['', ...POSES]), ''),
    /** The catalog id of the piece I carry over my head while decorating ('' for none). */
    carry: v.optional(v.pipe(v.string(), v.regex(/^[a-z0-9-]{0,40}$/)), ''),
    /** The food or drink I hold in a hand while I walk (an icon id such as 'carrot' or 'coffee'; '' for none); older clients don't send it. */
    hold: v.optional(v.pipe(v.string(), v.regex(/^[a-z0-9-]{0,24}$/)), ''),
    // Older clients index their animation tables by pose. Send new gestures separately.
    sipping: v.optional(v.boolean(), false),
    grabbing: v.optional(v.boolean(), false),
    /** The voice effect I speak with ('' for none); older clients don't send it. */
    fx: v.optional(v.picklist(['', ...VOICE_FX]), ''),
    /**
     * I set "work" myself when I sit at a desk and may pick any status while seated, so the house must not turn my
     * status into "work" for me. Older clients don't send it: for them the house still does.
     */
    ownStatus: v.optional(v.boolean(), false),
  }),
  v.object({ v: V, t: v.literal('throw'), item: ThrowItemSchema, to: sid }),
  v.object({ v: V, t: v.literal('emote'), e: v.picklist(EMOTES) }),
  /** Screen-share pen: points of one stroke over the share of `at` (x,y pairs, 0..PEN_MAX of the video's content rect). */
  v.object({
    v: V,
    t: v.literal('pen'),
    at: sid,
    id: intIn(0, 65_535),
    c: v.pipe(
      v.array(intIn(0, PEN_MAX)),
      v.minLength(2),
      v.maxLength(PEN_MAX_COORDS),
      v.check((a) => a.length % 2 === 0, 'x,y pairs'),
    ),
    /** Pen mode (ink fades ~10 s after the pen lifts); left out = laser pointer (the trail fades as you draw). */
    keep: v.optional(v.boolean()),
    /**
     * The line stays until its drawer erases it. Sent with `keep`, so that a client that does not know this field
     * shows an ordinary fading pen line. Only in the JSON form: the binary pen frame has no room for it.
     */
    stay: v.optional(v.boolean()),
    /** The pen was lifted: the stroke starts to fade. */
    end: v.optional(v.boolean()),
    /** The colour the drawer picked (index into the pen palette); left out = their own colour. */
    col: v.optional(intIn(0, 7)),
  }),
  /** Remove my drawings over the share of `at`; with `all`, everyone's (only the sharer may). */
  v.object({ v: V, t: v.literal('pen.clear'), at: sid, all: v.optional(v.boolean()) }),
  /**
   * The eraser: cut what lies under this path (x,y pairs; rx, ry: half its size) out of the strokes over the share of
   * `at`. The person sharing erases anyone's, everyone else only their own (clients tell by the sid the house adds).
   */
  v.object({
    v: V,
    t: v.literal('pen.erase'),
    at: sid,
    c: v.pipe(
      v.array(intIn(0, PEN_MAX)),
      v.minLength(2),
      v.maxLength(PEN_MAX_COORDS),
      v.check((a) => a.length % 2 === 0, 'x,y pairs'),
    ),
    rx: intIn(PEN_ERASE_MIN, PEN_ERASE_MAX),
    ry: intIn(PEN_ERASE_MIN, PEN_ERASE_MAX),
  }),
  /** The sharer lets other people draw on their share (default) or not. */
  v.object({
    v: V,
    t: v.literal('pen.cfg'),
    /** Let others draw (left out = unchanged). */
    open: v.optional(v.boolean()),
    /**
     * The sharer shares this very tab and the pen's ink covers the whole page, so it is already in the video:
     * viewers do not draw other people's strokes again on their copy (left out = false).
     */
    full: v.optional(v.boolean()),
  }),
  v.object({ v: V, t: v.literal('knock'), to: sid }),
  /**
   * Media bytes this tab sent and received since its last report, by path (direct, through TURN, through the SFU) and by
   * kind, each as [up, down]. Only to a server that said `net` in welcome; the house keeps at most one a minute per tab.
   */
  v.object({
    v: V,
    t: v.literal('net'),
    p2p: v.optional(NetKinds),
    turn: v.optional(NetKinds),
    sfu: v.optional(NetKinds),
  }),
  /** "เรียก": ask someone, with a chime that rings even in focus mode, to come and talk. One per sender and target per POKE_GAP_MS. */
  v.object({ v: V, t: v.literal('poke'), to: sid }),
  /** Do not disturb until this time (ms since the epoch; 0 turns it off, DND_FOREVER until I turn it off). */
  v.object({
    v: V,
    t: v.literal('dnd'),
    until: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(4_102_444_800_000)),
  }),
  /**
   * Fight mode. `fight.set` turns my own switch on or off. `fight.hit` says only "I hit": the house alone decides who
   * it lands on, from where it has seen everyone stand and walk.
   */
  v.strictObject({ v: V, t: v.literal('fight.set'), on: v.boolean() }),
  v.strictObject({ v: V, t: v.literal('fight.hit') }),
  /**
   * Fight mode, part 2. All the house needs to hear: which slot I hold (0 is bare hands), what I buy and where (`key`
   * makes a repeat of the same buy free), which owned item I put back in a slot, and when I start or stop guarding.
   */
  v.strictObject({
    v: V,
    t: v.literal('fight.slot'),
    i: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(2)),
  }),
  v.strictObject({
    v: V,
    t: v.literal('fight.buy'),
    item: v.picklist(FIGHT_ITEM_IDS),
    at: v.picklist(['stall', 'quick']),
    key: v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{8,64}$/)),
  }),
  v.strictObject({ v: V, t: v.literal('fight.equip'), item: v.picklist(FIGHT_ITEM_IDS) }),
  v.strictObject({ v: V, t: v.literal('fight.block'), on: v.boolean() }),
  /** The quiet answer to a poke: `ack` means "got it" (รับทราบ); without it "เดี๋ยวก่อน" (not now, older screens). Only passed on if that person poked me lately. */
  v.object({ v: V, t: v.literal('poke.reply'), to: sid, ack: v.optional(v.boolean()) }),
  /** One-to-one talk: ask someone, answer yes or no, or hang up. The house only passes it on. */
  v.object({ v: V, t: v.literal('talk'), to: sid, op: v.picklist(['ask', 'yes', 'no', 'end']) }),
  /**
   * Call a member who is not in the house, by account id (`ask`), or give up (`end`). The house rings their devices and
   * keeps the call until they open the house or the caller goes. Answers go through `talk` as usual.
   */
  v.object({
    v: V,
    t: v.literal('call'),
    uid: v.pipe(v.string(), v.minLength(1), v.maxLength(64)),
    op: v.picklist(['ask', 'end']),
  }),
  /**
   * Invite someone to a game table: ask, they answer yes or no, or the inviter withdraws (end). The house checks the
   * table exists (on ask) and passes it on with `from`. One ask per sender and target per INVITE_GAP_MS.
   */
  v.object({
    v: V,
    t: v.literal('game.invite'),
    to: sid,
    table: v.pipe(v.string(), v.regex(/^[a-z]{2,8}-\d{1,4}$/)),
    op: v.picklist(['ask', 'yes', 'no', 'end']),
  }),
  /**
   * Group talk (คุยกลุ่ม): invite people (by uid) into my talk group, or start one. Members hear only each other.
   * The group lives in the house's memory; at most MAX_GROUP people count, pending invites included.
   */
  v.object({
    v: V,
    t: v.literal('grp.invite'),
    uids: v.pipe(v.array(v.pipe(v.string(), v.minLength(1), v.maxLength(64))), v.minLength(1), v.maxLength(7)),
  }),
  v.object({ v: V, t: v.literal('grp.accept'), id: intIn(1, 65_535) }),
  v.object({ v: V, t: v.literal('grp.decline'), id: intIn(1, 65_535) }),
  v.object({ v: V, t: v.literal('grp.leave') }),
  v.object({ v: V, t: v.literal('rtc'), to: sid, data: RtcSignalSchema }),
  v.strictObject({ v: V, t: v.literal('journal.pin'), badge: v.nullable(v.picklist(HOUSE_BADGES)) }),
  v.strictObject({ v: V, t: v.literal('journal.thank'), to: DmUid }),
  v.object({
    v: V,
    t: v.literal('note.add'),
    /** Left out or empty when the note is pictures alone. Old clients always send text. */
    text: optionalMultilineText(BOARD_NOTE_MAX),
    color: intIn(0, 4),
    /** Own picture files of this house (see `FILE_ID`), at most {@link NOTE_PICS}. Old clients leave it out. */
    pics: v.optional(v.pipe(v.array(v.pipe(v.string(), v.regex(FILE_ID))), v.maxLength(NOTE_PICS))),
  }),
  v.object({ v: V, t: v.literal('note.del'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  /** Pin a note to the top of the board, or take it down: its writer or house staff with the board permission. */
  v.object({ v: V, t: v.literal('note.pin'), id: intIn(1, Number.MAX_SAFE_INTEGER), on: v.boolean() }),
  /** A heart on a note, or taking it back. One per person. */
  v.object({ v: V, t: v.literal('note.heart'), id: intIn(1, Number.MAX_SAFE_INTEGER), on: v.boolean() }),
  /** Ask for the comments of one note (answered with `note.thread`). */
  v.object({ v: V, t: v.literal('note.comments'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  /** Comment on a note, or reply to a comment (one level: a reply to a reply lands under the same comment). */
  v.object({
    v: V,
    t: v.literal('note.comment.add'),
    id: intIn(1, Number.MAX_SAFE_INTEGER),
    /** Left out or empty when the comment is one picture alone. */
    text: optionalMultilineText(NOTE_COMMENT_MAX),
    /** One own picture file of this house (see `FILE_ID`). Old clients leave it out. */
    pic: v.optional(v.pipe(v.string(), v.regex(FILE_ID))),
    replyTo: v.optional(intIn(1, Number.MAX_SAFE_INTEGER)),
  }),
  /** Delete a comment: its writer, the writer of the note or house staff with the board permission. */
  v.object({ v: V, t: v.literal('note.comment.del'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  v.object({
    v: V,
    t: v.literal('event.add'),
    game: v.picklist(GAMES),
    target: v.optional(eventTarget),
    weeks: v.optional(intIn(1, 8)),
    capacity: v.optional(intIn(1, 50)),
    at: intIn(0, 8_640_000_000_000),
    note: v.pipe(v.string(), v.trim(), v.maxLength(120), v.regex(/^[^\p{Cc}]*$/u)),
  }),
  v.object({ v: V, t: v.literal('event.rsvp'), id: intIn(1, Number.MAX_SAFE_INTEGER), rsvp: v.picklist(RSVPS) }),
  v.object({ v: V, t: v.literal('event.del'), id: intIn(1, Number.MAX_SAFE_INTEGER), future: v.optional(v.boolean()) }),
  v.object({ v: V, t: v.literal('wb.stroke'), stroke: StrokeSchema }),
  v.object({ v: V, t: v.literal('wb.clear') }),
  // เพลงในบ้าน (shared YouTube queue). Anyone in the house may use all of it; see ./music.ts.
  v.object({
    v: V,
    t: v.literal('music.add'),
    vid: v.pipe(v.string(), v.regex(VIDEO_ID)),
    title: shortText(MUSIC_TITLE_MAX),
    channel: v.pipe(v.string(), v.trim(), v.maxLength(MUSIC_CHANNEL_MAX), v.regex(/^[^\p{Cc}]*$/u)),
    dur: v.optional(intIn(1, 172_800)),
  }),
  // many songs at once (a playlist), as many as the queue has room for; at most MUSIC_ADD_MANY_MAX a message
  v.object({
    v: V,
    t: v.literal('music.addMany'),
    songs: v.pipe(
      v.array(
        v.object({
          vid: v.pipe(v.string(), v.regex(VIDEO_ID)),
          title: shortText(MUSIC_TITLE_MAX),
          channel: v.pipe(v.string(), v.trim(), v.maxLength(MUSIC_CHANNEL_MAX), v.regex(/^[^\p{Cc}]*$/u)),
          dur: v.optional(intIn(1, 172_800)),
        }),
      ),
      v.minLength(1),
      v.maxLength(MUSIC_ADD_MANY_MAX),
    ),
  }),
  // add similar songs by itself when the queue runs out
  v.object({ v: V, t: v.literal('music.auto'), on: v.boolean() }),
  v.object({ v: V, t: v.literal('music.rm'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  v.object({
    v: V,
    t: v.literal('music.move'),
    id: intIn(1, Number.MAX_SAFE_INTEGER),
    // the id of the song whose place it takes (not a position: the current song may change meanwhile)
    onto: intIn(1, Number.MAX_SAFE_INTEGER),
  }),
  v.object({ v: V, t: v.literal('music.play'), on: v.boolean() }),
  // next, previous and seek name the song the person saw playing (`id`): if it changed meanwhile they do nothing,
  // so two people pressing next together skip one song, not two
  v.object({ v: V, t: v.literal('music.next'), id: v.optional(intIn(1, Number.MAX_SAFE_INTEGER)) }),
  v.object({ v: V, t: v.literal('music.prev'), id: v.optional(intIn(1, Number.MAX_SAFE_INTEGER)) }),
  // Jump to a point in the current song (ms), for the whole house.
  v.object({
    v: V,
    t: v.literal('music.seek'),
    ms: intIn(0, 172_800_000),
    id: v.optional(intIn(1, Number.MAX_SAFE_INTEGER)),
  }),
  v.object({ v: V, t: v.literal('music.shuffle'), on: v.boolean() }),
  v.object({ v: V, t: v.literal('music.repeat'), on: v.boolean() }),
  // A listener's player reached the end of a song, could not play it, or learned its length (seconds).
  v.object({ v: V, t: v.literal('music.ended'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  v.object({ v: V, t: v.literal('music.bad'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  v.object({ v: V, t: v.literal('music.dur'), id: intIn(1, Number.MAX_SAFE_INTEGER), dur: intIn(1, 172_800) }),
  // This socket starts or stops listening (the sound is the person's own choice).
  v.object({ v: V, t: v.literal('music.listen'), on: v.boolean() }),
  // Draw & guess (วาดทายคำ). The server owns the secret word, the timer and the scores.
  v.object({ v: V, t: v.literal('dg.join') }),
  v.object({ v: V, t: v.literal('dg.leave') }),
  /** This tab has the draw & guess board open (true) or closed (false), so others see who is watching. */
  v.object({ v: V, t: v.literal('dg.look'), on: v.boolean() }),
  v.object({
    v: V,
    t: v.literal('dg.start'),
    laps: intIn(1, 3),
    // what the words are drawn from: category ids (the house knows which exist and ignores the rest; none means all) and how hard
    cats: v.optional(v.pipe(v.array(v.pipe(v.string(), v.regex(/^[a-z]{2,16}$/))), v.maxLength(20))),
    level: v.optional(v.picklist(['easy', 'medium', 'hard', 'mix'])),
    // a lightning round: 40 s to draw, and at most 20 s left once somebody has guessed it
    lightning: v.optional(v.boolean()),
  }),
  v.object({ v: V, t: v.literal('dg.stroke'), stroke: StrokeSchema }),
  v.object({ v: V, t: v.literal('dg.clear') }),
  v.object({ v: V, t: v.literal('dg.guess'), text: shortText(40) }),
  v.object({ v: V, t: v.literal('dg.skip') }),
  v.object({ v: V, t: v.literal('dg.stop') }),
  // Meeting room (ห้องประชุม). The house checks who stands in the room; see @tangwong/meeting. Every message may name
  // the meeting room it is for with `room` ("meet" or a built room's zone, rm<id>); left out it is the built-in meeting room.
  v.object({
    v: V,
    ...MT,
    t: v.literal('mt.start'),
    shuffle: v.boolean(),
    secs: v.picklist(TURN_CHOICES),
    /** The people the starter picked to speak first, in order (uids); left out = the usual order. Older clients don't send it. */
    first: v.optional(v.pipe(v.array(DmUid), v.maxLength(64))),
  }),
  v.object({ v: V, ...MT, t: v.literal('mt.next') }),
  v.object({ v: V, ...MT, t: v.literal('mt.skip') }),
  v.object({ v: V, ...MT, t: v.literal('mt.join') }),
  v.object({ v: V, ...MT, t: v.literal('mt.end') }),
  v.object({
    v: V,
    ...MT,
    t: v.literal('mt.update'),
    yesterday: longText(UPDATE_TEXT_MAX),
    today: longText(UPDATE_TEXT_MAX),
    blockers: longText(UPDATE_TEXT_MAX),
  }),
  v.object({
    v: V,
    ...MT,
    t: v.literal('mt.add'),
    assignee: v.optional(DmUid),
    list: v.picklist(['agenda', 'todo']),
    text: shortText(ITEM_TEXT_MAX),
    who: v.pipe(v.string(), v.trim(), v.maxLength(WHO_MAX), v.regex(/^[^\p{Cc}]*$/u)),
    due: v.optional(v.pipe(v.string(), v.regex(/^\d{4}-\d\d-\d\d$/))),
  }),
  // action items → task-board cards: what may be chosen, send them, and where the sent ones are now
  v.object({ v: V, ...MT, t: v.literal('mt.targets') }),
  v.object({
    v: V,
    ...MT,
    t: v.literal('mt.send'),
    list: intIn(1, Number.MAX_SAFE_INTEGER),
    ids: v.pipe(v.array(intIn(1, Number.MAX_SAFE_INTEGER)), v.minLength(1), v.maxLength(MAX_LIST)),
  }),
  v.object({ v: V, ...MT, t: v.literal('mt.links') }),
  v.object({ v: V, ...MT, t: v.literal('mt.done'), id: intIn(1, Number.MAX_SAFE_INTEGER), done: v.boolean() }),
  v.object({ v: V, ...MT, t: v.literal('mt.del'), id: intIn(1, Number.MAX_SAFE_INTEGER) }),
  v.object({ v: V, ...MT, t: v.literal('mt.hand'), up: v.boolean() }),
  v.object({ v: V, ...MT, t: v.literal('mt.hands.clear') }),
  v.object({
    v: V,
    ...MT,
    t: v.literal('mt.config'),
    daily: v.pipe(v.string(), v.regex(/^(|([01]\d|2[0-3]):[0-5]\d)$/)),
    days: v.pipe(v.array(intIn(0, 6)), v.maxLength(7)),
    turnSecs: v.picklist(TURN_CHOICES),
  }),
  v.object({ v: V, ...MT, t: v.literal('mt.stroke'), stroke: StrokeSchema }),
  v.object({ v: V, ...MT, t: v.literal('mt.wb.clear') }),
  /** Ask for the meeting whiteboard (sent when someone opens it). */
  v.object({ v: V, ...MT, t: v.literal('mt.wb.sync') }),
  /** The meeting chat: people in the room only; the history comes on request when they walk in. */
  v.object({ v: V, ...MT, t: v.literal('mt.chat'), text: shortText(CHAT_TEXT_MAX) }),
  /** Ask for the meeting chat: the newest page, or (with `before`) the page of older messages before that message id. */
  /** GitHub cards in a room's chat (admin sets what the room shows; everyone sets what reaches them). */
  v.object({ v: V, ...MT, t: v.literal('mt.feed.get') }),
  v.object({ v: V, ...MT, t: v.literal('mt.feed.set'), cfg: FeedConfigSchema }),
  v.object({ v: V, ...MT, t: v.literal('mt.feed.level'), level: v.picklist(FEED_LEVELS) }),
  v.object({ v: V, ...MT, t: v.literal('mt.chat.sync'), before: v.optional(intIn(1, Number.MAX_SAFE_INTEGER)) }),
  v.object({
    v: V,
    ...MT,
    t: v.literal('mt.transcript.sync'),
    before: v.optional(intIn(1, Number.MAX_SAFE_INTEGER)),
    // A one-page download request. Each page still requires a live room member.
    download: v.optional(
      v.object({
        token: v.pipe(v.string(), v.uuid()),
        from: intIn(0, Number.MAX_SAFE_INTEGER),
        until: intIn(1, Number.MAX_SAFE_INTEGER),
      }),
    ),
  }),
  /** Lock the meeting room (someone inside) or open it (someone inside, or staff from anywhere). */
  v.object({ v: V, ...MT, t: v.literal('mt.lock'), on: v.boolean() }),
  /** Knock on the locked meeting room: everyone inside hears it. */
  v.object({ v: V, ...MT, t: v.literal('mt.knock') }),
  /** Someone inside answers a knock from session `sid`: let them in (they have PASS_MS to walk in) or "ไว้ก่อน". */
  v.object({ v: V, ...MT, t: v.literal('mt.answer'), sid, allow: v.boolean() }),
]);
export type SpaceClientMsg = v.InferOutput<typeof SpaceClientSchema>;
/** What a client may send: fields with defaults (like a chat's room) can be left out. */
export type SpaceClientInput = v.InferInput<typeof SpaceClientSchema>;

/** Least time between two pokes from one person to the same target (the server enforces it). */
export const POKE_GAP_MS = 30_000;
/** One person may ask the same other for a private talk, or knock on their whisper room, this often. */
export const TALK_GAP_MS = 5_000;

/** Least time between two game invitations from one person to the same target (the server enforces it). */
export const INVITE_GAP_MS = 5_000;
/** How long a game invitation waits for an answer before it withdraws itself. */
export const INVITE_TTL_MS = 30_000;
/** How long a "start over" request waits for the people seated at the table. */
export const RESET_TTL_MS = 30_000;
/** Why a "start over" request was dropped: someone said no, the asker withdrew, time ran out, or the seats changed. */
export type ResetEnd = 'no' | 'cancel' | 'timeout' | 'left';
/** A "start over" request: who asked, the people seated (each with their answer) and when it runs out (ms). */
export type ResetRequest = {
  by: string;
  voters: { uid: string; name: string; yes: boolean }[];
  until: number;
};

/** Most people in one talk group, pending invites included. */
export const MAX_GROUP = 8;
/** A talk group as the whole house sees it: the people who joined (session ids). */
export interface TalkGroup {
  id: number;
  members: number[];
}

// ---- shared files ----
/** Largest single upload. Files live in the house's FileDO (Durable Object SQLite), not R2. */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
/**
 * Total bytes per house, called "10 GB" in the UI. Files never expire and are never evicted: when the house is full an
 * upload is refused (`quota_full`) until someone deletes files. One Durable Object's SQLite storage holds 10 GB at most
 * (documented limit; rows are capped at 2 MB, so files are cut into 1 MB chunks), and FileDO holds only files, so the
 * quota stops 5% short of it: 500 MB of room for SQLite page and row overhead, and far more than one 10 MB upload.
 */
export const HOUSE_FILE_QUOTA = 9_500_000_000;
/** What the UI calls the house file space. */
export const HOUSE_FILE_QUOTA_LABEL = '10 GB';
/** Raster images are shown inline. Everything else (including SVG and HTML) is served as a download. */
export const INLINE_IMAGE_TYPES: readonly string[] = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/avif',
];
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

/** Validate an already decoded message (a binary frame) exactly like the text form: same size limit, same schema. */
export function parseValue<S extends v.GenericSchema>(
  schema: S,
  data: unknown,
  maxBytes = MAX_MESSAGE_BYTES,
): Parsed<v.InferOutput<S>> {
  if (JSON.stringify(data).length > maxBytes) return { ok: false, error: 'too_large' };
  const r = v.safeParse(schema, data);
  if (!r.success) return { ok: false, error: r.issues[0]?.message ?? 'invalid' };
  return { ok: true, msg: r.output };
}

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
  /** "What I'm up to" above the name ('' for none). */
  label: string;
  /** Voice circle radius in world px (112 for clients that don't send one). */
  ring: number;
  /** The sid this person talks with one-to-one (0 for nobody). */
  pair: number;
  /** The pose they hold ('' for none) and the piece they carry over their head ('' for none). */
  pose: '' | Pose;
  carry: string;
  /** What they hold in a hand ('' or missing for nothing); older clients ignore it. */
  hold?: string;
  /** Eating or drinking what is in the hand. The regular pose stays empty for older clients. */
  sipping?: boolean;
  /** Reaching for an item before holding it. The regular pose stays empty for older clients. */
  grabbing?: boolean;
  /** The voice effect they speak with ('' or missing for none); the badge next to their name. */
  fx?: '' | VoiceFx;
  /** When do-not-disturb ends (ms since the epoch); missing or in the past means off. Old clients ignore it. */
  dnd?: number;
  /** Set while this person has fight mode on: their power now. Old clients ignore it. */
  fighter?: FightView;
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
  /** The chat room it belongs to; absent or 0 = the whole-house chat. */
  ch?: number;
  /** Set when the message announces a shared file. */
  file?: SharedFile;
  /** Set when the message is the card of a vote (id of the item in the social view). */
  vote?: number;
  /** Set when the message is a GitHub card (ADR 0040): the repository and the card, updated in place. */
  gh?: GhChatCard;
  /** A leave card (ADR 0043): the request and its state; the text of the message says it in words. */
  lv?: LvCard;
  /** Reactions: emoji to the uids who gave it (left out when there are none). */
  rx?: Reactions;
  /** This message is a reply in the thread of message `parent` (shown in the room too when `also`). */
  parent?: number;
  also?: boolean;
  /** Replies to this message (left out when there are none). */
  th?: ThreadSummary;
  /** When its writer last changed the text (left out when never). */
  edited?: number;
  /**
   * Only on a message to the people nearby (`scope: 'near'`), which is never stored: the uids it reached when it was
   * sent, not counting the writer. Its `id` is negative and belongs to this session only.
   */
  to?: string[];
}
export interface ThreadSummary {
  n: number;
  /** Time of the last reply, and who replied most recently (up to 3 uids). */
  last: number;
  by: string[];
}
/** Where a message lives, for lists that mix conversations: `ch` (0 = whole house) or `with` (a private chat). */
export interface ConvRef {
  ch?: number;
  with?: string;
}
/** A file, picture or link found in the history. */
export interface FileItem extends ConvRef {
  kind: 'file' | 'media' | 'link';
  msg: QuotedMsg;
  link?: LinkInfo;
}
/** A thread this person follows. */
export interface ThreadItem extends ConvRef {
  parent: QuotedMsg;
  th: ThreadSummary;
  /** Replies from others since this person last looked. */
  unread: number;
}
export type ActType = 'mention' | 'reply' | 'rx' | 'remind';
/** One line of the activity feed: someone mentioned you, replied in a thread you follow, or reacted to your message. */
export interface ActItem extends ConvRef {
  id: number;
  type: ActType;
  /** The message concerned (the mention, the reply, or the message that was reacted to). */
  msg: QuotedMsg;
  actor: string;
  emoji?: string;
  at: number;
  read: boolean;
  /** A reminder whose message was deleted before it was due (`msg` is then empty). */
  gone?: true;
}
/** One message this person asked to be reminded of. `msg` is left out once it is deleted or closed to them. */
export interface Reminder extends ConvRef {
  id: number;
  at: number;
  msg?: QuotedMsg;
}
export interface SearchHit extends ConvRef {
  msg: QuotedMsg;
}
/** emoji -> uids who reacted with it, in the order they came. */
export type Reactions = Record<string, string[]>;
/** A message as shown in a pin or a saved list (from the house chat, a room or a private conversation). */
export interface QuotedMsg {
  id: number;
  uid: string;
  name: string;
  text: string;
  at: number;
  file?: SharedFile;
  /** Set when this is a reply in a thread. */
  parent?: number;
}
export interface Pin {
  msg: QuotedMsg;
  /** Who pinned it, and when. */
  by: string;
  at: number;
}
/** A message this person saved: `ch` for house/room messages (0 = whole house), `with` for a private conversation. */
/** One of my messages that waits to be posted (`ch` 0 is the whole-house chat; `dm` is the other person). */
export interface SchedItem {
  id: number;
  ch?: number;
  dm?: string;
  text: string;
  at: number;
}
export interface SavedItem {
  msg: QuotedMsg;
  ch?: number;
  with?: string;
  at: number;
}
/** "Unread from here": this person marked a conversation unread from message `id`; `n` messages count as unread. */
export interface UnreadMark {
  ch?: number;
  with?: string;
  id: number;
  n: number;
}
/** A private message; `uid` is the sender, `to` the other person. Only these two people ever receive it. */
export interface DmMsg {
  id: number;
  uid: string;
  to: string;
  text: string;
  at: number;
  /** Set when the message announces a file kept for these two people only (`text` is then its name). */
  file?: SharedFile;
  rx?: Reactions;
  parent?: number;
  also?: boolean;
  th?: ThreadSummary;
  edited?: number;
}
/** One private conversation as its owner sees it: the other person, the last message and how many are unread. */
export interface DmSummary {
  peer: string;
  last: DmMsg;
  unread: number;
  /** First unread note left at a desk in this private conversation. */
  deskId?: number;
}
/** A chat room only the members listed (and the house staff) can see. */
/** One open room in the list of all rooms. */
export interface OpenRoom {
  id: number;
  name: string;
  about?: string;
  count: number;
  joined: boolean;
}
export interface Channel {
  id: number;
  name: string;
  /** For an open room: the people who joined. Only they get its messages. */
  members: string[];
  by: string;
  at: number;
  /** Any member may find this room in the list of all rooms and join or leave it. Absent means private. */
  open?: true;
  /** What the room is for (up to 120 characters). */
  about?: string;
  /** A private group chat: only its people read it, and no role (not even seeall) sees it. */
  group?: true;
}
/** A piece of furniture placed in the house; y is the base line, like the map's props. */
export interface Decor {
  id: number;
  item: string;
  x: number;
  y: number;
  /** Facing and mirroring (left out = 0 / false). */
  turn?: number;
  flip?: boolean;
  /** A lamp that is lit. */
  on?: boolean;
  /** Size in map px of a stretchable table (left out = the picture's own size). */
  w?: number;
  h?: number;
  /** A small piece on the top of a desk: the furniture id of that desk's office chair (left out = ordinary furniture). */
  desk?: number;
  /** A board-game set: the id of the table (xo-1, chs-2 …) that belongs to this piece (left out = ordinary furniture). */
  table?: string;
  /** Drawn in front of or behind the pieces around it (left out = by its base line, as always). */
  layer?: 'front' | 'back';
  by: string;
  at: number;
}
export interface Note {
  id: number;
  uid: string;
  name: string;
  text: string;
  color: number;
  at: number;
  /** Picture file ids (left out when there are none, and by older houses). */
  pics?: string[];
  /** Shown first on the board (left out when not pinned). */
  pinned?: boolean;
  /** Who gave it a heart (left out when nobody did, and by older houses). */
  hearts?: string[];
  /** How many comments it has (left out when none). */
  comments?: number;
}
/** A comment under a note. `gone`: deleted but kept as a place for the replies under it (its text is empty). */
export interface NoteComment {
  id: number;
  note: number;
  uid: string;
  name: string;
  text: string;
  at: number;
  replyTo?: number;
  gone?: boolean;
  /** A picture file id (left out when none; text may then be empty). */
  pic?: string;
}
export interface HouseEvent {
  id: number;
  uid: string;
  name: string;
  game: GameKind;
  at: number;
  note: string;
  rsvp: Record<string, Rsvp>;
  target?: EventTargetRef;
  capacity?: number;
  waiting?: string[];
  series?: { id: number; week: number; weeks: number };
}
/**
 * What a table tells its house: who sits there and the rules in force (and any waiting for the round to end).
 * `rules` belong to the table's game; each game's screen knows their shape.
 */
/** The most watchers a table report names (the screen shows three and counts the rest). */
export const MAX_TABLE_WATCHERS = 30;
export interface TableReport {
  table: string;
  game: string;
  phase: string;
  /** A round is being played. */
  live: boolean;
  round: number;
  /**
   * `uid` is the person's id (left out for a bot, and by older servers). `away` is set while the person keeps their seat
   * but has closed the table screen (a round in progress does not let them stand up): no "playing …" tag over their head.
   * `awayAt` is when they went away (ms since the epoch), so a screen can count how long for "claim the win".
   */
  players: { name: string; bot: boolean; uid?: string; away?: true; awayAt?: number }[];
  seats: number;
  /**
   * People who have the table screen open without a seat ("ดูอยู่"), at most MAX_TABLE_WATCHERS, by uid with the name
   * they came in with. Left out when nobody watches (and by older servers).
   */
  watchers?: { uid: string; name: string }[];
  /**
   * The game's rules, plus the ones the table host keeps for every game (`bots`: false = people only; see
   * TableRulesSchema in game-sdk). Reports saved before a host rule existed leave it out: its default applies.
   */
  rules: RulesShape;
  /** Game rules waiting for the round to end (with the host's rules, which never wait), or null. */
  next: RulesShape | null;
  /**
   * The position on the board as a short string, so every screen of the house can draw a live mini-board (games that
   * have one: xo 9 characters, hos and chess 64). Left out for the others. It trails the game by a moment (throttled).
   */
  board?: string;
}
/** A table as the house lists it: the report plus the name the owner gave it. */
export type TableSummary = TableReport & {
  name: string;
  private?: true;
  locked?: true;
  /** The lists themselves are only sent to people with the tables permission. */
  access?: TableAccess;
};
export interface Member {
  uid: string;
  name: string;
  look: Look;
  role: Role;
  /** Ids of the roles this member holds (older servers leave it out). */
  roles?: string[];
  joined: number;
}
/** A desk is an office chair (placed furniture); it is listed while it has an owner or someone sits there. */
export interface Desk {
  chair: number;
  owner?: string;
  ownerName?: string;
  /** uid of the person sitting there now. */
  sit?: string;
  sitName?: string;
  /** A desk in a private room that has an owner: the room's owner is its owner, with no claim (and no quota). */
  room?: true;
}
/** A note stuck on a desk (`chair` = the desk's office chair id). `priv`: only its writer sees it. */
export interface DeskNote {
  id: number;
  chair: number;
  uid: string;
  name: string;
  text: string;
  priv?: true;
  /** Pinned: its text shows on the map above the desk (a public note only, one per desk). */
  pinned?: true;
  at: number;
}
/** Is this catalog item an office chair, that is a desk seat? */
export const isDeskItem = (item: string) => item.startsWith('office-chair');
/** A sitter who went offline stands up (the desk is free again) after this long. */
export const DESK_OFFLINE_MS = 5 * 60_000;

/** Stable ids only. A client that predates a theme shows the original house instead. */
export const HOUSE_THEMES = ['classic', 'forest', 'coast', 'blossom'] as const;
export type HouseTheme = (typeof HOUSE_THEMES)[number];
export const houseTheme = (id: unknown): HouseTheme => HOUSE_THEMES.find((t) => t === id) ?? 'classic';

export interface HouseInfo {
  id: string;
  name: string;
  owner: string;
  created: number;
  /** Shared by the whole house. Older houses have no value, and keep their original appearance. */
  theme?: HouseTheme;
  /** Fight mode in this house (absent = on, and off in meeting and work rooms). */
  fight?: HouseFight;
  /** Independent of the permanent house finish. Absence keeps celebrations disabled. */
  festival?: FestivalState;
  /** The owner allows AI assistants to read this house through a read-only connection. Absent means off. */
  aiRead?: true;
}

export type SpaceServerMsg =
  | TaskServerMsg
  | CalServerMsg
  | { v: 1; t: 'work'; req: number; items?: WorkItem[]; events?: WorkEvent[]; error?: string }
  | { v: 1; t: 'team.changed'; zone: string; revision?: number }
  | { v: 1; t: 'work.changed'; id?: string }
  | { v: 1; t: 'activity.error'; message: string }
  | { v: 1; t: 'social.view'; view: SocialView }
  | { v: 1; t: 'life.view'; view: LifeView }
  | { v: 1; t: 'office.view'; view: OfficeView }
  | SfuMessage
  | {
      v: 1;
      t: 'welcome';
      /** Calls I missed while away, newest first; the house forgets them once sent here. */
      calls?: { uid: string; name: string; at: number }[];
      /** A tagged deployment with private speech inference. Older clients ignore it. */
      speech?: true;
      social?: SocialView;
      life?: LifeView;
      office?: OfficeView;
      /** This deployment accepts bounded aggregate quality samples. */
      quality?: true;
      /** This server takes `net` traffic reports (left out by older servers and deployments without the monitor). */
      net?: true;
      /** This server says when my chips change (`chips`): no need to ask every half minute. Older servers leave it out. */
      chips?: true;
      /** This server understands the binary pen frames (pen.ts); older servers leave it out. */
      bin?: true;
      /** When this person's do-not-disturb ends (left out when it is off). */
      dnd?: number;
      /** Set while my fight mode is on: my power now. */
      fighter?: FightView;
      sid: number;
      house: HouseInfo;
      role: Role;
      peers: PeerInfo[];
      chat: ChatMsg[];
      /** Chat rooms this person can see (older servers leave it out). */
      channels?: Channel[];
      /** This person's private conversations (older servers leave it out). */
      dms?: DmSummary[];
      /** Pinned messages of the whole-house chat, the messages this person saved and their unread markers (older servers leave them out). */
      pins?: Pin[];
      threads?: ThreadItem[];
      act?: { items: ActItem[]; unread: number };
      /** How loud each chat room is for this person (only rooms they set; older servers leave it out). */
      notify?: RoomNotify[];
      saved?: SavedItem[];
      /** My messages that wait to be posted (older servers leave it out). */
      sched?: SchedItem[];
      marks?: UnreadMark[];
      /** Sharers who turned off drawing on their share for others (older servers leave it out). */
      penClosed?: number[];
      /** Sharers whose pen ink is part of the shared picture itself (older servers leave it out). */
      penFull?: number[];
      /** Placed furniture (older servers leave it out). */
      decor?: Decor[];
      /** The house's roles and who holds which (members with none are left out). Older servers leave them out. */
      roleDefs?: RoleDef[];
      memberRoles?: Record<string, string[]>;
      /** Only my own journal. The only public part is a badge each member may choose to wear. */
      journal?: HouseJournal;
      memberBadges?: Record<string, HouseBadge>;
      /** Land, rooms and corridors built on top of the first house (older servers leave it out). */
      layout?: Layout;
      /** The first house's map version (older servers leave it out: 'v1'). */
      map?: MapVersion;
      /** Desks with an owner or a sitter (older servers leave it out). */
      desks?: Desk[];
      /** The notes on desks that this person may see: every public one and their own private ones (older servers leave it out). */
      deskNotes?: DeskNote[];
      notes: Note[];
      events: HouseEvent[];
      strokes: Stroke[];
      tables: TableSummary[];
      dg: DrawGuessView;
      dgStrokes: Stroke[];
      /** The meeting room (its whiteboard comes on request: mt.wb.sync). */
      meet: MeetView;
      /** The built meeting rooms by zone id (older servers, and houses without one, leave it out). */
      meets?: Record<string, MeetView>;
      /** Talk groups running now (older servers leave it out). */
      groups?: TalkGroup[];
      /** Cars that people sit in. */
      cars?: CarState[];
      /** Areas beside the house (ADR 0053). Everyone arrives in the house. */
      areas?: Area[];
      areasGone?: GoneArea[];
      /** The owner's name for the house's own area, when changed. */
      homeName?: string;
      /** The house's shared music queue and who listens (older servers leave them out). */
      music?: MusicView;
      musicWho?: string[];
    }
  | { v: 1; t: 'join'; peer: PeerInfo }
  | { v: 1; t: 'leave'; sid: number }
  | { v: 1; t: 'chat'; msg: ChatMsg }
  | { v: 1; t: 'say'; sid: number; text: string }
  | ({ v: 1; t: 'state'; sid: number } & Pick<
      PeerInfo,
      | 'zone'
      | 'status'
      | 'mic'
      | 'cam'
      | 'share'
      | 'sit'
      | 'lock'
      | 'call'
      | 'label'
      | 'ring'
      | 'pair'
      | 'pose'
      | 'carry'
      | 'hold'
      | 'sipping'
      | 'grabbing'
      | 'fx'
      | 'dnd'
    >)
  | { v: 1; t: 'throw'; from: number; to: number; item: ThrowItem }
  | { v: 1; t: 'emote'; sid: number; e: Emote }
  /** Pen strokes over the share of `at`, drawn by `sid`. */
  | {
      v: 1;
      t: 'pen';
      sid: number;
      at: number;
      id: number;
      c: number[];
      end?: boolean;
      keep?: boolean;
      /** Stays until erased (always sent as JSON). */
      stay?: boolean;
      col?: number;
    }
  | { v: 1; t: 'pen.clear'; sid: number; at: number; all?: boolean }
  | { v: 1; t: 'pen.erase'; sid: number; at: number; c: number[]; rx: number; ry: number }
  /** Whether the sharer `sid` lets others draw. */
  | { v: 1; t: 'pen.cfg'; sid: number; open: boolean; full?: boolean }
  /** `sid` turned fight mode on (with their power) or off (`fighter` left out). Sent to everyone, also to `sid`. */
  | { v: 1; t: 'fight.peer'; sid: number; fighter?: FightView }
  /** A hit of `from` landed on `to`, who now has this power. */
  | { v: 1; t: 'fight.hit'; from: number; to: number; fighter: FightView; item?: string; dmg?: number }
  /** `from` used `item` (also when it missed): the others draw the swing or the flight. */
  | { v: 1; t: 'fight.swing'; from: number; item: string }
  /** My own bag (only to me): after every change, and when I join. `chips` is what is left after a buy. */
  | { v: 1; t: 'fight.bag'; bag: FightBag; chips?: number; error?: string }
  | { v: 1; t: 'knock'; from: number }
  | { v: 1; t: 'poke'; from: number }
  | { v: 1; t: 'poke.reply'; from: number; ack?: boolean }
  | { v: 1; t: 'talk'; from: number; op: 'ask' | 'yes' | 'no' | 'end' }
  /**
   * To the caller of `call`: `sent` to their devices (said whether or not any takes notifications), `opened` once they
   * are in the house (`sid`), `dnd` when they asked not to be disturbed.
   */
  | { v: 1; t: 'call.state'; uid: string; state: 'sent' | 'opened' | 'dnd'; sid?: number }
  /** Someone invites me to a table (ask), answered my invite (yes, no) or withdrew theirs (end). */
  | { v: 1; t: 'game.invite'; from: number; table: string; op: 'ask' | 'yes' | 'no' | 'end' }
  /** You were invited to a talk group: its id, who asked, and who is in it so far (session ids). */
  | { v: 1; t: 'grp.invite'; id: number; from: number; members: number[] }
  /** A talk group has these members now (sent to the whole house, so everyone can mark them). */
  | ({ v: 1; t: 'grp' } & TalkGroup)
  | { v: 1; t: 'grp.end'; id: number }
  | { v: 1; t: 'rtc'; from: number; data: RtcSignal }
  | { v: 1; t: 'note'; note: Note }
  | { v: 1; t: 'note.del'; id: number }
  | { v: 1; t: 'note.thread'; id: number; items: NoteComment[] }
  | { v: 1; t: 'note.comment'; c: NoteComment }
  | { v: 1; t: 'note.comment.del'; note: number; id: number; gone?: boolean }
  /** Someone commented on your note or replied to your comment. */
  | { v: 1; t: 'note.notice'; kind: 'comment' | 'reply'; note: number; name: string; uid?: string }
  /** A room was made, renamed or its members changed: sent to whoever can see it. */
  | { v: 1; t: 'ch'; channel: Channel }
  /** A room was deleted, or this person may no longer see it. */
  | { v: 1; t: 'ch.gone'; id: number }
  | { v: 1; t: 'ch.all'; rooms: OpenRoom[] }
  | { v: 1; t: 'ch.chats'; id: number; msgs: ChatMsg[] }
  /** A private message, sent to its two people only. */
  | { v: 1; t: 'dm'; msg: DmMsg }
  | { v: 1; t: 'dm.chats'; with: string; msgs: DmMsg[] }
  /** A page of history. `mode` says how to use it; `before`/`after` say whether older/newer messages exist. */
  | {
      v: 1;
      t: 'hist';
      ch?: number;
      dm?: string;
      mode: 'before' | 'after' | 'around' | 'latest';
      msgs: (ChatMsg | DmMsg)[];
      before: boolean;
      after: boolean;
      /** For `around`: whether the message was found. */
      found?: boolean;
    }
  | {
      v: 1;
      t: 'items';
      req: number;
      items: FileItem[];
      more: boolean;
      /** Totals for the scope (only on the first page). */
      counts?: { file: number; media: number; link: number };
    }
  | { v: 1; t: 'search'; req: number; q: string; hits: SearchHit[]; more: boolean }
  /** A thread opened: the parent (null if it is gone), every reply in order, and the summary. */
  | {
      v: 1;
      t: 'thr';
      ch?: number;
      dm?: string;
      parent: number;
      root: ChatMsg | DmMsg | null;
      msgs: (ChatMsg | DmMsg)[];
      th?: ThreadSummary;
    }
  /** A thread got a reply (or lost its last one): its summary changed. */
  | { v: 1; t: 'thr.sum'; ch?: number; dm?: string; parent: number; th?: ThreadSummary }
  /** The threads this person follows (whole list; only to their own screens). */
  | { v: 1; t: 'threads'; items: ThreadItem[] }
  /** The activity feed (latest first), how many are unread, and the items that are new in this push. */
  | { v: 1; t: 'act'; items: ActItem[]; unread: number; fresh?: ActItem[] }
  /** This person's chat room sound settings (the whole list; only to their own screens). */
  | { v: 1; t: 'chat.notify'; items: RoomNotify[] }
  /** Reactions of one message changed (whole set again). `dm` is the other person, from the receiver's side. */
  | { v: 1; t: 'msg.rx'; ch?: number; dm?: string; id: number; rx: Reactions }
  /** A message's writer changed its text (`edited` = when). `dm` is the other person, from the receiver's side. */
  | { v: 1; t: 'msg.edited'; ch?: number; dm?: string; id: number; text: string; edited: number }
  /** My waiting messages (the whole list; only to my own screens). */
  | { v: 1; t: 'sched'; items: SchedItem[] }
  /** The pinned messages of one conversation (sent when it is opened and whenever a pin changes). */
  | { v: 1; t: 'pins'; ch?: number; dm?: string; pins: Pin[] }
  /** This person's saved messages and unread markers (only to their own screens). */
  | { v: 1; t: 'saved'; items: SavedItem[] }
  | { v: 1; t: 'reminds'; items: Reminder[] }
  | { v: 1; t: 'marks'; marks: UnreadMark[] }
  /** A message was deleted. */
  | { v: 1; t: 'msg.gone'; ch?: number; dm?: string; id: number }
  /** Furniture was placed or moved. */
  | { v: 1; t: 'decor'; decor: Decor }
  | { v: 1; t: 'decor.gone'; id: number }
  /** Who sits in a car now (all seats empty: nobody is in it any more). */
  | ({ v: 1; t: 'car.seats' } & CarState)
  /** A driven car has moved. */
  | { v: 1; t: 'car.at'; id: number; x: number; y: number; turn: number }
  /** The areas beside the house changed. */
  | { v: 1; t: 'areas'; areas: Area[]; gone: GoneArea[]; home: string }
  /** The answer to `area.look`. */
  | { v: 1; t: 'area.look'; id: number; decor: Decor[] }
  /** I am in this area now: its furniture, and where the people in it stand (others learn it from my zone). */
  | { v: 1; t: 'area.in'; id: number; decor: Decor[]; at: { sid: number; x: number; y: number; dir: Dir }[] }

  /** To the person who asked: how a `decor.delMany` or `decor.undo` went (ids as stored, so a screen can tell which). */
  | { v: 1; t: 'decor.result'; op: 'delMany' | 'undo'; done: number[]; skipped: number[] }
  /** Several pieces changed at once (a deleted room hides its furniture, undo brings it back). */
  | { v: 1; t: 'decor.batch'; decor: Decor[]; gone: number[] }
  /** The room builder: the whole layout again (it is small), with who changed it and how. */
  | {
      v: 1;
      t: 'layout';
      layout: Layout;
      by?: number;
      did?:
        | 'land'
        | 'room'
        | 'room.del'
        | 'room.undo'
        | 'corridor'
        | 'corridor.del'
        | 'door'
        | 'wall'
        | 'wall.del'
        | 'room.edit'
        | 'room.move'
        | 'land.del'
        | 'prefab'
        | 'own';
      room?: number;
    }
  /** The answer to `room.gone`: newest first. */
  | { v: 1; t: 'rooms.gone'; rooms: GoneRoom[] }
  /** Desks that have an owner or someone sitting: the whole list again whenever it changes. */
  | { v: 1; t: 'desks'; desks: Desk[] }
  /** A note was stuck on a desk (a private one goes only to its writer's tabs). */
  | { v: 1; t: 'desknote'; note: DeskNote }
  /** Notes were taken down, by id (a private one is told only to its writer's tabs). */
  | { v: 1; t: 'desknote.del'; ids: number[] }
  /** My own desk seat: its chair id (0 when I stand up); `out` names the owner who took it back from me. */
  | { v: 1; t: 'desk.me'; id: number; out?: string }
  /** A desk was given to me, or is offered to me (`offer`: answer accept or decline), by `by`. */
  | { v: 1; t: 'desk.given'; id: number; by: string; offer?: boolean }
  /** Someone knocks on your locked room. */
  | { v: 1; t: 'room.knock'; id: number; from: number; name: string }
  /** A knock was answered (or gave up): the owner's card for it goes away. */
  | { v: 1; t: 'room.knock.end'; id: number; from: number }
  /** The answer to my knock: allow (walk in within `ms`), deny ("ไว้ก่อน"), away (owner offline) or busy (focus mode). */
  | { v: 1; t: 'room.reply'; id: number; result: 'allow' | 'deny' | 'away' | 'busy'; name: string; ms?: number }
  /** The house refused my way into a locked room (I walked in without a pass): step back out. */
  | { v: 1; t: 'room.denied'; id: number }
  /** The house refused my way into this zone: the whisper room, locked by someone inside. Older clients ignore it. */
  | { v: 1; t: 'zone.denied'; zone: string }
  /** A room was given to me, or is offered to me (`offer`: answer accept or decline), by `by`. */
  | { v: 1; t: 'room.given'; id: number; by: string; offer?: boolean }
  /** Rooms I may walk into now (sent on connecting): id and milliseconds left. */
  | { v: 1; t: 'room.passes'; passes: { id: number; ms: number }[] }
  | { v: 1; t: 'event'; event: HouseEvent }
  | { v: 1; t: 'event.del'; id: number }
  | { v: 1; t: 'wb.stroke'; stroke: Stroke; sid: number }
  | { v: 1; t: 'wb.clear' }
  /** The music queue changed. `skip`: the id of a song dropped because it cannot be played outside YouTube. */
  | ({ v: 1; t: 'music'; skip?: number } & MusicView)
  /** People (uids) who listen to the house music now. */
  | { v: 1; t: 'music.who'; uids: string[] }
  | { v: 1; t: 'club.changed'; notice?: string }
  | { v: 1; t: 'tables'; tables: TableSummary[] }
  | { v: 1; t: 'file.del'; ids: string[] }
  | { v: 1; t: 'dg'; game: DrawGuessView }
  | { v: 1; t: 'dg.stroke'; stroke: Stroke }
  | { v: 1; t: 'dg.clear' }
  /** Who has the draw & guess board open without being in the game (to those who have it open), at most MAX_TABLE_WATCHERS. */
  | { v: 1; t: 'dg.watch'; watchers: { uid: string; name: string }[] }
  | { v: 1; t: 'dg.guess'; uid: string; name: string; text: string; ok: boolean }
  // sent only to the person whose guess was one letter off: the others do not see that guess
  | { v: 1; t: 'dg.close'; text: string }
  | { v: 1; t: 'mt'; meet: MeetView }
  /** The state of a built meeting room (a room placed from the ห้องประชุม ready-made room). Older clients ignore it. */
  | { v: 1; t: 'mt.room'; zone: string; meet: MeetView }
  | { v: 1; t: 'mt.stroke'; stroke: Stroke; zone?: string }
  | { v: 1; t: 'mt.wb.clear'; zone?: string }
  | { v: 1; t: 'mt.strokes'; strokes: Stroke[]; zone?: string }
  | { v: 1; t: 'mt.chat'; msg: MeetChat; zone?: string }
  /** A GitHub card: added, or replacing the card with the same id (and ref) in place. */
  | { v: 1; t: 'mt.chat.card'; msg: MeetChat; zone?: string }
  /** The GitHub feed of a room: what the room shows (cfg, for everyone to read), and this person's level. */
  | {
      v: 1;
      t: 'mt.feed';
      zone?: string;
      on: boolean;
      cfg: FeedConfig;
      level: FeedLevel;
      admin: boolean;
      member?: boolean;
    }
  | { v: 1; t: 'gh.state'; state: GhState }
  | { v: 1; t: 'lv.state'; state: LvState }
  /** `undo`: leave that has begun and whose cancelling waits for this person (ADR 0056). */
  | { v: 1; t: 'lv.badge'; on: boolean; wait: number; news: number; undo?: number }
  | { v: 1; t: 'lv.notices'; items: LvNotice[]; unread: number }
  | { v: 1; t: 'lv.card'; msg: ChatMsg }
  | { v: 1; t: 'lv.away'; from: string; to: string; rows: LvAway[] }
  | { v: 1; t: 'lv.csv'; name: string; text: string }
  | ({ v: 1; t: 'lv.req' } & LvDetail)
  | { v: 1; t: 'lv.people'; rows: LvPerson[] }
  /** The first rows of a CSV, one value per column in `LV_CSV_COLS` order, for the preview. */
  | { v: 1; t: 'lv.csvpeek'; period: number; type?: number; uid?: string; rows: string[][] }
  | { v: 1; t: 'gh.card'; msg: ChatMsg }
  | { v: 1; t: 'gh.meet'; meet: GhMeet }
  | { v: 1; t: 'feed.notice'; zone: string; ref: string; title: string; url?: string }
  /** A page of the meeting chat, oldest first. `more`: older ones exist; `older`: this page goes before what you have. */
  | { v: 1; t: 'mt.transcript'; token?: string; msgs: MeetChat[]; more?: boolean; older?: boolean; zone?: string }
  | { v: 1; t: 'mt.speech'; msg: MeetChat; zone?: string }
  | { v: 1; t: 'mt.chats'; msgs: MeetChat[]; more?: boolean; older?: boolean; zone?: string }
  /** Someone knocks on the locked meeting room (sent to the people inside). `zone` names a built meeting room. */
  | { v: 1; t: 'mt.knock'; from: number; name: string; zone?: string }
  /** That knock was answered, or the knocker gave up or left: its card goes away. */
  | { v: 1; t: 'mt.knock.end'; from: number; zone?: string }
  /**
   * The answer to my knock on the meeting room, from `name` ('' when not known): allow (walk in within `ms`), deny
   * ("ไว้ก่อน") or busy (everyone inside is in focus mode).
   */
  | { v: 1; t: 'mt.reply'; result: 'allow' | 'deny' | 'busy'; name: string; ms?: number; zone?: string }
  /** I may walk into the locked meeting room for `ms` more (sent on connecting: I was inside when I dropped out). */
  | { v: 1; t: 'mt.pass'; ms: number; zone?: string }
  /** The house refused my way into the locked meeting room: step back out. */
  | { v: 1; t: 'mt.denied'; zone?: string }
  /** The boards this person can send action items to. */
  | { v: 1; t: 'mt.targets'; boards: MeetTarget[]; zone?: string }
  /** Where sent action items are, only for the boards this person is a member of. */
  | { v: 1; t: 'mt.links'; links: MeetLink[]; zone?: string }
  /** A linked card moved, was renamed or went away: ask `mt.links` again. */
  | { v: 1; t: 'mt.links.stale' }
  /** Something about this room's plans for the task board changed: ask `POST …/meet-plan` again (ADR 0051). */
  | { v: 1; t: 'mt.plan'; zone?: string }
  | { v: 1; t: 'role'; uid: string; role: Role }
  /** The name, shared finish or festival changed. */
  | { v: 1; t: 'house'; house: HouseInfo }
  /** The house's role definitions changed (made, edited, deleted): the whole list. */
  | { v: 1; t: 'roledefs'; roles: RoleDef[] }
  /** The roles a member holds changed: the ids they hold now. */
  | { v: 1; t: 'mroles'; uid: string; roles: string[] }
  | { v: 1; t: 'journal'; journal: HouseJournal; notice?: 'sent' | 'received' }
  | { v: 1; t: 'journal.pin'; uid: string; badge: HouseBadge | null }
  /** Something happened to a chip loan this person is part of (ADR 0020). Older clients ignore it. */
  | ({ v: 1; t: 'loan' } & LoanNotice)
  /** My chips changed: ask for the balance. Older clients ignore it and ask every half minute. */
  | { v: 1; t: 'chips' }
  /** A member left and erased their messages, notes, events and replies. */
  | { v: 1; t: 'purge'; uid: string }
  | { v: 1; t: 'kicked' }
  /** This device was refused: the account is inside from another device (the socket closes with CLOSE_BUSY). */
  /** `by: 'tab'` when it is only another tab of the same device (also on `displaced`). */
  | { v: 1; t: 'busy'; by?: 'tab' }
  /** The account moved to another device: this one is let go (the socket closes with CLOSE_DISPLACED). */
  | { v: 1; t: 'displaced'; by?: 'tab' }
  | { v: 1; t: 'deleted' }
  | { v: 1; t: 'error'; code: string; reason?: string };

/** One line of the table-only chat: kept by the table (last 100), never goes to the house chat. */
export interface TableChat {
  id: number;
  at: number;
  uid: string;
  name: string;
  text: string;
}

/** Table → client, for every game. `view` is the game module's view for this connection. */
export type TableServerMsg<V = unknown> =
  | { v: 1; t: 'welcome'; you: string; bin?: true }
  /** The house removed this table (or the whole house). The socket closes next. */
  | { v: 1; t: 'closed' }
  | { v: 1; t: 'state'; view: V }
  | { v: 1; t: 'say'; seat: number; text: string }
  /** A new line of the table chat (only people connected to this table get it). */
  | { v: 1; t: 'chat'; msg: TableChat }
  /** The table chat so far, oldest first, sent to whoever connects. */
  | { v: 1; t: 'chats'; msgs: TableChat[] }
  | { v: 1; t: 'throw'; from: number; seat: number; item: ThrowItem }
  /** A seated person started the game over (board and win counts cleared, everyone kept their seat). */
  | { v: 1; t: 'restarted'; name: string }
  /**
   * The open "start over" request of this table, or `null` once there is none. `ended` says why a request was
   * dropped (the people involved show it as a toast); a request that went through is followed by `restarted`.
   */
  | { v: 1; t: 'resetreq'; req: ResetRequest | null; ended?: { reason: ResetEnd; name: string } }
  | { v: 1; t: 'error'; code: string; message: string };

// ---- HTTP API shapes ----
/** Only ids are recorded. Keep free text, credentials and role definitions out of the log. */
export type HouseChange = {
  actor: string;
} & (
  | { action: 'role.create' | 'role.update' | 'role.delete'; role: string }
  | { action: 'role.grant' | 'role.revoke'; role: string; target: string }
  | { action: 'role.clear' | 'member.kick' | 'house.transfer'; target: string }
  | { action: 'house.rename' }
);
export type AuditEntry = {
  id: number;
  at: number;
  action: HouseChange['action'];
  actor: string;
  target: string | null;
  role: string | null;
};

export interface Me {
  uid: string;
  name: string;
  look: Look;
  /** Signed in with this provider (LINE, Google, …); absent for guests. */
  provider?: SignInProvider | undefined;
}
/**
 * Google Analytics settings that `GET` and `POST /api/me` add when the site has a Measurement ID (ADR 0029). `user` is
 * a keyed hash of the member id, never the id itself; absent without a session.
 */
export interface AnalyticsConfig {
  id: string;
  user?: string;
}
export interface HouseView extends HouseInfo {
  role: Role;
  members: Member[];
  /** The first house's map version (older servers leave it out: 'v1'). */
  map?: MapVersion;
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
export * from './desk';
export * from './door-aim';
export * from './owned-door';

export interface MeetTarget {
  id: number;
  name: string;
  lists: { id: number; name: string }[];
  members: { uid: string; name: string }[];
}

export interface MeetLink {
  /** The action item. */
  item: number;
  board: number;
  card: number;
  boardName: string;
  /** Empty when the card (or its list) is in the board's archive. */
  listName: string;
}

/** Visitors never receive a house snapshot. Handles identify sockets only within a live visit. */
export type VisitTarget = EventTargetRef;
export interface Visitor {
  cam: boolean;
  share: boolean;
  sid: number;
  name: string;
  host: boolean;
  waiting: boolean;
}
export type VisitMessage =
  | {
      t: 'visit';
      code: string;
      now?: number;
      until: number;
      target: VisitTarget;
      sid: number;
      host: boolean;
      waiting: boolean;
      people: Visitor[];
    }
  | { t: 'text'; from: number; name: string; text: string }
  | { t: 'rtc'; from: number; data: RtcSignal }
  | { t: 'error'; text: string };
