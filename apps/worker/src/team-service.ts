import type { MeetState } from '@tangwong/meeting';
import { providerOf, type TeamRequest, type TeamView, validAutomationRoute } from '@tangwong/protocol/team';
import { applySource } from './team-automation';
import { teamSlots } from './team-availability';
import { roomTools } from './team-entitlements';
import { digestId, runProvider, type TeamSecrets, teamCapabilities } from './team-integrations';
import {
  CONFLICT,
  DENIED,
  DISABLED,
  localChange,
  type Project,
  type ProjectContext,
  projectAccess,
  projectView,
} from './team-project';
import {
  connectionsBy,
  dropConnections,
  dropKind,
  readProject,
  remember,
  reserveSource,
  resolveSource,
  SOURCE_MS,
  saveProject,
  sources,
} from './team-store';

export type TeamReply = { view: TeamView } | { error: string; status: 400 | 403 | 404 | 409 | 503 };
type Scope = { house: string; owner: string; route: string; secret?: TeamSecrets };
export interface TeamHost {
  sql: SqlStorage;
  transaction: <T>(run: () => T) => T;
  scope: (zone: string) => Scope | undefined;
  todos: (zone: string) => MeetState['todo'];
  changed: (zone: string, people: string[], revision?: number) => void;
  capacityChanged?: (zone: string) => void;
  schedule: () => void;
  /** False when the room's own connection lost its access just now (team-connect.ts). */
  granted?: (zone: string) => Promise<boolean>;
  /** Cached routes and the webhook index must follow a removed connection. */
  connectionsChanged?: () => void;
}

/** For team-connect.ts: the caller's rights in a room, re-read after every await. */
export function teamAccess(host: TeamHost, zone: string, uid: string) {
  return load(host, zone, uid);
}

function load(host: TeamHost, zone: string, uid: string, target?: string) {
  const scope = host.scope(zone);
  if (!scope) return;
  const { owner, house, route, secret } = scope;
  const p = readProject(host.sql, zone);
  if (uid !== owner && !p.access.some((r) => r.uid === uid)) return;
  const ids = [owner, ...p.access.map((r) => r.uid)];
  if (target) ids.push(target);
  const names = new Map(
    host.sql
      .exec<{ uid: string; name: string }>(
        'SELECT uid,name FROM members WHERE banned=0 AND uid IN (SELECT value FROM json_each(?))',
        JSON.stringify(ids),
      )
      .toArray()
      .map((m) => [m.uid, m.name]),
  );
  const rights = projectAccess(p, uid, owner, names);
  if (!rights || !names.has(owner)) return;
  const now = Date.now();
  const { enabled, plan } = roomTools(host.sql, zone, p, now);
  const { data, stale } =
    enabled.includes('trello') || enabled.includes('github')
      ? sources(host.sql, zone, route, now)
      : { data: {}, stale: [] };
  const ctx: ProjectContext = {
    ...rights,
    zone,
    uid,
    owner,
    now,
    names,
    enabled,
    id: () => crypto.randomUUID(),
    todos: () => host.todos(zone),
    data,
  };
  const caps = teamCapabilities(secret, house, zone);
  const providers = caps.providers.filter((provider) => !plan || (!plan.full && plan.features.includes(provider)));
  const writable = caps.writable.filter((provider) => providers.includes(provider));
  const destinations = caps.destinations;
  for (const provider of caps.providers) if (!providers.includes(provider)) delete destinations[provider];
  return {
    p,
    ctx,
    scope,
    plan,
    providers,
    writable,
    destinations,
    view: () => {
      const view = projectView(p, ctx, providers, writable, stale);
      if (ctx.admin && plan) view.plan = plan;
      if (ctx.admin) view.destinations = destinations;
      if (ctx.admin && enabled.includes('work') && enabled.includes('slack') && providers.includes('slack'))
        view.inbox = host.sql
          .exec<{ id: string; at: number; url: string }>(
            'SELECT id,at,url FROM team_inbox WHERE zone=? AND route=? AND at>? ORDER BY at DESC',
            zone,
            route,
            now - 86_400_000,
          )
          .toArray();
      if (enabled.includes('availability')) view.availability = teamSlots(host.sql, zone, uid, now);
      return view;
    },
  };
}
const forbidden = { status: 403, error: DENIED } as const;
const invalid = (error: string) => ({ status: 400, error }) as const;
const conflict = { status: 409, error: CONFLICT } as const;
const peopleOf = (p: Project, owner: string) => [owner, ...p.access.map((r) => r.uid)];

