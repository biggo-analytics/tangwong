/*
 * Leave requests (ADR 0043, and ADR 0056 for the way a request goes). One client message `lv` with an `action` (like
 * `gh`), and server messages that carry only what the receiver may see. Everything here is additive; old clients ignore
 * a `t` they do not know. The Worker computes with the Rust kernel `leave.rs`; the functions here are its reference and
 * give the form its preview.
 */
import * as v from 'valibot';
import type { Perm } from './roles';

export const LV_TYPES_MAX = 20;
export const LV_STEPS_MAX = 4;
/** Requests one person may make in a calendar year (cancelled ones included). */
export const LV_REQ_YEAR_MAX = 500;
export const LV_REASON_MAX = 300;
export const LV_NOTE_MAX = 300;
export const LV_NAME_MAX = 30;
export const LV_RANGE_MAX_DAYS = 366;
/** How many days back a request may start (sick leave is often filed afterwards), unless its type says otherwise. */
export const LV_BACK_DAYS = 30;
/** The weekdays a house works, unless it says otherwise: Monday to Friday (0 is Sunday). */
export const LV_WEEK: readonly number[] = [1, 2, 3, 4, 5];
/** Whether pay goes on, in part or not at all. For people to read; nothing is computed from it. */
export const LV_PAYS = ['full', 'part', 'none'] as const;
export type LvPay = (typeof LV_PAYS)[number];
/** Documents of a request: how many, how large each, and which kinds. */
export const LV_FILES_MAX = 5;
export const LV_FILE_BYTES = 10 * 1024 * 1024;
export const LV_FILE_TYPES: readonly string[] = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
export const LV_FILE_ID = /^v[a-z0-9]{20}$/;
/** All documents of a house together. */
export const LV_FILES_QUOTA = 500_000_000;
/** Requests approved at once. */
export const LV_BULK_MAX = 30;
/** Working days until an approver hears of a waiting request again, unless the house says otherwise (0: never). */
export const LV_REMIND = 1;
/** How often at most: after this many mornings nobody is helped by another one. */
export const LV_REMIND_TIMES = 5;
/** Working minutes in one day: 8 hours. */
export const LV_DAY_MINS = 480;
/** Teams (a team is a group of people with heads who approve their leave), and people in one. */
export const LV_GROUPS_MAX = 30;
export const LV_GROUP_MEMBERS_MAX = 200;
/** Requests one person may have waiting at once. */
export const LV_WAIT_MAX = 30;
/** Phase 2: holidays kept, rows of one holiday import, a name's length, the most days carried over. */
export const LV_HOLIDAYS_MAX = 400;
export const LV_HOL_IMPORT_MAX = 200;
export const LV_HOL_NAME_MAX = 160;
export const LV_CARRY_MAX = 60;
/** Notices kept per person. */
export const LV_NOTICES_KEPT = 100;

export const LV_PARTS = ['full', 'am', 'pm', 'hours'] as const;
/** `am`: the last day only the morning; `pm`: the first day only the afternoon; `hours`: one day, from t1 to t2. */
export type LvPart = (typeof LV_PARTS)[number];
export const LV_STATUSES = ['wait', 'ok', 'no', 'cancelled'] as const;
export type LvStatus = (typeof LV_STATUSES)[number];
export const LV_MODES = ['approve', 'auto'] as const;
export type LvMode = (typeof LV_MODES)[number];
export const LV_STEP_KINDS = ['lead', 'role', 'member', 'owner'] as const;
export type LvStepKind = (typeof LV_STEP_KINDS)[number];

export const LV_YEAR_STARTS = ['01-01', '10-01'] as const;
/** When the year of days begins: 1 January (the calendar year) or 1 October (the fiscal year). */
export type LvYearStart = (typeof LV_YEAR_STARTS)[number];
/** New columns go at the end: an open page of an older version reads the preview by position. */
export const LV_CSV_COLS = ['name', 'team', 'type', 'from', 'to', 'days', 'status', 'by', 'no', 'pay'] as const;
export type LvCsvCol = (typeof LV_CSV_COLS)[number];

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^([01]\d|2[0-3]):(00|30)$/;

