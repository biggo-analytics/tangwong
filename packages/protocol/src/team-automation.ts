import * as v from 'valibot';
import type { ExtraContext } from './team-extras';
import type { ProviderData, TeamProvider } from './team-provider';

export const automationEvents = [
  'cardAdded',
  'cardMoved',
  'issueAdded',
  'prApproved',
  'prMerged',
  'checksFailed',
] as const;
export type AutomationEvent = (typeof automationEvents)[number];
export const automationLabels: Record<AutomationEvent, string> = {
  cardAdded: 'Trello · พบการ์ดเพิ่มบนบอร์ด',
  cardMoved: 'Trello · การ์ดย้ายคอลัมน์',
  issueAdded: 'GitHub · พบ Issue เพิ่มในรายการเปิด',
  prApproved: 'GitHub · PR ผ่านการอนุมัติ',
  prMerged: 'GitHub · รวม PR แล้ว',
  checksFailed: 'GitHub · CI ของ PR ไม่ผ่าน',
};
export const automationSource = (event: AutomationEvent) =>
  event === 'cardAdded' || event === 'cardMoved' ? 'trello' : 'github';

/** Only infer additions from complete collections. Old snapshots conservatively use the aggregate flag. */
export function additionsLimited(event: AutomationEvent, data: ProviderData): boolean {
  if (event === 'cardAdded') return data.trello?.cardsLimited ?? data.trello?.limited ?? false;
  if (event === 'issueAdded') return data.github?.issuesLimited ?? data.github?.limited ?? false;
  return false;
}

const id = v.pipe(v.number(), v.safeInteger(), v.minValue(1));
const event = v.picklist(automationEvents);
const source = v.pipe(
  v.string(),
  v.regex(/^(?:[a-f0-9]{24}|[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/(?!\.{1,2}$)[a-zA-Z0-9_.-]{1,100})$/),
);
const list = v.optional(v.pipe(v.string(), v.regex(/^[a-f0-9]{24}$/)));
const channel = v.pipe(v.string(), v.regex(/^[CG][A-Z0-9]{8,24}$/));
/** Creation is always local. Publication requires a separate, explicit confirmation of one existing rule. */
export const AutomationActionSchema = v.variant('kind', [
  v.strictObject({ kind: v.literal('add'), event, source, list }),
  v.strictObject({ kind: v.literal('authorize'), id, event, source, list, channel, confirm: v.literal(true) }),
  v.strictObject({ kind: v.literal('draft'), id }),
  v.strictObject({ kind: v.literal('remove'), id }),
  v.strictObject({ kind: v.literal('dismiss'), id }),
]);
export type AutomationAction = v.InferOutput<typeof AutomationActionSchema>;
export interface AutomationRule {
  id: number;
  event: AutomationEvent;
  source: string;
  list?: string;
  by: string;
  slack?: { by: string; channel: string };
}
export interface AutomationRun {
  id: number;
  rule: number;
  at: number;
  count: number;
  // Only public-format card keys or issue/PR numbers, never titles, URLs, comments or member names.
  refs: string[];
  status: 'draft' | 'limited' | 'uncertain' | 'sent';
  channel?: string;
}
export interface AutomationState {
  next: number;
  rules: AutomationRule[];
  history: AutomationRun[];
  lastAttempt?: number;
}
export const initialAutomation = (): AutomationState => ({ next: 1, rules: [], history: [] });

/** Compare destinations with the operator's current route. Never use client values to choose a destination. */
export function validAutomationRoute(action: AutomationAction, destinations: Partial<Record<TeamProvider, string>>) {
  if (action.kind !== 'add' && action.kind !== 'authorize') return true;
  return (
    action.source === destinations[automationSource(action.event)] &&
    (action.kind !== 'authorize' || destinations.slack === action.channel)
  );
}

function keepRules(state: AutomationState, rules: AutomationRule[]): AutomationState {
  const ids = new Set(rules.map((rule) => rule.id));
  return { ...state, rules, history: state.history.filter((item) => ids.has(item.rule)) };
}
function local({ slack: _, ...rule }: AutomationRule): AutomationRule {
  return rule;
}
/** Disabling a service must never silently renew an earlier approval when it is turned on again. */
export function restrictAutomation(state: AutomationState, enabled: readonly string[]): AutomationState {
  const rules = state.rules.filter((rule) => enabled.includes(automationSource(rule.event)));
  return keepRules(state, enabled.includes('automation') && enabled.includes('slack') ? rules : rules.map(local));
}
export function eraseAutomation(state: AutomationState, uid: string): AutomationState {
  return keepRules(
    state,
    state.rules.filter((r) => r.by !== uid).map((r) => (r.slack?.by === uid ? local(r) : r)),
  );
}

export function applyAutomation(
  state: AutomationState,
  action: AutomationAction,
  ctx: ExtraContext,
): AutomationState | string {
  if (!ctx.admin || !ctx.members.includes(ctx.uid) || !ctx.enabled.includes('automation')) return 'ไม่มีสิทธิ์จัดการกฎในห้องนี้';
  if (action.kind === 'dismiss') return { ...state, history: state.history.filter((r) => r.id !== action.id) };
  if (action.kind === 'add') {
    const provider = automationSource(action.event);
    if (
      !ctx.enabled.includes(provider) ||
      (provider === 'github') !== action.source.includes('/') ||
      (action.list && provider !== 'trello')
    )
      return 'ตรวจสอบบริการต้นทางและคอลัมน์ที่เลือก';
    if (state.rules.length >= 12) return 'ห้องนี้มีกฎครบ 12 ข้อแล้ว';
    if (
      state.rules.some(
        (r) =>
          r.source === action.source && r.event === action.event && (!r.list || !action.list || r.list === action.list),
      )
    )
      return 'มีกฎครอบคลุมเหตุการณ์นี้อยู่แล้ว';
    const rule: AutomationRule = {
      id: state.next,
      event: action.event,
      source: action.source,
      by: ctx.uid,
      ...(action.list && { list: action.list }),
    };
    return { ...state, next: state.next + 1, rules: [...state.rules, rule] };
  }
  const rule = state.rules.find((r) => r.id === action.id);
  if (!rule) return 'ไม่พบกฎนี้';
  if (action.kind === 'remove')
    return keepRules(
      state,
      state.rules.filter((r) => r.id !== rule.id),
    );
  const replacement = local(rule);
  if (action.kind === 'authorize') {
    if (
      !action.confirm ||
      !ctx.enabled.includes('slack') ||
      !ctx.enabled.includes(automationSource(rule.event)) ||
      rule.source !== action.source ||
      rule.event !== action.event ||
      rule.list !== action.list
    )
      return 'ตรวจสอบกฎ ต้นทาง และช่อง Slack อีกครั้ง';
    replacement.slack = { by: ctx.uid, channel: action.channel };
  }
  return { ...state, rules: state.rules.map((r) => (r.id === rule.id ? replacement : r)) };
}

/** Same fixed, content-free template for the administrator preview and the actual Slack post. */
export function automationText(rule: AutomationRule, run: Pick<AutomationRun, 'count' | 'refs'>) {
  return [
    automationLabels[rule.event],
    `${run.count} รายการ`,
    run.refs.map((ref) => (automationSource(rule.event) === 'github' ? `#${ref}` : ref)).join(', ') +
      (run.count > run.refs.length ? ' …' : ''),
  ].join(' · ');
}
