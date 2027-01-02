/*
 * The calendar of a house (ADR 0057): one place for whatever has a date. It keeps appointments and important dates of
 * its own, and shows the rest from where it lives: standups, booked rooms, plans to play, due cards, sprints, leave,
 * holidays, and what the team rooms have with a date (ADR 0058). One client message `cal` with an `action`, answered
 * under its number; everything here is additive.
 *
 * Days are `YYYY-MM-DD` and times are minutes since midnight, all in Thai time. The days of something that repeats are
 * computed in Rust (`calendar/repeat.rs`), in the Worker and in the browser alike.
 */
import * as v from 'valibot';
import { lvDayNumber } from './leave';
import { OFFICE_ZONE } from './office';

export const CAL_TITLE_MAX = 100;
export const CAL_NOTE_MAX = 2000;
export const CAL_PLACE_MAX = 200;
export const CAL_GUESTS_MAX = 200;
/** Items of a house that are not over, and those of one person. */
export const CAL_ITEMS_MAX = 1000;
export const CAL_MINE_MAX = 300;
/** Single times of one item that were moved or taken out. */
export const CAL_MOVES_MAX = 200;
/** The longest look at once (a month with the ends of its weeks, or two), and the most entries in it. */
export const CAL_VIEW_DAYS = 62;
export const CAL_ROWS_MAX = 1500;
/** How far back something may start, and how far ahead. */
export const CAL_BACK_DAYS = 366;
export const CAL_AHEAD_DAYS = 5 * 366;
/** The longest entry: a day by the clock, or this many whole days. */
export const CAL_MINS_MAX = 1440;
export const CAL_DAYS_MAX = 60;
/** The longest search for a time, and the people in it. */
export const CAL_FREE_DAYS = 28;
export const CAL_FREE_PEOPLE = 50;
export const CAL_NOTICES_KEPT = 100;

/** Reminders in minutes before the start. A whole day starts at nine for this. */
export const CAL_REMIND = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10_080] as const;
export const CAL_WHOLE_DAY_START = 540;

/** `nth`: on the same weekday of the month, as in the second Tuesday (the fifth stands for the last). */
export const CAL_UNITS = ['day', 'week', 'month', 'nth', 'year'] as const;
export type CalUnit = (typeof CAL_UNITS)[number];
/** What a holiday or a day off does to one time: nothing, leave it out, or move it to the working day before or after. */
export const CAL_OFFS = ['keep', 'skip', 'before', 'after'] as const;
export type CalOff = (typeof CAL_OFFS)[number];

/**
 * What the calendar shows. The first two are its own; the rest live elsewhere in the house. The last three are from the
 * team rooms: a card of their Trello board, an appointment (or something to publish), and a task with a day.
 */
export const CAL_KINDS = [
  'meet',
  'day',
  'daily',
  'room',
  'event',
  'card',
  'check',
  'plan',
  'sprint',
  'leave',
  'holiday',
  'trello',
  'team',
  'job',
] as const;
export type CalKind = (typeof CAL_KINDS)[number];
/**
 * What came after the first calendar (ADR 0058). A page names those that it can show, and the house leaves out the rest:
 * an older page stops at a kind that it does not know. `ask` is leave that still waits for an answer.
 */
export const CAL_ALSO = ['trello', 'team', 'job', 'ask'] as const;
export type CalAlso = (typeof CAL_ALSO)[number];
export const CAL_VIEWS = ['month', 'week', 'day', 'list'] as const;
export type CalViewName = (typeof CAL_VIEWS)[number];
/** How the leave of others shows: not at all, only that they are away, or with the type. Never with a reason. */
export const CAL_LEAVE = ['none', 'away', 'type'] as const;
export type CalLeave = (typeof CAL_LEAVE)[number];
/** All of a repeating item, one time of it, or that time and those after it. */
export const CAL_SCOPES = ['all', 'one', 'next'] as const;
export type CalScope = (typeof CAL_SCOPES)[number];
export const CAL_ANSWERS = ['yes', 'maybe', 'no'] as const;
export type CalReply = (typeof CAL_ANSWERS)[number];

const whole = (min: number, max: number) => v.pipe(v.number(), v.integer(), v.minValue(min), v.maxValue(max));
const id = whole(1, Number.MAX_SAFE_INTEGER);
const day = v.pipe(
  v.string(),
  v.check((s) => lvDayNumber(s) !== undefined),
);
const line = (max: number) => v.pipe(v.string(), v.trim(), v.maxLength(max), v.regex(/^[^\p{Cc}]*$/u));
const uid = v.pipe(v.string(), v.minLength(1), v.maxLength(64));
const zone = v.pipe(v.string(), v.regex(OFFICE_ZONE));