export function record(sql: SqlStorage, zone: string, p: Project, kind: string, ctx: ProjectContext) {
  return saveProject(sql, zone, {
    ...p,
    revision: p.revision + 1,
    audit: [{ at: ctx.now, uid: ctx.uid, kind }, ...p.audit.slice(0, 99)],
  });
}

/** No external I/O while holding a transaction. Re-read membership after every await. */
export async function teamRequest(
  host: TeamHost,
  zone: string,
  uid: string,
  request?: TeamRequest,
): Promise<TeamReply> {
  const a = request?.action;
  // Two identical publishes within the same minute need explicit review even on different devices.
  // Every GitHub read shares one cooldown key, so a member cannot dodge it by asking for different commits.
  const key =
    a?.kind === 'provider'
      ? await digestId(JSON.stringify(a.action.op === 'githubCommit' ? { op: 'githubSync' } : a.action))
      : '';
  const entry = load(host, zone, uid, a?.kind === 'access' ? a.uid : undefined);
  if (!entry) return forbidden;
  if (!request || !a) return { view: entry.view() };
  const { p, ctx, scope, providers, writable, plan } = entry;
  if (p.revision !== request.revision) return conflict;
  const sql = host.sql;
  if (a.kind !== 'provider') {
    if (a.kind === 'configure' && plan) {
      if (!ctx.admin) return forbidden;
      // A suspended switch may be retained or removed, never added. No await before the write.
      const added = a.enabled.filter((f) => !p.enabled.includes(f));
      if (plan.full && added.length)
        return { status: 403, error: 'ใช้ห้องโครงการครบแล้ว ปิดเครื่องมือทั้งหมดในห้องอื่นหรือเปลี่ยนแพ็กเกจ' };
      if (added.some((f) => !plan.features.includes(f))) return { status: 403, error: 'แพ็กเกจของบ้านยังไม่รวมเครื่องมือนี้' };
    }
    if (a.kind === 'automation' && (!ctx.admin || !validAutomationRoute(a.action, entry.destinations)))
      return forbidden;
    let next: Project | string;
    if (a.kind === 'inbox') {
      const row = entry.view().inbox?.find((r) => r.id === a.id);
      if (!row) return forbidden;
      next = a.task ? localChange(p, { kind: 'create', ...a.task, url: row.url }, ctx) : p;
    } else next = localChange(p, a, ctx);
    if (typeof next === 'string')
      return next === DENIED || next === DISABLED ? { status: 403, error: next } : invalid(next);
    // Losing the team or the administrator role ends the connections that person made.
    const losing = a.kind === 'access' && a.role !== 'admin' && a.uid !== ctx.owner ? a.uid : undefined;
    const ended = losing ? connectionsBy(sql, zone, losing) : [];
    if (ended.length) {
      const entries = ended.map((provider) => ({ at: ctx.now, uid: losing!, kind: dropKind(provider) }));
      next = { ...next, audit: [...entries, ...next.audit].slice(0, 99) };
    }
    const changed: Project = next;
    const saved = host.transaction(() => {
      if (!record(sql, zone, changed, a.kind, ctx)) return false;
      if (losing) dropConnections(sql, zone, losing, 'role');
      if (a.kind === 'inbox') sql.exec('DELETE FROM team_inbox WHERE zone=? AND id=?', zone, a.id);
      if (a.kind === 'withdrawSlots' || (a.kind === 'access' && a.role === 'remove'))
        sql.exec('DELETE FROM team_slots WHERE zone=? AND uid=?', zone, a.kind === 'access' ? a.uid : uid);
      if (a.kind === 'configure') {
        if (!changed.enabled.includes('availability')) sql.exec('DELETE FROM team_slots WHERE zone=?', zone);
        if (!changed.enabled.includes('slack') || !changed.enabled.includes('work'))
          sql.exec('DELETE FROM team_inbox WHERE zone=?', zone);
        for (const provider of ['trello', 'github'] as const)
          if (!changed.enabled.includes(provider))
            sql.exec('DELETE FROM team_sources WHERE zone=? AND provider=?', zone, provider);
      }
      return true;
    });
    if (!saved) return invalid('พื้นที่โครงการเต็ม ลบข้อมูลที่ไม่ใช้ก่อน');
    if (ended.length) host.connectionsChanged?.();
    host.changed(zone, [...new Set([...ctx.members, ...peopleOf(next, ctx.owner)])], p.revision + 1);
    if (plan && a.kind === 'configure' && !p.enabled.length !== !next.enabled.length) host.capacityChanged?.(zone);
    const after = load(host, zone, uid);
    return after ? { view: after.view() } : forbidden;
  }

  const action = a.action;
  const provider = providerOf(action);
  const read = action.op === 'githubSync' || action.op === 'githubCommit' || action.op === 'trelloSync';
  if (!ctx.enabled.includes(provider) || !providers.includes(provider)) return { status: 403, error: DISABLED };
  if (!read && (!ctx.admin || !writable.includes(provider))) return forbidden;
  const { secret, house, route } = scope;
  if (!read && (!request.destination || request.destination !== entry.destinations[provider])) return conflict;
  // A manual import must not replace the baseline of a queued webhook, including after an alarm
  // has claimed the row and cleared next. The claim expires if the isolate stops during the fetch.
  if (
    read &&
    sql
      .exec(
        `SELECT 1 FROM team_sources s WHERE zone=? AND provider=? AND route=? AND stale=1
       AND (next IS NOT NULL OR EXISTS (
         SELECT 1 FROM team_receipts r WHERE r.zone=s.zone AND r.provider=s.provider
         AND r.event='refresh:'||s.token AND r.at>?
       ))`,
        zone,
        provider,
        route,
        ctx.now - 60_000,
      )
      .toArray().length
  )
    return { status: 409, error: 'กำลังตรวจข้อมูลจากต้นทาง รอสักครู่' };
  const since = ctx.now - (read ? 5000 : 60_000);
  const recent = sql
    .exec('SELECT 1 FROM team_receipts WHERE zone=? AND provider=? AND event=? AND at>?', zone, provider, key, since)
    .toArray();
  if (recent.length) return { status: 409, error: read ? 'เพิ่งโหลดข้อมูล โปรดรอสักครู่' : 'เพิ่งส่งรายการนี้ ตรวจปลายทางก่อนส่งซ้ำ' };
  let token = '';
  const saved = host.transaction(() => {
    if (!record(sql, zone, p, action.op, ctx)) return false;
    sql.exec('DELETE FROM team_receipts WHERE zone=? AND provider=? AND event=?', zone, provider, key);
    remember(sql, zone, provider, key, ctx.now);
    if (read && (provider === 'github' || provider === 'trello'))
      token = reserveSource(sql, zone, provider, route, null);
    return true;
  });
  if (!saved) return invalid('พื้นที่โครงการเต็มแล้ว');
  host.schedule();
  const canPublish = () => {
    const latest = load(host, zone, uid);
    return (
      !!latest?.ctx.admin &&
      latest.scope.route === route &&
      latest.ctx.enabled.includes(provider) &&
      latest.writable.includes(provider) &&
      latest.p.revision === p.revision + 1
    );
  };
  const out =
    provider === 'github' && read && host.granted && !(await host.granted(zone))
      ? 'การเชื่อม GitHub หลุดแล้ว ให้ผู้ดูแลเชื่อมใหม่'
      : await runProvider(secret, house, zone, action, canPublish);
  const current = load(host, zone, uid);
  if (!current?.ctx.enabled.includes(provider) || current.scope.route !== route || (!read && !current.ctx.admin))
    return forbidden;
  if (typeof out === 'string') {
    host.changed(zone, current.ctx.members);
    return { status: 503, error: out };
  }
  if (provider === 'github' || provider === 'trello') {
    if (out.data) {
      if (!resolveSource(sql, zone, provider, token, out.data, Date.now())) return conflict;
    } else host.transaction(() => scheduleRead(sql, zone, provider, route, Date.now(), 2000));
    host.schedule();
  }
  host.changed(zone, current.ctx.members);
  const fresh = load(host, zone, uid);
  return fresh ? { view: { ...fresh.view(), ...(out.url ? { receipt: out.url } : {}) } } : forbidden;
}

