import { parseGithubEvent, type TeamConnector, TeamConnectSchema, TeamRequestSchema } from '@tangwong/protocol/team';
import type { Context, Hono } from 'hono';
import * as v from 'valibot';
import { member, space } from './access';
import { b64url, fromB64url, sign, verify } from './auth';
import { availabilityStart } from './calendar';
import { directory } from './house-wipe';
import { type App, fail, grantRevoked, limit, TEAM_SHORTCUT } from './http';
import { connectable, githubApp, githubRepositories } from './team-connect';
import { FAKE_INSTALL } from './team-connect-fake';
import { verifyGithubDelivery, verifySlackShortcut, verifyTeamHook } from './team-integrations';

const path = '/api/houses/:id/team/:zone';
const hook = '/api/team/hooks/:provider/:house/:zone';

const zoneOf = (zone = '') => {
  if (!/^(meet|rm[1-9]\d{0,15})$/.test(zone) || (zone !== 'meet' && !Number.isSafeInteger(Number(zone.slice(2)))))
    throw fail(404, 'no_room');
  return zone;
};

// ---------- connecting GitHub and Trello (ADR 0037) ----------
// The state names the house and room, is bound to one person's session, and lasts ten minutes.
const State = v.object({
  p: v.picklist(['github', 'trello']),
  h: v.string(),
  z: v.string(),
  u: v.string(),
  s: v.string(),
  e: v.number(),
});
const purpose = (body: string) => `team-connect:${body}`;
async function makeState(c: Context<App>, p: TeamConnector, h: string, z: string, u: string) {
  const grant = c.get('grant');
  if (!grant) throw fail(403, 'expired');
  const body = b64url(new TextEncoder().encode(JSON.stringify({ p, h, z, u, s: grant.sid, e: Date.now() + 600_000 })));
  return `${body}.${await sign(c.env.SESSION_SECRET, purpose(body))}`;
}
async function readState(c: Context<App>, p: TeamConnector, value: string | undefined) {
  const [body, mac] = (value ?? '').split('.');
  if (!body || !mac || !(await verify(c.env.SESSION_SECRET, purpose(body), mac))) return;
  const state = v.safeParse(State, JSON.parse(new TextDecoder().decode(fromB64url(body))));
  const s = c.get('session');
  const grant = c.get('grant');
  if (!state.success || !s || !grant) return;
  const { output } = state;
  if (output.p !== p || output.u !== s.uid || output.s !== grant.sid || output.e < Date.now()) return;
  if (await grantRevoked(c.env, s.uid, grant)) return;
  return output;
}

const githubCallbackPath = '/api/team/connect/github/callback';
const githubCallbackUrl = (c: Context<App>) => new URL(githubCallbackPath, c.req.url).href;

async function connect(c: Context<App>) {
  const zone = zoneOf(c.req.param('zone'));
  const { id, s } = await member(c);
  await limit(c, 'team-write');
  const grant = c.get('grant');
  if (!grant || (await grantRevoked(c.env, s.uid, grant))) throw fail(403, 'expired');
  const input = v.safeParse(TeamConnectSchema, await c.req.json().catch(() => null));
  if (!input.success) throw fail(400, 'ข้อมูลไม่ครบหรือรูปแบบไม่ถูกต้อง');
  const action = input.output;
  if (action.op !== 'start') {
    const result = await space(c, id).teamConnect(s.uid, zone, action);
    if ('error' in result) throw fail(result.status, result.error);
    return c.json(result);
  }
  const { provider } = action;
  if (!connectable(c.env).includes(provider)) throw fail(404, 'ระบบนี้ยังไม่เปิดให้เชื่อมเอง');
  if (!(await space(c, id).teamMayConnect(s.uid, zone, provider))) throw fail(403, 'not_allowed');
  const state = await makeState(c, provider, id, zone, s.uid);
  if (provider === 'trello') {
    const back = new URL('/trello-connect.html', c.req.url);
    back.searchParams.set('state', state);
    const url = c.env.E2E_FAKE_TEAM
      ? `${back.href}#token=${'f'.repeat(64)}`
      : `https://trello.com/1/authorize?${new URLSearchParams({
          key: c.env.TEAM_TRELLO_KEY!,
          name: 'TangWong',
          scope: 'read',
          expiration: 'never',
          response_type: 'token',
          callback_method: 'fragment',
          return_url: back.href,
        })}`;
    return c.json({ url });
  }
  if (c.env.E2E_FAKE_TEAM)
    return c.json({ url: `${githubCallbackPath}?code=fake&state=${state}`, install: FAKE_INSTALL });
  const { client_id, slug } = await githubApp(c.env);
  return c.json({
    url: `https://github.com/login/oauth/authorize?${new URLSearchParams({ client_id, state, redirect_uri: githubCallbackUrl(c) })}`,
    install: `https://github.com/apps/${slug}/installations/new`,
  });
}

