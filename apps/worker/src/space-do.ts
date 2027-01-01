import { DurableObject } from 'cloudflare:workers';
import {
  cryptoRng,
  DG_MAX_STROKES,
  type DrawGuessState,
  defaultTableName,
  dgDeadline,
  dgGuess,
  dgInitial,
  dgJoin,
  dgLeave,
  dgSkip,
  dgStart,
  dgStop,
  dgTick,
  dgView,
  GAMES,
  gameById,
  tableIdsOf,
} from '@tangwong/games';
import {
  cardPerson,
  dayKey,
  MAX_WB_STROKES,
  MEET_CHAT_PAGE,
  MEET_ZONE,
  type MeetAction,
  type MeetCard,
  type MeetChat,
  type MeetLock,
  type MeetPerson,
  type MeetState,
  type MeetView,
  meetApply,
  meetRestore,
  thaiDay as meetThaiDay,
  meetView,
} from '@tangwong/meeting';
import {
  type ActItem,
  type ActivityContext,
  type Anchor,
  AREA_SAFE_MS,
  type AuditEntry,
  applyLife,
  applyOffice,
  applySocial,
  areaOfZone,
  areaZone,
  badgeProgress,
  bagBuy,
  bagEquip,
  bagUse,
  boardSetGame,
  CAR_REACH_HOUSE,
  CAR_STEP_MAX,
  type CallWhat,
  type CarState,
  type Channel,
  type ChatMsg,
  type Check,
  CLOSE_BUSY,
  CLOSE_DISPLACED,
  CLOSE_SIGNED_OUT,
  type ClubAction,
  type ClubEvent,
  type ClubView,
  CO_OWNER_ROLE_ID,
  type Corridor,
  callKey,
  callText,
  callWaits,
  canDelegateRole,
  canGrant,
  carOfZone,
  carSeats,
  checkLand,
  checkLandPaint,
  cleanBag,
  DECOR_UNDO_MS,
  DEFAULT_LOOK,
  DESK_MAX_ITEMS,
  DESK_NOTE_MAX,
  DESK_NOTES_PER_PERSON,
  DESK_NOTES_PRIVATE,
  DESK_NOTES_PUBLIC,
  DESK_OFFLINE_MS,
  DESK_TOP,
  DEVICE_ID_RE,
  type Decor,
  type Desk,
  type DeskNote,
  type DeskPiece,
  type DmMsg,
  type DmSummary,
  defaultPrefabDoors,
  deskPlace,
  deskSurface,
  deskTable,
  deskTableInFront,
  deskTopWidth,
  dndActive,
  dndClamp,
  doorsIntoOwned,
  type Emote,
  emptyMusic,
  eraseLife,
  eraseOffice,
  eraseSocial,
  extractLinks,
  FIGHT_GAP_SLACK_MS,
  FIGHT_GUARD_MS,
  FIGHT_GUARD_REST_MS,
  FIGHT_HP,
  FIGHT_ITEMS,
  FIGHT_RELOAD_MS,
  FIGHT_SHOP_DECOR,
  FIGHT_STALL_REACH,
  type FightBag,
  type FightItemId,
  type FightPlace,
  type FightState,
  type FileItem,
  FUSED_RECT,
  facingOf,
  fightPaused,
  fightPrice,
  fightReach,
  fightView,
  freshBag,
  freshFight,
  fromFront,
  GAME_LABELS,
  GH_CARDS_KEPT,
  GH_HOUSE_MAX,
  GH_ROOM_MAX,
  type GhAction,
  type GhMeet,
  type GhRoomFeed,
  type GhState,
  type GoneRoom,
  HELPER_ROLE_ID,
  HIST_PAGE,
  HOUSE_RECT,
  type HouseBadge,
  type HouseChange,
  type HouseEvent,
  type HouseFight,
  type HouseInfo,
  type HouseJournal,
  type HouseTheme,
  type HouseView,
  heldItem,
  hitDamage,
  houseDay,
  INVITE_GAP_MS,
  INVITE_TTL_MS,
  initialLife,
  initialOffice,
  initialSocial,
  isDeskItem,
  isDown,
  isFcmEndpoint,
  isOfficeChair,
  isPrivateZone,
  isRoomZone,
  isSafe,
  itemSolids,
  type JournalAction,
  KNOCK_STALE_MS,
  KNOCK_WAIT_MS,
  type Layout,
  type LayoutReason,
  LEGACY_BY,
  type LEGACY_ROLES,
  type LifeState,
  type LinkType,
  LOAN_OFFER_MS,
  type LoanNotice,
  type Look,
  LookSchema,
  type LvFile,
  type LvStatus,
  loanText,
  MAX_CHANNELS,
  MAX_DECOR,
  MAX_GROUP,
  MAX_GROUP_MEMBERS,
  MAX_GROUPS,
  MAX_GROUPS_PER_MEMBER,
  MAX_MOVE_BATCH,
  MAX_OPEN_PER_MEMBER,
  MAX_PINS,
  MAX_REACTIONS,
  MAX_ROLES,
  MAX_ROOMS,
  MAX_SAVED,
  MAX_SPACE_MESSAGE_BYTES,
  MAX_TABLE_WATCHERS,
  type ManualDoor,
  type MapVersion,
  MENTION_HERE,
  type Member,
  MIN_GROUP_MEMBERS,
  type MusicCtx,
  type MusicState,
  type MusicTrack,
  musicAdd,
  musicAddMany,
  musicAuto,
  musicBad,
  musicDur,
  musicEnded,
  musicMove,
  musicNext,
  musicOverrunAt,
  musicPrev,
  musicRebase,
  musicRemove,
  musicRepeat,
  musicSeek,
  musicSetPlaying,
  musicShuffle,
  musicWantsMore,
  type NetReport,
  NOTE_COMMENTS_MAX,
  NOTE_PINS,
  NOTIFY_MAX_MS,
  NOTIFY_MAX_ROOMS,
  type Note,
  type NoteComment,
  type NotifyMode,
  newRoleId,
  nextSocialAlarm,
  notifyNow,
  type OfficeState,
  OP_EMOTE,
  OP_PEN,
  OP_THROW,
  type OpenRoom,
  officeChairFace,
  onDeskTop,
  opensIntoOwned,
  overlaps,
  PASS_MS,
  PEN_STAY_POINTS,
  PERMS,
  type PeerInfo,
  type PenFrame,
  type Perm,
  type Pin,
  type Plan,
  type Plot,
  POKE_GAP_MS,
  PUSH_MAX_PER_HOUSE,
  PUSH_MAX_PER_PERSON,
  PUSH_MUTE,
  type PushPayload,
  parseMessage,
  permsOf,
  planById,
  planFuse,
  planRoom,
  plusBuilt,
  prefabById,
  prefabPieces,
  prefabPiecesFor,
  prefabRect,
  prefabWalls,
  prepareSocialViews,
  type QuotedMsg,
  REMIND_MAX_AHEAD_MS,
  REMIND_MAX_PENDING,
  type Reactions,
  type Reminder,
  type ReplanReport,
  type ReplanRestoreResult,
  type ReplanResult,
  type Role,
  type RoleDef,
  type RoleInput,
  type Room,
  type RoomNotify,
  recordJournal,
  ridersOf,
  roleOfMention,
  roomChanged,
  roomHolding,
  roomZone,
  type SavedItem,
  SCHED_MAX_AHEAD_MS,
  SCHED_MAX_PENDING,
  type SchedItem,
  type SearchHit,
  SFU_FRAME,
  type SharedFile,
  type SocialState,
  type SpaceClientMsg,
  SpaceClientSchema,
  type SpaceServerMsg,
  type StandupPreview,
  type StandupReviewRequest,
  type Starter,
  type Stroke,
  selectSlot,
  settleFight,
  sharedRects,
  sharedWall,
  shiftPlan,
  spawnOf,
  starterPlan,
  TAB_ID_RE,
  TALK_GAP_MS,
  type TableAccess,
  type TableConf,
  type TableReport,
  type TableSummary,
  type TalkGroup,
  type TeamConnect,
  type TeamConnector,
  type TeamRequest,
  type ThreadItem,
  type ThreadSummary,
  type ThrowItem,
  TILE,
  type TileRect,
  TK_HOUSE_QUOTA,
  tableAdmits,
  tableSize,
  takeHit,
  tickSocial,
  turnOffset,
  UNDO_MS,
  type UnreadMark,
  underSeedMoves,
  viewLife,
  viewOffice,
  viewSocial,
  type WallSeg,
  wallsOfRoom,
  withoutOrphanDoors,
  workZones,
} from '@tangwong/protocol';
import type { MeetPlan, MeetPlanError, MeetPlanInfo, MeetPlanRequest } from '@tangwong/protocol/meet-plan';
import { addArea, areaDecor, areaDecorMessage, dropArea, goneAreas, listAreas, renameArea, restoreArea } from './areas';
import { clubAct, clubView, expireClub, nextClubWake } from './game-club';
import '@tangwong/protocol/pack-sizes';
import { activeFestival, type FestivalMode, type FestivalState } from '@tangwong/protocol/festival';
import type { PlanDecision, SubscriptionRequest } from '@tangwong/protocol/plans';
import {
  branchWanted,
  DEFAULT_FEED,
  type FeedCard,
  type FeedConfig,
  FeedConfigSchema,
  type FeedHit,
  type FeedLevel,
  feedFailure,
  feedForLevel,
  feedWanted,
  mergeCard,
} from '@tangwong/protocol/team';
import * as v from 'valibot';
import { officeFrames, voteIndex } from './activity-rust';
import { attachmentPage } from './attachment-page';
import { endsLogin, sign } from './auth';
import { BANGKOK, nextDaily } from './bangkok';
import { openTo, type TeamScope, teamRooms, trelloRooms } from './calendar-team';
import { eventDates, linePayload, nextLineCount } from './events-rust';
import { fcmOn, sendFcm } from './fcm';
import { furnitureLinks, restoreSpots } from './furniture-rust';
import {
  auditDeadline,
  dailyVisitors,
  eraseHouseHistory,
  expireAudit,
  recentChanges,
  recordChange,
  recordVisit,
} from './house-audit';
import { HouseCalendar } from './house-calendar';
import { EVENT_COLUMNS, type EventRow, insertSeries, leaveEvents, readEvent, reply } from './house-events';
import { type HouseDraft, HouseMail } from './house-mail';
import { directory, mailOffice, syncFileUsage, tableStub, wipeHouseParts } from './house-wipe';
import { setKv } from './kv';
import { nextLaterDue } from './later';
import {
  checkCorridor,
  checkedWalls,
  checkLandDel,
  checkPlan,
  checkPrefab,
  checkRoom,
  checkRoomEdit,
  checkRoomMove,
  deskTables,
  doorsGoingWith,
  groupDecor,
  looseDeskChair,
  orphanDoors,
  planLand,
  reclaimPlots,
  tilesNotCovered,
  toggleDoor,
} from './layout-rust';
import { LeaveForms, type LeaveMsg } from './leave';
import type { NewLeaveFile } from './leave-files';
import { lineBotEnabled, linePush, whenText } from './line';
import { MeetPlans } from './meet-plan';
import { meetingMembers, workerMeeting } from './meeting-rust';
import {
  type ClipHeader,
  chargeSpeech,
  expireSpeech,
  SPEECH_TTL,
  type SpeechBudget,
  speechAvailable,
  speechDeadline,
  TEXT_AS_BYTES,
  transcribeClip,
} from './meeting-speech';
import { type Counters, HISTORY_DAYS, monitoring, thaiDay } from './metrics';
import { workInbox } from './my-work';
import { workerBooking } from './office-rust';
import { emptyMeetings, inTheOpen, nextStale, presenceCounts, staleTabs } from './presence-rust';
import { ITEM_PAGE, pollIndex } from './projections-rust';
import {
  type BatchRow,
  batchDue,
  batchMessage,
  batchText,
  batchWake,
  CALL_AGAIN_MS,
  CALL_KEEP_MS,
  CALL_PER_HOUR,
  CALL_WAITING_MAX,
  hostOf,
  PUSH_GAP_MS,
  PUSH_PER_RUN,
  PUSH_TTL_CALL_S,
  previewOf,
  pushBit,
  pushCategory,
  pushConfigured,
  pushEndpointOk,
  pushGone,
  sendPush,
  vapid,
} from './push';
import { remainingTracks, voteCounts } from './selection-rust';
import { SfuRooms, type SfuState } from './sfu';
import { acceptFrame, givesWay, MemberLimiter, SIGNAL_PER_SECOND, type SocketCounters } from './space-rate';
import {
  DEFAULT_TABLES,
  type DecorRow,
  mapOfKv,
  migrateHouse,
  moveFused,
  movePieces,
  moveUnderHouse,
  seedGameSpots,
  seedHouseFurniture,
} from './space-schema';
import {
  admitMove,
  BATCH_FORWARD,
  BATCH_REFRESH,
  containsFoot,
  containsRect,
  containsTile,
  intersection,
  planAudience,
  planRelays,
  REFRESH,
  relayFlags,
  seesShare,
} from './spatial';
import { contains } from './sql-text';
import type { Selection } from './standup-ai';
import { standupFollowup } from './standup-followup';
import { assistDraft, meetingDraft, reviewEvidence, standupDraft } from './standup-report';
import { postStandup, slackRoute } from './standup-slack';
import {
  cancelOwnerRequest,
  enrollHouse,
  expireSubscription,
  houseLimits,
  memberCount,
  SpeechMeter,
  subscription,
  subscriptionDeadline,
} from './subscriptions';
import { type BoardFormat, type BoardImport, exportBoard, importBoard } from './task-io';
import { TaskBoards, type TaskMsg } from './tasks';
import {
  type ConnectReply,
  connectable,
  describeConnections,
  githubBindings,
  githubFeedAvailable,
  githubInstallUrl,
  grantsRepo,
  hookZones,
  mayConnect,
  stageGithub,
  stageTrello,
  stillGranted,
  teamConfiguration,
  teamConnect,
} from './team-connect';
import { roomTools } from './team-entitlements';
import { type TeamRoute, teamStamps } from './team-integrations';
import { executiveOverview, projectOverview } from './team-overview';
import {
  invalidateTeam,
  oldBoards,
  refreshSource,
  shareSlots,
  stageShortcut,
  type TeamHost,
  type TeamReply,
  teamRequest,
} from './team-service';
import { forgetProjects, pendingSources, readProject, teamWake } from './team-store';
import {
  addSpan,
  addTally,
  addUsage,
  eraseUsage,
  FEATURES,
  houseTotals,
  netValues,
  personIn,
  personTime,
  pruneUsage,
  readUsage,
  sumUsage,
  type Tally,
  thaiMidnight,
  USAGE_FLUSH_MS,
  type UsageSpan,
} from './usage';
import { Visits, visitTableAllowed } from './visits';
import { wasm } from './wasm';
import { mayWhisper, WHISPER, type WhisperList, whisperList } from './whisper';
import { wipeStorage } from './wipe';
import {
  decodeEmote,
  decodeMove,
  decodeThrow,
  encodeEmoteRelay,
  encodeMoveBatch,
  encodePenRelay,
  encodeRelay,
  encodeThrowRelay,
  forwardPen,
  penJSON,
} from './wire';
import { dailyItems, eraseWork, expireWork, releaseWork, runWork, workDeadline } from './work-store';
import { DOWN, searchEnabled, searchVideos } from './youtube';

/** Points of lines that stay a person gets back each second (see spendStay). */
const STAY_REFILL = 250;

interface Peer extends PeerInfo, SocketCounters {
  /** This socket asked for the leave view and hears about changes (ADR 0043). */
  lv?: boolean;
  /** This socket shows the calendar and has not heard of a change since (ADR 0057). */
  cal?: boolean;
  /** Task boards this socket has open, and the card whose detail it shows (ADR 0038). */
  tkb?: number[];
  tkc?: number;
  /** The device this socket came from (a random id kept in the browser's localStorage); an old client has none. */
  dev?: string;
  /** The login this socket was opened with (see signOut); a socket from before it was kept has none. */
  login?: string;
  speechMutedAt?: number;
  /** The car I sit in and my seat there (0 drives); `at` is where I have driven it, until it halts. */
  car?: { id: number; seat: number; at?: { x: number; y: number; turn: number } };
  /** The area I am in (ADR 0053); absent = the house. */
  area?: number;
  /** When I last crossed: the safe moment that gave me ends if I throw a punch. */
  crossedSafeAt?: number;
  sfu?: SfuState;
  moveBatch?: boolean;
  /** The talk group this socket joined (kept here so a woken house can rebuild its groups). */
  grp?: number;
  /** The private talk this socket is asking for, until answered or hung up (`pushed`: their devices were told). */
  calling?: { sid: number; uid: string; pushed: boolean };
  lastMove: number;
  moveTimes?: number[];
  /** This socket understands binary pen frames (the client said so when it connected): it gets them instead of JSON. */
  bin?: boolean;
  /** Sharers only: false when other people may not draw on this share (a missing value means they may). */
  penOpen?: boolean;
  /** Sharers only: the pen's ink is drawn on the shared picture itself (this tab), so viewers need not redraw it. */
  penFull?: boolean;
  /** The desk (chair id) this socket sits at, and whether its state has shown the character seated yet. */
  desk?: number;
  deskSeated?: boolean;
  /** The status this person picked (`status` shows "work" while they sit at a desk). */
  base?: PeerInfo['status'];
  /** The client sets "work" itself at a desk (see `effectiveStatus`). */
  ownStatus?: boolean;
  /** This socket listens to the house music. */
  listen?: boolean;
  /** When this socket began listening (server ms), while it does. */
  listenAt?: number;
  /** This tab has the draw & guess board open. */
  dgLook?: boolean;
  /** The browser tab's id (new clients): a new socket of the same person and tab replaces this one. */
  tab?: string;
  /** The last time this socket sent anything (clients that ping and then go silent are dropped, see sweepStale). */
  seen?: number;
  /**
   * Usage (ADR 0028): this socket's zone and media time is counted up to here; its last traffic report; and what it has
   * counted that is not written yet.
   */
  ua?: number;
  netAt?: number;
  use?: Tally;
  /** Fight mode: my switch is on; the way I face from my last step; my power; when I last hit. */
  fon?: boolean;
  face?: number;
  fs?: FightState;
  hitAt?: number;
  /** What I hold (an item id, left out for bare hands); the end of my last guard (it may be ahead); shots in the gun; when it is loaded again. */
  fitem?: string;
  /** Worn gear (h helmet, s shield) and when the running shoes run out. */
  fgear?: string;
  ffast?: number;
  fgUntil?: number;
  fmag?: number;
  freload?: number;
}
interface FightPurchase {
  key: string;
  receipt: string;
  item: FightItemId;
  amount: number;
}
/** A round's players, kept until it ends so their game time can be written (usage, ADR 0028). */
interface UsageRound {
  game: string;
  at: number;
  uids: string[];
}
/** The longest a round counts for, in case its end was never reported. */
const ROUND_MAX_MS = 3 * 3_600_000;

export const MAX_PEERS = 50;
/** How soon the house looks again at a silent socket that is past its time but not replaced by another (see nextStale). */
const SWEEP_MS = 30_000;
/** How soon after a change on the task boards their due dates are looked at again, at the latest (see boardsChanged). */
const BOARD_LOOK_MS = 30_000;
/** A person's only socket that went silent is let go after this long (see sweepStale). */
export const LONE_STALE_MS = 15 * 60_000;
/** While the house music plays to somebody, where the song is gets saved this often (see musicCheckpoint). */
export const MUSIC_SAVE_MS = 30_000;
/** "Add similar songs": how many it adds at a time, how many played songs it remembers, and who it says added them. */
/** A listener is a newcomer for this long after pressing listen (see musicNewcomerReport). */
const MUSIC_NEWCOMER_MS = 8000;
const MUSIC_AUTO_BATCH = 5;
const MUSIC_AUTO_RECENT = 60;
const MUSIC_AUTO_UID = 'auto';
const MUSIC_AUTO_NAME = 'เพลงที่คล้ายกัน';
interface Group {
  id: number;
  /** Who joined (sids, in order of joining) and who was asked and has not answered. */
  members: number[];
  invited: number[];
  /** The house was told about it (two or more members). */
  shown: boolean;
}

export { admitMove, canHear, INTEREST_RADIUS, NEAR_RADIUS, seesShare } from './spatial';
/** People inside a private zone hear (and near-chat with) only each other: the whisper room and the meeting room. */
export const PRIVATE_ZONES = new Set([WHISPER, MEET_ZONE]);
// built rooms (zone ids rm<id>) are private too: see isPrivateZone in the protocol
/** The house sends the table list at most this often while tables keep reporting (the latest one wins). */
const TABLES_GAP_MS = 250;
const KEEP_NOTES = 60;
const NOTE_COLUMNS = 'id, uid, name, text, color, at, pics, pinned';
type NoteRow = Omit<Note, 'pics' | 'pinned' | 'hearts' | 'comments'> & { pics: string; pinned: number };
/** A stored note as the clients see it: the optional fields appear only when they have something to say. */
function toNote(r: NoteRow): Note {
  const { pics, pinned, ...note } = r;
  let ids: string[] = [];
  try {
    const parsed: unknown = pics ? JSON.parse(pics) : [];
    if (Array.isArray(parsed)) ids = parsed.filter((x): x is string => typeof x === 'string');
  } catch {
    // an unreadable list is shown as no pictures
  }
  return { ...note, ...(ids.length ? { pics: ids } : {}), ...(pinned ? { pinned: true } : {}) };
}
const NOTE_COMMENTS_PER_MINUTE = 8;
type CommentRow = {
  id: number;
  note: number;
  uid: string;
  name: string;
  text: string;
  at: number;
  reply: number;
  gone: number;
  pic: string;
};
function toComment(r: CommentRow): NoteComment {
  return {
    id: r.id,
    note: r.note,
    uid: r.gone ? '' : r.uid,
    name: r.gone ? '' : r.name,
    text: r.gone ? '' : r.text,
    at: r.at,
    ...(r.reply ? { replyTo: r.reply } : {}),
    ...(r.gone ? { gone: true } : {}),
    ...(r.pic && !r.gone ? { pic: r.pic } : {}),
  };
}
const KEEP_STROKES = 800;
const MAX_EVENTS = 30;
/** An event may still be put down this long after it began, and counts until then. */
const EVENT_LATE_MS = 3_600_000;
/** How many new events of one person the house announces (push and LINE) in ten minutes. */
const EVENT_NEWS = 5;
const EVENT_NEWS_MS = 600_000;
/** LINE counts the bot's messages for the whole site: what one house may send a day, new events and reminders together. */
const LINE_NEWS_PER_DAY = 20;
const LINE_PER_DAY = 40;
/** One person can ask another into their group three times in this long. */
const GROUP_ASK_MS = 20_000;
/** Threads that may ring one person in one batch window. More of them count as mentions of their writer in the room. */
const THREAD_PUSHES = 5;
const EVENT_HORIZON_MS = 60 * 86_400_000;

type SetCloseError = 'set_playing' | 'set_restricted';
type OpenSet = { item: string; tbl: string };

/** What the house shows for a table nobody has opened yet: the game's own empty table. */
function emptyReport(c: TableConf): TableReport | null {
  const g = gameById(c.game);
  if (!g) return null;
  const s = g.setup(g.rules.defaults);
  const st = g.status(s);
  return {
    table: c.table,
    game: g.id,
    phase: st.phase,
    live: false,
    round: 0,
    players: [],
    seats: g.seats(s).length,
    rules: st.rules,
    next: null,
  };
}
/** Phases in which tables reported before `live` existed were between rounds. */
const OLD_IDLE_PHASES = ['waiting', 'settled', 'handover', 'matchover'];

type Position = Pick<PeerInfo, 'x' | 'y'>;
const movementOf = ({ sid, x, y, dir, moveBatch, area }: Peer) => ({ sid, x, y, dir, batch: moveBatch, area });
/** Interfaces have no index signature; SqlStorage rows need one. */
type Plain<T> = { [K in keyof T]: T[K] };
export type HouseAccess = { files?: boolean; permission?: Perm; appearance?: boolean; links?: boolean };
type EntryProfile = { uid: string; name: string; look: Look };
type FileTarget = { ch?: number; parent?: number };
const isPicture = (f: { type: string }) => f.type.startsWith('image/');
/** What a push says about a shared file or picture. */
const fileSaid = (f: { type: string }) => (isPicture(f) ? 'ส่งรูป' : 'ส่งไฟล์');
type MemberRow = {
  uid: string;
  name: string;
  look: string;
  role: Role;
  joined: number;
  banned: number;
  decor: number;
  roles: string;
};
/** A browser a member asked this house to notify (Web Push, ADR 0019). */
type PushSubRow = {
  id: number;
  uid: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  vapid: string;
  muted: number;
  at: number;
};
type AreaChangeMsg = Extract<SpaceClientMsg, { t: 'area.add' | 'area.edit' | 'area.del' | 'area.restore' }>;
type AreaDecorMsg = Extract<SpaceClientMsg, { t: `decor.${string}` }>;
/**
 * The server does not know the catalog, so lighting is open to every member (a lamp is a shared switch). Turning,
 * mirroring and resizing change the place, and stay with whoever may furnish it.
 */
const onlySwitches = (m: Extract<SpaceClientMsg, { t: 'decor.set' }>) =>
  [m.turn, m.flip, m.layer, m.w, m.h].every((x) => x === undefined);
/** The stored number of a layer: 1 in front, -1 behind, 0 by the base line. */
const layerNum = (l: 'front' | 'back' | 'auto'): number => (l === 'front' ? 1 : l === 'back' ? -1 : 0);
/** Only non-default fields go on the wire, so old clients and small messages stay as they were. */
const toDecor = (r: DecorRow): Decor => ({
  id: r.id,
  item: r.item,
  x: r.x,
  y: r.y,
  ...(r.turn ? { turn: r.turn } : {}),
  ...(r.flip ? { flip: true } : {}),
  ...(r.on_ ? { on: true } : {}),
  ...(r.w ? { w: r.w } : {}),
  ...(r.h ? { h: r.h } : {}),
  ...(r.desk ? { desk: r.desk } : {}),
  ...(r.tbl ? { table: r.tbl } : {}),
  ...(r.layer ? { layer: r.layer > 0 ? ('front' as const) : ('back' as const) } : {}),
  by: r.by,
  at: r.at,
});
type ChatRow = Omit<ChatMsg, 'file' | 'ch' | 'rx' | 'parent' | 'also' | 'th' | 'to' | 'gh' | 'lv'> & {
  file: string | null;
  ch?: number;
  parent?: number | null;
  also?: number;
};
type DmRow = {
  id: number;
  a: string;
  b: string;
  uid: string;
  text: string;
  at: number;
  parent?: number | null;
  also?: number;
  file?: string | null;
};
const toDm = (r: DmRow): DmMsg => ({
  id: r.id,
  uid: r.uid,
  to: r.uid === r.a ? r.b : r.a,
  text: r.text,
  at: r.at,
  ...(r.file ? { file: JSON.parse(r.file) as SharedFile } : {}),
  ...(r.parent ? { parent: r.parent, ...(r.also ? { also: true } : {}) } : {}),
});
/** A message belongs in the main list unless it is a reply that was not also sent to the room. */
const MAIN = '(parent IS NULL OR also = 1)';
const MENTION = /<@([A-Za-z0-9_]{1,64})>/g;
/** How much of their activity feed (mentions, replies, reactions, reminders) a person sees. */
const ACTIVITY_SHOWN = 100;
/** The pair key of a private conversation: the smaller uid first. */
const pairOf = (x: string, y: string): [string, string] => (x < y ? [x, y] : [y, x]);
type ChannelRow = Omit<Channel, 'members' | 'open' | 'about' | 'group'> & {
  members: string;
  open: number;
  about: string;
  grp: number;
};
const toChannel = (c: ChannelRow): Channel => {
  const { open, about, grp, ...rest } = c;
  return {
    ...rest,
    members: JSON.parse(c.members) as string[],
    ...(open ? { open: true as const } : {}),
    ...(grp ? { group: true as const } : {}),
    ...(about ? { about } : {}),
  };
};
type ActivityStates = { office: OfficeState; life: LifeState; social: SocialState };
type ActivityKey = keyof ActivityStates;
type MeetMsg = Extract<SpaceClientMsg, { t: `mt.${string}` }>;
const isMeetMsg = (m: SpaceClientMsg): m is MeetMsg => m.t.startsWith('mt.');
type MusicMsg = Extract<SpaceClientMsg, { t: `music.${string}` }>;
const isTaskMsg = (m: SpaceClientMsg): m is TaskMsg => m.t.startsWith('tk.');
/** Board messages that only look something up. Any other one may change who has to hear of a due card (`boardsChanged`). */
const BOARD_READS: ReadonlySet<string> = new Set<TaskMsg['t']>([
  'tk.boards',
  'tk.open',
  'tk.close',
  'tk.card.open',
  'tk.card.close',
  'tk.archive',
  'tk.search',
  'tk.activity',
  'tk.items.mine',
  'tk.notices',
  'tk.notice.read',
]);
const isLeaveMsg = (m: SpaceClientMsg): m is LeaveMsg => m.t === 'lv';
/** The same for leave: what only looks something up cannot change what the calendar shows. */
const LEAVE_READS: ReadonlySet<string> = new Set<LeaveMsg['action']['op']>([
  'state',
  'badge',
  'open',
  'people',
  'away',
  'csv',
  'read',
]);
const isMusicMsg = (m: SpaceClientMsg): m is MusicMsg => m.t.startsWith('music.');
type LayoutMsg = Extract<
  SpaceClientMsg,
  {
    t:
      | 'land.add'
      | 'land.paint'
      | 'room.add'
      | 'room.del'
      | 'room.undo'
      | 'corridor.add'
      | 'corridor.del'
      | 'door.toggle'
      | 'wall.add'
      | 'wall.del'
      | 'room.edit'
      | 'room.move'
      | 'land.del'
      | 'room.prefab'
      | 'room.plan'
      | 'room.unplan';
  }
>;
type RoomRow = {
  id: number;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  floor: number;
  wall: number;
  deleted_at: number | null;
};
type RoomOwnRow = Omit<RoomRow, 'deleted_at'> & {
  priv: number;
  meet?: number;
  owner: string | null;
  locked: number;
  plate: string;
  voice: string;
  auto_mute: number;
  owner_name: string | null;
};
/** Ownership fields go on the wire only when they matter, so rooms without an owner look as they always did. */
const toRoom = (r: RoomOwnRow): Room => ({
  id: r.id,
  name: r.name,
  x: r.x,
  y: r.y,
  w: r.w,
  h: r.h,
  floor: r.floor,
  wall: r.wall,
  ...(r.priv ? { priv: true } : {}),
  ...(r.meet ? { meet: true } : {}),
  ...(r.priv && r.owner ? { owner: r.owner, ownerName: r.owner_name ?? '' } : {}),
  ...(r.priv && r.owner && r.locked ? { locked: true } : {}),
  ...(r.priv && r.owner && r.plate ? { plate: r.plate } : {}),
  ...(r.voice === 'near' ? { voice: 'near' as const } : {}),
  ...(r.auto_mute ? { autoMute: true } : {}),
});
const isLayoutMsg = (m: SpaceClientMsg): m is LayoutMsg =>
  /^(land|room|corridor|door|wall)\./.test(m.t) && !/^room\.(own|knock|answer|voice|gone)$/.test(m.t);

/** Layout changes one person may make per minute (kept in memory, per uid). */
const LAYOUT_OPS_PER_MIN = 20;
/** Record activity at most this often (each record also tells the house directory). */
export const ACTIVE_STEP_MS = 6 * 3_600_000;
/** Reminder before a scheduled game: in the LINE group and by Web Push. */
const REMIND_BEFORE_MS = 30 * 60_000;
/** How far ahead holidays are read for the next daily standup: past any run of them. */
const STANDUP_LOOK_MS = 60 * 86_400_000;
/** Counted pushes older than this are dropped, and so are batch rows untouched for a day. */
const PUSH_OUT_STALE_MS = 10 * 60_000;
/**
 * A Trello board is read again for the calendar when it was last read longer ago than this. It is short, so that whoever
 * changed a card on Trello finds it changed when they come back. For a feed the board may be older.
 */
const BOARD_AGE_MS = 15_000;
const FEED_BOARD_AGE_MS = 3_600_000;
const PUSH_BATCH_KEEP_MS = 86_400_000;
/** How long a push service keeps trying to deliver: a message is old news after half a day. */
const PUSH_TTL_CHAT_S = 12 * 3600;
const PUSH_TTL_DAILY_S = 15 * 60;
/** GitHub cards: new ones per room per minute, and how many a room keeps. Updates to a card are not counted. */
const FEED_CARDS_PER_MINUTE = 12;
const FEED_CARDS_KEPT = 200;
const PUSH_TTL_TEST_S = 120;

/**
 * One house (บ้านของก๊วน): membership and roles, presence, movement relay within an interest area,
 * chat with history, WebRTC signalling, bulletin board, schedule with RSVPs, whiteboard and table summaries.
 * Event-driven only, so it hibernates when idle.
 */
/** The one house and plan of the one-off replace (autoReplan), and the kv flag that says it ran. */
const REPLAN_HOUSE = 'ki9fxplvqa';
const REPLAN_PLAN = 'compact-c';
const REPLAN_KEY = `replan:${REPLAN_PLAN}`;
/** The second one-off for the same house: make the plan's area match a fresh placement (see fixPlanArea). */
const FIX_KEY = `replan:${REPLAN_PLAN}-fix1`;
/** `gone_with` of a wall, door or piece the fix hides: no room, so nothing that forgets a room ever deletes it. */
const FIX_GONE = -2;
interface FixReport {
  walls: number;
  doors: number;
  corridors: number;
  landCut: number;
  decor: number;
  desksOutside: number;
}

export class SpaceDO extends DurableObject<Env> {
  private sql: SqlStorage;
  private readonly visits: Visits;
  private readonly hasUntaggedSockets: boolean;
  private readonly dailySlack?: ReturnType<typeof slackRoute>;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.visits = new Visits(ctx, (table, uid, code) => {
      const house = this.house();
      if (house) this.ctx.waitUntil(tableStub(this.env, house.id, table).endVisit(uid, code));
    });
    const route = slackRoute(env.SLACK_STANDUP);
    if (route && ctx.id.equals(env.SPACE.idFromName(route.house))) this.dailySlack = route;
    this.migrate();
    void ctx.blockConcurrencyWhile(async () => {
      await this.autoReplan();
      await this.autoFix();
    });
    // A socket the house has closed stays listed, and may go on sending, until the other end answers the close. A client
    // that never does (somebody kicked, with a program of their own) must not count as inside once the house has slept.
    for (const ws of ctx.getWebSockets())
      if (ws.readyState !== WebSocket.OPEN || this.visits.sockets.has(ws)) this.gone.add(ws);
    // A house waking up with pre-tag sockets needs the attachment lookup until its next wake.
    this.hasUntaggedSockets = ctx.getWebSockets().some((ws) => ctx.getTags(ws).length === 0);
    if (monitoring(env) && ctx.getWebSockets().some((ws) => !this.gone.has(ws))) this.notePresence(true);
    // a client's keep-alive is answered without waking the house; the time of the last one tells a dead socket from a quiet one
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  /**
   * One-off (user decision, December 2026): the first time this one house wakes after the deploy, its rooms are replaced with
   * the compact-c plan, its claimed desks moving along with the pieces on them (see replanHouse). A game running at a table
   * skips it until the next wake; any other refusal is final and noted in the flag. Open clients get the new layout in the
   * same moment (a layout, decor and desks broadcast), and everyone else on their next connect.
   */
  /** `only`: the house it is for (a test seam; the constructor leaves it at the one house). */
  private async autoReplan(only = REPLAN_HOUSE) {
    const h = this.house();
    if (!h || h.id !== only || this.kv(REPLAN_KEY)) return;
    try {
      const r = await this.replanHouse(REPLAN_PLAN, true, REPLAN_KEY);
      if (r.ok) console.log(`replan ${REPLAN_PLAN} done`, JSON.stringify(r.report));
      else if (r.reason === 'set_playing') console.log(`replan ${REPLAN_PLAN} waits: a game is running`);
      else {
        this.setKv(REPLAN_KEY, `skipped:${r.reason}`);
        console.log(`replan ${REPLAN_PLAN} skipped: ${r.reason}`);
      }
    } catch {
      console.log(`replan ${REPLAN_PLAN} failed, will retry on the next wake`);
    }
  }

  /** The follow-up one-off: it waits for the replan (no flag yet), and any refusal is final. `only`: a test seam. */
  private async autoFix(only = REPLAN_HOUSE) {
    const h = this.house();
    if (!h || h.id !== only || this.kv(FIX_KEY)) return;
    const replan = this.kv(REPLAN_KEY);
    if (!replan) return;
    if (replan.startsWith('skipped')) {
      this.setKv(FIX_KEY, 'skipped:no_replan');
      return;
    }
    try {
      const r = await this.fixPlanArea(REPLAN_PLAN, true, FIX_KEY);
      if (r.ok) console.log(`replan ${REPLAN_PLAN} fix1 done`, JSON.stringify(r.report));
      else {
        this.setKv(FIX_KEY, `skipped:${r.reason}`);
        console.log(`replan ${REPLAN_PLAN} fix1 skipped: ${r.reason}`);
      }
    } catch {
      console.log(`replan ${REPLAN_PLAN} fix1 failed, will retry on the next wake`);
    }
  }

  private migrate() {
    migrateHouse(this.ctx.storage);
    this.workWake = undefined;
  }

  // ---------- membership (RPC from the Worker) ----------
  private taskBoards?: TaskBoards;

  /** The task boards (ADR 0038): created on first use, talks to this house only through this small host. */
  private tasks(): TaskBoards {
    if (this.taskBoards) return this.taskBoards;
    this.taskBoards = new TaskBoards({
      sql: this.sql,
      tx: (fn) => this.ctx.storage.transactionSync(fn),
      now: () => Date.now(),
      isMember: (uid) => {
        const row = this.memberRow(uid);
        return !!row && !row.banned;
      },
      isHouseAdmin: (uid) => {
        const row = this.memberRow(uid);
        return !!row && !row.banned && (row.role === 'owner' || this.isCoOwner(row));
      },
      peers: () => this.peers().map(({ ws, p }) => ({ ws, uid: p.uid, tkb: p.tkb ?? [], tkc: p.tkc })),
      setOpen: (ws, open) => {
        const p = ws.deserializeAttachment() as Peer;
        p.tkb = open.tkb;
        if (open.tkc === undefined) delete p.tkc;
        else p.tkc = open.tkc;
        ws.serializeAttachment(p);
      },
      send: (ws, msg) => {
        const text = JSON.stringify(msg);
        this.sendRaw(ws, text);
        this.tasks().spend(text.length / 10_000);
      },
      push: (uids, actor, key, body) => this.nudge(uids, actor, this.pushPayload(key, body)),
      wake: () => {
        this.tasks().refreshWake();
        this.scheduleAlarm();
      },
      // after the handler's transaction: remove the bytes now, and leave the alarm to retry a failure
      filesGone: () => this.ctx.waitUntil(Promise.resolve().then(() => this.drainTaskFiles())),
      filesCopied: () => this.ctx.waitUntil(Promise.resolve().then(() => this.drainTaskFiles())),
    });
    return this.taskBoards;
  }

  private meetPlans?: MeetPlans;

  /** From a meeting to the task board (ADR 0051): created on first use, talks to this house only through this small host. */
  private plans(): MeetPlans {
    if (this.meetPlans) return this.meetPlans;
    this.meetPlans = new MeetPlans({
      sql: this.sql,
      tx: (fn) => this.ctx.storage.transactionSync(fn),
      now: () => Date.now(),
      service: () => (speechAvailable(this.env) ? this.env.SPEECH : undefined),
      boards: () => this.tasks(),
      people: () =>
        this.sql.exec<{ uid: string; name: string }>('SELECT uid, name FROM members WHERE banned = 0').toArray(),
      isRoom: (room) => this.isMeetZone(room),
      roomName: (room) =>
        (room !== MEET_ZONE &&
          this.sql.exec<{ name: string }>('SELECT name FROM rooms WHERE id = ?', Number(room.slice(2))).toArray()[0]
            ?.name) ||
        'ห้องประชุม',
      inRoom: (room) => [
        ...new Set(
          this.peers()
            .filter(({ p }) => p.zone === room)
            .map(({ p }) => p.uid),
        ),
      ],
      isHere: (room, uid, sid) => this.peers().some(({ p }) => p.sid === sid && p.uid === uid && p.zone === room),
      turn: () => {
        if (this.summaryBusy) return null;
        this.summaryBusy = true;
        return () => {
          this.summaryBusy = false;
        };
      },
      later: (work) => this.ctx.waitUntil(work),
      wake: () => this.scheduleAlarm(),
      tell: (room, uids) => {
        const msg = this.zoned({ v: 1, t: 'mt.plan' } as const, room);
        const to = new Set(uids);
        for (const { ws, p } of this.peers()) if (to.has(p.uid)) this.send(ws, msg);
      },
      push: (uids, plan, text) => this.queuePush(uids, '', this.pushPayload(`tk:plan:${plan}`, text), PUSH_TTL_CHAT_S),
      moved: () => {
        this.broadcast({ v: 1, t: 'mt.links.stale' });
        this.boardsChanged(Date.now());
      },
    });
    return this.meetPlans;
  }

  /** `POST /api/houses/:id/meet-plan`: the Worker checked the membership and the shape. */
  async meetPlan(uid: string, request: MeetPlanRequest): Promise<MeetPlanInfo | MeetPlan | MeetPlanError> {
    const row = this.memberRow(uid);
    if (!row || row.banned) return 'not_allowed';
    return this.plans().handle(uid, request);
  }

  private houseMail?: HouseMail;

  /** Notices by e-mail (ADR 0055). The house names people by uid; the mail office knows who takes mail, and where. */
  private mail(): HouseMail {
    this.houseMail ??= new HouseMail({
      sql: this.sql,
      env: this.env,
      now: () => Date.now(),
      house: () => this.house(),
      post: (house, notices) => mailOffice(this.env).mailPost(house, notices),
      later: (work) => this.ctx.waitUntil(work),
      wake: () => this.scheduleAlarm(),
    });
    return this.houseMail;
  }

  /** Active members by uid, for the features that talk to this house through a small host. */
  private readonly people = {
    member: (uid: string) => {
      const row = this.memberRow(uid);
      return row && !row.banned ? { name: row.name } : undefined;
    },
    members: () =>
      this.sql
        .exec<{ uid: string }>('SELECT uid FROM members WHERE banned = 0 ORDER BY joined, uid')
        .toArray()
        .map((r) => r.uid),
  };

  /** A mail whose button opens this house at `query`. */
  private mailAbout(
    uids: Iterable<string>,
    draft: Omit<HouseDraft, 'action'>,
    { label, query }: { label: string; query: string },
  ) {
    const house = this.house();
    if (house) this.mail().send(uids, { ...draft, action: { label, path: `/h/${house.id}?${query}` } });
  }

  private houseCalendar?: HouseCalendar;

  /** The calendar (ADR 0057): created on first use, reads the rest of this house only through this small host. */
  private calendar(): HouseCalendar {
    this.houseCalendar ??= new HouseCalendar({
      sql: this.sql,
      tx: (fn) => this.ctx.storage.transactionSync(fn),
      now: () => Date.now(),
      ...this.people,
      perms: (uid) => this.permsOfUid(uid),
      mayLook: (uid) => this.lookups.accept(uid, Date.now()),
      peers: () => this.peers().map(({ ws, p }) => ({ ws, uid: p.uid })),
      subscribe: (ws) => {
        const p = ws.deserializeAttachment() as Peer;
        if (p.cal) return;
        p.cal = true;
        ws.serializeAttachment(p);
      },
      moved: () => this.calendarMoved(),
      send: (ws, msg) => this.send(ws, msg),
      push: (uids, actor, key, body, here) => {
        const payload = this.pushPayload(key, body);
        if (here) this.queuePush(uids, actor, payload, PUSH_TTL_DAILY_S, true);
        else this.nudge(uids, actor, payload);
      },
      mail: (uids, draft, action) => this.mailAbout(uids, draft, action),
      wake: () => this.scheduleAlarm(),
      rooms: () =>
        this.meetRooms().map(({ zone, name }) => {
          const { daily, days } = this.meet(zone).settings;
          return { zone, name, daily, days };
        }),
      bookings: () => {
        const zones = new Set(this.meetRooms().map((room) => room.zone));
        return this.activityState('office').bookings.filter((b) => zones.has(b.zone));
      },
      plans: (from, to) =>
        this.sql
          .exec<EventRow>(
            `SELECT ${EVENT_COLUMNS} FROM events WHERE at >= ? AND at < ? ORDER BY at, id LIMIT ?`,
            from,
            to,
            MAX_EVENTS,
          )
          .toArray()
          .map(readEvent),
      days: () => this.leave().workDays(),
      leave: (from, to, viewer, only) => this.leave().approved(from, to, viewer, only),
      asked: (from, to, uid) => this.leave().asked(from, to, uid),
      teams: () => this.teamScope(),
      boards: (uid) => this.ctx.waitUntil(this.readBoards([uid], BOARD_AGE_MS)),
      feed: (secret) => `${this.env.FEED_ORIGIN ?? ''}/api/cal/${this.house()?.id ?? ''}/${secret}.ics`,
    });
    return this.houseCalendar;
  }

  /** What the calendar has to know about the team rooms (ADR 0058). */
  private teamScope(): TeamScope {
    return {
      owner: this.house()?.owner ?? '',
      builtIn: this.mapVer() === 'v1',
      stamp: (zone) => this.roomStamps?.get(zone),
    };
  }

  /**
   * The Trello boards of the rooms that these people may open, read again when the house has nothing newer than `age`.
   * A board on a room's own connection has nobody else to tell the house of a change.
   */
  private async readBoards(uids: readonly string[], age: number): Promise<void> {
    const scope = this.teamScope();
    const rooms = trelloRooms(teamRooms(this.sql, scope, Date.now()));
    const zones = rooms.filter((room) => uids.some((uid) => openTo([room], uid, scope).length));
    if (!zones.length) return;
    const host = await this.teamHost();
    const old = oldBoards(
      host,
      zones.map((room) => room.zone),
      age,
    );
    await Promise.allSettled(old.map((row) => refreshSource(host, row)));
  }

  /** The meeting rooms that people can walk into. The built-in one is only on the first map. */
  private meetRooms(): { zone: string; name: string }[] {
    const rooms = this.sql
      .exec<{ id: number; name: string }>(
        'SELECT id, name FROM rooms WHERE meet = 1 AND deleted_at IS NULL ORDER BY id',
      )
      .toArray()
      .map(({ id, name }) => ({ zone: roomZone(id), name }));
    return this.mapVer() === 'v1' ? [{ zone: MEET_ZONE, name: 'ห้องประชุม' }, ...rooms] : rooms;
  }

  /** Something that the calendar shows changed. Whoever shows it hears that once, and asks again. */
  private calendarMoved() {
    for (const { ws, p } of this.peers()) {
      if (!p.cal) continue;
      delete p.cal;
      ws.serializeAttachment(p);
      this.send(ws, { v: 1, t: 'cal.moved' });
    }
  }

  /** The file for other calendar programs, for whoever knows a member's secret address (RPC from the Worker). */
  async calendarFeed(secret: string, site: string): Promise<string | null> {
    const house = this.house();
    const uid = this.calendar().feedOf(secret);
    if (!house || !uid) return null;
    // such a program comes by a few times a day, and nobody may have opened the calendar here since
    await this.readBoards([uid], FEED_BOARD_AGE_MS);
    // links lead to the address that people are signed in at, whichever one the program reads
    return this.calendar().feed(secret, this.kv('origin') ?? site, house);
  }

  /** One appointment as a file (RPC from the Worker). */
  async calendarFile(uid: string, id: number, own: string | undefined, site: string): Promise<string | null> {
    const house = this.house();
    return house && this.people.member(uid) ? this.calendar().file(uid, id, own, site, house) : null;
  }

  private leaveForms?: LeaveForms;

  /** The leave requests (ADR 0043): created on first use, talks to this house only through this small host. */
  private leave(): LeaveForms {
    if (this.leaveForms) return this.leaveForms;
    this.leaveForms = new LeaveForms({
      sql: this.sql,
      tx: (fn) => this.ctx.storage.transactionSync(fn),
      now: () => Date.now(),
      today: () => new Date(Date.now() + BANGKOK).toISOString().slice(0, 10),
      ...this.people,
      ownerUid: () => this.sql.exec<{ uid: string }>("SELECT uid FROM members WHERE role = 'owner' LIMIT 1").one().uid,
      perms: (uid) => this.permsOfUid(uid),
      rolePerms: (id) => this.roleDefs().find((r) => r.id === id)?.perms,
      roleHolders: (id) =>
        this.sql
          .exec<MemberRow>('SELECT * FROM members WHERE banned = 0')
          .toArray()
          .filter((r) => this.roleIds(r).includes(id))
          .map((r) => r.uid),
      peers: () => this.peers().map(({ ws, p }) => ({ ws, uid: p.uid, ...(p.lv ? { lv: true } : {}) })),
      subscribe: (ws) => {
        const p = ws.deserializeAttachment() as Peer;
        p.lv = true;
        ws.serializeAttachment(p);
      },
      send: (ws, msg) => this.send(ws, msg),
      push: (uids, actor, key, body) => this.nudge(uids, actor, this.pushPayload(key, body)),
      mail: (uids, draft, action) => this.mailAbout(uids, draft, action),
      wake: () => this.scheduleAlarm(),
      days: () => {
        this.calendar().daysChanged();
        // and an open house counts the time to the next standup by itself
        for (const z of this.meetZones()) {
          const state = this.meet(z);
          if (state.settings.daily) this.publishMeet(z, state);
        }
      },
      shown: () => this.calendar().leaveShown(),
      filesGone: () => this.ctx.waitUntil(Promise.resolve().then(() => this.drainTaskFiles())),
      roomOk: (ch, uid) => {
        const room = this.channel(ch);
        return !!room && !room.group && (uid === undefined || this.canRead(room, uid));
      },
      card: (ch, chat, text, card, at) => {
        const room = this.channel(ch);
        if (!room) return chat ?? 0;
        if (chat !== null) {
          this.sql.exec('UPDATE chat SET text = ? WHERE id = ?', text, chat);
          const old = this.sql.exec<{ at: number }>('SELECT at FROM chat WHERE id = ?', chat).toArray()[0];
          const msg: ChatMsg = {
            id: chat,
            uid: 'sys:leave',
            name: 'ลางาน',
            text,
            scope: 'all',
            at: old?.at ?? at,
            ch,
            lv: card,
          };
          this.tellChannel(room, { v: 1, t: 'lv.card', msg });
          return chat;
        }
        const id = this.sql
          .exec<{ id: number }>(
            "INSERT INTO chat(uid, name, text, scope, at, ch) VALUES ('sys:leave', 'ลางาน', ?, 'all', ?, ?) RETURNING id",
            text,
            at,
            ch,
          )
          .one().id;
        const msg: ChatMsg = { id, uid: 'sys:leave', name: 'ลางาน', text, scope: 'all', at, ch, lv: card };
        this.tellChannel(room, { v: 1, t: 'chat', msg });
        return id;
      },
      cardGone: (ch, chat) => {
        const room = this.channel(ch);
        this.sql.exec("DELETE FROM chat WHERE id = ? AND uid = 'sys:leave'", chat);
        if (room) this.tellChannel(room, { v: 1, t: 'msg.gone', ch, id: chat });
      },
    });
    return this.leaveForms;
  }

  // ---------- documents of leave requests (ADR 0056), RPC from the Worker ----------
  async leaveFileReserve(uid: string, file: NewLeaveFile): Promise<'no_member' | 'lv_full' | 'lv_files' | null> {
    const row = this.memberRow(uid);
    if (!row || row.banned) return 'no_member';
    const stuck = this.leave().files.reserve(uid, file);
    if (!stuck) this.scheduleAlarm();
    return stuck;
  }

  async leaveFileCancel(id: string): Promise<void> {
    this.leave().files.drop([id]);
  }

  /** Whether an upload is still wanted once its bytes arrived: the person may have left meanwhile. */
  async leaveFileKept(id: string): Promise<boolean> {
    return this.leave().files.row(id) !== undefined;
  }

  async leaveFileFor(uid: string, id: string): Promise<LvFile | null> {
    return this.leave().fileFor(uid, id);
  }

  // ---------- task attachments (ADR 0041), RPC from the Worker ----------
  async taskFileReserve(uid: string, file: Parameters<TaskBoards['reserveFile']>[1]) {
    const r = this.tasks().reserveFile(uid, file);
    if (!r.ok) return r;
    this.scheduleAlarm();
    // tell the owner and co-owners once each time the house's attachments pass nine tenths of their space
    const line = TK_HOUSE_QUOTA * 0.9;
    if (r.before < line && r.used >= line) {
      const admins = this.sql
        .exec<MemberRow>('SELECT * FROM members WHERE banned = 0')
        .toArray()
        .filter((m) => m.role === 'owner' || this.isCoOwner(m))
        .map((m) => m.uid);
      this.queuePush(admins, uid, this.pushPayload('tk:quota', 'พื้นที่ไฟล์แนบของบ้านใกล้เต็ม (90%)'), PUSH_TTL_CHAT_S);
    }
    return r;
  }

  async taskFileCancel(id: string): Promise<void> {
    this.tasks().cancelFile(id);
  }

  async taskFileFor(uid: string, id: string) {
    return this.tasks().fileFor(uid, id);
  }

  async taskFileUsage(): Promise<number> {
    return this.tasks().filesUsed();
  }

  /** A board as a file (ADR 0050), or null for someone who may not see it. */
  async taskExport(uid: string, board: number, format: BoardFormat) {
    return exportBoard(this.tasks(), uid, board, format);
  }

  /** A new board from a file that the page read and the Worker checked. */
  async taskImport(uid: string, board: BoardImport) {
    return importBoard(this.tasks(), uid, board);
  }

  /** Remove from FileDO what has left the boards. A failure keeps the ids for the next alarm. */
  async drainTaskFiles(): Promise<void> {
    const house = this.house()?.id;
    if (!house) return;
    await this.copyTaskFiles(house);
    const next = () =>
      this.sql
        .exec<{ id: string }>('SELECT id FROM tk_filegone LIMIT 100')
        .toArray()
        .map((r) => r.id);
    let ids = next();
    if (!ids.length) return;
    try {
      for (; ids.length; ids = next()) {
        await this.env.FILES.get(this.env.FILES.idFromName(house)).taskRemove(ids);
        for (const id of ids) this.sql.exec('DELETE FROM tk_filegone WHERE id = ?', id);
      }
      await syncFileUsage(this.env, house);
    } catch {
      console.error('task files');
    }
    this.scheduleAlarm();
  }

  private copying = false;

  /** Make the copies a card copy asked for: the site's space is held first, and a copy nobody wants any more is left out. */
  private async copyTaskFiles(house: string): Promise<void> {
    if (this.copying) return;
    this.copying = true;
    try {
      const store = this.env.FILES.get(this.env.FILES.idFromName(house));
      for (;;) {
        const todo = this.sql.exec<{ id: string; src: string }>('SELECT id, src FROM tk_filecopy LIMIT 50').toArray();
        if (!todo.length) break;
        for (const r of todo) {
          const row = this.sql.exec<{ size: number }>('SELECT size FROM tk_files WHERE id = ?', r.id).toArray()[0];
          if (!row) {
            this.sql.exec('DELETE FROM tk_filecopy WHERE id = ?', r.id);
            continue;
          }
          const held = await directory(this.env).reserveFileSpace(r.id, house, row.size, true);
          const done = held && (await store.taskCopy(r.src, r.id));
          this.sql.exec('DELETE FROM tk_filecopy WHERE id = ?', r.id);
          // no room, or the source is gone; or the copy was deleted while its bytes were being made
          if (!done) this.tasks().dropCopy(r.id);
          else if (!(await this.taskFileKept(r.id))) await store.taskRemove([r.id]);
          await syncFileUsage(this.env, house, r.id);
        }
      }
    } catch {
      console.error('task file copies');
      // the rows stay: the alarm tries again
      this.scheduleAlarm();
    } finally {
      this.copying = false;
    }
  }

  /** Whether an upload's row is still there once its bytes arrived (its board may have gone meanwhile). */
  async taskFileKept(id: string): Promise<boolean> {
    return this.sql.exec('SELECT 1 FROM tk_files WHERE id = ?', id).toArray().length > 0;
  }

  private house(): HouseInfo | null {
    const row = this.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'house'").toArray()[0];
    return row ? (JSON.parse(row.v) as HouseInfo) : null;
  }

  private memberRow(uid: string): MemberRow | undefined {
    return this.sql.exec<MemberRow>('SELECT * FROM members WHERE uid = ?', uid).toArray()[0];
  }

  private toMember(r: MemberRow, known: ReadonlySet<string>): Member {
    return {
      uid: r.uid,
      name: r.name,
      look: parseLook(r.look),
      role: r.role,
      roles: this.heldRoles(r, known),
      joined: r.joined,
    };
  }

  /** The first house's map version: 'v2' for a house made after map versions, 'v1' for every older one (and a missing value). */
  private mapVer(): MapVersion {
    return mapOfKv(this.sql);
  }

  /**
   * Test seam: make a house that was just made an old one, as every house made before map versions is (the Worker allows it
   * only where E2E_OLD_MAP is set, see index.ts). It takes back the new house's furniture and tables and seeds the v1 set with the
   * same two functions the migrations use.
   */
  private makeV1() {
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('DELETE FROM decor WHERE by = ?', LEGACY_BY);
      this.sql.exec("DELETE FROM kv WHERE k = 'tables'");
      this.sql.exec("INSERT OR REPLACE INTO kv(k, v) VALUES ('map', 'v1')");
      seedHouseFurniture(this.sql);
      seedGameSpots(this.sql);
    });
  }

  /**
   * Put a whole plan in the house: land, corridors, every room with its walls, doors and furniture (the caller wraps it in a
   * transaction and has checked it with checkPlan). A fused plan also takes the lawn, yard and stairs of the map away, and what
   * stood there goes inside the under-house. Everything is made by this person. Returns the first room's id and the
   * new furniture's ids.
   */
  private insertPlan(plan: Plan, layout: Layout, uid: string, now: number): { first: number; placed: number[] } {
    const placed: number[] = [];
    let first = 0;
    this.dropOrphanDoors(layout);
    for (const r of planLand(layout, plan))
      this.sql.exec('INSERT INTO land(x, y, w, h, by, at) VALUES (?, ?, ?, ?, ?, ?)', r.x, r.y, r.w, r.h, uid, now);
    // (a corridor of the same size at the same place, left by an earlier placement, is not added twice)
    for (const r of plan.corridors.filter(
      (r) => !layout.corridors.some((c) => c.x === r.x && c.y === r.y && c.w === r.w && c.h === r.h),
    ))
      this.sql.exec(
        'INSERT INTO corridors(x, y, w, h, floor, by, at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        r.x,
        r.y,
        r.w,
        r.h,
        plan.floor ?? 0,
        uid,
        now,
      );
    for (const pr of plan.rooms) {
      const q = planRoom(pr)!;
      const id = this.sql
        .exec<{ id: number }>(
          'INSERT INTO rooms(name, x, y, w, h, floor, wall, by, at, priv, meet, auto_mute) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
          q.name,
          q.rect.x,
          q.rect.y,
          q.rect.w,
          q.rect.h,
          q.p.floor,
          q.p.wall,
          uid,
          now,
          q.p.private ? 1 : 0,
          q.p.meeting ? 1 : 0,
          q.p.autoMute ? 1 : 0,
        )
        .one().id;
      first ||= id;
      for (const w of q.walls)
        this.sql.exec('INSERT INTO walls(x, y, w, h, by, at) VALUES (?, ?, ?, ?, ?, ?)', w.x, w.y, w.w, w.h, uid, now);
      for (const d of q.doors)
        this.sql.exec('INSERT INTO doors(x, y, w, h, by, at) VALUES (?, ?, ?, ?, ?, ?)', d.x, d.y, d.w, d.h, uid, now);
      for (const f of q.pieces)
        placed.push(
          this.sql
            .exec<{ id: number }>(
              'INSERT INTO decor(item, x, y, turn, flip, w, h, by, at) VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, ?) RETURNING id',
              f.item,
              f.x,
              f.y,
              f.turn,
              f.flip ? 1 : 0,
              uid,
              now,
            )
            .one().id,
        );
    }
    if (plan.fuse) {
      this.setKv('fuse', '1');
      movePieces(this.sql, planFuse, 'fuse_move');
    }
    return { first, placed };
  }

  /** Test seam (e2e server only): the house as a map v2 house was before the under-house shrank (its own pieces at their old places). */
  e2eOldUnder() {
    this.ctx.storage.transactionSync(() => {
      const seeds = underSeedMoves();
      const mine = this.sql
        .exec<{ id: number }>("SELECT id FROM decor WHERE by = 'house' AND gone_with IS NULL ORDER BY id")
        .toArray();
      mine.forEach((r, i) => {
        const s = seeds[i];
        if (s) this.sql.exec('UPDATE decor SET x = ?, y = ? WHERE id = ?', s.from.x, s.from.y, r.id);
      });
      this.sql.exec("DELETE FROM kv WHERE k = 'under_move'");
    });
    this.broadcast({ v: 1, t: 'decor.batch', decor: this.decor(), gone: [] });
  }

  /** Test seam (e2e server only): run the under-house migration again, as the house does once after a deploy, and tell the clients. */
  e2eRunUnder() {
    const before = new Map(this.decor().map((d) => [d.id, d]));
    this.ctx.storage.transactionSync(() => {
      moveUnderHouse(this.sql);
      moveFused(this.sql);
    });
    const after = this.decor();
    this.broadcast({
      v: 1,
      t: 'decor.batch',
      decor: after.filter((d) => before.get(d.id)?.x !== d.x || before.get(d.id)?.y !== d.y),
      gone: [...before.keys()].filter((id) => !after.some((d) => d.id === id)),
    });
  }

  /**
   * A new house has no first house at all (map v3, ADR 0048): the migrations just seeded the under-house's furniture and the game
   * tables of the map v2 a new house starts with, and they are taken back, so the only things in the house are what its owner
   * chose. The same two kv keys as makeV1 clears; nothing else of the base is stored (the whisper room and the board are pictures
   * and zones of the client's map, not rows).
   */
  private makeBare() {
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('DELETE FROM decor WHERE by = ?', LEGACY_BY);
      this.sql.exec("DELETE FROM kv WHERE k = 'tables'");
      this.sql.exec("INSERT OR REPLACE INTO kv(k, v) VALUES ('map', 'v3')");
    });
  }

  async create(p: {
    id: string;
    name: string;
    owner: EntryProfile;
    /**
     * Test seams (the Worker passes them only where E2E_OLD_MAP is set, see index.ts): 'v1' makes an old-style house, 'v2' a house with the
     * under-house the specs were written for. Otherwise the presence of a starter selects map v3.
     */
    map?: 'v1' | 'v2';
    /** Older clients omit this and expect the v2 office wing. Map v1 houses have no starter. */
    starter?: Starter;
  }): Promise<HouseView | null> {
    if (this.house()) return null;
    const managed = this.env.PLAN_ENROLLMENT === 'new';
    const introductory = managed && (await directory(this.env).takeIntroSlot());
    if (this.house()) return null;
    if (p.map === 'v1' && this.mapVer() !== 'v1') this.makeV1();
    else if (!p.map && p.starter !== undefined && this.mapVer() === 'v2') this.makeBare();
    const house: HouseInfo = { id: p.id, name: p.name, owner: p.owner.uid, created: Date.now() };
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("INSERT INTO kv(k, v) VALUES ('house', ?)", JSON.stringify(house));
      if (managed) enrollHouse(this.sql, house.created, introductory);
      this.sql.exec(
        "INSERT INTO members(uid, name, look, role, joined) VALUES (?, ?, ?, 'owner', ?)",
        p.owner.uid,
        p.owner.name,
        JSON.stringify(p.owner.look),
        house.created,
      );
      // a new house starts with the plan its owner chose, already placed, as if they had placed it
      if (this.mapVer() !== 'v1')
        this.insertPlan(
          starterPlan(p.starter ?? 'office-wing', this.mapVer()),
          this.layout(),
          p.owner.uid,
          house.created,
        );
    });
    await this.touch(house.created, house);
    const result = await this.enter(p.owner);
    return result.ok ? result.house : null;
  }

  /** Check current membership and, only for a verified invite, insert a missing row without yielding. */
  private activeMember(uid: string, invite?: EntryProfile) {
    const house = this.house();
    if (!house) return { ok: false, code: 'no_house' } as const;
    let row = this.memberRow(uid);
    if (!row && invite) {
      const limits = houseLimits(this.sql);
      if (limits && memberCount(this.sql) >= limits.members) return { ok: false, code: 'plan_members_full' } as const;
      row = this.sql
        .exec<MemberRow>(
          "INSERT INTO members(uid, name, look, role, joined) VALUES (?, ?, ?, 'member', ?) RETURNING *",
          uid,
          invite.name,
          JSON.stringify(invite.look),
          Date.now(),
        )
        .one();
    }
    if (!row) return { ok: false, code: 'not_member' } as const;
    if (row.banned) return { ok: false, code: 'banned' } as const;
    // Directory bookkeeping must not stall authorization or let another event interleave with it.
    this.ctx.waitUntil(this.touch(Date.now(), house));
    return { ok: true, row, house } as const;
  }

  /** One authorization RPC, without building an avatar/profile or looking up permissions per room. */
  async access(uid: string, { files, permission, appearance, links }: HouseAccess = {}) {
    const r = this.activeMember(uid);
    if (!r.ok) return r;
    if (appearance && !this.canChangeAppearance(r.house, r.row)) return { ok: false, code: 'owner_only' } as const;
    const perms = files || permission ? this.memberPerms(r.row) : undefined;
    if (permission && !perms?.has(permission)) return { ok: false, code: 'not_allowed' } as const;
    // null means all rooms, including files left behind when a room was removed.
    let rooms: number[] | null = [];
    if (files) {
      const all = this.channels();
      // staff reach every room's files, except those of group chats they are not in
      rooms =
        perms?.has('seeall') &&
        // a deleted group whose files are not yet purged still counts as hidden
        !this.pendingGroupPurge().length &&
        !all.some((c) => c.group && !c.members.includes(uid))
          ? null
          : all.filter((c) => c.members.includes(uid) || (perms?.has('seeall') && !c.group)).map((c) => c.id);
    }
    const storageMB = files ? houseLimits(this.sql)?.storageMB : undefined;
    return {
      ok: true as const,
      role: r.row.role,
      rooms,
      ...(storageMB && { quota: storageMB * 1_000_000 }),
      ...(links && { links: this.inviteBatch() }),
      staff: perms?.has('board') ?? false,
    };
  }

  /** The batch of invite links that works now (see issueInvite). Kicking somebody starts the next one. */
  private inviteBatch(): number {
    return Number(this.kv('links') ?? 1);
  }

  /** The owner or a co-owner allows or stops read-only AI connections to this house (ADR 0036). */
  async setAiRead(by: string, on: boolean): Promise<{ ok: boolean }> {
    const house = this.house();
    if (!house || !this.canChangeAppearance(house, this.memberRow(by))) return { ok: false };
    if (!!house.aiRead !== on) {
      const { aiRead: _off, ...rest } = house;
      const next: HouseInfo = on ? { ...rest, aiRead: true } : rest;
      this.setKv('house', JSON.stringify(next));
      this.broadcast({ v: 1, t: 'house', house: next });
    }
    return { ok: true };
  }

  /** Is this person still an active member of a house that allows AI reading? Checked again at every call. */
  async mcpHouse(uid: string) {
    const r = this.activeMember(uid);
    if (!r.ok) return null;
    return r.house.aiRead ? { name: r.house.name, role: r.row.role } : null;
  }

  /**
   * One read-only tool for an AI assistant, run with the person's own rights. Everything a member wrote is
   * wrapped as `{ user_text }` so that the assistant can tell data from instructions. No ids of accounts leave.
   */
  async mcpRun(
    uid: string,
    tool: string,
    args: { room?: number; since?: number; limit?: number },
  ): Promise<{ ok: true; data: unknown } | { ok: false; code: string }> {
    const r = this.activeMember(uid);
    if (!r.ok) return { ok: false, code: r.code };
    if (!r.house.aiRead) return { ok: false, code: 'ai_off' };
    const text = (s: string) => ({ user_text: s.slice(0, 2000) });
    const limit = Math.min(Math.max(Math.trunc(args.limit ?? 50), 1), 100);
    const now = Date.now();
    switch (tool) {
      case 'house_overview': {
        const online = [...new Map(this.peers().map(({ p }) => [p.uid, p.name])).values()];
        return {
          ok: true,
          data: {
            name: text(r.house.name),
            rooms: [
              { id: 0, name: 'ทั้งบ้าน' },
              ...this.visibleChannels(uid)
                .filter((c) => !('group' in c && c.group))
                .map((c) => ({ id: c.id, name: text(c.name) })),
            ],
            online: online.map(text),
          },
        };
      }
      case 'read_chat': {
        const room = args.room ?? 0;
        // Private group conversations use channel storage but have the same privacy boundary as DMs.
        if (room) {
          const channel = this.channel(room);
          if (!channel || ('group' in channel && channel.group) || !this.canSee(channel, uid))
            return { ok: false, code: 'no_room' };
        }
        const rows = this.sql
          .exec<ChatRow>(
            `SELECT id, uid, name, text, scope, at, file, ch, parent, also FROM chat WHERE ch = ? AND scope = 'all' AND ${MAIN} AND at > ? ORDER BY id DESC LIMIT ?`,
            room,
            args.since ?? 0,
            limit,
          )
          .toArray()
          .reverse();
        return {
          ok: true,
          data: { room, messages: rows.map((m) => ({ at: m.at, from: text(m.name), text: text(m.text) })) },
        };
      }
      case 'read_board': {
        const notes = this.sql
          .exec<NoteRow>(`SELECT ${NOTE_COLUMNS} FROM notes ORDER BY pinned DESC, id DESC LIMIT ?`, Math.min(limit, 50))
          .toArray();
        return {
          ok: true,
          data: {
            notes: notes.map((n) => ({
              at: n.at,
              from: text(n.name),
              pinned: !!n.pinned,
              text: text(n.text),
              comments: this.sql
                .exec<CommentRow>(
                  'SELECT id, note, uid, name, text, at, reply, gone FROM note_comments WHERE note = ? AND gone = 0 ORDER BY id LIMIT ?',
                  n.id,
                  50,
                )
                .toArray()
                .map((c) => ({ at: c.at, from: text(c.name), text: text(c.text) })),
            })),
          },
        };
      }
      case 'list_events':
        return {
          ok: true,
          data: {
            events: this.events()
              .filter((e) => e.at >= now)
              .slice(0, limit)
              .map((e) => ({
                at: e.at,
                game: e.game,
                by: text(e.name),
                note: text(e.note),
                going: Object.values(e.rsvp).filter((x) => x === 'yes').length,
              })),
          },
        };
      case 'list_team_tasks':
        return {
          ok: true,
          data: {
            projects: projectOverview(this.sql, uid, r.house.owner, this.mapVer() === 'v1', now).map((p) => ({
              name: text(String(p.name ?? '')),
              open: p.open,
              blocked: p.blocked,
              mine: p.mine,
              late: p.late,
              completed_last_7_days: p.completed,
            })),
          },
        };
      default:
        return { ok: false, code: 'no_tool' };
    }
  }

  /** A home screen lookup must not update last activity or enumerate the other members. */
  async houseSummary(uid: string) {
    const member = this.sql
      .exec<{ role: Role; joined: number }>('SELECT role, joined FROM members WHERE uid = ? AND banned = 0', uid)
      .toArray()[0];
    if (!member) return null;
    const house = this.house();
    return house ? { id: house.id, name: house.name, role: member.role, at: member.joined } : null;
  }

  async members(): Promise<Member[]> {
    const known = this.knownRoles();
    return this.sql
      .exec<MemberRow>('SELECT * FROM members WHERE banned = 0 ORDER BY joined')
      .toArray()
      .map((r) => this.toMember(r, known));
  }

  /** Read or join in one RPC. `links`: the batch of the invite, which only the Worker passes after verifying its signature. */
  async enter(profile: EntryProfile, links = 0) {
    const r = this.activeMember(profile.uid, links === this.inviteBatch() ? profile : undefined);
    if (!r.ok) return r;
    const look = JSON.stringify(profile.look);
    if (profile.name !== r.row.name || look !== r.row.look)
      this.sql.exec('UPDATE members SET name = ?, look = ? WHERE uid = ?', profile.name, look, profile.uid);
    if (profile.name !== r.row.name) this.nameChanged(profile.uid);
    const house: HouseView = { ...r.house, role: r.row.role, members: await this.members(), map: this.mapVer() };
    return { ok: true as const, house };
  }

  async securityLog(by: string): Promise<{ ok: true; entries: AuditEntry[] } | { ok: false; code: 'owner_only' }> {
    const member = this.memberRow(by);
    if (!member || member.banned || member.role !== 'owner') return { ok: false, code: 'owner_only' };
    return { ok: true, entries: recentChanges(this.sql, Date.now()) };
  }

  private audited<T>(change: HouseChange, mutate: () => T): T {
    const result = this.ctx.storage.transactionSync(() => {
      const value = mutate();
      recordChange(this.sql, change, Date.now());
      return value;
    });
    this.scheduleAlarm();
    return result;
  }

  /** Leave (by === target) or kick (the kick permission). Kicks ban the member and close their connections. */
  async remove(by: string, target: string, ban: boolean): Promise<{ ok: true } | { ok: false; code: string }> {
    const actor = this.memberRow(by);
    const victim = this.memberRow(target);
    if (!actor || actor.banned || !victim || victim.banned) return { ok: false, code: 'no_member' };
    if (victim.role === 'owner') return { ok: false, code: 'cannot_remove_owner' };
    // kicking is for people holding the kick permission, and a non-owner only reaches people they may act on
    if (by !== target && (!this.can(by, 'kick') || (actor.role !== 'owner' && !this.mayActOn(by, target))))
      return { ok: false, code: 'not_allowed' };
    // what they did here still counts, and it is only written for somebody the house knows
    for (const ws of this.sockets(target)) {
      const p = ws.deserializeAttachment() as Peer;
      if (!p.use) continue;
      this.countTotals(this.writeTally(p));
      ws.serializeAttachment(p);
    }
    if (ban) {
      this.audited({ action: 'member.kick', actor: by, target }, () => {
        this.sql.exec("UPDATE members SET banned = 1, role = 'member', decor = 0, roles = '[]' WHERE uid = ?", target);
        // a new account costs nothing, so the ban also ends every link they may still have
        this.setKv('links', String(this.inviteBatch() + 1));
      });
    } else this.sql.exec('DELETE FROM members WHERE uid = ?', target);
    if (this.isCoOwner(victim)) this.broadcast({ v: 1, t: 'mroles', uid: target, roles: [] });
    this.revokeTeamAccess(target, false);
    for (const event of leaveEvents(this.sql, target)) this.broadcast({ v: 1, t: 'event', event });
    this.clearJournal(target);
    this.removeGamePlayer(target);
    this.eraseActivities(target);
    this.tasks().leave(target, victim.name);
    this.plans().gone(target);
    this.leave().gone(target);
    this.calendar().gone(target);
    if (this.ctx.storage.transactionSync(() => releaseWork(this.sql, target)))
      this.broadcast({ v: 1, t: 'work.changed' });
    // someone who left (or was removed) is no longer notified by this house
    this.visits.forget(target);
    this.forgetPush(target, false);
    this.mail().forget(target);
    if (ban)
      this.mail().send([target], {
        id: `kick:${Date.now()}`,
        about: 'house',
        subject: `คุณถูกนำออกจากบ้าน “${this.house()?.name ?? ''}”`,
        title: 'คุณไม่ได้อยู่ในบ้านนี้แล้ว',
        lines: ['ผู้ดูแลนำคุณออกจากบ้าน จึงเปิดบ้านนี้ไม่ได้อีก บัญชีและบ้านอื่นของคุณใช้ได้ตามเดิม'],
      });
    this.setKv(`dnd:${target}`, null);
    this.setKv(`fight:${target}`, null);
    this.forgetFightBag(target);
    this.releaseRoomsOf(target);
    this.releaseDesksOf(target);
    this.leaveGroups(target);
    for (const ws of this.sockets(target)) {
      this.send(ws, { v: 1, t: 'kicked' });
      this.drop(ws, 4003, ban ? 'kicked' : 'left');
    }
    this.whisperMoved(Date.now(), { left: target });
    // the card tables have sockets and seats of their own
    this.ctx.waitUntil(this.atTables((table) => table.letGo(target)));
    return { ok: true };
  }

  /** This account signed out of every device, or of one login (see endsLogin): the screens it has open here close now. */
  async signOut(uid: string, out: string | number): Promise<void> {
    this.visits.forget(uid, out);
    for (const ws of this.sockets(uid))
      if (endsLogin(out, (ws.deserializeAttachment() as Peer).login)) this.drop(ws, CLOSE_SIGNED_OUT, 'signed out');
    await this.atTables((table) => table.signOut(uid, out));
  }

  /** Tell every table the house runs. One that does not answer keeps nothing from the rest. */
  private async atTables(tell: (table: ReturnType<typeof tableStub>) => Promise<void>) {
    const house = this.house();
    if (!house) return;
    const told = await Promise.allSettled(this.tableConfs().map((c) => tell(tableStub(this.env, house.id, c.table))));
    if (told.some((r) => r.status === 'rejected')) console.error(JSON.stringify({ msg: 'table not told' }));
  }

  /**
   * A member leaves and erases what they wrote here: chat, notes, events they created and their replies
   * to other events. Whiteboard strokes carry no author and stay. Files are removed by the caller.
   */
  async forget(uid: string): Promise<{ ok: true } | { ok: false; code: string }> {
    const row = this.memberRow(uid);
    if (!row || row.banned) return { ok: false, code: 'no_member' };
    if (row.role === 'owner') return { ok: false, code: 'owner_cannot_leave' };
    this.eraseContent(uid);
    const left = await this.remove(uid, uid, false);
    if (left.ok) {
      this.broadcast({ v: 1, t: 'purge', uid });
      this.broadcast({ v: 1, t: 'music', st: this.music(), now: Date.now() });
    }
    return left;
  }

  /** Chat, notes, events and replies to other events written by `uid`. */
  private eraseContent(uid: string) {
    this.removeGamePlayer(uid, true);
    this.memberLimiter.forget(uid);
    this.lookups.forget(uid);
    // counted on their sockets and not written yet: never written
    for (const ws of this.sockets(uid)) {
      const p = ws.deserializeAttachment() as Peer;
      delete p.use;
      ws.serializeAttachment(p);
    }
    this.tasks().erase(uid);
    this.plans().forget(uid);
    this.leave().gone(uid);
    this.calendar().gone(uid, true);
    this.mail().forget(uid);
    this.revokeTeamAccess(uid, true);
    this.dropDeskNotes('uid = ?', uid);
    let changed: HouseEvent[] = [];
    this.ctx.storage.transactionSync(() => {
      eraseHouseHistory(this.sql, uid);
      eraseUsage(this.sql, uid);
      eraseWork(this.sql, uid);
      this.dropMeta(
        'c',
        this.sql
          .exec<{ id: number }>('SELECT id FROM chat WHERE uid = ?', uid)
          .toArray()
          .map((r) => r.id),
      );
      this.dropMeta(
        'd',
        this.sql
          .exec<{ id: number }>('SELECT id FROM dm WHERE a = ? OR b = ?', uid, uid)
          .toArray()
          .map((r) => r.id),
      );
      for (const t of ['reactions', 'saved', 'marks']) this.sql.exec(`DELETE FROM ${t} WHERE uid = ?`, uid);
      this.sql.exec('DELETE FROM marks WHERE conv = ?', `d:${uid}`);
      this.sql.exec('DELETE FROM chat WHERE uid = ?', uid);
      this.sql.exec('DELETE FROM vote_cards WHERE chat NOT IN (SELECT id FROM chat)');
      this.sql.exec('DELETE FROM chat WHERE parent IS NOT NULL AND parent NOT IN (SELECT id FROM chat)');
      for (const t of ['follows', 'thread_read', 'activity']) this.sql.exec(`DELETE FROM ${t} WHERE uid = ?`, uid);
      this.setKv(`cn:${uid}`, null);
      // what other people set for private chats with this person
      for (const r of this.sql.exec<{ k: string; v: string }>("SELECT k, v FROM kv WHERE k GLOB 'cn:*'").toArray()) {
        try {
          const all = JSON.parse(r.v) as Record<string, unknown>;
          if (!(`d:${uid}` in all)) continue;
          delete all[`d:${uid}`];
          this.setKv(r.k, Object.keys(all).length ? JSON.stringify(all) : null);
        } catch {}
      }
      this.sql.exec('DELETE FROM activity WHERE actor = ?', uid);
      this.sql.exec('DELETE FROM meet_chat WHERE uid = ?', uid);
      this.sql.exec('DELETE FROM meeting_speech WHERE uid = ?', uid);
      // their browsers, and notification previews of what they wrote that are still waiting
      this.forgetPush(uid, true);
      this.setKv(`dnd:${uid}`, null);
      this.setKv(`fight:${uid}`, null);
      this.forgetFightBag(uid);
      // private messages: both directions, since the other person's half only makes sense beside theirs
      this.sql.exec('DELETE FROM dm WHERE a = ? OR b = ?', uid, uid);
      this.sql.exec('DELETE FROM dm_read WHERE uid = ? OR peer = ?', uid, uid);
      this.leaveGroups(uid);
      for (const c of this.channels())
        if (c.members.includes(uid)) {
          const rest = c.members.filter((u) => u !== uid);
          this.sql.exec('UPDATE channels SET members = ? WHERE id = ?', JSON.stringify(rest), c.id);
          // a group nobody is left in goes with its messages
          if (c.group && !rest.length) this.dropChannel(c.id);
        }
      this.sql.exec('DELETE FROM notes WHERE uid = ?', uid);
      this.tidyNoteSocial();
      this.eraseNoteSocial(uid);
      // songs they queued stay (they are the house's queue) but no longer name them
      const st = this.music();
      if (st.queue.some((t) => t.uid === uid))
        this.setKv(
          'music',
          JSON.stringify({ ...st, queue: st.queue.map((t) => (t.uid === uid ? { ...t, uid: '', name: '' } : t)) }),
        );
      // furniture belongs to the house and stays; only who placed it is forgotten
      this.sql.exec("UPDATE decor SET by = '' WHERE by = ?", uid);
      this.sql.exec("UPDATE area_decor SET by = '' WHERE by = ?", uid);
      this.sql.exec('DELETE FROM events WHERE uid = ?', uid);
      changed = leaveEvents(this.sql, uid, true);
    });
    for (const event of changed) {
      if (event.at >= Date.now() - 6 * 3_600_000) this.broadcast({ v: 1, t: 'event', event });
    }
    // A room is still restorable during its undo window. Purge it silently before it can come back.
    const hidden = this.sql
      .exec<{ id: number }>('SELECT id FROM rooms WHERE meet = 1 AND deleted_at IS NOT NULL')
      .toArray();
    for (const { id } of hidden) {
      const zone = roomZone(id);
      this.meetAct({ t: 'forget', uid }, { inRoom: false, staff: true }, zone, false);
      const passes = this.meetPasses(Date.now(), zone);
      if (passes.delete(uid)) this.setMeetPasses(passes, zone);
    }
    for (const zone of this.meetZones()) {
      this.meetAct({ t: 'forget', uid }, { inRoom: false, staff: true }, zone);
      const meetPasses = this.meetPasses(Date.now(), zone);
      if (meetPasses.delete(uid)) this.setMeetPasses(meetPasses, zone);
    }
    this.workWake = undefined;
    this.broadcast({ v: 1, t: 'work.changed' });
    this.scheduleAlarm();
  }

  /** The owner hands the house to another member and stays on as a helper. */
  async transfer(by: string, target: string): Promise<{ ok: true } | { ok: false; code: string }> {
    const house = this.house();
    const actor = this.memberRow(by);
    const next = this.memberRow(target);
    if (!house || house.owner !== by || actor?.role !== 'owner' || actor.banned)
      return { ok: false, code: 'owner_only' };
    if (!next || next.banned || next.uid === by) return { ok: false, code: 'no_member' };
    // the former owner stays on as a helper (when the house still has that role)
    const known = this.knownRoles();
    const helper = known.has(HELPER_ROLE_ID) ? [HELPER_ROLE_ID] : [];
    const updated = { ...house, owner: target };
    const before = this.visibleNow([by, target]);
    const cleared = this.audited({ action: 'house.transfer', actor: by, target }, () => {
      cancelOwnerRequest(this.sql);
      this.sql.exec("UPDATE members SET role = 'member', roles = ? WHERE uid = ?", JSON.stringify(helper), by);
      this.sql.exec("UPDATE members SET role = 'owner', roles = '[]' WHERE uid = ?", target);
      this.setKv('house', JSON.stringify(updated));
      // Appointments belong to the outgoing owner. Keep the other members' ordinary roles intact.
      const holders = this.sql
        .exec<Pick<MemberRow, 'uid' | 'roles'>>(
          'SELECT uid, roles FROM members WHERE roles LIKE ?',
          `%"${CO_OWNER_ROLE_ID}"%`,
        )
        .toArray();
      for (const row of holders) {
        row.roles = JSON.stringify(this.roleIds(row).filter((id) => id !== CO_OWNER_ROLE_ID));
        this.sql.exec('UPDATE members SET roles = ? WHERE uid = ?', row.roles, row.uid);
      }
      return holders;
    });
    // Ownership grants implicit team access. Never retain it through a stale room role.
    this.revokeTeamAccess(by, false, 'role');
    for (const { zone } of this.sql.exec<{ zone: string }>('SELECT zone FROM team_projects'))
      this.teamChanged(zone, [by, target]);
    this.broadcast({ v: 1, t: 'mroles', uid: by, roles: helper });
    this.broadcast({ v: 1, t: 'mroles', uid: target, roles: [] });
    for (const row of cleared) this.broadcast({ v: 1, t: 'mroles', uid: row.uid, roles: this.heldRoles(row, known) });
    for (const [uid, role] of [
      [by, 'member'],
      [target, 'owner'],
    ] as const) {
      for (const ws of this.sockets(uid)) {
        const p = ws.deserializeAttachment() as Peer;
        p.role = role;
        ws.serializeAttachment(p);
      }
      this.broadcast({ v: 1, t: 'role', uid, role });
    }
    this.broadcast({ v: 1, t: 'house', house: updated });
    this.tellVisibility(before);
    const at = Date.now();
    this.mail().send([target], {
      id: `owner:${at}`,
      about: 'house',
      subject: `คุณเป็นเจ้าของบ้าน “${house.name}” แล้ว`,
      title: 'คุณเป็นเจ้าของบ้านนี้แล้ว',
      lines: [`${actor.name} โอนบ้านให้คุณ จัดการสมาชิก สิทธิ์ และการตั้งค่าของบ้านได้ทั้งหมด`],
      action: { label: 'เปิดบ้าน', path: `/h/${house.id}` },
    });
    this.mail().send([by], {
      id: `gave:${at}`,
      about: 'house',
      subject: `โอนบ้าน “${house.name}” แล้ว`,
      title: 'บ้านนี้มีเจ้าของคนใหม่แล้ว',
      lines: [`${next.name} เป็นเจ้าของแทนคุณ คุณยังเป็นสมาชิกของบ้านอยู่`],
      notes: ['ถ้าคุณไม่ได้โอนเอง ให้เปิด “บัญชีของฉัน” แล้วกด “ลงชื่อออกทุกอุปกรณ์”'],
      action: { label: 'เปิดบ้าน', path: `/h/${house.id}` },
    });
    return { ok: true };
  }

  /** Owner only: rename the house. Everyone connected gets the new details, and the operator's directory the new name. */
  async rename(by: string, name: string): Promise<{ ok: true; house: HouseInfo } | { ok: false; code: string }> {
    const house = this.house();
    if (!house || this.memberRow(by)?.role !== 'owner') return { ok: false, code: 'not_allowed' };
    const next: HouseInfo = { ...house, name };
    if (house.name === name) return { ok: true, house };
    this.audited({ action: 'house.rename', actor: by }, () => {
      this.sql.exec("UPDATE kv SET v = ? WHERE k = 'house'", JSON.stringify(next));
    });
    this.broadcast({ v: 1, t: 'house', house: next });
    try {
      await directory(this.env).touch({ id: next.id, name, created: next.created, active: this.lastActive() });
    } catch {
      console.error(JSON.stringify({ msg: 'directory rename failed' }));
    }
    return { ok: true, house: next };
  }

  private canChangeAppearance(house: HouseInfo, actor: MemberRow | undefined): boolean {
    return !!actor && !actor.banned && ((house.owner === actor.uid && actor.role === 'owner') || this.isCoOwner(actor));
  }

  /** Change the shared finish only. No changes to room styles, geometry or the operator directory. */
  async setTheme(by: string, theme: HouseTheme): Promise<{ ok: boolean }> {
    const house = this.house();
    if (!house || !this.canChangeAppearance(house, this.memberRow(by))) return { ok: false };
    if ((house.theme ?? 'classic') !== theme) {
      const next = { ...house, theme };
      this.sql.exec("UPDATE kv SET v = ? WHERE k = 'house'", JSON.stringify(next));
      this.broadcast({ v: 1, t: 'house', house: next });
    }
    return { ok: true };
  }

  private saveFestival(house: HouseInfo, festival: FestivalState) {
    const next = { ...house, festival };
    this.setKv('house', JSON.stringify(next));
    this.broadcast({ v: 1, t: 'house', house: next });
  }

  /**
   * Turning the scene off leaves the house's choices and completed souvenirs intact. It is kept too for a house that
   * never chose: the New Year countdown shows there until somebody switches it off.
   */
  async setFestival(by: string, mode: FestivalMode) {
    const house = this.house();
    if (!house || !this.canChangeAppearance(house, this.memberRow(by))) return { ok: false };
    if (house.festival?.mode !== mode) this.saveFestival(house, { ...house.festival, mode });
    return { ok: true };
  }

  /** No await between the membership check, read and write. Replays and simultaneous choices cannot stack. */
  async addFestivalItem(by: string, key: string, item: 0 | 1 | 2) {
    const house = this.house();
    const member = this.memberRow(by);
    if (!house || !member || member.banned) return { ok: false, code: 'not_member' } as const;
    const state = house.festival;
    const event = state && activeFestival(state.mode, Date.now(), house.created);
    if (!state || event?.phase !== 'during' || event.key !== key)
      return { ok: false, code: 'festival_inactive' } as const;
    const before = state.progress?.[key] ?? 0;
    const mask = before | (1 << item);
    if (before !== mask) {
      // Keep the last 32 occurrences in first-contribution order, with no contributor identity or timestamps.
      const progress = { ...state.progress, [key]: mask };
      this.saveFestival(house, { mode: state.mode, progress: Object.fromEntries(Object.entries(progress).slice(-32)) });
    }
    return { ok: true } as const;
  }

  /** Owner only: disconnect everyone and erase the house. The Worker then wipes its tables, bank and files. */
  async destroy(by: string, name: string): Promise<{ ok: true } | { ok: false; code: string }> {
    const house = this.house();
    if (!house) return { ok: false, code: 'no_house' };
    if (this.memberRow(by)?.role !== 'owner') return { ok: false, code: 'owner_only' };
    if (name.trim() !== house.name) return { ok: false, code: 'name_mismatch' };
    await this.eraseHouse('owner');
    return { ok: true };
  }

  // ---------- activity and operator tools ----------
  // No house is ever erased for being idle: only its owner or the operator erase one.
  /** When a member last used the house (the creation time for houses from before this was recorded). */
  private lastActive(): number {
    return Number(this.kv('active') ?? this.house()?.created ?? 0);
  }

  /** A member used the house: note it, and tell the directory (for the operator's list), at most every few hours. */
  private async touch(now: number, house: HouseInfo) {
    if (now - Number(this.kv('active') ?? 0) < ACTIVE_STEP_MS) return;
    this.setKv('active', String(now));
    try {
      await directory(this.env).touch({ id: house.id, name: house.name, created: house.created, active: now });
    } catch {
      console.error(JSON.stringify({ msg: 'directory touch failed' }));
    }
  }

  /** Disconnect everyone and erase the house with its tables, chips and files, then drop it from the directory. */
  private async eraseHouse(reason: 'owner' | 'admin') {
    const house = this.house();
    if (!house) return;
    const people = this.mail().on
      ? this.sql.exec<{ uid: string }>('SELECT uid FROM members WHERE banned = 0').toArray()
      : [];
    await wipeHouseParts(this.env, house.id);
    for (const { ws, p } of this.peers()) {
      this.gone.add(ws);
      this.sfu.drop(p.sfu);
    }
    this.positions?.clear();
    this.outbox.clear();
    await wipeStorage(this.ctx, () => this.migrate());
    await directory(this.env).remove(house.id);
    console.log(JSON.stringify({ msg: 'house erased', house: house.id, reason }));
    if (people.length)
      await mailOffice(this.env)
        .mailPost(
          null,
          people.map(({ uid }) => ({
            uid,
            draft: {
              id: `${house.id}:gone`,
              about: 'house',
              place: house.name,
              subject: `บ้าน “${house.name}” ถูกลบแล้ว`,
              title: 'บ้านนี้ถูกลบแล้ว',
              lines: [
                `${reason === 'owner' ? 'เจ้าของบ้าน' : 'ผู้ดูแลเว็บ'}ลบบ้านนี้ ข้อความ ไฟล์ งาน และข้อมูลอื่นในบ้านถูกลบไปด้วย กู้คืนไม่ได้`,
              ],
            },
          })),
        )
        .catch(() => undefined);
  }

  /** Internal migration only. Keep bans in the erasure index, never in the visible list. */
  async memberPage(after: number) {
    const rows = this.sql
      .exec<{ n: number; uid: string }>(
        'SELECT rowid AS n, uid FROM members WHERE rowid > ? ORDER BY rowid LIMIT 21',
        after,
      )
      .toArray();
    return { uids: rows.slice(0, 20).map(({ uid }) => uid), next: rows.length > 20 ? rows[19]!.n : null };
  }

  /** Reuse today's visitor set. No second membership history survives a removal or erasure. */
  // ---------- operator: replace the rooms with a plan, once (dry run, apply, restore) ----------

  /**
   * Operator tool. Every room of the house goes (soft-deleted, recoverable like room.unplan), the plan is placed, and each
   * claimed desk whose chair stood in a deleted room moves, with all the pieces put on it (decor.desk = its chair), to a free
   * desk spot of the new plan: the owner is kept and so is every piece's offset from the chair. A claimed desk with no spot is
   * released and its pieces stay recoverable. `apply: false` runs the same steps and rolls them back, so it only counts.
   */
  async replanHouse(planId: string, apply: boolean, flag?: string): Promise<ReplanResult> {
    const plan = planById(planId, this.mapVer());
    if (!this.house() || !plan) return { ok: false, reason: 'bad_plan' };
    const sentinel = new Error('rollback');
    const run = (keep: boolean): ReplanResult => {
      let out: ReplanResult = { ok: false, reason: 'failed' };
      try {
        this.ctx.storage.transactionSync(() => {
          out = this.replanInTx(plan, Date.now(), keep, flag);
          if (!keep || !out.ok) throw sentinel;
        });
      } catch (e) {
        if (e !== sentinel) throw e;
      }
      return out;
    };
    const dry = run(false);
    if (!apply || !dry.ok) return dry;
    // the tables of board-game sets in the rooms close with them; a game running at one stops everything
    const reason = await this.closeSetsInRooms(this.layout().rooms);
    if (reason) return { ok: false, reason };
    const done = run(true);
    if (!done.ok) return done;
    this.broadcast({ v: 1, t: 'layout', layout: this.bumpLayout(), by: 0, did: 'prefab' });
    this.roomHistoryChanged();
    this.broadcast({ v: 1, t: 'decor.batch', decor: this.decor(), gone: [] });
    this.broadcast({ v: 1, t: 'desks', desks: this.deskList() });
    for (const [zone, meet] of Object.entries(this.meetsOf(Date.now())))
      this.broadcast({ v: 1, t: 'mt.room', zone, meet });
    return { ...done, applied: true };
  }

  private replanInTx(plan: Plan, now: number, keep: boolean, flag?: string): ReplanResult {
    const sql = this.sql;
    const layout = this.layout();
    const going = layout.rooms.map((r) => r.id);
    const maxOf = (t: string) => sql.exec<{ m: number }>(`SELECT COALESCE(MAX(id), 0) AS m FROM ${t}`).one().m;
    const report: ReplanReport = {
      rooms: layout.rooms.length,
      walls: 0,
      doors: 0,
      decor: 0,
      tables: 0,
      privateRooms: layout.rooms.filter((r) => r.priv || r.owner).length,
      desksMoved: 0,
      itemsMoved: 0,
      desksReleased: 0,
      spots: 0,
    };
    // the claimed desks whose chair stands in these rooms, with their pieces, before anything is hidden
    const live = this.decor();
    const byRoom = groupDecor(layout.rooms, live);
    const inRooms = new Set(byRoom.flatMap((group) => group.map((d) => d.id)));
    report.tables = this.openSetTablesOf([...inRooms]).length;
    // what stands outside the rooms but where the plan's rooms and corridors will be: it goes too (a desk moves like the others)
    const footprint = [...plan.corridors, ...plan.rooms.map((r) => planRoom(r)!.rect)];
    const inFootprint = new Set(groupDecor(footprint, live).flatMap((group) => group.map((d) => d.id)));
    for (const id of inRooms) inFootprint.delete(id);
    const roomOfChair = new Map<number, (typeof layout.rooms)[number]>();
    // a chair's place among the desk seats of its room, in reading order (the 1st desk, the 3rd ...)
    const seatNo = new Map<number, number>();
    {
      const tables = deskTables(live);
      for (const [index, room] of layout.rooms.entries()) {
        const rows = byRoom[index]!;
        const seats = rows.filter((d) => isOfficeChair(d.item) && tables.has(d)).sort((a, b) => a.y - b.y || a.x - b.x);
        for (const [i, d] of seats.entries()) seatNo.set(d.id, i);
        for (const d of rows) roomOfChair.set(d.id, room);
      }
    }
    const deskItems = new Map<number, { id: number; x: number; y: number }[]>();
    for (const { desk, id, x, y } of live) {
      if (desk === undefined) continue;
      const items = deskItems.get(desk) ?? [];
      items.push({ id, x, y });
      deskItems.set(desk, items);
    }
    const claimed = sql
      .exec<{ id: number; owner: string; item: string; x: number; y: number; turn: number; flip: number }>(
        'SELECT c.id, d.owner, c.item, c.x, c.y, c.turn, c.flip FROM desks d JOIN decor c ON c.id = d.chair WHERE c.gone_with IS NULL ORDER BY c.id',
      )
      .toArray()
      .filter((c) => inRooms.has(c.id) || inFootprint.has(c.id))
      .map((c) => ({
        ...c,
        items: deskItems.get(c.id) ?? [],
      }));
    const hiddenDecor = new Set<number>();
    // All old rooms go. A piece shared by two of them is hidden by the first
    // room only, just as when re-reading the shrinking live set after each write.
    for (const [index, room] of layout.rooms.entries()) {
      sql.exec('UPDATE rooms SET deleted_at = ? WHERE id = ?', now, room.id);
      for (const s of wallsOfRoom(layout, room)) {
        sql.exec('UPDATE walls SET gone_with = ? WHERE id = ?', room.id, s.id);
        report.walls++;
      }
      for (const { id } of byRoom[index]!) {
        if (hiddenDecor.has(id)) continue;
        hiddenDecor.add(id);
        sql.exec('UPDATE decor SET gone_with = ? WHERE id = ?', room.id, id);
      }
      const out = new Set(doorsGoingWith(layout, room, going).map((d) => d.id));
      for (const d of layout.doors ?? []) if (containsRect(room, d)) out.add(d.id);
      for (const id of out) sql.exec('UPDATE doors SET gone_with = ? WHERE id = ?', room.id, id);
      report.doors += out.size;
    }
    // the strays are recoverable as long as the rooms are: they carry the first room's id (a bin id of 0 would be emptied in
    // minutes); a house with no room at all keeps them in the bin
    const strayId = going[0] ?? 0;
    const strays = [...inFootprint];
    for (const id of strays) {
      hiddenDecor.add(id);
      sql.exec(
        'UPDATE decor SET gone_with = ?, gone_at = ?, gone_by = ? WHERE id = ? AND gone_with IS NULL',
        strayId,
        now,
        'house',
        id,
      );
    }
    report.decor = hiddenDecor.size;
    const fuseBefore = this.kv('fuse');
    const after = this.layout();
    const c = checkPlan(after, this.anchors(), { t: 'room.plan', plan: plan.id }, MAX_DECOR);
    if (!c.ok) return { ok: false, reason: c.reason };
    const before = {
      land: maxOf('land'),
      corridors: maxOf('corridors'),
      rooms: maxOf('rooms'),
      walls: maxOf('walls'),
      doors: maxOf('doors'),
      decor: maxOf('decor'),
    };
    const { placed } = this.insertPlan(plan, after, 'house', now);
    // the free desk spots: a chair of the new plan with a desk in front of it, in reading order
    const fresh = this.decorByIds(placed);
    const freshTables = deskTables(fresh);
    const spots = fresh
      .filter((d) => isOfficeChair(d.item) && freshTables.has(d))
      .sort((a, b) => a.y - b.y || a.x - b.x);
    report.spots = spots.length;
    const face = (d: { item: string; turn?: number; flip?: boolean }) => officeChairFace(d.item, d.turn, d.flip);
    const moves: { from: number; to: number; owner: string; items: { id: number; x: number; y: number }[] }[] = [];
    const released: { chair: number; owner: string }[] = [];
    const free = [...spots];
    const reading = (a: { x: number; y: number }, b: { x: number; y: number }) => a.y - b.y || a.x - b.x;
    // room to room: an old room with claimed desks pairs with a new room of the same kind that has desk spots (the same name
    // first, else in reading order of the rooms), and its desks in reading order take that room's spots in reading order
    const kind = (r: { priv?: boolean | number; meet?: boolean | number }) => (r.priv ? 'p' : r.meet ? 'm' : 'o');
    const builtRooms = sql
      .exec<{ id: number; name: string; x: number; y: number; w: number; h: number; priv: number; meet: number }>(
        'SELECT id, name, x, y, w, h, priv, meet FROM rooms WHERE id > ? AND deleted_at IS NULL ORDER BY id',
        before.rooms,
      )
      .toArray();
    const spotsByRoom = groupDecor(builtRooms, spots);
    const newRooms = builtRooms
      .map((r, i) => ({ ...r, spots: spotsByRoom[i]! }))
      .filter((r) => r.spots.length)
      .sort(reading);
    const taken = new Set<number>();
    const target = new Map<number, (typeof spots)[number]>();
    const oldRooms = [...new Set(claimed.map((c) => roomOfChair.get(c.id)).filter((r) => !!r))].sort(reading);
    for (const old of oldRooms) {
      const mine = claimed.filter((c) => roomOfChair.get(c.id) === old).sort(reading);
      const cand = newRooms.filter((r) => !taken.has(r.id) && kind(r) === kind(old!));
      const pair = cand.find((r) => r.name === old!.name) ?? cand[0];
      if (!pair) continue;
      taken.add(pair.id);
      // (a spot is given once: a desk whose own place is already taken, or that has none, waits for the fallback below)
      const used = new Set<(typeof spots)[number]>();
      for (const c of mine) {
        const n = seatNo.get(c.id);
        const sp = n === undefined ? undefined : pair.spots[n];
        if (sp && !used.has(sp)) {
          used.add(sp);
          target.set(c.id, sp);
        }
      }
    }
    for (const sp of target.values()) {
      const at = free.indexOf(sp);
      if (at >= 0) free.splice(at, 1);
    }
    for (const cl of claimed) {
      const f = face({ item: cl.item, turn: cl.turn, flip: !!cl.flip });
      // no counterpart or no spot left in it: any remaining spot, one facing the same way first
      let spot = target.get(cl.id);
      if (!spot && free.length) {
        spot = free.splice(
          Math.max(
            0,
            free.findIndex((s) => face(s) === f),
          ),
          1,
        )[0]!;
      }
      sql.exec('DELETE FROM desks WHERE chair = ?', cl.id);
      if (!spot) {
        released.push({ chair: cl.id, owner: cl.owner });
        report.desksReleased++;
        continue;
      }
      sql.exec('INSERT OR REPLACE INTO desks(chair, owner) VALUES (?, ?)', spot.id, cl.owner);
      // (a spot facing another way turns the offsets with the chair: a piece on its right stays on its right)
      const toFace = face(spot);
      for (const it of cl.items) {
        const o = turnOffset(f, toFace, it.x - cl.x, it.y - cl.y);
        sql.exec(
          'UPDATE decor SET x = ?, y = ?, desk = ?, gone_with = NULL WHERE id = ?',
          spot.x + o.dx,
          spot.y + o.dy,
          spot.id,
          it.id,
        );
      }
      moves.push({ from: cl.id, to: spot.id, owner: cl.owner, items: cl.items });
      report.desksMoved++;
      report.itemsMoved += cl.items.length;
    }
    report.decor -= report.itemsMoved;
    if (keep) {
      // the one-off is marked done in the same transaction, so it can never run twice
      if (flag) this.setKv(flag, '1');
      // what the house's older plans left behind (corridors, walls, doors, land, pieces outside the plan) goes too, as
      // fixPlanArea does; replanRestore undoes it first
      this.fixInTx(plan, now);
      const ids = (t: string, b: number) =>
        sql
          .exec<{ id: number }>(`SELECT id FROM ${t} WHERE id > ?`, b)
          .toArray()
          .map((r) => r.id);
      this.setKv(
        'replan_last',
        JSON.stringify({
          at: now,
          rooms: going,
          strays,
          fuseBefore: fuseBefore ?? null,
          added: {
            land: ids('land', before.land),
            corridors: ids('corridors', before.corridors),
            rooms: ids('rooms', before.rooms),
            walls: ids('walls', before.walls),
            doors: ids('doors', before.doors),
            decor: ids('decor', before.decor),
          },
          moves,
          released,
        }),
      );
    }
    return { ok: true, report, applied: false };
  }

  /** Undo the last replace (within UNDO_MS): the old rooms, walls, doors and furniture come back, the plan goes, desks return. */
  async replanRestore(): Promise<ReplanRestoreResult> {
    const raw = this.kv('replan_last');
    if (!raw) return { ok: false, reason: 'none' };
    const r = JSON.parse(raw) as {
      at: number;
      rooms: number[];
      strays?: number[];
      fuseBefore: string | null;
      added: Record<'land' | 'corridors' | 'rooms' | 'walls' | 'doors' | 'decor', number[]>;
      moves: { from: number; to: number; owner: string; items: { id: number; x: number; y: number }[] }[];
      released: { chair: number; owner: string }[];
    };
    if (Date.now() - r.at > UNDO_MS) return { ok: false, reason: 'expired' };
    const sql = this.sql;
    const marks = (a: number[]) => a.map(() => '?').join(',');
    const gone: number[] = [];
    this.ctx.storage.transactionSync(() => {
      this.fixRestoreInTx();
      for (const m of r.moves) {
        sql.exec('DELETE FROM desks WHERE chair = ?', m.to);
        sql.exec('INSERT OR REPLACE INTO desks(chair, owner) VALUES (?, ?)', m.from, m.owner);
        for (const it of m.items)
          sql.exec('UPDATE decor SET x = ?, y = ?, desk = ? WHERE id = ?', it.x, it.y, m.from, it.id);
      }
      for (const x of r.released)
        sql.exec('INSERT OR REPLACE INTO desks(chair, owner) VALUES (?, ?)', x.chair, x.owner);
      for (let i = 0; i < (r.strays ?? []).length; i += 50) {
        const part = r.strays!.slice(i, i + 50);
        sql.exec(
          `UPDATE decor SET gone_with = NULL, gone_at = NULL, gone_by = NULL WHERE id IN (${marks(part)})`,
          ...part,
        );
      }
      for (const [t, ids] of Object.entries(r.added)) {
        if (!ids.length) continue;
        if (t === 'decor') gone.push(...ids);
        for (let i = 0; i < ids.length; i += 50) {
          const part = ids.slice(i, i + 50);
          sql.exec(`DELETE FROM ${t} WHERE id IN (${marks(part)})`, ...part);
        }
      }
      if (r.rooms.length) {
        sql.exec(`UPDATE rooms SET deleted_at = NULL WHERE id IN (${marks(r.rooms)})`, ...r.rooms);
        for (const t of ['walls', 'doors', 'decor'])
          sql.exec(`UPDATE ${t} SET gone_with = NULL WHERE gone_with IN (${marks(r.rooms)})`, ...r.rooms);
      }
      // the moved pieces were hidden with their room: they are back where they were
      for (const m of r.moves)
        for (const it of m.items) sql.exec('UPDATE decor SET gone_with = NULL WHERE id = ?', it.id);
      if (r.fuseBefore !== '1') this.setKv('fuse', null);
      this.setKv('replan_last', null);
    });
    this.broadcast({ v: 1, t: 'layout', layout: this.bumpLayout(), by: 0, did: 'room.undo' });
    this.roomHistoryChanged();
    this.broadcast({ v: 1, t: 'decor.batch', decor: this.decor(), gone });
    this.broadcast({ v: 1, t: 'desks', desks: this.deskList() });
    for (const [zone, meet] of Object.entries(this.meetsOf(Date.now())))
      this.broadcast({ v: 1, t: 'mt.room', zone, meet });
    return { ok: true };
  }

  // ---------- operator: make a house's plan area match a fresh placement of the plan ----------

  /**
   * The plan's rooms are already placed (see replanHouse). Whatever else is in the house's layout that a fresh placement
   * would not have goes: a wall or door that is not one of the plan's (or is there twice) is hidden, a corridor that is not
   * one of the plan's is removed, land outside the plan's plots is cut away, and furniture on that land (or anywhere outside
   * the plan's plots and the building) is hidden. Rooms, claimed desks, the pieces on them and their notes are never touched:
   * land under a claimed desk's chair outside the plots stays (counted in `desksOutside`). All of it is recoverable with
   * fixPlanRestore for a day (hidden rows keep a marker; removed corridors and land are kept in kv).
   */
  async fixPlanArea(planId: string, apply: boolean, flag?: string) {
    const plan = planById(planId, this.mapVer());
    if (!this.house() || !plan) return { ok: false as const, reason: 'bad_plan' };
    const sentinel = new Error('rollback');
    const box: { r: ReturnType<SpaceDO['fixInTx']> } = { r: { ok: false, reason: 'failed' } };
    try {
      this.ctx.storage.transactionSync(() => {
        box.r = this.fixInTx(plan, Date.now(), flag);
        if (!apply || !box.r.ok) throw sentinel;
      });
    } catch (e) {
      if (e !== sentinel) throw e;
    }
    const r = box.r;
    if (!r.ok) return r;
    if (!apply) return { ok: true as const, report: r.report };
    this.broadcast({ v: 1, t: 'layout', layout: this.bumpLayout(), by: 0, did: 'prefab' });
    this.broadcast({ v: 1, t: 'decor.batch', decor: this.decor(), gone: r.hiddenDecor });
    return { ok: true as const, report: r.report, applied: true as const };
  }

  private fixInTx(
    plan: Plan,
    now: number,
    flag?: string,
  ): { ok: true; report: FixReport; hiddenDecor: number[] } | { ok: false; reason: string } {
    const sql = this.sql;
    const layout = this.layout();
    const placed = plan.rooms.map((r) => planRoom(r)!);
    const key = (r: TileRect) => `${r.x},${r.y},${r.w},${r.h}`;
    const planRooms = new Set(placed.map((p) => key(p.rect)));
    if (![...planRooms].every((k) => layout.rooms.some((q) => key(q) === k))) return { ok: false, reason: 'no_plan' };
    const others = layout.rooms.filter((q) => !planRooms.has(key(q)));
    const inOther = (r: TileRect) => others.some((q) => containsRect(q, r));
    const marks = (a: number[]) => a.map(() => '?').join(',');
    const hide = (table: 'walls' | 'doors', rows: { id: number }[] & TileRect[], want: TileRect[]) => {
      const wanted = new Set(want.map(key));
      const seen = new Set<string>();
      const ids: number[] = [];
      for (const r of rows) {
        if (inOther(r)) continue;
        const k = key(r);
        if (!wanted.has(k) || seen.has(k)) ids.push(r.id);
        else seen.add(k);
      }
      for (let i = 0; i < ids.length; i += 50) {
        const part = ids.slice(i, i + 50);
        sql.exec(`UPDATE ${table} SET gone_with = ? WHERE id IN (${marks(part)})`, FIX_GONE, ...part);
      }
      return ids;
    };
    const walls = hide(
      'walls',
      layout.walls as never,
      placed.flatMap((p) => p.walls),
    );
    const doors = hide(
      'doors',
      (layout.doors ?? []) as never,
      placed.flatMap((p) => p.doors),
    );

    // corridors: only the plan's, once each
    const wantC = new Set(plan.corridors.map(key));
    const seenC = new Set<string>();
    const corridors = sql
      .exec<{ id: number; x: number; y: number; w: number; h: number; floor: number; by: string; at: number }>(
        'SELECT id, x, y, w, h, floor, by, at FROM corridors ORDER BY id',
      )
      .toArray()
      .filter((c) => {
        const k = key(c);
        if (wantC.has(k) && !seenC.has(k)) {
          seenC.add(k);
          return false;
        }
        return true;
      });
    for (const c of corridors) sql.exec('DELETE FROM corridors WHERE id = ?', c.id);

    // claimed desks (chair and the pieces on it) are never hidden; the land under a chair outside the plots stays
    const claimedIds = new Set(
      sql
        .exec<{ chair: number }>('SELECT chair FROM desks')
        .toArray()
        .map((d) => d.chair),
    );
    const decorRows = sql
      .exec<{ id: number; x: number; y: number; desk: number | null }>(
        'SELECT id, x, y, desk FROM decor WHERE gone_with IS NULL',
      )
      .toArray();
    const protectedRow = (d: { id: number; desk: number | null }) =>
      claimedIds.has(d.id) || (d.desk !== null && claimedIds.has(d.desk));
    const tileOf = (d: { x: number; y: number }): TileRect => ({
      x: Math.floor(d.x / TILE),
      y: Math.floor((d.y - 1) / TILE),
      w: 1,
      h: 1,
    });
    const keepLand = [...plan.land];
    const building = FUSED_RECT;
    const desksOutside: number[] = [];
    for (const d of decorRows)
      if (protectedRow(d) && !keepLand.some((q) => containsFoot(q, d.x, d.y)) && !containsFoot(building, d.x, d.y)) {
        keepLand.push(tileOf(d));
        if (claimedIds.has(d.id)) desksOutside.push(d.id);
      }
    const hiddenDecor = decorRows
      .filter(
        (d) =>
          !protectedRow(d) && !keepLand.some((q) => containsFoot(q, d.x, d.y)) && !containsFoot(building, d.x, d.y),
      )
      .map((d) => d.id);
    for (let i = 0; i < hiddenDecor.length; i += 50) {
      const part = hiddenDecor.slice(i, i + 50);
      sql.exec(
        `UPDATE decor SET gone_with = ?, gone_at = ?, gone_by = ? WHERE id IN (${marks(part)})`,
        FIX_GONE,
        now,
        'house',
        ...part,
      );
    }

    // land: what lies inside the plan's plots stays (as pieces when a plot of the house crossed the edge)
    const landRemoved: { id: number; x: number; y: number; w: number; h: number; by: string; at: number }[] = [];
    const landAdded: number[] = [];
    let landCut = 0;
    for (const row of sql
      .exec<{ id: number; x: number; y: number; w: number; h: number; by: string; at: number }>(
        'SELECT id, x, y, w, h, by, at FROM land ORDER BY id',
      )
      .toArray()) {
      const pieces: TileRect[] = [];
      for (const k of keepLand) {
        const i = intersection(row, k);
        if (i) pieces.push(...tilesNotCovered(i, pieces));
      }
      if (pieces.length === 1 && key(pieces[0]!) === key(row)) continue;
      landRemoved.push(row);
      sql.exec('DELETE FROM land WHERE id = ?', row.id);
      landCut++;
      for (const q of pieces)
        landAdded.push(
          sql
            .exec<{ id: number }>(
              'INSERT INTO land(x, y, w, h, by, at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id',
              q.x,
              q.y,
              q.w,
              q.h,
              row.by,
              row.at,
            )
            .one().id,
        );
    }
    const report = {
      walls: walls.length,
      doors: doors.length,
      corridors: corridors.length,
      landCut,
      decor: hiddenDecor.length,
      desksOutside: desksOutside.length,
    };
    // (nothing to undo: leave an earlier stash, such as the one a replan made, as it is)
    if (walls.length || doors.length || hiddenDecor.length || corridors.length || landRemoved.length)
      this.setKv(
        'replan_fix_last',
        JSON.stringify({ at: now, walls, doors, decor: hiddenDecor, corridors, landRemoved, landAdded }),
      );
    if (flag) this.setKv(flag, '1');
    return { ok: true, report, hiddenDecor };
  }

  /** Undo fixPlanArea (within a day): hidden pieces are back, removed corridors and land restored. */
  async fixPlanRestore() {
    let out: { ok: true } | { ok: false; reason: string } = { ok: false, reason: 'none' };
    this.ctx.storage.transactionSync(() => {
      out = this.fixRestoreInTx();
    });
    if (!out.ok) return out;
    this.broadcast({ v: 1, t: 'layout', layout: this.bumpLayout(), by: 0, did: 'room.undo' });
    this.broadcast({ v: 1, t: 'decor.batch', decor: this.decor(), gone: [] });
    return { ok: true as const };
  }

  private fixRestoreInTx(): { ok: true } | { ok: false; reason: string } {
    const raw = this.kv('replan_fix_last');
    if (!raw) return { ok: false, reason: 'none' };
    const r = JSON.parse(raw) as {
      at: number;
      walls: number[];
      doors: number[];
      decor: number[];
      corridors: { id: number; x: number; y: number; w: number; h: number; floor: number; by: string; at: number }[];
      landRemoved: { id: number; x: number; y: number; w: number; h: number; by: string; at: number }[];
      landAdded: number[];
    };
    if (Date.now() - r.at > UNDO_MS) return { ok: false, reason: 'expired' };
    const sql = this.sql;
    const marks = (a: number[]) => a.map(() => '?').join(',');
    const chunks = (a: number[]) =>
      Array.from({ length: Math.ceil(a.length / 50) }, (_, i) => a.slice(i * 50, i * 50 + 50));
    for (const part of chunks(r.landAdded)) sql.exec(`DELETE FROM land WHERE id IN (${marks(part)})`, ...part);
    for (const l of r.landRemoved)
      sql.exec(
        'INSERT INTO land(id, x, y, w, h, by, at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        l.id,
        l.x,
        l.y,
        l.w,
        l.h,
        l.by,
        l.at,
      );
    for (const c of r.corridors)
      sql.exec(
        'INSERT INTO corridors(id, x, y, w, h, floor, by, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        c.id,
        c.x,
        c.y,
        c.w,
        c.h,
        c.floor,
        c.by,
        c.at,
      );
    for (const t of ['walls', 'doors'] as const)
      for (const part of chunks(r[t]))
        sql.exec(`UPDATE ${t} SET gone_with = NULL WHERE gone_with = ? AND id IN (${marks(part)})`, FIX_GONE, ...part);
    for (const part of chunks(r.decor))
      sql.exec(
        `UPDATE decor SET gone_with = NULL, gone_at = NULL, gone_by = NULL WHERE gone_with = ? AND id IN (${marks(part)})`,
        FIX_GONE,
        ...part,
      );
    this.setKv('replan_fix_last', null);
    return { ok: true };
  }

  async monitorDetail() {
    if (!this.house()) return null;
    const day = Math.floor(Date.now() / 86400000);
    const cohorts = this.sql
      .exec<{ age: number; members: number; returned: number }>(
        `SELECT ? - CAST(m.joined/86400000 AS INTEGER) age, COUNT(*) members, COUNT(v.uid) returned
       FROM members m LEFT JOIN house_visit v ON m.uid=v.uid AND v.day=?
       WHERE m.banned=0 AND CAST(m.joined/86400000 AS INTEGER) IN (?,?,?) GROUP BY age`,
        day,
        day,
        day - 1,
        day - 7,
        day - 30,
      )
      .toArray();
    const { zones, meetingSizes } = presenceCounts(this.peers(), this.meetZones());
    const joins = this.sql
      .exec<{ day: number; count: number }>(
        `SELECT ${thaiDay('joined')} day,COUNT(*) count FROM members WHERE banned=0 GROUP BY 1 ORDER BY 1 DESC LIMIT ?`,
        HISTORY_DAYS,
      )
      .toArray();
    const storage = houseLimits(this.sql)?.storageMB;
    return {
      ...(storage && { quota: storage * 1_000_000 }),
      cohorts,
      zones,
      joins,
      meetingSizes,
    };
  }

  /** Only the Worker uses these ephemeral IDs to deduplicate a live reading. */
  async livePresence() {
    const peers = this.peers();
    const { zones, meetingSizes, microphones, cameras, shares } = presenceCounts(peers, this.meetZones());
    return {
      users: [...new Set(peers.map(({ p }) => p.uid))],
      connections: peers.length,
      rooms: meetingSizes.length,
      meeting: zones.meeting,
      microphones,
      cameras,
      shares,
      games: this.tableList().filter((t) => t.live).length,
    };
  }

  /** What the directory has confirmed to this instance; nothing while a note is on its way or after one failed. */
  private occupancyTold?: boolean;

  /** Tell the directory whether anybody is here, when that is not what it has confirmed already. */
  private notePresence(occupied: boolean) {
    const id = this.house()?.id;
    if (!id || this.occupancyTold === occupied) return;
    this.occupancyTold = undefined;
    const version = Number(this.kv('monitorRevision') ?? 0) + 1;
    this.setKv('monitorRevision', String(version));
    this.ctx.waitUntil(
      directory(this.env)
        .occupancy(id, version, occupied)
        .then(() => {
          // an answer that a later note has overtaken says nothing about now
          if (this.kv('monitorRevision') === String(version)) this.occupancyTold = occupied;
        })
        .catch(() => undefined),
    );
  }

  private count(values: Counters) {
    if (monitoring(this.env))
      this.ctx.waitUntil(
        directory(this.env)
          .count(values)
          .catch(() => undefined),
      );
  }

  // ---------- usage (ADR 0028): per-person counts and seconds by day, written to this house's SQLite only ----------
  /** Kept only where the monitor can be read. */
  private tracking() {
    return monitoring(this.env);
  }

  private zoneKind(zone: string, meetings = new Set(this.meetZones())) {
    if (inTheOpen(zone)) return 'yard';
    return meetings.has(zone) ? 'meeting' : isPrivateZone(zone) ? 'private' : 'common';
  }

  /** What a socket's time counts as right now. */
  private usageKeys(
    p: Pick<Peer, 'zone' | 'mic' | 'cam' | 'share' | 'status' | 'call' | 'pair' | 'grp' | 'desk'>,
    meetings?: Set<string>,
  ) {
    const keys = [`z.${this.zoneKind(p.zone, meetings)}`];
    if (p.mic) keys.push('mic');
    if (p.cam) keys.push('cam');
    if (p.share) keys.push('share');
    if (p.status === 'away') keys.push('away');
    if (p.call || p.pair || p.grp) keys.push('talk');
    if (p.desk) keys.push('desk');
    return keys;
  }

  /** Count something this socket did or carried, on the socket itself (the caller saves the attachment). */
  private tally(p: Peer, at: number, values: Record<string, number>) {
    if (p.use && thaiMidnight(p.use.at) !== thaiMidnight(at)) this.countTotals(this.writeTally(p));
    p.use ??= { at, n: {} };
    addTally(p.use, values);
  }

  /** Write what a socket counted (the caller saves the attachment). Returns its part of the house-wide counters. */
  private writeTally(p: Peer) {
    const use = p.use;
    delete p.use;
    if (!use || !this.memberRow(p.uid)) return null;
    addUsage(this.sql, p.uid, use.at, use.n);
    return houseTotals(use.n);
  }

  private countTotals(totals: Counters | null) {
    if (totals && Object.values(totals).some(Boolean)) this.count(totals);
  }

  /**
   * Count this socket's time since its last count under its current state (the caller saves the attachment). `end` is
   * earlier than `now` for a socket that went silent.
   */
  private usageSpan(p: Peer, now: number, end = now, meetings?: Set<string>) {
    if (p.ua === undefined) return;
    const from = p.ua;
    p.ua = now;
    if (end <= from) return;
    const keys = this.usageKeys(p, meetings);
    const sec = Math.round((end - from) / 1000);
    const values = Object.fromEntries(keys.map((key) => [key, sec]));
    if (thaiMidnight(from) === thaiMidnight(end)) return this.tally(p, from, values);
    // over midnight: a row for each day
    if (!this.memberRow(p.uid)) return;
    addSpan(this.sql, p.uid, from, end, keys);
    this.countTotals(houseTotals(values));
  }

  /** This socket used a feature. */
  private used(ws: WebSocket, me: Peer, key: string | undefined, now: number) {
    if (!key || !this.tracking()) return;
    this.tally(me, now, { [`f.${key}`]: 1 });
    ws.serializeAttachment(me);
  }

  /** A feature used by a request, without a socket to count it on. */
  private feature(uid: string, key: string, now: number) {
    if (this.tracking()) addUsage(this.sql, uid, now, { [`f.${key}`]: 1 });
  }

  /** When these sockets' open spans and tallies have to be written: USAGE_FLUSH_MS after the first of them began. */
  private usageDue(tabs: readonly { p: Peer }[]) {
    let first = Number.POSITIVE_INFINITY;
    for (const { p } of tabs) first = Math.min(first, p.ua ?? first, p.use?.at ?? first);
    return first + USAGE_FLUSH_MS;
  }

  /**
   * Write every open span and tally when they are due (the alarm), or now (`force`, before a reading). Also drops days
   * past the 90 kept, once a day.
   */
  private usageFlush(now: number, force = false) {
    if (!this.tracking()) return;
    const tabs = this.peers();
    if (!force && this.usageDue(tabs) > now) return;
    const spans: UsageSpan[] = [];
    const tallies: ({ uid: string } & Tally)[] = [];
    const people = new Set<string>();
    const meetings = new Set(this.meetZones());
    for (const { p } of tabs) {
      people.add(p.uid);
      if (!this.memberRow(p.uid)) continue;
      if (p.use) tallies.push({ uid: p.uid, ...p.use });
      if (p.ua === undefined || now <= p.ua) continue;
      const flags = Number(p.mic) | (Number(p.cam) << 1) | (Number(p.share) << 2);
      spans.push({ uid: p.uid, from: p.ua, keys: this.usageKeys(p, meetings), flags });
    }
    const { people: counted, media } = sumUsage(spans, now, tallies);
    const totals = { ...media, netP2p: 0, netTurn: 0, netSfu: 0 };
    for (const { n } of tallies) houseTotals(n, totals);
    this.countTotals(totals);
    for (const { ws, p } of tabs) {
      if (p.ua === undefined && !p.use) continue;
      if (p.ua !== undefined) p.ua = now;
      delete p.use;
      ws.serializeAttachment(p);
    }
    for (const uid of people) personTime(this.sql, uid, now, false, counted.get(uid));
    const today = String(thaiMidnight(now));
    if (this.kv('usagePrune') !== today) {
      pruneUsage(this.sql, now);
      this.setKv('usagePrune', today);
    }
  }

  /** A round started or ended at a table: rounds per player, and the time of the round that ended. */
  private usageRound(report: TableReport, started: number | undefined, now: number) {
    if (!this.tracking()) return;
    const key = `round:${report.table}`;
    const raw = this.kv(key);
    if (raw && (started !== undefined || !report.live)) {
      const round = JSON.parse(raw) as UsageRound;
      this.sql.exec('DELETE FROM kv WHERE k = ?', key);
      for (const uid of round.uids)
        if (this.memberRow(uid))
          addSpan(this.sql, uid, round.at, Math.min(now, round.at + ROUND_MAX_MS), [`gt.${round.game}`]);
    }
    if (started === undefined || !report.live) return;
    const uids = report.players.flatMap((p) => (!p.bot && p.uid ? [p.uid] : []));
    for (const uid of uids) addUsage(this.sql, uid, started, { [`g.${report.game}`]: 1 });
    if (uids.length) this.setKv(key, JSON.stringify({ game: report.game, at: started, uids } satisfies UsageRound));
  }

  /** A tab's media bytes since its last report: at most one a minute per socket, counted per person and house-wide. */
  private netReport(ws: WebSocket, me: Peer, report: NetReport, now: number) {
    if (!this.tracking() || (me.netAt && now - me.netAt < 50_000)) return;
    me.netAt = now;
    this.tally(me, now, netValues(report));
    ws.serializeAttachment(me);
  }

  /** The operator's monitor: this house's usage since a day, with open spans and tallies written first. */
  async usageReport(since: number) {
    if (!this.house()) return null;
    const now = Date.now();
    this.usageFlush(now, true);
    pruneUsage(this.sql, now);
    return readUsage(this.sql, since);
  }

  /** Operator: a summary without any chat or member details. */
  async adminInfo(): Promise<
    | (HouseInfo & {
        active: number;
        members: number;
        banned: number;
        online: number;
        onlineUsers: number;
        daily: number;
        storageBytes: number;
      })
    | null
  > {
    const house = this.house();
    if (!house) return null;
    const counts = this.sql
      .exec<{ members: number; banned: number }>(
        'SELECT COUNT(*) FILTER (WHERE banned = 0) AS members, COUNT(*) FILTER (WHERE banned = 1) AS banned FROM members',
      )
      .one();
    const sockets = this.ctx.getWebSockets();
    const people = new Set<string>();
    for (const ws of sockets) if (!this.gone.has(ws)) people.add(this.routeOf(ws).uid);
    return {
      ...house,
      ...counts,
      active: this.lastActive(),
      online: sockets.length,
      onlineUsers: people.size,
      daily: dailyVisitors(this.sql, Date.now()),
      storageBytes: this.sql.databaseSize,
    };
  }

  /** Operator: erase the whole house. */
  async adminErase(): Promise<boolean> {
    if (!this.house()) return false;
    await this.eraseHouse('admin');
    return true;
  }

  /**
   * Operator: carry out an erasure request (PDPA section 33), including for people who were removed and can no
   * longer reach the house. A ban stays in force, but under a neutral name.
   */
  async adminForget(uid: string): Promise<{ ok: true } | { ok: false; code: string }> {
    if (!this.house()) return { ok: false, code: 'no_house' };
    const row = this.memberRow(uid);
    if (row?.role === 'owner') return { ok: false, code: 'owner_cannot_leave' };
    if (row && !row.banned) return this.forget(uid);
    this.clearJournal(uid);
    this.eraseActivities(uid);
    this.eraseContent(uid);
    if (row)
      this.sql.exec(
        'UPDATE members SET name = ?, look = ? WHERE uid = ?',
        'ลบข้อมูลแล้ว',
        JSON.stringify(DEFAULT_LOOK),
        uid,
      );
    this.broadcast({ v: 1, t: 'purge', uid });
    this.broadcast({ v: 1, t: 'music', st: this.music(), now: Date.now() });
    return { ok: true };
  }

  // Activity state lives in the existing per-house kv table. Only projections leave the DO.
  private activityState<K extends ActivityKey>(key: K): ActivityStates[K] {
    const saved = this.kv(`activities:${key}`);
    if (saved) return JSON.parse(saved) as ActivityStates[K];
    const create: { [A in ActivityKey]: () => ActivityStates[A] } = {
      office: initialOffice,
      social: initialSocial,
      life: initialLife,
    };
    return create[key]();
  }

  /** Pictures of vote options (file id → who uploaded it) in a social state. */
  private votePics(state: SocialState): Map<string, string> {
    const out = new Map<string, string>();
    for (const x of state.votes ?? [])
      if (x.type === 'choice') for (const o of x.options) if (o.pic) out.set(o.pic, x.uid);
    return out;
  }

  /** A picture can be shared by several notes, votes and chat messages. Keep it until the last reference goes. */
  private async dropUnusedPictures(gone: { id: string; uid: string }[], votes: Map<string, string>) {
    const house = this.house();
    if (!house) return;
    const free = gone.filter(
      (f) =>
        !votes.has(f.id) &&
        !this.sql.exec('SELECT 1 FROM chat WHERE fid = ? LIMIT 1', f.id).toArray().length &&
        !this.sql.exec('SELECT 1 FROM notes WHERE instr(pics, ?) > 0 LIMIT 1', `"${f.id}"`).toArray().length &&
        !this.sql.exec('SELECT 1 FROM note_comments WHERE pic = ? LIMIT 1', f.id).toArray().length,
    );
    if (!free.length) return;
    const removed = await this.env.FILES.get(this.env.FILES.idFromName(house.id)).removeOwned(free);
    if (removed.length) {
      await syncFileUsage(this.env, house.id);
      await this.filesRemoved(removed);
    }
  }

  private saveActivity<K extends ActivityKey>(key: K, state: ActivityStates[K], now: number) {
    const before = key === 'social' ? this.votePics(this.activityState('social')) : null;
    this.setKv(`activities:${key}`, JSON.stringify(state));
    if (before) {
      const after = this.votePics(state as SocialState);
      const gone = [...before].filter(([id]) => !after.has(id)).map(([id, uid]) => ({ id, uid }));
      if (gone.length) this.ctx.waitUntil(this.dropUnusedPictures(gone, after));
    }
    if (key === 'social') {
      const next = nextSocialAlarm(state as SocialState, now);
      this.setKv('activities:next', next === null ? null : String(next));
      this.scheduleAlarm();
    }
    const peers = this.peers();
    const social =
      key === 'social'
        ? prepareSocialViews(state as SocialState, now, voteCounts, pollIndex(peers), voteIndex(peers))
        : null;
    const office = key === 'office' ? officeFrames(state as OfficeState, now, peers.length) : null;
    for (const { ws, p } of peers) {
      if (social) this.send(ws, { v: 1, t: 'social.view', view: social(p.uid) });
      else if (key === 'life') this.send(ws, { v: 1, t: 'life.view', view: viewLife(state as LifeState, p.uid, now) });
      else if (office) this.sendRaw(ws, office(p.zone));
    }
  }

  private eraseActivities(uid: string) {
    const now = Date.now();
    for (const key of ['office', 'life', 'social'] as const) {
      const saved = this.kv(`activities:${key}`);
      if (!saved) continue;
      const clean =
        key === 'office'
          ? eraseOffice(JSON.parse(saved), uid)
          : key === 'life'
            ? eraseLife(JSON.parse(saved), uid)
            : eraseSocial(JSON.parse(saved), uid);
      if (JSON.stringify(clean) !== saved) this.saveActivity(key, clean, now);
    }
  }

  /** Read canonical booking data again after OAuth. No event titles, dates or recipients from the redirect. */
  async calendarBooking(uid: string, id: number) {
    const member = this.memberRow(uid);
    if (!member || member.banned) return null;
    const booking = this.activityState('office').bookings.find((b) => b.id === id && b.end > Date.now());
    if (!booking) return null;
    const room =
      booking.zone === MEET_ZONE
        ? 'ห้องประชุม'
        : this.layout().rooms.find((r) => r.meet && roomZone(r.id) === booking.zone)?.name;
    if (!room) return null;
    const { title, start, end } = booking;
    return { title, start, end, room };
  }

  private handleActivity(ws: WebSocket, me: Peer, m: Extract<SpaceClientMsg, { t: ActivityKey }>, now: number) {
    // option pictures must be this person's own picture files of this house: checked first, then the action runs
    const pics =
      m.t === 'social' && m.action.kind === 'choice.new' ? m.action.options.flatMap((o) => (o.pic ? [o.pic] : [])) : [];
    const house = pics.length ? this.house() : null;
    if (!pics.length || !house) return this.runActivity(ws, me, m, now);
    const files = this.env.FILES.get(this.env.FILES.idFromName(house.id));
    return void files
      .allPicturesOf(pics, me.uid)
      .catch(() => false)
      .then((ok) =>
        ok
          ? this.afterPictureCheck(ws, m)
          : this.send(ws, { v: 1, t: 'activity.error', message: 'ใช้รูปนี้ไม่ได้ ลองอัปโหลดใหม่' }),
      );
  }

  /** The socket may have left, or the member been removed or banned, while the pictures were checked. */
  private afterPictureCheck(ws: WebSocket, m: Extract<SpaceClientMsg, { t: ActivityKey }>) {
    if (this.gone.has(ws)) return;
    const me = ws.deserializeAttachment() as Peer;
    const row = this.memberRow(me.uid);
    if (!row || row.banned) return;
    this.runActivity(ws, me, m, Date.now());
  }

  private runActivity(ws: WebSocket, me: Peer, m: Extract<SpaceClientMsg, { t: ActivityKey }>, now: number) {
    const area = m.t;
    const staff = this.can(me.uid, area === 'office' ? 'build' : area === 'social' ? 'board' : 'decor');
    const peers = this.peers();
    const ctx: ActivityContext = {
      now,
      uid: me.uid,
      name: me.name,
      staff,
      owner: me.role === 'owner',
      zone: me.zone,
      online: [...new Set(peers.map(({ p }) => p.uid))],
      inZone: peers.filter(({ p }) => p.zone === me.zone).map(({ p }) => p.uid),
      looks: Object.fromEntries(peers.map(({ p }) => [p.uid, p.look])),
      members:
        area === 'social'
          ? this.sql
              .exec<{ uid: string }>('SELECT uid FROM members WHERE banned=0')
              .toArray()
              .map((r) => r.uid)
          : [],
      tables:
        area === 'social' && 'table' in m.action ? this.tablesFor(me.uid).filter((t) => !t.locked && !t.private) : [],
      meetingZones: area === 'office' ? this.meetZones().filter((z) => z !== MEET_ZONE || this.mapVer() === 'v1') : [],
      schedule: (at, note) =>
        at >= now && note.length <= 120 && !this.addEvent(me, { t: 'event.add', v: 1, at, note, game: 'hangout' }, now),
    };
    if (
      m.t === 'social' &&
      (m.action.kind === 'choice.new' || m.action.kind === 'signup.new' || m.action.kind === 'ask.new') &&
      m.action.share &&
      !this.fileTarget(me.uid, { ch: m.action.ch })
    )
      return this.send(ws, { v: 1, t: 'activity.error', message: 'แชร์การ์ดในห้องนี้ไม่ได้ ลองปิดการแชร์การ์ด' });
    const next =
      m.t === 'social'
        ? applySocial(this.activityState('social'), m.action, ctx)
        : m.t === 'office'
          ? applyOffice(this.activityState('office'), m.action, ctx, workerBooking)
          : applyLife(this.activityState('life'), m.action, ctx);
    if (typeof next === 'string') return this.send(ws, { v: 1, t: 'activity.error', message: next });
    if (new TextEncoder().encode(JSON.stringify(next)).length > 512 * 1024)
      return this.send(ws, { v: 1, t: 'activity.error', message: 'พื้นที่กิจกรรมเต็ม ลบรายการเก่าก่อน' });
    if (m.action.kind === 'book' && this.calendar().roomTaken(m.action.zone, m.action.start, m.action.end))
      return this.send(ws, { v: 1, t: 'activity.error', message: 'มีนัดในปฏิทินใช้ห้องนี้อยู่ เลือกเวลาอื่น' });
    this.saveActivity(area, next, now);
    if (area === 'office') this.calendarMoved();
    if (
      m.t === 'social' &&
      (m.action.kind === 'choice.new' || m.action.kind === 'signup.new' || m.action.kind === 'ask.new')
    )
      if (m.action.share)
        this.voteCard(me, m.action.ch, (next as SocialState).serial, m.action.kind, m.action.title, now);
  }

  /** The chat card of a new vote: a message whose `vote` id the client draws live from the social view. */
  private voteCard(me: Peer, ch: number, vote: number, kind: string, title: string, at: number) {
    const target = this.fileTarget(me.uid, { ch });
    if (!target) return;
    const mark = kind === 'choice.new' ? '📊' : kind === 'signup.new' ? '✋' : '❓';
    const text = `${mark} ${title}`;
    const row = this.sql
      .exec<{ id: number }>(
        "INSERT INTO chat(uid, name, text, scope, at, ch) VALUES (?, ?, ?, 'all', ?, ?) RETURNING id",
        me.uid,
        me.name,
        text,
        at,
        target.ch,
      )
      .one();
    this.sql.exec('INSERT INTO vote_cards(chat, vote) VALUES (?, ?)', row.id, vote);
    const msg: ChatMsg = { id: row.id, uid: me.uid, name: me.name, text, scope: 'all', at, vote };
    if (target.room) msg.ch = target.room.id;
    this.tellChannel(target.room, { v: 1, t: 'chat', msg });
  }

  private addEvent(me: Peer, m: Extract<SpaceClientMsg, { t: 'event.add' }>, now: number): string | null {
    const weeks = m.weeks ?? 1;
    const dates = eventDates(m.at, weeks, now - EVENT_LATE_MS, now + EVENT_HORIZON_MS);
    if (!dates) return 'bad_time';
    if (m.target) {
      if ('meet' in m.target) {
        const { meet } = m.target;
        if (m.game !== 'meeting' || !this.isMeetZone(meet) || (meet === MEET_ZONE && this.mapVer() !== 'v1'))
          return 'bad_destination';
      } else {
        const { table } = m.target;
        const conf = this.tableConfs().find((t) => t.table === table);
        if (
          !conf ||
          conf.access?.private ||
          !tableAdmits(conf.access, me.uid) ||
          (conf.game === 'dummy' || conf.game === 'pokdeng' ? conf.game : 'board') !== m.game
        )
          return 'bad_destination';
      }
    }
    const upcoming = this.sql
      .exec<{ n: number }>('SELECT COUNT(*) AS n FROM events WHERE at >= ?', now - EVENT_LATE_MS)
      .one().n;
    if (upcoming + weeks > MAX_EVENTS) return 'too_many_events';
    const ids = this.ctx.storage.transactionSync(() => insertSeries(this.sql, me, m, dates));
    const first = ids[0]!;
    this.sql.exec('DELETE FROM events WHERE at < ?', now - 7 * 86_400_000);
    // Starting within the reminder window: the announcement below is the reminder (and a push says it now).
    const soon = m.at - now <= REMIND_BEFORE_MS;
    if (soon) this.sql.exec('UPDATE events SET reminded = 1 WHERE id = ?', first);
    const event = this.event(first)!;
    if (m.at >= now) this.markDay(me.uid, 'active', now);
    // Each date has its own RSVP and reminder. Only announce the series once.
    for (const id of ids) this.broadcast({ v: 1, t: 'event', event: id === first ? event : this.event(id)! });
    // one that is over already, or one of many in a row, is put down without calling anybody
    const news = (this.eventNews.get(me.uid) ?? []).filter((t) => t > now - EVENT_NEWS_MS);
    if (m.at < now - 120_000 || news.length >= EVENT_NEWS) {
      this.scheduleAlarm();
      return null;
    }
    this.eventNews.set(me.uid, [...news, now]);
    if (event && soon && this.pushWanted()) {
      const mins = Math.max(1, Math.round((m.at - now) / 60_000));
      // people in the house see the new event (and a notice) already
      this.pushEvent(
        event,
        `📅 ${me.name} นัดวง${GAME_LABELS[m.game]} ${whenText(m.at)} (อีก ${mins} นาที)`,
        me.uid,
        false,
      );
    }
    this.notifyLine(
      `📅 ${me.name} นัดวง${GAME_LABELS[m.game]} ${whenText(m.at)}${m.note ? `\n${m.note}` : ''}\n${weeks > 1 ? `ทุกสัปดาห์ รวม ${weeks} ครั้ง\n` : ''}ตอบรับนัด: ${this.houseUrl()}?event=${first}`,
      LINE_NEWS_PER_DAY,
    );
    this.scheduleAlarm();
    return null;
  }

  // ---------- house journal ----------
  // The common case after the first public message costs no extra SQL. After hibernation the journal is authoritative.
  private readonly chatDay = new WeakMap<WebSocket, number>();
  private nearSeq = 0;

  // Separate keys let us list only the badges people chose to show, without reading other members' journals.
  private journal(uid: string): HouseJournal {
    return JSON.parse(this.kv(`journal:${uid}`) ?? '{}') as HouseJournal;
  }

  private memberBadges(): Record<string, HouseBadge> {
    const rows = this.sql.exec<{ uid: string; badge: HouseBadge }>(
      "SELECT substr(k, 7) AS uid, v AS badge FROM kv WHERE k GLOB 'badge:*'",
    );
    return Object.fromEntries(rows.toArray().map((r) => [r.uid, r.badge]));
  }

  private clearJournal(uid: string) {
    this.setKv(`journal:${uid}`, null);
    this.showBadge(uid, null);
  }

  private showBadge(uid: string, badge: HouseBadge | null) {
    const key = `badge:${uid}`;
    if (this.kv(key) === badge) return;
    this.setKv(key, badge);
    this.broadcast({ v: 1, t: 'journal.pin', uid, badge });
  }

  private markDay(uid: string, action: Exclude<JournalAction, 'thanks' | 'kind'>, now: number) {
    const before = this.journal(uid);
    const journal = recordJournal(before, action, houseDay(now));
    if (journal === before) return;
    this.setKv(`journal:${uid}`, JSON.stringify(journal));
    this.tellUser(uid, () => ({ v: 1, t: 'journal', journal }));
  }

  /** A new round with another member. No bots, spectators, solo play or late reports for people who left. */
  private gameDay(players: string[], started: number) {
    const members = [...new Set(players)].filter((uid) => {
      const row = this.memberRow(uid);
      return row && !row.banned && row.joined <= started;
    });
    if (members.length > 1) for (const uid of members) this.markDay(uid, 'games', started);
  }

  private journalMessage(
    ws: WebSocket,
    uid: string,
    m: Extract<SpaceClientMsg, { t: 'journal.pin' | 'journal.thank' }>,
    now: number,
  ) {
    const fail = (code: string) => this.send(ws, { v: 1, t: 'error', code });
    const member = this.memberRow(uid);
    if (!member || member.banned) return fail('not_allowed');
    const today = houseDay(now);
    const before = this.journal(uid);
    if (m.t === 'journal.pin') {
      if (m.badge && badgeProgress(before, m.badge, houseDay(member.joined), today).earned === undefined)
        return fail('badge_locked');
      return this.showBadge(uid, m.badge);
    }
    const target = this.memberRow(m.to);
    if (m.to === uid || !target || target.banned) return fail('thanks_target');
    const sent = recordJournal(before, 'thanks', today);
    if (sent === before) return fail('thanks_today');
    const other = this.journal(m.to);
    const received = recordJournal(other, 'kind', today);
    // Synchronous through both writes, even across tabs. Neither journal identifies the other person.
    this.ctx.storage.transactionSync(() => {
      this.setKv(`journal:${uid}`, JSON.stringify(sent));
      if (received !== other) this.setKv(`journal:${m.to}`, JSON.stringify(received));
    });
    this.tellUser(uid, () => ({ v: 1, t: 'journal', journal: sent, notice: 'sent' }));
    if (received !== other) this.tellUser(m.to, () => ({ v: 1, t: 'journal', journal: received, notice: 'received' }));
  }

  // ---------- roles ----------
  /** The house's roles, in the order the owner made them. */
  private roleDefs(): RoleDef[] {
    const raw = this.kv('roles');
    return raw ? (JSON.parse(raw) as RoleDef[]) : [];
  }

  private saveRoleDefs(list: RoleDef[]) {
    this.setKv('roles', JSON.stringify(list));
  }

  private knownRoles(): ReadonlySet<string> {
    return new Set(this.roleDefs().map((d) => d.id));
  }

  private roleIds(row: Pick<MemberRow, 'roles'>): string[] {
    return JSON.parse(row.roles || '[]');
  }

  private isCoOwner(row: Pick<MemberRow, 'roles'>): boolean {
    return this.roleIds(row).includes(CO_OWNER_ROLE_ID);
  }

  /** Drop deleted roles, but retain the appointment even though it has no editable definition. */
  private heldRoles(r: Pick<MemberRow, 'roles'>, known: ReadonlySet<string>): string[] {
    return this.roleIds(r).filter((id) => id === CO_OWNER_ROLE_ID || known.has(id));
  }

  /** What this person may do: everything for the owner, the union of their roles for a member, nothing for others. Read from the DB each time: roles change while sockets stay open. */
  private permsOfUid(uid: string): ReadonlySet<Perm> {
    const row = this.memberRow(uid);
    return row && !row.banned ? this.memberPerms(row) : new Set();
  }

  private memberPerms(row: MemberRow): ReadonlySet<Perm> {
    if (row.role === 'owner') return new Set(PERMS);
    const ids = this.roleIds(row);
    // permsOf iterates the current definitions, ignoring any role that no longer exists.
    return ids.length ? permsOf(this.roleDefs(), ids) : new Set();
  }

  private can(uid: string, perm: Perm): boolean {
    return this.permsOfUid(uid).has(perm);
  }

  /**
   * May this person change another person's owned room (its furniture, shape, voice, owner)? Only the owner, and those
   * who may both build and see everything private: owned rooms are private rooms, which is what mods could do before.
   */
  private overridesRooms(uid: string): boolean {
    const own = this.permsOfUid(uid);
    return own.has('build') && own.has('seeall');
  }

  /**
   * May this non-owner act on this person (kick them, change their roles)? Only on someone whose permissions are within
   * their own and who cannot kick or assign: two people with equal power never strip or remove each other, only the
   * owner does. One rule for both paths so they cannot drift.
   */
  private mayActOn(by: string, target: string): boolean {
    const theirs = this.permsOfUid(target);
    return canGrant(this.permsOfUid(by), { perms: [...theirs] }) && !theirs.has('kick') && !theirs.has('assign');
  }

  /** Who holds which roles, members with none left out. */
  private memberRoles(): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    const known = this.knownRoles();
    for (const r of this.sql.exec<Pick<MemberRow, 'uid' | 'roles'>>(
      "SELECT uid,roles FROM members WHERE banned = 0 AND roles != '[]'",
    )) {
      const held = this.heldRoles(r, known);
      if (held.length) out[r.uid] = held;
    }
    return out;
  }

  /** Only the permission to see every room can change channel visibility on a role update. */
  private visibleNow(affected?: string[]): Map<string, boolean> {
    const out = new Map<string, boolean>();
    if (affected) {
      for (const uid of affected) if (this.online(uid)) out.set(uid, this.can(uid, 'seeall'));
      return out;
    }
    for (const ws of this.ctx.getWebSockets()) {
      if (this.gone.has(ws)) continue;
      const uid = this.routeOf(ws).uid;
      if (!out.has(uid)) out.set(uid, this.can(uid, 'seeall'));
    }
    return out;
  }

  private tellVisibility(before: Map<string, boolean>) {
    let rooms: Channel[] | undefined;
    for (const [uid, was] of before) {
      const now = this.can(uid, 'seeall');
      if (now === was) continue;
      rooms ??= this.channels();
      const tabs = this.sockets(uid);
      for (const c of rooms) {
        if (c.members.includes(uid) || c.group) continue;
        const msg: SpaceServerMsg = now ? { v: 1, t: 'ch', channel: c } : { v: 1, t: 'ch.gone', id: c.id };
        const text = JSON.stringify(msg);
        for (const ws of tabs) this.sendRaw(ws, text);
      }
    }
  }

  /** Make a change to roles, then tell everyone connected: the definitions, whose roles moved, who now sees other chat rooms. */
  private changeRoles(event: HouseChange, change: () => string[]) {
    const before = this.visibleNow(
      'target' in event ? [event.target] : event.action === 'role.create' ? [] : undefined,
    );
    const moved = this.audited(event, change);
    const roles = this.roleDefs();
    this.broadcast({ v: 1, t: 'roledefs', roles });
    const known = new Set(roles.map((d) => d.id));
    for (const uid of moved) {
      const row = this.memberRow(uid);
      if (row && !row.banned) this.broadcast({ v: 1, t: 'mroles', uid, roles: this.heldRoles(row, known) });
    }
    this.tellVisibility(before);
    // Managers receive the access editor's lists. A connected member may have just gained or lost that role.
    if (this.tableConfs().some((c) => c.access)) this.broadcastTables();
  }

  /** Owner: make a role. */
  async createRole(by: string, input: RoleInput): Promise<{ ok: true; role: RoleDef } | { ok: false; code: string }> {
    if (this.memberRow(by)?.role !== 'owner') return { ok: false, code: 'owner_only' };
    const list = this.roleDefs();
    if (list.length >= MAX_ROLES) return { ok: false, code: 'too_many_roles' };
    if (list.some((r) => r.name.toLowerCase() === input.name.toLowerCase())) return { ok: false, code: 'name_taken' };
    const role: RoleDef = { id: newRoleId(list.map((r) => r.id)), ...input };
    this.changeRoles({ actor: by, action: 'role.create', role: role.id }, () => {
      this.saveRoleDefs([...list, role]);
      return [];
    });
    return { ok: true, role };
  }

  /** Owner: change a role's name, colour and permissions. */
  async updateRole(
    by: string,
    id: string,
    input: RoleInput,
  ): Promise<{ ok: true; role: RoleDef } | { ok: false; code: string }> {
    if (this.memberRow(by)?.role !== 'owner') return { ok: false, code: 'owner_only' };
    const list = this.roleDefs();
    if (!list.some((r) => r.id === id)) return { ok: false, code: 'no_role' };
    if (list.some((r) => r.id !== id && r.name.toLowerCase() === input.name.toLowerCase()))
      return { ok: false, code: 'name_taken' };
    const role: RoleDef = { id, ...input };
    this.changeRoles({ actor: by, action: 'role.update', role: id }, () => {
      this.saveRoleDefs(list.map((r) => (r.id === id ? role : r)));
      return [];
    });
    return { ok: true, role };
  }

  /** Owner: delete a role; everyone who held it loses it. */
  async deleteRole(by: string, id: string): Promise<{ ok: true } | { ok: false; code: string }> {
    if (this.memberRow(by)?.role !== 'owner') return { ok: false, code: 'owner_only' };
    const list = this.roleDefs();
    if (!list.some((r) => r.id === id)) return { ok: false, code: 'no_role' };
    this.changeRoles({ actor: by, action: 'role.delete', role: id }, () => {
      const moved: string[] = [];
      this.saveRoleDefs(list.filter((r) => r.id !== id));
      for (const r of this.sql.exec<MemberRow>('SELECT * FROM members').toArray()) {
        const held = (JSON.parse(r.roles || '[]') as string[]).filter((x) => x !== id);
        if (held.length !== (JSON.parse(r.roles || '[]') as string[]).length) {
          this.sql.exec('UPDATE members SET roles = ? WHERE uid = ?', JSON.stringify(held), r.uid);
          moved.push(r.uid);
        }
      }
      return moved;
    });
    return { ok: true };
  }

  /**
   * Give a role to a member or take it off. The owner may do any; others need `assign` and only for roles whose
   * permissions are nothing beyond their own. The owner holds no roles (they have everything).
   */
  async setMemberRole(
    by: string,
    target: string,
    roleId: string,
    on: boolean,
  ): Promise<{ ok: true } | { ok: false; code: string }> {
    const actor = this.memberRow(by);
    const victim = this.memberRow(target);
    if (!actor || actor.banned) return { ok: false, code: 'no_member' };
    if (!victim || victim.banned || victim.role === 'owner') return { ok: false, code: 'no_member' };
    const role = this.roleDefs().find((r) => r.id === roleId);
    if (!role) return { ok: false, code: 'no_role' };
    const own = this.permsOfUid(by);
    // not the owner: only roles within your own permissions, and only for people whose permissions are within yours too
    // (as with kicking: nobody strips or adds roles of someone with more power)
    if (
      actor.role !== 'owner' &&
      (!own.has('assign') || !canDelegateRole(own, role, this.isCoOwner(actor)) || !this.mayActOn(by, target))
    )
      return { ok: false, code: 'not_allowed' };
    return this.updateHeldRole(by, victim, roleId, on);
  }

  /** Recheck authority at the write, including after a concurrent transfer. */
  async setCoOwner(by: string, target: string, on: boolean): Promise<{ ok: true } | { ok: false; code: string }> {
    const actor = this.memberRow(by);
    if (actor?.role !== 'owner' || actor.banned || this.house()?.owner !== by) return { ok: false, code: 'owner_only' };
    const victim = this.memberRow(target);
    if (!victim || victim.banned || victim.role === 'owner') return { ok: false, code: 'no_member' };
    const house = this.house()!;
    if (on && !this.isCoOwner(victim))
      this.mail().send([target], {
        id: `coowner:${Date.now()}`,
        thread: 'coowner',
        about: 'house',
        subject: `คุณเป็นเจ้าของร่วมของบ้าน “${house.name}” แล้ว`,
        title: 'คุณเป็นเจ้าของร่วมของบ้านนี้แล้ว',
        lines: [`${actor.name} ให้คุณช่วยดูแลบ้าน จัดการสมาชิก ห้อง และการตั้งค่าได้เกือบเท่าเจ้าของ`],
        action: { label: 'เปิดบ้าน', path: `/h/${house.id}` },
      });
    return this.updateHeldRole(by, victim, CO_OWNER_ROLE_ID, on);
  }

  private updateHeldRole(by: string, victim: MemberRow, roleId: string, on: boolean): { ok: true } {
    const target = victim.uid;
    const held = this.roleIds(victim);
    if (held.includes(roleId) === on) return { ok: true };
    this.changeRoles({ actor: by, action: on ? 'role.grant' : 'role.revoke', role: roleId, target }, () => {
      this.sql.exec(
        'UPDATE members SET roles = ? WHERE uid = ?',
        JSON.stringify(on ? [...held, roleId] : held.filter((x) => x !== roleId)),
        target,
      );
      return [target];
    });
    return { ok: true };
  }

  /** Older clients only know about ordinary roles. They cannot accidentally revoke an appointment. */
  async setRole(by: string, target: string, role: (typeof LEGACY_ROLES)[number]) {
    if (this.memberRow(by)?.role !== 'owner') return { ok: false as const, code: 'owner_only' };
    const victim = this.memberRow(target);
    if (!victim || victim.banned || victim.role === 'owner') return { ok: false as const, code: 'no_member' };
    if (role === 'mod') return this.setMemberRole(by, target, HELPER_ROLE_ID, true);
    const held = this.roleIds(victim);
    const kept = held.filter((id) => id === CO_OWNER_ROLE_ID);
    if (kept.length === held.length) return { ok: true as const };
    this.changeRoles({ actor: by, action: 'role.clear', target }, () => {
      this.sql.exec('UPDATE members SET roles = ? WHERE uid = ?', JSON.stringify(kept), target);
      return [target];
    });
    return { ok: true as const };
  }

  private blockedPlayers(uid: string): string[] {
    return JSON.parse(this.kv(`game-block:${uid}`) ?? '[]');
  }

  private clubEvents(): ClubEvent[] {
    return JSON.parse(this.kv('game-club') ?? '[]');
  }

  private saveClub(events: ClubEvent[], before: ClubEvent[], actor: string) {
    this.setKv('game-club', events.length ? JSON.stringify(events) : null);
    const wake = nextClubWake(events);
    this.setKv('game-wake', wake === null ? null : String(wake));
    for (const event of [...events, ...before.filter((e) => !events.some((n) => n.id === e.id))]) {
      const prev = before.find((e) => e.id === event.id);
      const removed = !events.includes(event);
      if (!removed && JSON.stringify(prev) === JSON.stringify(event)) continue;
      for (const uid of event.invited) {
        if (uid === actor) continue;
        const match = event.rounds.at(-1)?.find((m) => m.players.includes(uid));
        const prior = prev?.rounds.at(-1)?.find((m) => m.players.includes(uid));
        const changed = prev?.rounds.length !== event.rounds.length || prior?.revision !== match?.revision;
        const myTurn =
          changed && match && !match.winner && match.state.turn !== null && match.players[match.state.turn] === uid;
        const text = removed
          ? ''
          : !prev
            ? 'มีคนชวนเล่นเกมข้ามวัน'
            : event.champion
              ? 'แข่งจบแล้ว ดูผลได้เลย'
              : myTurn
                ? 'ถึงตาคุณเล่นแล้ว'
                : '';
        const notice = text ? `${text} · วงเกม → เล่นข้ามวัน` : '';
        for (const ws of this.sockets(uid)) this.send(ws, { v: 1, t: 'club.changed', ...(notice ? { notice } : {}) });
        if (notice && this.pushWanted()) this.nudge([uid], actor, this.pushPayload(`club:${event.id}`, notice));
      }
    }
    this.scheduleAlarm();
  }

  private removeGamePlayer(uid: string, erase = false) {
    const before = this.clubEvents();
    const after = before.filter((e) => !e.invited.includes(uid));
    if (after.length !== before.length) this.saveClub(after, before, uid);
    this.setKv(`game-block:${uid}`, null);
    // Leaving and rejoining must not undo another member's block. Erasure removes references too.
    if (erase) {
      for (const row of this.sql
        .exec<{ k: string; v: string }>("SELECT k,v FROM kv WHERE k GLOB 'game-block:*'")
        .toArray()) {
        const blocked = JSON.parse(row.v) as string[];
        if (!blocked.includes(uid)) continue;
        this.setKv(row.k, blocked.length > 1 ? JSON.stringify(blocked.filter((u) => u !== uid)) : null);
        for (const ws of this.sockets(row.k.slice('game-block:'.length))) this.send(ws, { v: 1, t: 'club.changed' });
      }
    }
    const tables = this.tableConfs();
    if (tables.some((c) => c.access?.allow.includes(uid) || (erase && c.access?.deny.includes(uid)))) {
      for (const c of tables)
        if (c.access) {
          c.access.allow = c.access.allow.filter((u) => u !== uid);
          if (erase) c.access.deny = c.access.deny.filter((u) => u !== uid);
          if (!c.access.private && !c.access.deny.length) delete c.access;
        }
      this.saveTableConfs(tables);
      this.broadcastTables();
    }
  }

  /** Retract ringing invitations on both devices when a block, table edit or removal takes effect. */
  private cancelGameInvites(cancel: (table: string, from: string, to: string) => boolean) {
    const now = Date.now();
    for (const [key, invite] of this.invites) {
      if (!invite.open || now - invite.at > INVITE_TTL_MS) continue;
      const { from, to, table } = invite;
      const sender = this.socketFor(from);
      const target = this.socketFor(to);
      if (!sender || !target || !cancel(table, this.routeOf(sender).uid, this.routeOf(target).uid)) continue;
      this.invites.delete(key);
      this.send(target, { v: 1, t: 'game.invite', from, table, op: 'end' });
      this.send(sender, { v: 1, t: 'game.invite', from: to, table, op: 'no' });
    }
  }

  async gameClub(
    uid: string,
    action?: ClubAction,
  ): Promise<{ ok: true; view: ClubView } | { ok: false; code: string }> {
    if (!this.activeMember(uid).ok) return { ok: false, code: 'not_allowed' };
    const now = Date.now();
    const before = this.clubEvents();
    const wake = this.kv('game-wake');
    if (wake && Number(wake) <= now) {
      // A late move may fail. Its timeout still has to be saved, announced, and rescheduled.
      const previous = structuredClone(before);
      expireClub(before, now);
      this.saveClub(before, previous, '');
    }
    const member = (u: string) => {
      const row = this.memberRow(u);
      return !!row && !row.banned;
    };
    let events = structuredClone(before);
    let blocked = this.blockedPlayers(uid);
    if (action?.t === 'block') {
      if (action.uid === uid || (!member(action.uid) && (action.on || !blocked.includes(action.uid))))
        return { ok: false, code: 'no_member' };
      blocked = blocked.filter((u) => u !== action.uid);
      if (action.on) {
        if (blocked.length >= 100) return { ok: false, code: 'club_full' };
        blocked.push(action.uid);
        this.cancelGameInvites((_, a, b) => (a === uid && b === action.uid) || (b === uid && a === action.uid));
        events = events.filter((e) => e.rounds.length || !e.invited.includes(uid) || !e.invited.includes(action.uid));
      }
      this.setKv(`game-block:${uid}`, blocked.length ? JSON.stringify(blocked) : null);
    } else if (action) {
      const error = clubAct(
        events,
        uid,
        action,
        now,
        (u, others) => member(u) && !this.blockedPlayers(u).some((x) => others.includes(x)),
      );
      if (error) return { ok: false, code: error };
    }
    const changed = JSON.stringify(events) !== JSON.stringify(before);
    if (changed) this.saveClub(events, before, uid);
    // The HTTP response updates one tab. Refresh the same user's other tabs without ringing them.
    if (changed || action?.t === 'block')
      for (const ws of this.sockets(uid)) this.send(ws, { v: 1, t: 'club.changed' });
    return { ok: true, view: clubView(events, blocked, uid) };
  }

  // ---------- card tables ----------
  /** The tables this house runs. Houses from before table settings run one Pok Deng and one Dummy table. */
  private tableConfs(): TableConf[] {
    const raw = this.kv('tables');
    // a game this build no longer installs keeps its tables stored but out of the list
    return (raw ? (JSON.parse(raw) as TableConf[]) : DEFAULT_TABLES).filter((c) => gameById(c.game));
  }

  private saveTableConfs(list: TableConf[]) {
    const key = (c: TableConf) => `${GAMES.findIndex((g) => g.id === c.game)}:${c.table}`;
    this.setKv('tables', JSON.stringify([...list].sort((a, b) => (key(a) < key(b) ? -1 : 1))));
    this.visits.recheckTables(list);
    this.cancelGameInvites((table, a, b) => {
      const conf = list.find((c) => c.table === table);
      return !conf || !tableAdmits(conf.access, a) || !tableAdmits(conf.access, b);
    });
  }

  /** Fail closed while a removed player's seat and table permissions are still being released. */
  async tableAdmission(table: string, uid: string) {
    const conf = this.tableConfs().find((c) => c.table === table);
    if (!conf) return 'no_table';
    const row = this.memberRow(uid);
    return row && !row.banned && tableAdmits(conf.access, uid) ? 'ok' : 'not_allowed';
  }

  /** Updated in place, for the reason `setKv` gives. */
  private saveReport(table: string, report: TableReport) {
    this.sql.exec(
      'INSERT INTO tables(tbl, data) VALUES (?, ?) ON CONFLICT(tbl) DO UPDATE SET data = excluded.data WHERE data <> excluded.data',
      table,
      JSON.stringify(report),
    );
  }

  /** When the table list last went out, and whether the latest one still has to. */
  private tablesAt = 0;
  private tablesDue = false;

  /**
   * A table reported a change. The list goes out at once, and then at most once per TABLES_GAP_MS with the latest state:
   * somebody who sits down and gets up without a break must not have the whole list sent to everyone each time.
   */
  private tablesChanged() {
    if (this.tablesDue) return;
    const wait = this.tablesAt + TABLES_GAP_MS - Date.now();
    if (wait <= 0) {
      this.tablesAt = Date.now();
      return this.broadcastTables();
    }
    this.tablesDue = true;
    this.ctx.waitUntil(
      new Promise<void>((done) =>
        setTimeout(() => {
          this.tablesDue = false;
          this.tablesAt = Date.now();
          this.broadcastTables();
          done();
        }, wait),
      ),
    );
  }

  /** Table DOs report who is seated and their rules so the house can list its tables. */
  async tableUpdate(report: TableReport, started?: number): Promise<void> {
    this.saveReport(report.table, report);
    if (!this.tableConfs().some((c) => c.table === report.table)) return;
    this.tablesChanged();
    this.usageRound(report, started, Date.now());
    if (started !== undefined && report.live) {
      this.count({ [`game.${report.game}`]: 1 });
      this.gameDay(
        report.players.flatMap((p) => (!p.bot && p.uid ? [p.uid] : [])),
        started,
      );
    }
  }

  private broadcastTables() {
    const tables = this.tableList();
    const confs = this.tableConfs();
    if (!confs.some((c) => c.access)) return this.broadcast({ v: 1, t: 'tables', tables });
    for (const { ws, p } of this.peers())
      this.send(ws, { v: 1, t: 'tables', tables: this.tablesFor(p.uid, tables, confs) });
  }

  private tablesFor(uid: string, tables = this.tableList(), confs = this.tableConfs()): TableSummary[] {
    if (!confs.some((c) => c.access)) return tables;
    const manage = this.can(uid, 'tables');
    return tables.map((t) => {
      const access = confs.find((c) => c.table === t.table)?.access;
      if (!access) return t;
      const summary = { ...t, ...(manage ? { access } : {}), ...(access.private ? { private: true as const } : {}) };
      if (tableAdmits(access, uid)) return summary;
      delete summary.board;
      delete summary.watchers;
      return { ...summary, players: [], locked: true };
    });
  }

  private tableList(): TableSummary[] {
    const reports = new Map(
      this.sql
        .exec<{ tbl: string; data: string }>('SELECT tbl, data FROM tables')
        .toArray()
        .map((r) => [r.tbl, JSON.parse(r.data) as Partial<TableReport>]),
    );
    // reports saved before table settings carry no rules (nor `live`): the table still runs the defaults then
    return this.tableConfs().map((c) => {
      const r = {
        ...emptyReport(c),
        ...reports.get(c.table),
        table: c.table,
        game: c.game,
        name: c.name,
      } as TableSummary;
      return typeof r.live === 'boolean' ? r : { ...r, live: !OLD_IDLE_PHASES.includes(r.phase) };
    });
  }

  private channels(): Channel[] {
    return this.sql
      .exec<ChannelRow>('SELECT id, name, members, by, at, open, about, grp FROM channels ORDER BY id')
      .toArray()
      .map(toChannel);
  }

  private decor(): Decor[] {
    return this.sql
      .exec<DecorRow>(
        'SELECT id, item, x, y, turn, flip, on_, w, h, desk, tbl, layer, by, at FROM decor WHERE gone_with IS NULL ORDER BY id',
      )
      .toArray()
      .map(toDecor);
  }

  /** What is built: land, the rooms that are not deleted, and corridors. */
  private layout(): Layout {
    const q = <T>(sql: string) => this.sql.exec<T & Record<string, SqlStorageValue>>(sql).toArray() as T[];
    return {
      ver: Number(this.kv('layout_ver') ?? 0),
      ...(this.mapVer() === 'v1' ? {} : { map: this.mapVer() }),
      ...(this.mapVer() === 'v2' && this.kv('fuse') === '1' ? { fuse: true as const } : {}),
      land: q<Plot>('SELECT id, x, y, w, h FROM land ORDER BY id'),
      rooms: this.sql
        .exec<RoomOwnRow>(
          'SELECT r.id, r.name, r.x, r.y, r.w, r.h, r.floor, r.wall, r.priv, r.meet, r.owner, r.locked, r.plate, r.voice, r.auto_mute, m.name AS owner_name FROM rooms r LEFT JOIN members m ON m.uid = r.owner WHERE r.deleted_at IS NULL ORDER BY r.id',
        )
        .toArray()
        .map(toRoom),
      corridors: q<Corridor>('SELECT id, x, y, w, h, floor FROM corridors ORDER BY id'),
      doors: q<ManualDoor>('SELECT id, x, y, w, h FROM doors WHERE gone_with IS NULL ORDER BY id'),
      walls: q<WallSeg>('SELECT id, x, y, w, h FROM walls WHERE gone_with IS NULL ORDER BY id'),
    };
  }

  private bumpLayout(): Layout {
    this.syncSfu();
    this.setKv('layout_ver', String(Number(this.kv('layout_ver') ?? 0) + 1));
    const layout = this.layout();
    const saved = this.kv('activities:office');
    if (saved) {
      const office = JSON.parse(saved) as OfficeState;
      const live = (b: { zone: string }) =>
        b.zone === MEET_ZONE || layout.rooms.some((r) => r.meet && roomZone(r.id) === b.zone);
      if (!office.stages.every(live) || !office.bookings.every(live))
        this.saveActivity(
          'office',
          { ...office, stages: office.stages.filter(live), bookings: office.bookings.filter(live) },
          Date.now(),
        );
    }
    return layout;
  }

  private anchors(): Anchor[] {
    return this.sql
      .exec<{ x: number; y: number }>('SELECT x, y FROM decor WHERE gone_with IS NULL')
      .toArray()
      .map((d) => ({ x: d.x, y: d.y }));
  }

  /** Classify one live snapshot per synchronous pass through the rooms. */
  private decorGroups(rooms: readonly TileRect[]) {
    const rows = this.sql
      .exec<{ id: number; x: number; y: number }>('SELECT id, x, y FROM decor WHERE gone_with IS NULL')
      .toArray();
    return groupDecor(rooms, rows);
  }

  /** Pieces on a shared wall that stays with a neighbour must stay in place. */
  private decorIn(r: TileRect, keep: readonly TileRect[] = []): number[] {
    return this.decorGroups([r])[0]!
      .filter((d) => !keep.some((k) => containsFoot(k, d.x, d.y)))
      .map((d) => d.id);
  }

  private decorByIds(ids: number[]): Decor[] {
    const set = new Set(ids);
    return this.decor().filter((d) => set.has(d.id));
  }

  /** `from>to` session ids -> when the last poke was sent (in memory; a woken house starts clean). */
  private pokes = new Map<string, number>();
  private pokeAnswered = new Set<string>();
  /** `from>to` session ids -> when the last game invitation was sent (in memory, like pokes). */
  private invites = new Map<string, { at: number; table: string; open: boolean; from: number; to: number }>();
  private layoutRate = new Map<string, { at: number; n: number }>();
  private layoutAllowed(uid: string, now: number): boolean {
    const r = this.layoutRate.get(uid);
    if (!r || now - r.at > 60_000) {
      this.layoutRate.set(uid, { at: now, n: 1 });
      return true;
    }
    r.n += 1;
    return r.n <= LAYOUT_OPS_PER_MIN;
  }

  /**
   * Doors left in no live wall (rooms deleted before doors followed their room) are removed when something is placed,
   * so they cannot become stray holes in the new walls. Doors of rooms deleted since then carry gone_with, so they are
   * not touched here and undo still finds them.
   */
  private dropOrphanDoors(layout: Layout) {
    for (const d of orphanDoors(layout)) this.sql.exec('DELETE FROM doors WHERE id = ?', d.id);
  }

  /** The deleted rooms that `room.undo` can still bring back, the last one first. */
  private roomsGone(now: number): GoneRoom[] {
    return this.sql
      .exec<RoomOwnRow & { deleted_at: number; pieces: number }>(
        `SELECT r.id, r.name, r.x, r.y, r.w, r.h, r.floor, r.wall, r.priv, r.meet, r.owner, r.locked, r.plate, r.voice, r.auto_mute,
           r.deleted_at, m.name AS owner_name, COALESCE(p.n, 0) AS pieces
         FROM rooms r LEFT JOIN members m ON m.uid = r.owner
         LEFT JOIN (SELECT gone_with, COUNT(*) AS n FROM decor WHERE gone_with > 0 GROUP BY gone_with) p ON p.gone_with = r.id
         WHERE r.deleted_at >= ? ORDER BY r.deleted_at DESC, r.id DESC LIMIT ?`,
        now - UNDO_MS,
        MAX_ROOMS,
      )
      .toArray()
      .map((r) => ({ ...toRoom(r), pieces: r.pieces, until: r.deleted_at + UNDO_MS }));
  }

  /** Forget rooms deleted for good (older than the undo window): their furniture and walls go with them. */
  private forgetOldRooms(now: number) {
    const old = this.sql
      .exec<{ id: number }>('SELECT id FROM rooms WHERE deleted_at IS NOT NULL AND deleted_at < ?', now - UNDO_MS)
      .toArray();
    for (const { id } of old) {
      this.sql.exec('DELETE FROM decor WHERE gone_with = ?', id);
      this.sql.exec('DELETE FROM walls WHERE gone_with = ?', id);
      this.sql.exec('DELETE FROM doors WHERE gone_with = ?', id);
      this.sql.exec('DELETE FROM rooms WHERE id = ?', id);
      // what a meeting room kept goes with it
      const zone = roomZone(id);
      this.sql.exec('DELETE FROM meet_chat WHERE room = ?', zone);
      this.sql.exec('DELETE FROM gh_feed_pref WHERE zone = ?', zone);
      this.setKv(`feed:${zone}`, null);
      this.sql.exec('DELETE FROM meeting_speech WHERE room = ?', zone);
      this.plans().dropRoom(zone);
      this.sql.exec('DELETE FROM meet_strokes WHERE room = ?', zone);
      this.setKv(this.meetKey('meet', zone), null);
      this.setKv(this.meetKey('meetpass', zone), null);
    }
    // pieces deleted one by one are forgotten once nobody can undo them any more
    this.sql.exec('DELETE FROM decor WHERE gone_with = 0 AND (gone_at IS NULL OR gone_at < ?)', now - DECOR_UNDO_MS);
    // the notes of a desk that is gone for good go with it (while it can be undone they stay, hidden with the desk)
    this.sql.exec('DELETE FROM desk_notes WHERE chair NOT IN (SELECT id FROM decor)');
  }

  /** Hide these pieces as one delete by `uid` (decor.undo brings the batch back); returns the batch number. */
  private softDeleteDecor(ids: number[], uid: string, now: number): number {
    const batch = Number(this.kv('decor_batch') ?? 0) + 1;
    this.setKv('decor_batch', String(batch));
    inParts(ids, (part, q) => {
      this.sql.exec(
        `UPDATE decor SET gone_with = 0, gone_at = ?, gone_by = ?, gone_batch = ? WHERE id IN (${q}) AND gone_with IS NULL`,
        now,
        uid,
        batch,
        ...part,
      );
      return [];
    });
    this.carsGone(ids);
    return batch;
  }

  /** A synchronous deletion pass. Drop this entire snapshot after closing a game table. */
  private deletionSnapshot(uid: string) {
    const { byId, chairs, contents } = furnitureLinks(this.decor());
    const { gate, deskOwner } = this.decorCheck(uid);
    return (id: number) => {
      const piece = byId.get(id);
      if (!piece) return;
      const chair = chairs.get(id);
      const owner = chair && deskOwner(chair);
      if (owner ? owner !== uid : gate(piece) !== 'ok') return;
      const ids = [id, ...(contents.get(id) ?? [])];
      return { ids, hasTable: ids.some((i) => !!byId.get(i)?.table) };
    };
  }

  private layoutError(ws: WebSocket, reason: LayoutReason) {
    this.send(ws, { v: 1, t: 'error', code: 'layout_invalid', reason });
  }

  // ---------- desks: sit and work, and a desk of one's own ----------

  /** Every placed piece the way the desk rules see it (by id order, so "the table in front" is the same one the clients find). */
  private deskRows(): (DeskPiece & { id: number })[] {
    return this.sql
      .exec<{
        id: number;
        x: number;
        y: number;
        item: string;
        turn: number;
        flip: number;
        w: number | null;
        h: number | null;
        desk: number | null;
      }>('SELECT id, x, y, item, turn, flip, w, h, desk FROM decor WHERE gone_with IS NULL ORDER BY id')
      .toArray()
      .map((r) => ({
        id: r.id,
        item: r.item,
        x: r.x,
        y: r.y,
        turn: r.turn,
        flip: !!r.flip,
        ...(r.w ? { w: r.w } : {}),
        ...(r.h ? { h: r.h } : {}),
        ...(r.desk !== null ? { desk: r.desk } : {}),
      }));
  }

  /** The office chair with this furniture id, if it is placed and a desk or table stands right in front of it. */
  private deskChair(id: number, rows = this.deskRows()) {
    const row = rows.find((r) => r.id === id);
    if (!row || !isDeskItem(row.item)) return undefined;
    return deskTableInFront(
      row,
      rows.filter((r) => r.id !== id),
    )
      ? row
      : undefined;
  }

  /** Who has this desk: the owner of the private room it stands in (no claim, no quota), else whoever claimed it. */
  private deskOwner(chair: { id: number; x: number; y: number }): { uid?: string; room: boolean } {
    if (this.inPrivateRoom(chair.x, chair.y)) return { uid: this.ownerAt(chair.x, chair.y), room: true };
    return {
      uid: this.sql.exec<{ owner: string }>('SELECT owner FROM desks WHERE chair = ?', chair.id).toArray()[0]?.owner,
      room: false,
    };
  }

  /** The desk a small piece lies on or belongs to, and who may change it (nobody when the desk has no owner). */
  private deskOfPiece(id: number, rows: (DeskPiece & { id: number })[]) {
    const p = rows.find((r) => r.id === id);
    if (!p) return undefined;
    if (p.desk !== undefined) {
      const chair = rows.find((r) => r.id === p.desk);
      return chair && { chair, owner: this.deskOwner(chair).uid };
    }
    const chair = looseDeskChair(p, rows);
    return chair && { chair, owner: this.deskOwner(chair).uid };
  }

  /** Delete these pieces and tell everyone. */
  private dropDecor(ids: number[]) {
    if (!ids.length) return;
    for (const id of ids) this.sql.exec('DELETE FROM decor WHERE id = ?', id);
    this.broadcast({ v: 1, t: 'decor.batch', decor: [], gone: ids });
  }

  /** Inside a private room (the owner's own space): a chair there is not a desk anyone can claim. */
  private inPrivateRoom(x: number, y: number): boolean {
    return this.privateRooms().some((r) => containsFoot(r, x, y));
  }

  private privateRooms() {
    return this.sql
      .exec<{ x: number; y: number; w: number; h: number }>(
        'SELECT x, y, w, h FROM rooms WHERE deleted_at IS NULL AND priv = 1',
      )
      .toArray();
  }

  private deskList(): Desk[] {
    const rows = this.sql
      .exec<{
        chair: number;
        owner: string | null;
        owner_name: string | null;
        sit: string | null;
        sit_name: string | null;
      }>(
        `SELECT d.id AS chair, o.owner AS owner, om.name AS owner_name, s.uid AS sit, sm.name AS sit_name
         FROM decor d
         LEFT JOIN desks o ON o.chair = d.id LEFT JOIN members om ON om.uid = o.owner
         LEFT JOIN desk_sit s ON s.chair = d.id LEFT JOIN members sm ON sm.uid = s.uid
         WHERE d.gone_with IS NULL AND d.item LIKE 'office-chair%' AND (o.owner IS NOT NULL OR s.uid IS NOT NULL)
         ORDER BY d.id`,
      )
      .toArray();
    const list = new Map<number, Desk>(
      rows.map((r) => [
        r.chair,
        {
          chair: r.chair,
          ...(r.owner ? { owner: r.owner, ownerName: r.owner_name ?? '' } : {}),
          ...(r.sit ? { sit: r.sit, sitName: r.sit_name ?? '' } : {}),
        },
      ]),
    );
    // the desks of an owned private room belong to its owner, with no claim
    const privs = this.sql
      .exec<{ x: number; y: number; w: number; h: number; owner: string; name: string | null }>(
        'SELECT r.x, r.y, r.w, r.h, r.owner, m.name FROM rooms r LEFT JOIN members m ON m.uid = r.owner WHERE r.deleted_at IS NULL AND r.priv = 1 AND r.owner IS NOT NULL',
      )
      .toArray();
    if (privs.length) {
      const all = this.deskRows();
      const tables = deskTables(all);
      const seats = all.filter((c) => isDeskItem(c.item) && tables.has(c));
      const groups = groupDecor(privs, seats);
      const assigned = new Set<number>();
      for (const [index, room] of privs.entries()) {
        for (const c of groups[index]!) {
          if (assigned.has(c.id)) continue;
          assigned.add(c.id);
          const was = list.get(c.id);
          list.set(c.id, {
            chair: c.id,
            owner: room.owner,
            ownerName: room.name ?? '',
            ...(was?.sit ? { sit: was.sit, sitName: was.sitName ?? '' } : {}),
            room: true,
          });
        }
      }
    }
    return [...list.values()].sort((a, b) => a.chair - b.chair);
  }

  /**
   * A member's name changed: the door plates ("ห้องของ…") and desk plates read it from the member row when the layout and
   * desks are sent, so send them again to the people already here. A room with a plate its owner wrote keeps that text.
   */
  private nameChanged(uid: string) {
    const room = this.sql
      .exec<{ id: number }>('SELECT id FROM rooms WHERE owner = ? AND deleted_at IS NULL ORDER BY id LIMIT 1', uid)
      .toArray()[0];
    if (room) this.ownersChanged(undefined, room.id);
    else this.broadcastDesks();
  }

  private broadcastDesks() {
    this.broadcast({ v: 1, t: 'desks', desks: this.deskList() });
  }

  private deskOwnedBy(uid: string): number | undefined {
    return this.sql.exec<{ chair: number }>('SELECT chair FROM desks WHERE owner = ?', uid).toArray()[0]?.chair;
  }

  /** When this person's do-not-disturb ends (0 when it is off or over). Kept per person, compared with now. */
  private dndOf(uid: string, now: number): number {
    return dndActive(Number(this.kv(`dnd:${uid}`) ?? 0), now);
  }

  /** Turn do-not-disturb on or off for a person, on every tab they have open. */
  private setDnd(uid: string, until: number, now: number) {
    const end = dndClamp(until, now);
    this.setKv(`dnd:${uid}`, end ? String(end) : null);
    // Do not send a backlog after the user has asked for silence.
    if (end) this.sql.exec('DELETE FROM push_out WHERE uid = ?', uid);
    for (const ws of this.sockets(uid)) {
      const p = ws.deserializeAttachment() as Peer;
      if (end) p.dnd = end;
      else delete p.dnd;
      ws.serializeAttachment(p);
      this.broadcastState(p);
    }
  }

  // ---------- fight mode: the house judges every hit from where it has seen people stand and walk ----------

  /** My own switch, on every tab I have open. It is remembered until I turn it off. */
  private setFighting(uid: string, on: boolean, now: number) {
    this.setKv(`fight:${uid}`, on ? '1' : null);
    const bag = on ? this.bagOf(uid) : null;
    for (const ws of this.sockets(uid)) {
      const p = ws.deserializeAttachment() as Peer;
      if (bag) {
        p.fon = true;
        this.wearBag(p, bag);
        this.send(ws, { v: 1, t: 'fight.bag', bag });
      } else delete p.fon;
      ws.serializeAttachment(p);
      this.broadcast({ v: 1, t: 'fight.peer', sid: p.sid, ...(on ? { fighter: fighterOf(p, now) } : {}) });
    }
  }

  /** The house's own fight settings: its owner and co-owners only. A field left out stays as it is. */
  async setFight(by: string, set: { on?: boolean; meet?: boolean; work?: boolean }): Promise<{ ok: boolean }> {
    const house = this.house();
    if (!house || !this.canChangeAppearance(house, this.memberRow(by))) return { ok: false };
    const fight: HouseFight = { ...house.fight };
    if (set.on === false) fight.off = true;
    else if (set.on) delete fight.off;
    for (const room of ['meet', 'work'] as const) {
      if (set[room]) fight[room] = true;
      else if (set[room] === false) delete fight[room];
    }
    const next = { ...house, fight };
    this.setKv('house', JSON.stringify(next));
    this.broadcast({ v: 1, t: 'house', house: next });
    return { ok: true };
  }

  // ---------- fight mode, part 2: the bag, the shop, guarding and what each use reaches ----------

  /** Requests from other tabs and recovery can wait for the same receipt. */
  private buying = new Map<string, Promise<void>>();

  /** Each person's slots and uses are shared by all their tabs in this house. */
  private bagOf(uid: string): FightBag {
    const raw = this.kv(`fbag:${uid}`);
    if (!raw) return freshBag();
    try {
      return cleanBag((JSON.parse(raw) as { bag: FightBag }).bag);
    } catch {
      return freshBag();
    }
  }

  private wearBag(p: Peer, bag: FightBag) {
    const item = heldItem(bag);
    if (item === 'hand') delete p.fitem;
    else p.fitem = item;
    const gear = `${(bag.left.helmet ?? 0) > 0 ? 'h' : ''}${(bag.left.shield ?? 0) > 0 ? 's' : ''}`;
    if (gear) p.fgear = gear;
    else delete p.fgear;
  }

  private saveBag(uid: string, bag: FightBag) {
    this.setKv(`fbag:${uid}`, JSON.stringify({ bag }));
    for (const ws of this.sockets(uid)) {
      const p = ws.deserializeAttachment() as Peer;
      this.wearBag(p, bag);
      ws.serializeAttachment(p);
    }
  }

  /** Tell a person's tabs their bag, and everybody what they now hold. */
  private announceBag(uid: string, extra: { chips?: number; error?: string } = {}) {
    const bag = this.bagOf(uid);
    const now = Date.now();
    for (const ws of this.sockets(uid)) {
      const p = ws.deserializeAttachment() as Peer;
      this.send(ws, { v: 1, t: 'fight.bag', bag, ...extra });
      if (p.fon) this.broadcast({ v: 1, t: 'fight.peer', sid: p.sid, fighter: fighterOf(p, now) });
    }
  }

  private fightBagChange(_ws: WebSocket, me: Peer, change: (b: FightBag) => FightBag, _now: number) {
    if (!me.fon) return;
    this.saveBag(me.uid, change(this.bagOf(me.uid)));
    this.announceBag(me.uid);
  }

  /** Is the person standing next to a piece of the house's shop, on the map they are on? */
  private nearShop(p: Peer): boolean {
    const shop = `item IN (${FIGHT_SHOP_DECOR.map(() => '?').join(',')})`;
    const pieces = p.area
      ? this.sql.exec<{ x: number; y: number }>(
          `SELECT x, y FROM area_decor WHERE area = ? AND gone_at IS NULL AND ${shop}`,
          p.area,
          ...FIGHT_SHOP_DECOR,
        )
      : this.sql.exec<{ x: number; y: number }>(
          `SELECT x, y FROM decor WHERE gone_with IS NULL AND ${shop}`,
          ...FIGHT_SHOP_DECOR,
        );
    return pieces.toArray().some((d) => Math.hypot(d.x - p.x, d.y - p.y) <= FIGHT_STALL_REACH);
  }

  /** Erasure leaves only a random receipt to reverse any debit whose item was never granted. */
  private forgetFightBag(uid: string) {
    this.setKv(`fbag:${uid}`, null);
    const raw = this.kv(`fpend:${uid}`);
    if (!raw) return;
    this.setKv(`fpend:${uid}`, null);
    const { receipt } = JSON.parse(raw) as FightPurchase;
    this.setKv(`frefund:${receipt}`, '1');
    this.ctx.waitUntil(
      Promise.resolve().then(() => {
        this.scheduleAlarm();
        return this.refundFightBuy(receipt);
      }),
    );
  }

  private async refundFightBuy(receipt: string) {
    const house = this.house();
    if (!house) return;
    try {
      await this.env.BANK.get(this.env.BANK.idFromName(house.id)).cancelSpend(receipt);
      this.setKv(`frefund:${receipt}`, null);
    } catch {
      // The next alarm retries with the same receipt.
    }
  }

  /** A pending receipt survives both a lost bank reply and a restart between debit and grant. */
  private async settleFightBuy(uid: string, raw: string) {
    const active = this.buying.get(raw);
    if (active) return active;
    const attempt = this.applyFightBuy(uid, raw);
    this.buying.set(raw, attempt);
    try {
      await attempt;
    } finally {
      this.buying.delete(raw);
    }
  }

  private async applyFightBuy(uid: string, raw: string) {
    const house = this.house();
    if (!house || this.kv(`fpend:${uid}`) !== raw) return;
    const { key, receipt, item, amount } = JSON.parse(raw) as FightPurchase;
    const bank = this.env.BANK.get(this.env.BANK.idFromName(house.id));
    // An unknown result is not a refusal. Leave the receipt for reconnect, the next buy or the alarm.
    const r = await bank.spend({ account: uid, amount, key, receipt }).catch(() => null);
    if (!r) return;
    if (this.kv(`fpend:${uid}`) !== raw) return;
    const row = this.memberRow(uid);
    if (!row || row.banned) return this.forgetFightBag(uid);
    this.ctx.storage.transactionSync(() => {
      if (r.ok && r.grant) this.saveBag(uid, bagBuy(this.bagOf(uid), item));
      this.setKv(`fpend:${uid}`, null);
    });
    if (!r.ok) this.announceBag(uid, { error: r.code === 'insufficient' ? 'chips' : 'failed' });
    else this.announceBag(uid, r.grant ? { chips: r.balances[uid] } : {});
  }

  /** Serialize buys per member without holding up other members or the house's voice traffic. */
  private async fightBuy(ws: WebSocket, me: Peer, m: { item: FightItemId; at: 'stall' | 'quick'; key: string }) {
    const uid = me.uid;
    if (!me.fon) return;
    const key = `fb:${uid}:${m.key}:${m.item}:${m.at}`;
    const pending = `fpend:${uid}`;
    for (let prev = this.kv(pending); prev; prev = this.kv(pending)) {
      await this.settleFightBuy(uid, prev);
      if (this.gone.has(ws) || (JSON.parse(prev) as FightPurchase).key === key) return;
      if (this.kv(pending) === prev)
        return this.send(ws, { v: 1, t: 'fight.bag', bag: this.bagOf(uid), error: 'failed' });
      me = ws.deserializeAttachment() as Peer;
    }
    const house = this.house();
    if (!me.fon || !house || house.fight?.off) return;
    const amount = fightPrice(m.item, m.at);
    if (amount === null) return this.send(ws, { v: 1, t: 'fight.bag', bag: this.bagOf(uid), error: 'not_sold' });
    if (m.at === 'stall' && !this.nearShop(me))
      return this.send(ws, { v: 1, t: 'fight.bag', bag: this.bagOf(uid), error: 'far' });
    // Two clicks can have different keys. Check after settling the first purchase, before any new debit.
    const bag = this.bagOf(uid);
    if ((bag.left[m.item] ?? 0) >= FIGHT_ITEMS[m.item].uses) return this.send(ws, { v: 1, t: 'fight.bag', bag });
    const raw = JSON.stringify({ key, receipt: crypto.randomUUID(), item: m.item, amount } satisfies FightPurchase);
    this.setKv(pending, raw);
    this.scheduleAlarm();
    return this.settleFightBuy(uid, raw);
  }

  /** Starts or ends a guard. The house keeps the time: a guard lasts FIGHT_GUARD_MS at most and then rests. */
  private fightBlock(ws: WebSocket, me: Peer, on: boolean, now: number) {
    if (!me.fon) return;
    const until = me.fgUntil ?? 0;
    if (on) {
      // not while a guard is on, still resting, or lying down
      if (until > now || now < until + FIGHT_GUARD_REST_MS || (me.fs && isDown(me.fs, now))) return;
      me.fgUntil = now + FIGHT_GUARD_MS;
    } else if (until > now) me.fgUntil = now;
    else return;
    ws.serializeAttachment(me);
    this.broadcast({ v: 1, t: 'fight.peer', sid: me.sid, fighter: fighterOf(me, now) });
  }

  /** One use of what I hold, judged here: who is in reach, how much it takes, what it costs the bag. */
  private fightHit(ws: WebSocket, me: Peer, now: number) {
    const rules = this.house()?.fight;
    if (!me.fon) return;
    const meetings = new Set(this.meetZones());
    let work: Set<string> | undefined;
    const placeOf = (zone: string): FightPlace => {
      if (meetings.has(zone)) return 'meet';
      if (!isRoomZone(zone)) return 'other';
      work ??= workZones(
        this.layout().rooms,
        this.sql
          .exec<{ x: number; y: number }>(
            "SELECT x, y FROM decor WHERE gone_with IS NULL AND item LIKE 'office-chair%'",
          )
          .toArray(),
      );
      return work.has(zone) ? 'work' : 'other';
    };
    const paused = (p: Peer) =>
      fightPaused({
        dnd: !!dndActive(p.dnd, now),
        focus: p.status === 'focus',
        call: p.call || !!p.pair || (!!p.grp && !!this.groups().get(p.grp)?.shown),
        house: rules,
        place: placeOf(p.zone),
      }) !== null;
    // Nobody swings from a car or is hit in one.
    if (me.car || paused(me) || (me.fs && isDown(me.fs, now)) || (me.fgUntil ?? 0) > now) return;
    let bag = this.bagOf(me.uid);
    const id = heldItem(bag);
    const item = FIGHT_ITEMS[id];
    if (item.kind === 'worn') return;
    if (me.hitAt && now - me.hitAt < item.gapMs - FIGHT_GAP_SLACK_MS) return;
    if (me.freload && now < me.freload) return;
    me.hitAt = now;
    if (item.kind === 'use') {
      if (item.boost) {
        // running shoes: a faster run for a while, timed here
        me.ffast = now + item.boost;
      } else {
        // a potion: power back, once
        const cur = settleFight(me.fs ?? freshFight(), now);
        if (cur.hp >= FIGHT_HP) return;
        me.fs = { ...cur, hp: Math.min(FIGHT_HP, cur.hp + (item.heal ?? 0)) };
      }
      ws.serializeAttachment(me);
      this.broadcast({ v: 1, t: 'fight.swing', from: me.sid, item: id });
      this.saveBag(me.uid, bagUse(bag, id));
      this.announceBag(me.uid);
      return;
    }
    // whoever throws a punch gives up the safe moment that crossing gave them
    if (me.fs && me.crossedSafeAt && me.fs.safeUntil === me.crossedSafeAt + AREA_SAFE_MS && now < me.fs.safeUntil) {
      me.fs = { ...me.fs, safeUntil: now };
      this.broadcast({ v: 1, t: 'fight.peer', sid: me.sid, fighter: fighterOf(me, now) });
    }
    ws.serializeAttachment(me);
    const candidates: { x: number; y: number; ws: WebSocket; p: Peer }[] = [];
    for (const { ws: ows, p } of this.peers()) {
      if (p.uid === me.uid || !p.fon || p.car || (p.fs && isSafe(settleFight(p.fs, now), now))) continue;
      // a private zone has walls: nobody is hit through them
      if (p.zone !== me.zone && (isPrivateZone(p.zone) || isPrivateZone(me.zone))) continue;
      if (paused(p)) continue;
      candidates.push({ x: p.x, y: p.y, ws: ows, p });
    }
    const reached = fightReach(item, me, me.face ?? FACING_DOWN, candidates);
    this.broadcast({ v: 1, t: 'fight.swing', from: me.sid, item: id });
    let landedAny = false;
    const seen = new Set<string>();
    for (const t of reached) {
      if (seen.has(t.p.uid)) continue;
      seen.add(t.p.uid);
      const theirs = this.bagOf(t.p.uid);
      const helmet = (theirs.left.helmet ?? 0) > 0;
      const shield = (theirs.left.shield ?? 0) > 0;
      const front = fromFront(t.p, t.p.face ?? FACING_DOWN, me);
      const dmg = hitDamage(item.dmg, { helmet, shield, front, guard: (t.p.fgUntil ?? 0) > now });
      const { state, landed } = takeHit(t.p.fs ?? freshFight(), dmg, now);
      if (!landed) continue;
      landedAny = true;
      t.p.fs = state;
      t.ws.serializeAttachment(t.p);
      // what they wore took the blow
      let worn = theirs;
      if (helmet) worn = bagUse(worn, 'helmet');
      if (shield && front) worn = bagUse(worn, 'shield');
      if (worn !== theirs) {
        this.saveBag(t.p.uid, worn);
        this.wearBag(t.p, worn);
        this.announceBag(t.p.uid);
      }
      this.broadcast({ v: 1, t: 'fight.hit', from: me.sid, to: t.p.sid, fighter: fighterOf(t.p, now), item: id, dmg });
    }
    if (item.mag) {
      me.fmag = (me.fmag ?? 0) + 1;
      if (me.fmag >= item.mag) {
        me.fmag = 0;
        me.freload = now + FIGHT_RELOAD_MS;
      }
    }
    ws.serializeAttachment(me);
    // a near item is used up by a hit that lands, a far one by every shot
    if (item.kind === 'far' || (item.kind === 'near' && landedAny)) {
      bag = bagUse(bag, id);
      this.saveBag(me.uid, bag);
      this.announceBag(me.uid);
    }
  }

  /** Refuse a ring or an invitation for someone who asked not to be disturbed: the caller hears until when. */
  private dndRefuses(ws: WebSocket, target: WebSocket, now: number): boolean {
    const until = dndActive((target.deserializeAttachment() as Peer).dnd, now);
    if (!until) return false;
    this.send(ws, { v: 1, t: 'error', code: 'dnd', reason: String(until) });
    return true;
  }

  /**
   * What status shows while this person works at a desk: their own pick stays when it is focus or a meeting. A client
   * that sets "work" itself (`ownStatus`) always shows what it picked.
   */
  private effectiveStatus(p: Peer): PeerInfo['status'] {
    const base = p.base ?? p.status;
    if (p.ownStatus) return base;
    return p.desk && p.deskSeated && base !== 'focus' && base !== 'meeting' ? 'work' : base;
  }

  private broadcastState(p: Peer) {
    const { zone, status, mic, cam, share, sit, lock, call } = p;
    this.broadcast({
      v: 1,
      t: 'state',
      sid: p.sid,
      zone,
      status,
      mic,
      cam,
      share,
      sit,
      lock,
      call,
      label: p.label ?? '',
      ring: p.ring ?? 112,
      pair: p.pair ?? 0,
      ...poseState(p),
      carry: p.carry ?? '',
      hold: p.hold ?? '',
      fx: p.fx ?? '',
      ...(p.dnd ? { dnd: p.dnd } : { dnd: 0 }),
    });
  }

  /** This socket stands up from its desk: its status goes back to what the person picked. */
  private standSocket(ws: WebSocket, p: Peer) {
    if (!p.desk) return;
    p.desk = undefined;
    p.deskSeated = false;
    p.status = this.effectiveStatus(p);
    ws.serializeAttachment(p);
    this.broadcastState(p);
  }

  /** Remove a person's seat: every connection of theirs that sits there stands up. `out` names who took it. */
  private standUid(uid: string, notify?: { out?: string }) {
    this.sql.exec('DELETE FROM desk_sit WHERE uid = ?', uid);
    for (const ws of this.sockets(uid)) {
      const p = ws.deserializeAttachment() as Peer;
      if (!p.desk) continue;
      this.standSocket(ws, p);
      this.send(ws, { v: 1, t: 'desk.me', id: 0, ...(notify?.out ? { out: notify.out } : {}) });
    }
  }

  /** Sitters who have been offline for good stand up (also woken by the alarm). */
  private purgeDesks(now: number) {
    const gone = this.sql
      .exec<{ chair: number }>(
        'DELETE FROM desk_sit WHERE off_since IS NOT NULL AND off_since <= ? RETURNING chair',
        now - DESK_OFFLINE_MS,
      )
      .toArray();
    if (gone.length) this.broadcastDesks();
  }

  /** A person's last connection closed: their seat is held for DESK_OFFLINE_MS, then freed. */
  private deskOffline(uid: string, now: number) {
    this.sql.exec('UPDATE desk_sit SET off_since = ? WHERE uid = ? AND off_since IS NULL', now, uid);
    this.scheduleAlarm();
  }

  private deskMessage(
    ws: WebSocket,
    me: Peer,
    m: Extract<SpaceClientMsg, { t: 'desk.sit' | 'desk.stand' | 'desk.own' }>,
    now: number,
  ) {
    const fail = (code: string, reason?: string) =>
      this.send(ws, { v: 1, t: 'error', code, ...(reason ? { reason } : {}) });
    this.purgeDesks(now);
    if (m.t === 'desk.stand') {
      if (me.desk) {
        this.sql.exec('DELETE FROM desk_sit WHERE uid = ?', me.uid);
        this.standUid(me.uid);
        this.broadcastDesks();
      }
      return;
    }
    const chair = this.deskChair(m.id);
    if (!chair) return fail('no_desk');
    const eff = this.deskOwner(chair);
    const owner = eff.uid;
    if (m.t === 'desk.sit') {
      if (owner && owner !== me.uid && this.online(owner)) {
        return fail('desk_taken', this.memberRow(owner)?.name ?? '');
      }
      const sitter = this.sql
        .exec<{ uid: string }>('SELECT uid FROM desk_sit WHERE chair = ?', chair.id)
        .toArray()[0]?.uid;
      if (sitter && sitter !== me.uid) {
        // the owner coming back takes the chair; nobody else may take a chair that is in use, except one the
        // offline owner left sitting there (the desk of someone who is away is free to anyone)
        const ownerLeftIt = sitter === owner && !this.online(sitter);
        if (owner !== me.uid && !ownerLeftIt) return fail('desk_busy', this.memberRow(sitter)?.name ?? '');
        this.standUid(sitter, owner === me.uid ? { out: me.name } : undefined);
      }
      // desks stand in the house: somebody out in an area is brought home to it
      if (me.area) this.areaGo(ws, me, 0, now);
      // one seat at a time: moving to another desk lets the first one go
      this.sql.exec('DELETE FROM desk_sit WHERE uid = ?', me.uid);
      this.sql.exec('INSERT OR REPLACE INTO desk_sit(chair, uid, off_since) VALUES (?, ?, NULL)', chair.id, me.uid);
      me.desk = chair.id;
      me.deskSeated = false;
      ws.serializeAttachment(me);
      this.send(ws, { v: 1, t: 'desk.me', id: chair.id });
      return this.broadcastDesks();
    }
    // desk.own
    const mine = owner === me.uid;
    const staff = this.can(me.uid, 'desk');
    const target = m.to ? this.memberRow(m.to) : undefined;
    const takeOver = (uid: string): boolean => {
      const have = this.deskOwnedBy(uid);
      if (have && have !== chair.id) {
        if (!m.swap) return false;
        this.sql.exec('DELETE FROM desks WHERE chair = ?', have);
        this.dropDeskNotes('chair = ?', have);
      }
      return true;
    };
    // a desk in an owned private room goes with the room: it is not claimed, released or handed over on its own
    if (eff.room && m.op !== 'decline') return fail('desk_private');
    const setOwner = (uid: string | null) => {
      if (uid) this.sql.exec('INSERT OR REPLACE INTO desks(chair, owner) VALUES (?, ?)', chair.id, uid);
      else {
        this.sql.exec('DELETE FROM desks WHERE chair = ?', chair.id);
        // a desk nobody owns holds no notes
        this.dropDeskNotes('chair = ?', chair.id);
      }
      this.deskTransfers.delete(chair.id);
      this.broadcastDesks();
    };
    switch (m.op) {
      case 'claim':
        if (this.inPrivateRoom(chair.x, chair.y)) return fail('desk_private');
        if (owner) return fail('desk_claimed');
        if (!takeOver(me.uid)) return fail('desk_has');
        return setOwner(me.uid);
      case 'release':
        if (!owner) return;
        if (!mine && !staff) return fail('not_allowed');
        // only the owner may clear the desk top: staff letting a desk go leave the things there
        if (mine && m.wipe) this.wipeDesk(chair.id);
        return setOwner(null);
      case 'give': {
        if (!staff || mine) return fail('not_allowed');
        if (!target || target.banned) return fail('no_member');
        if (this.inPrivateRoom(chair.x, chair.y)) return fail('desk_private');
        if (!takeOver(target.uid)) return fail('desk_has');
        setOwner(target.uid);
        for (const other of this.sockets(target.uid))
          this.send(other, { v: 1, t: 'desk.given', id: chair.id, by: me.name });
        return;
      }
      case 'transfer': {
        if (!mine) return fail('not_allowed');
        if (!target || target.banned || target.uid === me.uid) return fail('no_member');
        this.deskTransfers.set(chair.id, { from: me.uid, to: target.uid, at: now, ...(m.wipe ? { wipe: true } : {}) });
        for (const other of this.sockets(target.uid))
          this.send(other, { v: 1, t: 'desk.given', id: chair.id, by: me.name, offer: true });
        return;
      }
      case 'accept': {
        const t = this.deskTransfers.get(chair.id);
        if (!t || t.to !== me.uid || now - t.at > 10 * 60_000 || owner !== t.from) return fail('no_offer');
        if (!takeOver(me.uid)) return fail('desk_has');
        if (t.wipe) this.wipeDesk(chair.id);
        return setOwner(me.uid);
      }
      case 'decline': {
        const t = this.deskTransfers.get(chair.id);
        if (t?.to === me.uid) this.deskTransfers.delete(chair.id);
        return;
      }
    }
  }
  private deskTransfers = new Map<number, { from: string; to: string; at: number; wipe?: boolean }>();

  /** The owner clears the desk top ("ลบของบนโต๊ะ"): everything that lies on it goes. */
  private wipeDesk(chairId: number) {
    const rows = this.deskRows();
    const chair = rows.find((r) => r.id === chairId);
    if (chair) this.dropDecor(onDeskTop(chair, rows).map((p) => p.id));
  }

  /** A small piece put on the top of a desk by its owner. The house checks everything: owner, list, surface, overlap, cap. */
  private deskAdd(ws: WebSocket, me: Peer, m: Extract<SpaceClientMsg, { t: 'decor.add' }>, now: number) {
    const fail = (code: string) => this.send(ws, { v: 1, t: 'error', code });
    const rows = this.deskRows();
    const chair = rows.find((r) => r.id === m.desk);
    const table = chair && deskTable(chair, rows);
    if (!chair || !table) return fail('no_desk');
    const member = this.memberRow(me.uid);
    if (!member || member.banned || this.deskOwner(chair).uid !== me.uid) return fail('not_allowed');
    const w = DESK_TOP.find(([id]) => id === m.item)?.[2];
    if (w === undefined) return fail('bad_item');
    const mine = onDeskTop(chair, rows, table);
    if (mine.length >= DESK_MAX_ITEMS) return fail('desk_full');
    const others = mine.map((p) => ({ x: p.x, base: p.y, w: deskTopWidth(p.item) ?? 0 }));
    const verdict = deskPlace(deskSurface(table), { x: m.x, base: m.y, w }, others);
    if (verdict !== 'ok') return fail(verdict);
    const n = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM decor WHERE gone_with IS NULL').one().n;
    if (n >= MAX_DECOR) return fail('too_many_decor');
    const row = this.sql
      .exec<DecorRow>(
        'INSERT INTO decor(item, x, y, turn, flip, w, h, desk, by, at) VALUES (?, ?, ?, 0, 0, NULL, NULL, ?, ?, ?) RETURNING *',
        m.item,
        m.x,
        m.y,
        chair.id,
        me.uid,
        now,
      )
      .one();
    this.broadcast({ v: 1, t: 'decor', decor: toDecor(row) });
  }

  /** The desk's owner moves a piece on the top of it (the same checks as adding; the piece may be a loose PC set). */
  private deskMove(
    ws: WebSocket,
    me: Peer,
    m: Extract<SpaceClientMsg, { t: 'decor.move' }>,
    chair: DeskPiece & { id: number },
    owner: string,
    rows: (DeskPiece & { id: number })[],
  ) {
    const fail = (code: string) => this.send(ws, { v: 1, t: 'error', code });
    if (owner !== me.uid) return fail('not_allowed');
    const piece = rows.find((r) => r.id === m.id);
    const table = deskTable(chair, rows);
    const w = piece && deskTopWidth(piece.item);
    if (!piece || w === undefined || !table) return fail('no_desk');
    const others = onDeskTop(chair, rows, table)
      .filter((p) => p.id !== m.id)
      .map((p) => ({ x: p.x, base: p.y, w: deskTopWidth(p.item) ?? 0 }));
    const verdict = deskPlace(deskSurface(table), { x: m.x, base: m.y, w }, others);
    if (verdict !== 'ok') return fail(verdict);
    // from now on it belongs to the desk (a PC set from a ready-made room is adopted at its first move)
    this.sql.exec('UPDATE decor SET x = ?, y = ?, desk = ? WHERE id = ?', m.x, m.y, chair.id, m.id);
    this.broadcast({ v: 1, t: 'decor', decor: this.decorById(m.id)! });
  }

  // ---------- room ownership: owner, lock, knock ----------

  /** The room an edit is about: by id, by the floor a wall stands on, or by the footprint a door is cut into. */
  private roomOfOp(layout: Layout, m: LayoutMsg): Room | undefined {
    switch (m.t) {
      case 'room.edit':
      case 'room.move':
      case 'room.del':
        return layout.rooms.find((q) => q.id === m.id);
      case 'wall.add':
      case 'wall.del':
        return roomHolding(layout, m);
      case 'door.toggle':
        return layout.rooms.find((q) => containsTile(q, m));
      default:
        return undefined;
    }
  }

  /**
   * Would taking this room away (or moving it) remove a door in a wall it shares with a room someone else owns, when this
   * person may not act on that room? Then the whole step is refused (room_owned): the neighbour's doors are the neighbour
   * owner's to change. `going`: rooms deleted in the same step. Staff and the neighbour's owner are never refused.
   */
  private neighbourDoorOwned(layout: Layout, room: Room, uid: string, going: readonly number[] = []): boolean {
    if (this.overridesRooms(uid)) return false;
    return layout.rooms.some((q) => {
      if (q.id === room.id || going.includes(q.id) || !q.owner || q.owner === uid) return false;
      const sw = sharedWall(room, q);
      return !!sw && (layout.doors ?? []).some((d) => overlaps(d, sw.rect));
    });
  }

  /** Would one of these new doors cut into a room that belongs to somebody else, whom this person may not overrule? */
  private doorsIntoOwned(layout: Layout, doors: readonly TileRect[], uid: string): boolean {
    return !this.overridesRooms(uid) && doorsIntoOwned(layout, doors, uid);
  }

  /** The same for every doorway the step would open, a corridor's included. */
  private opensOwned(before: Layout, after: Layout, uid: string): boolean {
    return !this.overridesRooms(uid) && opensIntoOwned(before, after, uid);
  }

  /** The owner of the owned room whose footprint holds this furniture foot (map px), if any. */
  private ownerAt(x: number, y: number): string | undefined {
    return this.ownedRooms().find((r) => containsFoot(r, x, y))?.owner;
  }

  private ownedRooms() {
    return this.sql
      .exec<{ owner: string; x: number; y: number; w: number; h: number }>(
        'SELECT owner, x, y, w, h FROM rooms WHERE deleted_at IS NULL AND owner IS NOT NULL',
      )
      .toArray();
  }

  /** Read permissions and room ownership once per synchronous pass only. */
  private decorCheck(uid: string) {
    const can = this.canDecorate(uid);
    const staff = this.overridesRooms(uid);
    type Spot = { x: number; y: number };
    const rooms = this.ownedRooms();
    const ownerAt = (spot: Spot) => rooms.find((r) => containsFoot(r, spot.x, spot.y))?.owner;
    // Ordinary floor edits need neither private room flags nor desk claims. Resolve both lazily,
    // under the same room-over-claim rule as deskOwner(), at most once per batch.
    let privateRooms: (Spot & { w: number; h: number })[] | undefined;
    let claims: Map<number, string> | undefined;
    const deskOwner = (chair: Spot & { id: number }) => {
      privateRooms ??= this.privateRooms();
      if (privateRooms.some((r) => containsFoot(r, chair.x, chair.y))) return ownerAt(chair);
      claims ??= new Map(
        this.sql
          .exec<{ chair: number; owner: string }>('SELECT chair, owner FROM desks')
          .toArray()
          .map((r) => [r.chair, r.owner]),
      );
      return claims.get(chair.id);
    };
    const gate = (spot: Spot): 'ok' | 'room_owned' | 'not_allowed' => {
      const owner = ownerAt(spot);
      if (owner && owner !== uid && !staff) return 'room_owned';
      if (owner !== uid && !can) return 'not_allowed';
      return 'ok';
    };
    return { gate, deskOwner };
  }

  private decorGate(uid: string, ...spots: { x: number; y: number }[]): 'ok' | 'not_allowed' | 'room_owned' {
    const { gate: check } = this.decorCheck(uid);
    for (const spot of spots) {
      const gate = check(spot);
      if (gate !== 'ok') return gate;
    }
    return 'ok';
  }

  private ownRow(id: number) {
    return this.sql
      .exec<{ id: number; priv: number; owner: string | null; locked: number; plate: string; name: string }>(
        'SELECT id, priv, owner, locked, plate, name FROM rooms WHERE id = ? AND deleted_at IS NULL',
        id,
      )
      .toArray()[0];
  }

  private roomOwnedBy(uid: string): number | undefined {
    return this.sql
      .exec<{ id: number }>('SELECT id FROM rooms WHERE owner = ? AND deleted_at IS NULL AND priv = 1', uid)
      .toArray()[0]?.id;
  }

  /** Make `uid` the owner (or nobody): the plate and the lock start fresh; the furniture is left alone. */
  private setOwner(id: number, uid: string | null) {
    this.sql.exec('UPDATE rooms SET owner = ?, locked = 0, plate = ? WHERE id = ?', uid, '', id);
    this.sql.exec('DELETE FROM room_pass WHERE room = ?', id);
    this.transfers.delete(id);
  }

  private ownersChanged(by: number | undefined, room: number) {
    this.broadcast({ v: 1, t: 'layout', layout: this.bumpLayout(), ...(by ? { by } : {}), did: 'own', room });
    // the desks of a private room go with the room: its owner is theirs
    this.broadcastDesks();
  }

  /** A member left or was removed: their room goes back to "ว่าง" at once (the furniture stays). */
  private releaseRoomsOf(uid: string) {
    const rows = this.sql.exec<{ id: number }>('SELECT id FROM rooms WHERE owner = ?', uid).toArray();
    this.sql.exec('DELETE FROM room_pass WHERE uid = ?', uid);
    for (const [k, t] of this.transfers) if (t.to === uid || t.from === uid) this.transfers.delete(k);
    for (const [k, kn] of this.knocks) if (kn.uid === uid) this.knocks.delete(k);
    if (!rows.length) return;
    for (const { id } of rows) this.setOwner(id, null);
    this.ownersChanged(undefined, rows[0]!.id);
  }

  // ---------- notes stuck on desks ----------

  private toDeskNote(r: {
    id: number;
    chair: number;
    uid: string;
    name: string;
    text: string;
    priv: number;
    pinned?: number;
    at: number;
  }): DeskNote {
    return {
      id: r.id,
      chair: r.chair,
      uid: r.uid,
      name: r.name,
      text: r.text,
      ...(r.priv ? { priv: true as const } : {}),
      ...(r.pinned && !r.priv ? { pinned: true as const } : {}),
      at: r.at,
    };
  }

  /** What this person may see: every public note and their own private ones, never anyone else's private note. */
  private deskNotesFor(uid: string): DeskNote[] {
    return this.sql
      .exec<{
        id: number;
        chair: number;
        uid: string;
        name: string;
        text: string;
        priv: number;
        pinned: number;
        at: number;
      }>(
        'SELECT id, chair, uid, name, text, priv, pinned, at FROM desk_notes WHERE priv = 0 OR uid = ? ORDER BY id',
        uid,
      )
      .toArray()
      .map((r) => this.toDeskNote(r));
  }

  /** Delete the notes matching `where` (a fixed clause, never user text) and tell who may have seen them. */
  private dropDeskNotes(where: string, ...args: (string | number)[]) {
    const rows = this.sql
      .exec<{ id: number; uid: string; priv: number }>(`SELECT id, uid, priv FROM desk_notes WHERE ${where}`, ...args)
      .toArray();
    if (!rows.length) return;
    this.sql.exec(`DELETE FROM desk_notes WHERE ${where}`, ...args);
    const open = rows.filter((r) => !r.priv).map((r) => r.id);
    if (open.length) this.broadcast({ v: 1, t: 'desknote.del', ids: open });
    const own = new Map<string, number[]>();
    for (const r of rows) if (r.priv) own.set(r.uid, [...(own.get(r.uid) ?? []), r.id]);
    for (const [uid, ids] of own) for (const ws of this.sockets(uid)) this.send(ws, { v: 1, t: 'desknote.del', ids });
  }

  /** Who owns this desk now (also for a desk whose chair is hidden by a delete that can still be undone). */
  private deskOwnerOf(chair: number): string | undefined {
    const row = this.deskChair(chair);
    if (row) return this.deskOwner(row).uid;
    return this.sql.exec<{ owner: string }>('SELECT owner FROM desks WHERE chair = ?', chair).toArray()[0]?.owner;
  }

  private deskNoteMessage(
    ws: WebSocket,
    me: Peer,
    m: Extract<SpaceClientMsg, { t: 'desknote.add' | 'desknote.del' | 'desknote.pin' }>,
  ) {
    const fail = (code: string) => this.send(ws, { v: 1, t: 'error', code });
    if (m.t === 'desknote.pin') {
      const row = this.sql
        .exec<{ id: number; chair: number; uid: string; priv: number }>(
          'SELECT id, chair, uid, priv FROM desk_notes WHERE id = ?',
          m.id,
        )
        .toArray()[0];
      if (!row) return fail('no_note');
      // only a public note shows on the map; its writer or the owner of the desk decides
      if (row.priv) return fail('desknote_private');
      if (row.uid !== me.uid && this.deskOwnerOf(row.chair) !== me.uid) return fail('not_allowed');
      // one per desk: the others on the desk are taken off first, and everything that changed goes out
      const changed = this.sql
        .exec<{ id: number }>(
          'SELECT id FROM desk_notes WHERE chair = ? AND priv = 0 AND pinned = ? AND id <> ?',
          row.chair,
          1,
          row.id,
        )
        .toArray()
        .map((r) => r.id);
      const was = this.sql.exec<{ pinned: number }>('SELECT pinned FROM desk_notes WHERE id = ?', row.id).one().pinned;
      if (m.on) for (const id of changed) this.sql.exec('UPDATE desk_notes SET pinned = 0 WHERE id = ?', id);
      else changed.length = 0;
      if (!!was !== m.on) {
        this.sql.exec('UPDATE desk_notes SET pinned = ? WHERE id = ?', m.on ? 1 : 0, row.id);
        changed.push(row.id);
      }
      for (const id of changed) {
        const n = this.sql
          .exec<{
            id: number;
            chair: number;
            uid: string;
            name: string;
            text: string;
            priv: number;
            pinned: number;
            at: number;
          }>('SELECT id, chair, uid, name, text, priv, pinned, at FROM desk_notes WHERE id = ?', id)
          .one();
        this.broadcast({ v: 1, t: 'desknote', note: this.toDeskNote(n) });
      }
      return;
    }
    if (m.t === 'desknote.del') {
      const row = this.sql
        .exec<{ id: number; chair: number; uid: string; priv: number }>(
          'SELECT id, chair, uid, priv FROM desk_notes WHERE id = ?',
          m.id,
        )
        .toArray()[0];
      if (!row) return fail('no_note');
      // the writer takes their own down; the owner of the desk clears the public ones on it, never a private one
      const ok = row.uid === me.uid || (!row.priv && this.deskOwnerOf(row.chair) === me.uid);
      if (!ok) return fail('not_allowed');
      return this.dropDeskNotes('id = ?', row.id);
    }
    const chair = this.deskChair(m.chair);
    if (!chair) return fail('no_desk');
    if (!this.deskOwner(chair).uid) return fail('desknote_no_owner');
    const priv = m.priv === true;
    const count = (where: string, ...args: (string | number)[]) =>
      this.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM desk_notes WHERE ${where}`, ...args).one().n;
    if (count('uid = ?', me.uid) >= DESK_NOTES_PER_PERSON) return fail('desknote_quota');
    if (
      priv
        ? count('chair = ? AND uid = ? AND priv = 1', chair.id, me.uid) >= DESK_NOTES_PRIVATE
        : count('chair = ? AND priv = 0', chair.id) >= DESK_NOTES_PUBLIC
    )
      return fail('desknote_full');
    const at = Date.now();
    const text = m.text.slice(0, DESK_NOTE_MAX);
    const id = this.sql
      .exec<{ id: number }>(
        'INSERT INTO desk_notes(chair, uid, name, text, priv, at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id',
        chair.id,
        me.uid,
        me.name,
        text,
        priv ? 1 : 0,
        at,
      )
      .one().id;
    const note = this.toDeskNote({ id, chair: chair.id, uid: me.uid, name: me.name, text, priv: priv ? 1 : 0, at });
    // a private note goes only to its writer's own tabs: never broadcast
    if (priv) for (const s of this.sockets(me.uid)) this.send(s, { v: 1, t: 'desknote', note });
    else this.broadcast({ v: 1, t: 'desknote', note });
  }

  /** A member left or was removed: their desk is free again and they stand up. */
  private releaseDesksOf(uid: string) {
    const had = this.deskOwnedBy(uid) !== undefined;
    // what they wrote is gone with them, and so is what was stuck on the desk they leave
    this.dropDeskNotes('uid = ? OR chair IN (SELECT chair FROM desks WHERE owner = ?)', uid, uid);
    this.sql.exec('DELETE FROM desks WHERE owner = ?', uid);
    this.sql.exec('DELETE FROM desk_sit WHERE uid = ?', uid);
    for (const [k, t] of this.deskTransfers) if (t.to === uid || t.from === uid) this.deskTransfers.delete(k);
    this.broadcastDesks();
    void had;
  }

  /** Offers of a room from its owner, waiting for the other person to accept (in memory). */
  private transfers = new Map<number, { from: string; to: string; at: number }>();
  /** Knocks waiting for an answer, `uid>room` -> who knocked (in memory: a woken house starts clean). */
  private knocks = new Map<string, { uid: string; sid: number; room: number; at: number }>();
  /** `uid>room` -> when this person may knock again. */
  private knockWait = new Map<string, number>();

  private ownMessage(ws: WebSocket, me: Peer, m: Extract<SpaceClientMsg, { t: 'room.own' }>, now: number) {
    const fail = (code: string) => this.send(ws, { v: 1, t: 'error', code });
    const row = this.ownRow(m.id);
    if (!row?.priv) return fail('no_room');
    const staff = this.can(me.uid, 'build');
    const overrides = this.overridesRooms(me.uid);
    const mine = row.owner === me.uid;
    const target = m.to ? this.memberRow(m.to) : undefined;
    // one room per person: taking or being given another one needs the go-ahead to let the old one go
    const takeOver = (uid: string): boolean => {
      const have = this.roomOwnedBy(uid);
      if (have && have !== row.id) {
        if (!m.swap) return false;
        this.setOwner(have, null);
      }
      return true;
    };
    switch (m.op) {
      case 'claim':
        if (row.owner) return fail('room_taken');
        if (!takeOver(me.uid)) return fail('has_room');
        this.setOwner(row.id, me.uid);
        return this.ownersChanged(me.sid, row.id);
      case 'give': {
        // staff hand out a room that is not their own at once; the owner of a room offers it (transfer) instead
        if (!staff || mine || (row.owner && !overrides)) return fail('not_allowed');
        if (!target || target.banned) return fail('no_member');
        if (target.uid === row.owner) return;
        // taking over lets go of the room the target has now: that is another person's room unless it is mine
        const have = this.roomOwnedBy(target.uid);
        if (have && have !== row.id && target.uid !== me.uid && !overrides) return fail('not_allowed');
        if (!takeOver(target.uid)) return fail('has_room');
        this.setOwner(row.id, target.uid);
        this.ownersChanged(me.sid, row.id);
        for (const other of this.sockets(target.uid))
          this.send(other, { v: 1, t: 'room.given', id: row.id, by: me.name });
        return;
      }
      case 'release':
        if (!row.owner) return;
        if (!mine && !overrides) return fail('not_allowed');
        this.setOwner(row.id, null);
        return this.ownersChanged(me.sid, row.id);
      case 'lock':
      case 'unlock':
        if (!mine) return fail('not_allowed');
        this.sql.exec('UPDATE rooms SET locked = ? WHERE id = ?', m.op === 'lock' ? 1 : 0, row.id);
        return this.ownersChanged(me.sid, row.id);
      case 'plate':
        if (!mine) return fail('not_allowed');
        this.sql.exec('UPDATE rooms SET plate = ? WHERE id = ?', m.text ?? '', row.id);
        return this.ownersChanged(me.sid, row.id);
      case 'transfer': {
        if (!mine) return fail('not_allowed');
        if (!target || target.banned || target.uid === me.uid) return fail('no_member');
        this.transfers.set(row.id, { from: me.uid, to: target.uid, at: now });
        for (const other of this.sockets(target.uid))
          this.send(other, { v: 1, t: 'room.given', id: row.id, by: me.name, offer: true });
        return;
      }
      case 'accept': {
        const t = this.transfers.get(row.id);
        if (!t || t.to !== me.uid || now - t.at > 10 * 60_000 || row.owner !== t.from) return fail('no_offer');
        if (!takeOver(me.uid)) return fail('has_room');
        this.setOwner(row.id, me.uid);
        return this.ownersChanged(me.sid, row.id);
      }
      case 'decline': {
        const t = this.transfers.get(row.id);
        if (t?.to === me.uid) this.transfers.delete(row.id);
        return;
      }
    }
  }

  /** The voice setting of a built room: its owner (a private room) or the staff. */
  private roomVoiceMessage(ws: WebSocket, me: Peer, m: Extract<SpaceClientMsg, { t: 'room.voice' }>) {
    const row = this.ownRow(m.id);
    if (!row) return this.send(ws, { v: 1, t: 'error', code: 'no_room' });
    const mayAdjust = this.can(me.uid, 'build') && (!row.owner || this.overridesRooms(me.uid));
    if (!mayAdjust && !(row.priv && row.owner === me.uid))
      return this.send(ws, { v: 1, t: 'error', code: 'not_allowed' });
    this.sql.exec('UPDATE rooms SET voice = ?, auto_mute = ? WHERE id = ?', m.voice, m.autoMute ? 1 : 0, row.id);
    this.ownersChanged(me.sid, row.id);
  }

  /** Is this person walking into a locked room without being let in? A pass is spent when it is used. */
  private mayEnter(uid: string, roomId: number, now: number): boolean {
    const row = this.ownRow(roomId);
    if (!row?.priv || !row.owner || !row.locked || row.owner === uid) return true;
    const pass = this.sql
      .exec<{ expires: number }>('SELECT expires FROM room_pass WHERE room = ? AND uid = ?', roomId, uid)
      .toArray()[0];
    if (!pass) return false;
    this.sql.exec('DELETE FROM room_pass WHERE room = ? AND uid = ?', roomId, uid);
    return pass.expires > now;
  }

  private passesOf(uid: string, now: number): { id: number; ms: number }[] {
    this.sql.exec('DELETE FROM room_pass WHERE expires <= ?', now);
    return this.sql
      .exec<{ room: number; expires: number }>('SELECT room, expires FROM room_pass WHERE uid = ?', uid)
      .toArray()
      .map((r) => ({ id: r.room, ms: r.expires - now }));
  }

  private knockMessage(ws: WebSocket, me: Peer, id: number, now: number) {
    const fail = (code: string, reason?: string) =>
      this.send(ws, { v: 1, t: 'error', code, ...(reason ? { reason } : {}) });
    const row = this.ownRow(id);
    if (!row?.priv || !row.owner || !row.locked) return fail('no_room');
    if (row.owner === me.uid) return fail('not_allowed');
    const owner = this.memberRow(row.owner);
    const name = owner?.name ?? 'เจ้าของห้อง';
    const key = `${me.uid}>${id}`;
    const left = this.passesOf(me.uid, now).find((p) => p.id === id);
    if (left) return this.send(ws, { v: 1, t: 'room.reply', id, result: 'allow', name, ms: left.ms });
    const wait = (this.knockWait.get(key) ?? 0) - now;
    if (wait > 0) return fail('knock_wait', String(Math.ceil(wait / 1000)));
    const live = this.knocks.get(key);
    if (live && now - live.at < KNOCK_STALE_MS) return;
    const there = this.sockets(row.owner);
    // offline or in focus mode: the visitor hears it at once and the owner is not disturbed
    if (!there.length) {
      this.knockWait.set(key, now + 5000);
      return this.send(ws, { v: 1, t: 'room.reply', id, result: 'away', name });
    }
    if (there.every((other) => (other.deserializeAttachment() as Peer).status === 'focus')) {
      this.knockWait.set(key, now + 5000);
      return this.send(ws, { v: 1, t: 'room.reply', id, result: 'busy', name });
    }
    if (this.knocks.size > 200)
      for (const [k, kn] of this.knocks) if (now - kn.at > KNOCK_STALE_MS) this.knocks.delete(k);
    this.knocks.set(key, { uid: me.uid, sid: me.sid, room: id, at: now });
    for (const other of there) this.send(other, { v: 1, t: 'room.knock', id, from: me.sid, name: me.name });
    this.pushCall([row.owner], me, 'room-knock');
  }

  private answerKnock(ws: WebSocket, me: Peer, m: Extract<SpaceClientMsg, { t: 'room.answer' }>, now: number) {
    const row = this.ownRow(m.id);
    if (!row?.priv || row.owner !== me.uid) return this.send(ws, { v: 1, t: 'error', code: 'not_allowed' });
    const found = [...this.knocks.entries()].find(([, k]) => k.room === m.id && k.sid === m.sid);
    if (!found || now - found[1].at > KNOCK_STALE_MS) return this.send(ws, { v: 1, t: 'error', code: 'no_knock' });
    const [key, k] = found;
    this.knocks.delete(key);
    for (const other of this.sockets(me.uid)) this.send(other, { v: 1, t: 'room.knock.end', id: m.id, from: m.sid });
    if (m.allow) {
      this.sql.exec(
        'INSERT OR REPLACE INTO room_pass(room, uid, expires) VALUES (?, ?, ?)',
        m.id,
        k.uid,
        now + PASS_MS,
      );
      this.knockWait.delete(key);
    } else this.knockWait.set(key, now + KNOCK_WAIT_MS);
    const reply: SpaceServerMsg = {
      v: 1,
      t: 'room.reply',
      id: m.id,
      result: m.allow ? 'allow' : 'deny',
      name: me.name,
      ...(m.allow ? { ms: PASS_MS } : {}),
    };
    for (const other of this.sockets(k.uid)) this.send(other, reply);
  }

  /** The room builder's messages. Positions are not checked against walls: people move on their own say. */
  private async layoutMessage(ws: WebSocket, me: Peer, m: LayoutMsg, now: number): Promise<void> {
    if (!this.can(me.uid, 'build')) {
      // Private room owners may change finishes, never the footprint or name.
      const own = m.t === 'room.edit' && this.layout().rooms.find((r) => r.id === m.id && r.priv && r.owner === me.uid);
      if (
        m.t !== 'room.edit' ||
        !own ||
        m.name !== undefined ||
        m.x !== own.x ||
        m.y !== own.y ||
        m.w !== own.w ||
        m.h !== own.h
      )
        return this.send(ws, { v: 1, t: 'error', code: 'not_allowed' });
    }
    if (!this.layoutAllowed(me.uid, now)) return this.send(ws, { v: 1, t: 'error', code: 'rate_limited' });
    let layout = this.layout();
    // an owned room is run by its owner (and the house's staff): nobody else changes its shape
    const target = this.roomOfOp(layout, m);
    if (target?.owner && target.owner !== me.uid && !this.overridesRooms(me.uid))
      return this.send(ws, { v: 1, t: 'error', code: 'room_owned' });
    const done = (
      did:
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
        | 'own',
      room?: number,
    ) => {
      this.broadcast({ v: 1, t: 'layout', layout: this.bumpLayout(), by: me.sid, did, ...(room ? { room } : {}) });
      if (did === 'room.del' || did === 'room.undo') this.roomHistoryChanged();
      // a meeting room that has just come (or come back) gets its state to everyone, so its card works at once
      if (did === 'prefab' || did === 'room.undo') {
        const views = this.meetsOf(Date.now());
        for (const [zone, meet] of Object.entries(views)) this.broadcast({ v: 1, t: 'mt.room', zone, meet });
      }
    };
    switch (m.t) {
      case 'land.add': {
        const r = { x: m.x, y: m.y, w: m.w, h: m.h };
        const c = checkLand(layout, r);
        if (!c.ok) return this.layoutError(ws, c.reason);
        this.sql.exec(
          'INSERT INTO land(x, y, w, h, by, at) VALUES (?, ?, ?, ?, ?, ?)',
          r.x,
          r.y,
          r.w,
          r.h,
          me.uid,
          now,
        );
        return done('land');
      }
      case 'land.paint': {
        // land painted with the brush: tiles added and erased in one go, stored as rectangles (ADR 0049)
        const c = checkLandPaint(layout, m.add ?? [], m.del ?? [], this.anchors());
        if (!c.ok) return this.layoutError(ws, c.reason);
        this.ctx.storage.transactionSync(() => {
          for (const id of c.remove) this.sql.exec('DELETE FROM land WHERE id = ?', id);
          for (const r of c.insert)
            this.sql.exec(
              'INSERT INTO land(x, y, w, h, by, at) VALUES (?, ?, ?, ?, ?, ?)',
              r.x,
              r.y,
              r.w,
              r.h,
              me.uid,
              now,
            );
        });
        return done('land');
      }
      case 'room.prefab': {
        this.forgetOldRooms(now);
        const c = checkPrefab(layout, this.anchors(), m, MAX_DECOR);
        if (!c.ok) return this.layoutError(ws, c.reason);
        const p = prefabById(m.prefab)!;
        const rect = prefabRect(p, m.x, m.y);
        const doors = defaultPrefabDoors(withoutOrphanDoors(layout), p, m.x, m.y);
        const before = withoutOrphanDoors(layout);
        const after = plusBuilt(before, { rooms: [rect], walls: prefabWalls(p, m.x, m.y), doors });
        if (this.doorsIntoOwned(layout, doors, me.uid) || this.opensOwned(before, after, me.uid))
          return this.send(ws, { v: 1, t: 'error', code: 'room_owned' });
        const placed: number[] = [];
        let roomId = 0;
        // the room, its walls and doors and every piece of furniture, or nothing
        this.ctx.storage.transactionSync(() => {
          this.dropOrphanDoors(layout);
          roomId = this.sql
            .exec<{ id: number }>(
              'INSERT INTO rooms(name, x, y, w, h, floor, wall, by, at, priv, meet, auto_mute) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
              p.name,
              rect.x,
              rect.y,
              rect.w,
              rect.h,
              p.floor,
              p.wall,
              me.uid,
              now,
              p.private ? 1 : 0,
              p.meeting ? 1 : 0,
              p.autoMute ? 1 : 0,
            )
            .one().id;
          for (const w of prefabWalls(p, m.x, m.y))
            this.sql.exec(
              'INSERT INTO walls(x, y, w, h, by, at) VALUES (?, ?, ?, ?, ?, ?)',
              w.x,
              w.y,
              w.w,
              w.h,
              me.uid,
              now,
            );
          for (const d of doors)
            this.sql.exec(
              'INSERT INTO doors(x, y, w, h, by, at) VALUES (?, ?, ?, ?, ?, ?)',
              d.x,
              d.y,
              d.w,
              d.h,
              me.uid,
              now,
            );
          for (const q of prefabPieces(p, m.x, m.y, prefabPiecesFor(p, doors, m.x, m.y)))
            placed.push(
              this.sql
                .exec<{ id: number }>(
                  'INSERT INTO decor(item, x, y, turn, flip, w, h, by, at) VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, ?) RETURNING id',
                  q.item,
                  q.x,
                  q.y,
                  q.turn,
                  q.flip ? 1 : 0,
                  me.uid,
                  now,
                )
                .one().id,
            );
        });
        done('prefab', roomId);
        this.broadcast({ v: 1, t: 'decor.batch', decor: this.decorByIds(placed), gone: [] });
        return;
      }
      case 'room.plan': {
        this.forgetOldRooms(now);
        const base = planById(m.plan, this.mapVer());
        // (a map v3 house puts a plan wherever the client found room for it; the check below is the real one)
        const plan = base && this.mapVer() === 'v3' ? shiftPlan(base, m.dx, m.dy) : base;
        const c = checkPlan(layout, this.anchors(), m, MAX_DECOR);
        if (!c.ok || !plan) return this.layoutError(ws, c.ok ? 'bad_prefab' : c.reason);
        const parts = plan.rooms.map((pr) => planRoom(pr)!);
        const planDoors = parts.flatMap((q) => q.doors);
        const clean = withoutOrphanDoors(layout);
        const planned = plusBuilt(clean, {
          rooms: parts.map((q) => q.rect),
          corridors: plan.corridors,
          walls: parts.flatMap((q) => q.walls),
          doors: planDoors,
        });
        if (this.doorsIntoOwned(layout, planDoors, me.uid) || this.opensOwned(clean, planned, me.uid))
          return this.send(ws, { v: 1, t: 'error', code: 'room_owned' });
        // all in one transaction, or nothing
        let first = 0;
        let placed: number[] = [];
        // a fused plan moves furniture (see insertPlan): remember where it stood, to tell the clients what changed
        const before = plan.fuse ? new Map(this.decor().map((d) => [d.id, d])) : null;
        this.ctx.storage.transactionSync(() => {
          ({ first, placed } = this.insertPlan(plan, layout, me.uid, now));
        });
        done('prefab', first);
        this.broadcast({ v: 1, t: 'decor.batch', decor: this.decorByIds(placed), gone: [] });
        if (before) {
          const now2 = this.decor();
          this.broadcast({
            v: 1,
            t: 'decor.batch',
            decor: now2.filter((d) => {
              const b = before.get(d.id);
              return b && (b.x !== d.x || b.y !== d.y);
            }),
            gone: [...before.keys()].filter((id) => !now2.some((d) => d.id === id)),
          });
        }
        return;
      }
      case 'room.unplan': {
        const base = planById(m.plan, this.mapVer());
        const plan = base && this.mapVer() === 'v3' ? shiftPlan(base, m.dx, m.dy) : base;
        if (!plan) return this.layoutError(ws, 'bad_prefab');
        const spots = plan.rooms.map((pr) => planRoom(pr)!.rect);
        const mine = layout.rooms.filter((r) =>
          spots.some((q) => q.x === r.x && q.y === r.y && q.w === r.w && q.h === r.h),
        );
        if (!mine.length) return this.layoutError(ws, 'missing');
        if (mine.some((r) => r.owner && r.owner !== me.uid) && !this.overridesRooms(me.uid))
          return this.send(ws, { v: 1, t: 'error', code: 'room_owned' });
        // the tables of the board-game sets in these rooms close with them (nothing is changed while a game runs there)
        {
          const going = mine.map((r) => r.id);
          if (mine.some((r) => this.neighbourDoorOwned(layout, r, me.uid, going)))
            return this.send(ws, { v: 1, t: 'error', code: 'room_owned' });
        }
        const code = await this.closeSetsInRooms(mine);
        if (code) return this.send(ws, { v: 1, t: 'error', code });
        layout = this.layout();
        const hidden: number[] = [];
        this.ctx.storage.transactionSync(() => {
          const going = mine.map((r) => r.id);
          const groups = this.decorGroups(mine);
          const seen = new Set<number>();
          for (const [index, room] of mine.entries()) {
            // what stands on a wall line shared with a room that stays belongs to that room's wall too: it stays
            const keep = sharedRects(layout, room, going);
            const here = groups[index]!.filter(
              (d) => !seen.has(d.id) && !keep.some((k) => containsFoot(k, d.x, d.y)),
            ).map((d) => d.id);
            for (const id of here) seen.add(id);
            hidden.push(...here);
            this.sql.exec('UPDATE rooms SET deleted_at = ? WHERE id = ?', now, room.id);
            for (const s of wallsOfRoom(layout, room))
              this.sql.exec('UPDATE walls SET gone_with = ? WHERE id = ?', room.id, s.id);
            for (const id of here) this.sql.exec('UPDATE decor SET gone_with = ? WHERE id = ?', room.id, id);
            // the doors cut in its walls go too (they would be left hanging in the open otherwise), and so do the doors in
            // a wall it shares with a room that stays (that room's wall is left whole)
            const out = new Set(doorsGoingWith(layout, room, going).map((d) => d.id));
            for (const d of layout.doors ?? []) if (containsRect(room, d)) out.add(d.id);
            for (const id of out) this.sql.exec('UPDATE doors SET gone_with = ? WHERE id = ?', room.id, id);
          }
          for (const r of plan.corridors)
            this.sql.exec('DELETE FROM corridors WHERE x = ? AND y = ? AND w = ? AND h = ?', r.x, r.y, r.w, r.h);
          // Read the surviving geometry once. A removed plot cannot support the next deletion.
          const after = this.layout();
          const removed = reclaimPlots(after, plan.land, this.anchors());
          for (const id of removed) this.sql.exec('DELETE FROM land WHERE id = ?', id);
          // The original v2 map returns once no surviving plot overlaps its rows.
          if (plan.fuse && after.fuse && !after.land.some((q) => overlaps(q, HOUSE_RECT.v2) && !removed.includes(q.id)))
            this.setKv('fuse', null);
        });
        done('room.del', mine[0]!.id);
        if (hidden.length) this.broadcast({ v: 1, t: 'decor.batch', decor: [], gone: hidden });
        return;
      }
      case 'room.add': {
        this.forgetOldRooms(now);
        const r = { x: m.x, y: m.y, w: m.w, h: m.h };
        const c = checkRoom(layout, r, this.anchors());
        if (!c.ok) return this.layoutError(ws, c.reason);
        if (this.opensOwned(layout, plusBuilt(layout, { rooms: [r] }), me.uid))
          return this.send(ws, { v: 1, t: 'error', code: 'room_owned' });
        const row = this.sql
          .exec<{ id: number }>(
            'INSERT INTO rooms(name, x, y, w, h, floor, wall, by, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
            m.name ?? '',
            r.x,
            r.y,
            r.w,
            r.h,
            m.floor ?? 0,
            m.wall ?? 0,
            me.uid,
            now,
          )
          .one();
        return done('room', row.id);
      }
      case 'land.del': {
        const c = checkLandDel(layout, m.id, this.anchors());
        if (!c.ok) return this.layoutError(ws, c.reason);
        this.sql.exec('DELETE FROM land WHERE id = ?', m.id);
        return done('land.del');
      }
      case 'room.edit': {
        const old = layout.rooms.find((q) => q.id === m.id);
        const c = checkRoomEdit(layout, m.id, m, this.anchors());
        if (!c.ok || !old) return this.layoutError(ws, c.ok ? 'missing' : c.reason);
        if (this.opensOwned(layout, roomChanged(layout, m.id, m, false), me.uid))
          return this.send(ws, { v: 1, t: 'error', code: 'room_owned' });
        this.sql.exec(
          'UPDATE rooms SET x = ?, y = ?, w = ?, h = ?, name = ?, floor = ?, wall = ? WHERE id = ?',
          m.x,
          m.y,
          m.w,
          m.h,
          m.name ?? old.name,
          m.floor ?? old.floor,
          m.wall ?? old.wall,
          m.id,
        );
        return done('room.edit', m.id);
      }
      case 'room.move': {
        const old = layout.rooms.find((q) => q.id === m.id);
        const c = checkRoomMove(layout, m.id, m.x, m.y, this.anchors());
        if (!c.ok || !old) return this.layoutError(ws, c.ok ? 'missing' : c.reason);
        // the room and the furniture standing in it move together, in one step
        // (what stands on a wall line it shares with a neighbour stays with the neighbour)
        if (this.neighbourDoorOwned(layout, old, me.uid))
          return this.send(ws, { v: 1, t: 'error', code: 'room_owned' });
        const to = { x: m.x, y: m.y, w: old.w, h: old.h };
        if (this.opensOwned(layout, roomChanged(layout, m.id, to, true), me.uid))
          return this.send(ws, { v: 1, t: 'error', code: 'room_owned' });
        const lines = sharedRects(layout, old);
        const moved = this.decorIn(old, lines);
        const dx = (m.x - old.x) * TILE;
        const dy = (m.y - old.y) * TILE;
        this.ctx.storage.transactionSync(() => {
          this.sql.exec('UPDATE rooms SET x = ?, y = ? WHERE id = ?', m.x, m.y, m.id);
          // interior walls and the hand-made doors in the room go along (the doors in its own walls too)
          const ox = m.x - old.x;
          const oy = m.y - old.y;
          for (const s of wallsOfRoom(layout, old))
            this.sql.exec('UPDATE walls SET x = x + ?, y = y + ? WHERE id = ?', ox, oy, s.id);
          for (const d of layout.doors ?? []) {
            if (containsRect(old, d)) this.sql.exec('UPDATE doors SET x = x + ?, y = y + ? WHERE id = ?', ox, oy, d.id);
            // a doorway cut in the neighbour's wall across the line they shared cannot follow: it closes (the wall is left
            // whole). It is hidden, never dropped (gone_with is minus the room's id: nothing brings it back by accident)
            else if (lines.some((l) => overlaps(d, l)))
              this.sql.exec('UPDATE doors SET gone_with = ? WHERE id = ?', -old.id, d.id);
          }
          for (const id of moved) this.sql.exec('UPDATE decor SET x = x + ?, y = y + ? WHERE id = ?', dx, dy, id);
        });
        done('room.move', m.id);
        if (moved.length) this.broadcast({ v: 1, t: 'decor.batch', decor: this.decorByIds(moved), gone: [] });
        return;
      }
      case 'room.del': {
        const room = layout.rooms.find((q) => q.id === m.id);
        if (!room) return this.layoutError(ws, 'missing');
        // Reject the whole operation before closing a table or revoking any guest passes.
        if (this.neighbourDoorOwned(layout, room, me.uid))
          return this.send(ws, { v: 1, t: 'error', code: 'room_owned' });
        // Sets on the shared wall stay with the neighbour, including their live tables.
        const hidden = this.decorIn(room, sharedRects(layout, room));
        const hide = () => {
          this.sql.exec('UPDATE rooms SET deleted_at = ? WHERE id = ?', now, room.id);
          for (const s of wallsOfRoom(layout, room))
            this.sql.exec('UPDATE walls SET gone_with = ? WHERE id = ?', room.id, s.id);
          for (const id of hidden) this.sql.exec('UPDATE decor SET gone_with = ? WHERE id = ?', room.id, id);
          // the doors that only stood in this room's walls go with it (a door that another room still uses stays), and so
          // does every door in a wall it shared with a neighbour: the neighbour's wall is left whole
          for (const d of doorsGoingWith(layout, room))
            this.sql.exec('UPDATE doors SET gone_with = ? WHERE id = ?', room.id, d.id);
          done('room.del', room.id);
          if (hidden.length) this.broadcast({ v: 1, t: 'decor.batch', decor: [], gone: hidden });
        };
        const open = this.openSetTablesOf(hidden);
        if (!open.length) return hide();
        // Finish inside the same input gate as the table RPCs. A door, owner or set cannot
        // change between the permission check and hiding the room after the final await.
        const code = await this.closeSetBatch(open, [], hide);
        if (code) return this.send(ws, { v: 1, t: 'error', code });
        return;
      }
      case 'room.undo': {
        const row = this.sql
          .exec<RoomRow & { owner: string | null }>(
            'SELECT id, name, x, y, w, h, floor, wall, deleted_at, owner FROM rooms WHERE id = ?',
            m.id,
          )
          .toArray()[0];
        if (!row || row.deleted_at === null) return this.layoutError(ws, 'missing');
        if (now - row.deleted_at > UNDO_MS) return this.layoutError(ws, 'expired');
        // somebody's room comes back only for them and the house's staff: what was built beside its spot meanwhile may
        // open it, and the layout no longer says it is theirs
        if (row.owner && row.owner !== me.uid && !this.overridesRooms(me.uid))
          return this.layoutError(ws, 'room_owned');
        const gone = this.sql
          .exec<{ id: number; item: string; tbl: string | null }>(
            'SELECT id, item, tbl FROM decor WHERE gone_with = ?',
            row.id,
          )
          .toArray();
        // a day may have passed: its place must still be free, and the house must have room for its furniture
        const fits = (at: Layout): Check => {
          const here = this.anchors();
          const c = checkRoom(at, row, here);
          if (!c.ok) return c;
          // what comes back with the room may not open a room that has become somebody's meanwhile
          const hidden = (table: 'walls' | 'doors') =>
            this.sql
              .exec<{ x: number; y: number; w: number; h: number }>(
                `SELECT x, y, w, h FROM ${table} WHERE gone_with = ?`,
                row.id,
              )
              .toArray();
          const back = plusBuilt(at, { rooms: [row], walls: hidden('walls'), doors: hidden('doors') });
          if (this.opensOwned(at, back, me.uid)) return { ok: false, reason: 'room_owned' };
          return here.length + gone.length > MAX_DECOR ? { ok: false, reason: 'decor_limit' } : c;
        };
        const c = fits(layout);
        if (!c.ok) return this.layoutError(ws, c.reason);
        // a set in the room had its table closed with the room: open one again (the same id if it is still free);
        // a set that finds no table (all taken meanwhile) stays out for good, like in decor.undo
        const reopened = new Map<number, string>();
        const sets = gone.filter((d) => boardSetGame(d.item));
        if (sets.length)
          await this.ctx.blockConcurrencyWhile(async () => {
            for (const d of sets) {
              const t = await this.openSetTable(d.item, d.tbl);
              if (t) reopened.set(d.id, t);
            }
          });
        const back = gone.filter((d) => !boardSetGame(d.item) || reopened.has(d.id)).map((d) => d.id);
        // the room may have been changed (or removed for good) while the tables opened
        const now2 = this.sql
          .exec<{ deleted_at: number | null }>('SELECT deleted_at FROM rooms WHERE id = ?', row.id)
          .toArray()[0];
        const again = now2 && now2.deleted_at !== null ? fits(this.layout()) : undefined;
        if (!again?.ok) {
          for (const d of reopened) await this.ctx.blockConcurrencyWhile(() => this.closeSetTable(d[1]));
          return this.layoutError(ws, again && !again.ok ? again.reason : 'missing');
        }
        for (const d of sets)
          if (!reopened.has(d.id)) this.sql.exec('DELETE FROM decor WHERE id = ?', d.id);
          else this.sql.exec('UPDATE decor SET tbl = ? WHERE id = ?', reopened.get(d.id)!, d.id);
        // one private room a person: when its owner has taken another meanwhile, this one comes back free
        const { owner } = this.sql.exec<{ owner: string | null }>('SELECT owner FROM rooms WHERE id = ?', row.id).one();
        if (owner && this.roomOwnedBy(owner)) this.setOwner(row.id, null);
        this.sql.exec('UPDATE rooms SET deleted_at = NULL WHERE id = ?', row.id);
        this.sql.exec('UPDATE walls SET gone_with = NULL WHERE gone_with = ?', row.id);
        this.sql.exec('UPDATE doors SET gone_with = NULL WHERE gone_with = ?', row.id);
        this.sql.exec('UPDATE decor SET gone_with = NULL WHERE gone_with = ?', row.id);
        done('room.undo', row.id);
        if (back.length) this.broadcast({ v: 1, t: 'decor.batch', decor: this.decorByIds(back), gone: [] });
        // whoever came in while the room was gone has never heard whose desks these are
        this.broadcastDesks();
        return;
      }
      case 'corridor.add': {
        const r = { x: m.x, y: m.y, w: m.w, h: m.h };
        const c = checkCorridor(layout, r, this.anchors());
        if (!c.ok) return this.layoutError(ws, c.reason);
        if (this.opensOwned(layout, plusBuilt(layout, { corridors: [r] }), me.uid))
          return this.send(ws, { v: 1, t: 'error', code: 'room_owned' });
        this.sql.exec(
          'INSERT INTO corridors(x, y, w, h, floor, by, at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          r.x,
          r.y,
          r.w,
          r.h,
          m.floor ?? 0,
          me.uid,
          now,
        );
        return done('corridor');
      }
      case 'door.toggle': {
        const r = toggleDoor(layout, m.x, m.y);
        if (!r.ok) return this.layoutError(ws, r.reason);
        // a wall two rooms share is both of theirs, whichever of them the tapped tile counts as
        if (this.doorsIntoOwned(layout, [r.rect], me.uid))
          return this.send(ws, { v: 1, t: 'error', code: 'room_owned' });
        if (r.action === 'remove') this.sql.exec('DELETE FROM doors WHERE id = ?', r.id);
        else
          this.sql.exec(
            'INSERT INTO doors(x, y, w, h, by, at) VALUES (?, ?, ?, ?, ?, ?)',
            r.rect.x,
            r.rect.y,
            r.rect.w,
            r.rect.h,
            me.uid,
            now,
          );
        return done('door');
      }
      case 'wall.add':
      case 'wall.del': {
        const c = checkedWalls(layout, m, m.t === 'wall.add' ? this.anchors() : []);
        if (!c.ok) return this.layoutError(ws, c.reason);
        const { plan } = c;
        this.ctx.storage.transactionSync(() => {
          for (const id of plan.remove) this.sql.exec('DELETE FROM walls WHERE id = ?', id);
          for (const t of plan.insert)
            this.sql.exec(
              'INSERT INTO walls(x, y, w, h, by, at) VALUES (?, ?, ?, ?, ?, ?)',
              t.x,
              t.y,
              t.w,
              t.h,
              me.uid,
              now,
            );
          for (const id of plan.dropDoors) this.sql.exec('DELETE FROM doors WHERE id = ?', id);
        });
        return done(m.t === 'wall.add' ? 'wall' : 'wall.del');
      }
      case 'corridor.del': {
        const gone = this.sql.exec('DELETE FROM corridors WHERE id = ? RETURNING id', m.id).toArray();
        if (!gone.length) return this.layoutError(ws, 'missing');
        return done('corridor.del');
      }
    }
  }

  private decorById(id: number): Decor | undefined {
    return this.decor().find((d) => d.id === id);
  }

  /** The owner, or a member with the decor permission. Read from the DB: roles can change while sockets stay open. */
  private canDecorate(uid: string): boolean {
    return this.can(uid, 'decor');
  }

  private channel(id: number): Channel | undefined {
    const row = this.sql
      .exec<ChannelRow>('SELECT id, name, members, by, at, open, about, grp FROM channels WHERE id = ?', id)
      .toArray()[0];
    return row ? toChannel(row) : undefined;
  }

  private visibleChannels(uid: string): Channel[] {
    const rooms = this.channels();
    // a group chat belongs to its people alone: not even the permission to see every room reaches it
    return !rooms.length || this.can(uid, 'seeall')
      ? rooms.filter((c) => !c.group || c.members.includes(uid))
      : rooms.filter((c) => c.members.includes(uid));
  }

  /** Staff see every room; everyone else only the rooms that list them (an open room lists those who joined). */
  private canSee(c: Channel, uid: string): boolean {
    return c.members.includes(uid) || (!c.group && this.can(uid, 'seeall'));
  }

  /** May this person read a room's history? Anyone may look into an open room before joining it; posting needs joining. */
  private canRead(c: Channel, uid: string): boolean {
    return !!c.open || this.canSee(c, uid);
  }

  /** Edit or delete a room: chat managers, and whoever made it (an open room, or a private one they may make). */
  private mayManageChannel(uid: string, c: Channel): boolean {
    return this.can(uid, 'chat') || (c.by === uid && (!!c.open || this.can(uid, 'channels.private')));
  }

  /** Remove a room (or group) with its messages and everything that hangs on them. */
  private dropChannel(id: number) {
    const isGroup = this.channel(id)?.group;
    this.ctx.storage.transactionSync(() => {
      // the files of a group go with it (queued, so a failed delete is retried by the alarm)
      if (isGroup) this.setKv('grppurge', JSON.stringify([...this.pendingGroupPurge(), id]));
      this.dropMeta(
        'c',
        this.sql
          .exec<{ id: number }>('SELECT id FROM chat WHERE ch = ?', id)
          .toArray()
          .map((r) => r.id),
      );
      this.sql.exec('DELETE FROM marks WHERE conv = ?', `c:${id}`);
      this.sql.exec('DELETE FROM chat WHERE ch = ?', id);
      this.sql.exec('DELETE FROM gh_chat_feeds WHERE ch = ?', id);
      this.sql.exec('DELETE FROM gh_chat_cards WHERE ch = ?', id);
      this.sql.exec('DELETE FROM gh_feed_pref WHERE zone = ?', `c${id}`);
      this.sql.exec('DELETE FROM channels WHERE id = ?', id);
    });
    if (isGroup) this.ctx.waitUntil(this.drainPurge());
  }

  /** Take a person out of every group chat they are in: leaving, removal, a ban or erasure. A group nobody is left in goes. */
  private leaveGroups(uid: string) {
    for (const c of this.channels()) {
      if (!c.group || !c.members.includes(uid)) continue;
      const members = c.members.filter((u) => u !== uid);
      this.sql.exec('UPDATE channels SET members = ? WHERE id = ?', JSON.stringify(members), c.id);
      this.sql.exec('DELETE FROM marks WHERE uid = ? AND conv = ?', uid, `c:${c.id}`);
      const channel: Channel = { ...c, members };
      this.tellChannel(channel, { v: 1, t: 'ch', channel }, c);
      if (!members.length) this.dropChannel(c.id);
    }
  }

  /** Keep only uids of current members, once each. */
  private realMembers(uids: string[]): string[] {
    const ok = new Set(
      this.sql
        .exec<{ uid: string }>('SELECT uid FROM members WHERE banned = 0')
        .toArray()
        .map((r) => r.uid),
    );
    return [...new Set(uids)].filter((u) => ok.has(u));
  }

  private channelChat(id: number): ChatMsg[] {
    return this.sql
      .exec<ChatRow>(
        `SELECT id, uid, name, text, scope, at, file, ch, parent, also FROM chat WHERE ch = ? AND ${MAIN} ORDER BY id DESC LIMIT 60`,
        id,
      )
      .toArray()
      .reverse()
      .map((r) => this.chatMsgOf(r))
      .map((m, _i, all) => this.withRx('c', m, all));
  }

  /** Hand rules to a table object, and keep its report so the list is right before the table reports itself. */
  private async configureTable(
    house: string,
    c: TableConf,
    rules: Record<string, unknown>,
    fresh: boolean,
    access?: TableAccess,
  ): Promise<{ ok: true; pending: boolean } | { ok: false; code: string }> {
    if (
      access &&
      [...access.allow, ...access.deny.filter((u) => !c.access?.deny.includes(u))].some((u) => {
        const row = this.memberRow(u);
        return !row || row.banned;
      })
    )
      return { ok: false, code: 'no_member' };
    const r = await tableStub(this.env, house, c.table).configure(house, c.table, rules, fresh, access);
    if (!r.ok) return r;
    this.saveReport(c.table, r.report);
    return { ok: true, pending: r.pending };
  }

  /**
   * Owner or moderator: open another table. It takes the first free id for its game and starts clean.
   * Table changes run one at a time, so two people adding at once never get the same table.
   */
  addTable(
    by: string,
    game: string,
    name: string | undefined,
    rules: Record<string, unknown> | undefined,
    access?: TableAccess,
  ): Promise<{ ok: true; table: TableSummary } | { ok: false; code: string }> {
    return this.ctx.blockConcurrencyWhile(async () => {
      const house = this.house();
      if (!house) return { ok: false, code: 'no_house' };
      if (!this.can(by, 'tables')) return { ok: false, code: 'not_allowed' };
      const g = gameById(game);
      if (!g) return { ok: false, code: 'no_game' };
      const list = this.tableConfs();
      const id = tableIdsOf(g).find((t) => !list.some((c) => c.table === t));
      if (!id) return { ok: false, code: 'too_many_tables' };
      const conf: TableConf = { table: id, game, name: name ?? defaultTableName(id) };
      const initial = access?.private || access?.deny.length ? access : undefined;
      const r = await this.configureTable(house.id, conf, rules ?? {}, true, initial);
      if (initial) conf.access = initial;
      if (!r.ok) return r;
      this.saveTableConfs([...list, conf]);
      this.broadcastTables();
      return { ok: true, table: this.tablesFor(by).find((t) => t.table === id)! };
    });
  }

  /** Owner or moderator: rename a table or change its rules. Rules changed mid-round wait for the round to end. */
  editTable(
    by: string,
    table: string,
    patch: { name?: string | undefined; rules?: Record<string, unknown> | undefined; access?: TableAccess | undefined },
  ): Promise<{ ok: true; table: TableSummary; pending: boolean } | { ok: false; code: string }> {
    return this.ctx.blockConcurrencyWhile(async () => {
      const house = this.house();
      if (!house) return { ok: false, code: 'no_house' };
      if (!this.can(by, 'tables')) return { ok: false, code: 'not_allowed' };
      const list = [...this.tableConfs()];
      const conf = list.find((c) => c.table === table);
      if (!conf) return { ok: false, code: 'no_table' };
      let pending = false;
      if (patch.rules || patch.access) {
        const r = await this.configureTable(house.id, conf, patch.rules ?? {}, false, patch.access);
        if (!r.ok) return r;
        pending = r.pending;
      }
      if (patch.access) {
        const updated = { ...conf };
        if (patch.access.private || patch.access.deny.length) updated.access = patch.access;
        else delete updated.access;
        list[list.indexOf(conf)] = updated;
        this.saveTableConfs(list);
      }
      if (patch.name !== undefined && patch.name !== conf.name)
        this.saveTableConfs(list.map((c) => (c.table === table ? { ...c, name: patch.name! } : c)));
      this.broadcastTables();
      return { ok: true, table: this.tablesFor(by).find((t) => t.table === table)!, pending };
    });
  }

  /** Owner or moderator: close a table between rounds. Everyone seated gets their chips back. */
  removeTable(by: string, table: string): Promise<{ ok: true } | { ok: false; code: string }> {
    return this.ctx.blockConcurrencyWhile(async () => {
      const house = this.house();
      if (!house) return { ok: false, code: 'no_house' };
      if (!this.can(by, 'tables')) return { ok: false, code: 'not_allowed' };
      const list = this.tableConfs();
      const conf = list.find((c) => c.table === table);
      if (!conf) return { ok: false, code: 'no_table' };
      if (list.length === 1) return { ok: false, code: 'last_table' };
      // the table of a board-game set goes with the set (delete the set), not on its own
      if (this.setOfTable(table)) return { ok: false, code: 'set_table' };
      const r = await tableStub(this.env, house.id, table).close();
      if (!r.ok) return r;
      this.saveTableConfs(list.filter((c) => c.table !== table));
      this.sql.exec('DELETE FROM tables WHERE tbl = ?', table);
      this.broadcastTables();
      return { ok: true };
    });
  }

  /** The placed board-game set (not deleted) that owns this table, if any. */
  private setOfTable(table: string): number | undefined {
    return this.sql.exec<{ id: number }>('SELECT id FROM decor WHERE tbl = ? AND gone_with IS NULL', table).toArray()[0]
      ?.id;
  }

  /**
   * Open the table of a board-game set (item `board-xo` …): the first free id of its game, or `prefer` (the id an undone
   * set had) when that is free. Not for staff only: the caller has already checked the right to place furniture. Call
   * inside `blockConcurrencyWhile`, so two sets placed at once never get the same table.
   */
  private async openSetTable(item: string, prefer?: string | null): Promise<string | undefined> {
    const house = this.house();
    const game = boardSetGame(item);
    const g = game ? gameById(game) : null;
    if (!house || !g) return undefined;
    const list = this.tableConfs();
    const ids = tableIdsOf(g);
    const free = (t: string) => !list.some((c) => c.table === t);
    const id = prefer && ids.includes(prefer) && free(prefer) ? prefer : ids.find(free);
    if (!id) return undefined;
    const conf: TableConf = { table: id, game: g.id, name: defaultTableName(id) };
    const r = await this.configureTable(house.id, conf, {}, true);
    if (!r.ok) return undefined;
    this.saveTableConfs([...list, conf]);
    this.broadcastTables();
    return id;
  }

  /** Close the table of a set that is being deleted: 'in_round' when a game is running (nothing is changed then). */
  private async closeSetTable(table: string): Promise<'ok' | 'in_round'> {
    const house = this.house();
    const list = this.tableConfs();
    if (!house || !list.some((c) => c.table === table)) return 'ok';
    const r = await tableStub(this.env, house.id, table).close();
    if (!r.ok) return r.code === 'in_round' ? 'in_round' : 'ok';
    this.saveTableConfs(list.filter((c) => c.table !== table));
    this.sql.exec('DELETE FROM tables WHERE tbl = ?', table);
    this.broadcastTables();
    return 'ok';
  }

  /**
   * Close the tables of the board-game sets standing in these rooms, before the rooms are hidden (a hidden set must not
   * keep a table in the list). On refusal the tables closed on the way are opened again.
   * Loops until a pass finds nothing left to close, so a set placed while a table was
   * closing is covered too, and the caller can hide the room in the same tick.
   */
  private async closeSetsInRooms(rooms: TileRect[]): Promise<SetCloseError | null> {
    const closed: OpenSet[] = [];
    for (let pass = 0; pass < 5; pass++) {
      // Always refresh after the asynchronous close. Furniture may have moved.
      const ids = [...new Set(this.decorGroups(rooms).flatMap((group) => group.map((d) => d.id)))];
      const open = this.openSetTablesOf(ids);
      if (!open.length) return null;
      const code = await this.closeSetBatch(open, closed);
      if (code) return code;
    }
    return null;
  }

  /** The tables (still open) of the board-game sets among these pieces. */
  private openSetTablesOf(ids: number[]): OpenSet[] {
    const list = this.tableConfs();
    return ids.flatMap((id) => {
      const r = this.sql
        .exec<{ item: string; tbl: string | null }>('SELECT item, tbl FROM decor WHERE id = ?', id)
        .toArray()[0];
      return r?.tbl && list.some((c) => c.table === r.tbl) ? [{ item: r.item, tbl: r.tbl }] : [];
    });
  }

  private async closeSetsOf(ids: number[]): Promise<SetCloseError | null> {
    const open = this.openSetTablesOf(ids);
    return open.length ? this.closeSetBatch(open, []) : null;
  }

  /** Undo and rollback open fresh, public tables. Check the entire group before closing any table.
   * A manager must explicitly clear its restrictions first. No copies of grants survive an erasure. */
  private closeSetBatch(open: OpenSet[], closed: OpenSet[], onClosed?: () => void): Promise<SetCloseError | null> {
    return this.ctx.blockConcurrencyWhile(async () => {
      const restricted = this.tableConfs().some((c) => c.access && open.some((o) => o.tbl === c.table));
      let error: SetCloseError | null = restricted ? 'set_restricted' : null;
      if (!error) {
        for (const o of open) {
          if ((await this.closeSetTable(o.tbl)) === 'in_round') {
            error = 'set_playing';
            break;
          }
          closed.push(o);
        }
      }
      if (error) {
        for (const c of closed) await this.openSetTable(c.item, c.tbl);
      } else onClosed?.();
      return error;
    });
  }

  private fileTarget(uid: string, where: FileTarget) {
    const sender = this.memberRow(uid);
    if (!sender || sender.banned) return null;
    const { ch = 0, parent } = where;
    const room = ch ? this.channel(ch) : undefined;
    if (ch && (!room || !this.canSee(room, uid))) return null;
    if (parent !== undefined) {
      const par = this.loadMsg('c', parent);
      if (!par || par.ch !== ch || par.parent || par.scope !== 'all') return null;
    }
    return { room, ch, parent };
  }

  async canShareFile(uid: string, where: FileTarget): Promise<boolean> {
    return !!this.fileTarget(uid, where);
  }

  /** Recheck membership, room and thread after storage. No fallback to a wider audience. */
  async shareFile(file: SharedFile, where: FileTarget): Promise<boolean> {
    const target = this.fileTarget(file.uid, where);
    if (!target) return false;
    this.feature(file.uid, 'file', Date.now());
    const { room, ch, parent } = target;
    const at = Date.now();
    const row = this.sql
      .exec<{ id: number }>(
        "INSERT INTO chat(uid, name, text, scope, at, file, fid, ch, parent) VALUES (?, ?, ?, 'all', ?, ?, ?, ?, ?) RETURNING id",
        file.uid,
        file.by,
        file.name,
        at,
        JSON.stringify(file),
        file.id,
        ch,
        parent ?? null,
      )
      .one();
    this.count({ upload: 1 });
    const msg: ChatMsg = { id: row.id, uid: file.uid, name: file.by, text: file.name, scope: 'all', at, file };
    if (room) msg.ch = room.id;
    if (parent) msg.parent = parent;
    this.tellChannel(room, { v: 1, t: 'chat', msg });
    // a picture or file is told like a message (it used to be pushed only inside a thread): in words, not by file name
    this.afterPost(
      'c',
      { id: row.id, uid: file.uid, ch, a: '', b: '', parent, text: parent ? file.name : '', at, said: fileSaid(file) },
      room,
    );
    return true;
  }

  /**
   * Tell one member's open screens what happened to a chip loan (ADR 0020). Returns how many screens got it. Someone
   * with no screen open gets a Web Push instead (ADR 0019), so an offer does not lapse unseen; one per loan (its tag).
   */
  async loanNotice(uid: string, notice: LoanNotice): Promise<number> {
    const to = this.sockets(uid);
    const msg: SpaceServerMsg = { v: 1, t: 'loan', ...notice };
    const text = JSON.stringify(msg);
    for (const ws of to) this.sendRaw(ws, text);
    if (to.length === 0 && this.pushWanted()) {
      // an offer is worth showing until it lapses; the rest like chat
      const ttl = notice.ev === 'offer' ? LOAN_OFFER_MS / 1000 : PUSH_TTL_CHAT_S;
      this.nudge([uid], notice.uid, this.pushPayload(`loan:${notice.id}`, loanText(notice)), ttl);
    }
    return to.length;
  }

  /** The bank moved these people's chips: their open pages ask for the balance now (they poll it only as a check). */
  async chipsChanged(uids: string[]): Promise<void> {
    const text = JSON.stringify({ v: 1, t: 'chips' } satisfies SpaceServerMsg);
    for (const uid of uids) for (const ws of this.sockets(uid)) this.sendRaw(ws, text);
  }

  /** Ids of private-chat files whose messages are gone but whose bytes are not yet deleted from FileDO. */
  private pendingPurge(): string[] {
    const raw = this.kv('dmpurge');
    return raw ? (JSON.parse(raw) as string[]) : [];
  }

  /** Delete the pending private-chat files; what fails stays queued and is retried by the alarm. */
  private async drainPurge(): Promise<void> {
    const hid = this.house()?.id;
    const ids = this.pendingPurge();
    const groups = this.pendingGroupPurge();
    if (!hid || (ids.length === 0 && groups.length === 0)) return;
    const files = this.env.FILES.get(this.env.FILES.idFromName(hid));
    if (ids.length)
      try {
        await files.purgeDm(ids);
        const rest = this.pendingPurge().filter((id) => !ids.includes(id));
        this.setKv('dmpurge', rest.length ? JSON.stringify(rest) : null);
      } catch {
        console.error('purgeDm');
      }
    if (groups.length)
      try {
        await files.purgeRooms(groups);
        const rest = this.pendingGroupPurge().filter((id) => !groups.includes(id));
        this.setKv('grppurge', rest.length ? JSON.stringify(rest) : null);
      } catch {
        console.error('purgeRooms');
      }
    await syncFileUsage(this.env, hid);
    this.scheduleAlarm();
  }

  /** Ids of group chats that were deleted and whose files are not yet deleted from FileDO. */
  private pendingGroupPurge(): number[] {
    const raw = this.kv('grppurge');
    return raw ? (JSON.parse(raw) as number[]) : [];
  }

  private dmTarget(uid: string, peer: string, parent?: number) {
    const sender = this.memberRow(uid);
    const to = this.memberRow(peer);
    if (!sender || sender.banned || peer === uid || !to || to.banned) return null;
    const [a, b] = pairOf(uid, peer);
    if (parent !== undefined) {
      const par = this.loadMsg('d', parent);
      if (!par || par.a !== a || par.b !== b || par.parent) return null;
    }
    return { a, b };
  }

  async canShareDmFile(uid: string, peer: string, parent?: number): Promise<boolean> {
    return !!this.dmTarget(uid, peer, parent);
  }

  /** Announce a file kept for a private chat: only the two people get the message, on every device they have open. */
  async shareDmFile(file: SharedFile, peer: string, parent?: number): Promise<boolean> {
    const target = this.dmTarget(file.uid, peer, parent);
    if (!target) return false;
    const { a, b } = target;
    const now = Date.now();
    this.feature(file.uid, 'file', now);
    const row = this.sql
      .exec<{ id: number }>(
        'INSERT INTO dm(a, b, uid, text, at, parent, also, file, fid) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?) RETURNING id',
        a,
        b,
        file.uid,
        file.name,
        now,
        parent ?? null,
        JSON.stringify(file),
        file.id,
      )
      .one();
    this.count({ upload: 1 });
    const msg: DmMsg = { id: row.id, uid: file.uid, to: peer, text: file.name, at: now, file };
    if (parent) msg.parent = parent;
    this.afterPost('d', { id: row.id, uid: file.uid, ch: -1, a, b, parent, text: file.name, at: now });
    if (!this.dmMuted(peer, file.uid, now))
      this.pushChat(peer, `d:${file.uid}`, file.uid, `${file.by} ${isPicture(file) ? 'ส่งรูปส่วนตัว' : 'ส่งไฟล์ส่วนตัว'}`);
    const text = JSON.stringify({ v: 1, t: 'dm', msg } satisfies SpaceServerMsg);
    for (const uid of [file.uid, peer]) for (const ws of this.sockets(uid)) this.sendRaw(ws, text);
    return true;
  }

  /** Files were deleted or expired: drop their chat announcements (a private chat's only for its two people). */
  async filesRemoved(ids: string[], priv: string[] = []): Promise<void> {
    if (ids.length === 0) return;
    const open: string[] = [];
    for (const id of ids) {
      // a private-chat file is never announced to the house, even when its messages are already gone
      if (priv.includes(id)) {
        this.sql.exec('DELETE FROM dm WHERE fid = ?', id);
        continue;
      }
      const gone = this.sql
        .exec<{ id: number; a: string; b: string }>('SELECT id, a, b FROM dm WHERE fid = ?', id)
        .toArray();
      if (gone.length) {
        this.dropMeta(
          'd',
          gone.map((g) => g.id),
        );
        this.sql.exec('DELETE FROM dm WHERE fid = ?', id);
        for (const g of gone) {
          const text = JSON.stringify({ v: 1, t: 'file.del', ids: [id] } satisfies SpaceServerMsg);
          for (const uid of [g.a, g.b]) for (const ws of this.sockets(uid)) this.sendRaw(ws, text);
        }
      } else open.push(id);
      this.sql.exec('DELETE FROM chat WHERE fid = ?', id);
    }
    if (open.length) this.broadcast({ v: 1, t: 'file.del', ids: open });
  }

  // ---------- LINE group ----------
  private kv(k: string): string | null {
    return this.sql.exec<{ v: string }>('SELECT v FROM kv WHERE k = ?', k).toArray()[0]?.v ?? null;
  }

  /** How loud each chat room is for one person (rooms that ended or are gone left out). */
  private notifyOf(uid: string, now = Date.now()): RoomNotify[] {
    const raw = this.kv(`cn:${uid}`);
    if (!raw) return [];
    let all: Record<string, { mode?: string; until?: number }> = {};
    try {
      all = JSON.parse(raw);
    } catch {
      return [];
    }
    const out: RoomNotify[] = [];
    for (const [k, e] of Object.entries(all)) {
      const mode = e.mode === 'all' || e.mode === 'mentions' || e.mode === 'mute' ? e.mode : undefined;
      if (k.startsWith('d:')) {
        // a private chat, kept under the other person's id; only "all" and "mute" mean something there
        const peer = k.slice(2);
        if (
          !mode ||
          mode === 'mentions' ||
          !this.memberRow(peer) ||
          notifyNow({ mode, until: e.until }, now) === undefined
        )
          continue;
        out.push({ ch: -1, dm: peer, mode, ...(e.until !== undefined ? { until: e.until } : {}) });
        continue;
      }
      const ch = Number(k);
      if (!mode || !Number.isInteger(ch) || notifyNow({ mode, until: e.until }, now) === undefined) continue;
      if (ch > 0 && !this.channel(ch)) continue;
      out.push({ ch, mode, ...(e.until !== undefined ? { until: e.until } : {}) });
    }
    return out;
  }

  /** Who set something for this room that is still in force (everyone's settings are read once per message). */
  private roomLoudness(ch: number, now: number): Map<string, NotifyMode> {
    const out = new Map<string, NotifyMode>();
    for (const r of this.sql.exec<{ k: string; v: string }>("SELECT k, v FROM kv WHERE k GLOB 'cn:*'")) {
      try {
        const e = (JSON.parse(r.v) as Record<string, { mode?: NotifyMode; until?: number }>)[ch];
        const mode = notifyNow(e?.mode ? { mode: e.mode, until: e.until } : undefined, now);
        if (mode) out.set(r.k.slice(3), mode);
      } catch {}
    }
    return out;
  }

  /** Has this person muted private messages from that person (still in force)? */
  private dmMuted(uid: string, from: string, now = Date.now()): boolean {
    const raw = this.kv(`cn:${uid}`);
    if (!raw) return false;
    try {
      const e = (JSON.parse(raw) as Record<string, { mode?: NotifyMode; until?: number }>)[`d:${from}`];
      return notifyNow(e?.mode ? { mode: e.mode, until: e.until } : undefined, now) === 'mute';
    } catch {
      return false;
    }
  }

  private setNotify(ws: WebSocket, me: Peer, m: Extract<SpaceClientMsg, { t: 'chat.notify' }>, now: number) {
    // exactly one of a room and a private chat
    if ((m.ch === undefined) === (m.dm === undefined)) return this.send(ws, { v: 1, t: 'error', code: 'bad_request' });
    if (m.dm !== undefined) {
      const peer = this.memberRow(m.dm);
      if (m.dm === me.uid || !peer) return this.send(ws, { v: 1, t: 'error', code: 'no_member' });
      if (m.mode === 'mentions') return this.send(ws, { v: 1, t: 'error', code: 'bad_request' });
    }
    const room = m.ch === undefined || m.ch === 0 ? undefined : this.channel(m.ch);
    if (m.ch !== undefined && m.ch !== 0 && (!room || !this.canSee(room, me.uid)))
      return this.send(ws, { v: 1, t: 'error', code: 'no_channel' });
    const slot = (e: { ch: number; dm?: string }) =>
      m.dm !== undefined ? e.dm === m.dm : e.dm === undefined && e.ch === m.ch;
    const until = m.until !== undefined ? Math.min(m.until, now + NOTIFY_MAX_MS) : undefined;
    // only "tagged only" and "muted" may end by themselves; "all" and "default" are the person's choice
    if (until !== undefined && (m.mode === 'all' || m.mode === 'default'))
      return this.send(ws, { v: 1, t: 'error', code: 'bad_request' });
    const rest = this.notifyOf(me.uid, now).filter((e) => !slot(e));
    if (m.mode !== 'default') {
      if (rest.length >= NOTIFY_MAX_ROOMS) return this.send(ws, { v: 1, t: 'error', code: 'too_many' });
      rest.push({
        ch: m.ch ?? -1,
        ...(m.dm !== undefined ? { dm: m.dm } : {}),
        mode: m.mode,
        ...(until !== undefined ? { until } : {}),
      });
    }
    this.saveNotify(me.uid, rest);
    this.tellUser(me.uid, () => ({ v: 1, t: 'chat.notify', items: this.notifyOf(me.uid) }));
  }

  private saveNotify(uid: string, items: RoomNotify[]) {
    this.setKv(
      `cn:${uid}`,
      items.length
        ? JSON.stringify(
            Object.fromEntries(
              items.map((e) => [e.dm !== undefined ? `d:${e.dm}` : e.ch, { mode: e.mode, until: e.until }]),
            ),
          )
        : null,
    );
  }

  private setKv(k: string, value: string | null) {
    setKv(this.sql, k, value);
  }

  async lineInfo(): Promise<{ linked: boolean; name: string }> {
    return { linked: this.kv('line') !== null, name: this.house()?.name ?? '' };
  }

  /** Link (group id) or unlink (null) the house's LINE group; null when there is no house (any more) to link. */
  async setLineGroup(group: string | null): Promise<string | null> {
    const house = this.house();
    if (!house) return null;
    this.setKv('line', group);
    this.setKv('line:revision', group ? crypto.randomUUID() : null);
    for (const zone of this.meetZones()) this.publishMeet(zone, this.meet(zone));
    this.scheduleAlarm();
    return house.name;
  }

  private houseUrl(): string {
    const origin = this.kv('origin');
    const house = this.house();
    return origin && house ? `${origin}/h/${house.id}` : '';
  }

  private notifyLine(text: string, max = LINE_PER_DAY) {
    const group = this.kv('line');
    if (!group || !lineBotEnabled(this.env) || !this.takeLineQuota(max)) return;
    this.ctx.waitUntil(linePush(this.env, group, text));
  }

  private takeLineQuota(max: number) {
    const today = dayKey(Date.now());
    const next = nextLineCount(today, this.kv('line:sent') ?? '', max);
    if (!next) return false;
    this.setKv('line:sent', `${today}|${next}`);
    return true;
  }

  private sendReminders(now: number) {
    const line = !!this.kv('line') && lineBotEnabled(this.env);
    const push = this.pushWanted();
    if (!line && !push) return;
    const due = this.sql
      .exec<{ id: number }>(
        'SELECT id FROM events WHERE reminded = 0 AND at <= ? AND at > ? ORDER BY at',
        now + REMIND_BEFORE_MS,
        now - 5 * 60_000,
      )
      .toArray();
    for (const { id } of due) {
      this.sql.exec('UPDATE events SET reminded = 1 WHERE id = ?', id);
      const ev = this.event(id);
      if (!ev) continue;
      const mins = Math.max(1, Math.round((ev.at - now) / 60_000));
      const head = `⏰ อีก ${mins} นาที วง${GAME_LABELS[ev.game]} ${whenText(ev.at)}`;
      if (push) this.pushEvent(ev, head);
      if (!line) continue;
      const names = new Map(
        this.sql
          .exec<{ uid: string; name: string }>('SELECT uid, name FROM members')
          .toArray()
          .map((m) => [m.uid, m.name]),
      );
      const coming = Object.entries(ev.rsvp)
        .filter(([, r]) => r === 'yes')
        .map(([uid]) => names.get(uid))
        .filter(Boolean);
      this.notifyLine(
        `${head}${ev.note ? `\n${ev.note}` : ''}\nมาแน่: ${coming.join(', ') || '-'}\n${this.houseUrl()}?event=${id}`,
      );
    }
  }

  /**
   * One alarm serves draw & guess timers, reminders (LINE and push), desks, music and pushes waiting for their
   * batch window or for their turn: wake at whichever comes first. Nothing else wakes the house, so whatever `alarm()`
   * does needs its time here.
   */
  private scheduleAlarm() {
    const now = Date.now();
    const times: number[] = [];
    const visitEnd = this.visits.deadline();
    if (visitEnd !== null) times.push(visitEnd);
    const ghExpiry = this.kv('gh:expiry');
    if (ghExpiry) times.push(Math.max(now + 1, Number(ghExpiry)));
    const clubWake = this.kv('game-wake');
    if (clubWake) times.push(Math.max(now + 1, Number(clubWake)));
    const socialWake = this.kv('activities:next');
    if (socialWake) times.push(Math.max(now + 1, Number(socialWake)));
    const speechAt = speechDeadline(this.sql);
    if (speechAt !== null) times.push(Math.max(now + 1, speechAt));
    if (this.planDeadline === undefined) this.planDeadline = subscriptionDeadline(this.sql) ?? null;
    if (this.planDeadline !== null) times.push(Math.max(now + 1, this.planDeadline));
    const teamAt = this.nextTeamWake();
    if (teamAt !== null) times.push(Math.max(now + 1, teamAt));
    const expiry = auditDeadline(this.sql);
    if (expiry !== null) times.push(expiry);
    if (this.kv('dmpurge') || this.kv('grppurge')) times.push(now + 30_000);
    if (this.sql.exec("SELECT 1 FROM kv WHERE k GLOB 'fpend:*' OR k GLOB 'frefund:*' LIMIT 1").toArray().length)
      times.push(now + 30_000);
    const later = nextLaterDue(this.sql);
    if (later !== null) times.push(Math.max(now + 1, later));
    const work = this.nextWorkWake();
    if (work !== null) times.push(work);
    if (this.sql.exec('SELECT 1 FROM tk_filegone LIMIT 1').toArray().length) times.push(now + 30_000);
    if (this.sql.exec('SELECT 1 FROM tk_filecopy LIMIT 1').toArray().length) times.push(now + 30_000);
    const pending = this.sql
      .exec<{ at: number | null }>('SELECT MIN(at) AS at FROM tk_files WHERE card IS NULL')
      .one().at;
    if (pending !== null) times.push(Math.max(now + 1000, pending + 86_400_000));
    for (const at of [this.kv('tk:wake'), this.kv('tk:look')]) if (at) times.push(Math.max(now + 1, Number(at)));
    const planAt = this.plans().deadline();
    if (planAt !== null) times.push(Math.max(now + 1, planAt));
    const mailAt = this.mail().deadline();
    if (mailAt !== null) times.push(Math.max(now + 1000, mailAt));
    for (const at of [this.leave().deadline(), this.calendar().deadline()])
      if (at !== null) times.push(Math.max(now + 1000, at));
    const dg = dgDeadline(this.dg());
    if (dg !== null) times.push(dg);
    const call = this.sql.exec<{ at: number | null }>('SELECT MIN(at) AS at FROM calls').one().at;
    if (call !== null) times.push(Math.max(now + 1000, call + CALL_KEEP_MS));
    const pushing = this.pushWanted();
    if ((this.kv('line') && lineBotEnabled(this.env)) || pushing) {
      const next = this.sql
        .exec<{ at: number | null }>('SELECT MIN(at) AS at FROM events WHERE reminded = 0 AND at > ?', now)
        .one().at;
      if (next !== null) times.push(Math.max(now + 1000, next - REMIND_BEFORE_MS));
    }
    if (pushing) {
      // the next daily standup strictly ahead (nextDaily allows a minute of grace)
      times.push(...this.standups(now + 61_000));
      const wake = batchWake(
        this.sql.exec<BatchRow>('SELECT last, pending, total FROM push_batch WHERE pending > 0').toArray(),
      );
      if (wake !== null) times.push(Math.max(now + 1000, wake));
    }
    if (this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM push_out').one().n > 0) times.push(now + 1000);
    const off = this.sql
      .exec<{ at: number | null }>('SELECT MIN(off_since) AS at FROM desk_sit WHERE off_since IS NOT NULL')
      .one().at;
    if (off !== null) times.push(Math.max(now + 1000, off + DESK_OFFLINE_MS));
    if (this.musicRunning()) times.push(now + MUSIC_SAVE_MS);
    const overrun = musicOverrunAt(this.music(), this.musicWho().length > 0);
    if (overrun !== null) times.push(Math.max(now + 1000, overrun));
    // only while a client that keeps alive is connected, so an empty house can sleep; and only when a socket can have
    // gone silent or the usage counts are due, so a house where nothing happens sleeps in between
    const tabs = this.peers();
    if (tabs.some(({ p }) => p.tab)) {
      times.push(nextStale(tabs, now, LONE_STALE_MS, SWEEP_MS, (ws) => this.pingedAt(ws)));
      if (this.tracking()) times.push(Math.max(now + 1000, this.usageDue(tabs)));
    }
    if (times.length) void this.ctx.storage.setAlarm(Math.min(...times));
    else void this.ctx.storage.deleteAlarm();
  }

  // ---------- Web Push (ADR 0019) ----------
  /**
   * Whether anybody here asked to be notified and the server has a key. Reminders and the daily standup then wake
   * the house even when no LINE group is linked.
   */
  private pushWanted(): boolean {
    if (!pushConfigured(this.env)) return false;
    return this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM push_subs').one().n > 0;
  }

  private pushPayload(key: string, body: string): PushPayload {
    const house = this.house();
    const room = /^(?:r|g):(\d{1,9})$/.exec(key);
    const note = /^n:(\d{1,12})$/.exec(key);
    const plan = /^tk:plan:(\d{1,12})$/.exec(key);
    const leave = /^lv:(\d{1,12}|inbox)$/.exec(key);
    const calendar = /^cal(?::(\d{1,12}))?$/.exec(key);
    const query = room
      ? `?ch=${room[1]}`
      : note
        ? `?note=${note[1]}`
        : plan
          ? `?plan=${plan[1]}`
          : leave
            ? `?leave=${leave[1]}`
            : calendar
              ? `?cal=${calendar[1] ?? 'today'}`
              : '';
    return {
      v: 1,
      title: house?.name ?? 'ตั้งวง',
      body,
      tag: `${house?.id ?? ''}:${key}`,
      // a room message opens the app on that room's chat (?ch=), a comment on a note the board at that note (?note=), what
      // a meeting brought that plan (?plan=), a leave request that request (?leave=), an appointment the calendar at it
      // (?cal=), and anything else the house
      url: house ? `/h/${house.id}${query}` : '/',
    };
  }

  /** A member asks this house to notify one of their browsers (the same browser again just refreshes its keys). */
  async pushSubscribe(
    uid: string,
    sub: { endpoint: string; p256dh: string; auth: string; muted?: number },
    origin: string,
  ): Promise<{ ok: true } | { ok: false; code: string }> {
    const row = this.memberRow(uid);
    if (!this.house() || !row || row.banned) return { ok: false, code: 'no_member' };
    const fcm = isFcmEndpoint(sub.endpoint);
    const keys = fcm ? null : await vapid(this.env);
    if (fcm ? !(await fcmOn(this.env)) : !keys) return { ok: false, code: 'push_off' };
    if (!pushEndpointOk(sub.endpoint, this.env, origin)) return { ok: false, code: 'push_service' };
    // the site address leads notifications home and is the VAPID contact (a member may subscribe before opening the house)
    if (/^https?:\/\/[^/]+$/.test(origin) && !this.kv('origin')) this.setKv('origin', origin);
    const known = this.sql
      .exec<{ id: number; uid: string }>('SELECT id, uid FROM push_subs WHERE endpoint = ?', sub.endpoint)
      .toArray()[0];
    if (!known && this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM push_subs').one().n >= PUSH_MAX_PER_HOUSE)
      return { ok: false, code: 'push_full' };
    this.ctx.storage.transactionSync(() => {
      // A shared browser can change accounts. Never deliver queued previews from its previous owner.
      if (known && known.uid !== uid) {
        this.sql.exec('DELETE FROM push_out WHERE sub = ?', known.id);
        this.sql.exec('DELETE FROM push_subs WHERE id = ?', known.id);
      }
      this.sql.exec(
        `INSERT INTO push_subs(uid, endpoint, p256dh, auth, vapid, at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(endpoint) DO UPDATE SET uid = excluded.uid, p256dh = excluded.p256dh, auth = excluded.auth,
           vapid = excluded.vapid, at = excluded.at`,
        uid,
        sub.endpoint,
        sub.p256dh,
        sub.auth,
        keys?.pub.slice(0, 16) ?? 'fcm',
        Date.now(),
      );
      // Older clients refresh keys without changing choices made on newer ones.
      if (sub.muted !== undefined) {
        this.sql.exec(
          'INSERT OR REPLACE INTO push_preferences(sub, muted) SELECT id, ? FROM push_subs WHERE endpoint = ?',
          sub.muted,
          sub.endpoint,
        );
      }
      // each person keeps their newest few browsers
      this.sql.exec(
        'DELETE FROM push_subs WHERE uid = ? AND id NOT IN (SELECT id FROM push_subs WHERE uid = ? ORDER BY at DESC, id DESC LIMIT ?)',
        uid,
        uid,
        PUSH_MAX_PER_PERSON,
      );
    });
    this.scheduleAlarm();
    return { ok: true };
  }

  /** Stop notifying one browser of this member. */
  async pushUnsubscribe(uid: string, endpoint: string): Promise<void> {
    this.sql.exec('DELETE FROM push_subs WHERE uid = ? AND endpoint = ?', uid, endpoint);
    this.sql.exec('DELETE FROM push_out WHERE sub NOT IN (SELECT id FROM push_subs)');
    this.scheduleAlarm();
  }

  /** "ส่งทดสอบ": notify one of the caller's browsers now, and tell what the push service answered. */
  async pushTest(
    uid: string,
    endpoint: string,
  ): Promise<{ ok: true; status: number } | { ok: false; code: string; status?: number }> {
    if (!pushConfigured(this.env)) return { ok: false, code: 'push_off' };
    const sub = this.sql
      .exec<PushSubRow>(
        'SELECT s.*, COALESCE(p.muted, 0) AS muted FROM push_subs s LEFT JOIN push_preferences p ON p.sub = s.id WHERE s.uid = ? AND s.endpoint = ?',
        uid,
        endpoint,
      )
      .toArray()[0];
    if (!sub) return { ok: false, code: 'no_push' };
    const status = await this.deliver(
      sub,
      this.pushPayload('test', 'ทดสอบแจ้งเตือนสำเร็จ เครื่องนี้รับแจ้งเตือนจากบ้านนี้ได้'),
      PUSH_TTL_TEST_S,
    );
    return status >= 200 && status < 300 ? { ok: true, status } : { ok: false, code: 'push_failed', status };
  }

  /**
   * Send one push and act on the answer: a subscription the push service calls gone (404/410), or one made with an
   * older server key, is deleted. Answers the HTTP status, or 0 when nothing was sent.
   */
  private async deliver(sub: PushSubRow, payload: PushPayload, ttl: number): Promise<number> {
    const fcm = isFcmEndpoint(sub.endpoint);
    const keys = fcm ? null : await vapid(this.env);
    const origin = this.kv('origin');
    if ((fcm ? !(await fcmOn(this.env)) : !keys) || !origin) return 0;
    if ((keys && sub.vapid !== keys.pub.slice(0, 16)) || !pushEndpointOk(sub.endpoint, this.env, origin)) {
      this.sql.exec('DELETE FROM push_subs WHERE id = ?', sub.id);
      return 0;
    }
    // Recheck jobs queued before a preference change. A muted push must never reach a browser.
    if (sub.muted & pushBit(payload)) return 0;
    // a GitHub card is pushed only while this person still asks for it and is still a member of the house
    const gh = /:gh:([^:]+):/.exec(payload.tag);
    if (gh) {
      const ok = this.sql
        .exec<{ n: number }>(
          "SELECT COUNT(*) AS n FROM gh_feed_pref p JOIN members m ON m.uid = p.uid WHERE p.uid = ? AND p.zone = ? AND p.level != 'off' AND m.banned = 0",
          sub.uid,
          gh[1],
        )
        .one().n;
      if (!ok || !this.canReadGithubFeed(sub.uid, gh[1]!)) return 0;
    }
    if (sub.muted & PUSH_MUTE.preview)
      payload = { ...payload, private: true, title: 'ตั้งวง', body: 'มีการแจ้งเตือนใหม่', safeTitle: undefined };
    const status = keys
      ? await sendPush(keys, sub, payload, { ttl, subject: origin })
      : await sendFcm(this.env, sub.endpoint, payload, { ttl });
    if (pushGone(status)) this.sql.exec('DELETE FROM push_subs WHERE id = ?', sub.id);
    else if (status < 200 || status >= 300)
      console.error(JSON.stringify({ msg: 'push refused', host: fcm ? 'fcm' : hostOf(sub.endpoint), status }));
    return status;
  }

  /** Something was queued by the running handler, and is sent once that is done. */
  private pushDue = false;

  /** Queue a notification to every browser of these people; people in the house now are left out unless `evenHere`. */
  private queuePush(uids: Iterable<string>, actor: string, payload: PushPayload, ttl: number, evenHere = false) {
    if (!pushConfigured(this.env)) return;
    const now = Date.now();
    const msg = JSON.stringify(payload);
    const recipients = [...new Set(uids)].filter((uid) => evenHere || !this.online(uid));
    // Keep the per-device fan-out in SQLite. An event can have more recipients than one statement can bind.
    inParts(recipients, (part, q) => {
      this.sql.exec(
        `INSERT INTO push_out(sub, uid, actor, msg, ttl, at)
         SELECT s.id, s.uid, ?, ?, ?, ? FROM push_subs s LEFT JOIN push_preferences p ON p.sub = s.id
         WHERE s.uid IN (${q}) AND (COALESCE(p.muted, 0) & ?) = 0
           AND NOT EXISTS (SELECT 1 FROM kv d WHERE d.k = 'dnd:' || s.uid AND CAST(d.v AS INTEGER) > ?)
         ORDER BY s.uid, s.id`,
        actor,
        msg,
        ttl,
        now,
        ...part,
        pushBit(payload),
        now,
      );
      return [];
    });
    if (this.pushDue || !recipients.length) return;
    this.pushDue = true;
    this.ctx.waitUntil(
      Promise.resolve().then(() => {
        if (this.pushDue) this.flushPush();
      }),
    );
  }

  private readonly nudges = MemberLimiter.nudges();

  /**
   * What someone did on a board, with a day off or with a loan, for these people's devices. Doing it over and over does
   * not keep a phone ringing: after a number of them in a row only one now and then does, and the app lists them all.
   */
  private nudge(uids: Iterable<string>, actor: string, payload: PushPayload, ttl = PUSH_TTL_CHAT_S) {
    const now = Date.now();
    const away = [...new Set(uids)].filter((uid) => !this.online(uid));
    const to = actor ? away.filter((uid) => this.nudges.accept(`${actor}>${uid}`, now)) : away;
    this.queuePush(to, actor, payload, ttl);
  }

  /** When each sender last asked, knocked or rang someone's devices, by key (in memory: a woken house starts clean). */
  private asked = new Map<string, number>();

  /** Whether `key` was used less than `gap` ago; if not, it is used now. */
  private tooSoon(key: string, gap: number, now = Date.now()): boolean {
    if (now - (this.asked.get(key) ?? 0) < gap) return true;
    if (this.asked.size > 1000) for (const [k, at] of this.asked) if (now - at > POKE_GAP_MS) this.asked.delete(k);
    this.asked.set(key, now);
    return false;
  }

  /** `tooSoon` with room for a few in a row: whether `key` was used `times` times in the last `gap`. */
  private tooOften(key: string, times: number, gap: number): boolean {
    for (let n = 0; n < times; n++) if (!this.tooSoon(`${key}#${n}`, gap)) return false;
    return true;
  }

  /**
   * A call, knock or invitation also goes to the person's devices, connected or not: their tab may be behind another or
   * their app folded away (a window on screen drops it, sw.js). Answers whether anything was queued.
   */
  private pushCall(uids: Iterable<string>, from: { uid: string; name: string }, what: CallWhat): boolean {
    if (!pushConfigured(this.env)) return false;
    const to = [...new Set(uids)].filter(
      // what replaces a ringing notification is never held back
      (uid) =>
        uid !== from.uid &&
        (what === 'missed' || what === 'answered' || !this.tooSoon(`push:${from.uid}>${uid}:${what}`, POKE_GAP_MS)),
    );
    if (!to.length) return false;
    const clock = new Date().toLocaleTimeString('th-TH', {
      timeZone: 'Asia/Bangkok',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const [title, body] = callText(what, from.name, this.house()?.name ?? 'ตั้งวง', clock);
    const payload: PushPayload = {
      ...this.pushPayload(callKey(what, from.uid), body),
      title,
      live: true,
      ...(callWaits(what) && { wait: true }),
      ...(what === 'answered' && { done: true }),
      safeTitle:
        what === 'missed'
          ? 'สายที่ไม่ได้รับ'
          : what === 'answered'
            ? 'ตอบสายแล้ว'
            : callWaits(what)
              ? 'มีคนเรียกคุณ'
              : 'มีคำชวนใหม่',
    };
    this.queuePush(to, from.uid, payload, PUSH_TTL_CALL_S, true);
    return true;
  }

  /** The private talk `me` was asking for ended unanswered: the ringing notification becomes a missed call. */
  private missedCall(me: Peer) {
    const call = me.calling;
    me.calling = undefined;
    if (!call) return;
    const kept = this.sql
      .exec<{ pushed: number }>(
        'SELECT pushed FROM calls WHERE caller = ? AND callee = ? AND missed = 0',
        me.uid,
        call.uid,
      )
      .toArray()[0];
    if (kept) {
      // someone who is in the house saw it ring and stop; otherwise it waits to be seen as a missed call
      if (this.sockets(call.uid).length) this.forgetCall(me.uid, call.uid);
      else this.sql.exec('UPDATE calls SET missed = 1, pushed = 0 WHERE caller = ? AND callee = ?', me.uid, call.uid);
    }
    if (call.pushed || kept?.pushed) this.pushCall([call.uid], me, 'missed');
  }

  private forgetCall(caller: string, callee: string) {
    this.sql.exec('DELETE FROM calls WHERE caller = ? AND callee = ?', caller, callee);
  }

  /** Whether `caller` may ring `callee`'s devices now: not twice within a minute, a few times an hour. */
  private mayRing(caller: string, callee: string, now: number): boolean {
    this.sql.exec('DELETE FROM call_rings WHERE at <= ?', now - 3_600_000);
    const r = this.sql
      .exec<{ n: number; last: number | null }>(
        'SELECT COUNT(*) AS n, MAX(at) AS last FROM call_rings WHERE caller = ? AND callee = ?',
        caller,
        callee,
      )
      .one();
    return r.n < CALL_PER_HOUR && now - (r.last ?? 0) >= CALL_AGAIN_MS;
  }

  /** `me` calls a member by account: ring them if they are here after all, else their devices (ADR 0045). */
  private callMember(ws: WebSocket, me: Peer, uid: string, op: 'ask' | 'end') {
    if (op === 'end') {
      if (me.calling?.uid !== uid) return;
      // whoever is being rung on screen stops
      for (const other of this.sockets(uid)) this.send(other, { v: 1, t: 'talk', from: me.sid, op: 'end' });
      this.missedCall(me);
      return ws.serializeAttachment(me);
    }
    const row = this.memberRow(uid);
    if (uid === me.uid || !row || row.banned) return this.send(ws, { v: 1, t: 'error', code: 'no_target' });
    const now = Date.now();
    if (this.dndOf(uid, now)) return this.send(ws, { v: 1, t: 'call.state', uid, state: 'dnd' });
    if (me.calling && me.calling.uid !== uid) this.missedCall(me);
    const there = this.sockets(uid);
    if (there.length) {
      if (this.tooSoon(`talk:${me.uid}>${uid}`, TALK_GAP_MS))
        return this.send(ws, { v: 1, t: 'error', code: 'talk_wait' });
      const sid = (there[0]!.deserializeAttachment() as Peer).sid;
      me.calling = { sid, uid, pushed: this.pushCall([uid], me, 'talk') };
      ws.serializeAttachment(me);
      this.send(ws, { v: 1, t: 'call.state', uid, state: 'opened', sid });
      for (const other of there) this.send(other, { v: 1, t: 'talk', from: me.sid, op: 'ask' });
      return;
    }
    const kept = this.sql
      .exec<{ at: number; pushed: number }>(
        'SELECT at, pushed FROM calls WHERE caller = ? AND callee = ? AND missed = 0',
        me.uid,
        uid,
      )
      .toArray()[0];
    // only calls somebody is still waiting on count
    const waiting = new Set(
      this.peers()
        .filter(({ p }) => p.uid !== me.uid && p.calling?.uid === uid)
        .map(({ p }) => p.uid),
    ).size;
    // someone already being rung by several people is not rung by one more: it is kept as missed, and the caller is
    // told the same either way
    const full = waiting >= CALL_WAITING_MAX;
    let at = kept?.at ?? now;
    let pushed = kept?.pushed ?? 0;
    if (!full && this.mayRing(me.uid, uid, now) && this.pushCall([uid], me, 'talk')) {
      pushed = 1;
      at = now;
      this.sql.exec('INSERT INTO call_rings(caller, callee, at) VALUES (?, ?, ?)', me.uid, uid, now);
    }
    this.sql.exec(
      'INSERT OR REPLACE INTO calls(caller, callee, at, pushed, missed) VALUES (?, ?, ?, ?, ?)',
      me.uid,
      uid,
      at,
      pushed,
      full ? 1 : 0,
    );
    this.scheduleAlarm();
    me.calling = { sid: 0, uid, pushed: false };
    ws.serializeAttachment(me);
    this.send(ws, { v: 1, t: 'call.state', uid, state: 'sent' });
  }

  /**
   * `uid` is coming in: the calls still waiting for them (rung once they have been welcomed) and the ones they missed,
   * which are forgotten now that they are told.
   */
  private callsFor(uid: string) {
    const rows = this.sql
      .exec<{ caller: string; at: number; missed: number }>(
        'SELECT caller, at, missed FROM calls WHERE callee = ? AND at > ? ORDER BY at DESC',
        uid,
        Date.now() - CALL_KEEP_MS,
      )
      .toArray();
    const waiting: { ws: WebSocket; p: Peer }[] = [];
    const missed: { uid: string; name: string; at: number }[] = [];
    const busy = !!this.dndOf(uid, Date.now());
    for (const r of rows) {
      const live = r.missed ? undefined : this.peers().find(({ p }) => p.uid === r.caller && p.calling?.uid === uid);
      if (live && !busy) {
        waiting.push(live);
        continue;
      }
      if (live) {
        live.p.calling = undefined;
        live.ws.serializeAttachment(live.p);
        this.send(live.ws, { v: 1, t: 'call.state', uid, state: 'dnd' });
      }
      const name = this.memberRow(r.caller)?.name;
      if (name) missed.push({ uid: r.caller, name, at: r.at });
      this.forgetCall(r.caller, uid);
    }
    return { waiting, missed };
  }

  /** The callee is in: ring them with the caller's card, and tell the caller. */
  private ringWaiting(server: WebSocket, peer: Peer, waiting: { ws: WebSocket; p: Peer }[]) {
    for (const { ws, p } of waiting) {
      p.calling = { sid: peer.sid, uid: peer.uid, pushed: true };
      ws.serializeAttachment(p);
      this.send(ws, { v: 1, t: 'call.state', uid: peer.uid, state: 'opened', sid: peer.sid });
      this.send(server, { v: 1, t: 'talk', from: p.sid, op: 'ask' });
    }
  }

  /** Send what is queued, at most PUSH_PER_RUN now; the alarm sends the rest a moment later. */
  private flushPush() {
    this.pushDue = false;
    const now = Date.now();
    this.sql.exec(
      'DELETE FROM push_out WHERE at < ? OR NOT EXISTS (SELECT 1 FROM push_subs WHERE id = push_out.sub AND uid = push_out.uid)',
      now - PUSH_OUT_STALE_MS,
    );
    const jobs = this.sql
      .exec<PushSubRow & { job: number; msg: string; ttl: number }>(
        `SELECT o.id AS job, o.msg, o.ttl, s.id, s.uid, s.endpoint, s.p256dh, s.auth, s.vapid, s.at, COALESCE(p.muted, 0) AS muted
         FROM push_out o JOIN push_subs s ON s.id = o.sub AND s.uid = o.uid
         LEFT JOIN push_preferences p ON p.sub = s.id ORDER BY o.id LIMIT ?`,
        PUSH_PER_RUN,
      )
      .toArray();
    if (jobs.length === 0) return;
    // taken off the queue before sending: a push is sent at most once
    this.sql.exec(`DELETE FROM push_out WHERE id IN (${jobs.map(() => '?').join(',')})`, ...jobs.map((j) => j.job));
    this.ctx.waitUntil(
      Promise.all(jobs.map((j) => this.deliver(j, JSON.parse(j.msg) as PushPayload, j.ttl))).then(() => undefined),
    );
    if (this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM push_out').one().n > 0) this.scheduleAlarm();
  }

  /**
   * A message for `uid`, who may be away (never pushed while they are in the house). Pushed at once when nothing went
   * out for this conversation (`key`) in the last PUSH_GAP_MS; otherwise counted, and the alarm sends one notification
   * for all of them when the window ends.
   */
  private pushChat(uid: string, key: string, actor: string, line: string) {
    if (!pushConfigured(this.env) || this.online(uid) || this.dndOf(uid, Date.now())) return;
    if (
      this.sql
        .exec(
          'SELECT 1 FROM push_subs s LEFT JOIN push_preferences p ON p.sub = s.id WHERE s.uid = ? AND (COALESCE(p.muted, 0) & ?) = 0 LIMIT 1',
          uid,
          pushCategory(key),
        )
        .toArray().length === 0
    )
      return;
    const now = Date.now();
    const prev = this.sql
      .exec<BatchRow>('SELECT last, pending, total FROM push_batch WHERE uid = ? AND key = ?', uid, key)
      .toArray()[0];
    const r = batchMessage(prev, now);
    // the text is kept only while it waits to be sent (a few minutes at most)
    this.sql.exec(
      `INSERT INTO push_batch(uid, key, last, pending, total, line, actor) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(uid, key) DO UPDATE SET last = excluded.last, pending = excluded.pending, total = excluded.total,
         line = excluded.line, actor = excluded.actor`,
      uid,
      key,
      r.row.last,
      r.row.pending,
      r.row.total,
      r.send ? '' : line,
      r.send ? '' : actor,
    );
    if (r.send)
      this.queuePush([uid], actor, this.pushPayload(key, this.batchBody(key, line, r.row.total)), PUSH_TTL_CHAT_S);
    else this.scheduleAlarm();
  }

  /**
   * Counted room messages wait a few minutes before they are sent, so check again at send time: a person who was
   * banned, removed from the room, or has muted it since must not get the text. (A thread is checked against the room of its first message.)
   */
  private roomStillHears(uid: string, key: string, now: number): boolean {
    if (this.memberRow(uid)?.banned !== 0) return false;
    // a private chat has no room to check; any other kind of key that is not known is not sent
    if (key.startsWith('d:')) return true;
    // comments on a note: the note must still exist (the whole board is open to every member)
    const noteKey = /^n:(\d{1,12})$/.exec(key);
    if (noteKey) return this.sql.exec('SELECT 1 FROM notes WHERE id = ?', Number(noteKey[1])).toArray().length > 0;
    let ch: number;
    const room = /^(?:r|m|g):(\d{1,9})(?::|$)/.exec(key);
    const thread = /^t:(\d{1,12})$/.exec(key);
    if (room) ch = Number(room[1]);
    else if (thread) {
      // a thread belongs to the room of its first message (gone with it when that is deleted)
      const root = this.loadMsg('c', Number(thread[1]));
      if (!root) return false;
      ch = root.ch;
    } else return false;
    if (!this.mayView(uid, { ch, a: '', b: '' })) return false;
    return this.roomLoudness(ch, now).get(uid) !== 'mute';
  }

  /**
   * A message was taken back or changed: its words must not reach a lock screen any more. What waits for the conversation
   * keeps its count and goes out without the text of whoever wrote the message.
   */
  private unsay(key: string, author: string) {
    this.sql.exec("UPDATE push_batch SET line = '' WHERE key = ? AND actor = ? AND pending > 0", key, author);
  }

  /** `authors`: who else wrote what went with it (the replies of a deleted message). */
  private unsayMessage(f: { kind: 'c' | 'd'; ch: number; msg: QuotedMsg }, authors: string[] = []) {
    for (const uid of new Set([f.msg.uid, ...authors]))
      if (f.kind === 'd') this.unsay(`d:${uid}`, uid);
      else
        for (const key of [`r:${f.ch}`, `m:${f.ch}:${uid}`, `g:${f.ch}`, `t:${f.msg.parent || f.msg.id}`])
          this.unsay(key, uid);
  }

  /** The text of a counted notification: notes say how many comments are new, chats how many messages. */
  private batchBody(key: string, line: string, total: number): string {
    const id = /^n:(\d{1,12})$/.exec(key)?.[1];
    if (id === undefined || total < 2) return batchText(line, total);
    const note = this.sql.exec<{ text: string }>('SELECT text FROM notes WHERE id = ?', Number(id)).toArray()[0];
    const title = note ? previewOf(note.text, () => undefined).slice(0, 30) : '';
    return `${title ? `"${title}" ` : 'โน้ต '}มีความคิดเห็นใหม่ ${total}`;
  }

  /** Batch windows that ended with messages counted: one notification each (it replaces the earlier one, same tag). */
  private flushBatches(now: number) {
    const due = this.sql
      .exec<BatchRow & { uid: string; key: string; line: string; actor: string }>(
        'SELECT uid, key, last, pending, total, line, actor FROM push_batch WHERE pending > 0 AND last <= ?',
        now - PUSH_GAP_MS,
      )
      .toArray();
    for (const b of due) {
      if (!batchDue(b, now)) continue;
      if (this.online(b.uid) || !this.roomStillHears(b.uid, b.key, now)) {
        this.sql.exec('DELETE FROM push_batch WHERE uid = ? AND key = ?', b.uid, b.key);
        continue;
      }
      this.sql.exec(
        "UPDATE push_batch SET last = ?, pending = 0, line = '', actor = '' WHERE uid = ? AND key = ?",
        now,
        b.uid,
        b.key,
      );
      this.queuePush(
        [b.uid],
        b.actor,
        this.pushPayload(b.key, this.batchBody(b.key, b.line || 'มีข้อความใหม่', b.total)),
        PUSH_TTL_CHAT_S,
      );
    }
    this.sql.exec('DELETE FROM push_batch WHERE pending = 0 AND last < ?', now - PUSH_BATCH_KEEP_MS);
  }

  /**
   * About event `ev`, for everyone who asked for notifications and did not answer "ไม่มา". A reminder goes to people
   * in the house too (nothing on screen reminds them); `evenHere` = false leaves them out.
   */
  private pushEvent(ev: HouseEvent, body: string, except?: string, evenHere = true) {
    const uids = this.sql
      .exec<{ uid: string }>('SELECT DISTINCT uid FROM push_subs')
      .toArray()
      .map((r) => r.uid)
      .filter((uid) => uid !== except && ev.rsvp[uid] !== 'no');
    const ttl = Math.max(60, Math.round((ev.at - Date.now()) / 1000));
    const payload = this.pushPayload(`ev:${ev.id}`, body);
    if (payload.url !== '/') payload.url += `?event=${ev.id}`;
    this.queuePush(uids, ev.uid, payload, ttl, evenHere);
  }

  /** The next daily standup of every meeting room that has one. The house's holidays are left out, as in its calendar. */
  private standups(from: number): number[] {
    const set = this.meetZones()
      .map((z) => this.meet(z).settings)
      .filter((s) => s.daily);
    if (!set.length) return [];
    const off = this.standupsOff(from);
    return set.map((s) => nextDaily(s, from, off)).filter((t): t is number => t !== null);
  }

  /** The house's holidays from a moment on, as far ahead as somebody looks for the next standup. */
  private standupsOff(from: number): string[] {
    return this.leave().holidaysIn(dayKey(from), dayKey(from + STANDUP_LOOK_MS));
  }

  /** The daily standup time has come: tell the members who are away (people in the house get a notice on screen). */
  private pushDaily(now: number) {
    if (!this.pushWanted()) return;
    // the time of any meeting room's daily standup (one push for each time, however many rooms share it)
    const times = this.standups(now - 4 * 60_000).filter((t) => t <= now + 1000);
    const at = times.length ? Math.max(...times) : null;
    if (at === null || this.kv('push_daily') === String(at)) return;
    this.setKv('push_daily', String(at));
    const uids = this.sql
      .exec<{ uid: string }>('SELECT DISTINCT uid FROM push_subs')
      .toArray()
      .map((r) => r.uid);
    this.queuePush(uids, '', this.pushPayload('daily', 'ถึงเวลา Daily standup แล้ว เข้าห้องประชุมได้เลย'), PUSH_TTL_DAILY_S);
  }

  /** Everything push about one person: their browsers, their counted messages, and previews of what they wrote. */
  private forgetPush(uid: string, theirWords: boolean) {
    this.sql.exec('DELETE FROM push_subs WHERE uid = ?', uid);
    this.sql.exec('DELETE FROM calls WHERE caller = ? OR callee = ?', uid, uid);
    this.sql.exec('DELETE FROM call_rings WHERE caller = ? OR callee = ?', uid, uid);
    this.sql.exec('DELETE FROM gh_feed_pref WHERE uid = ?', uid);
    this.sql.exec('DELETE FROM push_batch WHERE uid = ?', uid);
    this.sql.exec('DELETE FROM push_out WHERE uid = ?', uid);
    // their reminders and messages waiting to post
    this.sql.exec('DELETE FROM chat_remind WHERE uid = ?', uid);
    this.sql.exec('DELETE FROM chat_sched WHERE uid = ?', uid);
    if (theirWords) {
      this.sql.exec('DELETE FROM push_batch WHERE actor = ?', uid);
      this.sql.exec('DELETE FROM push_out WHERE actor = ?', uid);
    }
  }

  // ---------- draw & guess ----------
  private dg(): DrawGuessState {
    const row = this.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'dg'").toArray()[0];
    return row ? (JSON.parse(row.v) as DrawGuessState) : dgInitial();
  }

  private dgStrokes(): Stroke[] {
    return this.sql
      .exec<{ data: string }>('SELECT data FROM dg_strokes ORDER BY id')
      .toArray()
      .map((r) => JSON.parse(r.data) as Stroke);
  }

  /** Save, wake up at the next deadline, and send every peer their own view (only some may see the word). */
  private dgCommit(prev: DrawGuessState, next: DrawGuessState) {
    if (next === prev) return;
    this.setKv('dg', JSON.stringify(next));
    const newTurn =
      next.phase === 'draw' && (prev.phase !== 'draw' || prev.turn !== next.turn || prev.word !== next.word);
    if (newTurn) {
      this.sql.exec('DELETE FROM dg_strokes');
      this.broadcast({ v: 1, t: 'dg.clear' });
    }
    this.scheduleAlarm();
    for (const { ws, p } of this.peers()) this.send(ws, { v: 1, t: 'dg', game: dgView(next, p.uid) });
    this.dgWatchSync();
  }

  /** The last list of draw & guess watchers sent (a woken house sends it once more, which is harmless). */
  private dgWatching = '';

  /** People with the board open and not in the game, once each. */
  private dgWatchers(): { uid: string; name: string }[] {
    const inGame = new Set(
      this.dg()
        .players.filter((x) => x.here)
        .map((x) => x.uid),
    );
    const seen = new Map<string, string>();
    for (const { p } of this.peers()) if (p.dgLook && !inGame.has(p.uid) && !seen.has(p.uid)) seen.set(p.uid, p.name);
    return [...seen].slice(0, MAX_TABLE_WATCHERS).map(([uid, name]) => ({ uid, name }));
  }

  /** Tell the tabs that have the board open who is watching, when that changed (or to `to`, whatever changed). */
  private dgWatchSync(to?: WebSocket) {
    const watchers = this.dgWatchers();
    const key = JSON.stringify(watchers);
    const msg = { v: 1, t: 'dg.watch', watchers } as const;
    if (to) this.send(to, msg);
    if (key === this.dgWatching) return;
    this.dgWatching = key;
    for (const { ws, p } of this.peers()) if (p.dgLook && ws !== to) this.send(ws, msg);
  }

  override async alarm(): Promise<void> {
    const now = Date.now();
    await this.visits.checkLogins(now, this.env);
    const clubWake = this.kv('game-wake');
    if (clubWake && Number(clubWake) <= now) {
      const before = this.clubEvents();
      const events = structuredClone(before);
      expireClub(events, now);
      this.saveClub(events, before, '');
    }
    expireSpeech(this.sql, now);
    expireAudit(this.sql, now);
    this.sql.exec('DELETE FROM calls WHERE at <= ?', now - CALL_KEEP_MS);
    this.sql.exec('DELETE FROM call_rings WHERE at <= ?', now - 3_600_000);
    const ghExpiry = this.kv('gh:expiry');
    if (ghExpiry && Number(ghExpiry) <= now) {
      this.sql.exec("DELETE FROM kv WHERE k GLOB 'gh:stage:*'");
      this.setKv('gh:expiry', null);
    }
    if (this.planDeadline === undefined || (this.planDeadline !== null && this.planDeadline <= now)) {
      this.planDeadline = undefined;
      if (expireSubscription(this.sql, now)) this.planChanged();
    }
    const teamAt = this.nextTeamWake();
    if (teamAt !== null && teamAt <= now) {
      this.teamDeadline = undefined;
      const pending = pendingSources(this.sql, now, (zone) => {
        const owner = this.house()?.owner;
        if (owner) this.teamChanged(zone, [owner, ...readProject(this.sql, zone).access.map((a) => a.uid)]);
      });
      if (pending.length)
        this.ctx.waitUntil(this.teamHost().then((host) => Promise.all(pending.map((row) => refreshSource(host, row)))));
    }
    this.expireWorkDue(now);
    this.setKv('tk:look', null);
    try {
      this.tasks().scanDue();
    } catch {
      // whatever is wrong on the boards must not silence the rest of the house: they are looked at again in a while
      console.error(JSON.stringify({ msg: 'task_scan_failed' }));
      this.setKv('tk:wake', String(now + 600_000));
    }
    this.plans().tick(now);
    this.leave().tick();
    // the list of the day has the cards of Trello in it
    const early = this.calendar().morningFor(now);
    if (early.length) await this.readBoards(early, BOARD_AGE_MS);
    this.calendar().tick();
    await this.mail().flush();
    this.tasks().sweepFiles();
    await this.drainTaskFiles();
    await this.drainPurge();
    for (const { k, v } of this.sql
      .exec<{ k: string; v: string }>("SELECT k, v FROM kv WHERE k GLOB 'fpend:*' OR k GLOB 'frefund:*' LIMIT 16")
      .toArray()) {
      if (k.startsWith('fpend:')) this.ctx.waitUntil(this.settleFightBuy(k.slice(6), v));
      else this.ctx.waitUntil(this.refundFightBuy(k.slice(8)));
    }
    const wake = this.kv('activities:next');
    if (wake && Number(wake) <= now) this.saveActivity('social', tickSocial(this.activityState('social'), now), now);
    this.musicCheckpoint(now);
    this.musicOverrun(now);
    this.purgeDesks(now);
    const prev = this.dg();
    this.dgCommit(prev, dgTick(prev, now, cryptoRng()));
    this.fireScheduled(now);
    this.fireReminders(now);
    this.sendReminders(now);
    this.flushBatches(now);
    this.pushDaily(now);
    this.flushPush();
    this.sweepStale(now);
    this.usageFlush(now);
    this.scheduleAlarm();
  }

  /**
   * Let go of sockets that pinged before and then went silent: the person's device is gone without a close (frozen
   * phone, sleeping laptop, network switch). When the same person has a livelier socket (they came back on another
   * page), the silent one is a ghost beside it and goes after STALE_MS. A person's only socket stays much longer
   * (LONE_STALE_MS), so a phone in someone's pocket keeps showing them as "ไม่อยู่หน้าจอ" as before.
   * A socket that never pinged is an old client and is left alone.
   */
  private sweepStale(now: number) {
    for (const ws of staleTabs(this.peers(), now, LONE_STALE_MS, (ws) => this.pingedAt(ws))) this.drop(ws, 1000);
  }

  /** The last ping the runtime answered on this socket. */
  private pingedAt(ws: WebSocket) {
    return this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime();
  }

  private dgMessage(
    ws: WebSocket,
    me: Peer,
    m: Extract<v.InferOutput<typeof SpaceClientSchema>, { t: `dg.${string}` }>,
  ) {
    const s = this.dg();
    const now = Date.now();
    const staff = this.can(me.uid, 'tables');
    const fail = (code: string) => this.send(ws, { v: 1, t: 'error', code: `dg_${code}` });
    switch (m.t) {
      case 'dg.join': {
        const r = dgJoin(s, me.uid, me.name);
        if (!r.ok) return fail(r.code);
        this.dgCommit(s, r.state);
        return this.send(ws, { v: 1, t: 'dg', game: dgView(r.state, me.uid) });
      }
      case 'dg.leave':
        return this.dgCommit(s, dgLeave(s, me.uid, now));
      case 'dg.look': {
        me.dgLook = m.on;
        ws.serializeAttachment(me);
        return this.dgWatchSync(m.on ? ws : undefined);
      }
      case 'dg.start': {
        const r = dgStart(s, me.uid, m.laps, now, cryptoRng(), {
          cats: m.cats,
          level: m.level,
          lightning: m.lightning,
        });
        if (!r.ok) return fail(r.code);
        this.dgCommit(s, r.state);
        return this.gameDay(
          r.state.players.map((p) => p.uid),
          now,
        );
      }
      case 'dg.skip': {
        const r = dgSkip(s, me.uid, now, cryptoRng());
        return r.ok ? this.dgCommit(s, r.state) : fail(r.code);
      }
      case 'dg.stop': {
        const r = dgStop(s, me.uid, staff);
        return r.ok ? this.dgCommit(s, r.state) : fail(r.code);
      }
      case 'dg.stroke':
      case 'dg.clear': {
        if (s.phase !== 'draw' || s.drawer !== me.uid) return fail('not_drawer');
        if (m.t === 'dg.clear') {
          this.sql.exec('DELETE FROM dg_strokes');
          return this.broadcast({ v: 1, t: 'dg.clear' });
        }
        const n = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM dg_strokes').one().n;
        if (n >= DG_MAX_STROKES) return fail('too_many_strokes');
        this.sql.exec('INSERT INTO dg_strokes(data) VALUES (?)', JSON.stringify(m.stroke));
        return this.broadcast({ v: 1, t: 'dg.stroke', stroke: m.stroke }, me.sid);
      }
      case 'dg.guess': {
        const r = dgGuess(s, me.uid, m.text, now);
        if (!r.ok) return fail(r.code);
        // A guess one letter off is for the guesser alone: nobody else sees it, so it cannot be copied.
        if (r.close) return this.send(ws, { v: 1, t: 'dg.close', text: m.text });
        // A correct guess is announced without the word.
        this.broadcast({
          v: 1,
          t: 'dg.guess',
          uid: me.uid,
          name: me.name,
          text: r.correct ? '' : m.text,
          ok: r.correct,
        });
        return this.dgCommit(s, r.state);
      }
    }
  }

  // ---------- confirmed daily work ----------
  // Deadlines only change when tasks close, reopen or disappear. Other wakeups and joins reuse this value.
  private workWake?: number | null;

  private nextWorkWake() {
    if (this.workWake === undefined) this.workWake = workDeadline(this.sql);
    return this.workWake;
  }

  private expireWorkDue(now: number) {
    const wake = this.nextWorkWake();
    if (wake === null || wake > now) return;
    this.workWake = undefined;
    if (expireWork(this.sql, now)) this.broadcast({ v: 1, t: 'work.changed' });
  }

  private roomHistoryChanged() {
    this.workWake = undefined;
    if (this.sql.exec('SELECT 1 FROM work_items LIMIT 1').toArray().length) this.broadcast({ v: 1, t: 'work.changed' });
    // A deleted room may have transcripts even when the house has no tracked work.
    this.scheduleAlarm();
  }

  private workMessage(ws: WebSocket, me: Peer, m: Extract<SpaceClientMsg, { t: 'work' }>, now: number) {
    const { req, action } = m;
    const member = this.memberRow(me.uid);
    if (!member || member.banned) return this.send(ws, { v: 1, t: 'work', req, error: 'สมาชิกเท่านั้นที่ดูงานได้' });
    this.expireWorkDue(now);
    const target = 'target' in action && action.target ? this.memberRow(action.target) : undefined;
    const run = () =>
      runWork(this.sql, action, {
        now,
        by: { uid: member.uid, name: member.name },
        target: target && !target.banned ? { uid: target.uid, name: target.name } : undefined,
        zone: me.zone,
        builtIn: this.mapVer() === 'v1',
        board: action.kind === 'remove' && this.memberPerms(member).has('board'),
      });
    if (action.kind === 'list' || action.kind === 'find' || action.kind === 'get' || action.kind === 'history')
      return this.send(ws, { v: 1, t: 'work', req, ...run() });
    const result = this.ctx.storage.transactionSync(run);
    this.send(ws, { v: 1, t: 'work', req, ...result });
    if (result.error) return;
    this.broadcast({ v: 1, t: 'work.changed', id: action.id });
    if (
      (action.kind === 'report' && action.status === 'done') ||
      action.kind === 'reopen' ||
      action.kind === 'remove'
    ) {
      this.workWake = undefined;
      this.scheduleAlarm();
    }
  }

  // ---------- project rooms (authenticated Worker RPC only) ----------
  private roomRoutes?: Promise<{ routes: TeamRoute[]; stamps: ReadonlyMap<string, string> }>;
  /** The stamps of the same, for whoever cannot wait for them: known from the first `teamHost` on. */
  private roomStamps?: ReadonlyMap<string, string>;
  /** Null is reserved for the authenticated operator endpoints. Never trust a uid in a body. */
  async managePlan(uid: string | null, bytes: number, command?: SubscriptionRequest | PlanDecision) {
    const house = this.house();
    if (!house) return { error: 'no_house' } as const;
    if (uid !== null) {
      const member = this.memberRow(uid);
      if (house.owner !== uid || member?.role !== 'owner' || member.banned) return { error: 'owner_only' } as const;
    }
    if (command && (uid === null) !== ['approve', 'decline'].includes(command.action))
      return { error: 'owner_only' } as const;
    const now = Date.now();
    // A request may arrive just before the expiry alarm. Notify open rooms before handling the new revision.
    if (expireSubscription(this.sql, now)) {
      this.planChanged();
      this.scheduleAlarm();
    }
    const result = this.ctx.storage.transactionSync(() => subscription(this.sql, bytes, command, now));
    if (command && 'view' in result && ['approve', 'trial'].includes(command.action)) {
      this.planChanged();
      this.scheduleAlarm();
    }
    return result;
  }

  private planChanged(exclude?: string) {
    this.planDeadline = undefined;
    const owner = this.house()?.owner;
    if (!owner) return;
    for (const zone of this.meetZones()) {
      if (zone === exclude) continue;
      this.teamChanged(zone, [owner, ...readProject(this.sql, zone).access.map((a) => a.uid)]);
    }
    this.teamDeadline = undefined;
  }

  // Many unrelated house events reschedule this alarm. Only re-read the team indexes
  // after a new deadline, expiration or hibernation. Deletions can only wake us early.
  private planDeadline?: number | null;
  private teamDeadline?: number | null;
  private nextTeamWake() {
    if (this.teamDeadline === undefined) this.teamDeadline = teamWake(this.sql);
    return this.teamDeadline;
  }

  private teamChanged(zone: string, people: string[], revision?: number) {
    const allowed = new Set(people);
    for (const { ws, p } of this.peers())
      if (allowed.has(p.uid)) this.send(ws, { v: 1, t: 'team.changed', zone, revision });
    // the calendar shows what the rooms have with a date, and who is on leave there
    this.calendarMoved();
    this.calendar().offChanged();
  }

  private revokeTeamAccess(uid: string, erase: boolean, reason: 'left' | 'role' = 'left') {
    const connected = !!this.sql.exec('SELECT 1 FROM team_connections WHERE uid=?', uid).toArray().length;
    const zones = this.ctx.storage.transactionSync(() => forgetProjects(this.sql, uid, erase, reason));
    // Connections this person made went with them, the house's GitHub link included (a new owner links again).
    const linked = this.ghForgetBy(uid);
    if (connected || linked) this.connectionsChanged();
    const owner = this.house()?.owner;
    if (owner)
      for (const zone of zones)
        this.teamChanged(zone, [owner, uid, ...readProject(this.sql, zone).access.map((a) => a.uid)]);
  }

  private async teamHost(): Promise<TeamHost> {
    const house = this.house()?.id ?? '';
    this.roomRoutes ??= teamConfiguration(this.env, this.sql, house).then(async (routes) => ({
      routes,
      stamps: await teamStamps(routes, house),
    }));
    const known = this.roomRoutes;
    const { routes: secret, stamps } = await known;
    if (this.roomRoutes === known) this.roomStamps = stamps;
    return {
      sql: this.sql,
      transaction: (run) => this.ctx.storage.transactionSync(run),
      scope: (zone) => {
        const house = this.house();
        if (!house || (zone === MEET_ZONE ? this.mapVer() !== 'v1' : !this.isMeetZone(zone))) return;
        return { house: house.id, owner: house.owner, secret, route: stamps.get(zone) ?? 'off' };
      },
      todos: (zone) => this.meet(zone).todo,
      granted: async (zone) => {
        if (await stillGranted(this.env, this.sql, house, zone)) return true;
        this.connectionsChanged();
        const project = readProject(this.sql, zone);
        const owner = this.house()?.owner;
        if (owner) this.teamChanged(zone, [owner, ...project.access.map((a) => a.uid)]);
        return false;
      },
      changed: (zone, people, revision) => this.teamChanged(zone, people, revision),
      connectionsChanged: () => this.connectionsChanged(),
      capacityChanged: (zone: string) => this.planChanged(zone),
      schedule: () => {
        this.teamDeadline = undefined;
        this.scheduleAlarm();
      },
    };
  }

  async team(uid: string, zone: string, request?: TeamRequest): Promise<TeamReply> {
    const reply = await teamRequest(await this.teamHost(), zone, uid, request);
    if (!('view' in reply)) return reply;
    return { view: describeConnections(this.env, this.sql, this.house()?.id ?? '', reply.view) };
  }

  /** Room admins connecting their own GitHub or Trello (ADR 0037). */
  async teamConnect(uid: string, zone: string, input: Exclude<TeamConnect, { op: 'start' }>): Promise<ConnectReply> {
    return teamConnect(this.env, await this.teamHost(), zone, uid, input, (members) => {
      this.connectionsChanged();
      this.teamChanged(zone, members);
    });
  }

  /** Forget cached routes and keep the webhook index in step with the rows. */
  private connectionsChanged() {
    this.roomRoutes = undefined;
    this.roomStamps = undefined;
    const house = this.house()?.id;
    if (house) this.ctx.waitUntil(directory(this.env).teamBindings(house, githubBindings(this.sql)));
  }

  async teamGithubHook(installation: string, repo: string, event: string, feed?: FeedHit) {
    const host = await this.teamHost();
    const house = this.house()?.id ?? '';
    const zones = hookZones(this.env, this.sql, house, installation, repo);
    // A stale index entry (a deleted room) removes itself here.
    const rooms = this.ghRoomsOf(installation, repo);
    if (!zones.length && !rooms.length) return this.connectionsChanged();
    for (const zone of zones) {
      if (invalidateTeam(host, zone, 'github', event) && feed) this.githubFeed(zone, feed);
    }
    // the chat rooms that listen to this repository (ADR 0040); a redelivery of the same event is not shown again
    if (feed && rooms.length && this.ghFresh(event))
      for (const r of rooms) this.githubChatCard(r.ch, repo, r.cfg, feed);
  }

  async teamMayConnect(uid: string, zone: string, provider: TeamConnector) {
    return !!mayConnect(await this.teamHost(), zone, uid, provider);
  }

  async teamStageGithub(uid: string, zone: string, choices: Parameters<typeof stageGithub>[3]) {
    return stageGithub(await this.teamHost(), zone, uid, choices);
  }

  async teamStageTrello(uid: string, zone: string, token: string) {
    return stageTrello(this.env, await this.teamHost(), zone, uid, token);
  }

  async availability(uid: string, zone: string, revision: number, slots?: number[]) {
    return shareSlots(await this.teamHost(), zone, uid, revision, slots);
  }

  async teamExecutive(uid: string) {
    const house = this.house();
    return house ? executiveOverview(this.sql, uid, house.owner, this.mapVer() === 'v1', Date.now()) : [];
  }

  async myWork(uid: string) {
    const house = this.house();
    return house ? workInbox(this.sql, uid, house.owner, this.mapVer() === 'v1', Date.now()) : null;
  }

  async teamOverview(uid: string) {
    const house = this.house();
    if (!house) return [];
    return projectOverview(this.sql, uid, house.owner, this.mapVer() === 'v1', Date.now());
  }

  async teamShortcut(zone: string, id: string, url: string) {
    return stageShortcut(await this.teamHost(), zone, id, url);
  }

  async teamEvent(zone: string, provider: 'trello' | 'github', event: string, feed?: FeedHit) {
    // a redelivery of the same signed body is not shown again
    const fresh = invalidateTeam(await this.teamHost(), zone, provider, event);
    if (fresh && feed && provider === 'github') this.githubFeed(zone, feed);
  }

  private feedConfig(zone: string): FeedConfig {
    try {
      const raw = this.kv(`feed:${zone}`);
      const r = raw ? v.safeParse(FeedConfigSchema, JSON.parse(raw)) : null;
      if (r?.success) return r.output;
    } catch {}
    return DEFAULT_FEED;
  }

  /** Is GitHub connected to this room, and switched on in its tools? */
  private feedOn(zone: string): boolean {
    const house = this.house();
    if (!house || !this.isMeetZone(zone)) return false;
    if (!githubFeedAvailable(this.env, this.sql, house.id, zone)) return false;
    return roomTools(this.sql, zone, readProject(this.sql, zone)).enabled.includes('github');
  }

  /**
   * One verified GitHub delivery becomes one card in the room's chat. A later event of the same PR or run replaces the card
   * in place (so the chat does not flood), new cards are capped per minute, and the people who asked hear about it.
   */
  private githubFeed(zone: string, hit: FeedHit) {
    if (!this.feedOn(zone)) return;
    const cfg = this.feedConfig(zone);
    const { ref } = hit.card;
    const old = this.sql
      .exec<{ id: number; card: string | null }>('SELECT id, card FROM meet_chat WHERE room = ? AND ref = ?', zone, ref)
      .toArray()[0];
    if (!branchWanted(cfg, hit) || (!old && !feedWanted(cfg, hit))) return;
    const now = Date.now();
    const card = mergeCard(old?.card ? (JSON.parse(old.card) as FeedCard) : undefined, hit.card);
    const text = [card.title, card.detail, ...(card.lines ?? [])].filter(Boolean).join(' · ').slice(0, 600);
    let id: number;
    if (old) {
      this.sql.exec(
        'UPDATE meet_chat SET text = ?, card = ?, at = ? WHERE id = ?',
        text,
        JSON.stringify(card),
        now,
        old.id,
      );
      id = old.id;
    } else {
      const recent = this.sql
        .exec<{ n: number }>(
          "SELECT COUNT(*) AS n FROM meet_chat WHERE room = ? AND uid = 'sys:github' AND at > ?",
          zone,
          now - 60_000,
        )
        .one().n;
      if (recent >= FEED_CARDS_PER_MINUTE) return;
      id = this.sql
        .exec<{ id: number }>(
          "INSERT INTO meet_chat(uid, name, text, at, room, card, ref) VALUES ('sys:github', 'GitHub', ?, ?, ?, ?, ?) RETURNING id",
          text,
          now,
          zone,
          JSON.stringify(card),
          ref,
        )
        .one().id;
      // the room keeps the newest cards only
      this.sql.exec(
        `DELETE FROM meet_chat WHERE room = ? AND uid = 'sys:github' AND id NOT IN
         (SELECT id FROM meet_chat WHERE room = ? AND uid = 'sys:github' ORDER BY id DESC LIMIT ?)`,
        zone,
        zone,
        FEED_CARDS_KEPT,
      );
    }
    // only the sockets of people the room's project is open to, checked now: being in the room is not enough
    const live = JSON.stringify(
      this.zoned(
        { v: 1, t: 'mt.chat.card', msg: { id, uid: 'sys:github', name: 'GitHub', text, at: now, card } },
        zone,
      ),
    );
    for (const { ws, p } of this.peers()) if (p.zone === zone && this.feedMember(p.uid, zone)) this.sendRaw(ws, live);
    this.feedNotify(zone, hit, card);
  }

  // ---------- GitHub in the chat rooms (ADR 0040) ----------
  // The owner links the GitHub App once for the house and keeps a list of repositories (gh_house_repos). A chat room's
  // managers choose from that list which repositories the room hears from, each with its own FeedConfig (gh_chat_feeds).
  // A verified delivery becomes one chat message per PR or run (gh_chat_cards), updated in place.

  private ghCfg(raw: string): FeedConfig {
    try {
      const r = v.safeParse(FeedConfigSchema, JSON.parse(raw));
      if (r.success) return r.output;
    } catch {}
    return DEFAULT_FEED;
  }

  /** The chat rooms that listen to this repository and what each wants, if the house still holds the repository. */
  private ghRoomsOf(installation: string, repo: string): { ch: number; cfg: FeedConfig }[] {
    const key = repo.toLowerCase();
    if (
      !this.sql
        .exec('SELECT 1 FROM gh_house_repos WHERE repo = ? AND installation = ? AND lost = 0', key, installation)
        .toArray().length
    )
      return [];
    return this.sql
      .exec<{ ch: number; cfg: string }>('SELECT ch, cfg FROM gh_chat_feeds WHERE repo = ?', key)
      .toArray()
      .filter((r) => this.channel(r.ch))
      .map((r) => ({ ch: r.ch, cfg: this.ghCfg(r.cfg) }));
  }

  /** The last deliveries seen, so GitHub retrying one never shows its card twice. */
  private ghFresh(event: string): boolean {
    const seen = (this.kv('gh:seen') ?? '').split(',').filter(Boolean);
    if (seen.includes(event)) return false;
    this.setKv('gh:seen', [...seen, event].slice(-50).join(','));
    return true;
  }

  private githubChatCard(ch: number, repo: string, cfg: FeedConfig, hit: FeedHit) {
    const room = this.channel(ch);
    if (!room) return;
    const key = repo.toLowerCase();
    const { ref } = hit.card;
    const old = this.sql
      .exec<{ chat: number; card: string }>(
        'SELECT chat, card FROM gh_chat_cards WHERE ch = ? AND repo = ? AND ref = ?',
        ch,
        key,
        ref,
      )
      .toArray()[0];
    if (!branchWanted(cfg, hit) || (!old && !feedWanted(cfg, hit))) return;
    const now = Date.now();
    const card = mergeCard(old ? (JSON.parse(old.card) as FeedCard) : undefined, hit.card);
    const text = [card.title, card.detail, ...(card.lines ?? [])].filter(Boolean).join(' · ').slice(0, 600);
    let id: number;
    if (old) {
      this.sql.exec('UPDATE chat SET text = ?, at = ? WHERE id = ?', text, now, old.chat);
      this.sql.exec('UPDATE gh_chat_cards SET card = ? WHERE chat = ?', JSON.stringify(card), old.chat);
      id = old.chat;
    } else {
      const recent = this.sql
        .exec<{ n: number }>(
          "SELECT COUNT(*) AS n FROM chat WHERE ch = ? AND uid = 'sys:github' AND at > ?",
          ch,
          now - 60_000,
        )
        .one().n;
      if (recent >= FEED_CARDS_PER_MINUTE) return;
      id = this.sql
        .exec<{ id: number }>(
          "INSERT INTO chat(uid, name, text, scope, at, ch) VALUES ('sys:github', 'GitHub', ?, 'all', ?, ?) RETURNING id",
          text,
          now,
          ch,
        )
        .one().id;
      this.sql.exec(
        'INSERT INTO gh_chat_cards(chat, ch, repo, ref, card) VALUES (?, ?, ?, ?, ?)',
        id,
        ch,
        key,
        ref,
        JSON.stringify(card),
      );
      // the room keeps the newest cards only
      this.sql.exec(
        "DELETE FROM chat WHERE ch = ? AND uid = 'sys:github' AND id NOT IN (SELECT id FROM chat WHERE ch = ? AND uid = 'sys:github' ORDER BY id DESC LIMIT ?)",
        ch,
        ch,
        GH_CARDS_KEPT,
      );
      this.sql.exec('DELETE FROM gh_chat_cards WHERE chat NOT IN (SELECT id FROM chat)');
    }
    const msg: ChatMsg = { id, uid: 'sys:github', name: 'GitHub', text, scope: 'all', at: now, ch, gh: { repo, card } };
    this.tellChannel(room, { v: 1, t: old ? 'gh.card' : 'chat', msg } as SpaceServerMsg);
    // the meeting rooms that show this chat room's cards, to the people in them who may read the chat room
    for (const zone of this.meetZones()) {
      if (!this.ghSrc(zone).includes(ch)) continue;
      const live = JSON.stringify(
        this.zoned({ v: 1, t: 'mt.chat.card', msg: this.ghMeetCard(room, id, text, now, card) }, zone),
      );
      for (const { ws, p } of this.peers()) if (p.zone === zone && this.canSee(room, p.uid)) this.sendRaw(ws, live);
    }
    this.ghNotify(room, repo, card);
  }

  /** Recheck access when a queued push leaves. Chat rooms and meeting projects have different membership rules. */
  private canReadGithubFeed(uid: string, zone: string): boolean {
    const chat = /^c(\d+)$/.exec(zone);
    if (!chat) return this.feedMember(uid, zone);
    const room = this.channel(Number(chat[1]));
    return !!room && this.canSee(room, uid);
  }

  /** Whoever asked (per room, the same three levels as a meeting room) and can read the room hears about a card. */
  private ghNotify(room: Channel, repo: string, card: FeedCard) {
    const asked = this.sql
      .exec<{ uid: string; level: string }>(
        "SELECT uid, level FROM gh_feed_pref WHERE zone = ? AND level != 'off'",
        `c${room.id}`,
      )
      .toArray()
      .filter((r) => feedForLevel(r.level as FeedLevel, card))
      .map((r) => r.uid);
    const uids = this.feedMembers(asked).filter((u) => this.canSee(room, u));
    if (!uids.length) return;
    this.queuePush(
      uids,
      'sys:github',
      this.pushPayload(
        `gh:c${room.id}:${card.ref}`,
        `${repo} · ${[card.title, card.detail].filter(Boolean).join(' · ')}`.slice(0, 140),
      ),
      PUSH_TTL_CHAT_S,
    );
  }

  /** Drop the repositories a person linked, with the feeds and cards that hang on them. True when any went. */
  private ghForgetBy(uid: string): boolean {
    this.setKv(`gh:stage:${uid}`, null);
    const repos = this.sql
      .exec<{ repo: string }>('SELECT repo FROM gh_house_repos WHERE uid = ?', uid)
      .toArray()
      .map((r) => r.repo);
    this.ctx.storage.transactionSync(() => {
      for (const repo of repos) {
        this.sql.exec('DELETE FROM gh_house_repos WHERE repo = ?', repo);
        this.sql.exec('DELETE FROM gh_chat_feeds WHERE repo = ?', repo);
        this.sql.exec('DELETE FROM chat WHERE id IN (SELECT chat FROM gh_chat_cards WHERE repo = ?)', repo);
        this.sql.exec('DELETE FROM gh_chat_cards WHERE repo = ?', repo);
      }
    });
    return repos.length > 0;
  }

  /**
   * May this person choose which of the house's repositories a room hears from? Not just whoever made an open room:
   * a repository can be private, so it takes the chat permission (the owner always has it) as well as the room's say.
   */
  private ghStaff(uid: string, room: Channel): boolean {
    return this.can(uid, 'chat') && this.mayManageChannel(uid, room);
  }

  /** The chat rooms a meeting room shows cards from (ids; kept even when a room is later gone). */
  private ghSrc(zone: string): number[] {
    try {
      const l = JSON.parse(this.kv(`ghsrc:${zone}`) ?? '[]') as unknown;
      return Array.isArray(l) ? l.filter((n): n is number => Number.isSafeInteger(n)) : [];
    } catch {
      return [];
    }
  }

  private ghMeet(uid: string, zone: string): GhMeet {
    const rooms = this.sql
      .exec<{ ch: number }>('SELECT DISTINCT ch FROM gh_chat_feeds')
      .toArray()
      .flatMap((r) => {
        const c = this.channel(r.ch);
        return c && this.canSee(c, uid) ? [{ ch: c.id, name: c.name }] : [];
      });
    const chs = this.ghSrc(zone).filter((c) => rooms.some((r) => r.ch === c));
    return { room: zone, chs, rooms, admin: this.feedAdmin(uid, zone) };
  }

  /** The cards of the chat rooms a meeting room shows, only from rooms this person may read. */
  private ghMeetCards(zone: string, viewer: string): MeetChat[] {
    const out: MeetChat[] = [];
    for (const ch of this.ghSrc(zone)) {
      const room = this.channel(ch);
      if (!room || !this.canSee(room, viewer)) continue;
      for (const r of this.sql
        .exec<{ id: number; text: string; at: number; card: string }>(
          'SELECT c.id, c.text, c.at, g.card FROM gh_chat_cards g JOIN chat c ON c.id = g.chat WHERE g.ch = ? ORDER BY c.id DESC LIMIT 20',
          ch,
        )
        .toArray())
        out.push(this.ghMeetCard(room, r.id, r.text, r.at, JSON.parse(r.card) as MeetCard));
    }
    return out;
  }

  /** A card of a chat room as the meeting chat holds it: a negative id, so it never meets a meeting message's. */
  private ghMeetCard(room: Channel, chat: number, text: string, at: number, card: MeetCard): MeetChat {
    return { id: -chat, uid: 'sys:github', name: 'GitHub', text, at, card, src: { ch: room.id, name: room.name } };
  }

  private ghState(uid: string, ch?: number): GhState {
    const house = this.house();
    const room = ch ? this.channel(ch) : undefined;
    const seen = !!room && this.canSee(room, uid);
    // repository names can be private: the whole list goes to the owner and to the people who manage this room,
    // everyone else sees only what the room they can read already shows
    const full = house?.owner === uid || (seen && this.ghStaff(uid, room!));
    const rows = full
      ? this.sql
          .exec<{ repo: string; lost: number; rooms: number }>(
            'SELECT h.repo, h.lost, (SELECT COUNT(*) FROM gh_chat_feeds f WHERE f.repo = h.repo) AS rooms FROM gh_house_repos h ORDER BY h.repo',
          )
          .toArray()
      : seen
        ? this.sql
            .exec<{ repo: string; lost: number; rooms: number }>(
              'SELECT h.repo, h.lost, 0 AS rooms FROM gh_house_repos h JOIN gh_chat_feeds f ON f.repo = h.repo WHERE f.ch = ? ORDER BY h.repo',
              room!.id,
            )
            .toArray()
        : [];
    const repos = rows.map((r) => ({
      repo: r.repo,
      ...(r.lost ? { lost: true as const } : {}),
      ...(full ? { rooms: r.rooms } : {}),
    }));
    const state: GhState = {
      repos,
      canConnect: !!house && house.owner === uid && connectable(this.env).includes('github'),
    };
    if (house?.owner === uid) {
      if (this.env.E2E_FAKE_TEAM) state.sample = true;
      const staged = this.kv(`gh:stage:${uid}`);
      const parsed = staged ? (JSON.parse(staged) as { at: number; choices: [string, string][] }) : null;
      if (parsed && parsed.at + 10 * 60_000 > Date.now()) {
        const held = new Set(repos.map((r) => r.repo));
        const offered = parsed.choices.map(([id]) => id.toLowerCase()).filter((id) => !held.has(id));
        if (offered.length) state.offered = offered;
        state.pulled = true;
      }
      const install = this.kv('gh:install');
      if (install) state.install = install;
    }
    if (room && seen) {
      const feeds: GhRoomFeed[] = this.sql
        .exec<{ repo: string; cfg: string }>('SELECT repo, cfg FROM gh_chat_feeds WHERE ch = ? ORDER BY repo', room.id)
        .toArray()
        .map((r) => ({ repo: r.repo, cfg: this.ghCfg(r.cfg) }));
      const level = this.sql
        .exec<{ level: string }>('SELECT level FROM gh_feed_pref WHERE uid = ? AND zone = ?', uid, `c${room.id}`)
        .toArray()[0]?.level;
      state.room = {
        ch: room.id,
        feeds,
        level: (level as FeedLevel | undefined) ?? 'off',
        manage: this.ghStaff(uid, room),
      };
    }
    return state;
  }

  /** The repositories the owner just got offered by GitHub, kept ten minutes for the pick. */
  async ghHomeMay(uid: string) {
    return this.house()?.owner === uid;
  }

  async ghHomeStage(uid: string, choices: { id: string; installation?: string }[]) {
    if (this.house()?.owner !== uid) return false;
    const stagedAt = Date.now();
    this.setKv(
      `gh:stage:${uid}`,
      JSON.stringify({ at: stagedAt, choices: choices.map((c) => [c.id, c.installation ?? '']) }),
    );
    this.setKv('gh:expiry', String(stagedAt + 10 * 60_000));
    this.scheduleAlarm();
    return true;
  }

  private ghAct(ws: WebSocket, me: Peer, a: GhAction) {
    const deny = (code: string) => this.send(ws, { v: 1, t: 'error', code });
    const house = this.house();
    if (!house) return deny('no_house');
    const reply = (ch?: number) => this.send(ws, { v: 1, t: 'gh.state', state: this.ghState(me.uid, ch) });
    const owner = house.owner === me.uid;
    switch (a.op) {
      case 'state':
        reply(a.ch);
        // the owner is given the install page once it is known (asked of GitHub once, then kept)
        if (owner && !this.kv('gh:install') && connectable(this.env).includes('github'))
          void githubInstallUrl(this.env).then(
            (url) => {
              this.setKv('gh:install', url);
              reply(a.ch);
            },
            () => {},
          );
        return;
      case 'pick': {
        if (!owner) return deny('not_allowed');
        const staged = this.kv(`gh:stage:${me.uid}`);
        const parsed = staged ? (JSON.parse(staged) as { at: number; choices: [string, string][] }) : null;
        if (!parsed || parsed.at + 10 * 60_000 <= Date.now()) return deny('expired');
        const have = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM gh_house_repos').one().n;
        const picks = [...new Set(a.repos.map((r) => r.toLowerCase()))].flatMap((r) => {
          const c = parsed.choices.find(([id]) => id.toLowerCase() === r);
          return c ? [{ repo: r, installation: c[1] }] : [];
        });
        if (!picks.length || have + picks.length > GH_HOUSE_MAX) return deny('bad_repos');
        // GitHub is asked again that each installation grants its repository, then the rows are written
        void Promise.all(picks.map((p) => grantsRepo(this.env, p.repo, p.installation))).then((ok) => {
          if (!ok.every(Boolean)) return deny('github_failed');
          // GitHub answered after a wait: the person must still own the house, the pick still be staged and fit
          const again = this.kv(`gh:stage:${me.uid}`);
          const held = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM gh_house_repos').one().n;
          if (again !== staged || parsed.at + 10 * 60_000 <= Date.now()) return deny('expired');
          if (this.house()?.owner !== me.uid || held + picks.length > GH_HOUSE_MAX) return deny('expired');
          this.ctx.storage.transactionSync(() => {
            for (const p of picks)
              this.sql.exec(
                'INSERT OR REPLACE INTO gh_house_repos(repo, installation, uid, at, lost) VALUES (?, ?, ?, ?, 0)',
                p.repo,
                p.installation,
                me.uid,
                Date.now(),
              );
            this.setKv(`gh:stage:${me.uid}`, null);
          });
          this.connectionsChanged();
          reply();
        });
        return;
      }
      case 'forget': {
        if (!owner) return deny('not_allowed');
        const key = a.repo.toLowerCase();
        this.ctx.storage.transactionSync(() => {
          this.sql.exec('DELETE FROM gh_house_repos WHERE repo = ?', key);
          this.sql.exec('DELETE FROM gh_chat_feeds WHERE repo = ?', key);
          this.sql.exec('DELETE FROM chat WHERE id IN (SELECT chat FROM gh_chat_cards WHERE repo = ?)', key);
          this.sql.exec('DELETE FROM gh_chat_cards WHERE repo = ?', key);
        });
        this.connectionsChanged();
        return reply();
      }
      case 'mget':
      case 'mset': {
        const zone = a.room ?? MEET_ZONE;
        if (!this.isMeetZone(zone) || !this.feedMember(me.uid, zone)) return deny('not_allowed');
        if (a.op === 'mset') {
          if (!this.feedAdmin(me.uid, zone)) return deny('not_allowed');
          // only chat rooms I may read, so a room cannot be pointed at one I could not see
          const chs = [...new Set(a.chs)].filter((c) => {
            const r = this.channel(c);
            return !!r && this.canSee(r, me.uid);
          });
          this.setKv(`ghsrc:${zone}`, chs.length ? JSON.stringify(chs) : null);
        }
        return this.send(ws, { v: 1, t: 'gh.meet', meet: this.ghMeet(me.uid, zone) });
      }
      case 'level': {
        const room = this.channel(a.ch);
        if (!room || !this.canSee(room, me.uid)) return deny('no_channel');
        if (a.level === 'off') this.sql.exec('DELETE FROM gh_feed_pref WHERE uid = ? AND zone = ?', me.uid, `c${a.ch}`);
        else
          this.sql.exec(
            'INSERT OR REPLACE INTO gh_feed_pref(uid, zone, level) VALUES (?, ?, ?)',
            me.uid,
            `c${a.ch}`,
            a.level,
          );
        return reply(a.ch);
      }
      default: {
        const room = this.channel(a.ch);
        if (!room || !this.canSee(room, me.uid)) return deny('no_channel');
        if (!(a.op === 'del' ? this.mayManageChannel(me.uid, room) : this.ghStaff(me.uid, room)))
          return deny('not_allowed');
        const key = a.repo.toLowerCase();
        if (a.op === 'del') this.sql.exec('DELETE FROM gh_chat_feeds WHERE ch = ? AND repo = ?', a.ch, key);
        else {
          const known =
            this.sql.exec('SELECT 1 FROM gh_house_repos WHERE repo = ? AND lost = 0', key).toArray().length > 0;
          if (!known) return deny('bad_repos');
          const count = this.sql
            .exec<{ n: number }>('SELECT COUNT(*) AS n FROM gh_chat_feeds WHERE ch = ?', a.ch)
            .one().n;
          const had =
            this.sql.exec('SELECT 1 FROM gh_chat_feeds WHERE ch = ? AND repo = ?', a.ch, key).toArray().length > 0;
          if (!had && count >= GH_ROOM_MAX) return deny('bad_repos');
          if (a.op === 'add' && !had)
            this.sql.exec(
              'INSERT INTO gh_chat_feeds(ch, repo, cfg) VALUES (?, ?, ?)',
              a.ch,
              key,
              JSON.stringify(DEFAULT_FEED),
            );
          if (a.op === 'cfg')
            this.sql.exec(
              'INSERT OR REPLACE INTO gh_chat_feeds(ch, repo, cfg) VALUES (?, ?, ?)',
              a.ch,
              key,
              JSON.stringify(a.cfg),
            );
        }
        return reply(a.ch);
      }
    }
  }

  private feedMembers(uids: string[]): string[] {
    const live = new Set(
      this.sql
        .exec<{ uid: string }>('SELECT uid FROM members WHERE banned = 0')
        .toArray()
        .map((r) => r.uid),
    );
    return uids.filter((u) => live.has(u));
  }

  /** A failure rings the bell of the person GitHub names, if they linked it; people who asked get a push per PR or run. */
  private feedNotify(zone: string, hit: FeedHit, card: FeedCard) {
    if (feedFailure(card) && hit.actor) {
      const login = hit.actor.toLowerCase();
      const who = readProject(this.sql, zone).identities.find((i) => i.github.toLowerCase() === login)?.uid;
      if (who && this.feedMembers([who]).length && this.feedMember(who, zone))
        this.tellUser(who, () => ({
          v: 1,
          t: 'feed.notice',
          zone,
          ref: card.ref,
          title: card.title,
          ...(card.links[0] ? { url: card.links[0].url } : {}),
        }));
    }
    const asked = this.sql
      .exec<{ uid: string; level: string }>(
        "SELECT uid, level FROM gh_feed_pref WHERE zone = ? AND level != 'off'",
        zone,
      )
      .toArray()
      .filter((r) => feedForLevel(r.level as FeedLevel, card))
      .map((r) => r.uid);
    // only people the room's project is still open to
    const uids = this.feedMembers(asked).filter((u) => this.feedMember(u, zone));
    if (!uids.length) return;
    const payload = this.pushPayload(
      `gh:${zone}:${card.ref}`,
      [card.title, card.detail].filter(Boolean).join(' · ').slice(0, 140),
    );
    this.queuePush(uids, 'sys:github', payload, PUSH_TTL_CHAT_S);
  }

  // ---------- meeting room ----------
  // The built-in meeting room (zone "meet") and every built room marked as a meeting room (zone rm<id>, rooms.meet = 1)
  // work the same and are independent of each other: each keeps its own state, whiteboard, chat, lock, knocks and passes.
  // The built-in room keeps the storage it always had (kv 'meet' / 'meetpass', meet_chat/meet_strokes rows with room =
  // 'meet'); a built room's own keys carry its zone (kv 'meet:rm5').

  /** The zone ids of the meeting rooms the house has: the built-in one, then the built ones. */
  private meetZones(): string[] {
    return [MEET_ZONE, ...this.meetRoomIds().map((id) => roomZone(id))];
  }

  private meetRoomIds(): number[] {
    return this.sql
      .exec<{ id: number }>('SELECT id FROM rooms WHERE meet = 1 AND deleted_at IS NULL ORDER BY id')
      .toArray()
      .map((r) => r.id);
  }

  /** Is this zone a meeting room of this house? */
  private isMeetZone(zone: string): boolean {
    if (zone === MEET_ZONE) return true;
    if (!isRoomZone(zone)) return false;
    return (
      this.sql
        .exec<{ n: number }>(
          'SELECT COUNT(*) AS n FROM rooms WHERE id = ? AND meet = 1 AND deleted_at IS NULL',
          Number(zone.slice(2)),
        )
        .one().n > 0
    );
  }

  /** The key a meeting room's own value is kept under (the built-in room keeps the plain name). */
  private meetKey(base: string, zone: string): string {
    return zone === MEET_ZONE ? base : `${base}:${zone}`;
  }

  /** A server message for one meeting room: the built-in room's messages stay exactly as older clients know them. */
  private zoned<T extends SpaceServerMsg>(msg: T, zone: string): T {
    return zone === MEET_ZONE ? msg : { ...msg, zone };
  }

  private meet(zone: string = MEET_ZONE): MeetState {
    const raw = this.kv(this.meetKey('meet', zone));
    return meetRestore(raw ? (JSON.parse(raw) as Partial<MeetState>) : null);
  }

  private meetStrokes(zone: string = MEET_ZONE): Stroke[] {
    return this.sql
      .exec<{ data: string }>('SELECT data FROM meet_strokes WHERE room = ? ORDER BY id', zone)
      .toArray()
      .map((r) => JSON.parse(r.data) as Stroke);
  }

  /** One page of a meeting room's chat, oldest first: the newest messages, or those just before message `before`. */
  private meetChat(zone: string, viewer: string, before?: number): { msgs: MeetChat[]; more: boolean } {
    // GitHub cards show only to people the room's project is open to, checked now; the others see nothing of them
    const cards = this.feedMember(viewer, zone) ? 1 : 0;
    const rows = this.sql
      .exec<Plain<Omit<MeetChat, 'card' | 'src'>> & { card: string | null }>(
        "SELECT id, uid, name, text, at, card FROM meet_chat WHERE room = ? AND id < ? AND (? = 1 OR uid != 'sys:github') ORDER BY id DESC LIMIT ?",
        zone,
        before ?? Number.MAX_SAFE_INTEGER,
        cards,
        MEET_CHAT_PAGE + 1,
      )
      .toArray();
    const msgs = rows
      .slice(0, MEET_CHAT_PAGE)
      .reverse()
      .map(({ card, ...m }) => (card ? { ...m, card: JSON.parse(String(card)) as MeetCard } : m));
    // the newest page also holds the cards of the chat rooms this room shows (older pages never do)
    if (before === undefined) msgs.push(...this.ghMeetCards(zone, viewer));
    return { msgs: before === undefined ? msgs.sort((x, y) => x.at - y.at) : msgs, more: rows.length > MEET_CHAT_PAGE };
  }

  /** What a person may do in a meeting room beyond being in it: run it from anywhere (build), delete what others wrote (board). */
  private meetRights(uid: string): { staff: boolean; board: boolean } {
    const own = this.permsOfUid(uid);
    return { staff: own.has('build'), board: own.has('board') };
  }

  /** Every meeting room's view, for people who connect (the built-in room's is `meet` of the welcome). */
  private meetsOf(now: number): Record<string, MeetView> {
    const out: Record<string, MeetView> = {};
    for (const z of this.meetZones()) if (z !== MEET_ZONE) out[z] = this.roomView(z, this.meet(z), now);
    return out;
  }

  private roomView(zone: string, state: MeetState, now: number) {
    const view = meetView(state, now, workerMeeting);
    if (lineBotEnabled(this.env) && this.kv('line')) view.lineReview = true;
    if (this.dailySlack?.room === zone) {
      view.slackDaily = true;
      view.slackReview = true;
    }
    if (state.settings.daily) {
      const off = this.standupsOff(now);
      if (off.length) view.off = off;
    }
    return view;
  }

  private publishMeet(zone: string, state: MeetState) {
    const meet = this.roomView(zone, state, Date.now());
    this.broadcast(zone === MEET_ZONE ? { v: 1, t: 'mt', meet } : { v: 1, t: 'mt.room', zone, meet });
  }

  /** Build a private preview on demand. Never put the draft or speech into the house-wide meeting view. */
  private reviewSource(uid: string, request: StandupReviewRequest) {
    const { room, sid, startedAt } = request;
    const line = request.provider === 'line';
    const group = line && lineBotEnabled(this.env) ? this.kv('line') : null;
    if (line && !group) return;
    const route = !line && this.dailySlack?.room === room ? this.dailySlack : undefined;
    if (!this.isMeetZone(room) || !this.peers().some(({ p }) => p.sid === sid && p.uid === uid && p.zone === room))
      return;
    const state = this.meet(room);
    const now = Date.now();
    const round =
      'id' in request ? state.history.find((h) => h.id === request.id && h.startedAt === startedAt) : undefined;
    if ('id' in request) {
      if (!round || round.by.uid !== uid) return;
      if (line ? !round.lineReview || round.line : !route || !round.slackReview || round.slack) return;
    } else if (
      startedAt < now - SPEECH_TTL ||
      request.endedAt > now + 5000 ||
      request.endedAt <= startedAt ||
      request.endedAt - startedAt > 4 * 60 * 60 * 1000
    )
      return;
    const endedAt = 'endedAt' in request ? request.endedAt : round!.endedAt;

    // Capture time, not recognition time. A late clip can arrive after the meeting closes.
    const rows = this.sql
      .exec<Plain<Omit<MeetChat, 'card' | 'src'>>>(
        `SELECT id,uid,name,text,at FROM meeting_speech
         WHERE room=? AND at>=? AND at<? AND at>? ORDER BY at,id LIMIT 12001`,
        room,
        startedAt,
        endedAt,
        now - SPEECH_TTL,
      )
      .toArray();
    const overLimit = rows.length > 12_000;
    if (overLimit) rows.pop();
    // The keyword-only Wasm ranker has a smaller arena. Keep the same source
    // fingerprint for both previews so one time range cannot be sent twice.
    const keywords = rows.slice(0, 3000);
    const partial = overLimit || (!request.ai && rows.length > keywords.length);
    const items = round ? dailyItems(this.sql, room, round.day).filter((item) => item.updatedAt <= endedAt) : [];
    const todos = state.todo.filter((t) => t.at >= startedAt && t.at < endedAt);
    const followup = round ? standupFollowup(this.sql, room, round, state, items) : undefined;
    const render = (points?: Selection) =>
      round
        ? standupDraft(round, state.updates, items, points ? rows : keywords, points, followup)
        : meetingDraft(startedAt, endedAt, points ? rows : keywords, todos, points);
    const draft = render();
    // A general time range cannot bypass the Daily starter or replay their send.
    const canSend =
      !!(route || group) &&
      !round &&
      !!draft.text &&
      uid === this.house()?.owner &&
      !(state.standup && state.standup.startedAt < endedAt) &&
      !state.history.some((h) => h.startedAt < endedAt && h.endedAt > startedAt);
    const ids = rows.map((m) => m.id);
    // Stateless approval. Bind to source data, never re-run a nondeterministic model on send.
    const source = JSON.stringify([
      route?.house,
      room,
      route?.channel,
      ...(group ? ['line', this.house()?.id, group, this.kv('line:revision')] : []),
      uid,
      sid,
      round?.id,
      startedAt,
      endedAt,
      draft,
      partial,
      ids,
      ...(request.ai ? ['ai'] : []),
      ...(!round ? ['meeting', canSend, todos.map((t) => t.id)] : []),
    ]);
    return {
      state,
      round,
      draft,
      render,
      rows,
      partial,
      source,
      route,
      group,
      canSend,
      evidence: [room, ids, todos.map((t) => t.id)],
    };
  }

  private summaryBusy = false;

  async reviewStandup(
    uid: string,
    request: StandupReviewRequest,
  ): Promise<StandupPreview | { ok: true; sent?: boolean } | 'not_allowed' | 'standup_changed'> {
    const preview = this.reviewSource(uid, request);
    if (!preview) return 'not_allowed';
    const loading = request.action === 'preview' || request.action === 'meeting-preview';
    let assistance: Awaited<ReturnType<typeof assistDraft>> | undefined;
    if (loading && request.ai) {
      if (this.summaryBusy) assistance = { ai: 'unavailable', partial: false, points: new Map() };
      else {
        this.summaryBusy = true;
        try {
          assistance = await assistDraft(this.env.SPEECH, preview.rows);
        } finally {
          this.summaryBusy = false;
        }
      }
    }
    const revision = await sign(this.env.SESSION_SECRET, `standup-review|${preview.source}`);
    const claim = preview.canSend
      ? await sign(this.env.SESSION_SECRET, `meeting-evidence|${JSON.stringify(preview.evidence)}`)
      : '';
    if (!loading && request.revision !== revision) return 'standup_changed';
    // Inference and signing yielded. Recheck membership, current room, role and source
    // before releasing a private draft or claiming a send, including a newly arrived clip.
    const current = this.reviewSource(uid, request);
    if (!current || current.source !== preview.source) return 'standup_changed';
    const { state, round, draft, route, group } = current;
    const key = group ? 'meeting-line-claims' : 'meeting-slack-claims';
    const claims: string[] = claim ? JSON.parse(this.kv(key) ?? '[]') : [];
    const canSend = !!claim && !claims.includes(claim);
    if (loading)
      return {
        ...(assistance?.points ? current.render(assistance.points) : draft),
        partial: current.partial || !!assistance?.partial,
        revision,
        ...(assistance && {
          ai: assistance.ai,
          coverage: assistance.coverage,
          evidence: reviewEvidence(current.rows, assistance),
        }),
        ...(!round && { canSend }),
      };
    const report = `${draft.header}\n\n${request.text}`;
    if (group && linePayload(report, true) === null) return 'not_allowed';
    if (request.action === 'meeting-send') {
      if ((!route && !group) || !current.canSend) return 'not_allowed';
      if (!canSend) return 'standup_changed';
      if (group && !this.takeLineQuota(LINE_PER_DAY)) return 'not_allowed';
      // Persist only opaque fingerprints. Do not retry after an unconfirmed delivery.
      this.setKv(key, JSON.stringify([claim, ...claims.slice(0, 127)]));
      return { ok: true, sent: group ? await linePush(this.env, group, report) : await postStandup(route!, report) };
    }
    if (!round) return 'not_allowed';
    if (group) {
      if (!this.takeLineQuota(LINE_PER_DAY)) return 'not_allowed';
      delete round.lineReview;
      round.line = 'sending';
    } else {
      delete round.slackReview;
      round.slack = 'sending';
    }
    this.setKv(this.meetKey('meet', request.room), JSON.stringify(state));
    this.publishMeet(request.room, state);
    this.ctx.waitUntil(this.deliverDaily(request.room, round.id, report, group));
    return { ok: true };
  }

  private async deliverDaily(zone: string, id: number, report: string, group: string | null) {
    const provider = group ? 'line' : 'slack';
    const sent = group ? await linePush(this.env, group, report) : await postStandup(this.dailySlack!, report);
    // The room may have been erased or changed while the provider replied. Never write the old state back.
    const current = this.meet(zone);
    const round = current.history.find((h) => h.id === id && h[provider] === 'sending');
    if (!round) return;
    round[provider] = sent ? 'sent' : 'failed';
    this.setKv(this.meetKey('meet', zone), JSON.stringify(current));
    // Soft-deleted rooms retain the receipt for undo, but their data must stay hidden.
    if (this.isMeetZone(zone)) this.publishMeet(zone, current);
  }

  /** Run one meeting action; when the state changes, save it and show it to the whole house. */
  private meetAct(
    action: MeetAction,
    who: { inRoom: boolean; staff: boolean; board?: boolean },
    zone: string = MEET_ZONE,
    publish = true,
  ): string | null {
    const s = this.meet(zone);
    const r = meetApply(s, action, { now: Date.now(), rng: cryptoRng(), ...who }, workerMeeting);
    if (!r.ok) return r.code;
    if (r.state !== s) {
      // Only a real transition out of a running standup, including the last next/skip.
      // Starting a new round over an abandoned one must not publish the stale round.
      const round = publish && s.standup && !r.state.standup ? r.state.history[0] : undefined;
      if (round && this.dailySlack?.room === zone) round.slackReview = true;
      if (round && lineBotEnabled(this.env) && this.kv('line')) round.lineReview = true;
      this.setKv(this.meetKey('meet', zone), JSON.stringify(r.state));
      if (!publish) return null;
      this.publishMeet(zone, r.state);
      // a new daily standup time moves the push alarm
      if (action.t === 'config') {
        this.scheduleAlarm();
        this.calendarMoved();
      }
      // a round that ran to its end: what was said becomes changes on the linked board (ADR 0051)
      if (s.standup && !r.state.standup) this.plans().roundEnded(zone);
    }
    return null;
  }

  /** `uid` is no longer in the meeting room on any connection: lower their hand; the last one out opens the lock. */
  private leftMeeting(zone: string, uid: string, except: WebSocket | null) {
    if (this.peers().some(({ ws, p }) => ws !== except && p.uid === uid && p.zone === zone)) return;
    this.meetAct({ t: 'away', uid }, { inRoom: false, staff: false }, zone);
    this.meetLock(zone, except);
    this.plans().left(zone, uid, !this.peers().some(({ ws, p }) => ws !== except && p.zone === zone));
  }

  // ---------- the meeting room's lock: knock, and someone inside lets you in ----------

  /** Knocks on a locked meeting room waiting for an answer, by `zone|uid` (in memory: a woken house starts clean). */
  private meetKnocks = new Map<string, { zone: string; sid: number; at: number }>();
  /** `zone|uid` -> when this person may knock on that meeting room again. */
  private meetKnockWait = new Map<string, number>();

  /**
   * A meeting room's lock while it holds. A lock with nobody left inside (`except` is a connection on its way out)
   * opens at once, so it never outlives the meeting: the last one out, or a restart that dropped everyone.
   */
  private meetLock(zone: string = MEET_ZONE, except: WebSocket | null = null): MeetLock | null {
    const lock = this.meet(zone).lock;
    if (!lock) return null;
    if (this.peers().some(({ ws, p }) => ws !== except && p.zone === zone)) return lock;
    this.unlockEmptyMeeting(zone);
    return null;
  }

  private unlockEmptyMeeting(zone: string) {
    this.meetAct({ t: 'empty' }, { inRoom: false, staff: false }, zone);
    this.meetOpened(zone);
  }

  /** Reuse the synchronous pre-join snapshot. Unlocking may overwrite Wasm scratch space. */
  private meetLocksCheck(connected: { p: Peer }[]) {
    const locked = this.meetZones().filter((zone) => this.meet(zone).lock);
    for (const zone of emptyMeetings(connected, locked)) this.unlockEmptyMeeting(zone);
  }

  /** The room is open again: nobody needs a pass, and the knocks still waiting are moot. */
  private meetOpened(zone: string = MEET_ZONE) {
    this.setKv(this.meetKey('meetpass', zone), null);
    for (const [key, k] of this.meetKnocks)
      if (k.zone === zone) {
        this.toRoom({ v: 1, t: 'mt.knock.end', from: k.sid }, undefined, zone);
        this.meetKnocks.delete(key);
      }
    for (const key of this.meetKnockWait.keys()) if (key.startsWith(`${zone}|`)) this.meetKnockWait.delete(key);
  }

  /**
   * Who may walk into a locked meeting room without knocking, uid -> until when: people let in after a knock, and
   * people who were inside when their connection dropped. Kept in kv `meetpass` (a sleeping house wakes with them).
   */
  private meetPasses(now: number, zone: string = MEET_ZONE): Map<string, number> {
    const raw = this.kv(this.meetKey('meetpass', zone));
    const all = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    return new Map(Object.entries(all).filter(([, until]) => until > now));
  }

  private setMeetPasses(passes: Map<string, number>, zone: string = MEET_ZONE) {
    this.setKv(this.meetKey('meetpass', zone), passes.size ? JSON.stringify(Object.fromEntries(passes)) : null);
  }

  private giveMeetPass(uid: string, now: number, zone: string = MEET_ZONE) {
    const passes = this.meetPasses(now, zone);
    passes.set(uid, now + PASS_MS);
    this.setMeetPasses(passes, zone);
  }

  /**
   * May this connection step into the meeting room? While it is locked: with a pass (spent on the way in) or when the
   * same person is already inside on another tab. Staff are no exception: they open the lock first, in plain sight.
   */
  private mayEnterMeet(zone: string, ws: WebSocket, me: Peer, now: number): boolean {
    if (!this.meetLock(zone)) return true;
    if (this.peers().some(({ ws: o, p }) => o !== ws && p.uid === me.uid && p.zone === zone)) return true;
    const passes = this.meetPasses(now, zone);
    if (!passes.has(me.uid)) return false;
    passes.delete(me.uid);
    this.setMeetPasses(passes, zone);
    return true;
  }

  // ---------- the whisper room's lock (whisper.ts) ----------

  private whisperers(): WhisperList {
    const raw = this.kv(WHISPER);
    return raw ? (JSON.parse(raw) as WhisperList) : {};
  }

  private mayWhisper(uid: string, now: number): boolean {
    return mayWhisper(
      this.whisperers(),
      this.peers().map(({ p }) => p),
      uid,
      now,
    );
  }

  /** Somebody came into the whisper room, turned its lock or went (see whisperList). */
  private whisperMoved(now: number, change: Parameters<typeof whisperList>[3] = {}) {
    const people = this.peers().map(({ p }) => p);
    const list = whisperList(this.whisperers(), people, now, change);
    this.setKv(WHISPER, list && JSON.stringify(list));
  }

  private meetKnock(zone: string, ws: WebSocket, me: Peer, now: number) {
    const fail = (code: string, reason?: string) =>
      this.send(ws, { v: 1, t: 'error', code: `mt_${code}`, ...(reason ? { reason } : {}) });
    const key = `${zone}|${me.uid}`;
    if (me.zone === zone) return fail('not_allowed');
    if (!this.meetLock(zone)) return fail('not_locked');
    const pass = this.meetPasses(now, zone).get(me.uid);
    if (pass)
      return this.send(ws, this.zoned({ v: 1, t: 'mt.reply', result: 'allow', name: '', ms: pass - now }, zone));
    const wait = (this.meetKnockWait.get(key) ?? 0) - now;
    if (wait > 0) return fail('knock_wait', String(Math.ceil(wait / 1000)));
    const live = this.meetKnocks.get(key);
    if (live && now - live.at < KNOCK_STALE_MS) return;
    // everyone inside is in focus mode: the visitor hears it at once and nobody is disturbed
    if (this.peers().every(({ p }) => p.zone !== zone || p.status === 'focus')) {
      this.meetKnockWait.set(key, now + 5000);
      return this.send(ws, this.zoned({ v: 1, t: 'mt.reply', result: 'busy', name: '' }, zone));
    }
    if (this.meetKnocks.size > 100)
      for (const [k, kn] of this.meetKnocks) if (now - kn.at > KNOCK_STALE_MS) this.meetKnocks.delete(k);
    this.meetKnocks.set(key, { zone, sid: me.sid, at: now });
    this.toRoom({ v: 1, t: 'mt.knock', from: me.sid, name: me.name }, undefined, zone);
    this.pushCall(
      this.peers()
        .filter(({ p }) => p.zone === zone && p.status !== 'focus')
        .map(({ p }) => p.uid),
      me,
      'meet-knock',
    );
  }

  /** Someone inside answers a knock: the first answer counts, and the cards of everyone inside go away. */
  private meetAnswer(zone: string, ws: WebSocket, me: Peer, m: Extract<MeetMsg, { t: 'mt.answer' }>, now: number) {
    const fail = (code: string) => this.send(ws, { v: 1, t: 'error', code: `mt_${code}` });
    if (me.zone !== zone) return fail('not_in_room');
    const found = [...this.meetKnocks.entries()].find(([, k]) => k.zone === zone && k.sid === m.sid);
    if (!found || now - found[1].at > KNOCK_STALE_MS) return fail('no_knock');
    const [key] = found;
    const uid = key.slice(zone.length + 1);
    this.meetKnocks.delete(key);
    this.toRoom({ v: 1, t: 'mt.knock.end', from: m.sid }, undefined, zone);
    if (m.allow) {
      this.giveMeetPass(uid, now, zone);
      this.meetKnockWait.delete(key);
    } else this.meetKnockWait.set(key, now + KNOCK_WAIT_MS);
    const reply: SpaceServerMsg = this.zoned(
      {
        v: 1,
        t: 'mt.reply',
        result: m.allow ? 'allow' : 'deny',
        name: me.name,
        ...(m.allow ? { ms: PASS_MS } : {}),
      },
      zone,
    );
    for (const other of this.sockets(uid)) this.send(other, reply);
  }

  /** Only the people in the room draw on (and hear about) the meeting whiteboard. */
  private toRoom(msg: SpaceServerMsg, exceptSid?: number, zone: string = MEET_ZONE) {
    const text = JSON.stringify(this.zoned(msg, zone));
    for (const { ws, p } of this.peers()) if (p.zone === zone && p.sid !== exceptSid) this.sendRaw(ws, text);
  }

  /** Speech is never part of a house-wide view. Validate the live tab before inference and again before storing. */
  private readonly speechMeter = new SpeechMeter();
  private readonly speechBusy = new Set<string>();
  private readonly speechBudget = new Map<string, SpeechBudget>();
  async meetingSpeech(uid: string, header: ClipHeader, payload: ArrayBuffer | string): Promise<number> {
    if (!speechAvailable(this.env)) return 503;
    const { sid, room, clip, age } = header;
    const now = Date.now();
    const at = now - age;
    // Use the session tag for lookup, then read the live attachment again after transcription.
    const speaker = () => {
      const ws = this.socketFor(sid);
      if (!ws) return;
      const p = ws.deserializeAttachment() as Peer;
      if (p.sid === sid && p.uid === uid && p.zone === room && !p.pair && !p.grp && !p.call) return { p, ws };
    };
    const tab = speaker();
    if (!tab || !this.isMeetZone(room)) return 403;
    const { p, ws } = tab;
    // Permit a final, already captured utterance to flush on mute.
    if (!p.mic && !wasm.speech_after_mute(now, at, p.speechMutedAt ?? 0)) return 403;
    // one budget for each person: a reconnect does not start a new one
    let budget = this.speechBudget.get(uid);
    if (!budget) {
      if (this.speechBudget.size > 200)
        for (const [u, b] of this.speechBudget) if (now - b.since > 60_000) this.speechBudget.delete(u);
      budget = { since: now, clips: 0, bytes: 0 };
      this.speechBudget.set(uid, budget);
    }
    const size = typeof payload === 'string' ? 0 : payload.byteLength;
    // words recognised on the device count like the sound of them, several times faster than anybody talks
    if (!chargeSpeech(budget, now, size || (payload as string).length * TEXT_AS_BYTES) || this.speechBusy.has(uid))
      return 429;
    if (this.sql.exec('SELECT 1 FROM meeting_speech WHERE uid=? AND clip=?', uid, clip).toArray().length) return 200;
    const finish = this.speechMeter.reserve(this.sql, now, size);
    if (finish === false) return 409;
    let success = false;
    this.speechBusy.add(uid);
    try {
      const words = typeof payload === 'string' ? payload : await transcribeClip(this.env.SPEECH, payload, header.gpu);
      if (words === null) return 503;
      const text = words.trim();
      if (!text) return 200;
      if (speaker()?.ws !== ws || !this.isMeetZone(room)) return 403;
      // Only recognized text and its attribution persist. The clip is the retry UUID, never audio.
      const msg = this.sql
        .exec<Plain<Omit<MeetChat, 'card' | 'src'>>>(
          'INSERT INTO meeting_speech(room,uid,name,text,at,clip) VALUES(?,?,?,?,?,?) RETURNING id,uid,name,text,at',
          room,
          uid,
          p.name,
          text.slice(0, 500),
          at,
          clip,
        )
        .one();
      success = true;
      this.toRoom({ v: 1, t: 'mt.speech', msg }, undefined, room);
      this.scheduleAlarm();
      return 200;
    } finally {
      this.speechBusy.delete(uid);
      finish?.(success, Date.now());
    }
  }

  /** The room's project admins (and the house owner) set what the room shows. */
  private feedAdmin(uid: string, zone: string): boolean {
    const house = this.house();
    return !!house && (house.owner === uid || !!readProject(this.sql, zone).access.find((a) => a.uid === uid)?.admin);
  }

  /** Whoever the room's project is open to: the house owner and the people given access. */
  private feedMember(uid: string, zone: string): boolean {
    const house = this.house();
    return !!house && (house.owner === uid || readProject(this.sql, zone).access.some((a) => a.uid === uid));
  }

  private sendFeed(ws: WebSocket, uid: string, zone: string) {
    // Someone the room's project is not open to learns nothing about the feed: not whether it is on, its settings or level.
    if (!this.feedMember(uid, zone))
      return this.send(
        ws,
        this.zoned(
          { v: 1, t: 'mt.feed', on: false, cfg: DEFAULT_FEED, level: 'off', admin: false, member: false },
          zone,
        ),
      );
    const on = this.feedOn(zone);
    const level = this.sql
      .exec<{ level: string }>('SELECT level FROM gh_feed_pref WHERE uid = ? AND zone = ?', uid, zone)
      .toArray()[0]?.level;
    this.send(
      ws,
      this.zoned(
        {
          v: 1,
          t: 'mt.feed',
          on,
          cfg: this.feedConfig(zone),
          level: (level as FeedLevel) ?? 'off',
          admin: this.feedAdmin(uid, zone),
          member: this.feedMember(uid, zone),
        },
        zone,
      ),
    );
  }

  /**
   * Something changed on the task boards. They ask for the alarm when a date or a rule changes (`wake`), but a change can
   * also bring in somebody who has not heard that a card is due, by starting to watch it, or take the card to a board with
   * rules of its own. So the alarm looks at all dates again within half a minute, once for everything until then.
   */
  private boardsChanged(now: number) {
    if (this.kv('tk:look')) return;
    this.setKv('tk:look', String(now + BOARD_LOOK_MS));
    this.scheduleAlarm();
  }

  /** A task change that can move, rename, hide or delete a card some action item points at. */
  private meetLinksStale(t: TaskMsg['t']) {
    if (
      !/^tk\.(card\.(move|archive|restore|del)|list\.(clear|edit|send|archive|restore|del)|board\.|sprint\.(start|end)|rule\.run)/.test(
        t,
      )
    )
      return;
    if (this.meetZones().some((z) => this.meet(z).todo.some((i) => i.card)))
      this.broadcast({ v: 1, t: 'mt.links.stale' });
  }

  /** Where this zone's sent action items are, for this person. Cards deleted for good free their items here. */
  private sendMeetLinks(ws: WebSocket, uid: string, zone: string) {
    const linked = this.meet(zone).todo.flatMap((i) => (i.card ? [{ item: i.id, card: i.card }] : []));
    const { links, gone } = this.tasks().meetingLinks(uid, linked);
    if (gone.length) this.meetAct({ t: 'unlinked', cards: gone }, { inRoom: false, staff: false }, zone);
    this.send(ws, this.zoned({ v: 1, t: 'mt.links', links }, zone));
  }

  /** Every member on the list with this name. */
  private membersNamed(name: string): string[] {
    return this.sql
      .exec<{ uid: string }>('SELECT uid FROM members WHERE name = ?', name)
      .toArray()
      .map((r) => r.uid);
  }

  /** `mt.send`: the chosen action items become cards. One already sent (and its card still there) is left alone. */
  private sendToBoard(ws: WebSocket, uid: string, zone: string, list: number, ids: number[]) {
    const tasks = this.tasks();
    const chosen = new Set(ids);
    const items = this.meet(zone).todo.filter((i) => chosen.has(i.id) && !(i.card && tasks.hasCard(i.card)));
    const sent =
      items.length > 0 &&
      tasks.cardsFromMeeting(
        ws,
        uid,
        list,
        items.map((i) => ({
          title: i.text,
          due: i.due ?? '',
          who: (members) => {
            const who = cardPerson(i, members);
            const lines = [`จากห้องประชุม · ${meetThaiDay(dayKey(i.at))}`];
            if (who || !i.who) return [who, lines.join('\n')];
            const line = `ผู้รับผิดชอบ: ${i.who}`;
            // a member's name is remembered with the card, so that "forget me" can take it out
            // namesakes are all recorded: the line goes when any one of them asks
            const uids = i.assignee ? [i.assignee] : this.membersNamed(i.who);
            return [null, [line, ...lines].join('\n'), { uids, line }];
          },
        })),
        (cards) => {
          const links = items.map((i, n) => ({ id: i.id, card: cards[n]! }));
          this.meetAct({ t: 'linked', links }, { inRoom: false, staff: false }, zone, false);
        },
      );
    if (sent) this.publishMeet(zone, this.meet(zone));
    this.sendMeetLinks(ws, uid, zone);
  }

  private meetMessage(ws: WebSocket, me: Peer, m: MeetMsg) {
    const fail = (code: string) => this.send(ws, { v: 1, t: 'error', code: `mt_${code}` });
    const zone = m.room ?? MEET_ZONE;
    if (!this.isMeetZone(zone)) return fail('no_room');
    const inRoom = me.zone === zone;
    const by: MeetPerson = { uid: me.uid, name: me.name };
    let action: MeetAction;
    switch (m.t) {
      case 'mt.knock':
        return this.meetKnock(zone, ws, me, Date.now());
      case 'mt.answer':
        return this.meetAnswer(zone, ws, me, m, Date.now());
      case 'mt.targets':
        return this.send(ws, this.zoned({ v: 1, t: 'mt.targets', boards: this.tasks().meetingTargets(me.uid) }, zone));
      case 'mt.links':
        return this.sendMeetLinks(ws, me.uid, zone);
      case 'mt.send':
        return this.sendToBoard(ws, me.uid, zone, m.list, m.ids);
      case 'mt.lock': {
        const was = this.meetLock(zone) !== null;
        const code = this.meetAct({ t: 'lock', by, on: m.on }, { inRoom, ...this.meetRights(me.uid) }, zone);
        if (code) return fail(code);
        if (was && !m.on) this.meetOpened(zone);
        return;
      }
      case 'mt.wb.sync':
        if (!inRoom) return fail('not_in_room');
        return this.send(ws, this.zoned({ v: 1, t: 'mt.strokes', strokes: this.meetStrokes(zone) }, zone));
      case 'mt.transcript.sync': {
        if (!inRoom) return fail('not_in_room');
        const rows = this.sql
          .exec<Plain<Omit<MeetChat, 'card' | 'src'>>>(
            'SELECT id, uid, name, text, at FROM meeting_speech WHERE room=? AND id<? AND at>=? AND at<? ORDER BY id DESC LIMIT 101',
            zone,
            m.before ?? Number.MAX_SAFE_INTEGER,
            Math.max(Date.now() - SPEECH_TTL + 1, m.download?.from ?? 0),
            m.download?.until ?? Number.MAX_SAFE_INTEGER,
          )
          .toArray();
        return this.send(
          ws,
          this.zoned(
            {
              v: 1,
              t: 'mt.transcript',
              token: m.download?.token,
              msgs: rows.slice(0, 100).reverse(),
              more: rows.length > 100,
              older: !!m.before,
            },
            zone,
          ),
        );
      }
      case 'mt.feed.get':
        return this.sendFeed(ws, me.uid, zone);
      case 'mt.feed.set': {
        if (!this.feedAdmin(me.uid, zone) || !this.feedOn(zone)) return fail('not_allowed');
        this.setKv(`feed:${zone}`, JSON.stringify(m.cfg));
        return this.sendFeed(ws, me.uid, zone);
      }
      case 'mt.feed.level': {
        if (!this.feedOn(zone) || !this.feedMember(me.uid, zone)) return fail('no_feed');
        if (m.level === 'off') this.sql.exec('DELETE FROM gh_feed_pref WHERE uid = ? AND zone = ?', me.uid, zone);
        else
          this.sql.exec(
            'INSERT OR REPLACE INTO gh_feed_pref(uid, zone, level) VALUES (?, ?, ?)',
            me.uid,
            zone,
            m.level,
          );
        return this.sendFeed(ws, me.uid, zone);
      }
      case 'mt.chat.sync':
        if (!inRoom) return fail('not_in_room');
        return this.send(
          ws,
          this.zoned(
            {
              v: 1,
              t: 'mt.chats',
              ...this.meetChat(zone, me.uid, m.before),
              ...(m.before !== undefined ? { older: true } : {}),
            },
            zone,
          ),
        );
      case 'mt.chat': {
        if (!inRoom) return fail('not_in_room');
        const msg = this.sql
          .exec<Plain<Omit<MeetChat, 'card' | 'src'>>>(
            'INSERT INTO meet_chat(uid, name, text, at, room) VALUES (?, ?, ?, ?, ?) RETURNING id, uid, name, text, at',
            me.uid,
            me.name,
            m.text,
            Date.now(),
            zone,
          )
          .one();
        return this.toRoom({ v: 1, t: 'mt.chat', msg }, undefined, zone);
      }
      case 'mt.stroke': {
        if (!inRoom) return fail('not_in_room');
        const n = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM meet_strokes WHERE room = ?', zone).one().n;
        if (n >= MAX_WB_STROKES) return fail('board_full');
        this.sql.exec('INSERT INTO meet_strokes(data, room) VALUES (?, ?)', JSON.stringify(m.stroke), zone);
        return this.toRoom({ v: 1, t: 'mt.stroke', stroke: m.stroke }, me.sid, zone);
      }
      case 'mt.wb.clear':
        if (!inRoom) return fail('not_in_room');
        this.sql.exec('DELETE FROM meet_strokes WHERE room = ?', zone);
        return this.toRoom({ v: 1, t: 'mt.wb.clear' }, undefined, zone);
      case 'mt.start':
        action = {
          t: 'start',
          by,
          present: meetingMembers(this.peers(), zone),
          shuffle: m.shuffle,
          secs: m.secs,
          first: m.first,
        };
        break;
      case 'mt.next':
        action = { t: 'next', by };
        break;
      case 'mt.skip':
        action = { t: 'skip', by };
        break;
      case 'mt.join':
        action = { t: 'join', by };
        break;
      case 'mt.end':
        action = { t: 'end', by };
        break;
      case 'mt.update':
        action = { t: 'update', by, yesterday: m.yesterday, today: m.today, blockers: m.blockers };
        break;
      case 'mt.add': {
        const assignee = m.assignee ? this.memberRow(m.assignee) : undefined;
        if (m.assignee && (!assignee || assignee.banned || m.list !== 'todo')) return fail('not_allowed');
        action = {
          t: 'add',
          by,
          list: m.list,
          text: m.text,
          who: assignee?.name ?? m.who,
          ...(assignee ? { assignee: assignee.uid } : {}),
          ...(m.due ? { due: m.due } : {}),
        };
        break;
      }
      case 'mt.done':
        action = { t: 'done', by, id: m.id, done: m.done };
        break;
      case 'mt.del':
        action = { t: 'del', by, id: m.id };
        break;
      case 'mt.hand':
        action = { t: 'hand', by, up: m.up };
        break;
      case 'mt.hands.clear':
        action = { t: 'hands.clear', by };
        break;
      case 'mt.config':
        action = { t: 'config', daily: m.daily, days: m.days, turnSecs: m.turnSecs };
        break;
    }
    const code = this.meetAct(action, { inRoom, ...this.meetRights(me.uid) }, zone);
    if (code) fail(code);
  }

  // ---------- realtime ----------
  /** Only these immutable ids and the last accepted coordinates are used for routing. Never cache roles or access. */
  private readonly routes = new WeakMap<WebSocket, Pick<Peer, 'uid' | 'sid' | 'x' | 'y'>>();

  private rememberRoute(ws: WebSocket, { uid, sid, x, y }: Peer) {
    const route = { uid, sid, x, y };
    this.routes.set(ws, route);
    return route;
  }

  private routeOf(ws: WebSocket) {
    return this.routes.get(ws) ?? this.rememberRoute(ws, ws.deserializeAttachment() as Peer);
  }

  /** Tags survive hibernation. Only ask workerd for the addressed sockets, except during a mixed-version wake. */
  private sockets(uid: string): WebSocket[] {
    const all = this.ctx.getWebSockets(this.hasUntaggedSockets ? undefined : `uid:${uid}`);
    return all.filter((ws) => !this.gone.has(ws) && this.routeOf(ws).uid === uid);
  }

  private online(uid: string): boolean {
    return this.sockets(uid).length > 0;
  }

  private socketFor(sid: number): WebSocket | undefined {
    const all = this.ctx.getWebSockets(this.hasUntaggedSockets ? undefined : `sid:${sid}`);
    return all.find((ws) => !this.gone.has(ws) && this.routeOf(ws).sid === sid);
  }

  private readonly sfu = new SfuRooms(
    this.env,
    () => this.peers(),
    (ws, m) => this.send(ws, m),
    (p) => this.ctx.waitUntil(p),
  );

  private syncSfu() {
    if (!this.sfu.enabled) return;
    const meetings = new Set([MEET_ZONE as string]);
    for (const row of this.sql.exec<{ id: number }>(
      "SELECT id FROM rooms WHERE meet = 1 AND deleted_at IS NULL AND voice = 'room'",
    ))
      meetings.add(roomZone(row.id));
    this.sfu.reconcile(meetings);
  }

  // Never deserialize the entire house (names, avatars, SFU state, etc.) for each movement.
  // Rebuild just the positions on the first move after hibernation. The socket attachment remains authoritative.
  private positions?: Map<WebSocket, ReturnType<typeof movementOf>>;
  private outbox = new Map<WebSocket, Uint8Array[]>();
  private flushing = false;
  private readonly relayPlan = new Uint8Array(MAX_PEERS);

  /** A single bounded wait per burst, only while there is mail. No periodic wake-ups or persisted movement queue. */
  private async flushMoves() {
    this.flushing = true;
    await scheduler.wait(24);
    this.flushing = false;
    for (const [ws, frames] of this.outbox) this.sendRaw(ws, encodeMoveBatch(frames));
    this.outbox.clear();
  }

  private sendMove(ws: WebSocket, frame: Uint8Array, batch: boolean) {
    // Drain an existing queue in order even if people just left and the room is now small.
    const queue = this.outbox.get(ws);
    if (queue) {
      queue.push(frame);
      if (queue.length === MAX_MOVE_BATCH) {
        this.sendRaw(ws, encodeMoveBatch(queue));
        this.outbox.delete(ws);
      }
    } else if (batch) this.outbox.set(ws, [frame]);
    else this.sendRaw(ws, frame);
  }

  private relayMove(ws: WebSocket, me: Peer, previous: Position) {
    let frame: Uint8Array | undefined;
    this.positions ??= new Map(this.peers().map(({ ws, p }) => [ws, movementOf(p)]));
    this.positions.set(ws, movementOf(me));
    const plan =
      this.positions.size >= 12 ? planRelays(me, previous, this.positions.values(), this.relayPlan) : undefined;
    let index = 0;
    for (const [other, p] of this.positions) {
      const row = index++;
      // people in other areas are on other maps
      if (other === ws || p.area !== me.area) continue;
      const flags = plan ? plan[row]! : relayFlags(me, previous, p, this.positions.size);
      if (!flags) continue;
      frame ??= encodeRelay(me.sid, me);
      this.sendMove(other, frame, !!(flags & BATCH_FORWARD));
      // I missed their moves while we were apart. Refresh both ends on entry, even if they now stand still.
      if (flags & REFRESH) this.sendMove(ws, encodeRelay(p.sid, p), !!(flags & BATCH_REFRESH));
    }
    if (this.outbox.size && !this.flushing) this.ctx.waitUntil(this.flushMoves());
  }

  // ---------- areas (ADR 0053) ----------

  private areaWelcome(now: number) {
    const { areas, gone, home } = this.areaList(now);
    return {
      ...(areas.length ? { areas } : {}),
      ...(gone.length ? { areasGone: gone } : {}),
      ...(home ? { homeName: home } : {}),
    };
  }

  private areaList(now: number) {
    return { areas: listAreas(this.sql), gone: goneAreas(this.sql, now), home: this.kv('area_home') ?? '' };
  }

  /** Adding, renaming, deleting and restoring an area: the owner's alone. */
  private areaChange(ws: WebSocket, me: Peer, m: AreaChangeMsg, now: number) {
    if (this.house()?.owner !== me.uid) return this.send(ws, { v: 1, t: 'error', code: 'not_allowed' });
    let out: string = 'ok';
    if (m.t === 'area.add') {
      const { name, icon, size, door, floor, kind } = m;
      out = addArea(this.sql, { name, icon, size, door, floor, kind: kind ?? 'empty' }, me.uid, now);
    } else if (m.t === 'area.edit') {
      if (!m.id) this.setKv('area_home', m.name);
      else out = renameArea(this.sql, m.id, m.name, m.icon);
    } else if (m.t === 'area.restore') out = restoreArea(this.sql, m.id, now);
    else {
      out = dropArea(this.sql, m.id, now);
      // whoever is there is brought home, and told why
      if (out === 'ok')
        for (const s of this.peers())
          if (s.p.area === m.id) {
            this.areaGo(s.ws, s.p, 0, now);
            this.send(s.ws, { v: 1, t: 'error', code: 'area_gone' });
          }
    }
    if (out !== 'ok') return this.send(ws, { v: 1, t: 'error', code: out });
    this.broadcast({ v: 1, t: 'areas', ...this.areaList(now) });
  }

  private areaGo(ws: WebSocket, me: Peer, id: number, now: number) {
    if (id && !listAreas(this.sql).some((a) => a.id === id))
      return this.send(ws, { v: 1, t: 'error', code: 'no_area' });
    // already there: nothing is crossed, so nothing changes
    if ((me.area ?? 0) === id) return;
    // a desk and a car are left behind with the house, and free for the next one
    if (me.desk) {
      this.standSocket(ws, me);
      this.standUid(me.uid);
      this.send(ws, { v: 1, t: 'desk.me', id: 0 });
      this.broadcastDesks();
    }
    this.carLeave(ws, me);
    const zone = id ? areaZone(id) : 'yard';
    const wasMeet = this.isMeetZone(me.zone) ? me.zone : null;
    const wasWhisper = me.zone === WHISPER;
    // the same as walking out with `state`: the time so far counts under the old place, the stage view follows me
    this.zoneLeaving(ws, me, { ...me, zone, sit: false }, wasMeet, now);
    me.sit = false;
    me.area = id || undefined;
    me.zone = zone;
    me.lock = false;
    delete me.speechMutedAt;
    // health goes with the person; nobody can be hit for a moment after crossing
    if (me.fon) {
      const fs = settleFight(me.fs ?? freshFight(), now);
      me.fs = { ...fs, safeUntil: Math.max(fs.safeUntil, now + AREA_SAFE_MS) };
      me.crossedSafeAt = now;
    }
    ws.serializeAttachment(me);
    if (me.fon) this.broadcast({ v: 1, t: 'fight.peer', sid: me.sid, fighter: fighterOf(me, now) });
    this.positions?.set(ws, movementOf(me));
    const at = this.peers()
      .filter((s) => s.ws !== ws && (s.p.area ?? 0) === id)
      .map(({ p }) => ({ sid: p.sid, x: p.x, y: p.y, dir: p.dir }));
    this.send(ws, { v: 1, t: 'area.in', id, decor: id ? areaDecor(this.sql, id) : this.decor(), at });
    this.broadcastState(me);
    this.syncSfu();
    // and the meeting room I left loses me, and its lock when it is empty
    if (wasMeet) this.leftMeeting(wasMeet, me.uid, null);
    if (wasWhisper) this.whisperMoved(now, { left: me.uid });
  }

  /** Before a person's zone or state changes: count the media time under the old one, and resend the stage view. */
  private zoneLeaving(ws: WebSocket, me: Peer, next: Peer, wasMeetZone: string | null, now: number) {
    const meetings = me.ua === undefined ? undefined : new Set(this.meetZones());
    if (meetings && this.usageKeys(me, meetings).join() !== this.usageKeys(next, meetings).join()) {
      this.usageSpan(me, now, now, meetings);
      if (this.isMeetZone(next.zone) && !this.isMeetZone(me.zone)) this.tally(me, now, { 'f.meetroom': 1 });
    }
    if (me.zone !== next.zone && (wasMeetZone || this.isMeetZone(next.zone))) {
      const office = this.activityState('office');
      if (office.stages.length)
        this.send(ws, { v: 1, t: 'office.view', view: viewOffice(office, me.uid, now, next.zone) });
    }
  }

  /** Furnishing an area is the owner's alone, except for its lamps. */
  private areaFurnish(ws: WebSocket, me: Peer, m: AreaDecorMsg, now: number) {
    const area = listAreas(this.sql).find((a) => a.id === me.area);
    const may = this.house()?.owner === me.uid || (m.t === 'decor.set' && onlySwitches(m));
    if (!area || !may) return this.send(ws, { v: 1, t: 'error', code: 'not_allowed' });
    const out = areaDecorMessage(this.sql, area, me.uid, m, now);
    if ('error' in out) return this.send(ws, { v: 1, t: 'error', code: out.error });
    const msg: SpaceServerMsg =
      'decor' in out
        ? { v: 1, t: 'decor', decor: out.decor }
        : { v: 1, t: 'decor.batch', decor: out.back, gone: out.gone };
    for (const s of this.peers()) if (s.p.area === area.id) this.send(s.ws, msg);
    if ('decor' in out) return;
    const { skipped } = out;
    if (m.t === 'decor.undo')
      this.send(ws, { v: 1, t: 'decor.result', op: 'undo', done: out.back.map((d) => d.id), skipped });
    else if (m.t === 'decor.delMany')
      this.send(ws, { v: 1, t: 'decor.result', op: 'delMany', done: out.gone, skipped });
  }

  private peers(): { ws: WebSocket; p: Peer }[] {
    const peers: { ws: WebSocket; p: Peer }[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      if (!this.gone.has(ws)) peers.push({ ws, p: ws.deserializeAttachment() as Peer });
    }
    return peers;
  }

  /** Sockets already let go by `drop` (the runtime may still list them for a moment, and their close event comes later). */
  private readonly gone = new WeakSet<WebSocket>();

  // ---------- cars ----------
  // Who sits where lives on the sockets (`car`), like talk groups; a car's parked place is its decor row. The driver's
  // client moves the car; `at` holds where it is until it halts, so a moving car is not written to the database.

  private riders(id: number, except?: WebSocket): { ws: WebSocket; p: Peer }[] {
    return this.peers().filter((s) => s.ws !== except && s.p.car?.id === id);
  }

  private carState(id: number, except?: WebSocket): CarState {
    const riders = this.riders(id, except);
    const item = this.decorById(id)?.item;
    const seats = Array.from({ length: item ? carSeats(item) : 0 }, (_, seat) => {
      return riders.find((r) => r.p.car!.seat === seat)?.p.sid ?? null;
    });
    const at = riders.find((r) => r.p.car?.at)?.p.car?.at;
    return { id, seats, ...(at ? { at } : {}) };
  }

  private carStates(): CarState[] {
    return [...new Set(this.peers().flatMap(({ p }) => (p.car ? [p.car.id] : [])))].map((id) => this.carState(id));
  }

  private carEnter(ws: WebSocket, me: Peer, id: number, want: number | undefined) {
    // cars are of the house: a piece in an area has its own numbering, so it is never looked up here
    const d = me.area ? undefined : this.decorById(id);
    const count = d ? carSeats(d.item) : 0;
    if (!d || !count) return this.send(ws, { v: 1, t: 'error', code: 'no_decor' });
    const riders = this.riders(id, ws);
    // nobody gets in, out of their seat or into another while the car is moving
    if (riders.some((r) => r.p.car!.at) || me.car?.at) return this.send(ws, { v: 1, t: 'error', code: 'car_moving' });
    if (me.car?.id !== id) {
      const [body] = itemSolids(d.item, d.x, d.y, d.turn ?? 0);
      const dx = body ? Math.max(body.x0 - me.x, 0, me.x - body.x1) : 0;
      const dy = body ? Math.max(body.y0 - me.y, 0, me.y - body.y1) : 0;
      if (Math.hypot(dx, dy) > CAR_REACH_HOUSE) return this.send(ws, { v: 1, t: 'error', code: 'car_far' });
    }
    const taken = new Set(riders.map((r) => r.p.car!.seat));
    const seat = want ?? Array.from({ length: count }, (_, i) => i).find((i) => !taken.has(i));
    if (seat === undefined || seat >= count || taken.has(seat))
      return this.send(ws, { v: 1, t: 'error', code: 'car_full' });
    const left = me.car && me.car.id !== id ? me.car.id : 0;
    me.car = { id, seat };
    const moved = !!left && this.carZoneOff(me, left);
    ws.serializeAttachment(me);
    if (moved) this.carZoneTold(me);
    if (left) this.broadcast({ v: 1, t: 'car.seats', ...this.carState(left) });
    this.broadcast({ v: 1, t: 'car.seats', ...this.carState(id) });
  }

  /**
   * The zone of a car is left with the seat, here and not when the screen says so: a socket that keeps quiet must not go on
   * hearing those still inside. True when the zone changed (the caller tells the others).
   */
  private carZoneOff(p: Peer, id: number): boolean {
    if (carOfZone(p.zone) !== id) return false;
    p.zone = 'yard';
    p.lock = false;
    return true;
  }

  private carZoneTold(p: Peer) {
    this.broadcastState(p);
    this.syncSfu();
  }

  /** Out of the car (also when the socket is closing). A car its driver leaves while moving stays where it got to. */
  private carLeave(ws: WebSocket, me: Peer, closing = false) {
    const car = me.car;
    if (!car) return;
    delete me.car;
    const moved = !closing && this.carZoneOff(me, car.id);
    if (!closing) ws.serializeAttachment(me);
    if (moved) this.carZoneTold(me);
    if (car.at) this.carPark(car.id, car.at);
    this.broadcast({ v: 1, t: 'car.seats', ...this.carState(car.id, ws) });
  }

  private carDrive(ws: WebSocket, me: Peer, m: { x: number; y: number; turn: number; stop?: boolean }) {
    const car = me.car;
    const d = car && this.decorById(car.id);
    if (!car || !d || car.seat !== 0) return this.send(ws, { v: 1, t: 'error', code: 'car_not_driver' });
    const from = car.at ?? { x: d.x, y: d.y, turn: d.turn ?? 0 };
    const to = { x: m.x, y: m.y, turn: m.turn };
    // cars stay out of doors: no built room and no corridor takes one, and one that stands in a room (a room built over
    // it, or a piece placed by hand) is not driven out of it: moving it is a decorator's business
    const layout = this.layout();
    const indoors = (at: typeof to) => {
      const [body] = itemSolids(d.item, at.x, at.y, at.turn);
      return (
        !!body &&
        [...layout.rooms, ...layout.corridors].some(
          (r) =>
            (r.floor ?? 0) === 0 &&
            body.x0 < (r.x + r.w) * TILE &&
            body.x1 > r.x * TILE &&
            body.y0 < (r.y + r.h) * TILE &&
            body.y1 > r.y * TILE,
        )
      );
    };
    if (indoors(from) || indoors(to) || Math.hypot(to.x - from.x, to.y - from.y) > CAR_STEP_MAX)
      // the driver's screen goes back to where the house has the car
      return this.send(ws, { v: 1, t: 'car.at', id: car.id, ...from });
    if (m.stop) delete car.at;
    else car.at = to;
    ws.serializeAttachment(me);
    if (m.stop) {
      this.carPark(car.id, to);
      // the others stop following reports and show the parked piece
      this.broadcast({ v: 1, t: 'car.seats', ...this.carState(car.id) });
    } else this.broadcast({ v: 1, t: 'car.at', id: car.id, ...to }, me.sid);
  }

  private carPark(id: number, at: { x: number; y: number; turn: number }) {
    this.sql.exec(
      'UPDATE decor SET x = ?, y = ?, turn = ? WHERE id = ? AND gone_with IS NULL',
      at.x,
      at.y,
      at.turn,
      id,
    );
    const d = this.decorById(id);
    if (d) this.broadcast({ v: 1, t: 'decor', decor: d });
  }

  /** Cars that are taken out of the house: whoever sat in them is standing again. */
  private carsGone(ids: number[]) {
    const gone = new Set(ids);
    const emptied = new Set<number>();
    for (const { ws, p } of this.peers()) {
      if (!p.car || !gone.has(p.car.id)) continue;
      emptied.add(p.car.id);
      const moved = this.carZoneOff(p, p.car.id);
      delete p.car;
      ws.serializeAttachment(p);
      if (moved) this.carZoneTold(p);
    }
    for (const id of emptied) this.broadcast({ v: 1, t: 'car.seats', id, seats: [] });
  }

  private nextSid(others: PeerInfo[]): number {
    const used = new Set(others.map((p) => p.sid));
    const row = this.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'sid'").toArray()[0];
    let sid = row ? Number(row.v) : 0;
    do sid = (sid % 65_535) + 1;
    while (used.has(sid));
    this.setKv('sid', String(sid));
    return sid;
  }

  async visitGrant(uid: string, code: string, table?: string): Promise<number> {
    if (!this.house() || this.memberRow(uid)?.banned) return 0;
    if (table && !visitTableAllowed(this.tableConfs(), table, uid)) return 0;
    return this.visits.grant(uid, code, table);
  }

  override async fetch(req: Request): Promise<Response> {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
    const house = this.house();
    const uid = req.headers.get('x-tw-uid') ?? '';
    const row = this.memberRow(uid);
    const visit = req.headers.get('x-tw-visit');
    if (visit) {
      if (!house || !uid || row?.banned) return new Response('not allowed', { status: 403 });
      let target: HouseEvent['target'];
      if (visit === 'new') {
        if (!row) return new Response('not a member', { status: 403 });
        const meet = req.headers.get('x-tw-meet');
        const table = req.headers.get('x-tw-table');
        if (
          meet &&
          this.isMeetZone(meet) &&
          (meet !== MEET_ZONE || this.mapVer() === 'v1') &&
          (!this.meetLock(meet) || this.sockets(uid).some((ws) => (ws.deserializeAttachment() as Peer).zone === meet))
        )
          target = { meet };
        else if (table) target = { table };
        if (!target) return new Response('destination unavailable', { status: 403 });
      }
      const result = this.visits.openSocket(uid, req, visit, this.tableConfs(), target);
      // Exclude on accept and after hibernation from every house broadcast and member lookup.
      if (result.status === 101) {
        for (const ws of this.ctx.getWebSockets('visitor')) this.gone.add(ws);
        this.scheduleAlarm();
      }
      return result;
    }
    if (!house || !row || row.banned) return new Response('not a member', { status: 403 });
    // The same person on the same tab again: the older socket is a ghost (it died silently, or the page reconnected
    // before the server noticed), so it goes first and everyone gets its `leave`. Other tabs of the person stay.
    const tabHeader = req.headers.get('x-tw-tab') ?? '';
    const tab = TAB_ID_RE.test(tabHeader) ? tabHeader : undefined;
    if (tab)
      for (const ws of this.sockets(uid)) if ((ws.deserializeAttachment() as Peer).tab === tab) this.drop(ws, 1000);
    // One account, one device, one tab: the same person already inside on another device or another tab either keeps
    // their place (this one is told and leaves) or, when this one asked to take over, is let go first. `by: 'tab'` says
    // it is this same device. A client without a device id is never counted, refused or let go (an old page left open
    // keeps working).
    const devHeader = req.headers.get('x-tw-dev') ?? '';
    const dev = DEVICE_ID_RE.test(devHeader) ? devHeader : undefined;
    if (dev) {
      const elsewhere = this.sockets(uid).flatMap((ws) => {
        const d = (ws.deserializeAttachment() as Peer).dev;
        return d === undefined ? [] : [{ ws, sameDevice: d === dev }];
      });
      if (elsewhere.length && req.headers.get('x-tw-take') !== '1') {
        const refused = new WebSocketPair();
        const [theirs, ours] = [refused[0], refused[1]];
        ours.accept();
        const by = elsewhere.every((e) => e.sameDevice) ? { by: 'tab' as const } : {};
        ours.send(JSON.stringify({ v: 1, t: 'busy', ...by }));
        ours.close(CLOSE_BUSY, 'busy');
        return new Response(null, { status: 101, webSocket: theirs });
      }
      for (const { ws, sameDevice } of elsewhere) {
        this.send(ws, { v: 1, t: 'displaced', ...(sameDevice ? { by: 'tab' as const } : {}) });
        this.drop(ws, CLOSE_DISPLACED, 'displaced');
      }
    }
    // Keep the join synchronous so the capacity check and welcome describe the same set of peers.
    let connected = this.peers();
    if (connected.length >= MAX_PEERS) {
      const seen = connected.map(({ ws, p }) => ({
        ws,
        uid: p.uid,
        seen: Math.max(this.pingedAt(ws) ?? 0, p.seen ?? 0),
      }));
      const extra = givesWay(seen, uid);
      if (!extra) {
        this.count({ full: 1 });
        return new Response('house is full', { status: 503 });
      }
      this.send(extra.ws, { v: 1, t: 'displaced' });
      this.drop(extra.ws, CLOSE_DISPLACED, 'displaced');
      connected = this.peers();
    }
    const origin = req.headers.get('x-tw-origin');
    if (origin && /^https?:\/\/[^/]+$/.test(origin) && origin !== this.kv('origin')) this.setKv('origin', origin);
    // back in the house: what was counted for a push they will now read here
    this.sql.exec('DELETE FROM push_batch WHERE uid = ?', uid);
    this.ctx.waitUntil(this.touch(Date.now(), house));
    const name = safeDecode(req.headers.get('x-tw-name')) || row.name;
    // a person who renamed themselves: the plates read the stored name, so store it now and tell the others
    if (name !== row.name) {
      this.sql.exec('UPDATE members SET name = ? WHERE uid = ?', name, uid);
      this.nameChanged(uid);
    }
    const look = parseLook(req.headers.get('x-tw-look') ?? row.look);
    const others = connected.map(({ p }) => info(p));
    const sid = this.nextSid(others);
    const firstTab = !connected.some(({ p }) => p.uid === uid);
    const joinedAt = Date.now();
    // nobody was connected: whoever a restart dropped out of the locked whisper room may walk back in from now on
    if (!connected.length) this.whisperMoved(joinedAt);
    const dndUntil = this.dndOf(uid, joinedAt);
    const layout = this.layout();
    const peer: Peer = {
      sid,
      uid,
      name,
      look,
      role: row.role,
      ...spawnOf(layout),
      dir: 'down',
      zone: 'yard',
      status: 'free',
      mic: false,
      cam: false,
      share: false,
      sit: false,
      lock: false,
      call: false,
      label: '',
      ring: 112,
      pair: 0,
      pose: '',
      carry: '',
      hold: '',
      sipping: false,
      grabbing: false,
      ...(dndUntil ? { dnd: dndUntil } : {}),
      ...(this.kv(`fight:${uid}`) ? { fon: true } : {}),
      win: Date.now(),
      count: 0,
      rwin: Date.now(),
      rcount: 0,
      lastMove: 0,
      seen: Date.now(),
      ...(tab ? { tab } : {}),
      ...(dev ? { dev } : {}),
      ...(req.headers.get('x-tw-login') ? { login: req.headers.get('x-tw-login')! } : {}),
      ...(req.headers.get('x-tw-bin') === '1' ? { bin: true } : {}),
      ...(req.headers.get('x-tw-batch') === '1' ? { moveBatch: true } : {}),
      ...(this.tracking() ? { ua: joinedAt } : {}),
    };
    if (peer.fon) this.wearBag(peer, this.bagOf(uid));
    // a person who comes back starts standing: their old seat (kept while they were away) is let go
    if (!connected.some(({ p }) => p.uid === uid && p.desk)) this.sql.exec('DELETE FROM desk_sit WHERE uid = ?', uid);
    this.purgeDesks(Date.now());
    // a lock left over with nobody inside (the house restarted under a meeting) opens before anyone sees it
    this.meetLocksCheck(connected);
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server, [`uid:${uid}`, `sid:${sid}`]);
    server.serializeAttachment(peer);
    this.rememberRoute(server, peer);
    recordVisit(this.sql, uid, Date.now());
    if (monitoring(this.env)) {
      this.notePresence(true);
      this.count({ join: 1 });
      if (firstTab)
        personIn(this.sql, uid, joinedAt, /Mobi|Android|iPhone|iPad/i.test(req.headers.get('user-agent') ?? ''));
    }
    this.positions?.set(server, movementOf(peer));
    const calls = this.callsFor(uid);
    this.send(server, {
      v: 1,
      t: 'welcome',
      ...(calls.missed.length ? { calls: calls.missed } : {}),
      ...(speechAvailable(this.env) ? { speech: true as const } : {}),
      ...(monitoring(this.env) ? { quality: true as const, net: true as const } : {}),
      // (the bank finds this house by the same kind of name: without one it cannot tell)
      ...(this.ctx.id.name ? { chips: true as const } : {}),
      ...(peer.bin ? { bin: true as const } : {}),
      ...(peer.dnd ? { dnd: peer.dnd } : {}),
      ...(peer.fon ? { fighter: fighterOf(peer, joinedAt) } : {}),
      sid,
      house,
      role: row.role,
      peers: others,
      chat: this.recentChat(),
      channels: this.visibleChannels(uid),
      dms: this.dmSummaries(uid),
      pins: this.pinsOf('c', 0),
      threads: this.threadsOf(uid),
      act: this.activityOf(uid),
      ...(this.kv(`cn:${uid}`) ? { notify: this.notifyOf(uid) } : {}),
      saved: this.savedOf(uid),
      sched: this.schedOf(uid),
      marks: this.marksOf(uid),
      decor: this.decor(),
      ...this.areaWelcome(Date.now()),
      roleDefs: this.roleDefs(),
      memberRoles: this.memberRoles(),
      journal: this.journal(uid),
      life: viewLife(this.activityState('life'), uid, joinedAt),
      social: viewSocial(this.activityState('social'), uid, joinedAt, voteCounts),
      office: viewOffice(this.activityState('office'), uid, joinedAt, peer.zone),
      memberBadges: this.memberBadges(),
      layout,
      map: this.mapVer(),
      desks: this.deskList(),
      deskNotes: this.deskNotesFor(uid),
      // someone arriving mid-share learns whether the sharer let others draw
      penClosed: connected.filter(({ p }) => p.penOpen === false).map(({ p }) => p.sid),
      penFull: connected.filter(({ p }) => p.penFull === true).map(({ p }) => p.sid),
      notes: this.notes(),
      events: this.events(),
      strokes: this.strokes(),
      tables: this.tablesFor(uid),
      dg: dgView(this.dg(), uid),
      dgStrokes: this.dgStrokes(),
      meet: this.roomView(MEET_ZONE, this.meet(), Date.now()),
      ...(this.meetRoomIds().length ? { meets: this.meetsOf(Date.now()) } : {}),
      groups: this.shownGroups(),
      ...(this.peers().some(({ p }) => p.car) ? { cars: this.carStates() } : {}),
      music: { st: this.music(), now: Date.now() },
      musicWho: this.musicWho(),
    });
    const passes = this.passesOf(uid, Date.now());
    if (passes.length) this.send(server, { v: 1, t: 'room.passes', passes });
    for (const zone of this.meetZones()) {
      const meetPass = this.meetPasses(Date.now(), zone).get(uid);
      if (meetPass) this.send(server, this.zoned({ v: 1, t: 'mt.pass', ms: meetPass - Date.now() }, zone));
    }
    if (peer.fon) this.send(server, { v: 1, t: 'fight.bag', bag: this.bagOf(uid) });
    const pendingBuy = this.kv(`fpend:${uid}`);
    if (pendingBuy) this.ctx.waitUntil(this.settleFightBuy(uid, pendingBuy));
    this.broadcast({ v: 1, t: 'join', peer: info(peer) }, sid);
    this.ringWaiting(server, peer, calls.waiting);
    if (tab) this.scheduleAlarm();
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Private conversations of `uid`: the last message with each person and how many of theirs are unread. */
  private dmSummaries(uid: string): DmSummary[] {
    const rows = this.sql
      .exec<DmRow>(
        `SELECT id, a, b, uid, text, at, parent, also, file FROM dm
         WHERE id IN (SELECT MAX(id) FROM dm WHERE (a = ?1 OR b = ?1) AND ${MAIN} GROUP BY a, b) ORDER BY id DESC`,
        uid,
      )
      .toArray();
    return rows.map((r) => {
      const peer = r.a === uid ? r.b : r.a;
      const unread = this.sql
        .exec<{ n: number; deskId: number | null }>(
          `SELECT COUNT(*) AS n, MIN(CASE WHEN text LIKE '📌 ฝากที่โต๊ะ%' THEN id END) AS deskId
           FROM dm WHERE a = ? AND b = ? AND uid = ? AND ${MAIN}
           AND id > COALESCE((SELECT upto FROM dm_read WHERE uid = ? AND peer = ?), 0)`,
          r.a,
          r.b,
          peer,
          uid,
          peer,
        )
        .one();
      return { peer, last: toDm(r), unread: unread.n, ...(unread.deskId ? { deskId: unread.deskId } : {}) };
    });
  }

  private dmHistory(uid: string, peer: string): DmMsg[] {
    const [a, b] = pairOf(uid, peer);
    return this.sql
      .exec<DmRow>(
        `SELECT id, a, b, uid, text, at, parent, also, file FROM dm WHERE a = ? AND b = ? AND ${MAIN} ORDER BY id DESC LIMIT 60`,
        a,
        b,
      )
      .toArray()
      .reverse()
      .map(toDm)
      .map((m, _i, all) => this.withRx('d', m, all));
  }

  // ---------- history pages, files and links, search ----------
  /** Remember the links in a message, for the files-and-links tab. */
  private saveLinks(kind: 'c' | 'd', id: number, ch: number, a: string, b: string, text: string, at: number) {
    if (!text.includes('http')) return;
    for (const l of extractLinks(text))
      this.sql.exec(
        'INSERT OR IGNORE INTO links(kind, id, url, domain, label, ltype, at, ch, a, b) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        kind,
        id,
        l.url,
        l.domain,
        l.label,
        l.type,
        at,
        ch,
        a,
        b,
      );
  }

  /** What `uid` may look at: the rooms (0 = whole house) and the private chats, narrowed to one conversation if asked. null = not allowed. */
  private scopeFor(
    uid: string,
    t: { ch?: number; dm?: string },
  ): { rooms: number[]; dm: [string, string] | 'mine' | null } | null {
    if (t.dm !== undefined) {
      if (t.dm === uid || !this.memberRow(t.dm)) return null;
      return { rooms: [], dm: pairOf(uid, t.dm) };
    }
    if (t.ch !== undefined) {
      const room = t.ch ? this.channel(t.ch) : undefined;
      if (t.ch && (!room || !this.canRead(room, uid))) return null;
      return { rooms: [t.ch], dm: null };
    }
    return {
      rooms: [0, ...this.visibleChannels(uid).map((c) => c.id)],
      dm: 'mine',
    };
  }

  private dmWhere(
    sc: { dm: [string, string] | 'mine' | null },
    uid: string,
    col = '',
  ): { sql: string; args: string[] } | null {
    if (!sc.dm) return null;
    return sc.dm === 'mine'
      ? { sql: `(${col}a = ? OR ${col}b = ?)`, args: [uid, uid] }
      : { sql: `(${col}a = ? AND ${col}b = ?)`, args: [sc.dm[0], sc.dm[1]] };
  }

  private chatMsgOf(r: ChatRow): ChatMsg {
    const { file, parent, also, ...m } = r;
    const card = this.sql.exec<{ vote: number }>('SELECT vote FROM vote_cards WHERE chat = ?', r.id).toArray()[0];
    const gh =
      r.uid === 'sys:github'
        ? this.sql
            .exec<{ repo: string; card: string }>('SELECT repo, card FROM gh_chat_cards WHERE chat = ?', r.id)
            .toArray()[0]
        : undefined;
    const lv =
      r.uid === 'sys:leave'
        ? this.sql
            .exec<{ id: number; status: LvStatus }>('SELECT id, status FROM lv_reqs WHERE chat = ?', r.id)
            .toArray()[0]
        : undefined;
    return {
      ...m,
      ...(card ? { vote: card.vote } : {}),
      ...(lv ? { lv: { id: lv.id, status: lv.status } } : {}),
      ...(gh ? { gh: { repo: gh.repo, card: JSON.parse(gh.card) as FeedCard } } : {}),
      ...(file ? { file: JSON.parse(file) as SharedFile } : {}),
      ...(parent ? { parent, ...(also ? { also: true } : {}) } : {}),
    };
  }

  /** One page of a conversation: latest, older than `before`, newer than `after`, or the page that holds `around`. */
  private histPage(
    uid: string,
    m: { ch?: number; dm?: string; before?: number; after?: number; around?: number },
  ): Extract<SpaceServerMsg, { t: 'hist' }> | null {
    const sc = this.scopeFor(uid, m);
    if (!sc) return null;
    const isDm = m.dm !== undefined;
    const base = isDm
      ? {
          sel: 'SELECT id, a, b, uid, text, at, parent, also, file FROM dm',
          where: `a = ? AND b = ? AND ${MAIN}`,
          args: pairOf(uid, m.dm!) as (string | number)[],
        }
      : {
          sel: 'SELECT id, uid, name, text, scope, at, file, ch, parent, also FROM chat',
          where: `ch = ? AND scope = 'all' AND ${MAIN}`,
          args: [m.ch ?? 0] as (string | number)[],
        };
    const run = (extra: string, args: (string | number)[], order: 'ASC' | 'DESC', limit: number) => {
      const q = `${base.sel} WHERE ${base.where}${extra} ORDER BY id ${order} LIMIT ${limit}`;
      return isDm
        ? this.sql.exec<DmRow>(q, ...base.args, ...args).toArray()
        : this.sql.exec<ChatRow>(q, ...base.args, ...args).toArray();
    };
    const exists = (extra: string, args: (string | number)[]) => run(extra, args, 'ASC', 1).length > 0;
    let rows: (DmRow | ChatRow)[];
    let mode: 'before' | 'after' | 'around' | 'latest';
    let older: boolean;
    let newer: boolean;
    let found: boolean | undefined;
    if (m.around !== undefined) {
      mode = 'around';
      found = exists(' AND id = ?', [m.around]);
      if (!found) return { v: 1, t: 'hist', ch: m.ch, dm: m.dm, mode, msgs: [], before: false, after: false, found };
      const up = run(' AND id < ?', [m.around], 'DESC', HIST_PAGE / 2 + 1);
      const down = run(' AND id >= ?', [m.around], 'ASC', HIST_PAGE / 2 + 1);
      older = up.length > HIST_PAGE / 2;
      newer = down.length > HIST_PAGE / 2;
      rows = [...up.slice(0, HIST_PAGE / 2).reverse(), ...down.slice(0, HIST_PAGE / 2)];
    } else if (m.before !== undefined) {
      mode = 'before';
      const got = run(' AND id < ?', [m.before], 'DESC', HIST_PAGE + 1);
      older = got.length > HIST_PAGE;
      newer = true;
      rows = got.slice(0, HIST_PAGE).reverse();
    } else if (m.after !== undefined) {
      mode = 'after';
      const got = run(' AND id > ?', [m.after], 'ASC', HIST_PAGE + 1);
      newer = got.length > HIST_PAGE;
      older = true;
      rows = got.slice(0, HIST_PAGE);
    } else {
      mode = 'latest';
      const got = run('', [], 'DESC', HIST_PAGE + 1);
      older = got.length > HIST_PAGE;
      newer = false;
      rows = got.slice(0, HIST_PAGE).reverse();
    }
    const msgs = isDm
      ? (rows as DmRow[]).map(toDm).map((x, _i, all) => this.withRx('d', x, all))
      : (rows as ChatRow[]).map((r) => this.chatMsgOf(r)).map((x, _i, all) => this.withRx('c', x, all));
    return {
      v: 1,
      t: 'hist',
      ch: m.ch,
      dm: m.dm,
      mode,
      msgs,
      before: older,
      after: newer,
      ...(found === undefined ? {} : { found }),
    };
  }

  private quoted(r: {
    id: number;
    uid: string;
    name?: string;
    text: string;
    at: number;
    file?: string | null;
    parent?: number | null;
  }): QuotedMsg {
    const q: QuotedMsg = {
      id: r.id,
      uid: r.uid,
      name: r.name ?? this.memberRow(r.uid)?.name ?? '',
      text: r.text,
      at: r.at,
    };
    if (r.file) q.file = JSON.parse(r.file) as SharedFile;
    if (r.parent) q.parent = r.parent;
    return q;
  }

  /** Files, pictures and links of a conversation, or of everything `uid` can see. */
  private itemsPage(
    uid: string,
    m: Extract<SpaceClientMsg, { t: 'items' }>,
  ): Extract<SpaceServerMsg, { t: 'items' }> | null {
    const sc = this.scopeFor(uid, m);
    if (!sc) return null;
    const { page, counts } = attachmentPage(this.sql, sc.rooms, this.dmWhere(sc, uid, 'l.'), m);
    const items = page.slice(0, ITEM_PAGE).map((r): FileItem => {
      const msg = this.quoted(r);
      if (r.file !== null)
        return { kind: /^(image|video)\//.test(msg.file?.type ?? '') ? 'media' : 'file', ch: r.ch, msg };
      return {
        kind: 'link',
        ...(r.lch >= 0 ? { ch: r.lch } : { with: r.la === uid ? r.lb : r.la }),
        msg,
        link: { url: r.url, domain: r.domain, label: r.label, type: r.ltype as LinkType },
      };
    });
    return {
      v: 1,
      t: 'items',
      req: m.req,
      items,
      more: page.length > ITEM_PAGE,
      ...(counts ? { counts } : {}),
    };
  }

  /** Messages containing `q` anywhere in the history `uid` may see (trigram index; shorter queries scan). */
  private searchHits(
    uid: string,
    m: Extract<SpaceClientMsg, { t: 'search' }>,
  ): Extract<SpaceServerMsg, { t: 'search' }> | null {
    const sc = this.scopeFor(uid, m);
    if (!sc) return null;
    const LIMIT = 50;
    // With private groups a member can see over 100 rooms, beyond SQLite's bind limit.
    const rooms = 'c.ch IN (SELECT value FROM json_each(?))';
    const dw = this.dmWhere(sc, uid, 'd.');
    const fts = [...m.q].length >= 3;
    const phrase = `"${m.q.replace(/"/g, '""')}"`;
    const inChat = contains('c.text', m.q);
    const inDm = contains('d.text', m.q);
    type Row = {
      id: number;
      uid: string;
      name: string;
      text: string;
      at: number;
      file: string | null;
      ch: number;
      parent?: number | null;
    };
    const hits: (SearchHit & { _at: number; _id: number })[] = [];
    if (sc.rooms.length) {
      const sql = fts
        ? `SELECT c.id, c.uid, c.name, c.text, c.at, c.file, c.ch, c.parent FROM chat_fts JOIN chat c ON c.id = chat_fts.rowid WHERE chat_fts MATCH ? AND c.scope = 'all' AND ${rooms} ORDER BY c.id DESC LIMIT ${LIMIT + 1}`
        : `SELECT c.id, c.uid, c.name, c.text, c.at, c.file, c.ch, c.parent FROM chat c WHERE ${inChat.where} AND c.scope = 'all' AND ${rooms} ORDER BY c.id DESC LIMIT ${LIMIT + 1}`;
      for (const r of this.sql.exec<Row>(sql, fts ? phrase : inChat.arg, JSON.stringify(sc.rooms)).toArray())
        hits.push({ ch: r.ch, msg: this.quoted(r), _at: r.at, _id: r.id });
    }
    if (dw) {
      const sql = fts
        ? `SELECT d.id, d.a, d.b, d.uid, d.text, d.at, d.parent FROM dm_fts JOIN dm d ON d.id = dm_fts.rowid WHERE dm_fts MATCH ? AND ${dw.sql} ORDER BY d.id DESC LIMIT ${LIMIT + 1}`
        : `SELECT d.id, d.a, d.b, d.uid, d.text, d.at, d.parent FROM dm d WHERE ${inDm.where} AND ${dw.sql} ORDER BY d.id DESC LIMIT ${LIMIT + 1}`;
      for (const r of this.sql.exec<DmRow>(sql, fts ? phrase : inDm.arg, ...dw.args).toArray())
        hits.push({ with: r.a === uid ? r.b : r.a, msg: this.quoted(r), _at: r.at, _id: r.id });
    }
    hits.sort((x, y) => y._at - x._at || y._id - x._id);
    return {
      v: 1,
      t: 'search',
      req: m.req,
      q: m.q,
      hits: hits.slice(0, LIMIT).map(({ _at, _id, ...h }) => h),
      more: hits.length > LIMIT,
    };
  }

  // ---------- threads, mentions, activity ----------
  /** One message by id, with where it lives (kind 'c': ch 0 = whole house; kind 'd': the pair a < b). */
  private loadMsg(kind: 'c' | 'd', id: number) {
    if (kind === 'c') {
      const r = this.sql
        .exec<ChatRow>('SELECT id, uid, name, text, scope, at, file, ch, parent, also FROM chat WHERE id = ?', id)
        .toArray()[0];
      if (!r) return null;
      return {
        msg: { ...this.quoted(r), ...(r.parent ? { parent: r.parent } : {}) } as QuotedMsg,
        ch: r.ch ?? 0,
        a: '',
        b: '',
        parent: r.parent ?? null,
        scope: r.scope,
      };
    }
    const r = this.sql
      .exec<DmRow>('SELECT id, a, b, uid, text, at, parent, also, file FROM dm WHERE id = ?', id)
      .toArray()[0];
    if (!r) return null;
    return {
      msg: { ...this.quoted(r), ...(r.parent ? { parent: r.parent } : {}) } as QuotedMsg,
      ch: -1,
      a: r.a,
      b: r.b,
      parent: r.parent ?? null,
      scope: 'all',
    };
  }

  /** May `uid` see the conversation of a message? (house chat: everyone; room: its members and staff; private: the two.) */
  private mayView(uid: string, w: { ch: number; a: string; b: string }): boolean {
    if (w.ch === -1) return uid === w.a || uid === w.b;
    if (w.ch === 0) return true;
    const room = this.channel(w.ch);
    return !!room && this.canSee(room, uid);
  }

  /** Count, last time and the latest three repliers of each of these messages (only those that have replies). */
  private threadSums(kind: 'c' | 'd', ids: number[]): Map<number, ThreadSummary> {
    const out = new Map<number, ThreadSummary>();
    if (!ids.length) return out;
    const t = kind === 'c' ? 'chat' : 'dm';
    const rows = inParts(ids, (part, q) =>
      this.sql
        .exec<{ parent: number; n: number; last: number }>(
          `SELECT parent, COUNT(*) AS n, MAX(at) AS last FROM ${t} WHERE parent IN (${q}) GROUP BY parent`,
          ...part,
        )
        .toArray(),
    );
    for (const r of rows) {
      const by = this.sql
        .exec<{ uid: string }>(
          `SELECT uid FROM ${t} WHERE parent = ? GROUP BY uid ORDER BY MAX(id) DESC LIMIT 3`,
          r.parent,
        )
        .toArray()
        .map((x) => x.uid);
      out.set(r.parent, { n: r.n, last: r.last, by });
    }
    return out;
  }

  private follow(uid: string, kind: 'c' | 'd', id: number, how: 'auto' | 'on' | 'off') {
    if (how === 'auto')
      this.sql.exec('INSERT OR IGNORE INTO follows(uid, kind, id, active) VALUES (?, ?, ?, 1)', uid, kind, id);
    else
      this.sql.exec(
        'INSERT OR REPLACE INTO follows(uid, kind, id, active) VALUES (?, ?, ?, ?)',
        uid,
        kind,
        id,
        how === 'on' ? 1 : 0,
      );
  }

  private unreadReplies(uid: string, kind: 'c' | 'd', id: number): number {
    const t = kind === 'c' ? 'chat' : 'dm';
    return this.sql
      .exec<{ n: number }>(
        `SELECT COUNT(*) AS n FROM ${t} WHERE parent = ? AND uid != ? AND id > COALESCE((SELECT upto FROM thread_read WHERE uid = ? AND kind = ? AND id = ?), 0)`,
        id,
        uid,
        uid,
        kind,
        id,
      )
      .one().n;
  }

  private threadsOf(uid: string): ThreadItem[] {
    const items: ThreadItem[] = [];
    for (const f of this.sql
      .exec<{ kind: 'c' | 'd'; id: number }>('SELECT kind, id FROM follows WHERE uid = ? AND active = 1', uid)
      .toArray()) {
      const w = this.loadMsg(f.kind, f.id);
      if (!w || w.parent || w.scope !== 'all' || !this.mayView(uid, w)) continue;
      const th = this.threadSums(f.kind, [f.id]).get(f.id);
      if (!th) continue;
      items.push({
        ...(f.kind === 'c' ? { ch: w.ch } : { with: w.a === uid ? w.b : w.a }),
        parent: w.msg,
        th,
        unread: this.unreadReplies(uid, f.kind, f.id),
      });
    }
    return items.sort((x, y) => y.th.last - x.th.last).slice(0, 50);
  }

  private actItem(
    uid: string,
    r: {
      id: number;
      type: ActItem['type'];
      kind: 'c' | 'd';
      mid: number;
      actor: string;
      emoji: string;
      at: number;
      read: number;
    },
  ): ActItem | null {
    const w = this.loadMsg(r.kind, r.mid);
    if (!w && r.type === 'remind')
      return {
        id: r.id,
        type: r.type,
        msg: { id: 0, uid: '', name: '', text: '', at: 0 },
        actor: '',
        at: r.at,
        read: !!r.read,
        gone: true,
      };
    if (w?.scope !== 'all' || !this.mayView(uid, w)) return null;
    return {
      id: r.id,
      type: r.type,
      ...(r.kind === 'c' ? { ch: w.ch } : { with: w.a === uid ? w.b : w.a }),
      msg: w.msg,
      actor: r.actor,
      ...(r.emoji ? { emoji: r.emoji } : {}),
      at: r.at,
      read: !!r.read,
    };
  }

  private activityOf(uid: string): { items: ActItem[]; unread: number } {
    const items: ActItem[] = [];
    for (const r of this.sql
      .exec<{
        id: number;
        type: ActItem['type'];
        kind: 'c' | 'd';
        mid: number;
        actor: string;
        emoji: string;
        at: number;
        read: number;
      }>(
        'SELECT id, type, kind, mid, actor, emoji, at, read FROM activity WHERE uid = ? ORDER BY id DESC LIMIT ?',
        uid,
        ACTIVITY_SHOWN,
      )
      .toArray()) {
      const it = this.actItem(uid, r);
      if (it) items.push(it);
    }
    return { items, unread: items.filter((i) => !i.read).length };
  }

  private addActivity(
    uid: string,
    type: ActItem['type'],
    kind: 'c' | 'd',
    mid: number,
    actor: string,
    emoji: string,
    at: number,
  ): number {
    const id = this.sql
      .exec<{ id: number }>(
        'INSERT INTO activity(uid, type, kind, mid, actor, emoji, at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id',
        uid,
        type,
        kind,
        mid,
        actor,
        emoji,
        at,
      )
      .one().id;
    // Nobody sees what is older than the feed shows, so it goes now and then: a few hundred rows at a time.
    if (id % 20 === 0)
      this.sql.exec(
        'DELETE FROM activity WHERE id IN (SELECT id FROM activity WHERE uid = ? ORDER BY id DESC LIMIT 500 OFFSET ?)',
        uid,
        ACTIVITY_SHOWN,
      );
    return id;
  }

  /** Tell one person's screens about their activity; `fresh` are the ids that just arrived. */
  private pushActivity(uid: string, fresh: number[] = []) {
    this.tellUser(uid, () => {
      const feed = this.activityOf(uid);
      const news = feed.items.filter((i) => fresh.includes(i.id));
      return { v: 1, t: 'act', ...feed, ...(news.length ? { fresh: news } : {}) };
    });
  }

  private pushThreads(uid: string) {
    this.tellUser(uid, () => ({ v: 1, t: 'threads', items: this.threadsOf(uid) }));
  }

  /**
   * Who a text tags: people named with `<@uid>` (at most 10) and, for `<@all>` in a room, everyone who can read it
   * (told like a mention but not made a follower). The writer and people who cannot read the message are left out.
   */
  private mentionsIn(
    kind: 'c' | 'd',
    p: { uid: string; ch: number; a: string; b: string },
    text: string,
  ): { mentioned: Set<string>; everyone: Set<string>; grouped: Set<string> } {
    const mentioned = new Set<string>();
    const everyone = new Set<string>();
    /** "@ออนไลน์" (`<@here>`) and "@บทบาท" (`<@r_ID>`): told like a mention, not made followers. */
    const grouped = new Set<string>();
    const groupRoles = new Set<string>();
    let expanded = false;
    let hereDone = false;
    if (text.includes('<@'))
      for (const m of text.matchAll(MENTION)) {
        const uid = m[1]!;
        if (uid === 'all') {
          if (kind === 'c' && !expanded) {
            expanded = true;
            for (const r of this.sql.exec<{ uid: string }>(
              'SELECT uid FROM members WHERE banned = 0 AND uid != ?',
              p.uid,
            ))
              if (this.mayView(r.uid, p)) everyone.add(r.uid);
          }
          continue;
        }
        if (kind === 'c' && uid === MENTION_HERE && !hereDone) {
          hereDone = true;
          const online = new Set(this.peers().map(({ p: peer }) => peer.uid));
          for (const u of online)
            if (u !== p.uid && this.memberRow(u)?.banned === 0 && this.mayView(u, p)) grouped.add(u);
          continue;
        }
        const roleId = roleOfMention(uid);
        if (roleId !== undefined) {
          if (kind === 'c' && groupRoles.size < 5 && !groupRoles.has(roleId)) {
            groupRoles.add(roleId);
            if (this.roleDefs().some((r) => r.id === roleId && r.mentionable))
              for (const r of this.sql.exec<{ uid: string; roles: string }>(
                'SELECT uid, roles FROM members WHERE banned = 0 AND uid != ?',
                p.uid,
              ))
                if ((JSON.parse(r.roles || '[]') as string[]).includes(roleId) && this.mayView(r.uid, p))
                  grouped.add(r.uid);
          }
          continue;
        }
        const row = this.memberRow(uid);
        if (uid !== p.uid && row && !row.banned && this.mayView(uid, p)) mentioned.add(uid);
        if (mentioned.size >= 10) break;
      }
    return { mentioned, everyone, grouped };
  }

  /** Whatever follows a new message: mentions, thread follows, the replies in people's feeds and the thread summary. */
  private afterPost(
    kind: 'c' | 'd',
    p: {
      id: number;
      uid: string;
      ch: number;
      a: string;
      b: string;
      parent?: number;
      text: string;
      at: number;
      /** What a push says instead of the text (a picture or a file has no words of its own). */
      said?: string;
    },
    room?: Channel,
  ) {
    const { mentioned, everyone, grouped } = this.mentionsIn(kind, p, p.text);
    const fresh = new Map<string, number[]>();
    /** Who gets told, and why: what a push to someone away says (private messages are pushed by the dm case). */
    const told = new Map<string, ActItem['type']>();
    const add = (uid: string, type: ActItem['type']) => {
      const id = this.addActivity(uid, type, kind, p.id, p.uid, '', p.at);
      fresh.set(uid, [...(fresh.get(uid) ?? []), id]);
      if (!told.has(uid)) told.set(uid, type);
    };
    for (const uid of mentioned) add(uid, 'mention');
    for (const uid of everyone) if (!mentioned.has(uid)) add(uid, 'mention');
    for (const uid of grouped) if (!mentioned.has(uid) && !everyone.has(uid)) add(uid, 'mention');
    const touched = new Set<string>(mentioned);
    const flagged = new Set<string>([...mentioned, ...everyone, ...grouped]);
    if (p.parent) {
      const root = this.loadMsg(kind, p.parent);
      // answering or being mentioned follows (also again after an unfollow); the author of the parent follows unless they opted out
      this.follow(p.uid, kind, p.parent, 'on');
      if (root) this.follow(root.msg.uid, kind, p.parent, 'auto');
      for (const uid of mentioned) this.follow(uid, kind, p.parent, 'on');
      this.sql.exec(
        'INSERT INTO thread_read(uid, kind, id, upto) VALUES (?, ?, ?, ?) ON CONFLICT(uid, kind, id) DO UPDATE SET upto = excluded.upto WHERE upto <> excluded.upto',
        p.uid,
        kind,
        p.parent,
        p.id,
      );
      const followers = this.sql
        .exec<{ uid: string }>(
          'SELECT uid FROM follows WHERE kind = ? AND id = ? AND active = 1 AND uid != ?',
          kind,
          p.parent,
          p.uid,
        )
        .toArray()
        .map((r) => r.uid);
      for (const uid of followers) {
        touched.add(uid);
        if (!flagged.has(uid) && this.mayView(uid, p)) add(uid, 'reply');
      }
      touched.add(p.uid);
      const th = this.threadSums(kind, [p.parent]).get(p.parent);
      this.tellConv({ kind, ch: p.ch === -1 ? 0 : p.ch, a: p.a, b: p.b, room }, (peer) =>
        kind === 'd'
          ? { v: 1, t: 'thr.sum', dm: peer, parent: p.parent!, th }
          : { v: 1, t: 'thr.sum', ch: p.ch, parent: p.parent!, th },
      );
      for (const uid of touched) this.pushThreads(uid);
    }
    for (const [uid, ids] of fresh) this.pushActivity(uid, ids);
    if (kind === 'c') {
      const name = this.memberRow(p.uid)?.name ?? '';
      const text = p.said ?? this.pushPreview(p.text);
      const loud = this.roomLoudness(p.ch, p.at);
      // one batch per thread for replies; a mention outside a thread batches per room and writer
      const key = p.parent ? `t:${p.parent}` : `m:${p.ch}:${p.uid}`;
      // a group chat is told like private messages: every member away hears each message unless they muted it
      if (room?.group)
        for (const uid of room.members) {
          const mode = loud.get(uid);
          if (uid === p.uid || told.has(uid) || mode === 'mute' || mode === 'mentions') continue;
          if (this.memberRow(uid)?.banned === 0) this.pushChat(uid, `g:${p.ch}`, p.uid, `${name}: ${text}`);
        }
      // people who chose "every message" for this room hear the rest of it too (when they are away)
      for (const [uid, mode] of loud)
        if (
          !room?.group &&
          mode === 'all' &&
          uid !== p.uid &&
          !told.has(uid) &&
          this.mayView(uid, p) &&
          this.memberRow(uid)?.banned === 0
        )
          this.pushChat(uid, `m:${p.ch}:${p.uid}`, p.uid, `${name}: ${text}`);
      // a room with no setting of its own is pushed to the people who asked for room messages (the "rooms" kind of push,
      // on unless they turned it off): one notification per room and person per PUSH_GAP_MS, the rest counted
      if (!room?.group && !p.parent && this.pushWanted()) {
        const room = p.ch === 0 ? 'ทั้งบ้าน' : (this.channels().find((c) => c.id === p.ch)?.name ?? 'แชท');
        const line = `ห้อง ${room} · ${name}: ${text}`;
        for (const r of this.sql.exec<{ uid: string }>('SELECT DISTINCT uid FROM push_subs WHERE uid != ?', p.uid)) {
          const uid = r.uid;
          if (told.has(uid) || loud.has(uid) || this.online(uid)) continue;
          if (this.memberRow(uid)?.banned !== 0 || !this.mayView(uid, p)) continue;
          this.pushChat(uid, `r:${p.ch}`, p.uid, line);
        }
      }
      for (const [uid, type] of told) {
        if (loud.get(uid) === 'mute') continue;
        this.pushChat(
          uid,
          p.parent && this.threadsRang(uid, p.parent, p.at) ? `m:${p.ch}:${p.uid}` : key,
          p.uid,
          `${name} ${type === 'mention' ? (mentioned.has(uid) ? 'กล่าวถึงคุณ' : everyone.has(uid) ? 'กล่าวถึงทุกคน' : 'กล่าวถึงกลุ่มของคุณ') : 'ตอบในเธรดที่คุณติดตาม'}: ${text}`,
        );
      }
    }
  }

  /** Have THREAD_PUSHES other threads rung this person in the last window? Then this one does not get a ring of its own. */
  private threadsRang(uid: string, thread: number, now: number): boolean {
    return (
      this.sql
        .exec<{ n: number }>(
          "SELECT COUNT(*) AS n FROM push_batch WHERE uid = ? AND key LIKE 't:%' AND key <> ? AND last > ?",
          uid,
          `t:${thread}`,
          now - PUSH_GAP_MS,
        )
        .one().n >= THREAD_PUSHES
    );
  }

  private pushPreview(text: string): string {
    return previewOf(text, (uid) => {
      const role = roleOfMention(uid);
      return role === undefined ? this.memberRow(uid)?.name : this.roleDefs().find((r) => r.id === role)?.name;
    });
  }

  // ---------- message actions: reactions, pins, saved, unread markers, delete ----------
  /** Add the reactions of one message (read once for the whole list it is in). */
  private rxCache = new WeakMap<object, Map<number, Reactions>>();
  private thCache = new WeakMap<object, Map<number, ThreadSummary>>();
  private editCache = new WeakMap<object, Map<number, number>>();
  private withRx<T extends { id: number; rx?: Reactions; th?: ThreadSummary; edited?: number }>(
    kind: 'c' | 'd',
    m: T,
    all: T[],
  ): T {
    let by = this.rxCache.get(all);
    if (!by) {
      by = new Map();
      if (all.length) {
        // one message's reactions are always read in the same part, so their order holds
        const rows = inParts(
          all.map((x) => x.id),
          (part, q) =>
            this.sql
              .exec<{ id: number; emoji: string; uid: string }>(
                `SELECT id, emoji, uid FROM reactions WHERE kind = ? AND id IN (${q}) ORDER BY at, rowid`,
                kind,
                ...part,
              )
              .toArray(),
        );
        for (const r of rows) {
          const rx = by.get(r.id) ?? {};
          rx[r.emoji] = [...(rx[r.emoji] ?? []), r.uid];
          by.set(r.id, rx);
        }
      }
      this.rxCache.set(all, by);
    }
    let th = this.thCache.get(all);
    if (!th) {
      th = this.threadSums(
        kind,
        all.map((x) => x.id),
      );
      this.thCache.set(all, th);
    }
    let ed = this.editCache.get(all);
    if (!ed) {
      ed = new Map();
      if (all.length)
        for (const r of inParts(
          all.map((x) => x.id),
          (part, q) =>
            this.sql
              .exec<{ id: number; at: number }>(
                `SELECT id, at FROM msg_edit WHERE kind = ? AND id IN (${q})`,
                kind,
                ...part,
              )
              .toArray(),
        ))
          ed.set(r.id, r.at);
      this.editCache.set(all, ed);
    }
    const rx = by.get(m.id);
    const sum = th.get(m.id);
    const edited = ed.get(m.id);
    return rx || sum || edited
      ? { ...m, ...(rx ? { rx } : {}), ...(sum ? { th: sum } : {}), ...(edited ? { edited } : {}) }
      : m;
  }

  private rxOf(kind: 'c' | 'd', id: number): Reactions {
    const rx: Reactions = {};
    for (const r of this.sql
      .exec<{ emoji: string; uid: string }>(
        'SELECT emoji, uid FROM reactions WHERE kind = ? AND id = ? ORDER BY at, rowid',
        kind,
        id,
      )
      .toArray())
      rx[r.emoji] = [...(rx[r.emoji] ?? []), r.uid];
    return rx;
  }

  /** Forget reactions, pins and saved copies of messages that are gone. */
  private dropMeta(kind: 'c' | 'd', ids: number[]) {
    for (let i = 0; i < ids.length; i += 50) {
      const part = ids.slice(i, i + 50);
      const q = part.map(() => '?').join(',');
      for (const t of ['reactions', 'pins', 'saved', 'links', 'msg_edit'])
        this.sql.exec(`DELETE FROM ${t} WHERE kind = ? AND id IN (${q})`, kind, ...part);
    }
  }

  /** The writer changes the text: the index and links follow, new tags are told once, removed tags are withdrawn. */
  private editMessage(
    me: Peer,
    f: { kind: 'c' | 'd'; ch: number; a: string; b: string; msg: QuotedMsg; room?: Channel },
    text: string,
    now: number,
  ) {
    const tbl = f.kind === 'c' ? 'chat' : 'dm';
    const where = { uid: me.uid, ch: f.kind === 'c' ? f.ch : -1, a: f.a, b: f.b };
    const before = this.mentionsIn(f.kind, where, f.msg.text);
    const after = this.mentionsIn(f.kind, where, text);
    const had = new Set([...before.mentioned, ...before.everyone, ...before.grouped]);
    const has = new Set([...after.mentioned, ...after.everyone, ...after.grouped]);
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(`UPDATE ${tbl} SET text = ? WHERE id = ?`, text, f.msg.id);
      this.sql.exec('INSERT OR REPLACE INTO msg_edit(kind, id, at) VALUES (?, ?, ?)', f.kind, f.msg.id, now);
      this.sql.exec('DELETE FROM links WHERE kind = ? AND id = ?', f.kind, f.msg.id);
      this.saveLinks(f.kind, f.msg.id, where.ch, f.a, f.b, text, f.msg.at);
      this.unsayMessage(f);
    });
    // a tag that was added tells that person once; a tag that was taken away withdraws the unread notice
    const name = this.memberRow(me.uid)?.name ?? '';
    for (const uid of has) {
      if (had.has(uid)) continue;
      const id = this.addActivity(uid, 'mention', f.kind, f.msg.id, me.uid, '', now);
      this.pushActivity(uid, [id]);
      if (f.kind === 'c') {
        const key = f.msg.parent ? `t:${f.msg.parent}` : `m:${f.ch}:${me.uid}`;
        const said = after.mentioned.has(uid) ? 'กล่าวถึงคุณ' : after.everyone.has(uid) ? 'กล่าวถึงทุกคน' : 'กล่าวถึงกลุ่มของคุณ';
        if (this.roomLoudness(f.ch, now).get(uid) !== 'mute')
          this.pushChat(uid, key, me.uid, `${name} ${said}: ${this.pushPreview(text)}`);
      }
    }
    for (const uid of had) {
      if (has.has(uid)) continue;
      const gone = this.sql.exec(
        "DELETE FROM activity WHERE uid = ? AND type = 'mention' AND kind = ? AND mid = ? AND read = 0",
        uid,
        f.kind,
        f.msg.id,
      );
      if (gone.rowsWritten) this.pushActivity(uid);
    }
    this.tellConv(f, (peer) =>
      f.kind === 'd'
        ? { v: 1, t: 'msg.edited', dm: peer, id: f.msg.id, text, edited: now }
        : { v: 1, t: 'msg.edited', ch: f.ch, id: f.msg.id, text, edited: now },
    );
  }

  // ---------- messages written now, posted later ----------
  private schedOf(uid: string): SchedItem[] {
    return this.sql
      .exec<{ id: number; ch: number; peer: string; text: string; at: number }>(
        'SELECT id, ch, peer, text, at FROM chat_sched WHERE uid = ? ORDER BY at, id',
        uid,
      )
      .toArray()
      .map((r) => ({ id: r.id, ...(r.peer ? { dm: r.peer } : { ch: r.ch }), text: r.text, at: r.at }));
  }

  private tellSched(uid: string) {
    this.tellUser(uid, () => ({ v: 1, t: 'sched', items: this.schedOf(uid) }));
  }

  /** Can `uid` post here now? The room must exist and be theirs to see; the other person must still be in the house. */
  private schedTargetOk(uid: string, ch: number, peer: string): boolean {
    if (peer) {
      const to = this.memberRow(peer);
      return peer !== uid && !!to && !to.banned;
    }
    if (!ch) return true;
    const room = this.channel(ch);
    return !!room && this.canSee(room, uid);
  }

  private schedAction(
    ws: WebSocket,
    me: Peer,
    m: Extract<SpaceClientMsg, { t: 'sched.add' | 'sched.edit' | 'sched.cancel' }>,
    now: number,
  ) {
    const fail = (code: string) => this.send(ws, { v: 1, t: 'error', code });
    const badTime = (at: number) => at < now + 1000 || at > now + SCHED_MAX_AHEAD_MS;
    if (m.t === 'sched.add') {
      const peer = m.dm ?? '';
      const ch = peer ? -1 : (m.ch ?? 0);
      if (!this.schedTargetOk(me.uid, ch, peer)) return fail(peer ? 'no_member' : 'not_allowed');
      if (badTime(m.at)) return fail('sched_time');
      if (
        this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM chat_sched WHERE uid = ?', me.uid).one().n >=
        SCHED_MAX_PENDING
      )
        return fail('sched_full');
      this.sql.exec(
        'INSERT INTO chat_sched(uid, ch, peer, text, at) VALUES (?, ?, ?, ?, ?)',
        me.uid,
        ch,
        peer,
        m.text,
        m.at,
      );
      this.tellSched(me.uid);
      return this.scheduleAlarm();
    }
    const row = this.sql
      .exec<{ id: number }>('SELECT id FROM chat_sched WHERE id = ? AND uid = ?', m.id, me.uid)
      .toArray()[0];
    if (!row) return fail('no_message');
    if (m.t === 'sched.cancel') this.sql.exec('DELETE FROM chat_sched WHERE id = ?', m.id);
    else {
      if (m.at !== undefined && badTime(m.at)) return fail('sched_time');
      if (m.text !== undefined) this.sql.exec('UPDATE chat_sched SET text = ? WHERE id = ?', m.text, m.id);
      if (m.at !== undefined) this.sql.exec('UPDATE chat_sched SET at = ? WHERE id = ?', m.at, m.id);
    }
    this.tellSched(me.uid);
    this.scheduleAlarm();
  }

  /** The alarm: post what is due as its writer, if they and the place are still there; otherwise let it go. */
  private fireScheduled(now: number) {
    const due = this.sql
      .exec<{ id: number; uid: string; ch: number; peer: string; text: string }>(
        'SELECT id, uid, ch, peer, text FROM chat_sched WHERE at <= ? ORDER BY at, id LIMIT 50',
        now,
      )
      .toArray();
    const touched = new Set<string>();
    for (const r of due) {
      this.sql.exec('DELETE FROM chat_sched WHERE id = ?', r.id);
      touched.add(r.uid);
      const who = this.memberRow(r.uid);
      if (!who || who.banned || !this.schedTargetOk(r.uid, r.ch, r.peer)) continue;
      const me = { uid: r.uid, name: who.name };
      if (r.peer) this.postDm(me, { to: r.peer, text: r.text }, now);
      else this.postChat(me, { text: r.text, ch: r.ch }, now);
    }
    for (const uid of touched) this.tellSched(uid);
  }

  /** Post a message to the whole-house chat or a room as `me`. Returns an error code, or nothing when it was posted. */
  private postChat(
    me: { uid: string; name: string },
    m: { text: string; ch?: number; parent?: number; also?: boolean },
    now: number,
    ws?: WebSocket,
  ): string | undefined {
    const room = m.ch ? this.channel(m.ch) : undefined;
    if (m.ch && (!room || !this.canSee(room, me.uid))) return 'not_allowed';
    const ch = room?.id ?? 0;
    // a reply must answer a message of this very room that is not itself a reply
    if (m.parent) {
      const par = this.loadMsg('c', m.parent);
      if (!par || par.ch !== ch || par.parent || par.scope !== 'all') return 'no_message';
    }
    const scope = 'all';
    const row = this.sql
      .exec<{ id: number }>(
        'INSERT INTO chat(uid, name, text, scope, at, ch, parent, also) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
        me.uid,
        me.name,
        m.text,
        scope,
        now,
        ch,
        m.parent ?? null,
        m.parent && m.also ? 1 : 0,
      )
      .one();
    this.saveLinks('c', row.id, ch, '', '', m.text, now);
    if (ws && !room && this.chatDay.get(ws) !== houseDay(now)) {
      this.markDay(me.uid, 'active', now);
      this.count({ post: 1 });
      this.chatDay.set(ws, houseDay(now));
    }
    const msg: ChatMsg = { id: row.id, uid: me.uid, name: me.name, text: m.text, scope, at: now };
    if (room) msg.ch = room.id;
    if (m.parent) Object.assign(msg, { parent: m.parent, ...(m.also ? { also: true } : {}) });
    const out: SpaceServerMsg = { v: 1, t: 'chat', msg };
    this.tellChannel(room, out);
    this.afterPost('c', { id: row.id, uid: me.uid, ch, a: '', b: '', parent: m.parent, text: m.text, at: now }, room);
  }

  /** Post a private message from `me` to `m.to`. Returns an error code, or nothing when it was posted. */
  private postDm(
    me: { uid: string; name: string },
    m: { to: string; text: string; parent?: number; also?: boolean },
    now: number,
  ): string | undefined {
    const to = this.memberRow(m.to);
    if (m.to === me.uid || !to || to.banned) return 'no_member';
    const [a, b] = pairOf(me.uid, m.to);
    if (m.parent) {
      const par = this.loadMsg('d', m.parent);
      if (!par || par.a !== a || par.b !== b || par.parent) return 'no_message';
    }
    const row = this.sql
      .exec<{ id: number }>(
        'INSERT INTO dm(a, b, uid, text, at, parent, also) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id',
        a,
        b,
        me.uid,
        m.text,
        now,
        m.parent ?? null,
        m.parent && m.also ? 1 : 0,
      )
      .one();
    this.saveLinks('d', row.id, -1, a, b, m.text, now);
    const msg: DmMsg = { id: row.id, uid: me.uid, to: m.to, text: m.text, at: now };
    if (m.parent) Object.assign(msg, { parent: m.parent, ...(m.also ? { also: true } : {}) });
    this.afterPost('d', { id: row.id, uid: me.uid, ch: -1, a, b, parent: m.parent, text: m.text, at: now });
    if (!this.dmMuted(m.to, me.uid, now))
      this.pushChat(m.to, `d:${me.uid}`, me.uid, `${me.name} ส่งข้อความส่วนตัว: ${this.pushPreview(m.text)}`);
    // only the two people, on every device they have open
    const out: SpaceServerMsg = { v: 1, t: 'dm', msg };
    const text = JSON.stringify(out);
    for (const uid of [me.uid, m.to]) for (const other of this.sockets(uid)) this.sendRaw(other, text);
  }

  /** Pass a message to the people who hear its writer right now (and echo it to them), without storing anything. */
  private nearChat(me: Peer, text: string, now: number) {
    // only my map; within an area it goes by distance, as out in the open
    const open = (p: Peer): Peer => (me.area ? { ...p, zone: 'yard' } : p);
    const everyone = this.peers()
      .filter(({ p }) => p.area === me.area)
      .map(({ ws, p }) => ({ ws, p: open(p) }));
    const audience = planAudience(open(me), everyone, this.audiencePlan);
    const to = new Set<string>();
    for (let i = 0; i < everyone.length; i++)
      if (audience[i] && everyone[i]!.p.uid !== me.uid) to.add(everyone[i]!.p.uid);
    // not stored, so no row id: a negative one from the clock, unlike any stored (positive) id
    const id = -(now * 1000 + (this.nearSeq++ % 1000));
    const msg: ChatMsg = { id, uid: me.uid, name: me.name, text, scope: 'near', at: now, to: [...to] };
    const out = JSON.stringify({ v: 1, t: 'chat', msg } satisfies SpaceServerMsg);
    for (let i = 0; i < everyone.length; i++) if (audience[i]) this.sendRaw(everyone[i]!.ws, out);
  }

  /** The message a client named, if it exists and `uid` may see it; chat messages must be in the shared history. */
  private findMsg(uid: string, t: { ch?: number; dm?: string; id: number }) {
    if (t.dm !== undefined) {
      const [a, b] = pairOf(uid, t.dm);
      if (a === b || !this.memberRow(t.dm)) return null;
      const r = this.sql
        .exec<DmRow>('SELECT id, a, b, uid, text, at, parent FROM dm WHERE id = ? AND a = ? AND b = ?', t.id, a, b)
        .toArray()[0];
      if (!r) return null;
      const msg: QuotedMsg = { id: r.id, uid: r.uid, name: this.memberRow(r.uid)?.name ?? '', text: r.text, at: r.at };
      if (r.parent) msg.parent = r.parent;
      return { kind: 'd' as const, ch: 0, a, b, msg, room: undefined };
    }
    const ch = t.ch ?? 0;
    const room = ch ? this.channel(ch) : undefined;
    if (ch && (!room || !this.canSee(room, uid))) return null;
    const r = this.sql
      .exec<ChatRow>(
        "SELECT id, uid, name, text, scope, at, file, ch, parent FROM chat WHERE id = ? AND ch = ? AND scope = 'all'",
        t.id,
        ch,
      )
      .toArray()[0];
    if (!r) return null;
    const msg: QuotedMsg = { id: r.id, uid: r.uid, name: r.name, text: r.text, at: r.at };
    if (r.file) msg.file = JSON.parse(r.file) as SharedFile;
    if (r.parent) msg.parent = r.parent;
    return { kind: 'c' as const, ch, a: '', b: '', msg, room };
  }

  /** A channel update is the same on every screen. Permissions are read afresh for each update, once per user. */
  private tellChannel(room: Channel | undefined, msg: SpaceServerMsg, previous?: Channel) {
    if (!room) return this.broadcast(msg);
    const text = JSON.stringify(msg);
    const access = new Map<string, boolean>();
    const gone = previous ? JSON.stringify({ v: 1, t: 'ch.gone', id: room.id } satisfies SpaceServerMsg) : undefined;
    for (const ws of this.ctx.getWebSockets()) {
      if (this.gone.has(ws)) continue;
      const { uid } = this.routeOf(ws);
      if (!access.has(uid)) access.set(uid, this.canSee(room, uid));
      if (access.get(uid)) this.sendRaw(ws, text);
      else if (gone && previous?.members.includes(uid)) this.sendRaw(ws, gone);
    }
  }

  /** Send to everyone who may see a conversation; `build` gets the other person's uid for a private one. */
  private tellConv(
    f: { kind: 'c' | 'd'; ch: number; a: string; b: string; room?: Channel },
    build: (peer?: string) => SpaceServerMsg,
  ) {
    if (f.kind === 'c') return this.tellChannel(f.room, build());
    this.tellUser(f.a, () => build(f.b));
    this.tellUser(f.b, () => build(f.a));
  }

  private pinsOf(kind: 'c' | 'd', ch: number, a = '', b = ''): Pin[] {
    const rows =
      kind === 'c'
        ? this.sql
            .exec<ChatRow & { by: string; pat: number }>(
              `SELECT c.id, c.uid, c.name, c.text, c.scope, c.at, c.file, p.by, p.at AS pat FROM pins p JOIN chat c ON c.id = p.id
               WHERE p.kind = 'c' AND c.ch = ? ORDER BY p.at DESC`,
              ch,
            )
            .toArray()
        : this.sql
            .exec<ChatRow & { by: string; pat: number }>(
              `SELECT d.id, d.uid, '' AS name, d.text, 'all' AS scope, d.at, NULL AS file, p.by, p.at AS pat FROM pins p JOIN dm d ON d.id = p.id
               WHERE p.kind = 'd' AND d.a = ? AND d.b = ? ORDER BY p.at DESC`,
              a,
              b,
            )
            .toArray();
    return rows.map((r) => {
      const msg: QuotedMsg = {
        id: r.id,
        uid: r.uid,
        name: kind === 'd' ? (this.memberRow(r.uid)?.name ?? '') : r.name,
        text: r.text,
        at: r.at,
      };
      if (r.file) msg.file = JSON.parse(r.file) as SharedFile;
      return { msg, by: r.by, at: r.pat };
    });
  }

  private savedOf(uid: string): SavedItem[] {
    const items: SavedItem[] = [];
    for (const r of this.sql
      .exec<ChatRow & { sat: number }>(
        `SELECT c.id, c.uid, c.name, c.text, c.scope, c.at, c.file, c.ch, s.at AS sat FROM saved s JOIN chat c ON c.id = s.id
         WHERE s.uid = ? AND s.kind = 'c'`,
        uid,
      )
      .toArray()) {
      const room = r.ch ? this.channel(r.ch) : undefined;
      if (r.ch && (!room || !this.canSee(room, uid))) continue;
      const msg: QuotedMsg = { id: r.id, uid: r.uid, name: r.name, text: r.text, at: r.at };
      if (r.file) msg.file = JSON.parse(r.file) as SharedFile;
      items.push({ msg, ch: r.ch ?? 0, at: r.sat });
    }
    for (const r of this.sql
      .exec<DmRow & { sat: number }>(
        `SELECT d.id, d.a, d.b, d.uid, d.text, d.at, s.at AS sat FROM saved s JOIN dm d ON d.id = s.id
         WHERE s.uid = ? AND s.kind = 'd' AND (d.a = ?1 OR d.b = ?1)`,
        uid,
      )
      .toArray())
      items.push({
        msg: { id: r.id, uid: r.uid, name: this.memberRow(r.uid)?.name ?? '', text: r.text, at: r.at },
        with: r.a === uid ? r.b : r.a,
        at: r.sat,
      });
    return items.sort((x, y) => y.at - x.at).slice(0, MAX_SAVED);
  }

  // ---------- "เตือนฉันทีหลัง" ----------
  private remindersOf(uid: string): Reminder[] {
    return this.sql
      .exec<{ id: number; kind: 'c' | 'd'; mid: number; at: number }>(
        'SELECT id, kind, mid, at FROM chat_remind WHERE uid = ? ORDER BY at, id',
        uid,
      )
      .toArray()
      .map((r) => {
        const w = this.loadMsg(r.kind, r.mid);
        if (w?.scope !== 'all' || !this.mayView(uid, w)) return { id: r.id, at: r.at };
        return {
          id: r.id,
          at: r.at,
          msg: w.msg,
          ...(r.kind === 'c' ? { ch: w.ch } : { with: w.a === uid ? w.b : w.a }),
        };
      });
  }

  private pushReminders(uid: string) {
    this.tellUser(uid, () => ({ v: 1, t: 'reminds', items: this.remindersOf(uid) }));
  }

  /** Due reminders become a line in the person's activity and, while they are away, a push. Access is read now. */
  private fireReminders(now: number) {
    const due = this.sql
      .exec<{ id: number; uid: string; kind: 'c' | 'd'; mid: number }>(
        'SELECT id, uid, kind, mid FROM chat_remind WHERE at <= ? ORDER BY at LIMIT 50',
        now,
      )
      .toArray();
    for (const r of due) {
      this.sql.exec('DELETE FROM chat_remind WHERE id = ?', r.id);
      const member = this.memberRow(r.uid);
      if (!member || member.banned) continue;
      const w = this.loadMsg(r.kind, r.mid);
      // a room or private chat they can no longer read says nothing at all
      if (w && (w.scope !== 'all' || !this.mayView(r.uid, w))) {
        this.pushReminders(r.uid);
        continue;
      }
      const actor = w?.msg.uid ?? '';
      const id = this.addActivity(r.uid, 'remind', r.kind, r.mid, actor, '', now);
      this.pushActivity(r.uid, [id]);
      this.pushReminders(r.uid);
      const line = w
        ? `เตือน: ข้อความจาก ${this.memberRow(actor)?.name ?? w.msg.name}: ${this.pushPreview(w.msg.text)}`
        : 'เตือน: ข้อความถูกลบแล้ว';
      this.queuePush([r.uid], actor, this.pushPayload(`m:remind:${r.mid}`, line), PUSH_TTL_CHAT_S);
    }
  }

  private marksOf(uid: string): UnreadMark[] {
    const out: UnreadMark[] = [];
    for (const r of this.sql
      .exec<{ conv: string; id: number }>('SELECT conv, id FROM marks WHERE uid = ?', uid)
      .toArray()) {
      if (r.conv.startsWith('c:')) {
        const ch = Number(r.conv.slice(2));
        const room = ch ? this.channel(ch) : undefined;
        if (ch && (!room || !this.canSee(room, uid))) continue;
        const n = this.sql
          .exec<{ n: number }>("SELECT COUNT(*) AS n FROM chat WHERE ch = ? AND scope = 'all' AND id >= ?", ch, r.id)
          .one().n;
        out.push({ ch, id: r.id, n });
      } else {
        const peer = r.conv.slice(2);
        const [a, b] = pairOf(uid, peer);
        const n = this.sql
          .exec<{ n: number }>('SELECT COUNT(*) AS n FROM dm WHERE a = ? AND b = ? AND id >= ?', a, b, r.id)
          .one().n;
        out.push({ with: peer, id: r.id, n });
      }
    }
    return out;
  }

  /** Tell all of one person's screens something that is theirs alone. */
  /** Read the feed only if the user is online, and encode it once for all of their tabs. */
  private tellUser(uid: string, message: () => SpaceServerMsg) {
    let text: string | undefined;
    for (const ws of this.sockets(uid)) {
      text ??= JSON.stringify(message());
      this.sendRaw(ws, text);
    }
  }

  private sendPins(f: NonNullable<ReturnType<SpaceDO['findMsg']>>) {
    const pins = this.pinsOf(f.kind, f.ch, f.a, f.b);
    this.tellConv(f, (peer) =>
      f.kind === 'd' ? { v: 1, t: 'pins', dm: peer, pins } : { v: 1, t: 'pins', ch: f.ch, pins },
    );
  }

  private threadAction(
    ws: WebSocket,
    me: Peer,
    m: Extract<SpaceClientMsg, { t: 'thr' | 'thr.follow' | 'thr.read' | 'act.read' }>,
  ) {
    if (m.t === 'act.read') {
      this.sql.exec('UPDATE activity SET read = 1 WHERE uid = ?', me.uid);
      return this.pushActivity(me.uid);
    }
    const kind: 'c' | 'd' = m.dm !== undefined ? 'd' : 'c';
    const f = this.findMsg(me.uid, { ch: m.ch, dm: m.dm, id: m.parent });
    if (!f) return this.send(ws, { v: 1, t: 'error', code: 'no_message' });
    // a reply names its thread: use the parent
    let rootId = f.msg.id;
    const w = this.loadMsg(kind, rootId);
    if (w?.parent) rootId = w.parent;
    const conv = { ch: f.ch, dm: kind === 'd' ? (f.a === me.uid ? f.b : f.a) : undefined };
    if (m.t === 'thr.follow') {
      this.follow(me.uid, kind, rootId, m.on ? 'on' : 'off');
      return this.pushThreads(me.uid);
    }
    const t = kind === 'c' ? 'chat' : 'dm';
    const last = this.sql
      .exec<{ id: number | null }>(`SELECT MAX(id) AS id FROM ${t} WHERE parent = ?`, rootId)
      .one().id;
    if (last)
      this.sql.exec(
        'INSERT INTO thread_read(uid, kind, id, upto) VALUES (?, ?, ?, ?) ON CONFLICT(uid, kind, id) DO UPDATE SET upto = excluded.upto WHERE upto <> excluded.upto',
        me.uid,
        kind,
        rootId,
        last,
      );
    if (m.t === 'thr.read') return this.pushThreads(me.uid);
    const rows =
      kind === 'c'
        ? this.sql
            .exec<ChatRow>(
              'SELECT id, uid, name, text, scope, at, file, ch, parent, also FROM chat WHERE parent = ? ORDER BY id LIMIT 500',
              rootId,
            )
            .toArray()
            .map((r) => this.chatMsgOf(r))
        : this.sql
            .exec<DmRow>(
              'SELECT id, a, b, uid, text, at, parent, also, file FROM dm WHERE parent = ? ORDER BY id LIMIT 500',
              rootId,
            )
            .toArray()
            .map(toDm);
    const rootRow = this.rootOf(kind, rootId);
    const all = [...(rootRow ? [rootRow] : []), ...rows] as (ChatMsg | DmMsg)[];
    const dec = all.map((x) => this.withRx(kind, x, all));
    this.send(ws, {
      v: 1,
      t: 'thr',
      ...(conv.dm !== undefined ? { dm: conv.dm } : { ch: conv.ch }),
      parent: rootId,
      root: rootRow ? (dec[0] as ChatMsg | DmMsg) : null,
      msgs: rootRow ? dec.slice(1) : dec,
      th: this.threadSums(kind, [rootId]).get(rootId),
    });
    this.pushThreads(me.uid);
  }

  private rootOf(kind: 'c' | 'd', id: number): ChatMsg | DmMsg | null {
    if (kind === 'c') {
      const r = this.sql
        .exec<ChatRow>('SELECT id, uid, name, text, scope, at, file, ch, parent, also FROM chat WHERE id = ?', id)
        .toArray()[0];
      return r ? this.chatMsgOf(r) : null;
    }
    const r = this.sql
      .exec<DmRow>('SELECT id, a, b, uid, text, at, parent, also, file FROM dm WHERE id = ?', id)
      .toArray()[0];
    return r ? toDm(r) : null;
  }

  private messageAction(
    ws: WebSocket,
    me: Peer,
    m: Extract<SpaceClientMsg, { t: `msg.${string}` }>,
    staff: boolean,
    now: number,
  ) {
    const fail = (code: string) => this.send(ws, { v: 1, t: 'error', code });
    if (m.t === 'msg.read') {
      const conv = m.dm !== undefined ? `d:${m.dm}` : `c:${m.ch ?? 0}`;
      this.sql.exec('DELETE FROM marks WHERE uid = ? AND conv = ?', me.uid, conv);
      return this.tellUser(me.uid, () => ({ v: 1, t: 'marks', marks: this.marksOf(me.uid) }));
    }
    const f = this.findMsg(me.uid, m);
    if (!f) return fail('no_message');
    const key: [string, number] = [f.kind, f.msg.id];
    const rxMsg = (peer?: string): SpaceServerMsg =>
      f.kind === 'd'
        ? { v: 1, t: 'msg.rx', dm: peer, id: f.msg.id, rx: this.rxOf(...(key as ['d', number])) }
        : { v: 1, t: 'msg.rx', ch: f.ch, id: f.msg.id, rx: this.rxOf(...(key as ['c', number])) };
    switch (m.t) {
      case 'msg.rx': {
        if (m.on) {
          const have = this.rxOf(f.kind, f.msg.id);
          if (!have[m.emoji] && Object.keys(have).length >= MAX_REACTIONS) return fail('too_many_reactions');
          this.sql.exec(
            'INSERT OR IGNORE INTO reactions(kind, id, emoji, uid, at) VALUES (?, ?, ?, ?, ?)',
            f.kind,
            f.msg.id,
            m.emoji,
            me.uid,
            now,
          );
          // the author sees it in their activity feed (once per person and emoji)
          if (f.msg.uid !== me.uid && this.mayView(f.msg.uid, { ch: f.kind === 'c' ? f.ch : -1, a: f.a, b: f.b })) {
            const seen = this.sql
              .exec<{ n: number }>(
                "SELECT COUNT(*) AS n FROM activity WHERE uid = ? AND type = 'rx' AND kind = ? AND mid = ? AND actor = ? AND emoji = ?",
                f.msg.uid,
                f.kind,
                f.msg.id,
                me.uid,
                m.emoji,
              )
              .one().n;
            if (!seen)
              this.pushActivity(f.msg.uid, [this.addActivity(f.msg.uid, 'rx', f.kind, f.msg.id, me.uid, m.emoji, now)]);
          }
        } else {
          this.sql.exec(
            'DELETE FROM reactions WHERE kind = ? AND id = ? AND emoji = ? AND uid = ?',
            f.kind,
            f.msg.id,
            m.emoji,
            me.uid,
          );
        }
        return this.tellConv(f, rxMsg);
      }
      case 'msg.pin': {
        if (m.on) {
          if (this.pinsOf(f.kind, f.ch, f.a, f.b).length >= MAX_PINS) return fail('too_many_pins');
          this.sql.exec(
            'INSERT OR IGNORE INTO pins(kind, id, by, at) VALUES (?, ?, ?, ?)',
            f.kind,
            f.msg.id,
            me.uid,
            now,
          );
        } else {
          const pin = this.sql
            .exec<{ by: string }>('SELECT by FROM pins WHERE kind = ? AND id = ?', f.kind, f.msg.id)
            .toArray()[0];
          if (!pin) return;
          // in a room only the person who pinned it or the staff may unpin; in a private chat either of the two
          if (f.kind === 'c' && pin.by !== me.uid && !staff) return fail('not_allowed');
          this.sql.exec('DELETE FROM pins WHERE kind = ? AND id = ?', f.kind, f.msg.id);
        }
        return this.sendPins(f);
      }
      case 'msg.save': {
        if (m.on) {
          const n = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM saved WHERE uid = ?', me.uid).one().n;
          if (n >= MAX_SAVED) return fail('too_many_saved');
          this.sql.exec(
            'INSERT OR IGNORE INTO saved(uid, kind, id, at) VALUES (?, ?, ?, ?)',
            me.uid,
            f.kind,
            f.msg.id,
            now,
          );
        } else {
          this.sql.exec('DELETE FROM saved WHERE uid = ? AND kind = ? AND id = ?', me.uid, f.kind, f.msg.id);
        }
        return this.tellUser(me.uid, () => ({ v: 1, t: 'saved', items: this.savedOf(me.uid) }));
      }
      case 'msg.remind': {
        if (m.at <= now || m.at > now + REMIND_MAX_AHEAD_MS) return fail('bad_remind_time');
        // asking again about the same message moves its time, so it does not count twice
        const others = this.sql
          .exec<{ n: number }>(
            'SELECT COUNT(*) AS n FROM chat_remind WHERE uid = ? AND NOT (kind = ? AND mid = ?)',
            me.uid,
            ...key,
          )
          .one().n;
        if (others >= REMIND_MAX_PENDING) return fail('too_many_reminds');
        this.sql.exec(
          'INSERT INTO chat_remind(uid, kind, mid, at) VALUES (?, ?, ?, ?) ON CONFLICT(uid, kind, mid) DO UPDATE SET at = excluded.at',
          me.uid,
          ...key,
          m.at,
        );
        this.scheduleAlarm();
        return this.pushReminders(me.uid);
      }
      case 'msg.unread': {
        const conv = f.kind === 'd' ? `d:${f.a === me.uid ? f.b : f.a}` : `c:${f.ch}`;
        this.sql.exec('INSERT OR REPLACE INTO marks(uid, conv, id) VALUES (?, ?, ?)', me.uid, conv, f.msg.id);
        return this.tellUser(me.uid, () => ({ v: 1, t: 'marks', marks: this.marksOf(me.uid) }));
      }
      case 'msg.edit': {
        if (m.t !== 'msg.edit') return;
        // only the writer, and never a file announcement, a vote card or a desk note
        if (f.msg.uid !== me.uid) return fail('not_allowed');
        const isFile =
          f.kind === 'c'
            ? this.sql
                .exec('SELECT 1 FROM chat WHERE id = ? AND (file IS NOT NULL OR fid IS NOT NULL)', f.msg.id)
                .toArray().length > 0 ||
              this.sql.exec('SELECT 1 FROM vote_cards WHERE chat = ?', f.msg.id).toArray().length > 0
            : this.sql.exec('SELECT 1 FROM dm WHERE id = ? AND fid IS NOT NULL', f.msg.id).toArray().length > 0 ||
              f.msg.text.startsWith('📌 ฝากที่โต๊ะ');
        if (isFile) return fail('not_allowed');
        if (m.text === f.msg.text) return;
        return this.editMessage(me, f, m.text, now);
      }
      case 'msg.del': {
        // your own message; staff may remove anyone's in the house chat and rooms, never in a private chat
        if (f.msg.uid !== me.uid && !(f.kind === 'c' && staff)) return fail('not_allowed');
        const savers = this.sql
          .exec<{ uid: string }>('SELECT uid FROM saved WHERE kind = ? AND id = ?', f.kind, f.msg.id)
          .toArray()
          .map((r) => r.uid);
        const pinned = this.pinsOf(f.kind, f.ch, f.a, f.b).some((p) => p.msg.id === f.msg.id);
        const tbl = f.kind === 'c' ? 'chat' : 'dm';
        const dmFiles =
          f.kind === 'd'
            ? this.sql
                .exec<{ fid: string }>(
                  'SELECT fid FROM dm WHERE (id = ?1 OR parent = ?1) AND fid IS NOT NULL',
                  f.msg.id,
                )
                .toArray()
                .map((r) => r.fid)
            : [];
        this.ctx.storage.transactionSync(() => {
          // a deleted message takes its thread with it
          const kids = this.sql
            .exec<{ id: number; uid: string }>(`SELECT id, uid FROM ${tbl} WHERE parent = ?`, f.msg.id)
            .toArray();
          this.dropMeta(f.kind, [f.msg.id, ...kids.map((r) => r.id)]);
          this.sql.exec(`DELETE FROM ${tbl} WHERE parent = ?`, f.msg.id);
          this.sql.exec(`DELETE FROM ${tbl} WHERE id = ?`, f.msg.id);
          this.sql.exec('DELETE FROM follows WHERE kind = ? AND id = ?', f.kind, f.msg.id);
          this.unsayMessage(
            f,
            kids.map((r) => r.uid),
          );
          // written in the same step as the rows, so the files cannot be forgotten if the purge below fails
          if (dmFiles.length) this.setKv('dmpurge', JSON.stringify([...this.pendingPurge(), ...dmFiles]));
        });
        if (f.msg.parent) {
          const th = this.threadSums(f.kind, [f.msg.parent]).get(f.msg.parent);
          const parent = f.msg.parent;
          this.tellConv(f, (peer) =>
            f.kind === 'd'
              ? { v: 1, t: 'thr.sum', dm: peer, parent, th }
              : { v: 1, t: 'thr.sum', ch: f.ch, parent, th },
          );
        }
        this.tellConv(f, (peer) =>
          f.kind === 'd'
            ? { v: 1, t: 'msg.gone', dm: peer, id: f.msg.id }
            : { v: 1, t: 'msg.gone', ch: f.ch, id: f.msg.id },
        );
        if (pinned) this.sendPins(f);
        // the files of a private message (and of its thread) go with it
        if (dmFiles.length) this.ctx.waitUntil(this.drainPurge());
        for (const u of savers) this.tellUser(u, () => ({ v: 1, t: 'saved', items: this.savedOf(u) }));
        return;
      }
    }
  }

  private recentChat(): ChatMsg[] {
    return this.sql
      .exec<ChatRow>(
        `SELECT id, uid, name, text, scope, at, file, parent, also FROM chat WHERE scope = 'all' AND ch = 0 AND ${MAIN} ORDER BY id DESC LIMIT 60`,
      )
      .toArray()
      .reverse()
      .map((r) => this.chatMsgOf(r))
      .map((m, _i, all) => this.withRx('c', m, all));
  }

  private notes(): Note[] {
    return this.sql
      .exec<NoteRow>(`SELECT ${NOTE_COLUMNS} FROM notes ORDER BY pinned DESC, id DESC LIMIT ?`, KEEP_NOTES + NOTE_PINS)
      .toArray()
      .map((r) => this.noteOut(r));
  }

  /** A note with its hearts and its number of comments. */
  private noteOut(r: NoteRow): Note {
    const hearts = this.sql
      .exec<{ uid: string }>('SELECT uid FROM note_hearts WHERE note = ? ORDER BY uid', r.id)
      .toArray()
      .map((h) => h.uid);
    const comments = this.sql
      .exec<{ n: number }>('SELECT COUNT(*) AS n FROM note_comments WHERE note = ? AND gone = 0', r.id)
      .one().n;
    return { ...toNote(r), ...(hearts.length ? { hearts } : {}), ...(comments ? { comments } : {}) };
  }

  /** Hearts and comments of notes that no longer exist go too. */
  private tidyNoteSocial() {
    this.sql.exec('DELETE FROM note_hearts WHERE note NOT IN (SELECT id FROM notes)');
    // pictures of the comments that go with a note are dropped unless something else still uses them
    const pics = this.sql
      .exec<{ id: string; uid: string }>(
        "SELECT pic AS id, uid FROM note_comments WHERE note NOT IN (SELECT id FROM notes) AND pic <> '' AND uid <> ''",
      )
      .toArray();
    this.sql.exec('DELETE FROM note_comments WHERE note NOT IN (SELECT id FROM notes)');
    if (pics.length) this.ctx.waitUntil(this.dropUnusedPictures(pics, this.votePics(this.activityState('social'))));
  }

  /** A person forgets themselves: hearts go; comments with replies under them stay as "deleted", the rest go. */
  private eraseNoteSocial(uid: string) {
    this.sql.exec('DELETE FROM note_hearts WHERE uid = ?', uid);
    this.sql.exec(
      "UPDATE note_comments SET gone = 1, uid = '', name = '', text = '', pic = '' WHERE uid = ? AND id IN (SELECT reply FROM note_comments WHERE reply <> 0)",
      uid,
    );
    this.sql.exec('DELETE FROM note_comments WHERE uid = ?', uid);
    this.sql.exec(
      'DELETE FROM note_comments WHERE gone = 1 AND id NOT IN (SELECT reply FROM note_comments WHERE reply <> 0)',
    );
  }

  private commentOf(id: number): CommentRow | undefined {
    return this.sql
      .exec<CommentRow>('SELECT id, note, uid, name, text, at, reply, gone, pic FROM note_comments WHERE id = ?', id)
      .toArray()[0];
  }

  private noteHeart(ws: WebSocket, me: Peer, m: Extract<SpaceClientMsg, { t: 'note.heart' }>) {
    const r = this.sql.exec<NoteRow>(`SELECT ${NOTE_COLUMNS} FROM notes WHERE id = ?`, m.id).toArray()[0];
    if (!r) return this.send(ws, { v: 1, t: 'error', code: 'no_note' });
    if (m.on) this.sql.exec('INSERT OR IGNORE INTO note_hearts(note, uid) VALUES (?, ?)', m.id, me.uid);
    else this.sql.exec('DELETE FROM note_hearts WHERE note = ? AND uid = ?', m.id, me.uid);
    this.broadcast({ v: 1, t: 'note', note: this.noteOut(r) });
  }

  private noteComments(ws: WebSocket, id: number) {
    const items = this.sql
      .exec<CommentRow>(
        'SELECT id, note, uid, name, text, at, reply, gone, pic FROM note_comments WHERE note = ? ORDER BY id LIMIT ?',
        id,
        NOTE_COMMENTS_MAX,
      )
      .toArray()
      .map(toComment);
    this.send(ws, { v: 1, t: 'note.thread', id, items });
  }

  private addNoteComment(ws: WebSocket, me: Peer, m: Extract<SpaceClientMsg, { t: 'note.comment.add' }>, now: number) {
    const note = this.sql.exec<NoteRow>(`SELECT ${NOTE_COLUMNS} FROM notes WHERE id = ?`, m.id).toArray()[0];
    if (!note) return this.send(ws, { v: 1, t: 'error', code: 'no_note' });
    // one level of replies: answering a reply answers the comment it hangs under
    let reply = 0;
    let parent: CommentRow | undefined;
    if (m.replyTo) {
      const target = this.commentOf(m.replyTo);
      if (!target || target.note !== m.id) return this.send(ws, { v: 1, t: 'error', code: 'no_comment' });
      reply = target.reply || target.id;
      parent = target.reply ? this.commentOf(target.reply) : target;
    }
    const count = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM note_comments WHERE note = ?', m.id).one().n;
    if (count >= NOTE_COMMENTS_MAX) return this.send(ws, { v: 1, t: 'error', code: 'comments_full' });
    // a sliding window kept in memory, so deleting comments does not win the quota back
    const sent = (this.commentSends.get(me.uid) ?? []).filter((t) => t > now - 60_000);
    // after a restart the window is empty: the stored comments still count, so only deleting plus a restart gets quota back
    const stored = this.sql
      .exec<{ n: number }>('SELECT COUNT(*) AS n FROM note_comments WHERE uid = ? AND at > ?', me.uid, now - 60_000)
      .one().n;
    if (Math.max(sent.length, stored) >= NOTE_COMMENTS_PER_MINUTE)
      return this.send(ws, { v: 1, t: 'error', code: 'rate_limited' });
    this.commentSends.set(me.uid, [...sent, now]);
    const row = this.sql
      .exec<CommentRow>(
        'INSERT INTO note_comments(note, uid, name, text, at, reply, pic) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id, note, uid, name, text, at, reply, gone, pic',
        m.id,
        me.uid,
        me.name,
        m.text ?? '',
        now,
        reply,
        m.pic ?? '',
      )
      .one();
    this.markDay(me.uid, 'notes', now);
    this.broadcast({ v: 1, t: 'note.comment', c: toComment(row) });
    this.broadcast({ v: 1, t: 'note', note: this.noteOut(note) });
    // the writer of the note hears about a comment; the writer of a comment hears about replies (once each)
    const told = new Set<string>([me.uid]);
    const tell = (uid: string | undefined, kind: 'comment' | 'reply') => {
      if (!uid || told.has(uid)) return;
      const member = this.memberRow(uid);
      if (!member || member.banned) return;
      told.add(uid);
      this.tellUser(uid, () => ({ v: 1, t: 'note.notice', kind, note: m.id, name: me.name, uid: me.uid }));
    };
    if (parent && !parent.gone) tell(parent.uid, 'reply');
    tell(note.uid, 'comment');
    // away: a phone notification, one per note (counted when more come); the reply goes first, then the note's writer
    const said = previewOf(m.text ?? '', () => undefined) || 'แนบรูป';
    const pushed = new Set<string>([me.uid]);
    const ping = (uid: string | undefined, line: string) => {
      if (!uid || pushed.has(uid)) return;
      pushed.add(uid);
      const member = this.memberRow(uid);
      if (!member || member.banned) return;
      this.pushChat(uid, `n:${m.id}`, me.uid, `${me.name} ${line}: ${said}`);
    };
    if (parent && !parent.gone) ping(parent.uid, 'ตอบกลับความคิดเห็นของคุณ');
    ping(note.uid, 'แสดงความคิดเห็นในโน้ตของคุณ');
  }

  private delNoteComment(ws: WebSocket, me: Peer, id: number) {
    const c = this.commentOf(id);
    if (!c) return this.send(ws, { v: 1, t: 'error', code: 'no_comment' });
    const note = this.sql.exec<{ uid: string }>('SELECT uid FROM notes WHERE id = ?', c.note).toArray()[0];
    if (c.uid !== me.uid && note?.uid !== me.uid && !this.can(me.uid, 'board'))
      return this.send(ws, { v: 1, t: 'error', code: 'not_allowed' });
    const replies = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM note_comments WHERE reply = ?', id).one().n;
    this.unsay(`n:${c.note}`, c.uid);
    if (replies > 0) {
      this.sql.exec("UPDATE note_comments SET gone = 1, uid = '', name = '', text = '', pic = '' WHERE id = ?", id);
      this.broadcast({ v: 1, t: 'note.comment.del', note: c.note, id, gone: true });
    } else {
      this.sql.exec('DELETE FROM note_comments WHERE id = ?', id);
      this.broadcast({ v: 1, t: 'note.comment.del', note: c.note, id });
      // a deleted comment kept only for its replies goes when the last one is gone
      if (c.reply) {
        const parent = this.commentOf(c.reply);
        const left = this.sql
          .exec<{ n: number }>('SELECT COUNT(*) AS n FROM note_comments WHERE reply = ?', c.reply)
          .one().n;
        if (parent?.gone && left === 0) {
          this.sql.exec('DELETE FROM note_comments WHERE id = ?', c.reply);
          this.broadcast({ v: 1, t: 'note.comment.del', note: c.note, id: c.reply });
        }
      }
    }
    if (c.pic)
      this.ctx.waitUntil(
        this.dropUnusedPictures([{ id: c.pic, uid: c.uid }], this.votePics(this.activityState('social'))),
      );
    const n = this.sql.exec<NoteRow>(`SELECT ${NOTE_COLUMNS} FROM notes WHERE id = ?`, c.note).toArray()[0];
    if (n) this.broadcast({ v: 1, t: 'note', note: this.noteOut(n) });
  }

  private removedNotes(notes: NoteRow[]) {
    this.tidyNoteSocial();
    const pictures = notes.flatMap((row) => (toNote(row).pics ?? []).map((id) => ({ id, uid: row.uid })));
    if (pictures.length)
      this.ctx.waitUntil(this.dropUnusedPictures(pictures, this.votePics(this.activityState('social'))));
    for (const { id } of notes) this.broadcast({ v: 1, t: 'note.del', id });
  }

  /** A new board note. The pictures were already checked to be this person's own. */
  private addNote(me: Peer, m: Extract<SpaceClientMsg, { t: 'note.add' }>, now: number) {
    const pics = [...new Set(m.pics ?? [])];
    const note = toNote(
      this.sql
        .exec<NoteRow>(
          `INSERT INTO notes(uid, name, text, color, at, pics) VALUES (?, ?, ?, ?, ?, ?) RETURNING ${NOTE_COLUMNS}`,
          me.uid,
          me.name,
          m.text ?? '',
          m.color,
          now,
          pics.length ? JSON.stringify(pics) : '',
        )
        .one(),
    );
    // Keep the newest 60 extant notes plus older pins. Deleted notes leave gaps in the sequence.
    const old = this.sql
      .exec<NoteRow>(
        `DELETE FROM notes WHERE pinned = 0 AND id < (SELECT id FROM notes ORDER BY id DESC LIMIT 1 OFFSET ?)
         RETURNING ${NOTE_COLUMNS}`,
        KEEP_NOTES - 1,
      )
      .toArray();
    if (old.length) this.removedNotes(old);
    this.count({ notes: 1 });
    this.markDay(me.uid, 'notes', now);
    this.broadcast({ v: 1, t: 'note', note });
  }

  private events(): HouseEvent[] {
    const now = Date.now();
    // what is still to come is taken first: events that are over never push a plan off the list
    return this.sql
      .exec<EventRow>(
        `SELECT ${EVENT_COLUMNS} FROM events WHERE at >= ? ORDER BY at < ?, at LIMIT ?`,
        now - 6 * 3_600_000,
        now,
        MAX_EVENTS,
      )
      .toArray()
      .sort((a, b) => a.at - b.at)
      .map(readEvent);
  }

  private event(id: number): HouseEvent | null {
    const r = this.sql.exec<EventRow>(`SELECT ${EVENT_COLUMNS} FROM events WHERE id = ?`, id).toArray()[0];
    return r ? readEvent(r) : null;
  }

  // ---------- เพลงในบ้าน ----------
  private music(): MusicState {
    const raw = this.kv('music');
    return raw ? (JSON.parse(raw) as MusicState) : emptyMusic();
  }

  /** Who listens: the people (uids) with a socket that switched listening on; `except` is a socket on its way out. */
  private musicWho(except?: WebSocket): string[] {
    return [
      ...new Set(
        this.peers()
          .filter(({ ws, p }) => p.listen && ws !== except)
          .map(({ p }) => p.uid),
      ),
    ];
  }

  private musicCtx(now: number): MusicCtx {
    return { now, listening: this.musicWho().length > 0, rng: cryptoRng(), remaining: remainingTracks };
  }

  private musicCommit(before: MusicState, after: MusicState, now: number, skip?: number) {
    if (after === before) return;
    this.setKv('music', JSON.stringify(after));
    this.broadcast({ v: 1, t: 'music', st: after, now, ...(skip ? { skip } : {}) });
    this.scheduleAlarm();
    this.musicAutoCheck(after);
  }

  /** What "add similar songs" remembers: the channel of the latest song, the songs played lately, today's tries. */
  private musicAutoMemory(): { seed: string; recent: string[] } {
    const raw = this.kv('musicauto');
    try {
      const m = raw ? (JSON.parse(raw) as { seed?: unknown; recent?: unknown }) : {};
      return {
        seed: typeof m.seed === 'string' ? m.seed : '',
        recent: Array.isArray(m.recent) ? m.recent.filter((x): x is string => typeof x === 'string') : [],
      };
    } catch {
      return { seed: '', recent: [] };
    }
  }

  /** The song clock ran past the song's known length and nobody said it ended: go on to the next song. */
  private musicOverrun(now: number) {
    const st = this.music();
    const at = musicOverrunAt(st, this.musicWho().length > 0);
    if (at === null || now < at) return;
    this.musicCommit(st, musicNext(st, this.musicCtx(now)), now);
  }

  /**
   * An end or "cannot play" report from somebody who began listening a moment ago, while others have listened longer, is
   * not believed: their player was started where the house clock stands, which may be past the end of the song (or
   * their browser alone cannot play it). Those who listen longer report a real end or a real fault themselves.
   */
  private musicNewcomerReport(me: Peer, now: number): boolean {
    if (me.listenAt === undefined || now - me.listenAt >= MUSIC_NEWCOMER_MS) return false;
    return this.peers().some(
      ({ p }) => p.listen && p.uid !== me.uid && (p.listenAt === undefined || now - p.listenAt >= MUSIC_NEWCOMER_MS),
    );
  }

  private musicAutoBusy = false;
  /** Who sent the music message being handled (the one whose action may run the queue out), or '' for no one. */
  private musicBy = '';

  /**
   * "Add similar songs" is on: remember which channel the latest song came from (the queue is emptied when it runs
   * out, so this is the only place it can be learned), and when nothing is left to play ask for more.
   */
  private musicAutoCheck(st: MusicState) {
    if (!st.auto) return;
    const last = st.queue.at(-1);
    if (last) {
      const mem = this.musicAutoMemory();
      const recent = [...new Set([...mem.recent, ...st.queue.map((t) => t.vid)])].slice(-MUSIC_AUTO_RECENT);
      const seed = last.channel || mem.seed;
      if (seed !== mem.seed || recent.length !== mem.recent.length)
        this.setKv('musicauto', JSON.stringify({ seed, recent }));
    }
    // only somebody's own action counts (not a socket closing): the search is charged to them
    if (!musicWantsMore(st) || this.musicAutoBusy || !this.musicBy) return;
    this.musicAutoBusy = true;
    const by = this.musicBy;
    this.ctx.waitUntil(
      this.musicRefill(by)
        .catch(() => console.error(JSON.stringify({ msg: 'music auto failed' })))
        .finally(() => {
          this.musicAutoBusy = false;
        }),
    );
  }

  /**
   * Search YouTube for the channel of the latest song and queue the first few results nobody played lately. A search
   * counts against the house's own share of the day (the directory counts it like a person's) and the site's.
   */
  private async musicRefill(by: string) {
    const house = this.house();
    const { seed, recent } = this.musicAutoMemory();
    if (!house || !seed || !searchEnabled(this.env)) return;
    const dir = directory(this.env);
    if (!(await dir.enabled('musicSearch')) || !(await dir.musicAutoSearch(house.id, by))) return;
    const found = await searchVideos(this.env, seed);
    if (found === DOWN) return;
    const st = this.music();
    if (!musicWantsMore(st)) return;
    const seen = new Set([...recent, ...st.queue.map((t) => t.vid)]);
    const fresh = found.filter((v) => !seen.has(v.vid)).slice(0, MUSIC_AUTO_BATCH);
    if (fresh.length === 0) return;
    const at = Date.now();
    const r = musicAddMany(
      st,
      fresh.map((v) => ({ ...v, uid: MUSIC_AUTO_UID, name: MUSIC_AUTO_NAME })),
      this.musicCtx(at),
    );
    this.musicCommit(st, r.state, at);
  }

  /** The song clock runs: somebody listens and the house wants the music playing. */
  private musicRunning(): boolean {
    const st = this.music();
    return st.cur !== null && st.playing && this.musicWho().length > 0;
  }

  /**
   * While the clock runs, save where the song is every MUSIC_SAVE_MS. A deploy or restart drops the sockets without
   * their close handlers, so the house never sees the last listener leave; without this the next listener would
   * restart the song from where the clock was last rebased (often its start). Nothing is sent: the position the
   * screens work out from the old (pos, at) is the same.
   */
  private musicCheckpoint(now: number) {
    if (!this.musicRunning()) return;
    const st = this.music();
    if (now - st.at < MUSIC_SAVE_MS / 2) return;
    this.setKv('music', JSON.stringify(musicRebase(st, now, true)));
  }

  /**
   * A socket switched listening on or off, or `gone` (a listening peer) is leaving. When the house goes from nobody to
   * somebody listening, or back, the song clock is rebased so a song never plays on unheard.
   */
  private musicListeners(ws: WebSocket, now: number, change: { on: boolean } | { gone: Peer }) {
    const gone = 'gone' in change ? change.gone : undefined;
    // the leaving socket may or may not still be listed: count it as listening before, never after
    const before = new Set(this.musicWho());
    if (gone?.listen) before.add(gone.uid);
    if ('on' in change) {
      const p = ws.deserializeAttachment() as Peer;
      if (change.on && !p.listen) p.listenAt = now;
      if (!change.on) delete p.listenAt;
      p.listen = change.on;
      ws.serializeAttachment(p);
    }
    const after = this.musicWho(gone ? ws : undefined);
    const st = this.music();
    if (before.size > 0 !== after.length > 0) this.musicCommit(st, musicRebase(st, now, before.size > 0), now);
    if (before.size !== after.length || after.some((u) => !before.has(u)))
      this.broadcast({ v: 1, t: 'music.who', uids: after });
    this.scheduleAlarm();
  }

  private musicMessage(ws: WebSocket, me: Peer, m: MusicMsg, now: number) {
    if (m.t === 'music.listen') return this.musicListeners(ws, now, { on: m.on });
    this.musicBy = me.uid;
    try {
      this.musicDo(ws, me, m, now);
    } finally {
      this.musicBy = '';
    }
  }

  private musicDo(ws: WebSocket, me: Peer, m: Exclude<MusicMsg, { t: 'music.listen' }>, now: number) {
    const st = this.music();
    const ctx = this.musicCtx(now);
    switch (m.t) {
      case 'music.add': {
        const track: Omit<MusicTrack, 'id'> = {
          vid: m.vid,
          title: m.title,
          channel: m.channel,
          uid: me.uid,
          name: me.name,
          ...(m.dur ? { dur: m.dur } : {}),
        };
        const r = musicAdd(st, track, ctx);
        if (!r.ok) return this.send(ws, { v: 1, t: 'error', code: r.code });
        this.musicCommit(st, r.state, now);
        this.count({ music: 1 });
        return this.markDay(me.uid, 'music', now);
      }
      case 'music.addMany': {
        const r = musicAddMany(
          st,
          m.songs.map((s) => ({
            vid: s.vid,
            title: s.title,
            channel: s.channel,
            uid: me.uid,
            name: me.name,
            ...(s.dur ? { dur: s.dur } : {}),
          })),
          ctx,
        );
        if (r.added === 0) return this.send(ws, { v: 1, t: 'error', code: 'music_full' });
        this.musicCommit(st, r.state, now);
        this.count({ music: r.added });
        return this.markDay(me.uid, 'music', now);
      }
      case 'music.auto':
        return this.musicCommit(st, musicAuto(st, m.on), now);
      case 'music.rm':
        return this.musicCommit(st, musicRemove(st, m.id, ctx), now);
      case 'music.move':
        return this.musicCommit(st, musicMove(st, m.id, m.onto), now);
      case 'music.play':
        return this.musicCommit(st, musicSetPlaying(st, m.on, ctx), now);
      // next, previous and seek name the song the person saw: if it changed meanwhile (someone else pressed next, or
      // the song ended), the press is late and does nothing
      case 'music.next':
        if (m.id !== undefined && m.id !== st.cur) return;
        return this.musicCommit(st, musicNext(st, ctx), now);
      case 'music.prev':
        if (m.id !== undefined && m.id !== st.cur) return;
        return this.musicCommit(st, musicPrev(st, ctx), now);
      case 'music.seek':
        if (m.id !== undefined && m.id !== st.cur) return;
        return this.musicCommit(st, musicSeek(st, m.ms, ctx), now);
      case 'music.shuffle':
        return this.musicCommit(st, musicShuffle(st, m.on), now);
      case 'music.repeat':
        return this.musicCommit(st, musicRepeat(st, m.on), now);
      case 'music.ended':
        if (this.musicNewcomerReport(me, now)) return;
        return this.musicCommit(st, musicEnded(st, m.id, ctx), now);
      case 'music.bad': {
        if (this.musicNewcomerReport(me, now)) return;
        const after = musicBad(st, m.id, ctx);
        return this.musicCommit(st, after, now, after === st ? undefined : m.id);
      }
      case 'music.dur':
        return this.musicCommit(st, musicDur(st, m.id, m.dur), now);
    }
  }

  private strokes(): Stroke[] {
    return this.sql
      .exec<{ data: string }>('SELECT data FROM strokes ORDER BY id')
      .toArray()
      .map((r) => JSON.parse(r.data) as Stroke);
  }

  private readonly audiencePlan = new Uint8Array(MAX_PEERS);

  /**
   * What each person may still send as lines that stay (by uid) and as eraser paths (`erase:` uid). The house stores no
   * ink; this bounds what it relays.
   */
  private readonly stayBudget = new Map<string, { left: number; at: number }>();

  private spendStay(key: string, points: number, now: number) {
    const full = (b: { left: number; at: number }) =>
      Math.min(PEN_STAY_POINTS, b.left + ((now - b.at) / 1000) * STAY_REFILL);
    // forget those who are full again, so the map does not grow with everyone who ever drew
    if (this.stayBudget.size >= MAX_PEERS)
      for (const [id, b] of this.stayBudget) if (full(b) >= PEN_STAY_POINTS) this.stayBudget.delete(id);
    const b = this.stayBudget.get(key);
    const left = b ? full(b) : PEN_STAY_POINTS;
    if (left < points) return false;
    this.stayBudget.set(key, { left: left - points, at: now });
    return true;
  }

  /**
   * Relay a pen batch (from the JSON or the binary form: both are validated before they get here) to the audience of the
   * share. Strokes are not stored; viewers may draw only while the sharer allows it. Clients that said they understand
   * binary get a binary frame, the others JSON. A line that stays goes to everyone as JSON: the binary frame cannot say so.
   * False when the drawer is over their allowance of lines that stay.
   */
  private penStroke(me: Peer, m: (PenFrame & { stay?: boolean }) | Uint8Array) {
    // The validated binary relay already contains the server's sid, then the share target.
    const at = m instanceof Uint8Array ? (m[3]! << 8) | m[4]! : m.at;
    const everyone = this.peers();
    const sharer = everyone.find(({ p }) => p.sid === at)?.p;
    if (!sharer?.share) return true;
    if (me.sid !== sharer.sid && (sharer.penOpen === false || !seesShare(me, sharer))) return true;
    const stay = !(m instanceof Uint8Array) && !!m.stay;
    if (stay && !this.spendStay(me.uid, (m as PenFrame).c.length / 2, Date.now())) return false;
    let text: string | undefined;
    let bin: Uint8Array | undefined;
    const audience = planAudience(sharer, everyone, this.audiencePlan, me.sid);
    for (let i = 0; i < everyone.length; i++) {
      if (!audience[i]) continue;
      const { ws: other, p } = everyone[i]!;
      if (p.bin && !stay) {
        bin ??= m instanceof Uint8Array ? m : encodePenRelay(me.sid, m);
        this.sendRaw(other, bin);
      } else {
        // Expand points only for an eligible legacy viewer.
        text ??= penJSON(me.sid, m);
        this.sendRaw(other, text);
      }
    }
    return true;
  }

  private readonly memberLimiter = new MemberLimiter();
  private readonly lookups = MemberLimiter.lookups();
  private readonly commentSends = new Map<string, number[]>();
  /** When each person's new events were announced (in memory, like the comments above). */
  private readonly eventNews = new Map<string, number[]>();

  private acceptMessage(ws: WebSocket, me: Peer, media: boolean, now: number, signal = false) {
    if (!acceptFrame(me, media, now, signal ? SIGNAL_PER_SECOND : undefined)) return false;
    me.seen = now;
    ws.serializeAttachment(me);
    return media || this.memberLimiter.accept(me.uid, now);
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (this.visits.sockets.has(ws)) return this.visits.message(ws, message);
    if (this.gone.has(ws)) return;
    const me = ws.deserializeAttachment() as Peer;
    const now = Date.now();
    if (typeof message !== 'string') {
      // pen frames count in the pen/signalling bucket, chosen here from the opcode (there is no text to be fooled by)
      const op = new Uint8Array(message)[0];
      if (op === OP_PEN) {
        if (!this.acceptMessage(ws, me, true, now)) return this.send(ws, { v: 1, t: 'error', code: 'rate_limited' });
        const pen = forwardPen(me.sid, message);
        if (!pen) return this.send(ws, { v: 1, t: 'error', code: 'bad_message' });
        // a binary frame never asks for a line that stays, so it has no allowance to run out of
        this.penStroke(me, pen);
        return;
      }
      // throw and emote: the ordinary (chat/state) bucket, like their JSON forms
      if (op === OP_THROW || op === OP_EMOTE) {
        if (!this.acceptMessage(ws, me, false, now)) return this.send(ws, { v: 1, t: 'error', code: 'rate_limited' });
        if (op === OP_THROW) {
          const t = decodeThrow(message);
          if (!t) return this.send(ws, { v: 1, t: 'error', code: 'bad_message' });
          this.used(ws, me, 'throw', now);
          return this.throwItem(ws, me, t);
        }
        const e = decodeEmote(message);
        if (!e) return this.send(ws, { v: 1, t: 'error', code: 'bad_message' });
        this.used(ws, me, 'emote', now);
        return this.emoteFrom(me, e);
      }
      const move = decodeMove(message);
      if (!move || !admitMove(me, now)) return;
      // The cache may be cold after hibernation. Keep the old point before replacing the attachment.
      const previous = { x: me.x, y: me.y };
      Object.assign(me, move, { seen: now });
      // the way I face in a fight is the way I last stepped, seen by the house itself
      me.face = facingOf(me.x - previous.x, me.y - previous.y) ?? me.face;
      ws.serializeAttachment(me);
      this.rememberRoute(ws, me);
      return this.relayMove(ws, me, previous);
    }
    // WebRTC signalling and pen batches (~30 a second while someone draws) have a limit of their own, so they never eat
    // into what chat, state and layout messages may send
    const isRtc =
      message.startsWith('{"v":1,"t":"rtc"') ||
      message.startsWith('{"v":1,"t":"pen",') ||
      // the eraser is dragged, so it sends as often as the pen
      message.startsWith('{"v":1,"t":"pen.erase",');
    const signal = message.startsWith('{"v":1,"t":"rtc"');
    if (!this.acceptMessage(ws, me, isRtc, now, signal))
      return this.send(ws, { v: 1, t: 'error', code: 'rate_limited' });
    const bigSfu =
      message.length > MAX_SPACE_MESSAGE_BYTES && this.sfu.enabled && me.sfu && message.startsWith('{"v":1,"t":"sfu",');
    const parsed = parseMessage(SpaceClientSchema, message, bigSfu ? SFU_FRAME : MAX_SPACE_MESSAGE_BYTES);
    if (!parsed.ok) return this.send(ws, { v: 1, t: 'error', code: 'bad_message' });
    const m = parsed.msg;
    // the bucket was picked from the text before parsing: a message that only looks like signalling or pen there
    // (a repeated "t" key parses to its last value) must not escape the general limit
    // (the larger signalling budget is for a message that really is signalling, so "pen" does not pass from there)
    if (isRtc && (signal ? !m.t.startsWith('rtc') : m.t !== 'pen' && m.t !== 'pen.erase' && !m.t.startsWith('rtc')))
      return this.send(ws, { v: 1, t: 'error', code: 'bad_message' });
    if (bigSfu && m.t !== 'sfu') return this.send(ws, { v: 1, t: 'error', code: 'bad_message' });
    if (m.t === 'sfu') return this.sfu.handle(ws, m);
    if (m.t === 'net') return this.netReport(ws, me, m, now);
    if (m.t === 'work') return this.workMessage(ws, me, m, now);
    if (isTaskMsg(m)) {
      this.tasks().handle(ws, me.uid, m);
      if (!BOARD_READS.has(m.t)) {
        this.boardsChanged(now);
        this.calendarMoved();
      }
      return this.meetLinksStale(m.t);
    }
    if (isLeaveMsg(m)) {
      this.leave().handle(ws, me.uid, m);
      if (LEAVE_READS.has(m.action.op)) return;
      this.calendarMoved();
      return this.calendar().offChanged();
    }
    if (m.t === 'cal') {
      // whose cards a Trello board's are is only known with the connection of its room
      if (m.action.op === 'view' && m.action.also?.includes('trello') && !this.roomStamps) await this.teamHost();
      return this.calendar().handle(ws, me.uid, m);
    }
    if (m.t === 'area.add' || m.t === 'area.edit' || m.t === 'area.del' || m.t === 'area.restore')
      return this.areaChange(ws, me, m, now);
    if (m.t === 'area.go') return this.areaGo(ws, me, m.id, now);
    if (m.t === 'area.look')
      return this.send(
        ws,
        listAreas(this.sql).some((a) => a.id === m.id)
          ? { v: 1, t: 'area.look', id: m.id, decor: areaDecor(this.sql, m.id) }
          : { v: 1, t: 'error', code: 'no_area' },
      );
    // furnishing where I am: an area's pieces live apart from the house's
    if (me.area && m.t.startsWith('decor.')) return this.areaFurnish(ws, me, m as AreaDecorMsg, now);
    this.used(ws, me, FEATURES[m.t] ?? (isLayoutMsg(m) ? 'build' : undefined), now);
    if (isMeetMsg(m)) return this.meetMessage(ws, me, m);
    if (isLayoutMsg(m)) return this.layoutMessage(ws, me, m, now);
    if (m.t === 'desk.sit' || m.t === 'desk.stand' || m.t === 'desk.own') return this.deskMessage(ws, me, m, now);
    if (m.t === 'desknote.add' || m.t === 'desknote.del' || m.t === 'desknote.pin')
      return this.deskNoteMessage(ws, me, m);
    if (isMusicMsg(m)) return this.musicMessage(ws, me, m, now);
    if (m.t === 'room.own') return this.ownMessage(ws, me, m, now);
    if (m.t === 'room.gone')
      return this.send(
        ws,
        this.can(me.uid, 'build')
          ? { v: 1, t: 'rooms.gone', rooms: this.roomsGone(now) }
          : { v: 1, t: 'error', code: 'not_allowed' },
      );
    if (m.t === 'room.voice') return this.roomVoiceMessage(ws, me, m);
    if (m.t === 'room.knock') return this.knockMessage(ws, me, m.id, now);
    if (m.t === 'room.answer') return this.answerKnock(ws, me, m, now);
    switch (m.t) {
      case 'office':
      case 'social':
      case 'life':
        return this.handleActivity(ws, me, m, now);
      case 'journal.pin':
      case 'journal.thank':
        return this.journalMessage(ws, me.uid, m, now);
      case 'chat': {
        // Only live whole-house chat supports proximity. Rooms and replies always go to their own conversation.
        if (!m.ch && !m.parent && m.scope === 'near') return this.nearChat(me, m.text, now);
        const err = this.postChat(me, m, now, ws);
        if (err) this.send(ws, { v: 1, t: 'error', code: err });
        return;
      }
      case 'ch.add': {
        if (m.group) {
          // a private group chat: anyone makes one with 2 to 7 other members
          const members = [...new Set([me.uid, ...this.realMembers(m.members)])];
          if (members.length < MIN_GROUP_MEMBERS || members.length > MAX_GROUP_MEMBERS)
            return this.send(ws, { v: 1, t: 'error', code: 'bad_group' });
          if (this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM channels WHERE grp = 1').one().n >= MAX_GROUPS)
            return this.send(ws, { v: 1, t: 'error', code: 'too_many_channels' });
          if (
            this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM channels WHERE grp = 1 AND by = ?', me.uid).one()
              .n >= MAX_GROUPS_PER_MEMBER
          )
            return this.send(ws, { v: 1, t: 'error', code: 'too_many_channels' });
          const row = this.sql
            .exec<{ id: number }>(
              'INSERT INTO channels(name, members, by, at, open, about, grp) VALUES (?, ?, ?, ?, 0, ?, 1) RETURNING id',
              m.name,
              JSON.stringify(members),
              me.uid,
              now,
              '',
            )
            .one();
          const channel: Channel = { id: row.id, name: m.name, members, by: me.uid, at: now, group: true };
          this.tellChannel(channel, { v: 1, t: 'ch', channel });
          return;
        }
        const open = !!m.open;
        // an open room is for any member; a private one needs the permission to make them
        if (!open && !this.can(me.uid, 'channels.private'))
          return this.send(ws, { v: 1, t: 'error', code: 'not_allowed' });
        if (this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM channels WHERE grp = 0').one().n >= MAX_CHANNELS)
          return this.send(ws, { v: 1, t: 'error', code: 'too_many_channels' });
        if (
          open &&
          !this.can(me.uid, 'chat') &&
          this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM channels WHERE open = 1 AND by = ?', me.uid).one()
            .n >= MAX_OPEN_PER_MEMBER
        )
          return this.send(ws, { v: 1, t: 'error', code: 'too_many_open_channels' });
        // people join an open room themselves
        const members = open ? [me.uid] : this.realMembers(m.members);
        const about = m.about ?? '';
        const row = this.sql
          .exec<{ id: number }>(
            'INSERT INTO channels(name, members, by, at, open, about) VALUES (?, ?, ?, ?, ?, ?) RETURNING id',
            m.name,
            JSON.stringify(members),
            me.uid,
            now,
            open ? 1 : 0,
            about,
          )
          .one();
        const channel: Channel = {
          id: row.id,
          name: m.name,
          members,
          by: me.uid,
          at: now,
          ...(open ? { open: true as const } : {}),
          ...(about ? { about } : {}),
        };
        this.tellChannel(channel, { v: 1, t: 'ch', channel });
        return;
      }
      case 'gh':
        return this.ghAct(ws, me, m.action);
      case 'ch.edit': {
        const grp = this.channel(m.id);
        if (grp?.group) {
          // a group's people rename it and add more people (up to 8); nobody removes another person, they leave
          if (!grp.members.includes(me.uid)) return this.send(ws, { v: 1, t: 'error', code: 'no_channel' });
          const members = [...new Set([...grp.members, ...this.realMembers(m.members)])];
          if (members.length > MAX_GROUP_MEMBERS) return this.send(ws, { v: 1, t: 'error', code: 'bad_group' });
          this.sql.exec(
            'UPDATE channels SET name = ?, members = ? WHERE id = ?',
            m.name,
            JSON.stringify(members),
            m.id,
          );
          const channel: Channel = { ...grp, name: m.name, members };
          this.tellChannel(channel, { v: 1, t: 'ch', channel }, grp);
          return;
        }
        const before = this.channel(m.id);
        if (!before || !this.mayManageChannel(me.uid, before))
          return this.send(ws, { v: 1, t: 'error', code: before ? 'not_allowed' : 'no_channel' });
        // a private room you cannot see does not exist for you: no editing it, and no adding yourself to it
        if (!before.open && !this.canSee(before, me.uid))
          return this.send(ws, { v: 1, t: 'error', code: 'no_channel' });
        // the people of an open room are the ones who joined
        const members = before.open ? before.members : this.realMembers(m.members);
        const about = m.about ?? before.about ?? '';
        this.sql.exec(
          'UPDATE channels SET name = ?, members = ?, about = ? WHERE id = ?',
          m.name,
          JSON.stringify(members),
          about,
          m.id,
        );
        const { about: _old, ...rest } = before;
        const channel: Channel = { ...rest, name: m.name, members, ...(about ? { about } : {}) };
        this.tellChannel(channel, { v: 1, t: 'ch', channel }, before);
        return;
      }
      case 'ch.browse': {
        const rooms: OpenRoom[] = this.channels()
          .filter((c) => c.open)
          .map((c) => ({
            id: c.id,
            name: c.name,
            ...(c.about ? { about: c.about } : {}),
            count: c.members.length,
            joined: c.members.includes(me.uid),
          }));
        return this.send(ws, { v: 1, t: 'ch.all', rooms });
      }
      case 'ch.join':
      case 'ch.leave': {
        const before = this.channel(m.id);
        const joining = m.t === 'ch.join';
        // a group is left, never joined: only the people in it can
        if (!before || !(before.open || (before.group && !joining && before.members.includes(me.uid))))
          return this.send(ws, { v: 1, t: 'error', code: 'no_channel' });
        if (before.members.includes(me.uid) === joining) return; // nothing to change
        const members = joining ? [...before.members, me.uid] : before.members.filter((u) => u !== me.uid);
        this.sql.exec('UPDATE channels SET members = ? WHERE id = ?', JSON.stringify(members), m.id);
        // leaving drops what was unread here; the room is gone from the leaver's list like any room they cannot see
        if (!joining) this.sql.exec('DELETE FROM marks WHERE uid = ? AND conv = ?', me.uid, `c:${m.id}`);
        const channel: Channel = { ...before, members };
        this.tellChannel(channel, { v: 1, t: 'ch', channel }, before);
        // the last person out turns off the light: a group nobody is in is removed with its messages
        if (before.group && !members.length) this.dropChannel(m.id);
        return;
      }
      case 'ch.del': {
        const gone = this.channel(m.id);
        // a group chat is left by its people, nobody deletes it for them
        if (gone?.group) return this.send(ws, { v: 1, t: 'error', code: 'not_allowed' });
        if (!gone || !this.mayManageChannel(me.uid, gone))
          return this.send(ws, { v: 1, t: 'error', code: gone ? 'not_allowed' : 'no_channel' });
        if (!gone.open && !this.canSee(gone, me.uid)) return this.send(ws, { v: 1, t: 'error', code: 'no_channel' });
        this.dropChannel(m.id);
        this.tellChannel(gone, { v: 1, t: 'ch.gone', id: m.id });
        return;
      }
      case 'decor.add': {
        if (m.desk !== undefined) return this.deskAdd(ws, me, m, now);
        const gate = this.decorGate(me.uid, m);
        if (gate !== 'ok') return this.send(ws, { v: 1, t: 'error', code: gate });
        const count = () =>
          this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM decor WHERE gone_with IS NULL').one().n;
        if (count() >= MAX_DECOR) return this.send(ws, { v: 1, t: 'error', code: 'too_many_decor' });
        // a board-game set comes with a table of its own, opened here (one piece, one table)
        let tbl: string | null = null;
        if (boardSetGame(m.item)) {
          tbl = (await this.ctx.blockConcurrencyWhile(() => this.openSetTable(m.item))) ?? null;
          if (!tbl) return this.send(ws, { v: 1, t: 'error', code: 'set_no_table' });
          // another piece may have taken the last place while the table was opening
          if (count() >= MAX_DECOR) {
            await this.ctx.blockConcurrencyWhile(() => this.closeSetTable(tbl!));
            return this.send(ws, { v: 1, t: 'error', code: 'too_many_decor' });
          }
        }
        const row = this.sql
          .exec<DecorRow>(
            'INSERT INTO decor(item, x, y, turn, flip, w, h, tbl, layer, by, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *',
            m.item,
            m.x,
            m.y,
            m.turn ?? 0,
            m.flip ? 1 : 0,
            m.w ?? null,
            m.h ?? null,
            tbl,
            layerNum(m.layer ?? 'auto'),
            me.uid,
            now,
          )
          .one();
        return this.broadcast({ v: 1, t: 'decor', decor: toDecor(row) });
      }
      case 'decor.move': {
        const before = this.decor().find((d) => d.id === m.id);
        if (!before) return this.send(ws, { v: 1, t: 'error', code: 'no_decor' });
        const rows = this.deskRows();
        const dk = this.deskOfPiece(m.id, rows);
        if (dk?.owner) return this.deskMove(ws, me, m, dk.chair, dk.owner, rows);
        const gate = this.decorGate(me.uid, before, m);
        if (gate !== 'ok') return this.send(ws, { v: 1, t: 'error', code: gate });
        const turn = m.turn ?? before.turn ?? 0;
        const flip = m.flip ?? before.flip ?? false;
        // a desk's table carries what lies on it
        const piece = rows.find((r) => r.id === m.id)!;
        // a car that people sit in is theirs to move
        if (carSeats(piece.item) && this.riders(m.id).length)
          return this.send(ws, { v: 1, t: 'error', code: 'car_in_use' });
        const riders =
          tableSize(piece.item) && (m.x !== before.x || m.y !== before.y)
            ? ridersOf(
                piece,
                rows,
                rows.some((c) => isDeskItem(c.item) && deskTable(c, rows)?.id === piece.id),
              )
            : [];
        this.sql.exec(
          'UPDATE decor SET x = ?, y = ?, turn = ?, flip = ?, w = ?, h = ? WHERE id = ?',
          m.x,
          m.y,
          turn,
          flip ? 1 : 0,
          m.w ?? before.w ?? null,
          m.h ?? before.h ?? null,
          m.id,
        );
        for (const r of riders)
          this.sql.exec('UPDATE decor SET x = x + ?, y = y + ? WHERE id = ?', m.x - before.x, m.y - before.y, r.id);
        this.broadcast({ v: 1, t: 'decor', decor: this.decorById(m.id) ?? before });
        if (riders.length)
          this.broadcast({ v: 1, t: 'decor.batch', decor: this.decorByIds(riders.map((r) => r.id)), gone: [] });
        return;
      }
      case 'decor.set': {
        const before = this.decor().find((d) => d.id === m.id);
        if (!before) return this.send(ws, { v: 1, t: 'error', code: 'no_decor' });
        // anything but a switch stays with decorators (on a desk owner's desk: with the owner)
        if (!onlySwitches(m)) {
          const dk = this.deskOfPiece(m.id, this.deskRows());
          if (dk?.owner) {
            if (dk.owner !== me.uid) return this.send(ws, { v: 1, t: 'error', code: 'not_allowed' });
          } else {
            const gate = this.decorGate(me.uid, before);
            if (gate !== 'ok') return this.send(ws, { v: 1, t: 'error', code: gate });
          }
        }
        this.sql.exec(
          'UPDATE decor SET turn = ?, flip = ?, on_ = ?, w = ?, h = ?, layer = ? WHERE id = ?',
          m.turn ?? before.turn ?? 0,
          (m.flip ?? before.flip) ? 1 : 0,
          (m.on ?? before.on) ? 1 : 0,
          m.w ?? before.w ?? null,
          m.h ?? before.h ?? null,
          layerNum(m.layer ?? before.layer ?? 'auto'),
          m.id,
        );
        return this.broadcast({ v: 1, t: 'decor', decor: this.decorById(m.id) ?? before });
      }
      case 'decor.del': {
        const at = this.decorById(m.id);
        const rows = this.deskRows();
        const dk = at ? this.deskOfPiece(m.id, rows) : undefined;
        if (dk?.owner && dk.owner !== me.uid) return this.send(ws, { v: 1, t: 'error', code: 'not_allowed' });
        // a piece that is not there (any more) still asks for the general right to decorate
        if (!at) {
          if (!this.canDecorate(me.uid)) return this.send(ws, { v: 1, t: 'error', code: 'not_allowed' });
          return this.send(ws, { v: 1, t: 'error', code: 'no_decor' });
        }
        const gate = dk?.owner ? 'ok' : this.decorGate(me.uid, at);
        if (gate !== 'ok') return this.send(ws, { v: 1, t: 'error', code: gate });
        const piece = rows.find((r) => r.id === m.id)!;
        const goes = isDeskItem(piece.item)
          ? rows.filter((r) => r.desk === m.id)
          : tableSize(piece.item)
            ? ridersOf(
                piece,
                rows,
                rows.some((c) => isDeskItem(c.item) && deskTable(c, rows)?.id === piece.id),
              )
            : [];
        const ids = [m.id, ...goes.map((r) => r.id)];
        // a board-game set closes its table with it, and stays while a game is running there
        const code = await this.closeSetsOf(ids);
        if (code) return this.send(ws, { v: 1, t: 'error', code });
        this.forgetOldRooms(now);
        this.softDeleteDecor(ids, me.uid, now);
        this.broadcast({ v: 1, t: 'decor.gone', id: m.id });
        if (ids.length > 1) this.broadcast({ v: 1, t: 'decor.batch', decor: [], gone: ids.slice(1) });
        return;
      }
      case 'decor.delMany': {
        let resolve: ReturnType<SpaceDO['deletionSnapshot']> | undefined;
        const ids = new Set<number>();
        const skipped: number[] = [];
        let blocked: SetCloseError | null = null;
        for (const id of new Set(m.ids)) {
          resolve ??= this.deletionSnapshot(me.uid);
          const plan = resolve(id);
          if (!plan) {
            skipped.push(id);
            continue;
          }
          if (plan.hasTable) {
            resolve = undefined;
            const code = await this.closeSetsOf(plan.ids);
            if (code) {
              blocked ??= code;
              skipped.push(id);
              continue;
            }
          }
          for (const g of plan.ids) ids.add(g);
        }
        if (blocked) this.send(ws, { v: 1, t: 'error', code: blocked });
        this.forgetOldRooms(now);
        const done = [...ids];
        if (done.length) {
          this.softDeleteDecor(done, me.uid, now);
          this.broadcast({ v: 1, t: 'decor.batch', decor: [], gone: done });
        }
        this.send(ws, { v: 1, t: 'decor.result', op: 'delMany', done, skipped });
        return;
      }
      case 'decor.undo': {
        this.forgetOldRooms(now);
        const last = this.sql
          .exec<{ b: number | null }>(
            'SELECT MAX(gone_batch) AS b FROM decor WHERE gone_with = 0 AND gone_by = ? AND gone_at >= ?',
            me.uid,
            now - DECOR_UNDO_MS,
          )
          .one().b;
        if (last === null) return this.send(ws, { v: 1, t: 'error', code: 'nothing_to_undo' });
        const rows = this.sql
          .exec<DecorRow>(
            'SELECT id, item, x, y, turn, flip, on_, w, h, desk, tbl, layer, by, at FROM decor WHERE gone_with = 0 AND gone_by = ? AND gone_batch = ? ORDER BY desk IS NOT NULL, id',
            me.uid,
            last,
          )
          .toArray();
        const skipHint = new Set(m.skip ?? []);
        const back: number[] = [];
        const skipped: number[] = [];
        // a board-game set had its table closed when it was deleted: open one again (the same id if it is still free)
        const reopened = new Map<number, string>();
        const sets = rows.filter((r) => boardSetGame(r.item) && !skipHint.has(r.id));
        if (sets.length)
          await this.ctx.blockConcurrencyWhile(async () => {
            for (const r of sets) {
              const t = await this.openSetTable(r.item, r.tbl);
              if (t) reopened.set(r.id, t);
            }
          });
        // Read after re-opening sets. Each accepted row immediately occupies its spot.
        const live = this.deskRows();
        const { gate, deskOwner } = this.decorCheck(me.uid);
        const eligible = (r: DecorRow) => !skipHint.has(r.id) && (!boardSetGame(r.item) || reopened.has(r.id));
        const ordinary = restoreSpots(
          live,
          rows.filter((r) => r.desk == null && eligible(r) && gate(r) === 'ok'),
        );
        const unused: string[] = [];
        for (const r of rows) {
          let ok = r.desk == null ? ordinary.has(r.id) : live.length < MAX_DECOR && eligible(r);
          if (ok && r.desk != null) {
            // a desk-top piece: its chair is still there, the owner is the one asking, and the spot is free
            const chair = live.find((q) => q.id === r.desk);
            const table = chair && deskTable(chair, live);
            const w = deskTopWidth(r.item);
            ok = !!chair && !!table && w !== undefined && deskOwner(chair) === me.uid;
            if (ok) {
              const others = onDeskTop(chair!, live, table).map((p) => ({
                x: p.x,
                base: p.y,
                w: deskTopWidth(p.item) ?? 0,
              }));
              ok = deskPlace(deskSurface(table!), { x: r.x, base: r.y, w: w! }, others) === 'ok';
            }
          }
          if (!ok) {
            skipped.push(r.id);
            if (reopened.has(r.id)) unused.push(reopened.get(r.id)!);
            continue;
          }
          const replacement = reopened.get(r.id);
          if (replacement !== undefined) this.sql.exec('UPDATE decor SET tbl = ? WHERE id = ?', replacement, r.id);
          // deskTable chooses the first match by id, even for a newly restored table.
          const index = live.findIndex((p) => p.id > r.id);
          live.splice(index < 0 ? live.length : index, 0, toDecor(r));
          back.push(r.id);
        }
        inParts(back, (part, q) => {
          this.sql.exec(
            `UPDATE decor SET gone_with = NULL, gone_at = NULL, gone_by = NULL, gone_batch = NULL WHERE id IN (${q})`,
            ...part,
          );
          return [];
        });
        if (unused.length)
          await this.ctx.blockConcurrencyWhile(async () => {
            for (const t of unused) await this.closeSetTable(t);
          });
        // what did not fit stays out for good: a second undo must not bring back the same leftovers one by one
        inParts(skipped, (part, q) => {
          this.sql.exec(`DELETE FROM decor WHERE id IN (${q})`, ...part);
          return [];
        });
        if (back.length) this.broadcast({ v: 1, t: 'decor.batch', decor: this.decorByIds(back), gone: [] });
        this.send(ws, { v: 1, t: 'decor.result', op: 'undo', done: back, skipped });
        return;
      }
      case 'dm': {
        const err = this.postDm(me, m, now);
        if (err) this.send(ws, { v: 1, t: 'error', code: err });
        return;
      }
      case 'dm.sync':
        this.send(ws, { v: 1, t: 'dm.chats', with: m.with, msgs: this.dmHistory(me.uid, m.with) });
        return this.send(ws, { v: 1, t: 'pins', dm: m.with, pins: this.pinsOf('d', 0, ...pairOf(me.uid, m.with)) });
      case 'dm.read': {
        const [a, b] = pairOf(me.uid, m.with);
        const last = this.sql
          .exec<{ id: number | null }>('SELECT MAX(id) AS id FROM dm WHERE a = ? AND b = ?', a, b)
          .one().id;
        if (last)
          this.sql.exec(
            'INSERT INTO dm_read(uid, peer, upto) VALUES (?, ?, ?) ON CONFLICT(uid, peer) DO UPDATE SET upto = excluded.upto WHERE upto <> excluded.upto',
            me.uid,
            m.with,
            last,
          );
        return;
      }
      case 'ch.sync': {
        const room = this.channel(m.id);
        if (!room || !this.canRead(room, me.uid)) return this.send(ws, { v: 1, t: 'error', code: 'not_allowed' });
        this.send(ws, { v: 1, t: 'ch.chats', id: m.id, msgs: this.channelChat(m.id) });
        return this.send(ws, { v: 1, t: 'pins', ch: m.id, pins: this.pinsOf('c', m.id) });
      }
      case 'hist': {
        const page = this.histPage(me.uid, m);
        return this.send(ws, page ?? { v: 1, t: 'error', code: 'not_allowed' });
      }
      case 'items':
      case 'search': {
        // both may go through everything ever written here
        if (!this.lookups.accept(me.uid, now)) return this.send(ws, { v: 1, t: 'error', code: 'rate_limited' });
        const r = m.t === 'items' ? this.itemsPage(me.uid, m) : this.searchHits(me.uid, m);
        return this.send(ws, r ?? { v: 1, t: 'error', code: 'not_allowed' });
      }
      case 'thr':
      case 'thr.follow':
      case 'thr.read':
      case 'act.read':
        return this.threadAction(ws, me, m);
      case 'chat.notify':
        return this.setNotify(ws, me, m, now);
      case 'msg.rx':
      case 'msg.pin':
      case 'msg.save':
      case 'msg.unread':
      case 'msg.del':
      case 'msg.edit':
      case 'msg.read':
      case 'msg.remind': {
        return this.messageAction(ws, me, m, this.can(me.uid, 'chat'), now);
      }
      case 'sched.add':
      case 'sched.edit':
      case 'sched.cancel':
        return this.schedAction(ws, me, m, now);
      case 'remind.list':
        return this.send(ws, { v: 1, t: 'reminds', items: this.remindersOf(me.uid) });
      case 'remind.cancel':
        this.sql.exec('DELETE FROM chat_remind WHERE id = ? AND uid = ?', m.id, me.uid);
        this.scheduleAlarm();
        return this.pushReminders(me.uid);
      case 'say':
        return this.broadcast({ v: 1, t: 'say', sid: me.sid, text: m.text });
      case 'state': {
        const { v: _v, t: _t, ...st } = m;
        // the zone tells which map I am on, whatever the screen says
        if (me.area) st.zone = areaZone(me.area);
        else if (areaOfZone(st.zone)) st.zone = 'yard';
        const wasMeetZone = this.isMeetZone(me.zone) ? me.zone : null;
        // a new share starts open to drawing again
        const penReopens = st.share !== me.share && (me.penOpen === false || me.penFull === true);
        if (st.share !== me.share) {
          me.penOpen = true;
          me.penFull = false;
        }
        // A locked private room takes only the owner and people who were let in: anyone else is kept out of its zone
        // (so they do not hear it) and told to step back
        let refused = 0;
        if (isRoomZone(st.zone) && st.zone !== me.zone) {
          const room = Number(st.zone.slice(2));
          if (!this.mayEnter(me.uid, room, now)) {
            refused = room;
            st.zone = me.zone;
          }
        }
        // The locked meeting room likewise takes only people with a pass (let in after a knock, or back after a drop)
        let meetRefused: string | null = null;
        if (st.zone !== me.zone && this.isMeetZone(st.zone) && !this.mayEnterMeet(st.zone, ws, me, now)) {
          meetRefused = st.zone;
          st.zone = me.zone;
        }
        // so does the whisper room, where the lock is the flag of someone inside
        const { zone: from, lock: hadLock } = me;
        const whisperRefused = st.zone === WHISPER && from !== WHISPER && !this.mayWhisper(me.uid, now);
        if (whisperRefused) st.zone = from;
        // a car's own zone takes only the people sitting in it
        if (carOfZone(st.zone) && me.car?.id !== carOfZone(st.zone)) st.zone = me.zone === st.zone ? 'yard' : me.zone;
        this.zoneLeaving(ws, me, { ...me, ...st }, wasMeetZone, now);
        // Only someone inside a private zone can lock it.
        const routingChanged = me.call !== st.call || me.zone !== st.zone || me.pair !== st.pair;
        if (routingChanged || st.mic) delete me.speechMutedAt;
        else if (me.mic) me.speechMutedAt = now;
        Object.assign(me, st, { lock: st.lock && PRIVATE_ZONES.has(st.zone) });
        me.base = st.status;
        // at a desk: the chair is taken once the character shows seated, and standing up (or walking off) frees it
        let stood = false;
        if (me.desk) {
          if (st.sit) me.deskSeated = true;
          else if (me.deskSeated) {
            this.sql.exec('DELETE FROM desk_sit WHERE uid = ?', me.uid);
            me.desk = undefined;
            me.deskSeated = false;
            stood = true;
          }
          me.status = this.effectiveStatus(me);
        }
        ws.serializeAttachment(me);
        const { zone } = me;
        if ((from === WHISPER || zone === WHISPER) && (from !== zone || hadLock !== me.lock))
          this.whisperMoved(now, zone === WHISPER ? { opened: from === WHISPER && !me.lock } : { left: me.uid });
        this.broadcastState(me);
        // A denied transition may already have stopped the old browser PC. Reissue a fresh audience.
        if ((refused || meetRefused || whisperRefused) && me.sfu) {
          this.sfu.drop(me.sfu);
          delete me.sfu;
          ws.serializeAttachment(me);
          this.syncSfu();
        } else if (routingChanged) this.syncSfu();
        if (stood) {
          this.send(ws, { v: 1, t: 'desk.me', id: 0 });
          this.broadcastDesks();
        }
        if (refused) this.send(ws, { v: 1, t: 'room.denied', id: refused });
        if (meetRefused) this.send(ws, this.zoned({ v: 1, t: 'mt.denied' }, meetRefused));
        if (whisperRefused) this.send(ws, { v: 1, t: 'zone.denied', zone: WHISPER });
        if (penReopens) this.broadcast({ v: 1, t: 'pen.cfg', sid: me.sid, open: true });
        if (wasMeetZone && zone !== wasMeetZone) this.leftMeeting(wasMeetZone, me.uid, null);
        return;
      }
      case 'pen':
        if (!this.penStroke(me, m)) this.send(ws, { v: 1, t: 'error', code: 'rate_limited' });
        return;
      case 'pen.clear': {
        const everyone = this.peers();
        const sharer = everyone.find(({ p }) => p.sid === m.at)?.p;
        if (!sharer?.share) return;
        // taking my own ink back is always allowed; everyone's, only by the person sharing
        if (m.all && me.sid !== sharer.sid) return;
        const text = JSON.stringify({ v: 1, t: 'pen.clear', sid: me.sid, at: m.at, ...(m.all ? { all: true } : {}) });
        const audience = planAudience(sharer, everyone, this.audiencePlan, me.sid);
        for (let i = 0; i < everyone.length; i++) if (audience[i]) this.sendRaw(everyone[i]!.ws, text);
        return;
      }
      case 'pen.erase': {
        const everyone = this.peers();
        const sharer = everyone.find(({ p }) => p.sid === m.at)?.p;
        // like a clear, taking ink back needs no permission: clients let only the sharer's path touch other people's
        if (!sharer?.share) return;
        if (!this.spendStay(`erase:${me.uid}`, m.c.length / 2, Date.now()))
          return this.send(ws, { v: 1, t: 'error', code: 'rate_limited' });
        const { at, c, rx, ry } = m;
        const text = JSON.stringify({ v: 1, t: 'pen.erase', sid: me.sid, at, c, rx, ry });
        const audience = planAudience(sharer, everyone, this.audiencePlan, me.sid);
        for (let i = 0; i < everyone.length; i++) if (audience[i]) this.sendRaw(everyone[i]!.ws, text);
        return;
      }
      case 'pen.cfg': {
        if (!me.share) return;
        if (m.open !== undefined) me.penOpen = m.open;
        if (m.full !== undefined) me.penFull = m.full;
        ws.serializeAttachment(me);
        return this.broadcast({
          v: 1,
          t: 'pen.cfg',
          sid: me.sid,
          open: me.penOpen !== false,
          ...(me.penFull ? { full: true } : {}),
        });
      }
      case 'throw':
        return this.throwItem(ws, me, m);
      case 'emote':
        return this.emoteFrom(me, m.e);
      case 'knock': {
        const target = this.socketFor(m.to);
        if (!target || this.dndRefuses(ws, target, Date.now())) return;
        if (this.tooSoon(`knock:${me.uid}>${m.to}`, TALK_GAP_MS)) return;
        this.send(target, { v: 1, t: 'knock', from: me.sid });
        this.pushCall([(target.deserializeAttachment() as Peer).uid], me, 'knock');
        return;
      }
      case 'dnd':
        return this.setDnd(me.uid, m.until, Date.now());
      case 'fight.set':
        return this.setFighting(me.uid, m.on, now);
      case 'fight.hit':
        return this.fightHit(ws, me, now);
      case 'fight.slot':
        return this.fightBagChange(ws, me, (b) => selectSlot(b, m.i), now);
      case 'fight.equip':
        return this.fightBagChange(ws, me, (b) => bagEquip(b, m.item), now);
      case 'fight.buy':
        return this.fightBuy(ws, me, m);
      case 'fight.block':
        return this.fightBlock(ws, me, m.on, now);
      case 'poke': {
        const target = this.socketFor(m.to);
        if (!target || m.to === me.sid) return this.send(ws, { v: 1, t: 'error', code: 'no_target' });
        const key = `${me.sid}>${m.to}`;
        const now = Date.now();
        if (this.dndRefuses(ws, target, now)) return;
        const wait = (this.pokes.get(key) ?? 0) + POKE_GAP_MS - now;
        if (wait > 0)
          return this.send(ws, { v: 1, t: 'error', code: 'poke_wait', reason: String(Math.ceil(wait / 1000)) });
        if (this.pokes.size > 500) for (const [k, at] of this.pokes) if (now - at > POKE_GAP_MS) this.pokes.delete(k);
        this.pokes.set(key, now);
        this.pokeAnswered.delete(key);
        this.send(target, { v: 1, t: 'poke', from: me.sid });
        this.pushCall([(target.deserializeAttachment() as Peer).uid], me, 'poke');
        return;
      }
      case 'car.in':
        return this.carEnter(ws, me, m.id, m.seat);
      case 'car.out':
        return this.carLeave(ws, me);
      case 'car.drive':
        return this.carDrive(ws, me, m);
      case 'poke.reply': {
        const target = this.socketFor(m.to);
        if (!target || m.to === me.sid) return this.send(ws, { v: 1, t: 'error', code: 'no_target' });
        // only an answer to a poke from them, once per poke
        const key = `${m.to}>${me.sid}`;
        if (!this.pokes.has(key) || this.pokeAnswered.has(key)) return;
        this.pokeAnswered.add(key);
        this.send(target, { v: 1, t: 'poke.reply', from: me.sid, ...(m.ack ? { ack: true as const } : {}) });
        return;
      }
      case 'call':
        return this.callMember(ws, me, m.uid, m.op);
      case 'talk': {
        const target = this.socketFor(m.to);
        if (!target || m.to === me.sid) return this.send(ws, { v: 1, t: 'error', code: 'no_target' });
        const other = target.deserializeAttachment() as Peer;
        if (m.op === 'ask') {
          if (this.dndRefuses(ws, target, Date.now())) return;
          if (this.tooSoon(`talk:${me.uid}>${m.to}`, TALK_GAP_MS))
            return this.send(ws, { v: 1, t: 'error', code: 'talk_wait' });
        }
        // an answer only reaches someone who is still asking me: it opens their microphone
        if ((m.op === 'yes' || m.op === 'no') && other.calling?.uid !== me.uid) return;
        this.send(target, { v: 1, t: 'talk', from: me.sid, op: m.op });
        if (m.op === 'ask') {
          if (me.calling && me.calling.uid !== other.uid) this.missedCall(me);
          me.calling = { sid: m.to, uid: other.uid, pushed: this.pushCall([other.uid], me, 'talk') };
        } else if (m.op === 'end' && me.calling?.sid === m.to) {
          this.missedCall(me);
        } else {
          // answered: the caller is not waiting any more, and my other devices stop ringing. A hang-up from anyone
          // else must not touch a call that is not aimed at them
          if (other.calling?.uid !== me.uid) return;
          const kept = this.sql
            .exec<{ pushed: number }>('SELECT pushed FROM calls WHERE caller = ? AND callee = ?', other.uid, me.uid)
            .toArray()[0];
          // and the notification still ringing on my other devices is taken away
          if (other.calling.pushed || kept?.pushed) this.pushCall([me.uid], other, 'answered');
          other.calling = undefined;
          this.forgetCall(other.uid, me.uid);
          for (const mine of this.sockets(me.uid))
            if (mine !== ws) this.send(mine, { v: 1, t: 'talk', from: other.sid, op: 'end' });
          return target.serializeAttachment(other);
        }
        ws.serializeAttachment(me);
        return;
      }
      case 'game.invite': {
        const target = this.socketFor(m.to);
        if (!target || m.to === me.sid) return this.send(ws, { v: 1, t: 'error', code: 'no_target' });
        const now = Date.now();
        if (m.op === 'ask') {
          if (this.dndRefuses(ws, target, now)) return;
          const conf = this.tableConfs().find((c) => c.table === m.table);
          const { uid } = target.deserializeAttachment() as Peer;
          if (!conf) return this.send(ws, { v: 1, t: 'error', code: 'no_table' });
          if (
            !tableAdmits(conf.access, me.uid) ||
            !tableAdmits(conf.access, uid) ||
            this.blockedPlayers(uid).includes(me.uid) ||
            this.blockedPlayers(me.uid).includes(uid)
          )
            return this.send(ws, { v: 1, t: 'error', code: 'no_target' });
          // between two people, not two connections: another tab or a reload does not start a new wait
          const pair = `invite:${me.uid}>${uid}`;
          if (this.tooSoon(pair, INVITE_GAP_MS, now)) {
            const wait = (this.asked.get(pair) ?? now) + INVITE_GAP_MS - now;
            return this.send(ws, { v: 1, t: 'error', code: 'invite_wait', reason: String(Math.ceil(wait / 1000)) });
          }
          if (this.invites.size > 500)
            for (const [k, i] of this.invites) if (now - i.at > INVITE_TTL_MS) this.invites.delete(k);
          this.invites.set(`${me.sid}>${m.to}`, { at: now, table: m.table, open: true, from: me.sid, to: m.to });
          this.pushCall([uid], me, 'game');
        } else {
          // an answer only goes to someone who asked me lately (once), and a withdrawal only to someone I asked
          const key = m.op === 'end' ? `${me.sid}>${m.to}` : `${m.to}>${me.sid}`;
          const i = this.invites.get(key);
          if (!i?.open || i.table !== m.table || now - i.at > INVITE_TTL_MS) return;
          // closing keeps the entry (and its time), so the gap between two asks still holds
          this.invites.set(key, { ...i, open: false });
        }
        this.send(target, { v: 1, t: 'game.invite', from: me.sid, table: m.table, op: m.op });
        return;
      }
      case 'grp.invite':
        return this.grpInvite(ws, me, m.uids);
      case 'grp.accept':
        return this.grpAccept(ws, me, m.id);
      case 'grp.decline': {
        const g = this.groups().get(m.id);
        if (!g?.invited.includes(me.sid)) return this.send(ws, { v: 1, t: 'error', code: 'not_invited' });
        g.invited = g.invited.filter((s) => s !== me.sid);
        // membership is unchanged, so only a group nobody can join any more needs settling
        if (g.members.length < 2 && g.invited.length === 0) this.grpSettle(g);
        return;
      }
      case 'grp.leave':
        return this.grpRemove(me.sid);
      case 'rtc': {
        const target = this.socketFor(m.to);
        if (!target) return this.send(ws, { v: 1, t: 'error', code: 'no_target' });
        return this.send(target, { v: 1, t: 'rtc', from: me.sid, data: m.data });
      }
      case 'note.add': {
        const pics = [...new Set(m.pics ?? [])];
        // a note is words, pictures or both, but not nothing
        if (!m.text && !pics.length) return this.send(ws, { v: 1, t: 'error', code: 'bad_message' });
        const house = pics.length ? this.house() : null;
        if (!pics.length) return this.addNote(me, m, now);
        if (!house) return this.send(ws, { v: 1, t: 'error', code: 'bad_pics' });
        // the pictures must be this person's own picture files of this house: checked first, then the note is posted
        const files = this.env.FILES.get(this.env.FILES.idFromName(house.id));
        return void files
          .allPicturesOf(pics, me.uid)
          .catch(() => false)
          .then((ok) => {
            if (this.gone.has(ws)) return;
            const row = this.memberRow(me.uid);
            if (!row || row.banned) return;
            if (!ok) return this.send(ws, { v: 1, t: 'error', code: 'bad_pics' });
            this.addNote(me, m, Date.now());
          });
      }
      case 'note.del': {
        const r = this.sql.exec<NoteRow>(`SELECT ${NOTE_COLUMNS} FROM notes WHERE id = ?`, m.id).toArray()[0];
        if (!r || (r.uid !== me.uid && !this.can(me.uid, 'board')))
          return this.send(ws, { v: 1, t: 'error', code: 'not_allowed' });
        this.sql.exec('DELETE FROM notes WHERE id = ?', m.id);
        return this.removedNotes([r]);
      }
      case 'note.pin': {
        const r = this.sql.exec<NoteRow>(`SELECT ${NOTE_COLUMNS} FROM notes WHERE id = ?`, m.id).toArray()[0];
        if (!r) return this.send(ws, { v: 1, t: 'error', code: 'no_note' });
        if (r.uid !== me.uid && !this.can(me.uid, 'board'))
          return this.send(ws, { v: 1, t: 'error', code: 'not_allowed' });
        if (m.on && !r.pinned) {
          const n = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM notes WHERE pinned = 1').one().n;
          if (n >= NOTE_PINS) return this.send(ws, { v: 1, t: 'error', code: 'note_pins_full' });
        }
        this.sql.exec('UPDATE notes SET pinned = ? WHERE id = ?', m.on ? 1 : 0, m.id);
        return this.broadcast({ v: 1, t: 'note', note: this.noteOut({ ...r, pinned: m.on ? 1 : 0 }) });
      }
      case 'note.heart':
        return this.noteHeart(ws, me, m);
      case 'note.comments':
        return this.noteComments(ws, m.id);
      case 'note.comment.add': {
        if (!m.text && !m.pic) return this.send(ws, { v: 1, t: 'error', code: 'bad_message' });
        const house = m.pic ? this.house() : null;
        if (!m.pic) return this.addNoteComment(ws, me, m, now);
        if (!house) return this.send(ws, { v: 1, t: 'error', code: 'bad_pics' });
        // the picture must be this person's own picture file of this house, checked before the comment is posted
        return void this.env.FILES.get(this.env.FILES.idFromName(house.id))
          .allPicturesOf([m.pic], me.uid)
          .catch(() => false)
          .then((ok) => {
            if (this.gone.has(ws)) return;
            const row = this.memberRow(me.uid);
            if (!row || row.banned) return;
            if (!ok) return this.send(ws, { v: 1, t: 'error', code: 'bad_pics' });
            this.addNoteComment(ws, me, m, Date.now());
          });
      }
      case 'note.comment.del':
        return this.delNoteComment(ws, me, m.id);
      case 'event.add': {
        const code = this.addEvent(me, m, now);
        if (code) this.send(ws, { v: 1, t: 'error', code });
        return;
      }
      case 'event.rsvp': {
        const event = this.event(m.id);
        if (!event) return this.send(ws, { v: 1, t: 'error', code: 'no_event' });
        const changed = reply(this.sql, event, me.uid, m.rsvp);
        if (changed && me.uid !== event.uid && event.at >= now) {
          this.markDay(me.uid, 'active', now);
          const host = this.memberRow(event.uid);
          if (event.rsvp[me.uid] === 'yes' && host && !host.banned) this.markDay(event.uid, 'host', now);
        }
        return this.broadcast({ v: 1, t: 'event', event });
      }
      case 'event.del': {
        const event = this.event(m.id);
        if (!event || (event.uid !== me.uid && !this.can(me.uid, 'board')))
          return this.send(ws, { v: 1, t: 'error', code: 'not_allowed' });
        const ids =
          m.future && event.series
            ? this.sql
                .exec<{ id: number }>(
                  "DELETE FROM events WHERE uid = ? AND at >= ? AND json_extract(details, '$.series.id') = ? RETURNING id",
                  event.uid,
                  event.at,
                  event.series.id,
                )
                .toArray()
            : this.sql.exec<{ id: number }>('DELETE FROM events WHERE id = ? RETURNING id', m.id).toArray();
        this.scheduleAlarm();
        for (const { id } of ids) this.broadcast({ v: 1, t: 'event.del', id });
        return;
      }
      case 'wb.stroke': {
        const row = this.sql
          .exec<{ id: number }>('INSERT INTO strokes(data) VALUES (?) RETURNING id', JSON.stringify(m.stroke))
          .one();
        if (row.id % 100 === 0) this.sql.exec('DELETE FROM strokes WHERE id <= ?', row.id - KEEP_STROKES);
        return this.broadcast({ v: 1, t: 'wb.stroke', stroke: m.stroke, sid: me.sid }, me.sid);
      }
      case 'wb.clear':
        this.sql.exec('DELETE FROM strokes');
        return this.broadcast({ v: 1, t: 'wb.clear' });
      default:
        return this.dgMessage(ws, me, m);
    }
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    if (this.visits.sockets.has(ws)) return this.visits.leave(ws);
    this.drop(ws, code);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    if (this.visits.sockets.has(ws)) return this.visits.leave(ws);
    this.drop(ws, 1011);
  }

  private drop(ws: WebSocket, code: number, reason = 'bye') {
    // let go once: a socket replaced or swept here still gets its close event later
    if (this.gone.has(ws)) return;
    this.gone.add(ws);
    this.positions?.delete(ws);
    this.outbox.delete(ws);
    const me = ws.deserializeAttachment() as Peer | null;
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, reason);
    } catch {
      // already closed
    }
    if (!me) return;
    this.missedCall(me);
    if (monitoring(this.env)) {
      this.notePresence(this.peers().length > 0);
      // a socket that went silent (swept) stops counting at its last sign of life
      const now = Date.now();
      const ping = this.pingedAt(ws);
      const last = Math.max(ping ?? 0, me.seen ?? 0);
      const end = ping && now - last > 120_000 ? last : now;
      this.usageSpan(me, now, end);
      this.count({ leave: 1, abnormal: code === 1006 || code === 1011 ? 1 : 0, ...this.writeTally(me) });
      // the close event of a swept socket can come after the house has slept and forgotten `gone`
      ws.serializeAttachment(me);
      if (!this.online(me.uid)) personTime(this.sql, me.uid, end, true);
    }
    this.broadcast({ v: 1, t: 'leave', sid: me.sid }, me.sid);
    this.grpRemove(me.sid, ws);
    this.carLeave(ws, me, true);
    if (me.sfu) {
      this.sfu.drop(me.sfu);
      this.syncSfu();
      this.sfu.announce(me.sfu.scope);
    }
    for (const [k, kn] of this.knocks)
      if (kn.sid === me.sid) {
        this.knocks.delete(k);
        const row = this.ownRow(kn.room);
        if (row?.owner)
          for (const other of this.sockets(row.owner))
            this.send(other, { v: 1, t: 'room.knock.end', id: kn.room, from: me.sid });
      }
    for (const [k, kn] of this.meetKnocks)
      if (kn.sid === me.sid) {
        this.meetKnocks.delete(k);
        this.toRoom({ v: 1, t: 'mt.knock.end', from: me.sid }, undefined, kn.zone);
      }
    if (this.isMeetZone(me.zone)) {
      // dropped out of a locked meeting (a blip, a reload): back in without knocking for a while
      if (code !== 4003 && this.meetLock(me.zone, ws)) this.giveMeetPass(me.uid, Date.now(), me.zone);
      this.leftMeeting(me.zone, me.uid, ws);
    }
    if (me.zone === WHISPER) this.whisperMoved(Date.now());
    if (me.listen) this.musicListeners(ws, Date.now(), { gone: me });
    if (me.dgLook) this.dgWatchSync();
    // Leave draw & guess once the member has no other open connection.
    if (!this.online(me.uid)) {
      this.deskOffline(me.uid, Date.now());
      const s = this.dg();
      this.dgCommit(s, dgLeave(s, me.uid, Date.now()));
    }
  }

  // ---------- talk groups (in memory; rebuilt from the sockets' `grp` if the house was woken from sleep) ----------
  private groupMap: Map<number, Group> | null = null;
  private nextGrp = 1;

  private groups(): Map<number, Group> {
    if (this.groupMap) return this.groupMap;
    const map = new Map<number, Group>();
    for (const { p } of this.peers()) {
      if (!p.grp) continue;
      const g = map.get(p.grp) ?? { id: p.grp, members: [], invited: [], shown: false };
      g.members.push(p.sid);
      g.shown = g.members.length >= 2;
      map.set(p.grp, g);
      this.nextGrp = Math.max(this.nextGrp, p.grp + 1);
    }
    this.groupMap = map;
    return map;
  }

  private shownGroups(): TalkGroup[] {
    return [...this.groups().values()].filter((g) => g.shown).map(({ id, members }) => ({ id, members }));
  }

  private setGrp(sid: number, grp: number | undefined, skip?: WebSocket) {
    const ws = this.socketFor(sid);
    if (!ws || ws === skip) return;
    const p = ws.deserializeAttachment() as Peer;
    if (grp) p.grp = grp;
    else delete p.grp;
    ws.serializeAttachment(p);
    this.syncSfu();
  }

  /** Tell the house about a group's members, end it when nobody is left to talk to. */
  private grpSettle(g: Group) {
    if (g.members.length === 0 || (g.members.length < 2 && g.invited.length === 0)) {
      for (const s of g.members) this.setGrp(s, undefined);
      this.groups().delete(g.id);
      if (g.shown) this.broadcast({ v: 1, t: 'grp.end', id: g.id });
      return;
    }
    if (g.members.length >= 2) {
      g.shown = true;
      this.broadcast({ v: 1, t: 'grp', id: g.id, members: g.members });
    } else if (g.shown) {
      g.shown = false;
      this.broadcast({ v: 1, t: 'grp.end', id: g.id });
    }
  }

  /** Take a person out of their group and out of any pending invites (leave, disconnect). */
  private grpRemove(sid: number, closing?: WebSocket) {
    for (const g of [...this.groups().values()]) {
      const was = g.members.length + g.invited.length;
      g.members = g.members.filter((s) => s !== sid);
      g.invited = g.invited.filter((s) => s !== sid);
      if (g.members.length + g.invited.length === was) continue;
      this.setGrp(sid, undefined, closing);
      this.grpSettle(g);
    }
  }

  private grpInvite(ws: WebSocket, me: Peer, uids: string[]) {
    const all = this.peers();
    const asked = new Set<number>();
    for (const uid of uids) {
      const target = all.find(({ p }) => p.uid === uid && p.sid !== me.sid);
      if (!target) continue;
      // someone who asked not to be disturbed is not rung (the caller hears who and until when)
      if (this.dndRefuses(ws, target.ws, Date.now())) continue;
      asked.add(target.p.sid);
    }
    let g = me.grp ? this.groups().get(me.grp) : undefined;
    let fresh = [...asked].filter((s) => !g?.members.includes(s) && !g?.invited.includes(s));
    if (fresh.length === 0) return this.send(ws, { v: 1, t: 'error', code: 'no_target' });
    if ((g ? g.members.length + g.invited.length : 1) + fresh.length > MAX_GROUP)
      return this.send(ws, { v: 1, t: 'error', code: 'group_full' });
    // leaving the group and asking again would ring the same person as often as messages may be sent
    const uidOf = (sid: number) => all.find(({ p }) => p.sid === sid)?.p.uid;
    fresh = fresh.filter((sid) => !this.tooOften(`grp:${me.uid}>${uidOf(sid)}`, 3, GROUP_ASK_MS));
    if (fresh.length === 0) return this.send(ws, { v: 1, t: 'error', code: 'rate_limited' });
    if (!g) {
      g = { id: this.nextGrp++, members: [me.sid], invited: [], shown: false };
      this.groups().set(g.id, g);
      this.setGrp(me.sid, g.id);
    }
    g.invited.push(...fresh);
    for (const sid of fresh) {
      const t = all.find(({ p }) => p.sid === sid);
      if (t) this.send(t.ws, { v: 1, t: 'grp.invite', id: g.id, from: me.sid, members: [...g.members] });
    }
    this.pushCall(
      all.filter(({ p }) => fresh.includes(p.sid)).map(({ p }) => p.uid),
      me,
      'group',
    );
  }

  private grpAccept(ws: WebSocket, me: Peer, id: number) {
    const g = this.groups().get(id);
    // only someone who was asked can join, whatever they send
    if (!g?.invited.includes(me.sid)) return this.send(ws, { v: 1, t: 'error', code: 'not_invited' });
    g.invited = g.invited.filter((s) => s !== me.sid);
    // one group at a time: joining this one leaves the old one
    if (me.grp && me.grp !== id) {
      const old = this.groups().get(me.grp);
      if (old) {
        old.members = old.members.filter((s) => s !== me.sid);
        this.grpSettle(old);
      }
    }
    g.members.push(me.sid);
    this.setGrp(me.sid, id);
    this.grpSettle(g);
  }

  private send(ws: WebSocket, msg: SpaceServerMsg) {
    this.sendRaw(ws, JSON.stringify(msg));
  }

  private sendRaw(ws: WebSocket, data: string | Uint8Array) {
    try {
      ws.send(data);
    } catch {
      // closing socket
    }
  }

  /** Everyone gets the message: a binary frame if they said they understand binary, else the JSON text. */
  private broadcastMixed(msg: SpaceServerMsg, frame: Uint8Array, peers = this.peers()) {
    let text: string | undefined;
    for (const { ws, p } of peers) {
      if (p.bin) this.sendRaw(ws, frame);
      else {
        text ??= JSON.stringify(msg);
        this.sendRaw(ws, text);
      }
    }
  }

  /** A thrown item (JSON or binary form, both validated before this): to everyone, for the flight and the hit. */
  private throwItem(ws: WebSocket, me: Peer, m: { to: number; item: ThrowItem }) {
    // only on my own map: what is thrown does not cross areas
    const peers = this.peers().filter(({ p }) => p.area === me.area);
    if (!peers.some(({ p }) => p.sid === m.to)) return this.send(ws, { v: 1, t: 'error', code: 'no_target' });
    const out = { from: me.sid, to: m.to, item: m.item };
    this.broadcastMixed({ v: 1, t: 'throw', ...out }, encodeThrowRelay(out), peers);
  }

  private emoteFrom(me: Peer, e: Emote) {
    this.broadcastMixed({ v: 1, t: 'emote', sid: me.sid, e }, encodeEmoteRelay(me.sid, e));
  }

  private broadcast(msg: SpaceServerMsg, exceptSid?: number) {
    let text: string | undefined;
    for (const ws of this.ctx.getWebSockets()) {
      if (this.gone.has(ws)) continue;
      if (exceptSid !== undefined && this.routeOf(ws).sid === exceptSid) continue;
      text ??= JSON.stringify(msg);
      this.sendRaw(ws, text);
    }
    if (msg.t === 'event' || msg.t === 'event.del') this.calendarMoved();
  }
}

/**
 * Run a query over a list of ids in parts: workerd binds at most 100 values to one SQLite statement, and a thread
 * or a page of messages can hold more ids than that. `q` is the "?,?,…" list for the part.
 */
function inParts<T, Id extends number | string>(ids: readonly Id[], run: (part: Id[], q: string) => T[]): T[] {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 90) {
    const part = ids.slice(i, i + 90);
    out.push(...run(part, part.map(() => '?').join(',')));
  }
  return out;
}

/** Which way a person faces before their first step. */
const FACING_DOWN = 2;

const fighterOf = (p: Peer, now: number) => {
  const view = fightView(p.fs ?? freshFight(), now);
  const until = p.fgUntil ?? 0;
  const guard = Math.max(0, until - now);
  const rest = guard ? 0 : Math.max(0, until + FIGHT_GUARD_REST_MS - now);
  const fast = Math.max(0, (p.ffast ?? 0) - now);
  return {
    ...view,
    ...(p.fitem ? { item: p.fitem } : {}),
    ...(guard ? { guard } : {}),
    ...(rest ? { rest } : {}),
    ...(p.fgear?.includes('h') ? { hat: 1 as const } : {}),
    ...(p.fgear?.includes('s') ? { shd: 1 as const } : {}),
    ...(fast ? { fast } : {}),
  };
};

/** Normalize both live updates and snapshots, including sockets hibernated with experimental pose keys. */
function poseState(p: {
  pose?: PeerInfo['pose'] | 'sip' | 'grab';
  hold?: string;
  sipping?: boolean;
  grabbing?: boolean;
}) {
  const pose = p.pose === 'sip' || p.pose === 'grab' ? '' : (p.pose ?? '');
  const sipping = !pose && !!p.hold && (p.sipping === true || p.pose === 'sip');
  const grabbing = !pose && !sipping && (p.grabbing === true || p.pose === 'grab');
  return { pose, sipping, grabbing };
}

/**
 * What everybody else hears about a socket: what PeerInfo declares and nothing more, as a socket also holds private things.
 * The type asks for the optional fields too, so that a new one cannot be forgotten here (JSON leaves out an undefined one).
 */
function info(p: Peer): PeerInfo {
  const all: { [K in keyof Required<PeerInfo>]: PeerInfo[K] } = {
    sid: p.sid,
    uid: p.uid,
    name: p.name,
    look: p.look,
    role: p.role,
    x: p.x,
    y: p.y,
    dir: p.dir,
    zone: p.zone,
    status: p.status,
    mic: p.mic,
    cam: p.cam,
    share: p.share,
    sit: p.sit,
    lock: p.lock,
    call: p.call,
    // sockets attached before labels existed have none
    label: p.label ?? '',
    ring: p.ring ?? 112,
    pair: p.pair ?? 0,
    ...poseState(p),
    carry: p.carry ?? '',
    hold: p.hold ?? '',
    fx: p.fx || undefined,
    dnd: p.dnd || undefined,
    fighter: p.fon ? fighterOf(p, Date.now()) : undefined,
  };
  return all;
}

function parseLook(raw: string): Look {
  try {
    const r = v.safeParse(LookSchema, JSON.parse(raw));
    if (r.success) return r.output;
  } catch {
    // fall through
  }
  return { skin: 2, hair: 1, style: 'short', shirt: 0, pattern: 'none' };
}

function safeDecode(s: string | null): string {
  if (!s) return '';
  try {
    return decodeURIComponent(s).slice(0, 24);
  } catch {
    return '';
  }
}