/** Days since 1970-01-01 of a `YYYY-MM-DD` date, or undefined when it is not a real date. */
export function lvDayNumber(date: string): number | undefined {
  const m = DATE.exec(date);
  if (!m) return undefined;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return undefined;
  return Math.round(t / 86_400_000);
}
/** The period a date falls in: its calendar year, or with `10-01` the year in which that fiscal year began. */
export function lvPeriod(date: string, start: LvYearStart): number {
  const y = Number(date.slice(0, 4));
  return start === '10-01' && Number(date.slice(5, 7)) < 10 ? y - 1 : y;
}
/** The first and last day of a period. */
export function lvPeriodRange(period: number, start: LvYearStart): { from: string; to: string } {
  return start === '10-01'
    ? { from: `${period}-10-01`, to: `${period + 1}-09-30` }
    : { from: `${period}-01-01`, to: `${period}-12-31` };
}

/**
 * Whether a request starting on `from` may be filed on `today`: 'ok', 'late' (before the days a type needs in advance),
 * 'past' (further back than the type allows) or 'far' (past the end of next year).
 */
export function lvFiling(
  advance: number,
  from: string,
  today: string,
  back: number = LV_BACK_DAYS,
): 'ok' | 'late' | 'past' | 'far' {
  const start = lvDayNumber(from);
  const now = lvDayNumber(today);
  if (start === undefined || now === undefined || start < now - back) return 'past';
  if (advance && start < now + advance) return 'late';
  return Number(from.slice(0, 4)) > Number(today.slice(0, 4)) + 1 ? 'far' : 'ok';
}
/** The earliest start for a type that needs `advance` days: `today` plus that, as `YYYY-MM-DD`. */
export function lvEarliest(advance: number, today: string): string {
  const now = lvDayNumber(today) ?? 0;
  return new Date((now + advance) * 86_400_000).toISOString().slice(0, 10);
}
export interface LvHolRow {
  /** The line in the file (1 is the first). */
  line: number;
  day?: string;
  name: string;
  /** The date as it is written in the file, for the preview. */
  raw?: string;
  /** `date`: the date cannot be read; `name`: no name or too long; `dup`: the same day again in this file. */
  error?: 'date' | 'name' | 'dup';
}
/** A date as `YYYY-MM-DD` (Gregorian) or `DD/MM/YYYY` (a Buddhist year above 2400), or undefined when it is not one. */
export function lvParseDay(raw: string): string | undefined {
  const t = raw.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  const th = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (!iso && !th) return undefined;
  const [y, m, d] = iso
    ? [Number(iso[1]), Number(iso[2]), Number(iso[3])]
    : [Number(th?.[3]) > 2400 ? Number(th?.[3]) - 543 : Number(th?.[3]), Number(th?.[2]), Number(th?.[1])];
  const day = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return lvDayNumber(day) === undefined ? undefined : day;
}
/** One CSV line into cells: commas, double quotes and quoted commas; not multi-line cells. */
function csvCells(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out;
}
/**
 * Read a holiday file: a date and a name on each line. A first line that is a heading is skipped; a day twice in the
 * file keeps its first line. At most `LV_HOL_IMPORT_MAX` lines are read (`more`: there were more).
 */
export function lvParseHolidays(text: string): { rows: LvHolRow[]; more: boolean } {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r\n|\r|\n/)
    .map((l, i) => ({ l, line: i + 1 }))
    .filter((x) => x.l.trim());
  const first = lines[0] ? csvCells(lines[0].l)[0] : undefined;
  if (first !== undefined && lvParseDay(first) === undefined && /วันที่|date/i.test(first)) lines.shift();
  const rows: LvHolRow[] = [];
  const seen = new Set<string>();
  for (const x of lines.slice(0, LV_HOL_IMPORT_MAX)) {
    const [a = '', ...rest] = csvCells(x.l);
    const name = rest.join(',').trim();
    const day = lvParseDay(a);
    const row: LvHolRow = { line: x.line, name, raw: a.trim() };
    if (day === undefined) row.error = 'date';
    else {
      row.day = day;
      if (!name || name.length > LV_HOL_NAME_MAX || /\p{Cc}/u.test(name)) row.error = 'name';
      else if (seen.has(day)) row.error = 'dup';
      seen.add(day);
    }
    rows.push(row);
  }
  return { rows, more: lines.length > LV_HOL_IMPORT_MAX };
}
/**
 * One CSV cell: quoted, and a leading `= + - @` (full-width ones too) made harmless so a spreadsheet never runs a name as a
 * formula. Some spreadsheets start a new cell at `;` or a tab, so a text with one of those is quoted as well.
 */
