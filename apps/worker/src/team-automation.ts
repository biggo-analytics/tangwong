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
import { bytes, wasm } from './wasm';

type Row = { zone: string; provider: 'github' | 'trello'; route: string; token: string };
type Pull = NonNullable<ProviderData['github']>['pulls'][number];
const events = {
  cardAdded: 1,
  cardMoved: 2,
  issueAdded: 1,
  prApproved: 4,
  prMerged: 8,
  checksFailed: 16,
} satisfies Record<AutomationRule['event'], number>;

function pullFlags(p: Pull) {
  return (
    Number(p.review === 'อนุมัติแล้ว') |
    (Number(!!p.mergedAt) << 1) |
    (Number(p.checks === 'ไม่ผ่าน' || p.checks === 'เกิดข้อผิดพลาด') << 2)
  );
}

// Send only numeric comparison flags. Keep each result independent of later Wasm calls.
function changes<T>(rows: readonly T[], encode: (row: T) => number) {
  const results = new Uint8Array(rows.length);
  const buf = bytes();
  for (let base = 0; base < rows.length; base += buf.length) {
    const n = Math.min(rows.length - base, buf.length);
    for (let i = 0; i < n; i++) buf[i] = encode(rows[base + i]!);
    wasm.team_transitions(n);
    results.set(buf.subarray(0, n), base);
  }
  return results;
}

/** Each permitted refresh compares each collection at most once, even with several rules. */
export function sourceChanges(before: ProviderData, after: ProviderData) {
  let cards: Uint8Array | undefined;
  let issues: Uint8Array | undefined;
  let pulls: Uint8Array | undefined;
  return (rule: AutomationRule): string[] => {
    const { event } = rule;
    if (additionsLimited(event, before) || additionsLimited(event, after)) return [];
    const mask = events[event];
    const refs: string[] = [];
    if (event === 'cardAdded' || event === 'cardMoved') {
      const a = before.trello;
      const b = after.trello;
      if (!a || !b || a.url !== b.url) return [];
      if (!cards) {
        const previous = new Map(a.cards.map((c) => [c.id, c.list]));
        cards = changes(b.cards, (c) => Number(previous.has(c.id)) | (Number(previous.get(c.id) === c.list) << 1));
      }
      for (const [i, card] of b.cards.entries()) {
        if (!(cards[i]! & mask) || (rule.list && rule.list !== card.list)) continue;
        const key = /^https:\/\/trello\.com\/c\/([a-zA-Z0-9]{8})$/.exec(card.url)?.[1];
        if (key) refs.push(key);
      }
      return refs;
    }
    const a = before.github;
    const b = after.github;
    if (!a || !b || a.repo !== rule.source || b.repo !== a.repo) return [];
    if (event === 'issueAdded') {
      if (!issues) {
        const previous = new Set(a.issues.map((i) => i.number));
        issues = changes(b.issues, (i) => Number(previous.has(i.number)));
      }
      for (const [i, issue] of b.issues.entries()) if (issues[i]! & mask) refs.push(String(issue.number));
    } else {
      if (!pulls) {
        const previous = new Map(a.pulls.map((p) => [p.number, p]));
        pulls = changes(b.pulls, (p) => {
          const old = previous.get(p.number);
          return old ? 1 | (Number(old.sha === p.sha) << 1) | (pullFlags(old) << 2) | (pullFlags(p) << 5) : 0;
        });
      }
      for (const [i, pull] of b.pulls.entries()) if (pulls[i]! & mask) refs.push(String(pull.number));
    }
    return refs;
  };
}

export function matchingRefs(rule: AutomationRule, before: ProviderData, after: ProviderData) {
  return sourceChanges(before, after)(rule);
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
  const matches = sourceChanges(before, data);
  for (const rule of state.rules) {
    if (automationSource(rule.event) !== provider || rule.source !== destinations[provider] || !admins.has(rule.by))
      continue;
    const refs = [...new Set(matches(rule))];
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

/**
 * Only a refresh that the house makes by itself can trigger a rule: after a webhook or a write from the room, and when the
 * calendar reads a Trello board again (ADR 0058), or what it saw first would be lost. A manual read only sets the baseline.
 */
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
