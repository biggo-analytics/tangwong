import { type Reject, type Rng, reject } from '@tangwong/game-sdk';

export * from './report';
export * from './work';

/**
 * The meeting room (ห้องประชุม): the shared, lasting part of a meeting. That is the daily standup runner,
 * written updates (yesterday / today / blockers), the agenda, action items, raised hands and the lock on the door.
 *
 * Pure and synchronous like the games: no I/O, no clocks, no Math.random. The house Durable Object stores the
 * state, says who is in the room, relays the meeting whiteboard and broadcasts the view. Voice, cameras and
 * screens never pass through here: they go peer to peer between the people in the room.
 */

/** The map zone of the meeting room. People inside hear only each other. */
export const MEET_ZONE = 'meet';
/** Chairs at the meeting table; the same as the voice/video links one person opens. */
export const MEET_SEATS = 8;
/** Speaking time per person in a standup. */
export const TURN_CHOICES = [60, 90, 120, 180] as const;
export const DEFAULT_TURN_SECS = 90;
/** Most entries in the agenda and in the action items. */
export const MAX_LIST = 40;
export const UPDATE_TEXT_MAX = 300;
export const ITEM_TEXT_MAX = 140;
export const WHO_MAX = 24;
/** Written updates are kept this long. */
export const KEEP_UPDATE_DAYS = 14;
/** The view carries each person's latest update from this many days. */
export const VIEW_UPDATE_DAYS = 3;
export const KEEP_HISTORY = 10;
/** Times one person can be in the queue of one stand-up. */
export const MAX_TURNS = 10;
/** Strokes kept on the meeting whiteboard. */
export const MAX_WB_STROKES = 1500;
/** The meeting chat (แชทกลาง of the room): longest message. Every message is kept; history is read a page at a time. */
export const CHAT_TEXT_MAX = 500;
export const MEET_CHAT_PAGE = 100;
/** A standup still open after this long was abandoned; starting a new one closes it. */
export const STALE_STANDUP_MS = 3 * 3_600_000;
/** Shown in place of a name after that person asked to be forgotten. */
export const ERASED_NAME = 'ลบข้อมูลแล้ว';

const DAY_MS = 86_400_000;
/** Thailand has no daylight saving: days and the daily meeting time use UTC+7. */
const BANGKOK_MS = 7 * 3_600_000;

export type ListName = 'agenda' | 'todo';

export interface MeetPerson {
  uid: string;
  name: string;
}

/** One person's turn in a standup. `secs` is null until the turn ends (and stays null if it never came). */
export interface Turn extends MeetPerson {
  secs: number | null;
  skipped: boolean;
}

export interface Standup {
  by: MeetPerson;
  startedAt: number;
  /** When the current speaker started. */
  turnAt: number;
  /** Index of the current speaker in `order`. */
  at: number;
  turnSecs: number;
  order: Turn[];
}

/** A written standup update. One per person per day. */
export interface Update extends MeetPerson {
  /** YYYY-MM-DD in Bangkok time. */
  day: string;
  yesterday: string;
  today: string;
  blockers: string;
  at: number;
}

/** An agenda topic or an action item. `uid`/`name` wrote it; `who` (action items) is who will do it. */
export interface Item extends MeetPerson {
  id: number;
  text: string;
  done: boolean;
  who: string;
  /** Stable member identifier for assigned work. Older items carry a free-form name only. */
  assignee?: string;
  /** Action items: the day it is wanted by, "YYYY-MM-DD". Becomes the due date of its card. */
  due?: string;
  /** Action items: the task-board card made from it. Where that card is now is asked for separately (`mt.links`). */
  card?: number;
  at: number;
}

