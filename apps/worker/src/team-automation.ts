import {
  type AutomationRule,
  type AutomationRun,
  type AutomationState,
  additionsLimited,
  automationSource,
  automationText,
  type ProviderData,
} from '@tangwong/protocol/team';
import { roomTools } from './team-entitlements';
import { runProvider, teamCapabilities } from './team-integrations';
import type { Project } from './team-project';
import type { TeamHost } from './team-service';
import { readProject, resolveSource, saveProject } from './team-store';
import { wasm } from './wasm';

const events = {
  cardAdded: 1,
  cardMoved: 2,
  issueAdded: 3,
  prApproved: 4,
  prMerged: 5,
  checksFailed: 6,
} satisfies Record<AutomationRule['event'], number>;

type Row = { zone: string; provider: 'github' | 'trello'; route: string; token: string };
const failed = (status: string) => status === 'ไม่ผ่าน' || status === 'เกิดข้อผิดพลาด';

/** Compare only the same resource. Absence from a truncated page cannot prove an addition. */
export function matchingRefs(rule: AutomationRule, before: ProviderData, after: ProviderData): string[] {
  const { event } = rule;
  if (additionsLimited(event, before) || additionsLimited(event, after)) return [];
  if (event === 'cardAdded' || event === 'cardMoved') {
    const a = before.trello;
    const b = after.trello;
    if (!a || !b || a.url !== b.url) return [];
    const previous = new Map(a.cards.map((c) => [c.id, c]));
    return b.cards.flatMap((card) => {
      const prior = previous.get(card.id);
      const selected = !rule.list || rule.list === card.list;
      if (!wasm.team_match(events[event], Number(!!prior), 0, 0, Number(prior?.list === card.list), Number(selected)))
        return [];
      return /^https:\/\/trello\.com\/c\/([a-zA-Z0-9]{8})$/.exec(card.url)?.[1] ?? [];
    });
  }
  const a = before.github;
  const b = after.github;
  if (!a || !b || a.repo !== rule.source || b.repo !== a.repo) return [];
  if (event === 'issueAdded') {
    const previous = new Set(a.issues.map((i) => i.number));
    return b.issues
      .filter((i) => wasm.team_match(events[event], Number(previous.has(i.number)), 0, 0, 0, 0))
      .map((i) => String(i.number));
  }
  const previous = new Map(a.pulls.map((p) => [p.number, p]));
  const active = (p: NonNullable<ProviderData['github']>['pulls'][number]) =>
    event === 'prMerged' ? !!p.mergedAt : event === 'prApproved' ? p.review === 'อนุมัติแล้ว' : failed(p.checks);
  return b.pulls.flatMap((p) => {
    const prior = previous.get(p.number);
    const changed = wasm.team_match(
      events[event],
      Number(!!prior),
      Number(!!prior && active(prior)),
      Number(active(p)),
      Number(prior?.sha === p.sha),
      0,
    );
    return changed ? String(p.number) : [];
  });
}

/** Load current house bans and project roles, including the author and the Slack approver. */
function administrators(host: TeamHost, project: Project, owner: string) {
  const ids = [owner, ...project.access.filter((r) => r.admin).map((r) => r.uid)];
  return new Set(
    host.sql
      .exec<{ uid: string }>(
        'SELECT uid FROM members WHERE banned=0 AND uid IN (SELECT value FROM json_each(?))',
        JSON.stringify(ids),
      )
      .toArray()
      .map((m) => m.uid),
  );
}
function save(host: TeamHost, zone: string, project: Project, automation: AutomationState) {
  return saveProject(host.sql, zone, { ...project, automation, revision: project.revision + 1 });
}

