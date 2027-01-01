/**
 * Room admins connect GitHub or Trello themselves (ADR 0037). The operator secret TEAM_INTEGRATIONS still works and
 * wins for the same house, room and provider. Connections made here are read-only. GitHub supports a shared App webhook.
 */
import type { TeamConnect, TeamConnector, TeamView } from '@tangwong/protocol/team';
import * as v from 'valibot';
import { b64url, fromB64url } from './auth';
import { FAKE_INSTALL, fakeTeamProvider } from './team-connect-fake';
import { AccessLost, appJwt, installationToken } from './team-github';
import { configured, type TeamRoute } from './team-integrations';
import { record, type TeamHost, teamAccess } from './team-service';
import { DROPPED, type DropReason } from './team-store';
import { providerJson } from './upstream';

const PENDING_MS = 10 * 60_000;
type Send = typeof providerJson;
const sender = (env: Env): Send => (env.E2E_FAKE_TEAM ? fakeTeamProvider : providerJson);

export function connectable(env: Env): TeamConnector[] {
  return [
    ...(env.TEAM_GITHUB_APP_ID && env.TEAM_GITHUB_PRIVATE_KEY && env.TEAM_GITHUB_CLIENT_SECRET
      ? (['github'] as const)
      : []),
    ...(env.TEAM_TRELLO_KEY && env.TEAM_TOKEN_KEY ? (['trello'] as const) : []),
  ];
}

// ---------- the stored Trello token ----------
const utf8 = new TextEncoder();
async function tokenKey(env: Env) {
  const raw = fromB64url((env.TEAM_TOKEN_KEY ?? '').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, ''));
  if (raw.length !== 32) throw new Error('TEAM_TOKEN_KEY must be 32 bytes of base64');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
/** `context` binds the ciphertext to one house and room, so a copied row does not open elsewhere. */
export async function seal(env: Env, context: string, token: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: utf8.encode(context) },
    await tokenKey(env),
    utf8.encode(token),
  );
  return `${b64url(iv)}.${b64url(new Uint8Array(data))}`;
}
export async function open(env: Env, context: string, sealed: string) {
  const [iv, data] = sealed.split('.').map(fromB64url);
  const clear = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv!, additionalData: utf8.encode(context) },
    await tokenKey(env),
    data!,
  );
  return new TextDecoder().decode(clear);
}
const context = (house: string, zone: string) => `team-connect/${house}/${zone}`;

// ---------- routes: the operator secret plus the rooms' own connections ----------
type Row = { zone: string; provider: TeamConnector; target: string; installation: string | null; token: string | null };

export async function teamConfiguration(env: Env, sql: SqlStorage, house: string): Promise<TeamRoute[]> {
  const all = configured(env.TEAM_INTEGRATIONS);
  const routes = all.filter((r) => r.house === house);
  const rows = sql
    .exec<Row>('SELECT zone,provider,target,installation,token FROM team_connections WHERE lost=0')
    .toArray();
  const usable = connectable(env);
  for (const row of rows) {
    if (!usable.includes(row.provider)) continue;
    const matches = routes.filter((r) => r.zone === row.zone);
    // An ambiguous operator configuration stays closed. A configured provider wins over the room's own.
    if (matches.length > 1 || matches[0]?.[row.provider]) continue;
    let own: Partial<TeamRoute>;
    if (row.provider === 'github')
      own = {
        github: {
          repo: row.target,
          clientId: env.TEAM_GITHUB_APP_ID!,
          installation: row.installation!,
          privateKey: env.TEAM_GITHUB_PRIVATE_KEY!,
        },
      };
    else {
      try {
        const token = await open(env, context(house, row.zone), row.token!);
        own = { trello: { board: row.target, key: env.TEAM_TRELLO_KEY!, token } };
      } catch {
        continue; // the key was rotated: the admin connects again
      }
    }
    if (matches[0]) routes[routes.indexOf(matches[0])] = { ...matches[0], ...own };
    else routes.push({ house, zone: row.zone, ...own });
  }
  return routes;
}