/** One message in the meeting chat. Only people in the room send and read it; it stays for late joiners. */
export interface MeetChat extends MeetPerson {
  id: number;
  text: string;
  at: number;
  /** A GitHub card (uid `sys:github`): the text is its plain summary, the card is what the chat draws. */
  card?: MeetCard;
  /** A card that came from a chat room (ADR 0040): which one, so the meeting chat can name and filter it. */
  src?: { ch: number; name: string };
}
export interface MeetCard {
  kind: 'pr' | 'review' | 'ci' | 'deploy' | 'push';
  state: 'run' | 'ok' | 'bad' | 'info';
  ref: string;
  title: string;
  detail?: string;
  /** See FeedCard in the protocol package: the news row of the chat. */
  name?: string;
  word?: string;
  meta?: string;
  more?: string;
  lines?: string[];
  updated?: number;
  links: { label: string; url: string }[];
}

export interface Hand extends MeetPerson {
  at: number;
}

/** A finished standup, kept for the history list and the copyable summary. */
export interface Summary {
  /** A real close in a configured room. Only the starter can request a private draft or publish it. */
  slackReview?: true;
  /** Optional receipt for this round. No credentials, Slack message text or URL in the meeting. */
  slack?: 'sending' | 'sent' | 'failed';
  /** A linked house group is an independent, opt-in delivery. No group id or text in the meeting. */
  lineReview?: true;
  line?: 'sending' | 'sent' | 'failed';
  id: number;
  day: string;
  by: MeetPerson;
  startedAt: number;
  endedAt: number;
  turnSecs: number;
  turns: { uid: string; name: string; secs: number | null; skipped: boolean }[];
  blockers: { uid: string; name: string; text: string }[];
}

/**
 * The meeting room is locked: people outside knock and someone inside lets them in. Anyone inside may lock it; anyone
 * inside, or staff from anywhere, may open it; it opens by itself when the last person leaves (the house says so).
 */
export interface MeetLock {
  by: MeetPerson;
  at: number;
}

export interface MeetSettings {
  /** Daily standup time "HH:MM" (Bangkok), or "" for none. */
  daily: string;
  /** Weekdays of the daily standup, 0 = Sunday … 6 = Saturday. */
  days: number[];
  /** Default speaking time per person. */
  turnSecs: number;
}

export interface MeetState {
  settings: MeetSettings;
  standup: Standup | null;
  updates: Update[];
  agenda: Item[];
  todo: Item[];
  hands: Hand[];
  history: Summary[];
  seq: number;
  lock: MeetLock | null;
}

/** What every member of the house sees. Nothing in a meeting is secret from the house. */
export interface MeetView {
  lineReview?: true;
  /** This room is connected to Slack. Only newer servers offer a private approval step. */
  slackDaily?: boolean;
  slackReview?: true;
  /** Today in Bangkok, so clients agree with the server on what "today's update" means. */
  day: string;
  settings: MeetSettings;
  standup: Standup | null;
  /** Each person's latest update from the last {@link VIEW_UPDATE_DAYS} days, newest first. */
  updates: Update[];
  agenda: Item[];
  todo: Item[];
  hands: Hand[];
  history: Summary[];
  /** Set while the room is locked (left out when it is open, and by older servers). */
  locked?: MeetLock;
  /**
   * The house's holidays that are near (YYYY-MM-DD), for {@link nextDaily}: they have no daily standup. Left out when
   * there are none, while no time is set, and by older servers.
   */
  off?: string[];
}

/** Who acts, and what the house knows about them right now. */
export interface MeetCtx {
  now: number;
  rng: Rng;
  /** The actor stands in the meeting room. */
  inRoom: boolean;
  /** The actor may run the room from anywhere: open its lock, clear the raised hands, set the daily standup (the house's build permission). */
  staff: boolean;
  /** The actor may delete what other people wrote (the house's board permission). Left out = false. */
  board?: boolean;
}

