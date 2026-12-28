/*
 * Leave requests (ADR 0043). One new client message `lv` with an `action` (like `gh`), and server messages that carry
 * only what the receiver may see. Everything here is additive; old clients ignore a `t` they do not know.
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
/** How many days back a request may start (sick leave is often filed afterwards). */
export const LV_BACK_DAYS = 30;
/** Working minutes in one day: 8 hours. */
export const LV_DAY_MINS = 480;
/** Teams (a team is a group of people with heads who approve their leave), and people in one. */
export const LV_GROUPS_MAX = 30;
export const LV_GROUP_MEMBERS_MAX = 200;
/** Requests one person may have waiting at once. */
export const LV_WAIT_MAX = 30;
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
/**
 * Whether a request starting on `from` may be filed on `today`: 'ok', 'late' (before the days a type needs in advance,
 * or too far back) or 'far' (past the end of next year). The Worker's check, and the form's, so they always agree.
 */
export function lvFiling(advance: number, from: string, today: string): 'ok' | 'late' | 'far' {
  const start = lvDayNumber(from);
  const now = lvDayNumber(today);
  if (start === undefined || now === undefined) return 'late';
  if (start < now - LV_BACK_DAYS || (advance && start < now + advance)) return 'late';
  return Number(from.slice(0, 4)) > Number(today.slice(0, 4)) + 1 ? 'far' : 'ok';
}
/** The earliest start for a type that needs `advance` days: `today` plus that, as `YYYY-MM-DD`. */
export function lvEarliest(advance: number, today: string): string {
  const now = lvDayNumber(today) ?? 0;
  return new Date((now + advance) * 86_400_000).toISOString().slice(0, 10);
}
/** Monday to Friday (1970-01-01 was a Thursday). */
const isWorkday = (day: number) => {
  const w = (((day + 4) % 7) + 7) % 7;
  return w !== 0 && w !== 6;
};
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

export interface LvSpan {
  from: string;
  to: string;
  part: LvPart;
  t1?: string | undefined;
  t2?: string | undefined;
}
/**
 * Working minutes a request takes: Monday to Friday only, 480 a day, and not the house's holidays (`holidays`, as
 * `YYYY-MM-DD`; a holiday is no working day, so it neither counts nor takes a half day off). A half day is 240. By
 * hours it is one day (`from` = `to`) and the lunch hour 12:00 to 13:00 does not count. Returns undefined for a span
 * that makes no sense, and 0 for one that holds no working day.
 */
export function lvMinutes(s: LvSpan, holidays?: ReadonlySet<string>): number | undefined {
  const a = lvDayNumber(s.from);
  const b = lvDayNumber(s.to);
  if (a === undefined || b === undefined || b < a || b - a >= LV_RANGE_MAX_DAYS) return undefined;
  const work = (d: number) => isWorkday(d) && !holidays?.has(new Date(d * 86_400_000).toISOString().slice(0, 10));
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

const id = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(Number.MAX_SAFE_INTEGER));
const text = (max: number) => v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(max), v.regex(/^[^\p{Cc}]*$/u));
const note = v.pipe(v.string(), v.trim(), v.maxLength(LV_NOTE_MAX), v.regex(/^(?:[^\p{Cc}]|[\n\r\t])*$/u));
const date = v.pipe(
  v.string(),
  v.check((s) => lvDayNumber(s) !== undefined),
);
const time = v.pipe(v.string(), v.regex(TIME));
const uid = v.pipe(v.string(), v.minLength(1), v.maxLength(64));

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
  }),
  v.strictObject({ op: v.literal('cancel'), id }),
  v.strictObject({ op: v.literal('decide'), id, ok: v.boolean(), note: v.optional(note) }),
  v.strictObject({ op: v.literal('read') }),
]);
export type LvAction = v.InferOutput<typeof LvActionSchema>;

/** One request as one person may see it: `reason` only when `leaveView` says `full`. */
export interface LvReq {
  id: number;
  uid: string;
  name: string;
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
}
/** One approval step as it stands for the person asking: its kind and who would approve. */
export interface LvRoute {
  kind: LvStep['kind'];
  uids: string[];
}
export interface LvState {
  cfg: LvCfg;
  /** Who a request from this person goes to, step by step (empty steps left out; the owner when none is left). */
  route?: LvRoute[];
  /** The year the balances are for (Bangkok), and today. */
  year: number;
  today: string;
  /** Working minutes used (approved) and waiting, per year (this one and the next) and per type. */
  used: Record<number, Record<number, { used: number; wait: number }>>;
  mine: LvReq[];
  inbox: LvReq[];
  /** Only for `forms`. */
  groups?: LvGroup[];
  /** `approve`: this person is, or may be, an approver (the owner, or holds "อนุมัติการลา"; a team head must hold it). */
  can: { forms: boolean; all: boolean; approve: boolean };
}
export type LvNoticeKind = 'wait' | 'ok' | 'no' | 'cancelled' | 'auto';
export interface LvNotice {
  id: number;
  kind: LvNoticeKind;
  req: number;
  actor: string;
  /** What the notice is about, short and with no reason in it. */
  text: string;
  at: number;
  read: boolean;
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