/** The owner starts the house's GitHub link: the same sign-in as a room's, answered by a pick in the house settings. */
async function githubHomeStart(c: Context<App>) {
  const { id, s } = await member(c);
  await limit(c, 'team-write');
  const grant = c.get('grant');
  if (!grant || (await grantRevoked(c.env, s.uid, grant))) throw fail(403, 'expired');
  if (!connectable(c.env).includes('github')) throw fail(404, 'ระบบนี้ยังไม่เปิดให้เชื่อมเอง');
  if (!(await space(c, id).ghHomeMay(s.uid))) throw fail(403, 'not_allowed');
  const state = await makeState(c, 'github', id, 'home', s.uid);
  if (c.env.E2E_FAKE_TEAM)
    return c.json({ url: `${githubCallbackPath}?code=fake&state=${state}`, install: FAKE_INSTALL });
  const { client_id, slug } = await githubApp(c.env);
  return c.json({
    url: `https://github.com/login/oauth/authorize?${new URLSearchParams({ client_id, state, redirect_uri: githubCallbackUrl(c) })}`,
    install: `https://github.com/apps/${slug}/installations/new`,
  });
}

/**
 * Only the e2e server (E2E_FAKE_TEAM): the news GitHub would send for a repository of the house, run through the real
 * parser, so a chat room has cards to draw. `part` 1 is a merged PR and a deploy, 2 is a failed run, and `sample` is
 * the batch of the button in a chat room's settings, new on every press.
 */
async function githubFakeNews(c: Context<App>) {
  if (!c.env.E2E_FAKE_TEAM) throw fail(404, 'no_route');
  const { id, s } = await member(c);
  if (!(await space(c, id).ghHomeMay(s.uid))) throw fail(403, 'not_allowed');
  const input = v.safeParse(
    v.object({
      repo: v.pipe(v.string(), v.regex(/^[A-Za-z0-9._-]{1,100}\/[A-Za-z0-9._-]{1,100}$/)),
      part: v.picklist([1, 2, 'sample']),
    }),
    await c.req.json().catch(() => null),
  );
  if (!input.success) throw fail(400, 'bad_input');
  const { repo, part } = input.output;
  const repository = { full_name: repo, default_branch: 'main' };
  const sha = 'a1b2c3d'.padEnd(40, '0');
  const events: [string, unknown][] =
    part === 'sample'
      ? sampleNews(repository)
      : part === 1
        ? [
            [
              'pull_request',
              {
                repository,
                action: 'closed',
                pull_request: {
                  number: 312,
                  title:
                    'Merge the add-repository buttons into one way and fix the help text of the GitHub settings page',
                  merged: true,
                  user: { login: 'nonwat' },
                  base: { ref: 'main' },
                  changed_files: 6,
                  additions: 84,
                  deletions: 51,
                },
              },
            ],
            [
              'deployment_status',
              {
                repository,
                deployment_status: { state: 'success' },
                deployment: { id: 77, sha, ref: 'main', environment: 'production' },
              },
            ],
          ]
        : [
            [
              'workflow_run',
              {
                repository,
                action: 'completed',
                workflow_run: {
                  name: 'e2e (webkit)',
                  status: 'completed',
                  conclusion: 'failure',
                  head_sha: sha,
                  head_branch: 'feat/room-search',
                  pull_requests: [{ number: 315 }],
                },
              },
            ],
          ];
  const stamp = Date.now();
  for (const [i, [event, payload]] of events.entries()) {
    const hit = parseGithubEvent(event, payload);
    // the test server's GitHub link has installation 1 (team-connect-fake.ts)
    if (hit) await space(c, id).teamGithubHook('1', repo.toLowerCase(), `fake-${part}-${stamp}-${i}`, hit);
  }
  return c.json({ ok: true });
}