export type MeetAction =
  /**
   * Start a standup with the people in the room (`present`, in the order the house lists them). `first` is the order
   * the starter chose: those who are in the room speak first in that order, the rest follow as without it.
   */
  | { t: 'start'; by: MeetPerson; present: MeetPerson[]; shuffle: boolean; secs: number; first?: readonly string[] }
  /** The current speaker is done: on to the next (the last one ends the standup). */
  | { t: 'next'; by: MeetPerson }
  /** Pass over the current speaker (they can queue again with `join`). */
  | { t: 'skip'; by: MeetPerson }
  /** Queue yourself at the end of a running standup. */
  | { t: 'join'; by: MeetPerson }
  | { t: 'end'; by: MeetPerson }
  | { t: 'update'; by: MeetPerson; yesterday: string; today: string; blockers: string }
  | { t: 'add'; by: MeetPerson; list: ListName; text: string; who: string; assignee?: string; due?: string }
  /** Action items became cards (the server made them). */
  | { t: 'linked'; links: { id: number; card: number }[] }
  /** Cards are gone for good: their action items may be sent again. */
  | { t: 'unlinked'; cards: number[] }
  | { t: 'done'; by: MeetPerson; id: number; done: boolean }
  | { t: 'del'; by: MeetPerson; id: number }
  | { t: 'hand'; by: MeetPerson; up: boolean }
  | { t: 'hands.clear'; by: MeetPerson }
  /** Someone left the room or the house: their hand goes down. */
  | { t: 'away'; uid: string }
  | { t: 'config'; daily: string; days: number[]; turnSecs: number }
  /** Erase what one person wrote (PDPA request) and their name from summaries. */
  | { t: 'forget'; uid: string }
  /** Lock the room (someone inside) or open it (someone inside, or staff from anywhere). */
  | { t: 'lock'; by: MeetPerson; on: boolean }
  /** Nobody is left in the room: it opens by itself. */
  | { t: 'empty' };

export type MeetResult = { ok: true; state: MeetState } | Reject;

const ok = (state: MeetState): MeetResult => ({ ok: true, state });

export function meetInitial(): MeetState {
  return {
    settings: { daily: '', days: [1, 2, 3, 4, 5], turnSecs: DEFAULT_TURN_SECS },
    standup: null,
    updates: [],
    agenda: [],
    todo: [],
    hands: [],
    history: [],
    seq: 0,
    lock: null,
  };
}

/** Load a saved state, filling in anything added since it was saved. */
export function meetRestore(saved: Partial<MeetState> | null | undefined): MeetState {
  const base = meetInitial();
  if (!saved || typeof saved !== 'object') return base;
  return {
    ...base,
    ...saved,
    settings: { ...base.settings, ...saved.settings },
  };
}

/** YYYY-MM-DD in Bangkok. */
export function dayKey(now: number): string {
  return new Date(now + BANGKOK_MS).toISOString().slice(0, 10);
}

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function validDaily(daily: string): boolean {
  return daily === '' || HHMM.test(daily);
}

/** The next daily standup at or after `now` (minus a grace minute), or null when none is set. There is none on `off`. */
export function nextDaily(settings: MeetSettings, now: number, off: readonly string[] = []): number | null {
  const m = HHMM.exec(settings.daily);
  if (!m || settings.days.length === 0) return null;
  const mins = Number(m[1]) * 60 + Number(m[2]);
  const local = now + BANGKOK_MS;
  const midnight = Math.floor(local / DAY_MS) * DAY_MS;
  // each holiday can take the place of one standup, and the next one is a week later at most
  for (let d = 0; d < 8 + 7 * off.length; d++) {
    const start = midnight + d * DAY_MS;
    const weekday = new Date(start).getUTCDay();
    const at = start + mins * 60_000 - BANGKOK_MS;
    if (settings.days.includes(weekday) && at >= now - 60_000 && !off.includes(dayKey(at))) return at;
  }
  return null;
}

/** Pure operations. A Worker can replace these while views and reducers keep their wire format. */
export interface MeetingCalculations {
  speakers(start: Extract<MeetAction, { t: 'start' }>, rng: Rng): MeetPerson[];
  elapsed(ms: number): number;
  latest(updates: Update[], since: string): Update[];
  blockers(updates: Update[], day: string): Update[];
}