/** Add what an administrator may see about connections. Never a token or an installation id. */
export function describeConnections(env: Env, sql: SqlStorage, house: string, view: TeamView): TeamView {
  if (!view.admin) return view;
  const operator = configured(env.TEAM_INTEGRATIONS).filter((r) => r.house === house && r.zone === view.zone);
  const connections: NonNullable<TeamView['connections']> = {};
  for (const row of sql.exec<{ provider: TeamConnector; label: string; uid: string; at: number; lost: number }>(
    'SELECT provider,label,uid,at,lost FROM team_connections WHERE zone=?',
    view.zone,
  ))
    if (row.lost === DROPPED)
      connections[row.provider] = { source: 'dropped', reason: row.label as DropReason, at: row.at };
    else
      connections[row.provider] = {
        source: 'room',
        label: row.label,
        uid: row.uid,
        at: row.at,
        ...(row.lost ? { lost: true } : {}),
      };
  for (const provider of ['github', 'trello'] as const)
    if (operator.some((r) => r[provider])) connections[provider] = { source: 'operator' };
  return { ...view, connectable: connectable(env), connections };
}

// ---------- the admin's steps ----------
export type ConnectReply =
  { ok: true; choices?: { id: string; label: string }[] } | { error: string; status: 400 | 403 | 404 | 409 | 503 };
const forbidden = { error: 'ต้องเป็นผู้ดูแลห้องและเปิดเครื่องมือนี้ก่อน', status: 403 } as const;
const expired = { error: 'รายการหมดอายุ กดเชื่อมใหม่', status: 409 } as const;
const failed = { error: 'ติดต่อผู้ให้บริการไม่ได้ ลองอีกครั้ง', status: 503 } as const;

/** A team administrator of a room where the tool is on. */
export function mayConnect(host: TeamHost, zone: string, uid: string, provider: TeamConnector) {
  const entry = teamAccess(host, zone, uid);
  if (!entry?.ctx.admin || !entry.ctx.enabled.includes(provider)) return;
  return entry;
}

type Choice = { id: string; label: string };
type Pending = { choices: (Choice & { installation?: string })[]; token?: string };

function stage(host: TeamHost, zone: string, uid: string, provider: TeamConnector, body: Pending) {
  const entry = mayConnect(host, zone, uid, provider);
  if (!entry) return false;
  host.transaction(() => {
    // The pending row needs its project row, which a room gets with its first change.
    host.sql.exec(
      'INSERT OR IGNORE INTO team_projects(zone,room,body) VALUES (?,?,?)',
      zone,
      zone === 'meet' ? null : Number(zone.slice(2)),
      JSON.stringify(entry.p),
    );
    host.sql.exec(
      'INSERT OR REPLACE INTO team_pending(zone,provider,uid,body,expiry) VALUES (?,?,?,?,?)',
      zone,
      provider,
      uid,
      JSON.stringify(body),
      Date.now() + PENDING_MS,
    );
  });
  host.schedule();
  return true;
}
function pending(sql: SqlStorage, zone: string, uid: string, provider: TeamConnector): Pending | undefined {
  const row = sql
    .exec<{ body: string }>(
      'SELECT body FROM team_pending WHERE zone=? AND provider=? AND uid=? AND expiry>?',
      zone,
      provider,
      uid,
      Date.now(),
    )
    .toArray()[0];
  return row && (JSON.parse(row.body) as Pending);
}

const github = (token: string) => ({
  Authorization: `Bearer ${token}`,
  Accept: 'application/vnd.github+json',
  'User-Agent': 'TangWong',
  'X-GitHub-Api-Version': '2026-03-10',
});
const userToken = v.object({ access_token: v.pipe(v.string(), v.minLength(1), v.maxLength(512)) });
const installations = v.object({
  installations: v.array(v.object({ id: v.pipe(v.number(), v.safeInteger()), app_id: v.number() })),
});
const repositories = v.object({
  total_count: v.number(),
  repositories: v.array(
    v.object({ full_name: v.string(), permissions: v.optional(v.object({ push: v.optional(v.boolean()) })) }),
  ),
});
const app = v.object({ client_id: v.string(), slug: v.pipe(v.string(), v.regex(/^[a-z0-9-]+$/)) });

/** The page where the App is installed or given more repositories. The e2e server has no App and names a fixed page. */
export async function githubInstallUrl(env: Env) {
  if (env.E2E_FAKE_TEAM) return FAKE_INSTALL;
  return `https://github.com/apps/${(await githubApp(env)).slug}/installations/new`;
}

export async function githubApp(env: Env) {
  const jwt = await appJwt(env.TEAM_GITHUB_APP_ID!, env.TEAM_GITHUB_PRIVATE_KEY!);
  return v.parse(app, (await sender(env)('https://api.github.com/app', { headers: github(jwt) })).data);
}

/**
 * The installation id GitHub puts in a redirect can be forged, so it is never read. The person signs in, and only
 * repositories their own account can push to, inside installations of this app, are offered.
 */
