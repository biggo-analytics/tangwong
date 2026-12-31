import * as v from 'valibot';
import { AutomationActionSchema, type AutomationState } from './team-automation';
import { EXTRA_FEATURES, ExtraActionSchema, type ExtraState, extraLabels } from './team-extras';
import { ProviderActionSchema, type ProviderData, type TeamProvider } from './team-provider';
import { ResourceActionSchema, type ResourceState } from './team-resources';

export * from './team-automation';
export * from './team-executive';
// Optional team tools have a separate entry point so the game client never loads their schemas.
export * from './team-extras';
export * from './team-feed';
export * from './team-provider';
export * from './team-resources';

export const TEAM_FEATURES = [
  'work',
  'meeting',
  'morning',
  'evening',
  'help',
  'dashboard',
  'room',
  'availability',
  'trello',
  'github',
  'slack',
  'line',
  'manager',
  'search',
  'automation',
  'workload',
  'executive',
  'timesheet',
  ...EXTRA_FEATURES,
] as const;
export type TeamFeature = (typeof TEAM_FEATURES)[number];
export const teamLabels: Record<TeamFeature, string> = {
  work: 'งานของฉัน',
  meeting: 'งานจากที่ประชุม',
  morning: 'แผนเช้า',
  evening: 'สรุปเย็น',
  help: 'ขอคนช่วย',
  dashboard: 'ภาพรวมทีม',
  room: 'ห้องโครงการ',
  availability: 'หาเวลาว่าง',
  trello: 'บอร์ด Trello',
  github: 'GitHub และการรีวิว',
  slack: 'ส่งสรุปไป Slack',
  line: 'แจ้งเหตุผ่าน LINE',
  manager: 'ผู้ช่วยโครงการ AI',
  search: 'ค้นหาความรู้ AI',
  automation: 'กฎอัตโนมัติ',
  workload: 'ภาระงาน',
  executive: 'ภาพรวมผู้บริหาร',
  timesheet: 'เวลาและต้นทุน',
  ...extraLabels,
};

export interface TeamReference {
  source: string;
  url?: string;
}
export const MAX_TEAM_REFERENCES = 6;
export function teamReferences(task: TeamTask): TeamReference[] {
  const rest = task.related ?? [];
  return task.source ? [{ source: task.source, url: task.url }, ...rest] : rest;
}
// Issue and PR numbers are only unique within a repository.
export function hasTeamSource(task: TeamTask, source: string, url?: string) {
  return teamReferences(task).some(
    (ref) => ref.source === source && (!source.startsWith('github:') || ref.url === url),
  );
}
export interface TeamTask {
  id: string;
  title: string;
  owner: string;
  due: string;
  status: 'planned' | 'working' | 'review' | 'blocked' | 'done';
  related?: TeamReference[];
  source?: string;
  url?: string;
  planDay: string;
  result: string;
  remaining: string;
  blocker: string;
  help: string;
  helper?: string;
  updated: number;
  reportedAt?: number;
  resolutions?: { problem: string; result: string; at: number }[];
  startedAt?: number;
  completedAt?: number;
  blockedSince?: number;
  blockedMs?: number;
  created: number;
}
export interface TeamLink {
  id: string;
  title: string;
  url: string;
}
export interface TeamPerson {
  uid: string;
  name: string;
  admin: boolean;
  github?: string;
  trello?: string;
}
export type AssignedCard = {
  board: number;
  card: number;
  /** Zero for an assignment to the card itself. Otherwise an assigned checklist item. */
  item: number;
  name: string;
  title: string;
  due: string;
};
export type AssignedProject = Pick<TeamTask, 'id' | 'title' | 'due' | 'status'> & { zone: string; name: string };
export type WorkInbox = { cards: AssignedCard[]; projects: AssignedProject[]; truncated: boolean };

export type TeamOverview = {
  zone: string;
  name: string;
  open: number;
  blocked: number;
  mine: number;
  late: number;
  completed: number;
};
export interface TeamView {
  /** Administrators only. Stored switches may be paused when a subscription changes. */
  plan?: { features: TeamFeature[]; rooms: number; active: number; full: boolean; configured: TeamFeature[] };
  resources?: ResourceState;
  automation?: AutomationState;
  availability?: { count: number; common: number[]; sharedUntil?: number };
  inbox?: { id: string; url: string; at: number }[];
  revision: number;
  name: string;
  zone: string;
  admin: boolean;
  owner: boolean;
  enabled: TeamFeature[];
  people: TeamPerson[];
  extras: ExtraState;
  providers: TeamProvider[];
  writable: TeamProvider[];
  destinations?: Partial<Record<TeamProvider, string>>;
  /** Administrators only. Providers this service lets a room admin connect, and what is connected now. */
  connectable?: TeamConnector[];
  connections?: Partial<Record<TeamConnector, TeamConnection>>;
  data: ProviderData;
  stale: TeamProvider[];
  tasks: TeamTask[];
  links: TeamLink[];
  audit: { at: number; uid: string; kind: string }[];
  receipt?: string;
}