function latestUpdates(updates: Update[], since: string) {
  const latest = new Map<string, Update>();
  for (const u of updates) {
    if (u.day < since) continue;
    const prev = latest.get(u.uid);
    if (!prev || u.day > prev.day || (u.day === prev.day && u.at > prev.at)) latest.set(u.uid, u);
  }
  return [...latest.values()].sort((a, b) => b.at - a.at);
}

/** The view every member gets. */
export function meetView(s: MeetState, now: number, calc: MeetingCalculations = meetingCalculations): MeetView {
  const since = dayKey(now - (VIEW_UPDATE_DAYS - 1) * DAY_MS);
  return {
    day: dayKey(now),
    settings: s.settings,
    standup: s.standup,
    updates: calc.latest(s.updates, since),
    agenda: s.agenda,
    todo: s.todo,
    hands: s.hands,
    history: s.history,
    ...(s.lock ? { locked: s.lock } : {}),
  };
}

/** The speaker now, or null. */
export function currentTurn(s: Pick<MeetState, 'standup'>): Turn | null {
  const st = s.standup;
  return st ? (st.order[st.at] ?? null) : null;
}

function shuffled<T>(list: readonly T[], rng: Rng): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export const meetingCalculations: MeetingCalculations = {
  speakers(a, rng) {
    const seen = new Set<string>();
    const people = [...a.present, a.by].filter((p) => !seen.has(p.uid) && seen.add(p.uid));
    const rest = a.shuffle ? shuffled(people, rng) : people;
    const chosen = new Set<string>();
    const picked = (a.first ?? []).flatMap((uid) => {
      const p = people.find((q) => q.uid === uid);
      return p && !chosen.has(uid) && chosen.add(uid) ? [p] : [];
    });
    return [...picked, ...rest.filter((p) => !chosen.has(p.uid))];
  },
  elapsed: (ms) => Math.max(0, Math.round(ms / 1000)),
  latest: latestUpdates,
  blockers: (updates, day) => updates.filter((u) => u.day === day && u.blockers).sort((a, b) => a.at - b.at),
};

/** End the standup now: the current speaker's time is recorded and a summary goes into the history. */
function finish(s: MeetState, now: number, calc: MeetingCalculations): MeetState {
  const st = s.standup;
  if (!st) return s;
  const turns = st.order.map(({ uid, name, secs, skipped }, i) => ({
    uid,
    name,
    secs: i === st.at && secs === null ? calc.elapsed(now - st.turnAt) : secs,
    skipped,
  }));
  const day = dayKey(st.startedAt);
  const blockers = calc.blockers(s.updates, day).map((u) => ({ uid: u.uid, name: u.name, text: u.blockers }));
  const summary: Summary = {
    id: s.seq + 1,
    day,
    by: st.by,
    startedAt: st.startedAt,
    endedAt: now,
    turnSecs: st.turnSecs,
    turns,
    blockers,
  };
  return {
    ...s,
    seq: s.seq + 1,
    standup: null,
    history: [summary, ...s.history].slice(0, KEEP_HISTORY),
  };
}

/** Close the current turn (spoken or skipped) and move on; past the last turn the standup ends. */
function advance(s: MeetState, now: number, skipped: boolean, calc: MeetingCalculations): MeetState {
  const st = s.standup!;
  const order = st.order.map((t, i) =>
    i === st.at ? { ...t, secs: skipped ? 0 : calc.elapsed(now - st.turnAt), skipped } : t,
  );
  const next = { ...st, order, at: st.at + 1, turnAt: now };
  if (next.at >= order.length) return finish({ ...s, standup: { ...next, at: order.length } }, now, calc);
  return { ...s, standup: next };
}

/** One line: control characters become spaces. */
const clean = (text: string, max: number) =>
  text
    .replace(/\p{Cc}/gu, ' ')
    .trim()
    .slice(0, max);
/** Several lines: keep newlines (at most two in a row), drop other control characters. */
const cleanLines = (text: string, max: number) =>
  text
    .replace(/\r\n?/g, '\n')
    .replace(/[^\P{Cc}\n]/gu, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);

