import { batch, computed, signal } from '@preact/signals';
import type { DrawGuessView } from '@tangwong/games';
import { MEET_ZONE, type MeetChat, type MeetView, meetInitial, meetView } from '@tangwong/meeting';
import {
  type ActItem,
  AREA_ID_BASE,
  type Area,
  areaOfZone,
  type CalNotice,
  type CalOffDay,
  type CarState,
  type Channel,
  type ChatMsg,
  CLOSE_BUSY,
  CLOSE_DISPLACED,
  CLOSE_SIGNED_OUT,
  CO_OWNER_ROLE_ID,
  cleanBag,
  type Decor,
  type Desk,
  type DeskNote,
  type Dir,
  type DmMsg,
  type DmSummary,
  decodeEmoteRelay,
  decodeMoveBatch,
  decodePenRelay,
  decodeRelay,
  decodeThrowRelay,
  EMPTY_LAYOUT,
  type Emote,
  encodeEmote,
  encodeMove,
  encodePen,
  encodeThrow,
  FIGHT_GUARD_REST_MS,
  type FightBag,
  type FightState,
  type FightView,
  fightFromView,
  freshBag,
  GAME_LABELS,
  type GhMeet,
  type GhState,
  type GoneArea,
  type GoneRoom,
  HIST_PAGE,
  type HouseBadge,
  type HouseEvent,
  type HouseInfo,
  type HouseJournal,
  initialLife,
  initialOffice,
  initialSocial,
  isFightItem,
  isMeetRoomZone,
  type Layout,
  type LoanNotice,
  type LvAway,
  type LvDetail,
  type LvNotice,
  type LvPerson,
  type LvState,
  type MapVersion,
  MEETING_GPU_CAPABILITY,
  MEETING_SPEECH_TTL_MS,
  type MeetLink,
  type MeetTarget,
  type Move,
  type MusicView,
  mapOf,
  type Note,
  type NoteComment,
  type NotifyMode,
  notifyNow,
  OP_EMOTE_RELAY,
  OP_MOVE_BATCH,
  OP_PEN_RELAY,
  OP_THROW_RELAY,
  type OpenRoom,
  PERMS,
  type PeerInfo,
  type Perm,
  PING_MS,
  type Pin,
  permsOf,
  type Reactions,
  type Reminder,
  type Role,
  type RoleDef,
  type RoomNotify,
  type RtcSignal,
  roomHears,
  type SavedItem,
  type SchedItem,
  type SfuMessage,
  type SpaceClientInput,
  type SpaceServerMsg,
  STALE_MS,
  type Stroke,
  settleFight,
  type TableSummary,
  type ThreadItem,
  type ThreadSummary,
  type ThrowItem,
  type UnreadMark,
  viewLife,
  viewOffice,
  viewSocial,
  voteClosedText,
} from '@tangwong/protocol';
import type { FeedConfig, FeedLevel } from '@tangwong/protocol/team';
import { trackEvent, trackMessage } from './analytics';
import { dndUntil } from './dnd';
import { LiveSocket, readMessage } from './live-socket';
import { loanText } from './loans';
import { mentionLabel, mentionsIn, mentionsMe, plain } from './markdown';
import {
  addDmMessage,
  addRoomMessage,
  loadNotices,
  NOTICE_MAX,
  NOTICE_MAX_AGE,
  type Notice,
  type NoticeAbout,
  noticeIsAbout,
  readJoinNotices,
  readRoomNotices,
  saveNotices,
  unreadCount,
  withoutJoins,
  withoutPerson,
  writeJoinNotices,
} from './notices';
import { eraseKept, eraseKeptAlong, forgetKept, type KeptInk, keepSharers, keepStroke } from './pen-kept';
import { ChatDrafts } from './pending';
import { pollNow, tellPolls } from './poll';
import { sendQuality } from './quality';
import { toast } from './store';
import { TaskInbox } from './task-inbox';
import { randomKey, storeGet, storeSet } from './util';
import { voiceLog } from './voicecheck';

type WithoutV<T> = T extends unknown ? Omit<T, 'v'> : never;
export type OutMsg = WithoutV<SpaceClientInput>;

/** Pen events relayed from other people over a screen share (`at` is the sharer's sid). */
export type PenEvent =
  | {
      kind: 'stroke';
      sid: number;
      at: number;
      id: number;
      c: number[];
      end: boolean;
      keep: boolean;
      /** Stays until erased. */
      stay?: boolean;
      col?: number;
    }
  | { kind: 'clear'; sid: number; at: number; all?: boolean }
  | { kind: 'erase'; sid: number; at: number; c: number[]; rx: number; ry: number };

/** Render state for another person in the house. Mutated every frame; never put in a signal. */
export interface Ent extends PeerInfo {
  tx: number;
  ty: number;
  walk: number;
  moving: boolean;
  /** The way they said they face (the glide toward their spot turns the picture on the way; a sitter ends up facing this). */
  sdir?: Dir;
  say?: { text: string; until: number };
  emote?: { e: Emote; until: number };
  /** They just crossed to another map: until their first step there (or this time) nobody knows where on it they stand. */
  landing?: number;
  /** Their power while they have fight mode on, on this device's clock. */
  fight?: FightState;
  /** What they hold, and until when they guard and rest from guarding, on this device's clock. */
  fgx?: FightExtra;
}

/** The parts of a fight view that are not power: the item in hand and the guard. */
export interface FightExtra {
  item?: string;
  guardUntil: number;
  restUntil: number;
  /** A helmet and a shield worn, and when the running shoes run out. */
  hat?: boolean;
  shd?: boolean;
  fastUntil?: number;
}
export const fightExtraOf = (v: FightView | undefined, now: number): FightExtra | undefined =>
  v
    ? {
        ...(isFightItem(v.item) ? { item: v.item } : {}),
        guardUntil: v.guard ? now + v.guard : 0,
        restUntil: v.guard ? now + v.guard + FIGHT_GUARD_REST_MS : v.rest ? now + v.rest : 0,
        ...(v.hat ? { hat: true } : {}),
        ...(v.shd ? { shd: true } : {}),
        ...(v.fast ? { fastUntil: now + v.fast } : {}),
      }
    : undefined;

export type { Notice };

/** A day, or some of its time, that a new leave request is filled in with. Times are minutes of the day. */
export interface LeaveSpot {
  day: string;
  t1?: number;
  mins?: number;
}
/** What the leave window opens at: a request, a tab, or the form for a day. */
export type LeaveGoal = number | 'inbox' | 'form' | LeaveSpot;

/** What is off at this moment (ui/OffDays.tsx, ADR 0058): a few words beside each person on leave, and for the house. */
export interface OffNow {
  who: ReadonlyMap<string, string>;
  /** Short enough for the sign of a room: a holiday, or how many are on leave. */
  tag?: string;
  /** The whole of it: what it is, and which holiday or whose leave. */
  line?: [what: string, more: string];
}
export const NOTHING_OFF: OffNow = { who: new Map() };

export type ConnStatus =
  | 'connecting'
  | 'open'
  | 'retrying'
  | 'kicked'
  | 'deleted'
  | 'closed'
  /** The account is inside from another device and this one has not been let in (it is asked whether to take over). */
  | 'busy'
  /** The account moved to another device: this one was let go. */
  | 'displaced'
  /** This login was signed out from elsewhere (every device, or this browser in another tab). */
  | 'signedout';

/**
 * This device's id: random, made once and kept in localStorage (never a fingerprint). The house uses it to tell two
 * devices of one account apart; tabs of the same browser share it.
 */
export function deviceId(): string {
  let id = storeGet('tw-device', '');
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(id)) {
    id = randomKey(20);
    storeSet('tw-device', id);
  }
  return id;
}

const TAKE_KEY = 'tw-take';
/** The person chose "use this device": the page reloads and its first connection asks to take the account over. */
export function takeOverNext(houseId: string) {
  try {
    sessionStorage.setItem(TAKE_KEY, houseId);
  } catch {
    // storage disabled: the reload will ask again
  }
}
function takeOverNow(houseId: string): boolean {
  try {
    const on = sessionStorage.getItem(TAKE_KEY) === houseId;
    if (on) sessionStorage.removeItem(TAKE_KEY);
    return on;
  } catch {
    return false;
  }
}

/** Most messages of one conversation kept in memory (older pages loaded by scrolling up count too). */
const MAX_LOADED = 3000;
/** How long to wait for the house to let me into an area, and for somebody's first step on the map they crossed to. */
const AREA_WAIT_MS = 6000;
const LANDING_MS = 2000;
/** Errors of the room ownership messages (the house screen words them). */
const OWN_ERRORS = new Set([
  'desk_taken',
  'desk_busy',
  'no_desk',
  'desk_has',
  'desk_claimed',
  'desk_private',
  'room_taken',
  'has_room',
  'room_owned',
  'no_room',
  'no_offer',
  'no_knock',
  'knock_wait',
  'mt_knock_wait',
]);

export interface GuessLine {
  id: number;
  uid: string;
  name: string;
  text: string;
  ok: boolean;
  /** A guess of mine that was one letter off the word: only I see it. */
  close?: boolean;
}
/**
 * This tab's id, made once and kept for the life of the tab (a reload or a reconnect keeps it, a new tab gets its own).
 * The house uses it to replace this tab's older socket when it reconnects, instead of showing the person twice.
 *
 * "Duplicate tab" (and a tab opened by a link from this one) copies sessionStorage, so two live tabs can start with the
 * same id; the house then takes each one's socket as the ghost of the other and the two kick each other forever. So a
 * tab holds a Web Lock named after its id for as long as the page lives, and a tab that finds the id already held by
 * another page takes a new one. `tabReady` settles once that is decided; the first socket waits for it.
 */
let tabId = '';
let tabSettled = false;
const tabReady: Promise<void> = (async () => {
  try {
    tabId = sessionStorage.getItem('tw-tab') ?? '';
    if (!tabId) {
      tabId = randomKey(16);
      sessionStorage.setItem('tw-tab', tabId);
    }
    const locks = navigator.locks;
    if (!locks) return;
    // true when this page now holds the lock on `id` (kept until the page goes away)
    const hold = (id: string) =>
      new Promise<boolean>((done) => {
        void locks
          .request(`tw-tab-${id}`, { ifAvailable: true }, (lock) => {
            done(!!lock);
            return lock ? new Promise<void>(() => undefined) : undefined;
          })
          .catch(() => done(true));
      });
    // a reload may reach this before the old page has let go of the id: look twice before giving it up
    if (await hold(tabId)) return;
    await new Promise((r) => setTimeout(r, 150));
    if (await hold(tabId)) return;
    tabId = randomKey(16);
    sessionStorage.setItem('tw-tab', tabId);
    await hold(tabId);
  } catch {
    // storage or locks blocked: the id lasts until the page reloads
  } finally {
    if (!tabId) tabId = randomKey(16);
    tabSettled = true;
  }
})();
const tabKey = (): string => tabId;

const ALL_PERMS: ReadonlySet<Perm> = new Set(PERMS);

/**
 * One live connection to a house (SpaceDO). Owns UI signals (roster, chat, board, schedule, tables)
 * and the per-frame render state of other people. Reconnects with backoff.
 */
/** A meeting room nobody has acted in yet. */
const FRESH_MEET: MeetView = meetView(meetInitial(), Date.now());

const powerOf = (s: FightState, now: number): number => settleFight(s, now).hp;

/** A measured clock holds this long, and only an answer this quick is a measurement. */
const CLOCK_TRUST_MS = 10 * 60_000;
const CLOCK_TRIP_MS = 2_000;