export function lvCsvCell(value: string | number): string {
  let t = String(value);
  if (/^[=+\-@\t\r\uff1d\uff0b\uff0d\uff20]/.test(t) && !/^-?\d+(\.\d+)?$/.test(t)) t = `'${t}`;
  return /[",;\t\n\r]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t;
}

/** 0 is Sunday (1970-01-01 was a Thursday). */
const weekday = (day: number) => (((day + 4) % 7) + 7) % 7;
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

export interface LvSpan {
  from: string;
  to: string;
  part: LvPart;
  t1?: string | undefined;
  t2?: string | undefined;
}
/** Which days count: the weekdays the house works, or `every` day of the calendar, as the law counts maternity leave. */
export interface LvCount {
  week?: readonly number[] | undefined;
  every?: boolean | undefined;
}
/**
 * Working minutes a request takes: the days the house works, 480 each, and not its holidays (`holidays`, as
 * `YYYY-MM-DD`; a holiday is no working day, so it neither counts nor takes a half day off). A half day is 240. By
 * hours it is one day (`from` = `to`) and the lunch hour 12:00 to 13:00 does not count. Returns undefined for a span
 * that makes no sense, and 0 for one that holds no working day.
 */
export function lvMinutes(s: LvSpan, holidays?: ReadonlySet<string>, count: LvCount = {}): number | undefined {
  const a = lvDayNumber(s.from);
  const b = lvDayNumber(s.to);
  if (a === undefined || b === undefined || b < a || b - a >= LV_RANGE_MAX_DAYS) return undefined;
  const week = count.week ?? LV_WEEK;
  const work = (d: number) =>
    !!count.every || (week.includes(weekday(d)) && !holidays?.has(new Date(d * 86_400_000).toISOString().slice(0, 10)));
  if (s.part === 'hours') {
    if (a !== b || !s.t1 || !s.t2 || !TIME.test(s.t1) || !TIME.test(s.t2)) return undefined;
    const [m1, m2] = [minutes(s.t1), minutes(s.t2)];
    if (m2 <= m1) return undefined;
    const lunch = Math.max(0, Math.min(m2, 13 * 60) - Math.max(m1, 12 * 60));
    return work(a) ? Math.min(LV_DAY_MINS, m2 - m1 - lunch) : 0;
  }
  let days = 0;
  for (let d = a; d <= b; d++) if (work(d)) days++;
  let total = days * LV_DAY_MINS;
  if (s.part === 'pm' && work(a)) total -= LV_DAY_MINS / 2;
  if (s.part === 'am' && work(b)) total -= LV_DAY_MINS / 2;
  return Math.max(0, total);
}

/** The first day the house works after `date`, or undefined in a house that does not work within a year. */
export function lvReturn(date: string, holidays?: ReadonlySet<string>, week = LV_WEEK): string | undefined {
  const from = lvDayNumber(date);
  if (from === undefined) return undefined;
  for (let d = from + 1; d <= from + LV_RANGE_MAX_DAYS; d++) {
    const day = new Date(d * 86_400_000).toISOString().slice(0, 10);
    if (week.includes(weekday(d)) && !holidays?.has(day)) return day;
  }
  return undefined;
}

/** Whether two requests share any time. A morning ends at 12:00 and an afternoon begins at 13:00. */
export function lvClash(a: LvSpan, b: LvSpan): boolean {
  const nr = (date: string) => lvDayNumber(date) ?? 0;
  const on = (s: LvSpan, day: number): [number, number] =>
    s.part === 'hours'
      ? [minutes(s.t1 ?? '00:00'), minutes(s.t2 ?? '24:00')]
      : [s.part === 'pm' && day === nr(s.from) ? 13 * 60 : 0, s.part === 'am' && day === nr(s.to) ? 12 * 60 : 24 * 60];
  const first = Math.max(nr(a.from), nr(b.from));
  const last = Math.min(nr(a.to), nr(b.to));
  if (first > last) return false;
  // in between both take the whole day
  return (
    first + 1 < last || [first, last].some((day) => on(a, day)[0] < on(b, day)[1] && on(b, day)[0] < on(a, day)[1])
  );
}

const id = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(Number.MAX_SAFE_INTEGER));
const text = (max: number) => v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(max), v.regex(/^[^\p{Cc}]*$/u));
const note = v.pipe(v.string(), v.trim(), v.maxLength(LV_NOTE_MAX), v.regex(/^(?:[^\p{Cc}]|[\n\r\t])*$/u));
const date = v.pipe(
  v.string(),
  v.check((s) => lvDayNumber(s) !== undefined),
);
const time = v.pipe(v.string(), v.regex(TIME));
const uid = v.pipe(v.string(), v.minLength(1), v.maxLength(64));
const upTo = (max: number) => v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(max));
const files = v.pipe(v.array(v.pipe(v.string(), v.regex(LV_FILE_ID))), v.maxLength(LV_FILES_MAX));