const listOf = (s: MeetState, id: number): ListName | null =>
  s.agenda.some((i) => i.id === id) ? 'agenda' : s.todo.some((i) => i.id === id) ? 'todo' : null;

export function meetApply(
  s: MeetState,
  a: MeetAction,
  ctx: MeetCtx,
  calc: MeetingCalculations = meetingCalculations,
): MeetResult {
  const { now } = ctx;
  const needRoom = () => reject('not_in_room', 'เข้าห้องประชุมก่อน');
  switch (a.t) {
    case 'start': {
      if (!ctx.inRoom) return needRoom();
      if (s.standup && now - s.standup.startedAt < STALE_STANDUP_MS) return reject('standup_running', 'กำลังสแตนด์อัปอยู่');
      if (!(TURN_CHOICES as readonly number[]).includes(a.secs)) return reject('bad_secs', 'เวลาต่อคนไม่ถูกต้อง');
      const base = s.standup ? finish(s, now, calc) : s;
      const order = calc.speakers(a, ctx.rng).map((p) => ({
        uid: p.uid,
        name: p.name,
        secs: null,
        skipped: false,
      }));
      return ok({
        ...base,
        standup: { by: a.by, startedAt: now, turnAt: now, at: 0, turnSecs: a.secs, order },
      });
    }
    case 'next':
    case 'skip':
    case 'end': {
      if (!s.standup) return reject('no_standup', 'ยังไม่ได้เริ่มสแตนด์อัป');
      if (!ctx.inRoom) return needRoom();
      if (a.t === 'end') return ok(finish(s, now, calc));
      return ok(advance(s, now, a.t === 'skip', calc));
    }
    case 'join': {
      const st = s.standup;
      if (!st) return reject('no_standup', 'ยังไม่ได้เริ่มสแตนด์อัป');
      if (!ctx.inRoom) return needRoom();
      if (st.order.some((t, i) => i >= st.at && t.uid === a.by.uid && t.secs === null))
        return reject('already_queued', 'คุณอยู่ในคิวแล้ว');
      if (st.order.filter((t) => t.uid === a.by.uid).length >= MAX_TURNS)
        return reject('queue_full', 'คุณพูดในรอบนี้ครบแล้ว');
      const order = [...st.order, { uid: a.by.uid, name: a.by.name, secs: null, skipped: false }];
      return ok({ ...s, standup: { ...st, order } });
    }
    case 'update': {
      const yesterday = cleanLines(a.yesterday, UPDATE_TEXT_MAX);
      const today = cleanLines(a.today, UPDATE_TEXT_MAX);
      const blockers = cleanLines(a.blockers, UPDATE_TEXT_MAX);
      if (!yesterday && !today && !blockers) return reject('empty_update', 'เขียนอย่างน้อยหนึ่งช่อง');
      const day = dayKey(now);
      const keep = dayKey(now - (KEEP_UPDATE_DAYS - 1) * DAY_MS);
      const update: Update = { uid: a.by.uid, name: a.by.name, day, yesterday, today, blockers, at: now };
      const updates = [update, ...s.updates.filter((u) => !(u.uid === a.by.uid && u.day === day) && u.day >= keep)];
      return ok({ ...s, updates });
    }
    case 'add': {
      const text = clean(a.text, ITEM_TEXT_MAX);
      if (!text) return reject('empty_item', 'เขียนข้อความก่อน');
      let list = s[a.list];
      if (list.length >= MAX_LIST) {
        // an item that is a card now lives on its board: it can make room like a ticked one
        const oldestDone = list.find((i) => i.done || i.card);
        if (!oldestDone) return reject('list_full', 'รายการเต็ม ลบหรือทำเครื่องหมายว่าเสร็จบางรายการก่อน');
        list = list.filter((i) => i !== oldestDone);
      }
      const item: Item = {
        id: s.seq + 1,
        uid: a.by.uid,
        name: a.by.name,
        text,
        done: false,
        who: a.list === 'todo' ? clean(a.who, WHO_MAX) : '',
        ...(a.list === 'todo' && a.assignee ? { assignee: a.assignee } : {}),
        ...(a.list === 'todo' && a.due ? { due: a.due } : {}),
        at: now,
      };
      return ok({ ...s, seq: s.seq + 1, [a.list]: [...list, item] });
    }
    case 'linked': {
      const made = new Map(a.links.map((l) => [l.id, l.card]));
      return ok({ ...s, todo: s.todo.map((i) => (made.has(i.id) ? { ...i, card: made.get(i.id)! } : i)) });
    }
    case 'unlinked': {
      const gone = new Set(a.cards);
      if (!s.todo.some((i) => i.card && gone.has(i.card))) return ok(s);
      return ok({
        ...s,
        todo: s.todo.map((item) => {
          if (!item.card || !gone.has(item.card)) return item;
          const { card: _, ...rest } = item;
          return rest;
        }),
      });
    }
    case 'done': {
      const list = listOf(s, a.id);
      if (!list) return reject('no_item', 'ไม่พบรายการนี้');
      return ok({ ...s, [list]: s[list].map((i) => (i.id === a.id ? { ...i, done: a.done } : i)) });
    }
    case 'del': {
      const list = listOf(s, a.id);
      if (!list) return reject('no_item', 'ไม่พบรายการนี้');
      const item = s[list].find((i) => i.id === a.id)!;
      if (item.uid !== a.by.uid && !ctx.board) return reject('not_allowed', 'เฉพาะคนเขียนหรือผู้ดูแลบ้านเท่านั้นที่ลบได้');
      return ok({ ...s, [list]: s[list].filter((i) => i.id !== a.id) });
    }
    case 'hand': {
      const raised = s.hands.some((h) => h.uid === a.by.uid);
      if (!a.up) return raised ? ok({ ...s, hands: s.hands.filter((h) => h.uid !== a.by.uid) }) : ok(s);
      if (!ctx.inRoom) return needRoom();
      return raised ? ok(s) : ok({ ...s, hands: [...s.hands, { uid: a.by.uid, name: a.by.name, at: now }] });
    }
    case 'hands.clear':
      if (!ctx.inRoom && !ctx.staff) return needRoom();
      return ok(s.hands.length ? { ...s, hands: [] } : s);
    case 'away':
      return ok(s.hands.some((h) => h.uid === a.uid) ? { ...s, hands: s.hands.filter((h) => h.uid !== a.uid) } : s);
    case 'config': {
      if (!ctx.staff) return reject('not_allowed', 'ต้องมีสิทธิ์ปรับห้องจึงจะตั้งค่าได้');
      if (!validDaily(a.daily)) return reject('bad_time', 'เวลาไม่ถูกต้อง');
      if (!(TURN_CHOICES as readonly number[]).includes(a.turnSecs)) return reject('bad_secs', 'เวลาต่อคนไม่ถูกต้อง');
      const days = [...new Set(a.days)].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort((x, y) => x - y);
      return ok({ ...s, settings: { daily: a.daily, days, turnSecs: a.turnSecs } });
    }
    case 'lock':
      if (a.on) {
        if (!ctx.inRoom) return needRoom();
        return ok(s.lock ? s : { ...s, lock: { by: a.by, at: now } });
      }
      if (!ctx.inRoom && !ctx.staff) return needRoom();
      return ok(s.lock ? { ...s, lock: null } : s);
    case 'empty':
      return ok(s.lock ? { ...s, lock: null } : s);
    case 'forget': {
      const gone = a.uid;
      const rename = <T extends { uid: string; name: string }>(x: T): T =>
        x.uid === gone ? { ...x, name: ERASED_NAME } : x;
      const st = s.standup;
      return ok({
        ...s,
        lock: s.lock ? { ...s.lock, by: rename(s.lock.by) } : null,
        updates: s.updates.filter((u) => u.uid !== gone),
        agenda: s.agenda.filter((i) => i.uid !== gone),
        todo: s.todo
          .filter((i) => i.uid !== gone)
          .map((item) => {
            if (item.assignee !== gone) return item;
            const { assignee: _, ...rest } = item;
            return { ...rest, who: '' };
          }),
        hands: s.hands.filter((h) => h.uid !== gone),
        standup: st ? { ...st, by: rename(st.by), order: st.order.map(rename) } : null,
        history: s.history.map((h) => ({
          ...h,
          by: rename(h.by),
          turns: h.turns.map(rename),
          blockers: h.blockers.filter((b) => b.uid !== gone),
        })),
      });
    }
  }
}