/** A push of three commits, a newly opened PR, a deploy and a failed run. Fresh numbers, so each is a new card. */
function sampleNews(repository: { full_name: string; default_branch: string }): [string, unknown][] {
  const hex = () => crypto.randomUUID().replaceAll('-', '').padEnd(40, '0').slice(0, 40);
  const [pushed, run] = [hex(), hex()];
  const number = 100 + (Date.now() % 900_000);
  const commits = ['add room search', 'show the room name in results', 'fix the search box on phones'];
  return [
    [
      'push',
      {
        repository,
        ref: 'refs/heads/main',
        after: pushed,
        sender: { login: 'mint' },
        head_commit: { message: commits[2] },
        commits: commits.map((message) => ({ message })),
      },
    ],
    [
      'pull_request',
      {
        repository,
        action: 'opened',
        pull_request: {
          number,
          title: 'Search rooms by name',
          user: { login: 'nonwat' },
          base: { ref: 'main' },
          changed_files: 4,
          additions: 120,
          deletions: 18,
        },
      },
    ],
    [
      'deployment_status',
      {
        repository,
        deployment_status: { state: 'success' },
        deployment: { id: Date.now(), sha: pushed, ref: 'main', environment: 'production' },
      },
    ],
    [
      'workflow_run',
      {
        repository,
        action: 'completed',
        workflow_run: {
          name: 'e2e (webkit)',
          status: 'completed',
          conclusion: 'failure',
          head_sha: run,
          head_branch: 'feat/room-search',
          pull_requests: [{ number }],
        },
      },
    ],
  ];
}

const back = 'ปิดแท็บนี้แล้วกลับไปที่พื้นที่ทีม';

// The page a successful sign-in ends on closes its own tab. The response carries its own policy, which allows
// this one script by hash: the hash below is of exactly this text.
const CLOSE_SCRIPT = 'window.close()';
const CLOSE_HASH = "'sha256-jqxtvDkBbRAl9Hpqv68WdNOieepg8tJSYu1xIy7zT34='";