export const LvTypeSchema = v.strictObject({
  /** Left out for a new type. */
  id: v.optional(id),
  name: text(LV_NAME_MAX),
  /** Days a year; 0 means none. */
  days: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(366)),
  mode: v.picklist(LV_MODES),
  /** Days ahead a request must be made; 0 means no rule. */
  advance: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(60)),
  /** May be taken by the hour. */
  hourly: v.boolean(),
  // Added later (ADR 0056). A page from before sends none of them, and the house then keeps what it has.
  pay: v.optional(v.picklist(LV_PAYS)),
  /** A document is asked for from this many days on, such as a medical certificate; 0 means never. */
  doc: v.optional(upTo(366)),
  /** The most days in one request; 0 means no limit but the days a year. */
  run: v.optional(upTo(366)),
  /** How many days back a request may start; left out: LV_BACK_DAYS. */
  back: v.optional(upTo(366)),
  /** Weekends and holidays count too. */
  every: v.optional(v.boolean()),
});
export type LvType = v.InferOutput<typeof LvTypeSchema> & { id: number };

export const LvStepSchema = v.strictObject({
  kind: v.picklist(LV_STEP_KINDS),
  /** A role id (`role`) or a member (`member`); left out for `lead` (the head of the requester's team) and `owner`. */
  ref: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(64))),
});
export type LvStep = v.InferOutput<typeof LvStepSchema>;

