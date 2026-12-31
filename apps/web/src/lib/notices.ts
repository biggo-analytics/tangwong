/**
 * The bell's list: what happened while I was in the house, kept on this device (the last 30 per house) so a reload
 * does not lose it. Only short sentences, names and a target are stored, never the text of a chat message.
 */
import { storeGet, storeSet } from './util';

export type NoticeKind =
  'join' | 'knock' | 'event' | 'info' | 'dm' | 'mention' | 'reply' | 'missed' | 'invite' | 'room';

/** Where a click on the notice goes. */
export type NoticeTarget =
  | { k: 'conv'; ch?: number; dm?: string; id?: number }
  | { k: 'events'; id?: number }
  | { k: 'note'; id: number }
  /** A task or an appointment (notices of the server, never saved on this device). */
  | { k: 'task'; board: number; card: number }
  | { k: 'cal'; id: number; own?: string };

export interface Notice {
  id: number;
  text: string;
  at: number;
  kind: NoticeKind;
  /** The person it is about, shown in bold at the start of `text`. */
  who?: string;
  /** Who it is about (their id), so their notices can go when they erase their data. */
  uid?: string;
  /** Only for this visit: names a person we cannot tie to an id, so it is never saved. */
  temp?: boolean;
  target?: NoticeTarget;
  /** The activity line of a reminder, so it is added to this list once. */
  remind?: number;
  /** How many messages a coalesced room notice stands for. */
  count?: number;
  read?: boolean;
}

export const NOTICE_MAX = 30;
/** A notice older than this is dropped (it also bounds how long a person's name outlives their erasure). */
export const NOTICE_MAX_AGE = 7 * 86_400_000;

/** What notify() takes about the person: when a name is given, so is their id (or undefined when it is not known). */
export type NoticeAbout = { temp?: boolean } & (
  | { who?: undefined; uid?: string }
  | { who: string; uid: string | undefined }
);

const KINDS: readonly string[] = [
  'join',
  'knock',
  'event',
  'info',
  'dm',
  'mention',
  'reply',
  'missed',
  'invite',
  'room',
];

/** One list per account and house, so people sharing a browser never see each other's. */
export const noticesKey = (house: string, uid: string) => `tw-notices-${uid}-${house}`;

const validTarget = (t: unknown): t is NoticeTarget => {
  if (!t || typeof t !== 'object') return false;
  const o = t as Record<string, unknown>;
  if (o.k === 'events')
    return o.id === undefined || (typeof o.id === 'number' && Number.isSafeInteger(o.id) && o.id > 0);
  if (o.k === 'note') return Number.isInteger(o.id);
  if (o.k === 'task') return Number.isInteger(o.board) && Number.isInteger(o.card);
  return (
    o.k === 'conv' &&
    (o.ch === undefined || Number.isInteger(o.ch)) &&
    (o.dm === undefined || typeof o.dm === 'string') &&
    (o.id === undefined || Number.isInteger(o.id))
  );
};

const valid = (n: unknown): n is Notice => {
  if (!n || typeof n !== 'object') return false;
  const o = n as Record<string, unknown>;
  return (
    Number.isInteger(o.id) &&
    typeof o.text === 'string' &&
    o.text.length <= 300 &&
    typeof o.at === 'number' &&
    typeof o.kind === 'string' &&
    KINDS.includes(o.kind) &&
    (o.who === undefined || typeof o.who === 'string') &&
    (o.uid === undefined || typeof o.uid === 'string') &&
    (o.target === undefined || validTarget(o.target)) &&
    (o.count === undefined || Number.isInteger(o.count)) &&
    (o.read === undefined || typeof o.read === 'boolean')
  );
};

// An actor's name can only be kept if a purge message can identify it later.
const persistable = (n: Notice) => !n.temp && (!n.who || !!n.uid || (n.target?.k === 'conv' && !!n.target.dm));

/** What this device kept for the house (nothing when it is absent or damaged). */
export function loadNotices(house: string, uid: string, now = Date.now()): Notice[] {
  const saved = storeGet<unknown>(noticesKey(house, uid), []);
  if (!Array.isArray(saved)) return [];
  const fresh = saved
    .filter((n) => valid(n) && persistable(n) && n.at <= now && now - n.at < NOTICE_MAX_AGE)
    .slice(0, NOTICE_MAX);
  // a tab opened before the switch went off may have saved a join notice again
  const kept = readJoinNotices(house, uid) ? fresh : withoutJoins(fresh);
  if (kept.length !== saved.length) saveNotices(house, uid, kept);
  return kept;
}

export function saveNotices(house: string, uid: string, list: readonly Notice[]) {
  storeSet(noticesKey(house, uid), list.filter(persistable).slice(0, NOTICE_MAX));
}