/** The tab GitHub comes back to. Only fixed text goes in it. `done` closes it; a failure stays to be read. */
function githubPage(c: Context<App>, text: string, status: 200 | 400 | 403 | 503 = 200, done = false) {
  c.header(
    'Content-Security-Policy',
    `default-src 'none'; ${done ? `script-src ${CLOSE_HASH}; ` : ''}base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
  );
  return c.html(
    `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>GitHub</title></head><body><p>${text}</p><p><a href="/">กลับไปที่ตั้งวง</a></p>${done ? `<script>${CLOSE_SCRIPT}</script>` : ''}</body></html>`,
    status,
  );
}
async function githubCallback(c: Context<App>) {
  await limit(c, 'auth-callback');
  const code = c.req.query('code');
  const state = await readState(c, 'github', c.req.query('state'));
  // After installing the app GitHub comes back here without our state. Its installation_id is never read.
  if (!state)
    return githubPage(
      c,
      `ยังไม่ได้เชื่อม GitHub ${back} แล้วกด "เชื่อม GitHub" อีกครั้ง`,
      c.req.query('installation_id') ? 200 : 403,
    );
  if (!code || code.length > 2048) return githubPage(c, `ยกเลิกการเชื่อม GitHub แล้ว ${back}`, 400);
  const house = c.env.SPACE.get(c.env.SPACE.idFromName(state.h));
  // the house's own link (ADR 0040): only its owner, and the pick is made in the house settings
  const home = state.z === 'home';
  if (!(home ? await house.ghHomeMay(state.u) : await house.teamMayConnect(state.u, state.z, 'github')))
    return githubPage(c, `ไม่มีสิทธิ์เชื่อมห้องนี้ ${back}`, 403);
  let choices: Awaited<ReturnType<typeof githubRepositories>>;
  try {
    choices = await githubRepositories(c.env, code, githubCallbackUrl(c));
  } catch {
    return githubPage(c, `ติดต่อ GitHub ไม่สำเร็จ ${back} แล้วลองใหม่`, 503);
  }
  if (!choices.length) return githubPage(c, `ไม่พบคลังโค้ดที่ติดตั้งแอปและให้คุณ push ได้ ติดตั้งแอปในคลังที่คุณมีสิทธิ์ก่อน แล้ว${back}`);
  if (home) {
    if (!(await house.ghHomeStage(state.u, choices))) return githubPage(c, `ไม่มีสิทธิ์เชื่อมบ้านนี้ ${back}`, 403);
    return githubPage(c, 'เชื่อม GitHub แล้ว กลับไปที่แท็บบ้านเพื่อเลือก repo ได้เลย', 200, true);
  }
  if (!(await house.teamStageGithub(state.u, state.z, choices))) return githubPage(c, `ไม่มีสิทธิ์เชื่อมห้องนี้ ${back}`, 403);
  return githubPage(c, 'เชื่อม GitHub แล้ว กลับไปที่แท็บบ้านแล้วกด "เลือก repository" ได้เลย', 200, true);
}

const TrelloReturn = v.strictObject({
  state: v.pipe(v.string(), v.maxLength(1024)),
  token: v.pipe(v.string(), v.regex(/^[A-Za-z0-9]{32,256}$/)),
});
async function trelloReturn(c: Context<App>) {
  await limit(c, 'auth-callback');
  const input = v.safeParse(TrelloReturn, await c.req.json().catch(() => null));
  const state = input.success ? await readState(c, 'trello', input.output.state) : undefined;
  if (!input.success || !state) throw fail(403, 'expired');
  const house = c.env.SPACE.get(c.env.SPACE.idFromName(state.h));
  const result = await house.teamStageTrello(state.u, state.z, input.output.token);
  if ('error' in result) throw fail(result.status, result.error);
  return c.json(result);
}

/**
 * A provider sends every customer's webhooks from the same few addresses. So the signature is checked first and only a
 * delivery that fails it is charged to the address: what somebody else's repository sends never shuts out a real one.
 */
async function refuse(c: Context<App>, bucket: 'team-hook' | 'slack-shortcut'): Promise<never> {
  await limit(c, bucket);
  throw fail(403, 'not_allowed');
}

/** One webhook for the whole GitHub App: every room bound to this installation and repository re-reads. */
async function appHook(c: Context<App>) {
  const secret = c.env.TEAM_GITHUB_WEBHOOK_SECRET;
  if (!secret || secret.length < 16) throw fail(404, 'not_found');
  const body = await c.req.text();
  // GitHub pings and sends installation events too: acknowledge nothing we cannot verify, ignore the rest.
  const event = await verifyGithubDelivery(secret, c.req.raw.headers, body);
  if (!event) return refuse(c, 'team-hook');
  const houses = await directory(c.env).teamBoundHouses(event.installation, event.repo);
  await Promise.all(
    houses.map((h) =>
      c.env.SPACE.get(c.env.SPACE.idFromName(h)).teamGithubHook(event.installation, event.repo, event.id, event.feed),
    ),
  );
  return c.body(null, 204);
}

/** A second tab can replace the login cookie while the first still has a house socket.
 * The optional viewer is only a consistency check. Never use it for authorization. */
async function currentViewer(c: Context<App>) {
  const actor = await member(c);
  const expected = c.req.header('X-TW-Viewer');
  if (expected !== undefined && expected !== actor.s.uid) throw fail(409, 'account_changed');
  return actor;
}

async function serve(c: Context<App>) {
  const zone = zoneOf(c.req.param('zone'));
  const { id, s } = await currentViewer(c);
  const write = c.req.method === 'POST';
  await limit(c, write ? 'team-write' : 'team-read');
  const input = write ? v.safeParse(TeamRequestSchema, await c.req.json().catch(() => null)) : undefined;
  if (input && !input.success) throw fail(400, 'ข้อมูลไม่ครบหรือรูปแบบไม่ถูกต้อง');
  if (write) {
    const grant = c.get('grant');
    if (!grant || (await grantRevoked(c.env, s.uid, grant))) throw fail(403, 'expired');
  }
  const result = await space(c, id).team(s.uid, zone, input?.output);
  if ('error' in result) throw fail(result.status, result.error);
  return c.json(result.view);
}

export function teamRoutes(app: Hono<App>) {
  app.get('/api/houses/:id/team-executive', async (c) => {
    const { id, s } = await currentViewer(c);
    await limit(c, 'team-executive');
    return c.json(await space(c, id).teamExecutive(s.uid));
  });
  app.get('/api/houses/:id/my-work', async (c) => {
    const { id, s } = await currentViewer(c);
    await limit(c, 'my-work');
    c.header('Cache-Control', 'private, no-store');
    return c.json(await space(c, id).myWork(s.uid));
  });
  app.get('/api/houses/:id/team-overview', async (c) => {
    const { id, s } = await currentViewer(c);
    await limit(c, 'team-overview');
    return c.json(await space(c, id).teamOverview(s.uid));
  });
  app.post(TEAM_SHORTCUT, async (c) => {
    const item = await verifySlackShortcut(c.env.TEAM_INTEGRATIONS, c.req.raw.headers, await c.req.text());
    if (!item) return refuse(c, 'slack-shortcut');
    const ok = await space(c, item.house).teamShortcut(item.zone, item.id, item.url);
    return c.body(null, ok ? 200 : 403);
  });
  app.post('/api/houses/:id/team/:zone/availability', availabilityStart);
  app.get('/api/team/availability/shared', (c) => c.text('แชร์เวลาว่างแล้ว ปิดแท็บนี้แล้วกลับไปที่พื้นที่ทีม'));
  app.get('/api/team/availability/cancelled', (c) => c.text('ยังไม่ได้แชร์เวลาว่าง กลับไปที่พื้นที่ทีมแล้วโหลดใหม่เพื่อลองอีกครั้ง'));
  app.post('/api/houses/:id/team/:zone/connect', connect);
  app.post('/api/houses/:id/github/start', githubHomeStart);
  app.post('/api/houses/:id/github/fake-news', githubFakeNews);
  app.get(githubCallbackPath, githubCallback);
  app.post('/api/team/connect/trello', trelloReturn);
  app.post('/api/team/hooks/github-app', appHook);
  app.get(path, serve);
  app.post(path, serve);
  // Hono maps HEAD to GET. Trello checks callback reachability without a signed payload.
  app.get(hook, (c) => c.body(null, c.req.method === 'HEAD' && c.req.param('provider') === 'trello' ? 200 : 404));
  app.post(hook, async (c) => {
    const event = await verifyTeamHook(c.env.TEAM_INTEGRATIONS, c.req.url, c.req.raw.headers, await c.req.text());
    if (!event) return refuse(c, 'team-hook');
    await space(c, event.house).teamEvent(event.zone, event.provider, event.id, event.feed);
    return c.body(null, 204);
  });
}