export const CalRuleSchema = v.strictObject({
  unit: v.picklist(CAL_UNITS),
  every: whole(1, 99),
  /** `week`: which weekdays, 0 is Sunday. Left out: that of the first day. */
  days: v.optional(v.pipe(v.array(whole(0, 6)), v.minLength(1), v.maxLength(7))),
  /** The last day it may fall on, or how many times it happens. With neither it goes on. */
  until: v.optional(day),
  count: v.optional(whole(1, 500)),
  off: v.optional(v.picklist(CAL_OFFS)),
});
export type CalRule = v.InferOutput<typeof CalRuleSchema>;

const draft = {
  /** An appointment with people, or an important date for the house to know. */
  kind: v.picklist(['meet', 'day']),
  title: v.pipe(line(CAL_TITLE_MAX), v.minLength(1)),
  day,
  /** A whole day, and how many of them (1 when left out); or a time, with its length. */
  days: v.optional(whole(1, CAL_DAYS_MAX)),
  t1: v.optional(whole(0, 1439)),
  mins: v.optional(whole(5, CAL_MINS_MAX)),
  place: v.optional(line(CAL_PLACE_MAX)),
  /** A meeting room of the house. Two things cannot have it at once. */
  zone: v.optional(zone),
  note: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(CAL_NOTE_MAX), v.regex(/^(?:[^\p{Cc}]|[\n\r\t])*$/u))),
  /** Who sees it: the house, or only its maker and guests. */
  vis: v.optional(v.picklist(['house', 'guests'])),
  /** Everybody in the house is invited, those who join later too. */
  all: v.optional(v.boolean()),
  guests: v.optional(v.pipe(v.array(uid), v.maxLength(CAL_GUESTS_MAX))),
  rule: v.optional(CalRuleSchema),
  /** Left out: no reminder. */
  remind: v.optional(v.picklist(CAL_REMIND)),
};

export const CalActionSchema = v.variant('op', [
  v.strictObject({
    op: v.literal('view'),
    from: day,
    to: day,
    /** Of `CAL_ALSO`, what this page can show. A house that is older than the page passes over what it does not know. */
    also: v.optional(v.pipe(v.array(v.pipe(v.string(), v.maxLength(16))), v.maxLength(32))),
  }),
  /** One item, and with `own` that time of a repeating one. */
  v.strictObject({ op: v.literal('open'), id, own: v.optional(day) }),
  v.strictObject({ op: v.literal('new'), ...draft }),
  /** `one` changes its day, time, place, title and note; the people and the rule belong to the whole. */
  v.strictObject({
    op: v.literal('edit'),
    id,
    scope: v.picklist(CAL_SCOPES),
    own: v.optional(day),
    ...draft,
  }),
  v.strictObject({ op: v.literal('del'), id, scope: v.picklist(CAL_SCOPES), own: v.optional(day) }),
  /** With `own` only for that time. */
  v.strictObject({ op: v.literal('answer'), id, answer: v.picklist(CAL_ANSWERS), own: v.optional(day) }),
  /** When these people have time. `skip` is the item that is being changed: it does not stand in its own way. */
  v.strictObject({
    op: v.literal('free'),
    uids: v.pipe(v.array(uid), v.minLength(1), v.maxLength(CAL_FREE_PEOPLE)),
    mins: whole(5, CAL_MINS_MAX),
    from: day,
    to: day,
    zone: v.optional(zone),
    skip: v.optional(id),
  }),
  /** For holders of `forms`: how the house shows its calendar. `open` and `close` are its hours. */
  v.strictObject({
    op: v.literal('cfg'),
    leave: v.picklist(CAL_LEAVE),
    open: whole(0, 1380),
    close: whole(60, 1440),
    view: v.picklist(CAL_VIEWS),
  }),
  /** My own settings. With neither it only tells them. `new` gives the address for other calendars, or a fresh one. */
  v.strictObject({
    op: v.literal('me'),
    morning: v.optional(v.boolean()),
    feed: v.optional(v.picklist(['new', 'off'])),
  }),
  v.strictObject({ op: v.literal('notices') }),
  v.strictObject({ op: v.literal('read') }),
]);
export type CalAction = v.InferOutput<typeof CalActionSchema>;
export type CalDraft = Omit<Extract<CalAction, { op: 'new' }>, 'op'>;

/** One box of the calendar: a whole day or more (no `t1`), or a time. */
export interface CalEntry {
  k: CalKind;
  /** What it is, for its kind: the number of an item or card, a room, a person. */
  id: string;
  title: string;
  day: string;
  days?: number;
  t1?: number;
  mins?: number;
  /** A repeating item: this time's own day, which names it for good. */
  own?: string;
  /** Who made it, who is away, or whose checklist item it is. */
  uid?: string;
  /** The people in it, when they are few. `all`: the whole house. */
  who?: string[];
  all?: boolean;
  /** Mine: I am in it, it is my task or my leave. */
  mine?: boolean;
  /** I am invited: my answer, or `ask` while there is none. */
  my?: CalReply | 'ask';
  /** Something finished, such as a card that is done. */
  done?: boolean;
  place?: string;
  zone?: string;
  /** A board's name and colour, for what comes from the task boards. */
  board?: string;
  color?: string;
  /** Only its guests see it. */
  closed?: boolean;
  /** Its title is kept back: only that the room is taken. */
  busy?: boolean;
  // Added later (ADR 0058).
  /** Leave: the number of the request, for whoever may open it. */
  req?: number;
  /** Leave that nobody has agreed to yet. When it is not mine, it waits for me. `back`: sent back to be changed. */
  wait?: boolean | 'back';
  /** A page somewhere else: the card on Trello, or the link of an appointment. */
  url?: string;
  /** The list of its board that a card is in. */
  list?: string;
  /** The room whose team it belongs to. */
  team?: string;
}