const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

/** "21 พ.ย." from YYYY-MM-DD. */
export function thaiDay(day: string): string {
  const [, m, d] = day.split('-').map(Number);
  return `${d} ${TH_MONTHS[(m ?? 1) - 1] ?? ''}`;
}

/** "09:05" in Bangkok time. */
export function bangkokClock(at: number): string {
  return new Date(at + BANGKOK_MS).toISOString().slice(11, 16);
}

/** "1:05" from seconds. */
export function mmss(secs: number): string {
  const s = Math.max(0, Math.round(secs));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Use the same Bangkok interval in history and on the clipboard, including overnight rounds. */
export function summaryPeriod(sum: Summary): string {
  const end = dayKey(sum.endedAt);
  const mins = Math.max(1, Math.round((sum.endedAt - sum.startedAt) / 60_000));
  return `${thaiDay(sum.day)} ${bangkokClock(sum.startedAt)}–${end === sum.day ? '' : `${thaiDay(end)} `}${bangkokClock(sum.endedAt)} (${mins} นาที)`;
}

/** Plain text to paste into a chat or a ticket. */
export function summaryText(sum: Summary): string {
  const lines = [`Daily standup ${summaryPeriod(sum)}`];
  for (const t of sum.turns)
    lines.push(`• ${t.name}: ${t.skipped ? 'ข้าม' : t.secs === null ? 'ยังไม่ถึงคิว' : mmss(t.secs)}`);
  if (sum.blockers.length) {
    lines.push('ติดอะไรอยู่:');
    for (const b of sum.blockers) lines.push(`- ${b.name}: ${b.text}`);
  } else lines.push('ไม่มีปัญหาที่บันทึกไว้');
  return lines.join('\n');
}

const DAY_SHORT = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];

