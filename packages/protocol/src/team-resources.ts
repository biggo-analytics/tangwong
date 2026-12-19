import { dayKey } from '@tangwong/meeting';
import * as v from 'valibot';
import type { TeamTask } from './team';
import type { ExtraContext } from './team-extras';

export const MAX_WEEK_MINUTES = 7 * 24 * 60;
export const MAX_HOURLY_SATANG = 10_000_000;
export const MAX_BUDGET_SATANG = 100_000_000_000;
export const MAX_TIME_ENTRIES = 800;

// The date is already in Bangkok calendar days. Use UTC arithmetic to keep browsers in other zones in sync.
export function resourceDay(day: string, offset: number) {
  return new Date(Date.parse(day) + offset * 86_400_000).toISOString().slice(0, 10);
}

export function resourceWeek(day: string) {
  return resourceDay(day, -((new Date(day).getUTCDay() + 6) % 7));
}

const uid = v.pipe(v.string(), v.regex(/^u[A-Za-z0-9]{20}$/));
const task = v.pipe(v.string(), v.uuid());
const day = v.pipe(
  v.string(),
  v.isoDate(),
  v.check((s) => s.startsWith('20') && Number.isFinite(Date.parse(s)) && resourceDay(s, 0) === s),
);
const week = v.pipe(
  day,
  v.check((s) => new Date(s).getUTCDay() === 1),
);
const integer = (max: number, min = 0) => v.pipe(v.number(), v.integer(), v.minValue(min), v.maxValue(max));
const minutes = integer(MAX_WEEK_MINUTES);
export const ResourceActionSchema = v.variant('kind', [
  v.strictObject({ kind: v.literal('capacity'), uid, week, minutes }),
  v.strictObject({ kind: v.literal('estimate'), task, week, minutes }),
  v.strictObject({ kind: v.literal('rate'), uid, satang: integer(MAX_HOURLY_SATANG) }),
  v.strictObject({ kind: v.literal('budget'), satang: integer(MAX_BUDGET_SATANG) }),
  v.strictObject({
    kind: v.literal('log'),
    task,
    day,
    minutes: integer(1440, 1),
    note: v.pipe(v.string(), v.trim(), v.maxLength(100), v.regex(/^[^\p{Cc}]*$/u)),
  }),
  v.strictObject({ kind: v.literal('withdraw'), task, day }),
  v.strictObject({ kind: v.literal('review'), uid, task, day, approve: v.boolean() }),
  v.strictObject({ kind: v.literal('remove'), uid, task, day }),
]);
export type ResourceAction = v.InferOutput<typeof ResourceActionSchema>;
export type ResourceContext = ExtraContext & { tasks: readonly TeamTask[] };

export interface TimeEntry {
  uid: string;
  task: string;
  day: string;
  minutes: number;
  note: string;
  updated: number;
  status: 'pending' | 'approved' | 'rejected';
  reviewer?: string;
  // Capture the rate at approval. Subsequent rate changes cannot rewrite past costs.
  approvedRate?: number;
}
export interface ResourceState {
  capacities: { uid: string; week: string; minutes: number }[];
  estimates: { task: string; week: string; minutes: number }[];
  rates: { uid: string; satang: number }[];
  budget?: number;
  entries: TimeEntry[];
}
export function initialResources(): ResourceState {
  return { capacities: [], estimates: [], rates: [], entries: [] };
}

export function dropResourceTask(state: ResourceState, taskId: string): ResourceState {
  return { ...state, estimates: state.estimates.filter((e) => e.task !== taskId) };
}

export function eraseResources(state: ResourceState, uid: string): ResourceState {
  return {
    ...state,
    capacities: state.capacities.filter((c) => c.uid !== uid),
    rates: state.rates.filter((r) => r.uid !== uid),
    entries: state.entries
      .filter((e) => e.uid !== uid)
      .map((e) => {
        if (e.reviewer !== uid) return e;
        const { reviewer: _, ...anonymized } = e;
        return anonymized;
      }),
  };
}