/** Somebody on leave, as the one who is told may know it: never why (ADR 0058). */
export interface CalAway {
  uid: string;
  /** The parts of the day in minutes of it. Left out: the whole day. */
  at?: [from: number, to: number][];
  /** What kind of leave. */
  type?: string;
}
/** A day on which the house is closed or somebody is on leave. */
export interface CalOffDay {
  day: string;
  /** Closed: the name of the holiday. */
  off?: string;
  away?: CalAway[];
}
/** How far ahead an open page knows the days off: one that stays open goes on to the next day by itself. */
export const CAL_OFF_DAYS = 8;

export interface CalCfg {
  leave: CalLeave;
  open: number;
  close: number;
  view: CalViewName;
}

export interface CalView {
  from: string;
  to: string;
  rows: CalEntry[];
  /** There was more than fits. */
  cut?: boolean;
  cfg: CalCfg;
  /** The weekdays the house works. */
  week: number[];
}

/** When and where one time of an item is. */
export interface CalTime {
  title: string;
  day: string;
  days?: number;
  t1?: number;
  mins?: number;
  place?: string;
  zone?: string;
  note?: string;
}
export interface CalGuest {
  uid: string;
  name: string;
  answer?: CalReply;
}
export interface CalItem extends CalTime {
  id: number;
  kind: 'meet' | 'day';
  uid: string;
  name: string;
  vis: 'house' | 'guests';
  all?: boolean;
  /** With `all`, only those who have answered. */
  guests: CalGuest[];
  rule?: CalRule;
  remind?: number;
  /** The time that was opened, when it repeats. `moved`: it was changed on its own. */
  one?: CalTime & { own: string; moved?: boolean };
  my?: CalReply | 'ask';
  /** I may change and delete it. */
  can: boolean;
  /** Changed last, in milliseconds. */
  changed: number;
}

/** Somebody is busy: what with, when the one who asks may know. */
export interface CalBusy {
  uid: string;
  day: string;
  t1: number;
  mins: number;
  title?: string;
  leave?: boolean;
}
export interface CalSlot {
  day: string;
  t1: number;
  /** Who cannot come then. */
  away: string[];
}

export interface CalMe {
  /** A short list of the day, every morning the house works. */
  morning: boolean;
  /** The secret address for other calendar programs, below the address of the site. */
  feed?: string;
  /** I may change how the house shows its calendar. */
  manage: boolean;
}
/** What a form needs to know of the days ahead: when the house works, and when it is closed. */
export interface CalDays {
  week: number[];
  holidays: { day: string; name: string }[];
}

/**
 * `gone`: it is not there, or not for me. `denied`: mine to see, not to change. `full` and `mine`: too much in the house,
 * or of my own. `far`: too long ago or too far ahead. `room`: taken, with the day and by what. `never`: the rule gives no
 * day at all. `moves`: too many single times were changed. `busy`: too much at once, so try again in a moment.
 */
export type CalNo = 'gone' | 'denied' | 'full' | 'mine' | 'far' | 'room' | 'never' | 'moves' | 'busy' | 'bad';

export type CalAnswer =
  | { is: 'view'; view: CalView }
  | { is: 'item'; item: CalItem }
  /** Saved: its number, and the day it (first) falls on. */
  | { is: 'done'; id: number; day?: string }
  | { is: 'free'; slots: CalSlot[]; busy: CalBusy[]; days: string[] }
  | { is: 'me'; me: CalMe; cfg: CalCfg; days: CalDays }
  | { is: 'no'; no: CalNo; day?: string; what?: string };

/** `new`: invited. `edit`: its time or place changed. `gone`: called off. The rest are answers, for whoever made it. */
export type CalNoticeKind = 'new' | 'edit' | 'gone' | 'yes' | 'maybe' | 'no' | 'soon';
export interface CalNotice {
  id: number;
  kind: CalNoticeKind;
  item: number;
  own?: string;
  /** Written by the house, ready to show. */
  text: string;
  at: number;
  read: boolean;
}

export type CalServerMsg =
  | ({ v: 1; t: 'cal'; req: number } & CalAnswer)
  /** Something in the calendar changed: whoever shows it asks again. */
  | { v: 1; t: 'cal.moved' }
  /** Of today and the days after it those on which something is off. On connecting, and whenever it changes. */
  | { v: 1; t: 'cal.off'; days: CalOffDay[] }
  | { v: 1; t: 'cal.notices'; items: CalNotice[]; unread: number };