type Reader = 'github' | 'trello';
/** Without a delay whoever asks reads it at once, and not the alarm. */
function scheduleRead(
  sql: SqlStorage,
  zone: string,
  provider: Reader,
  route: string,
  now: number,
  delay: number | null,
): string {
  const token = reserveSource(sql, zone, provider, route, delay === null ? null : now + delay);
  sql.exec("DELETE FROM team_receipts WHERE zone=? AND provider=? AND event LIKE 'refresh:%'", zone, provider);
  remember(sql, zone, provider, `refresh:${token}`, now);
  return token;
}
/** Only authenticated deliveries reach this function. A burst shares one scheduled refresh. */
/** True when this delivery was new (a redelivery of the same body is not). */
export function invalidateTeam(host: TeamHost, zone: string, provider: Reader, id: string): boolean {
  const scope = host.scope(zone);
  if (!scope || !roomTools(host.sql, zone, readProject(host.sql, zone)).enabled.includes(provider)) return false;
  const now = Date.now();
  const inserted = host.transaction(() => {
    if (!remember(host.sql, zone, provider, `hook:${id}`, now)) return false;
    scheduleRead(host.sql, zone, provider, scope.route, now, 3000);
    return true;
  });
  if (inserted) host.schedule();
  return inserted;
}

type SourceRow = { zone: string; provider: Reader; route: string; token: string };
/** A board that could not be read is left alone for this long before the calendar tries again. */
const RETRY_MS = 5 * 60_000;
/** A read that began within this time may still be on its way: a second one would throw its answer away. */
const READING_MS = 10_000;
/**
 * Of these rooms the Trello boards that were last read longer ago than `age`, each claimed for one read by whoever asks
 * (ADR 0058). Left out are those that are being read, and those that were tried a moment ago.
 */