export function viewResources(state: ResourceState, ctx: ResourceContext): ResourceState {
  const view = initialResources();
  if (!ctx.members.includes(ctx.uid) || !ctx.enabled.includes('work')) return view;
  if (ctx.enabled.includes('workload')) {
    const current = resourceWeek(dayKey(ctx.now));
    view.capacities = state.capacities.filter((c) => c.week >= current && ctx.members.includes(c.uid));
    const tasks = new Set(ctx.tasks.map((t) => t.id));
    view.estimates = state.estimates.filter((e) => tasks.has(e.task));
  }
  if (ctx.enabled.includes('timesheet')) {
    if (ctx.admin) {
      view.entries = state.entries;
      view.rates = state.rates;
      view.budget = state.budget;
    } else {
      view.entries = state.entries.filter((e) => e.uid === ctx.uid).map(({ approvedRate: _, ...entry }) => entry);
    }
  }
  return view;
}

export function canLogTime(t: TeamTask, uid: string, enabled: readonly string[]) {
  return t.owner === uid || (enabled.includes('help') && t.helper === uid);
}

const denied = 'ไม่มีสิทธิ์จัดการข้อมูลนี้';
export function applyResources(
  state: ResourceState,
  action: ResourceAction,
  ctx: ResourceContext,
): ResourceState | string {
  const { uid, admin, enabled, members, tasks, now } = ctx;
  if (!members.includes(uid)) return denied;
  const planning = action.kind === 'capacity' || action.kind === 'estimate';
  if (!enabled.includes('work') || !enabled.includes(planning ? 'workload' : 'timesheet'))
    return 'กรุณาเปิดฟีเจอร์ในห้องนี้ก่อน';
  const today = dayKey(now);
  if (planning) {
    const current = resourceWeek(today);
    if (action.week < current || action.week > resourceDay(current, 84)) return 'เลือกสัปดาห์นี้หรือวางแผนล่วงหน้าได้ 12 สัปดาห์';
    if (action.kind === 'capacity') {
      if ((!admin && action.uid !== uid) || !members.includes(action.uid)) return denied;
      const capacities = state.capacities.filter(
        (c) => c.week >= current && (c.uid !== action.uid || c.week !== action.week),
      );
      capacities.push({ uid: action.uid, week: action.week, minutes: action.minutes });
      return { ...state, capacities };
    }
    const task = tasks.find((t) => t.id === action.task);
    if (!task || task.status === 'done' || (!admin && task.owner !== uid)) return denied;
    const estimates = state.estimates.filter((e) => e.task !== action.task);
    if (action.minutes) estimates.push({ task: action.task, week: action.week, minutes: action.minutes });
    return { ...state, estimates };
  }
  if (action.kind === 'budget') return admin ? { ...state, budget: action.satang } : denied;
  if (action.kind === 'rate') {
    if (!admin || !members.includes(action.uid)) return denied;
    const rates = state.rates.filter((r) => r.uid !== action.uid);
    rates.push({ uid: action.uid, satang: action.satang });
    return { ...state, rates };
  }
  const author = 'uid' in action ? action.uid : uid;
  const index = state.entries.findIndex((e) => e.uid === author && e.day === action.day && e.task === action.task);
  const entry = state.entries[index];
  if (action.kind === 'withdraw' || action.kind === 'remove') {
    if (!entry || (action.kind === 'withdraw' ? entry.status === 'approved' : !admin || author === uid)) return denied;
    return { ...state, entries: state.entries.filter((_, i) => i !== index) };
  }
  const task = tasks.find((t) => t.id === action.task);
  const entries = state.entries.slice();
  if (action.kind === 'review') {
    if (!admin || author === uid || entry?.status !== 'pending') return denied;
    const rate = state.rates.find((r) => r.uid === author);
    if (action.approve && (!task || !rate)) return 'โปรดตรวจสอบงานและตั้งค่าอัตราต้นทุนก่อนอนุมัติ';
    entries[index] = {
      ...entry,
      updated: now,
      reviewer: uid,
      status: action.approve ? 'approved' : 'rejected',
      ...(action.approve ? { approvedRate: rate!.satang } : {}),
    };
  } else {
    if (!task || !canLogTime(task, uid, enabled) || entry?.status === 'approved') return denied;
    if (action.day > today) return 'ไม่สามารถบันทึกเวลาล่วงหน้าได้';
    if (!entry && entries.length >= MAX_TIME_ENTRIES) return 'รายการเต็ม โปรดให้ผู้ดูแลลบประวัติที่ไม่ใช้แล้ว';
    const used = entries.reduce(
      (sum, e, i) =>
        i !== index && e.uid === uid && e.day === action.day && e.status !== 'rejected' ? sum + e.minutes : sum,
      0,
    );
    if (used + action.minutes > 1440) return 'เวลารวมต่อวันต้องไม่เกิน 24 ชั่วโมง';
    entries.splice(entry ? index : entries.length, entry ? 1 : 0, {
      uid,
      day: action.day,
      task: task.id,
      minutes: action.minutes,
      note: action.note,
      status: 'pending',
      updated: now,
    });
  }
  return { ...state, entries };
}