export async function githubRepositories(env: Env, code: string, redirectUri: string) {
  const send = sender(env);
  const { client_id } = await githubApp(env);
  const exchanged = await send('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'TangWong' },
    body: JSON.stringify({ client_id, client_secret: env.TEAM_GITHUB_CLIENT_SECRET, code, redirect_uri: redirectUri }),
  });
  const headers = github(v.parse(userToken, exchanged.data).access_token);
  const mine = v.parse(
    installations,
    (await send('https://api.github.com/user/installations?per_page=10', { headers })).data,
  );
  const choices: Pending['choices'] = [];
  for (const { id, app_id } of mine.installations) {
    if (String(app_id) !== env.TEAM_GITHUB_APP_ID) continue;
    // Small pages: a repository object is large and provider responses are capped.
    for (let page = 1; page <= 10 && choices.length < 100; page++) {
      const url = `https://api.github.com/user/installations/${id}/repositories?per_page=15&page=${page}`;
      const list = v.parse(repositories, (await send(url, { headers })).data);
      for (const r of list.repositories)
        if (r.permissions?.push) choices.push({ id: r.full_name, label: r.full_name, installation: String(id) });
      if (page * 15 >= list.total_count) break;
    }
  }
  return choices;
}

export function stageGithub(host: TeamHost, zone: string, uid: string, choices: Pending['choices']) {
  return stage(host, zone, uid, 'github', { choices });
}

const boards = v.array(v.object({ id: v.pipe(v.string(), v.regex(/^[a-f0-9]{24}$/)), name: v.string() }));

/** A Trello token arrives from the person's own browser: list what it can see, and keep it sealed until the pick. */
export async function stageTrello(env: Env, host: TeamHost, zone: string, uid: string, token: string) {
  if (!mayConnect(host, zone, uid, 'trello')) return forbidden;
  const house = host.scope(zone)!.house;
  try {
    const res = await sender(env)('https://api.trello.com/1/members/me/boards?filter=open&fields=name', {
      headers: { Authorization: `OAuth oauth_consumer_key="${env.TEAM_TRELLO_KEY}", oauth_token="${token}"` },
    });
    const choices = v.parse(boards, res.data).slice(0, 100);
    const body = {
      choices: choices.map((b) => ({ id: b.id, label: b.name.slice(0, 140) })),
      token: await seal(env, context(house, zone), token),
    };
    return stage(host, zone, uid, 'trello', body) ? ({ ok: true } as const) : forbidden;
  } catch {
    return failed;
  }
}

/**
 * Before a self-connected room reads GitHub: does the installation still grant the repository? If not, the room is
 * marked disconnected. An outage is not a loss. Returns false when nothing may be read.
 */
export async function stillGranted(env: Env, sql: SqlStorage, house: string, zone: string): Promise<boolean> {
  if (configured(env.TEAM_INTEGRATIONS).some((r) => r.house === house && r.zone === zone && r.github)) return true;
  const row = sql
    .exec<{ target: string; installation: string }>(
      "SELECT target,installation FROM team_connections WHERE zone=? AND provider='github' AND lost=0",
      zone,
    )
    .toArray()[0];
  if (!row) return true;
  try {
    await installationToken(
      {
        repo: row.target,
        installation: row.installation,
        clientId: env.TEAM_GITHUB_APP_ID!,
        privateKey: env.TEAM_GITHUB_PRIVATE_KEY!,
      },
      false,
      sender(env),
    );
  } catch (error) {
    if (!(error instanceof AccessLost)) return true; // the read itself reports the failure
    sql.exec("UPDATE team_connections SET lost=1 WHERE zone=? AND provider='github' AND target=?", zone, row.target);
    sql.exec("DELETE FROM team_sources WHERE zone=? AND provider='github'", zone);
    return false;
  }
  return true;
}

export const githubBindings = (sql: SqlStorage) =>
  sql
    .exec<{ installation: string; repo: string }>(
      `SELECT DISTINCT installation,target AS repo FROM team_connections WHERE provider='github' AND lost=0
       UNION SELECT installation,repo FROM gh_house_repos WHERE lost=0`,
    )
    .toArray();

/** Does this installation still grant the repository? (The house's own link, ADR 0040.) */
export async function grantsRepo(env: Env, repo: string, installation: string): Promise<boolean> {
  try {
    await installationToken(
      { repo, installation, clientId: env.TEAM_GITHUB_APP_ID!, privateKey: env.TEAM_GITHUB_PRIVATE_KEY! },
      false,
      sender(env),
    );
    return true;
  } catch {
    return false;
  }
}