export class HouseSession {
  readonly social = signal(viewSocial(initialSocial(), '', Date.now()));
  readonly life = signal(viewLife(initialLife(), '', Date.now()));
  readonly office = signal(viewOffice(initialOffice(), '', Date.now(), ''));
  readonly drafts = new ChatDrafts();
  readonly status = signal<ConnStatus>('connecting');
  readonly house = signal<HouseInfo | null>(null);
  readonly role = signal<Role>('member');
  readonly sid = signal(0);
  readonly roster = signal<PeerInfo[]>([]);
  /** The task boards (ADR 0038): every `tk.*` message and `tk_*` error goes to this store. */
  readonly tasks = new TaskInbox((m) => this.send(m as unknown as OutMsg));
  readonly chat = signal<ChatMsg[]>([]);
  /** Messages to the people nearby: kept only in this tab (the server stores none), newest last. */
  readonly nearChat = signal<ChatMsg[]>([]);
  /** The people a message to the people nearby would reach right now (the map engine keeps it up to date). */
  readonly nearTo = signal<{ uid: string; name: string; sid: number }[]>([]);
  /** The chat is aimed at the people nearby: the map shows how far that reaches. */
  readonly nearAim = signal(false);
  /** Chat rooms this person can see, and the messages of each room once it was opened. */
  readonly channels = signal<Channel[]>([]);
  /** Every open room of the house, as last asked for (the list of all rooms). */
  readonly openRooms = signal<OpenRoom[] | null>(null);
  /** The areas beside the house (ADR 0053), and the one I am in (0 = the house). */
  readonly areas = signal<Area[]>([]);
  readonly area = signal(0);
  /** The house's own furniture, also while I am out in an area: its desks and tables stand on it. */
  readonly homeDecor = signal<Decor[]>([]);
  private readonly areaDecor = signal<Decor[]>([]);
  /** What stands in the areas I am not in, as last asked for (`area.look`): for their pictures only. */
  readonly areaLooks = signal<Readonly<Record<number, Decor[]>>>({});
  /** The furniture of the map I am on. */
  readonly decor = computed(() => (this.area.value ? this.areaDecor : this.homeDecor).value);
  /** Land, rooms and corridors built on top of the first house. */
  readonly layout = signal<Layout>(EMPTY_LAYOUT);
  /** Deleted rooms that can still be brought back, as last asked for (`room.gone`, by the build panel). */
  readonly roomsGone = signal<GoneRoom[]>([]);
  /** The first house's map version: from the house's own answer first (HouseView.map), then from the welcome. */
  readonly map = signal<MapVersion>('v1');
  /** Something the room builder did, for the build panel (its toasts and the undo of a delete). */
  onLayout?: (m: Extract<SpaceServerMsg, { t: 'layout' }>) => void;
  /** The house's answer to a `decor.delMany` or `decor.undo` (what went through and what did not). */
  onDecorResult?: (m: Extract<SpaceServerMsg, { t: 'decor.result' }>) => void;
  /** The house refused a room-builder change: why. */
  onLayoutError?: (reason: string) => void;
  // ---- desks ----
  /** Desks with an owner or someone sitting. */
  readonly desks = signal<Desk[]>([]);
  /** The office chair I sit at as a desk (0 when none). */
  readonly myDesk = signal(0);
  /** Notes stuck on desks: every public one, and my own private ones (the house sends no one else's). */
  readonly deskNotes = signal<DeskNote[]>([]);
  /** Desks offered to me by their owner, waiting for accept or decline. */
  readonly deskOffers = signal<{ id: number; by: string }[]>([]);
  /** The house sat me down at a desk (its chair id) or stood me up (0; `out` names the owner who took it back). */
  onDeskMe?: (id: number, out?: string) => void;
  // ---- room ownership ----
  /** Rooms I was let into: room id to the time (my clock) the pass runs out. A pass is spent when I walk in. */
  readonly passes = signal<ReadonlyMap<number, number>>(new Map());
  hasPass(room: number): boolean {
    return (this.passes.value.get(room) ?? 0) > Date.now();
  }
  spendPass(room: number) {
    if (!this.passes.value.has(room)) return;
    const next = new Map(this.passes.value);
    next.delete(room);
    this.passes.value = next;
  }
  /** Knocks on my locked rooms waiting for my answer. */
  readonly knocks = signal<{ id: number; from: number; name: string; at: number }[]>([]);
  /** The latest answer to my own knock (or that I knocked and am waiting). */
  readonly knocked = signal<{
    id: number;
    result: 'wait' | 'allow' | 'deny' | 'away' | 'busy';
    name: string;
    at: number;
  } | null>(null);
  /** Rooms offered to me by their owner, waiting for accept or decline. */
  readonly offers = signal<{ id: number; by: string }[]>([]);
  // ---- the meeting room's lock ----
  /**
   * Knocks on the locked meeting room I am in, for the people inside (anyone of them may answer). `zone` is the meeting
   * room: "meet" (the built-in one) or a built room's zone, rm<id>.
   */
  readonly meetKnocks = signal<{ from: number; name: string; at: number; zone: string }[]>([]);
  /** The latest answer to my own knock on a meeting room (or that I knocked and am waiting); `name` answered. */
  readonly meetKnocked = signal<{
    result: 'wait' | 'allow' | 'deny' | 'busy';
    name: string;
    at: number;
    zone: string;
  } | null>(null);
  /** Meeting room (zone) to the time (my clock) I may walk into it while locked: let in after a knock, or back after a drop. */
  readonly meetPasses = signal<ReadonlyMap<string, number>>(new Map());
  hasMeetPass(zone: string = MEET_ZONE): boolean {
    return (this.meetPasses.value.get(zone) ?? 0) > Date.now();
  }
  /** Pass given (until: my clock) or spent (0) for a meeting room. */
  setMeetPass(zone: string, until: number) {
    const next = new Map(this.meetPasses.value);
    if (until > 0) next.set(zone, until);
    else if (!next.delete(zone)) return;
    this.meetPasses.value = next;
  }
  /** I stepped into the locked meeting room without a pass and the house sent me back. */
  onMeetDenied?: (zone: string) => void;
  /** Somebody knocked on a room of mine, or on the meeting room I am in (for the knocking sound). */
  onRoomKnock?: (who: { uid: string; name: string }, meet: boolean) => void;
  /** I walked into a locked room without a pass and the house sent me back. */
  onRoomDenied?: (room: number) => void;
  /** Somebody inside had just locked the whisper room and the house sent me back. */
  onZoneDenied?: (zone: string) => void;
  /** Any message from the house was handled (the map's idle frame loop looks at once instead of at its next turn). */
  onTraffic?: () => void;
  /** The house said no to an ownership change or a knock: the code (and seconds to wait). */
  onOwnError?: (code: string, reason?: string) => void;
  /** The house's roles, and the ids of the roles each member holds (members with none are left out). */
  readonly roleDefs = signal<RoleDef[]>([]);
  readonly memberRoles = signal<Record<string, string[]>>({});
  /** Absent on older houses. Other people's private journals are never on this socket. */
  readonly journal = signal<HouseJournal | undefined>(undefined);
  readonly memberBadges = signal<Record<string, HouseBadge>>({});
  /** What this person (or another) may do: the owner everything, a member what their roles add up to. Reads signals, so a render that asks follows changes. */
  permsOf(uid: string): ReadonlySet<Perm> {
    if (uid === this.house.value?.owner || (uid === this.uid && this.role.value === 'owner')) return ALL_PERMS;
    return permsOf(this.roleDefs.value, this.memberRoles.value[uid] ?? []);
  }
  isCoOwner(uid = this.uid): boolean {
    return this.memberRoles.value[uid]?.includes(CO_OWNER_ROLE_ID) ?? false;
  }
  can(perm: Perm): boolean {
    return this.permsOf(this.uid).has(perm);
  }
  /** Does this person hold any role (or own the house)? */
  isStaff(uid: string): boolean {
    return this.permsOf(uid).size > 0;
  }
  readonly roomChat = signal<Record<number, ChatMsg[]>>({});
  /** Messages not read yet in the whole-house chat (key 0) and in each chat room (by id). */
  readonly roomUnread = signal<Record<number, number>>({});
  /** Private conversations of this person (newest first) and the messages loaded for each person. */
  readonly dms = signal<DmSummary[]>([]);
  /** Pinned messages per conversation ('room:<id>' or 'dm:<uid>'), this person's saved messages and "unread from here" markers. */
  /** Paging state per conversation: older messages exist, newer ones are not loaded (after a jump), a page is on its way. */
  readonly histMeta = signal<Record<string, { older: boolean; newer: boolean; loading: boolean }>>({});
  readonly pins = signal<Record<string, Pin[]>>({});
  /** Threads that were opened: parent and replies, by 'room:<id>:<parent>' or 'dm:<uid>:<parent>'. */
  readonly threadStore = signal<
    Record<string, { root: ChatMsg | DmMsg | null; msgs: (ChatMsg | DmMsg)[]; th?: ThreadSummary }>
  >({});
  /** The threads this person follows, and their activity feed. */
  readonly followed = signal<ThreadItem[]>([]);
  readonly act = signal<{ items: ActItem[]; unread: number }>({ items: [], unread: 0 });
  /** How loud each chat room is for me (only rooms I set), kept by the server. */
  readonly roomNotify = signal<RoomNotify[]>([]);
  readonly saved = signal<SavedItem[]>([]);
  /** My messages waiting to be posted. */
  readonly sched = signal<SchedItem[]>([]);
  readonly marks = signal<UnreadMark[]>([]);
  /** Open a conversation, and scroll to a message in it when `id` is given. */
  readonly jump = signal<{ ch?: number; dm?: string; id?: number } | null>(null);
  /** A board note to scroll to with its comments open, when the board opens from a bell notice. */
  readonly openNote = signal<number | null>(null);
  readonly dmChat = signal<Record<string, DmMsg[]>>({});
  /** All unread chat: the rooms and the private conversations (the badge on the dock). */
  readonly unread = computed(
    () =>
      Object.values(this.roomUnread.value).reduce((n, c) => n + c, 0) +
      this.dms.value.reduce((n, d) => n + d.unread, 0) +
      this.act.value.unread +
      this.followed.value.reduce((n, t) => n + t.unread, 0),
  );
  /** The conversation on screen ('room:<id>' or 'dm:<uid>'), or null when none is; its messages count as read. */
  viewing: string | null = null;
  /** A private message came in that nobody is looking at: (sender name, text). */
  onDm?: (name: string, text: string, msg: DmMsg) => void;
  /** A live message from someone else in the house chat (ch 0) or a room that nobody is looking at; `mention` when it names me. */
  onRoomChat?: (info: { ch: number; mention: boolean; msg: ChatMsg }) => void;
  readonly notes = signal<Note[]>([]);
  /** The comments of the notes whose thread was opened (by note id). */
  readonly threads = signal<Record<number, NoteComment[]>>({});
  /** The house's shared music queue (null until the house sends it) and who (uids) listens to it. */
  readonly music = signal<MusicView | null>(null);
  readonly musicWho = signal<string[]>([]);
  /**
   * Server time minus this screen's clock. A music message gives a first estimate, which is behind by however long
   * the message took to be read (a slow network, a busy or frozen page); `syncClock` measures it.
   */
  musicOffset = 0;
  /** `performance.now()` of the latest measurement: while it holds, messages do not move the clock. */
  private clockAt = -Infinity;
  /** A song was dropped because it cannot be played outside YouTube. */
  onMusicSkip?: () => void;
  readonly events = signal<HouseEvent[]>([]);
  readonly tables = signal<TableSummary[]>([]);
  readonly clubRevision = signal(0);
  /** Set with status 'busy' or 'displaced': the other side is a tab of this same device. */
  otherTab = false;
  readonly notices = signal<Notice[]>([]);
  // Until the server lists my visible rooms, never expose cached room names or links.
  /** What this person asked to be reminded of (read when the bell's list opens). */
  readonly reminds = signal<Reminder[]>([]);

  readonly visibleNotices = computed(() => {
    const allowed = new Set(this.channels.value.map((c) => c.id));
    return this.notices.value.filter((n) => n.target?.k !== 'conv' || !n.target.ch || allowed.has(n.target.ch));
  });
  readonly unseen = computed(
    () =>
      unreadCount(this.visibleNotices.value) +
      this.tasks.notices.value.unread +
      this.lvNotices.value.unread +
      this.calNotices.value.unread,
  );
  /** Rooms left on their default put their messages in the bell too (a choice in the bell's settings). */
  readonly roomNotices = signal(readRoomNotices());
  /** Whether someone coming into the house goes in the bell (a choice in the bell's settings). */
  readonly joinNotices = signal(true);
  readonly strokeRev = signal(0);
  strokes: Stroke[] = [];
  /** Draw & guess: the game as this member may see it, its guesses, and the current drawing. */
  readonly dg = signal<DrawGuessView | null>(null);
  readonly dgLog = signal<GuessLine[]>([]);
  /** Who has the draw & guess board open without playing (the server tells only tabs that have it open). */
  readonly dgWatchers = signal<{ uid: string; name: string }[]>([]);
  dgStrokes: Stroke[] = [];
  onDgStroke?: (s: Stroke | null) => void;
  /** The meeting room as every member sees it, and its whiteboard (loaded when someone opens it). */
  readonly meet = signal<MeetView | null>(null);
  /** The meeting rooms built from the ห้องประชุม ready-made room, by zone id (rm<id>). */
  readonly meets = signal<Readonly<Record<string, MeetView>>>({});
  /**
   * The meeting room I am in (its board, chat, knocks and stand-up are the ones shown), as a zone id. Meeting messages I
   * send without naming a room go to this one. Stays on the last room when I walk out.
   */
  readonly meetAt = signal(MEET_ZONE);
  /** Sending action items to a task board: what may be chosen, where the sent ones are, and when to ask again. */
  readonly meetTargets = signal<MeetTarget[] | null>(null);
  readonly meetLinks = signal<{ zone: string; links: MeetLink[] } | null>(null);
  readonly meetStale = signal(0);
  /** The room whose plans for the task board changed last (counted, so the same room twice is seen), and the open one. */
  readonly meetPlanned = signal<{ zone: string; n: number } | null>(null);
  readonly openPlan = signal<number | null>(null);
  /** One meeting room's state: the built-in room ("meet") or a built one. */
  viewOf(zone: string): MeetView | null {
    if (zone === MEET_ZONE) return this.meet.value;
    // a room the house has not told about yet (just placed) is an empty meeting until it does
    return this.meets.value[zone] ?? (isMeetRoomZone(this.layout.value, zone) ? FRESH_MEET : null);
  }
  meetStrokes: Stroke[] = [];
  onMeetStroke?: (s: Stroke | null) => void;
  /** The meeting chat (people in the room only), messages not read yet, and whether it is on screen. */
  readonly meetChat = signal<MeetChat[]>([]);
  /** The GitHub feed of each meeting room I asked about: what it shows, and what reaches me. */
  readonly feeds = signal<
    Record<string, { on: boolean; cfg: FeedConfig; level: FeedLevel; admin: boolean; member: boolean }>
  >({});
  /** What the house knows about its GitHub link (and, for a room asked about, that room's feeds): ADR 0040. */
  readonly gh = signal<GhState | null>(null);
  /** Leave requests (ADR 0043): my view once the form was opened, and the entry button's small facts. */
  readonly lv = signal<LvState | null>(null);
  readonly lvBadge = signal<{ on: boolean; wait: number; news: number }>({ on: false, wait: 0, news: 0 });
  readonly lvNotices = signal<{ items: LvNotice[]; unread: number }>({ items: [], unread: 0 });
  /** The newest refusal of a leave action (`n` makes the same code count again). */
  readonly lvError = signal<{ code: string; n: number } | null>(null);
  /** "Who is away" for the range last asked, and the CSV the Worker last made (`n` tells a new one). */
  readonly lvAway = signal<{ from: string; to: string; rows: LvAway[] } | null>(null);
  readonly lvCsv = signal<{ name: string; text: string; n: number } | null>(null);
  /** One request with everything about it, the members I may file for, and what the leave window opens at (ADR 0056). */
  readonly lvReq = signal<LvDetail | null>(null);
  readonly lvPeople = signal<LvPerson[] | null>(null);
  readonly openLeave = signal<LeaveGoal | null>(null);
  /** The calendar (ADR 0057): what the bell says about it, how often it changed since I looked, and what it opens at. */
  readonly calNotices = signal<{ items: CalNotice[]; unread: number }>({ items: [], unread: 0 });
  readonly calMoved = signal(0);
  readonly openCal = signal<{ id: number; own?: string } | null>(null);
  /** The days off from today on, as the house tells them, and what of them counts now. */
  readonly offDays = signal<CalOffDay[]>([]);
  readonly off = signal(NOTHING_OFF);
  /** The name of a person, or of a room or desk of theirs, with the leave they are on today. */
  named(name: string, uid: string | undefined): string {
    const off = this.off.value.who.get(uid ?? '');
    return off ? `${name} · ${off}` : name;
  }
  /** The first rows of the CSV the export page would make (see `lv.csvpeek`). */
  readonly lvPeek = signal<{ period: number; type?: number; uid?: string; rows: string[][] } | null>(null);
  /** The chat rooms each meeting room shows GitHub cards from (ADR 0040). */
  readonly ghMeet = signal<Record<string, GhMeet>>({});
  readonly speechEnabled = signal(false);
  readonly speechMode = signal<'cloud' | 'local'>(
    storeGet<string>('tw-speech-mode', 'cloud') === 'local' ? 'local' : 'cloud',
  );
  readonly transcript = signal<MeetChat[]>([]);
  readonly moreTranscript = signal(false);
  private speechRoom = '';
  readonly liveCaptions = signal(false);
  readonly liveLine = signal<MeetChat | null>(null);
  readonly missingSpeech = signal(false);
  private speechEpoch = 0;
  private readonly speechPages = new Map<string, (m?: Extract<SpaceServerMsg, { t: 'mt.transcript' }>) => void>();