export const LvActionSchema = v.variant('op', [
  /** My view: settings, balances, my requests and what waits for me. */
  v.strictObject({ op: v.literal('state') }),
  /** Only the small facts for the entry button. */
  v.strictObject({ op: v.literal('badge') }),
  /** `forms`: types, approval steps, the room for cards (null: no room) and whether the house uses the form. */
  v.strictObject({
    op: v.literal('cfg'),
    on: v.boolean(),
    types: v.pipe(v.array(LvTypeSchema), v.maxLength(LV_TYPES_MAX)),
    steps: v.pipe(v.array(LvStepSchema), v.maxLength(LV_STEPS_MAX)),
    room: v.nullable(id),
    /** Phase 2: when the year of days begins, and how many days left over carry to the next year (null: none). */
    yearStart: v.optional(v.picklist(LV_YEAR_STARTS)),
    carry: v.optional(v.nullable(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(LV_CARRY_MAX)))),
    /** The weekdays the house works (0 is Sunday). */
    week: v.optional(v.pipe(v.array(upTo(6)), v.minLength(1), v.maxLength(7))),
    /** Working days until a waiting request is brought up again, and until the owner is asked as well (0: never). */
    remind: v.optional(upTo(30)),
    rise: v.optional(upTo(30)),
  }),
  /** `forms`: add holidays (a day not in the working days), or when a day is there, `update` its name or `skip` it. */
  v.strictObject({
    op: v.literal('hol'),
    days: v.pipe(
      v.array(v.strictObject({ day: date, name: text(LV_HOL_NAME_MAX) })),
      v.minLength(1),
      v.maxLength(LV_HOL_IMPORT_MAX),
    ),
    mode: v.picklist(['skip', 'update']),
  }),
  v.strictObject({ op: v.literal('hol.del'), day: date }),
  /**
   * `forms`: set a person's extra (or fewer) days for a period, per type, with the reason the person will read.
   * A type left out keeps its value; 0 removes it.
   */
  v.strictObject({
    op: v.literal('adj'),
    uid,
    period: v.pipe(v.number(), v.integer(), v.minValue(2000), v.maxValue(2200)),
    items: v.pipe(
      v.array(v.strictObject({ type: id, days: v.pipe(v.number(), v.integer(), v.minValue(-366), v.maxValue(366)) })),
      v.minLength(1),
      v.maxLength(LV_TYPES_MAX),
    ),
    reason: text(LV_REASON_MAX),
  }),
  /** "Who is away": the approved leave in a range of dates that this person may see, with no reason. */
  v.strictObject({ op: v.literal('away'), from: date, to: date }),
  /** `leave.all`: a CSV of a period, never with a reason. */
  v.strictObject({
    op: v.literal('csv'),
    period: v.pipe(v.number(), v.integer(), v.minValue(2000), v.maxValue(2200)),
    type: v.optional(id),
    uid: v.optional(uid),
    cols: v.pipe(v.array(v.picklist(LV_CSV_COLS)), v.minLength(1), v.maxLength(LV_CSV_COLS.length)),
    /** The first rows only, as a preview on the page (answered with `lv.csvpeek`, no file). */
    peek: v.optional(v.boolean()),
  }),
  /**
   * `forms`: make or change a team: its name, its heads (each must hold "อนุมัติการลา"; `heads` wins over the older
   * single `head`, which is kept for old clients) and its people.
   * A person is in one team at most, so putting them here takes them out of another.
   */
  v.strictObject({
    op: v.literal('group'),
    /** Left out for a new team. */
    id: v.optional(id),
    name: text(LV_NAME_MAX),
    head: v.optional(v.nullable(uid)),
    heads: v.optional(v.pipe(v.array(uid), v.maxLength(LV_GROUP_MEMBERS_MAX))),
    members: v.pipe(v.array(uid), v.maxLength(LV_GROUP_MEMBERS_MAX)),
  }),
  v.strictObject({ op: v.literal('group.del'), id }),
  v.strictObject({
    op: v.literal('new'),
    type: id,
    from: date,
    to: date,
    part: v.picklist(LV_PARTS),
    t1: v.optional(time),
    t2: v.optional(time),
    reason: text(LV_REASON_MAX),
    /** Who looks after the work meanwhile. */
    cover: v.optional(uid),
    /** Documents uploaded before (`leave-files`). */
    files: v.optional(files),
    /** File it for this member. For people with `forms` and for those who approve that member's requests. */
    for: v.optional(uid),
  }),
  /** Change a request that was sent back, or that nobody has agreed to yet. It starts again at the first step. */
  v.strictObject({
    op: v.literal('edit'),
    id,
    type: id,
    from: date,
    to: date,
    part: v.picklist(LV_PARTS),
    t1: v.optional(time),
    t2: v.optional(time),
    reason: text(LV_REASON_MAX),
    cover: v.optional(uid),
  }),
  /**
   * Take a request back: at once while it waits, and before an approved leave begins. Once the leave has begun this
   * asks the last approver, with the note.
   */
  v.strictObject({ op: v.literal('cancel'), id, note: v.optional(note) }),
  v.strictObject({ op: v.literal('decide'), id, ok: v.boolean(), note: v.optional(note) }),
  /** One request with everything about it, answered with `lv.req`. */
  v.strictObject({ op: v.literal('open'), id }),
  /** An approver sends it back to be changed, saying what. */
  v.strictObject({ op: v.literal('back'), id, note: v.pipe(note, v.minLength(1)) }),
  /** Approve several at once, each only if this person may. */
  v.strictObject({
    op: v.literal('bulk'),
    ids: v.pipe(v.array(id), v.minLength(1), v.maxLength(LV_BULK_MAX)),
  }),
  /** Answer the wish to cancel a leave that has begun: `ok` cancels it. */
  v.strictObject({ op: v.literal('undo'), id, ok: v.boolean(), note: v.optional(note) }),
  /** The person no longer wants to cancel. */
  v.strictObject({ op: v.literal('keep'), id }),
  /** Remind the people it waits for, once a day. */
  v.strictObject({ op: v.literal('nudge'), id }),
  /** Documents that come later. */
  v.strictObject({ op: v.literal('file'), id, files }),
  v.strictObject({ op: v.literal('file.del'), file: v.pipe(v.string(), v.regex(LV_FILE_ID)) }),
  /** Who approves in my place from one day to another; null ends it. */
  v.strictObject({
    op: v.literal('sub'),
    uid: v.nullable(uid),
    from: v.optional(date),
    to: v.optional(date),
  }),
  /** The members this person may file for, and with `leave.all` the days each has left. Answered with `lv.people`. */
  v.strictObject({ op: v.literal('people') }),
  v.strictObject({ op: v.literal('read') }),
]);
export type LvAction = v.InferOutput<typeof LvActionSchema>;