export function githubFeedAvailable(env: Env, sql: SqlStorage, house: string, zone: string) {
  const routes = configured(env.TEAM_INTEGRATIONS).filter((r) => r.house === house && r.zone === zone);
  if (routes.length > 1) return false;
  if (routes[0]?.github) return !!routes[0].github.webhookSecret;
  if (!connectable(env).includes('github') || (env.TEAM_GITHUB_WEBHOOK_SECRET?.length ?? 0) < 16) return false;
  return !!sql.exec("SELECT 1 FROM team_connections WHERE provider='github' AND zone=? AND lost=0", zone).toArray()
    .length;
}

/** The rooms an app-level delivery is for. A room on the operator's secret never also listens here. */
export function hookZones(env: Env, sql: SqlStorage, house: string, installation: string, repo: string): string[] {
  const operator = configured(env.TEAM_INTEGRATIONS).filter((r) => r.house === house && r.github);
  return sql
    .exec<{ zone: string }>(
      "SELECT zone FROM team_connections WHERE provider='github' AND lost=0 AND installation=? AND lower(target)=?",
      installation,
      repo,
    )
    .toArray()
    .map((r) => r.zone)
    .filter((zone) => !operator.some((r) => r.zone === zone));
}

/** `changed` drops the caller's cached routes and tells the room. */
export async function teamConnect(
  env: Env,
  host: TeamHost,
  zone: string,
  uid: string,
  input: Exclude<TeamConnect, { op: 'start' }>,
  changed: (members: string[]) => void,
): Promise<ConnectReply> {
  const { provider } = input;
  const { sql } = host;
  const entry = teamAccess(host, zone, uid);
  if (!entry?.ctx.admin) return forbidden;
  const house = entry.scope.house;
  const audit = (kind: string) => {
    const now = teamAccess(host, zone, uid)!;
    record(sql, zone, now.p, kind, now.ctx);
  };
  const name = provider === 'github' ? 'Github' : 'Trello';
  if (input.op === 'disconnect') {
    // Disconnecting needs no enabled tool: a stored token must always be removable.
    const removed = host.transaction(() => {
      sql.exec('DELETE FROM team_pending WHERE zone=? AND provider=?', zone, provider);
      if (!sql.exec('DELETE FROM team_connections WHERE zone=? AND provider=?', zone, provider).rowsWritten)
        return false;
      sql.exec('DELETE FROM team_sources WHERE zone=? AND provider=?', zone, provider);
      audit(`disconnect${name}`);
      return true;
    });
    if (removed) changed(entry.ctx.members);
    return { ok: true };
  }
  if (!mayConnect(host, zone, uid, provider)) return forbidden;
  if (configured(env.TEAM_INTEGRATIONS).some((r) => r.house === house && r.zone === zone && r[provider]))
    return { error: 'ห้องนี้ตั้งค่าโดยผู้ดูแลระบบแล้ว', status: 409 };
  if (!connectable(env).includes(provider)) return { error: 'ระบบนี้ยังไม่เปิดให้เชื่อมเอง', status: 404 };
  const staged = pending(sql, zone, uid, provider);
  if (!staged) return expired;
  if (input.op === 'choices') return { ok: true, choices: staged.choices.map(({ id, label }) => ({ id, label })) };
  const picked = staged.choices.find((c) => c.id === input.choice);
  if (!picked) return { error: 'ไม่พบรายการที่เลือก', status: 400 };
  if (provider === 'github') {
    try {
      // Ask GitHub again that this installation really grants this repository.
      await installationToken(
        {
          repo: picked.id,
          installation: picked.installation!,
          clientId: env.TEAM_GITHUB_APP_ID!,
          privateKey: env.TEAM_GITHUB_PRIVATE_KEY!,
        },
        false,
        sender(env),
      );
    } catch {
      return failed;
    }
  }
  if (!mayConnect(host, zone, uid, provider) || !pending(sql, zone, uid, provider)) return forbidden;
  host.transaction(() => {
    sql.exec(
      'INSERT OR REPLACE INTO team_connections(zone,provider,uid,target,label,installation,token,at) VALUES (?,?,?,?,?,?,?,?)',
      zone,
      provider,
      uid,
      picked.id,
      picked.label,
      picked.installation ?? null,
      staged.token ?? null,
      Date.now(),
    );
    sql.exec('DELETE FROM team_pending WHERE zone=? AND provider=?', zone, provider);
    sql.exec('DELETE FROM team_sources WHERE zone=? AND provider=?', zone, provider);
    audit(`connect${name}`);
  });
  changed(entry.ctx.members);
  return { ok: true };
}