export function oldBoards(host: TeamHost, zones: readonly string[], age: number, now = Date.now()): SourceRow[] {
  const { sql } = host;
  return zones.flatMap((zone): SourceRow[] => {
    const scope = host.scope(zone);
    if (!scope || !teamCapabilities(scope.secret, scope.house, zone).providers.includes('trello')) return [];
    const { route } = scope;
    const last = sql
      .exec<{ route: string; expiry: number | null; next: number | null; stale: number }>(
        "SELECT route, expiry, next, stale FROM team_sources WHERE zone = ? AND provider = 'trello'",
        zone,
      )
      .toArray()[0];
    if (last?.route === route && (last.next || (last.expiry ?? 0) - SOURCE_MS > now - age)) return [];
    const busy = sql.exec(
      "SELECT 1 FROM team_receipts WHERE zone = ? AND provider = 'trello' AND at > ? LIMIT 1",
      zone,
      now - READING_MS,
    );
    if (busy.toArray().length) return [];
    // with the route in it: a board that was connected a moment ago is not held up by the one before it
    const event = `cal:${route}`;
    // and a board that was read well the last time has nothing to wait for
    const well = Number(last?.stale === 0);
    return host.transaction(() => {
      sql.exec(
        `DELETE FROM team_receipts WHERE zone = ? AND provider = 'trello' AND event LIKE 'cal:%'
           AND (at <= ? OR event <> ? OR ? = 1)`,
        zone,
        now - RETRY_MS,
        event,
        well,
      );
      if (!remember(sql, zone, 'trello', event, now)) return [];
      return [{ zone, provider: 'trello', route, token: scheduleRead(sql, zone, 'trello', route, now, null) }];
    });
  });
}