/** One request as one person may see it: `reason` only when `leaveView` says `full`. */
export interface LvReq {
  id: number;
  uid: string;
  name: string;
  /** 0 for whoever only looks after the work meanwhile: they learn when, and not what kind of leave it is. */
  type: number;
  from: string;
  to: string;
  part: LvPart;
  t1?: string;
  t2?: string;
  mins: number;
  reason?: string;
  status: LvStatus;
  /** Which approval step it waits at, and how many there are. */
  step: number;
  steps: number;
  note?: string;
  at: number;
  decided?: number;
  /** Who decided (a name), or left out. */
  by?: string;
  /** Taken without approval. */
  auto?: true;
  mine: boolean;
  /** This person may approve or refuse it now. */
  can: boolean;
  /** For an approver: the requester's working minutes left of this type after the request is counted. */
  left?: number;
  // Added later (ADR 0056); a request from before has none of them.
  /** The number on the document: the Buddhist year it was filed in, and its place in that year. */
  no?: string;
  /** Sent back to be changed. The status stays `wait` for pages that do not know this. */
  back?: LvAsk;
  /** The leave has begun and the person asks to cancel it. The status stays `ok` until somebody answers. */
  undo?: LvAsk;
  /** The people it waits for now (member ids). */
  waits?: string[];
  /** What the last approver wrote with the approval. `note` is for a refusal only: older pages call it that. */
  said?: string;
  /** Who looks after the work meanwhile (a member id), and who filed it when that was somebody else (a name). */
  cover?: string;
  filer?: string;
  /** How many documents it has (`full` view), and whether the type asks for one that is not there yet. */
  files?: number;
  needDoc?: true;
}
/** Something asked of the other side: who asked (a name), when, and in what words. */
export interface LvAsk {
  by: string;
  at: number;
  note?: string;
}

/** What happened to a request, in order. */
export type LvAct =
  | 'new'
  | 'auto'
  | 'edit'
  | 'ok'
  | 'no'
  | 'back'
  | 'cancel'
  | 'undo'
  | 'undone'
  | 'kept'
  | 'keep'
  | 'remind'
  | 'nudge'
  | 'rise'
  | 'file'
  | 'unfile';
export interface LvLog {
  at: number;
  act: LvAct;
  /** A name; empty for the house itself. */
  by: string;
  /** The approval step it happened at, from 0. */
  step?: number;
  /** Only for the person who asked and the approvers. */
  note?: string;
}
export interface LvFile {
  id: string;
  name: string;
  type: string;
  size: number;
  at: number;
}
/** Somebody else who is away in the same days: never why. */
export interface LvMate {
  uid: string;
  name: string;
  from: string;
  to: string;
  part: LvPart;
  /** Not approved yet. */
  wait?: true;
}
/** One request with everything about it that this person may see. */
export interface LvDetail {
  req: LvReq;
  log: LvLog[];
  /** The way it goes: the kind of each step and its people. */
  way: LvRoute[];
  files: LvFile[];
  /** For an approver. */
  mates?: LvMate[];
  /** The first day of work after it. */
  returns?: string;
}
/** A member on the overview: `file` when the asker may file for them, `bal` only with `leave.all`. */
export interface LvPerson {
  uid: string;
  team?: string;
  file?: true;
  bal?: Record<number, { total: number; used: number; wait: number }>;
}

export interface LvGroup {
  id: number;
  name: string;
  /** The first head, for old clients; `heads` has them all. */
  head: string | null;
  heads?: string[];
  members: string[];
}