/** Atomically consume a refresh token and reserve a single batch. Never replay a possibly sent message. */
function stage(host: TeamHost, row: Row, data: ProviderData, revision: number) {
  const { zone, provider, route, token } = row;
  const scope = host.scope(zone);
  if (!scope || scope.route !== route) return;
  const project = readProject(host.sql, zone);
  const now = Date.now();
  const { enabled } = roomTools(host.sql, zone, project, now);
  if (!enabled.includes(provider)) return;
  const previous = host.sql
    .exec<{ body: string | null; expiry: number | null }>(
      'SELECT body,expiry FROM team_sources WHERE zone=? AND provider=? AND route=? AND token=? AND stale=1',
      zone,
      provider,
      route,
      token,
    )
    .toArray()[0];
  if (!previous) return;
  if (!resolveSource(host.sql, zone, provider, token, data, now)) return;
  if (
    !previous.body ||
    !previous.expiry ||
    previous.expiry <= now ||
    !enabled.includes('automation') ||
    !project.automation?.rules.length
  )
    return;
  const before = JSON.parse(previous.body) as ProviderData;
  const { destinations } = teamCapabilities(scope.secret, scope.house, zone);
  const admins = administrators(host, project, scope.owner);
  if (!admins.has(scope.owner)) return;
  const state = project.automation;
  let next = state.next;
  const runs: AutomationRun[] = [];
  const lines: string[] = [];
  // Keep the cooldown separate from dismissible history and the bounded webhook receipt queue.
  const recent = state.lastAttempt !== undefined && state.lastAttempt > now - 60_000;
  for (const rule of state.rules) {
    if (automationSource(rule.event) !== provider || rule.source !== destinations[provider] || !admins.has(rule.by))
      continue;
    const refs = [...new Set(matchingRefs(rule, before, data))];
    if (!refs.length) continue;
    const run: AutomationRun = {
      id: next++,
      rule: rule.id,
      at: now,
      refs: refs.slice(0, 5),
      count: refs.length,
      status: 'draft',
    };
    if (
      revision === project.revision &&
      enabled.includes('slack') &&
      rule.slack &&
      rule.slack.channel === destinations.slack &&
      admins.has(rule.slack.by)
    ) {
      if (recent) run.status = 'limited';
      else {
        run.status = 'uncertain';
        run.channel = rule.slack.channel;
        lines.push(automationText(rule, run));
      }
    }
    runs.push(run);
  }
  if (
    !runs.length ||
    !save(host, zone, project, {
      ...state,
      next,
      history: [...runs, ...state.history].slice(0, 30),
      ...(lines.length && { lastAttempt: now }),
    })
  )
    return;
  if (!lines.length) return;
  return { scope, text: lines.join('\n'), runs: runs.filter((r) => r.channel), revision: project.revision + 1 };
}

/** Only the existing scheduled refresh path can trigger a rule. A manual read only sets the baseline. */
export async function applySource(host: TeamHost, row: Row, data: ProviderData, revision: number) {
  const batch = host.transaction(() => stage(host, row, data, revision));
  if (!batch) return;
  const { zone, route, provider } = row;
  const { secret, house, owner } = batch.scope;
  const authorized = () => {
    const scope = host.scope(zone);
    if (scope?.route !== route || scope.owner !== owner || scope.house !== house) return false;
    const project = readProject(host.sql, zone);
    const { enabled } = roomTools(host.sql, zone, project);
    if (
      project.revision !== batch.revision ||
      !enabled.includes(provider) ||
      !enabled.includes('automation') ||
      !enabled.includes('slack')
    )
      return false;
    const admins = administrators(host, project, owner);
    return (
      admins.has(owner) &&
      batch.runs.every((run) => {
        const r = project.automation?.rules.find((r) => r.id === run.rule);
        return !!r?.slack && r.slack.channel === run.channel && admins.has(r.by) && admins.has(r.slack.by);
      })
    );
  };
  const receipt = await runProvider(secret, house, zone, { op: 'slackSend', text: batch.text }, authorized);
  if (typeof receipt === 'string' || host.scope(zone)?.route !== route) return;
  // Never overwrite a later change, restore a deleted rule or resurrect an erased administrator.
  host.transaction(() => {
    const project = readProject(host.sql, zone);
    const state = project.automation;
    if (!state) return;
    const sent = (item: AutomationRun) =>
      item.status === 'uncertain' &&
      batch.runs.some(
        (r) => r.id === item.id && r.at === item.at && r.rule === item.rule && r.channel === item.channel,
      );
    if (!state.history.some(sent)) return;
    save(host, zone, project, {
      ...state,
      history: state.history.map((item) => (sent(item) ? { ...item, status: 'sent' } : item)),
    });
  });
}