/** Integer satang per row. Even a full project at the maximum rate stays below Number.MAX_SAFE_INTEGER. */
export function timeCost(minutes: number, satang: number) {
  return Math.round((minutes * satang) / 60);
}
export function projectTime(entries: readonly TimeEntry[]) {
  const totals = { approved: 0, pending: 0, cost: 0 };
  for (const e of entries) {
    if (e.status === 'approved') {
      totals.approved += e.minutes;
      if (e.approvedRate !== undefined) totals.cost += timeCost(e.minutes, e.approvedRate);
    } else if (e.status === 'pending') totals.pending += e.minutes;
  }
  return totals;
}

export interface MemberWorkload {
  uid: string;
  capacity?: number;
  planned: number;
  unknown: number;
  tasks: { task: TeamTask; minutes: number; target?: string }[];
}

/** Keep open work from past weeks in this week's backlog. No personal time logs enter planning. */
export function teamWorkload(
  state: ResourceState,
  tasks: readonly TeamTask[],
  members: readonly string[],
  today: string,
  week: string,
) {
  const current = resourceWeek(today);
  const capacity = new Map(state.capacities.filter((c) => c.week === week).map((c) => [c.uid, c.minutes]));
  const estimates = new Map(state.estimates.map((e) => [e.task, e]));
  const rows = new Map<string, MemberWorkload>();
  function row(uid: string) {
    let value = rows.get(uid);
    if (!value) {
      value = { uid, capacity: capacity.get(uid), planned: 0, unknown: 0, tasks: [] };
      rows.set(uid, value);
    }
    return value;
  }
  for (const uid of members) row(uid);
  for (const task of tasks) {
    if (task.status === 'done') continue;
    const estimate = estimates.get(task.id);
    const planned = estimate?.week ?? resourceWeek(task.planDay || task.due || today);
    if (planned < current ? week !== current : week !== planned) continue;
    const owner = row(task.owner);
    const minutes = estimate?.minutes ?? 0;
    owner.tasks.push({ task, minutes });
    owner.planned += minutes;
    if (!minutes) owner.unknown++;
  }
  // Reserve spare time while suggesting, so several cards cannot all consume the same free hour.
  const spare = members
    .map((uid) => row(uid))
    .filter((r) => !r.unknown && r.capacity !== undefined && r.capacity > r.planned)
    .map((r) => ({ uid: r.uid, free: r.capacity! - r.planned }));
  const result = [...rows.values()];
  for (const owner of result) {
    let excess = members.includes(owner.uid) ? owner.planned - (owner.capacity ?? owner.planned) : owner.planned;
    if (excess <= 0) continue;
    for (const item of [...owner.tasks].sort((a, b) => b.minutes - a.minutes)) {
      if (!item.minutes) continue;
      const candidate = spare.filter((r) => r.free >= item.minutes).sort((a, b) => b.free - a.free)[0];
      if (!candidate) continue;
      item.target = candidate.uid;
      candidate.free -= item.minutes;
      excess -= item.minutes;
      if (excess <= 0) break;
    }
  }
  return result;
}