export interface LvCfg {
  on: boolean;
  types: LvType[];
  steps: LvStep[];
  room: number | null;
  /** Phase 2 (older servers leave them out: `01-01`, no carry). */
  yearStart?: LvYearStart;
  carry?: number | null;
  /** ADR 0056 (older servers leave them out: Monday to Friday, no reminder, nobody asked above). */
  week?: number[];
  remind?: number;
  rise?: number;
}
export interface LvHoliday {
  day: string;
  name: string;
}
/** An adjustment of days for one person, one type and one period. */
export interface LvAdj {
  uid: string;
  type: number;
  period: number;
  days: number;
  reason: string;
  /** Who made it (a name). */
  by: string;
}
/** Approved leave of one person, for the "who is away" page and the CSV: dates and type, never a reason. */
export interface LvAway {
  uid: string;
  name: string;
  team?: string;
  /** `by`: who approved it (left out when no one needed to, `auto`). */
  items: { type: number; from: string; to: string; mins: number; by?: string; auto?: boolean }[];
  /** Working minutes this person has in the current period, and has used, per type. */
  bal: Record<number, { total: number; used: number }>;
}
/** One approval step as it stands for the person asking: its kind and who would approve. */
export interface LvRoute {
  kind: LvStep['kind'];
  uids: string[];
}
export interface LvState {
  cfg: LvCfg;
  /**
   * Who a request from this person goes to, step by step (empty steps left out; the owner when none is left). Empty for
   * an owner whom nobody approves.
   */
  route?: LvRoute[];
  /** Who hears of leave that needs nobody's word, and may read it: the heads of the team, else the owner. */
  hears?: string[];
  /** The year the balances are for (Bangkok), and today. */
  year: number;
  today: string;
  /** Working minutes used (approved) and waiting, per year (this one and the next) and per type. */
  used: Record<number, Record<number, { used: number; wait: number }>>;
  mine: LvReq[];
  inbox: LvReq[];
  /** Only for `forms`. */
  groups?: LvGroup[];
  /** Holidays: they are no working day (phase 2; older servers leave it out). */
  holidays?: LvHoliday[];
  /** Adjustments: the person's own, or for `forms` everyone's. */
  adjusts?: LvAdj[];
  /** Per period and type, minutes more (an adjustment and the days carried in) added to the type's days. */
  extra?: Record<number, Record<number, number>>;
  /** For `forms`: what each person has used (and has waiting) per type in the current period, for the adjustment page. */
  usedAll?: Record<string, Record<number, { used: number; wait: number }>>;
  /** `approve`: this person is, or may be, an approver (the owner, or holds "อนุมัติการลา"; a team head must hold it). */
  can: { forms: boolean; all: boolean; approve: boolean };
  /** Leave that has begun and whose cancelling waits for this person. A list of its own: older pages would approve it. */
  undos?: LvReq[];
  /** Who approves in this person's place, and whose place they take today (names). */
  sub?: { uid: string; from: string; to: string } | null;
  stands?: string[];
  /** What the calendar shows the whole house of approved leave: who is away, or the type too. Left out: nothing. */
  shown?: 'away' | 'type';
}
export type LvNoticeKind = 'wait' | 'ok' | 'no' | 'cancelled' | 'auto';
/**
 * What a notice is about more exactly (ADR 0056). `kind` keeps to the first five, because older pages have a picture for
 * those only. `text` always says it in words.
 */
export type LvNoticeMore =
  'back' | 'edit' | 'undo' | 'undone' | 'kept' | 'remind' | 'nudge' | 'rise' | 'cover' | 'filed' | 'file';
export interface LvNotice {
  id: number;
  kind: LvNoticeKind;
  req: number;
  actor: string;
  /** What the notice is about, short and with no reason in it. */
  text: string;
  at: number;
  read: boolean;
  more?: LvNoticeMore;
}
/** What a leave card in a chat room says; the reason is never in it. */
export interface LvCard {
  id: number;
  status: LvStatus;
}

export interface LvViewer {
  uid: string;
  perms: ReadonlySet<Perm>;
}
/**
 * The one place that says who sees a request: `full` (the reason too) for the person who asked and for the people in
 * its approval list, `summary` (dates, type and state, no reason) for anyone with "ดูการลาทั้งหมด", else `none`.
 * `approvers` is the list stored with the request: the people of each step as they were when it was filed.
 */
export function leaveView(req: { uid: string; approvers: readonly (readonly string[])[] }, viewer: LvViewer) {
  if (req.uid === viewer.uid) return 'full';
  if (req.approvers.some((step) => step.includes(viewer.uid))) return 'full';
  if (viewer.perms.has('leave.all')) return 'summary';
  return 'none';
}