export async function refreshSource(host: TeamHost, row: SourceRow) {
  const { zone, provider, route, token } = row;
  const scope = host.scope(zone);
  if (!scope || scope.route !== route) return;
  const project = readProject(host.sql, zone);
  if (!roomTools(host.sql, zone, project).enabled.includes(provider)) return;
  try {
    if (provider === 'github' && host.granted && !(await host.granted(zone))) return;
    const result = await runProvider(scope.secret, scope.house, zone, {
      op: provider === 'github' ? 'githubSync' : 'trelloSync',
    });
    if (typeof result !== 'string' && result.data) await applySource(host, row, result.data, project.revision);
    const active = host.scope(zone);
    if (!active || active.route !== route) return;
    const latest = readProject(host.sql, zone);
    if (!roomTools(host.sql, zone, latest).enabled.includes(provider)) return;
    host.changed(zone, peopleOf(latest, active.owner));
    host.schedule();
  } finally {
    host.sql.exec(
      'DELETE FROM team_receipts WHERE zone=? AND provider=? AND event=?',
      zone,
      provider,
      `refresh:${token}`,
    );
  }
}

/** Signed Slack shortcuts are private staging records. They never auto-create work or fetch URLs. */
export function stageShortcut(host: TeamHost, zone: string, id: string, url: string) {
  const scope = host.scope(zone);
  if (!scope) return false;
  const p = readProject(host.sql, zone);
  const { enabled } = roomTools(host.sql, zone, p);
  if (!enabled.includes('work') || !enabled.includes('slack')) return false;
  const now = Date.now();
  const added = host.transaction(() => {
    if (!remember(host.sql, zone, 'slack', `hook:${id}`, now)) return false;
    host.sql.exec('DELETE FROM team_inbox WHERE zone=? AND route<>?', zone, scope.route);
    const changed = host.sql.exec(
      'INSERT OR IGNORE INTO team_inbox(id,zone,route,url,at) VALUES(?,?,?,?,?)',
      crypto.randomUUID(),
      zone,
      scope.route,
      url,
      now,
    ).rowsWritten;
    if (changed)
      host.sql.exec(
        'DELETE FROM team_inbox WHERE zone=? AND id NOT IN (SELECT id FROM team_inbox WHERE zone=? ORDER BY at DESC LIMIT 30)',
        zone,
        zone,
      );
    return !!changed;
  });
  if (added) {
    host.changed(zone, [scope.owner, ...p.access.filter((x) => x.admin).map((x) => x.uid)]);
    host.schedule();
  }
  return true;
}

export function shareSlots(host: TeamHost, zone: string, uid: string, revision: number, slots?: number[]) {
  const entry = load(host, zone, uid);
  if (!entry?.ctx.enabled.includes('availability') || entry.p.revision !== revision) return false;
  if (slots) {
    host.sql.exec(
      'INSERT OR REPLACE INTO team_slots(zone,uid,slots,expiry) VALUES(?,?,?,?)',
      zone,
      uid,
      JSON.stringify(slots),
      Date.now() + 86400000,
    );
    host.schedule();
    host.changed(zone, entry.ctx.members);
  }
  return true;
}