export type TeamConnector = 'github' | 'trello';
/** `operator` comes from the deployment's secret and cannot be changed in the app. */
export type TeamConnection =
  | { source: 'operator' }
  | { source: 'room'; label: string; uid: string; at: number; lost?: true }
  /** Ended with the person who made it: they left the house, or are no longer this room's administrator. */
  | { source: 'dropped'; reason: 'left' | 'role'; at: number };

const connector = v.picklist(['github', 'trello']);
export const TeamConnectSchema = v.variant('op', [
  v.strictObject({ op: v.literal('start'), provider: connector }),
  v.strictObject({ op: v.literal('choices'), provider: connector }),
  v.strictObject({
    op: v.literal('pick'),
    provider: connector,
    choice: v.pipe(v.string(), v.minLength(1), v.maxLength(200)),
  }),
  v.strictObject({ op: v.literal('disconnect'), provider: connector }),
]);
export type TeamConnect = v.InferOutput<typeof TeamConnectSchema>;

const id = v.pipe(v.string(), v.uuid());
const uid = v.pipe(v.string(), v.regex(/^u[A-Za-z0-9]{20}$/));
const text = (max: number, min = 0) =>
  v.pipe(v.string(), v.trim(), v.minLength(min), v.maxLength(max), v.regex(/^[^\p{Cc}]*$/u));
const title = text(140, 1);
const note = v.pipe(
  v.string(),
  v.trim(),
  v.maxLength(300),
  v.check((s) => !/\p{Cc}/u.test(s.replaceAll('\n', ''))),
);
const url = v.pipe(
  text(1024, 1),
  v.check((value) => {
    try {
      if (!/^https:\/\/[^/\\\s]/.test(value) || /[\\\s]/.test(value)) return false;
      const u = new URL(value);
      return u.protocol === 'https:' && !!u.hostname && !u.username && !u.password;
    } catch {
      return false;
    }
  }),
);
const source = v.pipe(
  v.string(),
  v.regex(/^((?:meeting|support):[1-9]\d{0,15}|trello:[a-f0-9]{24}|github:(?:(?:issue|pr):)?[1-9]\d{0,15})$/),
);
const due = v.union([
  v.literal(''),
  v.pipe(
    v.string(),
    v.isoDate(),
    v.check((value) => {
      const day = Date.parse(value);
      return Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === value;
    }),
  ),
]);

export const TeamActionSchema = v.variant('kind', [
  v.strictObject({ kind: v.literal('resource'), action: ResourceActionSchema }),
  v.strictObject({ kind: v.literal('automation'), action: AutomationActionSchema }),
  v.strictObject({ kind: v.literal('withdrawSlots') }),
  v.strictObject({
    kind: v.literal('configure'),
    name: text(60, 1),
    enabled: v.pipe(v.array(v.picklist(TEAM_FEATURES)), v.maxLength(TEAM_FEATURES.length)),
  }),
  v.strictObject({ kind: v.literal('access'), uid, role: v.picklist(['member', 'admin', 'remove']) }),
  v.strictObject({
    kind: v.literal('identity'),
    github: v.pipe(v.string(), v.regex(/^[A-Za-z0-9-]{0,39}$/)),
    trello: v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{0,64}$/)),
  }),
  v.strictObject({
    kind: v.literal('create'),
    title,
    due,
    owner: uid,
    source: v.optional(source),
    url: v.optional(url),
  }),
  v.strictObject({ kind: v.literal('attach'), id, source, url: v.optional(url) }),
  v.strictObject({ kind: v.literal('plan'), ids: v.pipe(v.array(id), v.minLength(1), v.maxLength(100)) }),
  v.strictObject({
    kind: v.literal('report'),
    id,
    status: v.picklist(['working', 'review', 'blocked', 'done']),
    result: note,
    remaining: note,
    blocker: note,
  }),
  v.strictObject({ kind: v.literal('help'), id, text: note }),
  v.strictObject({ kind: v.literal('assist'), id }),
  v.strictObject({ kind: v.literal('assign'), id, uid }),
  v.strictObject({ kind: v.literal('delete'), id }),
  v.strictObject({ kind: v.literal('link'), title, url }),
  v.strictObject({ kind: v.literal('unlink'), id }),
  v.strictObject({ kind: v.literal('inbox'), id, task: v.optional(v.strictObject({ title, owner: uid, due })) }),
  v.strictObject({ kind: v.literal('provider'), action: ProviderActionSchema }),
  v.strictObject({ kind: v.literal('extra'), action: ExtraActionSchema }),
]);
export type TeamAction = v.InferOutput<typeof TeamActionSchema>;
export const TeamRequestSchema = v.strictObject({
  revision: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(Number.MAX_SAFE_INTEGER)),
  action: TeamActionSchema,
  destination: v.optional(text(160, 1)),
});
export type TeamRequest = v.InferOutput<typeof TeamRequestSchema>;