  /** Download separately so a long history never expands the mounted transcript or replaces live lines. */
  async downloadTranscript(from: number, until: number, signal: AbortSignal, progress: (n: number) => void) {
    const room = this.speechRoom;
    const sid = this.sid.peek();
    const epoch = this.speechEpoch;
    const rows: MeetChat[] = [];
    let before = Number.MAX_SAFE_INTEGER;
    const check = () => {
      if (
        signal.aborted ||
        this.speechEpoch !== epoch ||
        !room ||
        !this.open ||
        !this.speechEnabled.peek() ||
        this.speechRoom !== room ||
        this.sid.peek() !== sid
      )
        throw new Error('speech_closed');
    };
    for (;;) {
      check();
      const token = crypto.randomUUID();
      const page = await new Promise<Extract<SpaceServerMsg, { t: 'mt.transcript' }>>((resolve, reject) => {
        const timeout = setTimeout(cancel, 15000);
        const complete = (page?: Extract<SpaceServerMsg, { t: 'mt.transcript' }>) => {
          clearTimeout(timeout);
          this.speechPages.delete(token);
          signal.removeEventListener('abort', cancel);
          if (page) resolve(page);
          else reject(new Error('speech_interrupted'));
        };
        function cancel() {
          complete();
        }
        signal.addEventListener('abort', cancel, { once: true });
        this.speechPages.set(token, complete);
        this.send({ t: 'mt.transcript.sync', room, before, download: { token, from, until } });
      });
      check();
      for (const line of page.msgs) {
        if (line.at >= from && line.at < until && line.id < before) rows.push(line);
      }
      progress(rows.length);
      const next = page.msgs[0]?.id;
      if (!page.more) break;
      if (!next || next >= before) throw new Error('speech_interrupted');
      before = next;
      // Leave room in the shared socket's rate budget for movement, voice and chat.
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    const cutoff = this.serverNow() - MEETING_SPEECH_TTL_MS;
    return rows.filter((m) => m.at > cutoff).sort((a, b) => a.at - b.at || a.id - b.id);
  }

  setSpeechMode(mode: 'cloud' | 'local') {
    this.speechMode.value = mode;
    storeSet('tw-speech-mode', mode);
  }

  loadTranscript(room?: string) {
    if (!this.speechEnabled.peek()) return;
    if (room) this.speechRoom = room;
    if (!this.speechRoom) return;
    // IDs reflect receipt order. Sort the displayed text by utterance time, even for slow recognizers.
    const before = room
      ? undefined
      : this.transcript.peek().reduce((n, m) => Math.min(n, m.id), Number.MAX_SAFE_INTEGER);
    this.send({ t: 'mt.transcript.sync', room: this.speechRoom, before });
  }

  async submitSpeech(room: string, sid: number, payload: ArrayBuffer | string, signal: AbortSignal, startedAt: number) {
    const clip = crypto.randomUUID();
    const local = typeof payload === 'string';
    for (let attempt = 0; ; attempt++) {
      if (signal.aborted || !this.open || this.sid.peek() !== sid || this.speechRoom !== room)
        throw new Error('speech_closed');
      let response: Response;
      try {
        response = await fetch(`/api/houses/${this.id}/meeting-speech`, {
          method: 'POST',
          signal,
          headers: {
            'Content-Type': local ? 'application/json' : 'application/octet-stream',
            ...(local ? {} : { 'X-Meeting-ASR': MEETING_GPU_CAPABILITY }),
            'X-Meeting-Session': String(sid),
            'X-Meeting-Room': room,
            'X-Meeting-Clip': clip,
            'X-Meeting-Age': String(Math.max(0, Date.now() - startedAt)),
          },
          body: local ? JSON.stringify({ text: payload }) : payload,
        });
      } catch (e) {
        // The server deduplicates this clip ID even if the first response was lost.
        if (signal.aborted || attempt >= 2 || !(e instanceof TypeError)) throw e;
        await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
        continue;
      }
      if (response.ok) return;
      if (response.status === 409 && !local) throw new Error('speech_quota');
      if (attempt >= 2 || ![429, 502, 503, 504].includes(response.status)) throw new Error('speech_failed');
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }

  private pruneTranscript() {
    const lines = this.transcript.peek(),
      cut = this.serverNow() - MEETING_SPEECH_TTL_MS;
    if (lines.length && lines[0]!.at <= cut) this.transcript.value = lines.filter((m) => m.at > cut);
  }

  /** Older meeting chat messages exist on the server (shown as a button at the top). */
  readonly meetChatMore = signal(false);
  readonly meetUnread = signal(0);
  meetChatOpen = false;
  onEmote?: (sid: number, e: Emote) => void;
  /** Around New Year: every reaction in the house, mine too, sends up a firework. */
  onSky?: (sid: number, e: Emote) => void;
  /** My power while my fight mode is on (null while it is off), on this device's clock. */
  readonly fightMe = signal<FightState | null>(null);
  /** A hit landed, on me or on someone I can see. */
  onFightHit?: (from: number, to: number, item?: string, dmg?: number) => void;
  /** ms from now until a shot that hit is felt (the thing has to fly there); 0 = at once. */
  fightHitDelay?: (from: number, to: number, item?: string) => number;
  /** Someone used a thing (also when it missed): draw the swing or the flight. */
  onFightSwing?: (from: number, item: string) => void;
  /** My bag (slots and uses left), my chips after the last buy, and why the last buy was refused. */
  readonly fightBag = signal<FightBag>(freshBag());
  readonly fightChips = signal<number | null>(null);
  readonly fightBuyError = signal<string | null>(null);
  /** What I hold and how I guard, from my own view. */
  readonly fightMeX = signal<FightExtra | undefined>(undefined);
  /** Views of a shared screen listen here for other people's pen strokes. */
  readonly penSubs = new Set<(e: PenEvent) => void>();
  /** The lines that stay, per sharer: kept here so that switching views does not lose them. */
  readonly penKept: KeptInk = new Map();
  /** Sharers (sid) who turned drawing off for others; a sharer not listed allows it. */
  readonly penClosed = signal<ReadonlySet<number>>(new Set());
  /** Sharers whose pen ink is already in the shared picture (they share their own tab): do not redraw it. */
  readonly penFull = signal<ReadonlySet<number>>(new Set());
  readonly ents = new Map<number, Ent>();
  chatOpen = false;

  holdForClip?: () => (() => void) | undefined;
  onWelcome?: () => void;
  onSfu?: (m: SfuMessage) => void;
  onRtc?: (from: number, data: RtcSignal) => void;
  onStroke?: (s: Stroke | null) => void;
  onThrow?: (from: number, to: number, item: ThrowItem) => void;
  onKnock?: (from: number) => void;
  /** Someone pokes me ("เรียก"): they want to talk. */
  onPoke?: (from: number) => void;
  /** Someone I poked answered "เดี๋ยวก่อน". */
  onPokeReply?: (from: number, ack?: boolean) => void;
  /** My poke was refused: `poke_wait` (seconds left in `reason`) or `no_target` (not here any more). */
  onPokeError?: (code: 'poke_wait' | 'talk_wait' | 'no_target', reason?: string) => void;
  /** Where my call to someone away has got to. */
  onCallState?: (uid: string, state: 'sent' | 'opened' | 'dnd', sid?: number) => void;
  /** Calls I missed while I was away, as the welcome told them; the screen takes them. */
  readonly missedCalls = signal<{ uid: string; name: string; at: number }[]>([]);
  /** Something happened to one of my chip loans (it is in the notices already). */
  onLoan?: (n: LoanNotice) => void;
  /** One-to-one talk messages from someone (ask, yes, no, end). */
  onTalk?: (from: number, op: 'ask' | 'yes' | 'no' | 'end') => void;
  /** Someone invites me to a game table (ask), answered my invitation (yes, no) or withdrew theirs (end). */
  onGameInvite?: (from: number, table: string, op: 'ask' | 'yes' | 'no' | 'end') => void;
  /** My game invitation was refused: `invite_wait` (seconds left in `reason`), `no_target` or `no_table`. */
  onInviteError?: (code: string, reason?: string) => void;
  /** My ring, call or invitation was refused: that person asked not to be disturbed until this time. */
  onDndRefused?: (until: number) => void;
  onLeave?: (sid: number) => void;
  /** Called when a reconnected socket receives a new session id (stale P2P links from the old sid must be dropped). */
  onReset?: () => void;
  /** Talk groups running in the house: group id to the sids of the people who joined. */
  readonly groups = signal<ReadonlyMap<number, number[]>>(new Map());
  /** The cars that people sit in, by furniture id. */
  readonly cars = signal<ReadonlyMap<number, CarState>>(new Map());
  /** The house did not take where I drove: the car is here (a new object each time). */
  readonly carBack = signal<{ id: number; x: number; y: number; turn: number } | null>(null);
  /** Deleted areas that can still be brought back, and the owner's name for the house's own area. */
  readonly areasGone = signal<GoneArea[]>([]);
  readonly homeName = signal('');
  /** What an area is called (0 = the house). */
  areaName(id: number): string {
    return id ? (this.areas.value.find((a) => a.id === id)?.name ?? 'พื้นที่อื่น') : this.homeName.value || 'ในบ้าน';
  }
  /** Which area the writer of a chat message was in when it came in, where that was not mine (message id → name). */
  readonly chatArea = new Map<number, string>();
  /** Someone invited me to a talk group. */
  onGroupInvite?: (m: { id: number; from: number; members: number[] }) => void;
  /** Group messages replace the map. Preserve first-match order even across overlapping updates. */
  readonly groupBySid = computed(() => {
    const groups = new Map<number, { id: number; members: number[] }>();
    for (const [id, members] of this.groups.value) {
      const group = { id, members };
      for (const sid of members) if (!groups.has(sid)) groups.set(sid, group);
    }
    return groups;
  });

  /** The group I am in (its id and members), or null. */
  myGroup(): { id: number; members: number[] } | null {
    return this.groupBySid.value.get(this.sid.value) ?? null;
  }

  quality = false;
  /** The house takes `net` traffic reports (it said so in welcome). */
  net = false;
  private joined = false;
  private attemptAt = 0;
  private unanswered = 0;
  private readonly link = new LiveSocket({
    initialMs: 800,
    maxMs: 15_000,
    onAttempt: () => {
      this.attemptAt = performance.now();
    },
    onOpen: (ws) => {
      this.binPen = false;
      this.unanswered = 0;
      // Count actual pings rather than elapsed wall time: a sleeping tab may skip whole intervals.
      const ping = () => {
        if (this.link.open !== ws) return;
        if (this.unanswered * PING_MS >= STALE_MS) return this.link.expire(ws);
        this.unanswered++;
        this.pruneTranscript();
        ws.send('ping');
      };
      ping();
      this.pinger = setInterval(ping, PING_MS);
    },
    onMessage: (data) => {
      this.unanswered = 0;
      if (data === 'pong') return;
      if (typeof data === 'string') {
        const message = readMessage<SpaceServerMsg>(data);
        if (!message) return;
        this.handle(message);
      } else this.relay(data);
      this.onTraffic?.();
    },
    onRelease: () => {
      voiceLog('ws-rel', this.sid.peek());
      this.onSfu?.({ v: 1, t: 'sfu.room', room: null });
      if (this.pinger !== null) clearInterval(this.pinger);
      this.pinger = null;
      tellPolls(false);
      for (const answer of this.asks.values()) answer(null);
      this.asks.clear();
      this.areaWait?.answer(false);
      for (const answer of this.aroundWaiters.values()) answer(false);
    },
    retry: (code) => {
      if (code === 4003 || code === 4004) {
        this.drafts.clear();
        this.setNotices([]);
        this.status.value = code === 4003 ? 'kicked' : 'deleted';
        return false;
      }
      if (code === CLOSE_BUSY || code === CLOSE_DISPLACED) {
        this.status.value = code === CLOSE_BUSY ? 'busy' : 'displaced';
        return false;
      }
      if (code === CLOSE_SIGNED_OUT) {
        this.status.value = 'signedout';
        return false;
      }
      this.status.value = 'retrying';
      return true;
    },
  });

  private pinger: ReturnType<typeof setInterval> | null = null;
  private stopped = false;
  private noticeId = 0;
  private guessId = 0;

  constructor(
    readonly id: string,
    readonly uid: string,
    map?: MapVersion,
  ) {
    this.map.value = mapOf(map);
    this.joinNotices.value = readJoinNotices(id, uid);
    this.notices.value = loadNotices(id, uid);
    this.noticeId = this.notices.value.reduce((m, n) => Math.max(m, n.id), 0);
    // Drop room-only data before the new room's chat and drawing history arrive.
    // The room signal lives for this session and forMyMeeting ignores late frames.
    this.meetAt.subscribe(() => this.clearMeetingContent());
  }

  clearMeetingContent() {
    this.speechRoom = '';
    this.missingSpeech.value = false;
    this.liveCaptions.value = false;
    this.liveLine.value = null;
    this.speechEpoch++;
    for (const cancel of this.speechPages.values()) cancel();
    this.transcript.value = [];
    this.moreTranscript.value = false;
    this.meetChat.value = [];
    this.meetChatMore.value = false;
    this.meetUnread.value = 0;
    this.meetStrokes = [];
    this.onMeetStroke?.(null);
  }

  private waitingTab = false;
  connect() {
    this.stopped = false;
    if (!tabSettled) {
      // the tab id is still being claimed (a moment at page start)
      if (!this.waitingTab) {
        this.waitingTab = true;
        void tabReady.then(() => {
          this.waitingTab = false;
          if (!this.stopped) this.connect();
        });
      }
      return;
    }
    this.status.value = 'connecting';
    // "use this device" counts for the first attempt only: a later reconnect must not take the account back
    this.link.connect(
      () =>
        `/api/houses/${this.id}/ws?tab=${tabKey()}&dev=${deviceId()}${takeOverNow(this.id) ? '&take=1' : ''}&bin=1&batch=1`,
    );
  }

  /**
   * The page is back on screen (or back online). Phones freeze background tabs, so the socket may be gone
   * or silently dead: reconnect at once instead of waiting out the backoff, and after a long absence
   * start a fresh connection even if the old one still looks open. A computer keeps a hidden tab running
   * (`frozen` false), so an open socket there is alive: a fresh one would only make the house forget me for a
   * moment (the music stops and reloads, calls start over).
   */
  wake(awayMs: number, frozen = true) {
    if (
      this.stopped ||
      this.status.value === 'kicked' ||
      this.status.value === 'deleted' ||
      this.status.value === 'busy' ||
      this.status.value === 'displaced' ||
      this.status.value === 'signedout'
    )
      return;
    const skip = (this.link.connecting || this.open) && (awayMs < 20_000 || !frozen);
    voiceLog('ws-wake', Number.isFinite(awayMs) ? Math.round(awayMs) : 'inf', frozen, this.open, skip);
    if (skip) return;
    this.connect();
  }

  close() {
    this.drafts.clear();
    this.stopped = true;
    this.link.close();
    this.status.value = 'closed';
  }

  get open() {
    return this.link.open !== null;
  }

  send(msg: OutMsg) {
    // a meeting message that names no room is for the meeting room I am in (the built-in room needs no name)
    if (msg.t.startsWith('mt.') && !('room' in msg) && this.meetAt.peek() !== MEET_ZONE)
      msg = { ...msg, room: this.meetAt.peek() } as OutMsg;
    const ws = this.link.open;
    if (!ws) return;
    trackMessage(msg.t);
    this.trackKeptInk(msg);
    // a pen batch goes binary once the server has said it understands it (an older server would drop the frame)
    if (this.binPen && msg.t === 'pen' && !msg.stay) ws.send(encodePen(msg));
    else if (this.binPen && msg.t === 'throw') ws.send(encodeThrow(msg));
    else if (this.binPen && msg.t === 'emote') ws.send(encodeEmote(msg.e));
    else ws.send(JSON.stringify({ v: 1, ...msg }));
  }

  /**
   * Go to an area (0 = the house). True once I am there: `area` and `decor` are then those of the new map. False when it is
   * gone, or when the house does not answer (I stay where I am).
   */
  goArea(id: number): Promise<boolean> {
    if (id === this.area.peek()) return Promise.resolve(true);
    return this.open ? this.askArea(id) : Promise.resolve(false);
  }

  private areaWait: { id: number; answer: (there: boolean) => void } | null = null;
  private askArea(id: number): Promise<boolean> {
    this.areaWait?.answer(false);
    return new Promise((done) => {
      const wait = {
        id,
        answer: (there: boolean) => {
          clearTimeout(late);
          if (this.areaWait === wait) this.areaWait = null;
          done(there);
        },
      };
      const late = setTimeout(wait.answer, AREA_WAIT_MS, false);
      this.areaWait = wait;
      this.send({ t: 'area.go', id });
    });
  }

  /** Furniture came, changed or went. Everybody hears of the house's; an area's pieces have ids of their own. */
  private putDecor(come: Decor[], gone: number[]) {
    const ids = new Set([...gone, ...come.map((d) => d.id)]);
    if (!ids.size) return;
    const list = [...ids].some((id) => id > AREA_ID_BASE) ? this.areaDecor : this.homeDecor;
    list.value = [...list.value.filter((d) => !ids.has(d.id)), ...come].sort((a, b) => a.id - b.id);
  }

  /** What I send changes the lines that stay: my own strokes, my erasing, and the end of my share. */
  private trackKeptInk(msg: OutMsg) {
    const me = this.sid.peek();
    if (msg.t === 'pen' && msg.stay) keepStroke(this.penKept, { sid: me, ...msg });
    else if (msg.t === 'pen.clear') {
      if (msg.all) this.penKept.delete(msg.at);
      else eraseKept(this.penKept, msg.at, me);
    } else if (msg.t === 'pen.erase') eraseKeptAlong(this.penKept, msg.at, me, msg);
    else if (msg.t === 'pen.cfg' && msg.open === false) keepSharers(this.penKept, me);
    else if (msg.t === 'state' && msg.share !== undefined && !msg.share) this.penKept.delete(me);
  }

  /** The server of this connection understands the binary frames (pen, throw, emote: its welcome says so). */
  private binPen = false;

  sendMove(m: Move) {
    this.link.open?.send(encodeMove(m));
  }

  peer(sid: number): Ent | undefined {
    return this.ents.get(sid);
  }

  /** The page is on screen and has the keyboard focus (the person is here, not on another tab or app). */
  private tabFocused() {
    return typeof document !== 'undefined' && document.visibilityState === 'visible' && document.hasFocus();
  }

  /** A live chat message made a sound's worth of news unless it is mine or that room is open on a tab being looked at. */
  private roomHeard(room: number, msg: ChatMsg) {
    if (msg.uid === this.uid) return;
    if (this.chatOpen && this.viewing === `room:${room}` && this.tabFocused()) return;
    const tagged = mentionsIn(msg.text).some((t) => mentionsMe(t, this.uid));
    // a group chat is heard like private messages: every message, unless its people muted it
    const mode = this.roomMode(room) ?? (this.channels.peek().find((c) => c.id === room)?.group ? 'all' : undefined);
    if (!roomHears(mode, tagged ? 'tag' : 'plain')) return;
    // a tag already reaches the bell as a mention; a plain message only when the room (or the default) says so
    if (!tagged && (mode === 'all' || (mode === undefined && this.roomNotices.peek()))) {
      const chan = this.channels.peek().find((c) => c.id === room);
      const name = room ? (chan?.group ? 'กลุ่ม' : (chan?.name ?? `ห้อง ${room}`)) : 'ห้องรวม';
      this.setNotices(addRoomMessage(this.notices.peek(), { ch: room, name }, Date.now(), () => ++this.noticeId));
    }
    this.onRoomChat?.({ ch: room, mention: tagged, msg });
  }

  /** What I chose for a room, if it is still in force. */
  roomMode(ch: number): NotifyMode | undefined {
    const e = this.roomNotify.peek().find((x) => x.dm === undefined && x.ch === ch);
    return notifyNow(e, Date.now());
  }

  /** What I chose for private messages from one person ("all" or "mute"), if it is still in force. */
  dmMode(peer: string): NotifyMode | undefined {
    return notifyNow(
      this.roomNotify.peek().find((x) => x.dm === peer),
      Date.now(),
    );
  }

  /** Set how loud a private chat is for me (`default` takes the setting away). */
  setDmNotify(peer: string, mode: 'all' | 'mute' | 'default', until?: number) {
    this.send({ t: 'chat.notify', dm: peer, mode, ...(until !== undefined ? { until } : {}) });
  }

  /** Set how loud a room is for me (`default` takes the setting away); the server keeps it and tells all my screens. */
  setRoomNotify(ch: number, mode: NotifyMode | 'default', until?: number) {
    this.send({ t: 'chat.notify', ch, mode, ...(until !== undefined ? { until } : {}) });
  }

  /** A chat message from someone else arrived: it is unread unless that room is on screen. */
  private countUnread(room: number, from: string) {
    if (from === this.uid || this.viewing === `room:${room}`) return;
    this.roomUnread.value = { ...this.roomUnread.value, [room]: (this.roomUnread.value[room] ?? 0) + 1 };
  }

  private readonly asks = new Map<number, (m: unknown) => void>();
  /** A closed daily work panel pays no fetch or state cost for invalidations. */
  readonly teamChanges = signal<{ zone: string; revision?: number } | null>(null);
  readonly workChanges = new Set<(id?: string) => void>();
  private askId = 0;
  /** Ask the server something that has a numbered answer. */
  ask<T extends 'items' | 'search' | 'work' | 'cal'>(
    msg: Omit<Extract<OutMsg, { t: T }>, 'req'>,
  ): Promise<Extract<SpaceServerMsg, { t: T }> | null> {
    return new Promise((resolve) => {
      if (!this.open) return resolve(null);
      const req = ++this.askId;
      const timer = setTimeout(() => {
        this.asks.delete(req);
        resolve(null);
      }, 15_000);
      this.asks.set(req, (m) => {
        clearTimeout(timer);
        resolve(m as never);
      });
      this.send({ ...msg, req } as OutMsg);
    });
  }

  private setMeta(key: string, m: { older: boolean; newer: boolean; loading: boolean }) {
    this.histMeta.value = { ...this.histMeta.value, [key]: m };
  }

  private convKey(m: { ch?: number; dm?: string }) {
    return m.dm !== undefined ? `dm:${m.dm}` : `room:${m.ch ?? 0}`;
  }

  private aroundWaiters = new Map<string, (found: boolean) => void>();
  /** A page of history arrived. */
  private gotHist(m: Extract<SpaceServerMsg, { t: 'hist' }>) {
    const key = this.convKey(m);
    const cur = this.histMeta.value[key] ?? { older: false, newer: false, loading: false };
    const old =
      (m.dm !== undefined ? this.dmChat.value[m.dm] : m.ch ? this.roomChat.value[m.ch] : this.chat.value) ?? [];
    const have = new Set(old.map((x) => x.id));
    let next: (ChatMsg | DmMsg)[];
    if (m.mode === 'before') next = [...m.msgs.filter((x) => !have.has(x.id)), ...old];
    else if (m.mode === 'after') next = [...old, ...m.msgs.filter((x) => !have.has(x.id))];
    else if (m.mode === 'around' && m.found === false) next = old;
    else next = m.msgs;
    const trim = next.length > MAX_LOADED;
    if (trim) next = m.mode === 'before' ? next.slice(0, MAX_LOADED) : next.slice(-MAX_LOADED);
    if (m.dm !== undefined) this.dmChat.value = { ...this.dmChat.value, [m.dm]: next as DmMsg[] };
    else if (m.ch) this.roomChat.value = { ...this.roomChat.value, [m.ch]: next as ChatMsg[] };
    else this.chat.value = next as ChatMsg[];
    if (m.mode === 'around' && m.found === false) this.setMeta(key, { ...cur, loading: false });
    else
      this.setMeta(key, {
        older: m.mode === 'after' ? cur.older || trim : m.before || (m.mode !== 'before' && trim),
        newer: m.mode === 'before' ? cur.newer || trim : m.after,
        loading: false,
      });
    if (m.mode === 'around') this.aroundWaiters.get(key)?.(m.found !== false);
  }

  private histAsk(key: string, extra: { before?: number; after?: number; around?: number }) {
    if (!this.open) return;
    const m = this.histMeta.value[key];
    this.setMeta(key, { older: m?.older ?? false, newer: m?.newer ?? false, loading: true });
    const target = key.startsWith('dm:') ? { dm: key.slice(3) } : { ch: Number(key.slice(5)) };
    this.send({ t: 'hist', ...target, ...extra });
  }

  /** Scrolled to the top: the page before the oldest loaded message. */
  loadOlder(key: string) {
    const m = this.histMeta.value[key];
    if (!m?.older || m.loading) return;
    const list = key.startsWith('dm:')
      ? this.dmChat.value[key.slice(3)]
      : Number(key.slice(5))
        ? this.roomChat.value[Number(key.slice(5))]
        : this.chat.value;
    const first = list?.[0]?.id;
    if (first) this.histAsk(key, { before: first });
  }

  /** After a jump into the past: the page after the newest loaded message. */
  loadNewer(key: string) {
    const m = this.histMeta.value[key];
    if (!m?.newer || m.loading) return;
    const list = key.startsWith('dm:')
      ? this.dmChat.value[key.slice(3)]
      : Number(key.slice(5))
        ? this.roomChat.value[Number(key.slice(5))]
        : this.chat.value;
    const last = list?.at(-1)?.id;
    if (last) this.histAsk(key, { after: last });
  }

  /** Back to the latest messages. */
  loadLatest(key: string) {
    this.histAsk(key, {});
  }

  /** Load the page around a message (a link, a pin, a search hit); resolves to whether it exists. */
  loadAround(key: string, id: number): Promise<boolean> {
    return new Promise((resolve) => {
      if (!this.open || this.aroundWaiters.has(key)) return resolve(false);
      const finish = (found: boolean) => {
        clearTimeout(timer);
        this.aroundWaiters.delete(key);
        const meta = this.histMeta.value[key];
        if (meta?.loading) this.setMeta(key, { ...meta, loading: false });
        resolve(found);
      };
      const timer = setTimeout(() => finish(false), 15_000);
      this.aroundWaiters.set(key, finish);
      this.histAsk(key, { around: id });
    });
  }

  /** Change (or with null, remove) one message wherever it is kept: the house chat, a room or a private conversation. */
  private patchMsg<T extends { id: number; rx?: Reactions; text?: string; edited?: number }>(
    ch: number | undefined,
    dm: string | undefined,
    id: number,
    fn: ((m: T) => T) | null,
  ) {
    const go = (list: T[]) => (fn ? list.map((x) => (x.id === id ? fn(x) : x)) : list.filter((x) => x.id !== id));
    // the same message may also be open in a thread of this conversation
    const prefix = `${this.convKey({ ch, dm })}:`;
    const stored = this.threadStore.value;
    const next = { ...stored };
    let touched = false;
    for (const [k, v] of Object.entries(stored)) {
      if (!k.startsWith(prefix)) continue;
      if (!fn && v.root?.id === id) {
        delete next[k];
        touched = true;
      } else if (v.msgs.some((x) => x.id === id) || v.root?.id === id) {
        next[k] = {
          ...v,
          root: v.root && v.root.id === id && fn ? (fn(v.root as never) as never) : v.root,
          msgs: go(v.msgs as never) as never,
        };
        touched = true;
      }
    }
    if (touched) this.threadStore.value = next;
    if (dm !== undefined) {
      const l = this.dmChat.value[dm];
      if (l) this.dmChat.value = { ...this.dmChat.value, [dm]: go(l as never) as never };
    } else if (ch) {
      const l = this.roomChat.value[ch];
      if (l) this.roomChat.value = { ...this.roomChat.value, [ch]: go(l as never) as never };
    } else {
      this.chat.value = go(this.chat.value as never) as never;
    }
  }

  /** A reply arrived: add it to its thread if that thread was opened. */
  private addReply(convKey: string, msg: ChatMsg | DmMsg) {
    const key = `${convKey}:${msg.parent}`;
    const t = this.threadStore.value[key];
    if (!t || t.msgs.some((x) => x.id === msg.id)) return;
    this.threadStore.value = { ...this.threadStore.value, [key]: { ...t, msgs: [...t.msgs, msg] } };
  }

  /** Something new in the activity feed: the bell, and a toast unless that conversation is on screen. */
  /** A person asked for this one, so no room or chat mute hides it. */
  private remindNotice(it: ActItem): string | undefined {
    if (this.notices.peek().some((n) => n.remind === it.id)) return;
    const name = it.gone ? '' : it.msg.name || 'มีคน';
    const text = it.gone ? 'เตือน: ข้อความถูกลบแล้ว' : `เตือน: ข้อความจาก ${name}`;
    this.notify(text, 'info', {
      remind: it.id,
      uid: it.actor || undefined,
      ...(it.gone
        ? {}
        : { target: { k: 'conv', ...(it.with !== undefined ? { dm: it.with } : { ch: it.ch ?? 0 }), id: it.msg.id } }),
    });
    return text;
  }

  private actAlert(it: ActItem) {
    if (it.type === 'remind') {
      const text = this.remindNotice(it);
      if (text) toast(text, 3500);
      return;
    }
    const key = it.with !== undefined ? `dm:${it.with}` : `room:${it.ch ?? 0}`;
    if (it.with === undefined ? !roomHears(this.roomMode(it.ch ?? 0), 'tag') : this.dmMode(it.with) === 'mute') return;
    const online = [...this.ents.values()].find((e) => e.uid === it.actor)?.name;
    const name = online ?? (it.msg.uid === it.actor ? it.msg.name : '') ?? '';
    const who = name || 'มีคน';
    const text =
      it.type === 'mention'
        ? mentionsIn(it.msg.text).includes(this.uid)
          ? `${who} กล่าวถึงคุณ`
          : mentionsIn(it.msg.text).includes('all')
            ? `${who} กล่าวถึงทุกคน`
            : `${who} กล่าวถึงกลุ่มของคุณ`
        : it.type === 'reply'
          ? `${who} ตอบในเธรดที่คุณติดตาม`
          : `${who} ${it.emoji ?? ''} ข้อความของคุณ`;
    this.notify(text, it.type === 'mention' ? 'mention' : it.type === 'reply' ? 'reply' : 'info', {
      ...(name ? { who: name } : {}),
      uid: it.actor,
      target: { k: 'conv', ...(it.with !== undefined ? { dm: it.with } : { ch: it.ch ?? 0 }), id: it.msg.id },
    });
    // mentions inside the text show as names of the people here
    const named = it.msg.text.replace(
      /<@([A-Za-z0-9_]{1,64})>/g,
      (_m, uid: string) =>
        `@${mentionLabel(uid, (u) => (u === this.uid ? 'คุณ' : ([...this.ents.values()].find((e) => e.uid === u)?.name ?? 'สมาชิก')))}`,
    );
    if (it.type !== 'rx' && !(this.chatOpen && this.viewing === key))
      toast(`${text}: ${plain(named).slice(0, 60)}`, 3500);
  }

  /** The person opened a conversation: its unread count clears (and the server remembers for private ones). */
  markRead(key: string) {
    const isRoom = key.startsWith('room:');
    this.readNotices(isRoom ? { ch: Number(key.slice(5)) } : { dm: key.slice(3) });
    const mk = this.marks.value.find((x) =>
      isRoom ? x.with === undefined && (x.ch ?? 0) === Number(key.slice(5)) : x.with === key.slice(3),
    );
    if (mk) {
      this.marks.value = this.marks.value.filter((x) => x !== mk);
      this.send(isRoom ? { t: 'msg.read', ch: Number(key.slice(5)) } : { t: 'msg.read', dm: key.slice(3) });
    }
    if (key.startsWith('room:')) {
      const room = Number(key.slice(5));
      if (this.roomUnread.value[room]) this.roomUnread.value = { ...this.roomUnread.value, [room]: 0 };
      return;
    }
    const peer = key.slice(3);
    if (this.dms.value.some((d) => d.peer === peer && d.unread > 0)) {
      this.dms.value = this.dms.value.map((d) => (d.peer === peer ? { peer, last: d.last, unread: 0 } : d));
      this.send({ t: 'dm.read', with: peer });
    }
  }

  /** Add to the bell (kept on this device); returns the notice's id so it can be changed later. */
  notify(
    text: string,
    kind: Notice['kind'] = 'info',
    extra: NoticeAbout & Pick<Notice, 'target' | 'remind'> = {},
  ): number {
    const id = ++this.noticeId;
    this.setNotices([{ id, text, at: Date.now(), kind, ...extra }, ...this.notices.value]);
    return id;
  }

  /** Turning join notices off also takes the ones already listed out of the bell. */
  setJoinNotices(on: boolean) {
    writeJoinNotices(this.id, this.uid, on);
    this.joinNotices.value = on;
    if (!on) this.setNotices(withoutJoins(this.notices.peek()));
  }

  private setNotices(list: Notice[]) {
    const fresh = Date.now() - NOTICE_MAX_AGE;
    this.notices.value = list.filter((n) => n.at > fresh).slice(0, NOTICE_MAX);
    if (!this.stopped) saveNotices(this.id, this.uid, this.notices.value);
  }

  private pruneRoomNotices() {
    const visible = this.visibleNotices.peek();
    if (visible.length !== this.notices.peek().length) this.setNotices(visible);
  }

  /** Change a notice (a ring nobody answered becomes a missed call). */
  patchNotice(id: number, patch: Partial<Notice>) {
    if (this.notices.peek().some((n) => n.id === id))
      this.setNotices(this.notices.peek().map((n) => (n.id === id ? { ...n, ...patch } : n)));
  }

  /** Mark one notice, all of them, or those about a conversation as read. */
  readNotices(which: number | 'all' | { ch?: number; dm?: string }) {
    const hit = (n: Notice) =>
      which === 'all' || (typeof which === 'number' ? n.id === which : noticeIsAbout(n, which));
    if (this.notices.peek().some((n) => !n.read && hit(n)))
      this.setNotices(this.notices.peek().map((n) => (!n.read && hit(n) ? { ...n, read: true } : n)));
  }

  private setMusic(view: MusicView | null) {
    if (view && performance.now() - this.clockAt > CLOCK_TRUST_MS) this.musicOffset = view.now - Date.now();
    this.music.value = view;
  }

  /** Asks the server for the time and sets the clock by it. False when no quick enough answer came. */
  async syncClock(): Promise<boolean> {
    const asked = Date.now();
    const answer: unknown = await fetch('/api/time', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    const back = Date.now();
    const now = (answer as { now?: unknown } | null)?.now;
    // the server read its clock somewhere between the two: a slow round trip says too little about where
    if (typeof now !== 'number' || back < asked || back - asked > CLOCK_TRIP_MS) return false;
    this.musicOffset = Math.round(now - (asked + back) / 2);
    this.clockAt = performance.now();
    return true;
  }

  /** The house's clock now, in ms. */
  serverNow(): number {
    return Date.now() + this.musicOffset;
  }

  private relay(buf: ArrayBuffer) {
    const op = buf.byteLength ? new Uint8Array(buf, 0, 1)[0] : 0;
    if (op === OP_THROW_RELAY) {
      const t = decodeThrowRelay(buf);
      if (t) this.handle({ v: 1, t: 'throw', ...t });
      return;
    }
    if (op === OP_EMOTE_RELAY) {
      const e = decodeEmoteRelay(buf);
      if (e) this.handle({ v: 1, t: 'emote', ...e });
      return;
    }
    if (op === OP_PEN_RELAY) {
      const p = decodePenRelay(buf);
      if (p)
        for (const f of this.penSubs)
          f({ kind: 'stroke', sid: p.sid, at: p.at, id: p.id, c: p.c, end: !!p.end, keep: !!p.keep, col: p.col });
      return;
    }
    if (op === OP_MOVE_BATCH) {
      for (const move of decodeMoveBatch(buf) ?? []) this.moved(move);
      return;
    }
    const r = decodeRelay(buf);
    if (r) this.moved(r);
  }

  private moved(r: Move & { sid: number }) {
    const e = this.ents.get(r.sid);
    if (!e) return;
    // (they appear where they arrived, without gliding there from where they stood on the other map)
    if (e.landing) Object.assign(e, { x: r.x, y: r.y, landing: 0 });
    e.tx = r.x;
    e.ty = r.y;
    e.dir = r.dir as Dir;
    e.sdir = r.dir as Dir;
  }

  private syncRoster() {
    this.roster.value = [...this.ents.values()].map(
      ({ tx: _x, ty: _y, walk: _w, moving: _m, sdir: _d, say: _s, emote: _e, landing: _l, ...p }) => p,
    );
  }

  private addEnt(p: PeerInfo) {
    const fight = p.fighter && fightFromView(p.fighter, Date.now());
    this.ents.set(p.sid, {
      ...p,
      tx: p.x,
      ty: p.y,
      walk: 0,
      moving: false,
      fight,
      fgx: fightExtraOf(p.fighter, Date.now()),
    });
  }

  /**
   * A blow that was thrown or shot is already in the state (the latest the house said, never overwritten), but the loss
   * of power is only shown when the thing arrives: until then the bar keeps the state from before the blow.
   */
  private readonly hurtHold = new Map<number, { until: number; state: FightState }>();

  /** The state of power to draw for `sid` at `now` (Date.now): the latest, but a blow still in the air is not shown yet. */
  shownFight(sid: number, now = Date.now()): FightState | undefined {
    const cur = sid === this.sid.peek() ? (this.fightMe.peek() ?? undefined) : this.ents.get(sid)?.fight;
    const hold = this.hurtHold.get(sid);
    if (!hold) return cur;
    if (hold.until <= now) {
      this.hurtHold.delete(sid);
      return cur;
    }
    // only a loss is held back; a heal or a newer value that is not lower shows at once
    return cur && powerOf(cur, now) >= powerOf(hold.state, now) ? cur : hold.state;
  }

  private holdHurt(sid: number, prev: FightState | undefined, ms: number) {
    if (!prev || ms <= 0) return;
    const now = Date.now();
    const old = this.hurtHold.get(sid);
    // a second blow while the first is still in the air keeps the oldest state to show, and the later arrival
    const state = old && old.until > now ? old.state : prev;
    this.hurtHold.set(sid, { until: Math.max(now + ms, old?.until ?? 0), state });
  }

  private setFight(sid: number, view: FightView | undefined) {
    const state = view ? fightFromView(view, Date.now()) : undefined;
    const extra = fightExtraOf(view, Date.now());
    if (sid === this.sid.peek()) {
      this.fightMe.value = state ?? null;
      this.fightMeX.value = extra;
    } else {
      const e = this.ents.get(sid);
      if (e) {
        e.fight = state;
        e.fgx = extra;
      }
    }
  }

  /** Is a meeting message (board, chat) for the meeting room I am in? The house sends them only to people inside. */
  private forMyMeeting(zone?: string): boolean {
    return (zone ?? MEET_ZONE) === this.meetAt.peek();
  }

  /** A meeting room's state arrived (the built-in room, or a built one by its zone). */
  private setMeetView(zone: string, view: MeetView) {
    const prev = this.viewOf(zone);
    if (zone === MEET_ZONE) this.meet.value = view;
    else this.meets.value = { ...this.meets.value, [zone]: view };
    // open again: nothing left to answer, and no pass needed
    if (!view.locked) {
      if (this.meetKnocks.value.some((k) => k.zone === zone))
        this.meetKnocks.value = this.meetKnocks.value.filter((k) => k.zone !== zone);
      this.setMeetPass(zone, 0);
    }
    const st = view.standup;
    if (st && !prev?.standup && st.by.uid !== this.uid)
      this.notify(`${st.by.name} เริ่ม Daily standup ในห้องประชุม`, 'event', { who: st.by.name, uid: st.by.uid });
  }

  private handle(m: SpaceServerMsg) {
    if (this.tasks.handle(m)) return;
    switch (m.t) {
      case 'office.view':
        this.office.value = m.view;
        return;
      case 'life.view':
        this.life.value = m.view;
        return;
      case 'social.view': {
        // an item that was open and is now closed: tell the bell (once per screen, for people who were here)
        const was = new Map((this.social.value.votes ?? []).map((x) => [x.id, x.closedAt]));
        this.social.value = m.view;
        for (const x of m.view.votes ?? [])
          if (was.has(x.id) && was.get(x.id) === undefined && x.closedAt !== undefined)
            this.notify(voteClosedText(x), 'info', { temp: true });
        return;
      }
      case 'activity.error':
        toast(m.message);
        return;
      case 'welcome': {
        this.link.ready();
        if (m.calls?.length) this.missedCalls.value = m.calls;
        trackEvent('house_enter');
        this.quality = !!m.quality;
        this.net = !!m.net;
        tellPolls(!!m.chips);
        if (this.quality)
          sendQuality({
            kind: 'ready',
            ms: Math.min(60000, Math.max(0, Math.round(performance.now() - this.attemptAt))),
            reconnect: this.joined,
          });
        // near messages are not stored, so a reconnect cannot tell who left or erased their data meanwhile: start clean
        if (this.joined) {
          this.nearChat.value = [];
          this.nearTo.value = [];
        }
        this.tasks.reset();
        this.tasks.loadNotices();
        this.send({ t: 'lv', action: { op: 'badge' } });
        this.send({ t: 'cal', req: 0, action: { op: 'notices' } });
        this.joined = true;
        this.binPen = m.bin === true;
        dndUntil.value = m.dnd ?? 0;
        const prevSid = this.sid.peek();
        // the house takes a new connection for somebody at home: out in an area, I ask to be let back in below
        const stay = m.areas?.some((a) => a.id === this.area.peek()) ? this.area.peek() : 0;
        batch(() => {
          this.ents.clear();
          this.penKept.clear();
          for (const p of m.peers) this.addEnt(p);
          this.fightMe.value = m.fighter ? fightFromView(m.fighter, Date.now()) : null;
          this.fightMeX.value = fightExtraOf(m.fighter, Date.now());
          this.speechEnabled.value = !!m.speech;
          this.sid.value = m.sid;
          voiceLog('ws-ok', m.sid, prevSid);
          this.house.value = m.house;
          this.role.value = m.role;
          this.chat.value = m.chat;
          this.histMeta.value = { 'room:0': { older: m.chat.length >= HIST_PAGE, newer: false, loading: false } };
          this.channels.value = m.channels ?? [];
          this.pruneRoomNotices();
          this.penClosed.value = new Set(m.penClosed ?? []);
          this.penFull.value = new Set(m.penFull ?? []);
          this.homeDecor.value = m.decor ?? [];
          this.areas.value = m.areas ?? [];
          this.areasGone.value = m.areasGone ?? [];
          this.homeName.value = m.homeName ?? '';
          this.area.value = stay;
          this.roleDefs.value = m.roleDefs ?? [];
          this.memberRoles.value = m.memberRoles ?? {};
          this.office.value = m.office ?? viewOffice(initialOffice(), '', Date.now(), '');
          this.life.value = m.life ?? viewLife(initialLife(), '', Date.now());
          this.social.value = m.social ?? viewSocial(initialSocial(), '', Date.now());
          this.journal.value = m.journal;
          this.memberBadges.value = m.memberBadges ?? {};
          this.layout.value = m.layout ?? EMPTY_LAYOUT;
          this.map.value = mapOf(m.map ?? m.layout?.map);
          this.passes.value = new Map();
          this.desks.value = m.desks ?? [];
          this.deskNotes.value = m.deskNotes ?? [];
          this.myDesk.value = 0;
          this.deskOffers.value = [];
          this.knocks.value = [];
          this.offers.value = [];
          this.meetKnocks.value = [];
          this.meetPasses.value = new Map();
          this.roomChat.value = {};
          this.roomUnread.value = {};
          this.dms.value = m.dms ?? [];
          this.dmChat.value = {};
          this.pins.value = { 'room:0': m.pins ?? [] };
          this.saved.value = m.saved ?? [];
          this.sched.value = m.sched ?? [];
          this.threadStore.value = {};
          this.followed.value = m.threads ?? [];
          this.act.value = m.act ?? { items: [], unread: 0 };
          this.reminds.value = [];
          // reminders that came due while this device was away
          for (const it of [...this.act.value.items].reverse())
            if (it.type === 'remind' && !it.read) this.remindNotice(it);
          this.roomNotify.value = m.notify ?? [];
          this.marks.value = m.marks ?? [];
          this.notes.value = m.notes;
          this.threads.value = {};
          this.setMusic(m.music ?? null);
          this.musicWho.value = m.musicWho ?? [];
          this.events.value = m.events;
          this.tables.value = m.tables;
          this.strokes = m.strokes;
          this.strokeRev.value += 1;
          this.dg.value = m.dg;
          this.dgStrokes = m.dgStrokes;
          this.meet.value = m.meet;
          this.meets.value = m.meets ?? {};
          this.groups.value = new Map((m.groups ?? []).map((g) => [g.id, g.members]));
          this.cars.value = new Map((m.cars ?? []).map((c) => [c.id, c]));
          this.syncRoster();
          this.status.value = 'open';
        });
        if (stay)
          void this.askArea(stay).then((there) => {
            // it is gone (when it is the line that dropped again, the next welcome asks once more)
            if (!there && this.open) this.area.value = 0;
          });
        if (prevSid && prevSid !== m.sid) this.onReset?.();
        this.onStroke?.(null);
        this.onDgStroke?.(null);
        this.onWelcome?.();
        return;
      }
      case 'join':
        this.addEnt(m.peer);
        this.syncRoster();
        // read from the device, so a choice made in another tab holds here too
        if (readJoinNotices(this.id, this.uid))
          this.notify(`${m.peer.name} เข้าบ้านแล้ว`, 'join', { who: m.peer.name, uid: m.peer.uid });
        return;
      case 'leave':
        this.ents.delete(m.sid);
        // their share is gone, and lines they left on other shares could never be erased by anyone
        // Mounted canvases keep a separate copy of the ink for playback.
        for (const [at, lines] of this.penKept) {
          if (at === m.sid || lines.some((stroke) => stroke.sid === m.sid))
            for (const sub of this.penSubs)
              sub({ kind: 'clear', sid: m.sid, at, ...(at === m.sid ? { all: true } : {}) });
        }
        forgetKept(this.penKept, m.sid);
        this.syncRoster();
        this.onLeave?.(m.sid);
        return;
      case 'state': {
        const e = this.ents.get(m.sid);
        // my own do-not-disturb, changed here or on another tab or device (I am not in `ents`)
        if (m.dnd !== undefined && (m.sid === this.sid.peek() || e?.uid === this.uid)) dndUntil.value = m.dnd;
        if (!e) return;
        const { v: _v, t: _t, sid: _s, ...st } = m;
        if (st.zone !== undefined && areaOfZone(st.zone) !== areaOfZone(e.zone))
          e.landing = performance.now() + LANDING_MS;
        Object.assign(e, st);
        if (st.share !== undefined && !st.share) this.penKept.delete(m.sid);
        this.syncRoster();
        return;
      }
      case 'ch':
        this.channels.value = [...this.channels.value.filter((c) => c.id !== m.channel.id), m.channel].sort(
          (a, b) => a.id - b.id,
        );
        return;
      case 'ch.all':
        this.openRooms.value = m.rooms;
        return;
      case 'gh.state':
        this.gh.value = m.state;
        return;
      case 'lv.state':
        this.lv.value = m.state;
        return;
      case 'lv.req':
        this.lvReq.value = m;
        return;
      case 'lv.people':
        this.lvPeople.value = m.rows;
        return;
      case 'lv.badge':
        this.lvBadge.value = { ...m, wait: m.wait + (m.undo ?? 0) };
        return;
      case 'lv.notices':
        this.lvNotices.value = m;
        return;
      case 'lv.away':
        this.lvAway.value = { from: m.from, to: m.to, rows: m.rows };
        return;
      case 'lv.csv':
        this.lvCsv.value = { name: m.name, text: m.text, n: Date.now() };
        return;
      case 'lv.csvpeek':
        this.lvPeek.value = {
          period: m.period,
          ...(m.type !== undefined ? { type: m.type } : {}),
          ...(m.uid !== undefined ? { uid: m.uid } : {}),
          rows: m.rows,
        };
        return;
      case 'lv.card': {
        // a leave card of a chat room is replaced in place where it already is
        const { id, ch = 0 } = m.msg;
        const have = this.roomChat.value[ch];
        if (have) this.roomChat.value = { ...this.roomChat.value, [ch]: have.map((c) => (c.id === id ? m.msg : c)) };
        return;
      }
      case 'gh.meet':
        this.ghMeet.value = { ...this.ghMeet.value, [m.meet.room]: m.meet };
        return;
      case 'gh.card': {
        // a GitHub card of a chat room is replaced in place where it already is
        const room = m.msg.ch ?? 0;
        const have = this.roomChat.value[room];
        if (have?.some((c) => c.id === m.msg.id))
          this.roomChat.value = { ...this.roomChat.value, [room]: have.map((c) => (c.id === m.msg.id ? m.msg : c)) };
        return;
      }
      case 'ch.gone': {
        this.drafts.forgetRoom(m.id);
        const { [`room:${m.id}`]: _meta, ...meta } = this.histMeta.value;
        this.histMeta.value = meta;
        this.channels.value = this.channels.value.filter((c) => c.id !== m.id);
        this.pruneRoomNotices();
        const { [m.id]: _gone, ...rest } = this.roomChat.value;
        this.roomChat.value = rest;
        const { [m.id]: _read, ...unread } = this.roomUnread.value;
        this.roomUnread.value = unread;
        return;
      }
      case 'decor':
        return this.putDecor([m.decor], []);
      case 'journal': {
        const previous = this.journal.value;
        this.journal.value = m.journal;
        if (m.notice === 'sent') toast('ส่งคำขอบคุณแล้ว');
        if (m.notice === 'received') this.notify('มีเพื่อนส่งคำขอบคุณให้คุณวันนี้');
        if (Object.keys(m.journal.earned ?? {}).length > Object.keys(previous?.earned ?? {}).length)
          this.notify('มีเข็มกลัดใหม่ในสมุดประจำบ้าน');
        return;
      }
      case 'journal.pin': {
        const { [m.uid]: _old, ...rest } = this.memberBadges.value;
        this.memberBadges.value = m.badge ? { ...rest, [m.uid]: m.badge } : rest;
        return;
      }
      case 'roledefs':
        this.roleDefs.value = m.roles;
        return;
      case 'mroles': {
        const { [m.uid]: _old, ...rest } = this.memberRoles.value;
        this.memberRoles.value = m.roles.length ? { ...rest, [m.uid]: m.roles } : rest;
        return;
      }
      case 'decor.gone':
        return this.putDecor([], [m.id]);
      case 'decor.result':
        this.onDecorResult?.(m);
        return;
      case 'decor.batch':
        return this.putDecor(m.decor, m.gone);
      case 'layout':
        this.layout.value = m.layout;
        this.onLayout?.(m);
        return;
      case 'rooms.gone':
        this.roomsGone.value = m.rooms;
        return;
      case 'desks':
        this.desks.value = m.desks;
        return;
      case 'desknote':
        this.deskNotes.value = [...this.deskNotes.value.filter((n) => n.id !== m.note.id), m.note];
        return;
      case 'desknote.del': {
        const gone = new Set(m.ids);
        this.deskNotes.value = this.deskNotes.value.filter((n) => !gone.has(n.id));
        return;
      }
      case 'desk.me':
        this.myDesk.value = m.id;
        this.onDeskMe?.(m.id, m.out);
        return;
      case 'desk.given':
        if (m.offer)
          this.deskOffers.value = [...this.deskOffers.value.filter((o) => o.id !== m.id), { id: m.id, by: m.by }];
        else this.notify(`${m.by} ยกโต๊ะประจำให้คุณ`, 'info', { temp: true });
        return;
      case 'room.knock':
        this.knocks.value = [
          ...this.knocks.value.filter((k) => !(k.id === m.id && k.from === m.from)),
          { id: m.id, from: m.from, name: m.name, at: Date.now() },
        ];
        this.notify(`${m.name} เคาะประตูห้องคุณ`, 'knock', { who: m.name, uid: this.ents.get(m.from)?.uid });
        this.onRoomKnock?.({ uid: this.ents.get(m.from)?.uid ?? `s${m.from}`, name: m.name }, false);
        return;
      case 'room.knock.end':
        this.knocks.value = this.knocks.value.filter((k) => !(k.id === m.id && k.from === m.from));
        return;
      case 'room.reply': {
        this.knocked.value = { id: m.id, result: m.result, name: m.name, at: Date.now() };
        if (m.result === 'allow') this.passes.value = new Map(this.passes.value).set(m.id, Date.now() + (m.ms ?? 0));
        return;
      }
      case 'room.passes': {
        const next = new Map(this.passes.value);
        for (const p of m.passes) next.set(p.id, Date.now() + p.ms);
        this.passes.value = next;
        return;
      }
      case 'room.denied':
        this.spendPass(m.id);
        this.onRoomDenied?.(m.id);
        return;
      case 'zone.denied':
        this.onZoneDenied?.(m.zone);
        return;
      case 'room.given':
        if (m.offer) this.offers.value = [...this.offers.value.filter((o) => o.id !== m.id), { id: m.id, by: m.by }];
        else this.notify(`${m.by} มอบห้องให้คุณ`, 'info', { temp: true });
        return;
      case 'ch.chats':
        this.roomChat.value = { ...this.roomChat.value, [m.id]: m.msgs };
        this.setMeta(`room:${m.id}`, { older: m.msgs.length >= HIST_PAGE, newer: false, loading: false });
        return;
      case 'hist':
        return this.gotHist(m);
      case 'team.changed':
        this.teamChanges.value = { zone: m.zone, revision: m.revision };
        return;
      case 'work.changed':
        for (const listener of this.workChanges) listener(m.id);
        return;
      case 'cal.moved':
        this.calMoved.value++;
        return;
      case 'cal.notices':
        this.calNotices.value = m;
        return;
      case 'cal.off':
        this.offDays.value = m.days;
        return;
      case 'work':
      case 'items':
      case 'search':
      case 'cal':
        this.asks.get(m.req)?.(m);
        this.asks.delete(m.req);
        return;
      case 'chat': {
        // label a message whose writer is on another map (ADR 0053); not stored, so only what arrives while I am here
        const writer = [...this.ents.values()].find((x) => x.uid === m.msg.uid);
        const theirs = writer ? areaOfZone(writer.zone) : this.area.peek();
        if (theirs !== this.area.peek()) this.chatArea.set(m.msg.id, this.areaName(theirs));
        if (m.msg.scope === 'near') {
          this.nearChat.value = [...this.nearChat.value, m.msg].slice(-MAX_LOADED);
          const e = [...this.ents.values()].find((x) => x.uid === m.msg.uid);
          if (e) e.say = { text: plain(m.msg.text).slice(0, 60), until: performance.now() + 5000 };
          return;
        }
        if (m.msg.parent) {
          this.addReply(m.msg.ch ? `room:${m.msg.ch}` : 'room:0', m.msg);
          if (!m.msg.also) return;
        }
        if (m.msg.ch) {
          const room = m.msg.ch;
          if (!this.histMeta.value[`room:${room}`]?.newer)
            this.roomChat.value = {
              ...this.roomChat.value,
              [room]: [...(this.roomChat.value[room] ?? []), m.msg].slice(-MAX_LOADED),
            };
          if (!m.msg.gh) {
            this.countUnread(room, m.msg.uid);
            this.roomHeard(room, m.msg);
          }
          return;
        }
        if (!this.histMeta.value['room:0']?.newer) this.chat.value = [...this.chat.value, m.msg].slice(-MAX_LOADED);
        this.countUnread(0, m.msg.uid);
        this.roomHeard(0, m.msg);
        const e = [...this.ents.values()].find((x) => x.uid === m.msg.uid);
        if (e) e.say = { text: plain(m.msg.text).slice(0, 60), until: performance.now() + 5000 };
        return;
      }
      case 'dm.chats':
        this.dmChat.value = { ...this.dmChat.value, [m.with]: m.msgs };
        this.setMeta(`dm:${m.with}`, { older: m.msgs.length >= HIST_PAGE, newer: false, loading: false });
        return;
      case 'msg.rx':
        return this.patchMsg(m.ch, m.dm, m.id, (x) => {
          const { rx: _old, ...rest } = x;
          return Object.keys(m.rx).length ? { ...rest, rx: m.rx } : rest;
        });
      case 'msg.edited':
        return this.patchMsg(m.ch, m.dm, m.id, (x) => ({ ...x, text: m.text, edited: m.edited }));
      case 'msg.gone':
        if (m.dm && this.dms.value.some((d) => d.deskId === m.id))
          this.dms.value = this.dms.value.map((d) => (d.deskId === m.id ? { ...d, deskId: undefined } : d));
        return this.patchMsg(m.ch, m.dm, m.id, null);
      case 'thr':
        this.threadStore.value = {
          ...this.threadStore.value,
          [`${this.convKey(m)}:${m.parent}`]: { root: m.root, msgs: m.msgs, th: m.th },
        };
        return;
      case 'thr.sum':
        return this.patchMsg(m.ch, m.dm, m.parent, (x) => {
          const { th: _old, ...rest } = x as { th?: ThreadSummary };
          return (m.th ? { ...rest, th: m.th } : rest) as never;
        });
      case 'threads':
        this.followed.value = m.items;
        return;
      case 'chat.notify':
        this.roomNotify.value = m.items;
        return;
      case 'act':
        this.act.value = { items: m.items, unread: m.unread };
        for (const it of m.fresh ?? []) this.actAlert(it);
        return;
      case 'pins':
        this.pins.value = { ...this.pins.value, [m.dm !== undefined ? `dm:${m.dm}` : `room:${m.ch ?? 0}`]: m.pins };
        return;
      case 'reminds':
        this.reminds.value = m.items;
        return;
      case 'saved':
        this.saved.value = m.items;
        return;
      case 'sched':
        this.sched.value = m.items;
        return;
      case 'marks':
        this.marks.value = m.marks;
        return;
      case 'dm': {
        const peer = m.msg.uid === this.uid ? m.msg.to : m.msg.uid;
        const mine = m.msg.uid === this.uid;
        if (m.msg.parent) {
          this.addReply(`dm:${peer}`, m.msg);
          if (!m.msg.also) return;
        }
        const seen = this.viewing === `dm:${peer}`;
        const known = this.dmChat.value[peer];
        if (known && !this.histMeta.value[`dm:${peer}`]?.newer)
          this.dmChat.value = { ...this.dmChat.value, [peer]: [...known, m.msg].slice(-MAX_LOADED) };
        const before = this.dms.value.find((d) => d.peer === peer);
        const unread = mine || seen ? (before?.unread ?? 0) : (before?.unread ?? 0) + 1;
        const deskId = before?.deskId ?? (!mine && m.msg.text.startsWith('📌 ฝากที่โต๊ะ') ? m.msg.id : undefined);
        this.dms.value = [
          { peer, last: m.msg, unread: seen ? 0 : unread, ...(!seen && deskId ? { deskId } : {}) },
          ...this.dms.value.filter((d) => d.peer !== peer),
        ];
        if (seen && !mine) this.send({ t: 'dm.read', with: peer });
        if (!mine && this.dmMode(peer) !== 'mute' && !(seen && this.chatOpen && this.tabFocused())) {
          const name = [...this.ents.values()].find((x) => x.uid === peer)?.name ?? 'มีคน';
          this.setNotices(addDmMessage(this.notices.peek(), { uid: peer, name }, Date.now(), () => ++this.noticeId));
          this.onDm?.(name, m.msg.text, m.msg);
        }
        return;
      }
      case 'say': {
        const e = this.ents.get(m.sid);
        if (e) e.say = { text: m.text, until: performance.now() + 3500 };
        return;
      }
      case 'emote': {
        const e = this.ents.get(m.sid);
        if (e) e.emote = { e: m.e, until: performance.now() + 2600 };
        this.onEmote?.(m.sid, m.e);
        this.onSky?.(m.sid, m.e);
        return;
      }
      case 'pen': {
        const e: PenEvent = {
          kind: 'stroke',
          sid: m.sid,
          at: m.at,
          id: m.id,
          c: m.c,
          end: !!m.end,
          keep: !!m.keep,
          ...(m.stay ? { stay: true } : {}),
          col: m.col,
        };
        if (m.stay) keepStroke(this.penKept, m);
        for (const f of this.penSubs) f(e);
        return;
      }
      case 'pen.clear': {
        // only the person sharing can take everyone's ink away
        const all = !!m.all && m.sid === m.at;
        if (all) this.penKept.delete(m.at);
        else eraseKept(this.penKept, m.at, m.sid);
        for (const f of this.penSubs) f({ kind: 'clear', sid: m.sid, at: m.at, ...(all ? { all } : {}) });
        return;
      }
      case 'pen.erase': {
        const { sid, at, c, rx, ry } = m;
        eraseKeptAlong(this.penKept, at, sid, { c, rx, ry });
        for (const f of this.penSubs) f({ kind: 'erase', sid, at, c, rx, ry });
        return;
      }
      case 'pen.cfg': {
        // drawing was closed: the lines other people left could no longer be erased by them
        if (!m.open) keepSharers(this.penKept, m.sid);
        const next = new Set(this.penClosed.value);
        if (m.open) next.delete(m.sid);
        else next.add(m.sid);
        this.penClosed.value = next;
        const full = new Set(this.penFull.value);
        if (m.full) full.add(m.sid);
        else full.delete(m.sid);
        this.penFull.value = full;
        return;
      }
      case 'throw':
        this.onThrow?.(m.from, m.to, m.item);
        return;
      case 'fight.peer':
        this.setFight(m.sid, m.fighter);
        return;
      case 'fight.swing':
        this.onFightSwing?.(m.from, m.item);
        return;
      case 'fight.bag':
        this.fightBag.value = cleanBag(m.bag);
        if (m.chips !== undefined) this.fightChips.value = m.chips;
        this.fightBuyError.value = m.error ?? null;
        return;
      case 'fight.hit': {
        // the state is the house's latest word and is taken at once, in order; only its picture waits for the arrival
        const wait = this.fightHitDelay?.(m.from, m.to, m.item) ?? 0;
        this.holdHurt(m.to, this.shownFight(m.to), wait);
        this.setFight(m.to, m.fighter);
        const felt = () => {
          this.onFightHit?.(m.from, m.to, m.item, m.dmg);
          // only the fall is worth words, and only to the two it is between
          if (m.fighter.down && m.to === this.sid.peek()) toast(`${this.ents.get(m.from)?.name ?? 'มีคน'}ทำคุณล้ม`);
          else if (m.fighter.down && m.from === this.sid.peek()) toast(`คุณทำ${this.ents.get(m.to)?.name ?? 'เพื่อน'}ล้ม`);
        };
        // a thing that was thrown or shot only hurts when it gets there, the same moment for everybody
        if (wait > 0) setTimeout(felt, wait);
        else felt();
        return;
      }
      case 'talk':
        this.onTalk?.(m.from, m.op);
        return;
      case 'club.changed':
        this.clubRevision.value++;
        if (m.notice) this.notify(m.notice, 'invite');
        return;
      case 'game.invite':
        this.onGameInvite?.(m.from, m.table, m.op);
        return;
      case 'poke':
        this.onPoke?.(m.from);
        return;
      case 'call.state':
        this.onCallState?.(m.uid, m.state, m.sid);
        return;
      case 'poke.reply':
        this.onPokeReply?.(m.from, m.ack);
        return;
      case 'grp.invite':
        this.onGroupInvite?.({ id: m.id, from: m.from, members: m.members });
        return;
      case 'car.seats': {
        const next = new Map(this.cars.value);
        if (m.seats.some((sid) => sid !== null)) next.set(m.id, { id: m.id, seats: m.seats, at: m.at });
        else next.delete(m.id);
        this.cars.value = next;
        return;
      }
      case 'car.at': {
        const car = this.cars.value.get(m.id);
        if (!car) return;
        const at = { x: m.x, y: m.y, turn: m.turn };
        // the driver is only told when the house refused a move
        if (car.seats[0] === this.sid.value) this.carBack.value = { id: m.id, ...at };
        this.cars.value = new Map(this.cars.value).set(m.id, { ...car, at });
        return;
      }
      case 'areas':
        batch(() => {
          this.areas.value = m.areas;
          this.areasGone.value = m.gone;
          this.homeName.value = m.home;
          // it was deleted while my line was down, so the house had nobody there to bring home
          if (!m.areas.some((a) => a.id === this.area.peek())) this.area.value = 0;
        });
        return;
      case 'area.look':
        this.areaLooks.value = { ...this.areaLooks.value, [m.id]: m.decor };
        return;
      case 'area.in':
        for (const p of m.at) {
          const e = this.ents.get(p.sid);
          if (e) Object.assign(e, { x: p.x, y: p.y, tx: p.x, ty: p.y, dir: p.dir, moving: false, landing: 0 });
        }
        batch(() => {
          this.area.value = m.id;
          this.areaDecor.value = m.id ? m.decor : [];
          if (!m.id) this.homeDecor.value = m.decor;
        });
        if (this.areaWait?.id === m.id) this.areaWait.answer(true);
        return;
      case 'grp':
        this.groups.value = new Map(this.groups.value).set(m.id, m.members);
        return;
      case 'grp.end': {
        const next = new Map(this.groups.value);
        next.delete(m.id);
        this.groups.value = next;
        return;
      }
      case 'knock':
        this.notify(`${this.ents.get(m.from)?.name ?? 'มีคน'} เคาะประตูห้องกระซิบ`, 'knock', {
          who: this.ents.get(m.from)?.name ?? 'มีคน',
          uid: this.ents.get(m.from)?.uid,
        });
        this.onKnock?.(m.from);
        return;
      case 'sfu.room':
      case 'sfu.result':
        this.onSfu?.(m);
        return;
      case 'rtc':
        this.onRtc?.(m.from, m.data);
        return;
      case 'music':
        this.setMusic({ st: m.st, now: m.now });
        if (m.skip) this.onMusicSkip?.();
        return;
      case 'music.who':
        this.musicWho.value = m.uids;
        return;
      case 'note':
        this.notes.value = [m.note, ...this.notes.value.filter((n) => n.id !== m.note.id)].sort((a, b) => b.id - a.id);
        return;
      case 'note.del': {
        this.notes.value = this.notes.value.filter((n) => n.id !== m.id);
        const { [m.id]: _gone, ...rest } = this.threads.value;
        this.threads.value = rest;
        return;
      }
      case 'note.thread':
        this.threads.value = { ...this.threads.value, [m.id]: m.items };
        return;
      case 'note.comment': {
        const list = this.threads.value[m.c.note];
        if (list && !list.some((c) => c.id === m.c.id))
          this.threads.value = { ...this.threads.value, [m.c.note]: [...list, m.c] };
        return;
      }
      case 'note.comment.del': {
        const list = this.threads.value[m.note];
        if (list)
          this.threads.value = {
            ...this.threads.value,
            [m.note]: m.gone
              ? list.map((c) => (c.id === m.id ? { ...c, gone: true, uid: '', name: '', text: '' } : c))
              : list.filter((c) => c.id !== m.id),
          };
        return;
      }
      case 'note.notice':
        // the bell keeps the name with the person's id, so it goes when they erase their data
        this.notify(
          m.kind === 'reply' ? `${m.name} ตอบความคิดเห็นของคุณบนบอร์ด` : `${m.name} แสดงความคิดเห็นในโน้ตของคุณ`,
          'reply',
          { who: m.name, uid: m.uid, target: { k: 'note', id: m.note } },
        );
        return;
      case 'event': {
        const known = this.events.value.find((e) => e.id === m.event.id);
        const target = { k: 'events' as const, id: m.event.id };
        if (known?.waiting?.includes(this.uid) && m.event.rsvp[this.uid] === 'yes')
          this.notify(`ได้ที่นั่งแล้ว · ${GAME_LABELS[m.event.game]}`, 'event', { target });
        this.events.value = [...this.events.value.filter((e) => e.id !== m.event.id), m.event].sort(
          (a, b) => a.at - b.at,
        );
        if (!known && m.event.uid !== this.uid && (m.event.series?.week ?? 1) === 1)
          this.notify(`${m.event.name} นัดวงใหม่`, 'event', {
            who: m.event.name,
            uid: m.event.uid,
            target,
          });
        return;
      }
      case 'event.del':
        this.events.value = this.events.value.filter((e) => e.id !== m.id);
        return;
      case 'wb.stroke':
        this.strokes.push(m.stroke);
        this.onStroke?.(m.stroke);
        return;
      case 'wb.clear':
        this.strokes = [];
        this.strokeRev.value += 1;
        this.onStroke?.(null);
        return;
      case 'tables':
        this.tables.value = m.tables;
        return;
      case 'file.del': {
        const gone = new Set(m.ids);
        this.chat.value = this.chat.value.filter((c) => !c.file || !gone.has(c.file.id));
        // private chats: the message that announced a deleted file goes too
        const dmChat: Record<string, DmMsg[]> = {};
        for (const [peer, list] of Object.entries(this.dmChat.value))
          dmChat[peer] = list.some((d) => d.file && gone.has(d.file.id))
            ? list.filter((d) => !d.file || !gone.has(d.file.id))
            : list;
        this.dmChat.value = dmChat;
        return;
      }
      case 'dg.watch':
        this.dgWatchers.value = m.watchers;
        return;
      case 'dg': {
        const prev = this.dg.value;
        this.dg.value = m.game;
        const mine = m.game.phase === 'draw' && m.game.drawer?.uid === this.uid;
        if (mine && (prev?.phase !== 'draw' || prev.drawer?.uid !== this.uid || prev.round !== m.game.round))
          this.notify('ตาคุณวาดแล้ว เปิดเกมวาดทายคำ', 'info');
        if (m.game.phase === 'draw' && prev?.round !== m.game.round) this.dgLog.value = [];
        return;
      }
      case 'dg.stroke':
        this.dgStrokes.push(m.stroke);
        this.onDgStroke?.(m.stroke);
        return;
      case 'dg.clear':
        this.dgStrokes = [];
        this.onDgStroke?.(null);
        return;
      case 'dg.close':
        this.dgLog.value = [
          ...this.dgLog.value,
          { id: ++this.guessId, uid: this.uid, name: '', text: m.text, ok: false, close: true },
        ].slice(-80);
        return;
      case 'dg.guess':
        this.dgLog.value = [
          ...this.dgLog.value,
          { id: ++this.guessId, uid: m.uid, name: m.name, text: m.text, ok: m.ok },
        ].slice(-80);
        return;
      case 'mt':
        this.setMeetView(MEET_ZONE, m.meet);
        return;
      case 'mt.room':
        this.setMeetView(m.zone, m.meet);
        return;
      case 'mt.targets':
        if (this.forMyMeeting(m.zone)) this.meetTargets.value = m.boards;
        return;
      case 'mt.links':
        this.meetLinks.value = { zone: m.zone ?? MEET_ZONE, links: m.links };
        return;
      case 'mt.links.stale':
        this.meetStale.value++;
        return;
      case 'mt.plan':
        this.meetPlanned.value = { zone: m.zone ?? MEET_ZONE, n: (this.meetPlanned.peek()?.n ?? 0) + 1 };
        return;
      case 'mt.stroke':
        if (!this.forMyMeeting(m.zone)) return;
        this.meetStrokes.push(m.stroke);
        this.onMeetStroke?.(m.stroke);
        return;
      case 'mt.wb.clear':
        if (!this.forMyMeeting(m.zone)) return;
        this.meetStrokes = [];
        this.onMeetStroke?.(null);
        return;
      case 'mt.strokes':
        if (!this.forMyMeeting(m.zone)) return;
        this.meetStrokes = m.strokes;
        this.onMeetStroke?.(null);
        return;
      case 'mt.transcript':
      case 'mt.speech': {
        if (!this.speechRoom || this.speechRoom !== (m.zone ?? MEET_ZONE)) return;
        if (m.t === 'mt.transcript' && m.token) return this.speechPages.get(m.token)?.(m);
        if (m.t === 'mt.speech' && this.liveCaptions.peek()) this.liveLine.value = m.msg;
        const page = m.t === 'mt.transcript';
        const lines = new Map((page && !m.older ? [] : this.transcript.peek()).map((m) => [m.id, m]));
        for (const row of page ? m.msgs : [m.msg]) lines.set(row.id, row);
        this.transcript.value = [...lines.values()].sort((a, b) => a.at - b.at || a.id - b.id);
        if (page) this.moreTranscript.value = !!m.more;
        this.pruneTranscript();
        return;
      }
      case 'mt.chats':
        if (!this.forMyMeeting(m.zone)) return;
        // an older page goes in front of what is shown; the newest page replaces it
        this.meetChat.value = m.older ? [...m.msgs, ...this.meetChat.value] : m.msgs;
        this.meetChatMore.value = !!m.more;
        return;
      case 'mt.chat.card': {
        if (!this.forMyMeeting(m.zone)) return;
        // a card with this id is replaced in place; a new one joins the end (no unread count: it is not a person)
        const have = this.meetChat.value.some((c) => c.id === m.msg.id);
        this.meetChat.value = have
          ? this.meetChat.value.map((c) => (c.id === m.msg.id ? m.msg : c))
          : [...this.meetChat.value, m.msg];
        return;
      }
      case 'mt.feed':
        this.feeds.value = {
          ...this.feeds.value,
          [m.zone ?? MEET_ZONE]: { on: m.on, cfg: m.cfg, level: m.level, admin: m.admin, member: m.member !== false },
        };
        return;
      case 'feed.notice':
        this.notify(m.title, 'info', {});
        return;
      case 'mt.chat': {
        if (!this.forMyMeeting(m.zone)) return;
        this.meetChat.value = [...this.meetChat.value, m.msg];
        if (m.msg.uid !== this.uid) {
          if (!this.meetChatOpen) this.meetUnread.value += 1;
          // in the room the words also show over the speaker's head
          const e = [...this.ents.values()].find((x) => x.uid === m.msg.uid);
          if (e) e.say = { text: m.msg.text.slice(0, 60), until: performance.now() + 5000 };
        }
        return;
      }
      case 'mt.knock': {
        const zone = m.zone ?? MEET_ZONE;
        this.meetKnocks.value = [
          ...this.meetKnocks.value.filter((k) => !(k.from === m.from && k.zone === zone)),
          { from: m.from, name: m.name, at: Date.now(), zone },
        ];
        this.notify(`${m.name} เคาะประตูห้องประชุม`, 'knock', { who: m.name, uid: this.ents.get(m.from)?.uid });
        this.onRoomKnock?.({ uid: this.ents.get(m.from)?.uid ?? `s${m.from}`, name: m.name }, true);
        return;
      }
      case 'mt.knock.end': {
        const zone = m.zone ?? MEET_ZONE;
        this.meetKnocks.value = this.meetKnocks.value.filter((k) => !(k.from === m.from && k.zone === zone));
        return;
      }
      case 'mt.reply': {
        const zone = m.zone ?? MEET_ZONE;
        this.meetKnocked.value = { result: m.result, name: m.name, at: Date.now(), zone };
        if (m.result === 'allow') this.setMeetPass(zone, Date.now() + (m.ms ?? 0));
        return;
      }
      case 'mt.pass':
        this.setMeetPass(m.zone ?? MEET_ZONE, Date.now() + m.ms);
        return;
      case 'mt.denied':
        this.setMeetPass(m.zone ?? MEET_ZONE, 0);
        this.onMeetDenied?.(m.zone ?? MEET_ZONE);
        return;
      case 'busy':
      case 'displaced':
        this.otherTab = m.by === 'tab';
        // the close code that follows says the same; setting it here too means the screen does not wait for it
        this.link.close();
        this.status.value = m.t;
        return;
      case 'kicked':
      case 'deleted':
        this.drafts.clear();
        this.nearChat.value = [];
        this.nearTo.value = [];
        this.setNotices([]);
        this.link.close();
        this.status.value = m.t;
        return;
      case 'purge': {
        // a member left and erased their data: drop it from this screen too
        this.speechEpoch++;
        for (const cancel of this.speechPages.values()) cancel();
        const gone = m.uid;
        if (this.liveLine.peek()?.uid === gone) this.liveLine.value = null;
        const { [gone]: _badge, ...badges } = this.memberBadges.value;
        this.memberBadges.value = badges;
        this.chat.value = this.chat.value.filter((c) => c.uid !== gone);
        // near messages live only here: drop theirs, and their id from every list of who a message reached
        this.nearChat.value = this.nearChat.value
          .filter((c) => c.uid !== gone)
          .map((c) => (c.to?.includes(gone) ? { ...c, to: c.to.filter((u) => u !== gone) } : c));
        this.nearTo.value = this.nearTo.value.filter((n) => n.uid !== gone);
        this.roomChat.value = Object.fromEntries(
          Object.entries(this.roomChat.value).map(([k, v]) => [k, v.filter((c) => c.uid !== gone)]),
        );
        this.channels.value = this.channels.value.map((c) => ({ ...c, members: c.members.filter((u) => u !== gone) }));
        this.dms.value = this.dms.value.filter((d) => d.peer !== gone);
        const { [gone]: _dm, ...dmRest } = this.dmChat.value;
        this.dmChat.value = dmRest;
        this.transcript.value = this.transcript.value.filter((c) => c.uid !== gone);
        this.meetChat.value = this.meetChat.value.filter((c) => c.uid !== gone);
        const dropped = new Set(this.notes.value.filter((n) => n.uid === gone).map((n) => n.id));
        this.notes.value = this.notes.value
          .filter((n) => n.uid !== gone)
          .map((n) => {
            if (!n.hearts?.includes(gone)) return n;
            const hearts = n.hearts.filter((u) => u !== gone);
            const { hearts: _h, ...rest } = n;
            return hearts.length ? { ...rest, hearts } : rest;
          });
        // their comments: one with replies under it stays as "deleted", the rest go; threads of their notes go
        this.threads.value = Object.fromEntries(
          Object.entries(this.threads.value)
            .filter(([id]) => !dropped.has(Number(id)))
            .map(([id, list]) => [
              id,
              list
                .filter((c) => c.uid !== gone || list.some((r) => r.replyTo === c.id))
                .map((c) => (c.uid === gone ? { ...c, gone: true, uid: '', name: '', text: '' } : c)),
            ]),
        );
        this.setNotices(gone === this.uid ? [] : withoutPerson(this.notices.peek(), gone));
        this.events.value = this.events.value
          .filter((e) => e.uid !== gone)
          .map((e) => {
            if (!(gone in e.rsvp) && !e.waiting?.includes(gone)) return e;
            const { rsvp: replies, waiting, ...rest } = e;
            const { [gone]: _, ...rsvp } = replies;
            const queue = waiting?.filter((uid) => uid !== gone);
            return { ...rest, rsvp, ...(queue?.length && { waiting: queue }) };
          });
        return;
      }
      case 'house':
        this.house.value = m.house;
        return;
      case 'role': {
        if (m.uid === this.uid) this.role.value = m.role;
        let changed = false;
        for (const e of this.ents.values())
          if (e.uid === m.uid) {
            e.role = m.role;
            changed = true;
          }
        if (changed) this.syncRoster();
        this.notify(m.role === 'owner' ? 'บ้านนี้มีเจ้าของคนใหม่แล้ว' : 'บทบาทในบ้านเปลี่ยนแล้ว', 'info');
        return;
      }
      case 'loan': {
        const { v: _v, t: _t, ...n } = m;
        this.notify(loanText(n), 'info', { temp: true });
        this.onLoan?.(n);
        return;
      }
      case 'chips':
        pollNow();
        return;
      case 'error':
        this.lastError.value = m.code;
        if (m.code === 'no_area') this.areaWait?.answer(false);
        if (m.code.startsWith('lv_')) this.lvError.value = { code: m.code, n: Date.now() };
        if (m.code === 'too_many_reminds') toast('ตั้งเตือนครบ 50 รายการแล้ว ยกเลิกรายการเก่าที่กระดิ่ง', 3500);
        if (m.code === 'bad_remind_time') toast('เลือกเวลาในอนาคตไม่เกิน 30 วัน', 3500);
        if (m.code === 'poke_wait' || m.code === 'talk_wait' || m.code === 'no_target')
          this.onPokeError?.(m.code, m.reason);
        if (m.code === 'invite_wait' || m.code === 'no_target' || m.code === 'no_table')
          this.onInviteError?.(m.code, m.reason);
        if (m.code === 'dnd') this.onDndRefused?.(Number(m.reason) || 0);
        if (m.code === 'layout_invalid') this.onLayoutError?.(m.reason ?? '');
        if (m.code === 'mt_knock_wait' || m.code === 'mt_not_locked') this.meetKnocked.value = null;
        if (OWN_ERRORS.has(m.code)) this.onOwnError?.(m.code, m.reason);
        return;
    }
  }

  readonly lastError = signal<string | null>(null);
}