/** "จ–ศ", "ทุกวัน", or a list such as "จ พ ศ". */
export function daysText(days: readonly number[]): string {
  const d = [...new Set(days)].sort((a, b) => a - b);
  if (d.length === 7) return 'ทุกวัน';
  if (d.join() === '1,2,3,4,5') return 'จ–ศ';
  return d.map((x) => DAY_SHORT[x]).join(' ');
}

/** Meeting minutes to paste anywhere: the agenda, action items and today's standup. */
export function minutesText(v: MeetView): string {
  const lines = [`บันทึกประชุม ${thaiDay(v.day)}`];
  if (v.agenda.length) {
    lines.push('', 'วาระ');
    for (const i of v.agenda) lines.push(`${i.done ? '☑' : '☐'} ${i.text}`);
  }
  if (v.todo.length) {
    lines.push('', 'สิ่งที่ต้องทำ');
    for (const i of v.todo) lines.push(`${i.done ? '☑' : '☐'} ${i.text}${i.who ? ` — ${i.who}` : ''}`);
  }
  const today = v.history.find((h) => h.day === v.day);
  if (today) lines.push('', summaryText(today));
  if (lines.length === 1) lines.push('ยังไม่มีวาระ งาน หรือสแตนด์อัปวันนี้');
  return lines.join('\n');
}

/**
 * Who on a board an action item belongs to: the assigned member when they are on it, else the one member the written
 * name matches. Null when neither: the card then only names them in its description.
 */
export function cardPerson(item: Pick<Item, 'who' | 'assignee'>, members: readonly MeetPerson[]): string | null {
  if (item.assignee) return members.some((m) => m.uid === item.assignee) ? item.assignee : null;
  const named = members.filter((m) => m.name === item.who);
  return item.who && named.length === 1 ? named[0]!.uid : null;
}