/** The notices without those about a person who left and erased their data. */
export const withoutPerson = (list: readonly Notice[], gone: string): Notice[] =>
  list.filter((n) => n.uid !== gone && !(n.target?.k === 'conv' && n.target.dm === gone));

export const unreadCount = (list: readonly Notice[]) => list.filter((n) => !n.read).length;

export type NoticeFilter = 'all' | 'msg' | 'at' | 'call' | 'task';

/** Which filter chips a notice shows under (every notice shows under "all"). */
export function noticeInFilter(n: Notice, f: NoticeFilter): boolean {
  if (f === 'all') return true;
  if (f === 'msg') return n.kind === 'dm' || n.kind === 'room';
  if (f === 'task') return false; // task notices come from the server, so they are not in this list
  if (f === 'at') return n.kind === 'mention' || n.kind === 'reply';
  return n.kind === 'knock' || n.kind === 'missed' || n.kind === 'invite';
}

const DAY = 86_400_000;
const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** The heading a notice sits under: วันนี้, เมื่อวาน, or its date. */
export function noticeDay(at: number, now: number): string {
  const diff = Math.round((startOfDay(now) - startOfDay(at)) / DAY);
  if (diff <= 0) return 'วันนี้';
  if (diff === 1) return 'เมื่อวาน';
  return new Date(at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
}

/** "เมื่อกี้", "5 นาที", "2 ชม." for the last hours, then the clock. */
export function noticeAgo(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return 'เมื่อกี้';
  if (s < 3600) return `${Math.floor(s / 60)} นาที`;
  if (s < 6 * 3600) return `${Math.floor(s / 3600)} ชม.`;
  return new Date(at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
}

const sameConv = (a: NoticeTarget | undefined, b: NoticeTarget) =>
  a?.k === 'conv' &&
  b.k === 'conv' &&
  (b.dm !== undefined ? a.dm === b.dm : a.dm === undefined && (a.ch ?? 0) === (b.ch ?? 0));

/**
 * Messages in one conversation add to its unread notice ("ห้องรวม · 5 ข้อความใหม่") instead of making a new one each,
 * and the notice moves to the top. A notice that was read starts a new one.
 */
function bump(
  list: readonly Notice[],
  kind: 'room' | 'dm',
  target: NoticeTarget,
  text: (count: number) => string,
  who: string | undefined,
  now: number,
  nextId: () => number,
): Notice[] {
  const open = list.find((n) => n.kind === kind && !n.read && sameConv(n.target, target));
  const count = (open?.count ?? 0) + 1;
  const next: Notice = {
    id: open?.id ?? nextId(),
    kind,
    at: now,
    count,
    text: text(count),
    target,
    ...(who ? { who } : {}),
  };
  return [next, ...list.filter((n) => n !== open)].slice(0, NOTICE_MAX);
}

export const addRoomMessage = (
  list: readonly Notice[],
  room: { ch: number; name: string },
  now: number,
  nextId: () => number,
) => bump(list, 'room', { k: 'conv', ch: room.ch }, (n) => `${room.name} · ${n} ข้อความใหม่`, undefined, now, nextId);

export const addDmMessage = (
  list: readonly Notice[],
  peer: { uid: string; name: string },
  now: number,
  nextId: () => number,
) =>
  bump(
    list,
    'dm',
    { k: 'conv', dm: peer.uid },
    (n) => `${peer.name} ส่งข้อความส่วนตัวถึงคุณ${n > 1 ? ` · ${n} ข้อความ` : ''}`,
    peer.name,
    now,
    nextId,
  );

/** Does this notice point at the conversation (a room or a private chat)? */
export const noticeIsAbout = (n: Notice, conv: { ch?: number; dm?: string }) =>
  !!n.target && sameConv(n.target, { k: 'conv', ...conv });

// the "ข้อความในห้อง" choice: do rooms left on their default add their messages to the bell?
const ROOMS_KEY = 'tw-notice-rooms';
export const readRoomNotices = (): boolean => storeGet<boolean>(ROOMS_KEY, true) !== false;
export const writeRoomNotices = (on: boolean) => storeSet(ROOMS_KEY, on);

// the "แจ้งเมื่อมีคนเข้าบ้าน" choice, one per account and house like the list itself
export const joinNoticesKey = (house: string, uid: string) => `tw-notice-joins-${uid}-${house}`;
export const readJoinNotices = (house: string, uid: string): boolean =>
  storeGet<boolean>(joinNoticesKey(house, uid), true) !== false;
export const writeJoinNotices = (house: string, uid: string, on: boolean) => storeSet(joinNoticesKey(house, uid), on);

/** The notices without the "someone came into the house" ones. */
export const withoutJoins = (list: readonly Notice[]): Notice[] => list.filter((n) => n.kind !== 'join');
