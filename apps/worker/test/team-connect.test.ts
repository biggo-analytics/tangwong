import { env, runInDurableObject } from 'cloudflare:test';
import { DEFAULT_LOOK } from '@tangwong/protocol';
import { afterEach, expect, it, vi } from 'vitest';
import { issueSession, SESSION_COOKIE } from '../src/auth';
import app from '../src/index';
import { migrateHouse } from '../src/space-schema';
import {
  describeConnections,
  githubBindings,
  githubRepositories,
  hookZones,
  open,
  seal,
  stageGithub,
  stageTrello,
  stillGranted,
  teamConfiguration,
  teamConnect,
} from '../src/team-connect';
import { type TeamHost, teamRequest } from '../src/team-service';
import { forgetProjects, readProject, saveProject } from '../src/team-store';

const house = 'abcdefgh12';
const zone = 'meet';
const owner = `u${'1'.repeat(20)}`;
const admin = `u${'2'.repeat(20)}`;
const member = `u${'3'.repeat(20)}`;
const board = 'a'.repeat(24);
const repo = 'Sample-Org/sample-repo';
const trelloToken = 'T'.repeat(64);
const b64 = (bytes: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(bytes)));

async function settings(extra: Partial<Env> = {}) {
  const pair = (await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  return {
    TEAM_GITHUB_APP_ID: '42',
    TEAM_GITHUB_PRIVATE_KEY: b64((await crypto.subtle.exportKey('pkcs8', pair.privateKey)) as ArrayBuffer),
    TEAM_GITHUB_CLIENT_SECRET: crypto.randomUUID(),
    TEAM_TRELLO_KEY: 'trello-app-key',
    TEAM_TOKEN_KEY: b64(crypto.getRandomValues(new Uint8Array(32))),
    ...extra,
  } as Env;
}

/** GitHub and Trello doubles. `granted` is what the installation still allows. */
function providers() {
  const state = { granted: 200, calls: [] as string[] };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = new URL(String(input));
    state.calls.push(url.pathname);
    if (url.pathname === '/app') return Response.json({ client_id: 'client', slug: 'tangwong' });
    if (url.pathname === '/login/oauth/access_token') return Response.json({ access_token: 'user-token' });
    if (url.pathname === '/user/installations')
      return Response.json({
        installations: [
          { id: 7, app_id: 42 },
          { id: 8, app_id: 99 },
        ],
      });
    if (url.pathname === '/user/installations/7/repositories')
      return Response.json({
        total_count: 2,
        repositories: [
          { full_name: repo, permissions: { push: true } },
          { full_name: 'Sample-Org/read-only', permissions: { push: false } },
        ],
      });
    if (url.pathname === '/app/installations/7/access_tokens')
      return Response.json({ token: 'installation', repositories: [{ full_name: repo }] }, { status: state.granted });
    if (url.pathname === '/1/members/me/boards') return Response.json([{ id: board, name: 'บอร์ด' }]);
    throw new Error(`unexpected request ${url.pathname}`);
  });
  return state;
}
afterEach(() => {
  vi.restoreAllMocks();
});

type Fixture = { host: TeamHost; sql: SqlStorage; changed: (members: string[]) => void };
function withRoom(run: (f: Fixture) => Promise<void>) {
  const stub = env.SPACE.get(env.SPACE.idFromName(crypto.randomUUID()));
  return runInDurableObject(stub, async (_, state) => {
    const sql = state.storage.sql;
    migrateHouse(state.storage);
    for (const uid of [owner, admin, member])
      sql.exec("INSERT INTO members(uid,name,role,look,joined) VALUES (?,?,'member','{}',1)", uid, uid.slice(-2));
    saveProject(sql, zone, {
      ...readProject(sql, zone),
      enabled: ['github', 'trello'],
      access: [
        { uid: admin, admin: true },
        { uid: member, admin: false },
      ],
    });
    const host: TeamHost = {
      sql,
      transaction: (fn) => state.storage.transactionSync(fn),
      scope: (z) => (z === zone ? { owner, house, route: 'test' } : undefined),
      todos: () => [],
      changed: () => {},
      schedule: () => {},
    };
    await run({ host, sql, changed: vi.fn<(members: string[]) => void>() });
  });
}
const rows = (sql: SqlStorage, table: string) => sql.exec(`SELECT * FROM ${table}`).toArray();

it('seals a token to one room and never stores it in the clear', async () => {
  const config = await settings();
  const sealed = await seal(config, 'house/meet', trelloToken);
  expect(sealed).not.toContain(trelloToken);
  expect(await open(config, 'house/meet', sealed)).toBe(trelloToken);
  await expect(open(config, 'house/rm2', sealed)).rejects.toThrow();
  await expect(open(await settings(), 'house/meet', sealed)).rejects.toThrow();
  await expect(seal({ ...config, TEAM_TOKEN_KEY: 'c2hvcnQ=' }, 'x', 'y')).rejects.toThrow('32 bytes');
});

it('offers only repositories the signed-in person can push to and re-checks the pick', async () => {
  const config = await settings();
  const github = providers();
  const choices = await githubRepositories(config, 'code', 'https://tangwong.test/callback');
  expect(choices).toEqual([{ id: repo, label: repo, installation: '7' }]);
  expect(github.calls).not.toContain('/user/installations/8/repositories');
  await withRoom(async ({ host, sql, changed }) => {
    expect(stageGithub(host, zone, member, choices)).toBe(false);
    expect(stageGithub(host, zone, admin, choices)).toBe(true);
    const connect = (uid: string, input: Parameters<typeof teamConnect>[4]) =>
      teamConnect(config, host, zone, uid, input, changed);
    for (const op of ['choices', 'disconnect'] as const)
      expect(await connect(member, { op, provider: 'github' })).toMatchObject({ status: 403 });
    expect(await connect(admin, { op: 'choices', provider: 'github' })).toEqual({
      ok: true,
      choices: [{ id: repo, label: repo }],
    });
    // Another admin cannot use what this one signed in for.
    expect(await connect(owner, { op: 'choices', provider: 'github' })).toMatchObject({ status: 409 });
    expect(await connect(admin, { op: 'pick', provider: 'github', choice: 'other/repo' })).toMatchObject({
      status: 400,
    });
    github.granted = 422;
    expect(await connect(admin, { op: 'pick', provider: 'github', choice: repo })).toMatchObject({ status: 503 });
    expect(rows(sql, 'team_connections')).toEqual([]);
    github.granted = 200;
    expect(await connect(admin, { op: 'pick', provider: 'github', choice: repo })).toEqual({ ok: true });
    expect(rows(sql, 'team_pending')).toEqual([]);
    expect(readProject(sql, zone).audit[0]).toMatchObject({ uid: admin, kind: 'connectGithub' });
    expect(changed).toHaveBeenCalledTimes(1);
    expect(githubBindings(sql)).toEqual([{ installation: '7', repo }]);
    expect(await teamConfiguration(config, sql, house)).toMatchObject([
      { house, zone, github: { repo, installation: '7', clientId: '42' } },
    ]);
    expect(hookZones(config, sql, house, '7', repo.toLowerCase())).toEqual([zone]);
    expect(hookZones(config, sql, house, '8', repo.toLowerCase())).toEqual([]);

    // The operator's route wins, keeps its other providers and cannot be replaced from the app.
    const operator = JSON.stringify([
      {
        house,
        zone,
        github: { repo: 'ops/repo', clientId: 'ops', installation: '1', privateKey: 'X'.repeat(256) },
      },
    ]);
    const withOperator = { ...config, TEAM_INTEGRATIONS: operator };
    expect((await teamConfiguration(withOperator, sql, house))[0]!.github!.repo).toBe('ops/repo');
    expect(hookZones(withOperator, sql, house, '7', repo.toLowerCase())).toEqual([]);
    expect(
      await teamConnect(withOperator, host, zone, admin, { op: 'choices', provider: 'github' }, changed),
    ).toMatchObject({ status: 409 });
    const reply = await teamRequest(host, zone, admin);
    if (!('view' in reply)) throw new Error('no view');
    expect(describeConnections(withOperator, sql, house, reply.view).connections).toEqual({
      github: { source: 'operator' },
    });
    const mine = describeConnections(config, sql, house, reply.view);
    expect(mine.connections!.github).toMatchObject({ source: 'room', label: repo, uid: admin });
    expect(JSON.stringify(mine)).not.toContain('installation');
    const hidden = await teamRequest(host, zone, member);
    if (!('view' in hidden)) throw new Error('no view');
    expect(describeConnections(config, sql, house, hidden.view)).not.toHaveProperty('connections');

    // An outage keeps the connection, a withdrawn repository ends it.
    github.granted = 500;
    expect(await stillGranted(config, sql, house, zone)).toBe(true);
    github.granted = 404;
    expect(await stillGranted(config, sql, house, zone)).toBe(false);
    expect(await teamConfiguration(config, sql, house)).toEqual([]);
    expect(githubBindings(sql)).toEqual([]);
    expect(describeConnections(config, sql, house, reply.view).connections!.github).toMatchObject({ lost: true });
    expect(await connect(admin, { op: 'disconnect', provider: 'github' })).toEqual({ ok: true });
    expect(rows(sql, 'team_connections')).toEqual([]);
  });
});

it('keeps a Trello token sealed and deletes it on disconnect and on forget-me', async () => {
  const config = await settings();
  providers();
  await withRoom(async ({ host, sql, changed }) => {
    expect(await stageTrello(config, host, zone, member, trelloToken)).toMatchObject({ status: 403 });
    const connect = async () => {
      expect(await stageTrello(config, host, zone, admin, trelloToken)).toEqual({ ok: true });
      expect(JSON.stringify(rows(sql, 'team_pending'))).not.toContain(trelloToken);
      expect(
        await teamConnect(config, host, zone, admin, { op: 'pick', provider: 'trello', choice: board }, changed),
      ).toEqual({ ok: true });
      expect(JSON.stringify(rows(sql, 'team_connections'))).not.toContain(trelloToken);
    };
    await connect();
    expect((await teamConfiguration(config, sql, house))[0]!.trello).toEqual({
      board,
      key: 'trello-app-key',
      token: trelloToken,
    });
    // A rotated key closes the connection instead of failing the room.
    expect(await teamConfiguration(await settings(), sql, house)).toEqual([]);
    await teamConnect(config, host, zone, owner, { op: 'disconnect', provider: 'trello' }, changed);
    expect(rows(sql, 'team_connections')).toEqual([]);
    await connect();
    forgetProjects(sql, member, true);
    expect(rows(sql, 'team_connections')).toHaveLength(1);
    forgetProjects(sql, admin, true);
    expect(rows(sql, 'team_connections')).toMatchObject([{ uid: '', target: '', token: null, installation: null }]);
    expect(await teamConfiguration(config, sql, house)).toEqual([]);
  });
});

it.each([
  ['a demotion', 'member', 'role'],
  ['removal from the team', 'remove', 'role'],
  ['leaving or being removed from the house', null, 'left'],
] as const)('drops the connections a person made on %s', async (_, role, reason) => {
  const config = await settings();
  providers();
  await withRoom(async ({ host, sql, changed }) => {
    const connectionsChanged = vi.fn<() => void>();
    host.connectionsChanged = connectionsChanged;
    await stageTrello(config, host, zone, admin, trelloToken);
    await teamConnect(config, host, zone, admin, { op: 'pick', provider: 'trello', choice: board }, changed);
    // Someone else's change leaves it alone.
    forgetProjects(sql, member, false);
    expect(await teamConfiguration(config, sql, house)).toHaveLength(1);
    if (role) {
      const revision = readProject(sql, zone).revision;
      await teamRequest(host, zone, owner, { revision, action: { kind: 'access', uid: admin, role } });
      expect(connectionsChanged).toHaveBeenCalledOnce();
    } else forgetProjects(sql, admin, false);

    expect(await teamConfiguration(config, sql, house)).toEqual([]);
    expect(rows(sql, 'team_connections')).toMatchObject([{ uid: '', target: '', token: null }]);
    expect(rows(sql, 'team_pending')).toEqual([]);
    expect(readProject(sql, zone).audit).toContainEqual(expect.objectContaining({ uid: admin, kind: 'dropTrello' }));
    const reply = await teamRequest(host, zone, owner);
    if (!('view' in reply)) throw new Error('no view');
    expect(describeConnections(config, sql, house, reply.view).connections!.trello).toMatchObject({
      source: 'dropped',
      reason,
    });
    // An admin can dismiss the notice, or connect again over it.
    await teamConnect(config, host, zone, owner, { op: 'disconnect', provider: 'trello' }, changed);
    expect(rows(sql, 'team_connections')).toEqual([]);
  });
});

it('drops the connection when the house removes the person', async () => {
  const stub = env.SPACE.get(env.SPACE.idFromName(crypto.randomUUID()));
  await runInDurableObject(stub, async (instance, state) => {
    const sql = state.storage.sql;
    migrateHouse(state.storage);
    sql.exec("INSERT INTO members(uid,name,role,look,joined) VALUES (?,'o','owner','{}',1)", owner);
    sql.exec("INSERT INTO members(uid,name,role,look,joined) VALUES (?,'a','member','{}',1)", admin);
    saveProject(sql, zone, { ...readProject(sql, zone), access: [{ uid: admin, admin: true }] });
    sql.exec(
      "INSERT INTO team_connections(zone,provider,uid,target,label,token,at) VALUES (?,'trello',?,?,'b','sealed',1)",
      zone,
      admin,
      board,
    );
    expect(await instance.remove(owner, admin, true)).toEqual({ ok: true });
    expect(rows(sql, 'team_connections')).toMatchObject([{ uid: '', token: null, label: 'left', lost: 2 }]);
  });
});

it('binds the provider return to the signed-in admin and verifies the app webhook', async () => {
  const origin = 'https://tangwong.test';
  const secret = crypto.randomUUID();
  const hookSecret = crypto.randomUUID();
  const stub = {
    access: vi.fn(async () => ({ ok: true })),
    teamMayConnect: vi.fn(async () => true),
    teamStageGithub: vi.fn(async () => true),
    teamStageTrello: vi.fn(async () => ({ ok: true })),
    teamGithubHook: vi.fn(async () => {}),
  };
  const bound = vi.fn(async () => [house]);
  const config = await settings({
    SESSION_SECRET: secret,
    ALLOWED_ORIGINS: '',
    TEAM_GITHUB_WEBHOOK_SECRET: hookSecret,
    ACCOUNTS: { idFromName: (id: string) => id, get: () => ({ revoked: async () => false }) },
    SPACE: { idFromName: (id: string) => id, get: () => stub },
    DIRECTORY: { idFromName: (id: string) => id, get: () => ({ teamBoundHouses: bound }) },
    LIMITER: { limit: async () => ({ success: true }) },
  } as unknown as Partial<Env>);
  providers();
  const session = async (uid: string) =>
    `${SESSION_COOKIE}=${await issueSession(secret, { uid, name: 'ทดสอบ', look: DEFAULT_LOOK })}`;
  const cookie = await session(admin);
  const send = (path: string, init: RequestInit = {}, as = cookie) =>
    app.fetch(
      new Request(origin + path, {
        ...init,
        headers: { 'Content-Type': 'application/json', Origin: origin, Cookie: as, ...init.headers },
      }),
      config,
    );
  const start = async (provider: string) => {
    const res = await send(`/api/houses/${house}/team/rm2/connect`, {
      method: 'POST',
      body: JSON.stringify({ op: 'start', provider }),
    });
    expect(res.status).toBe(200);
    return new URL(((await res.json()) as { url: string }).url);
  };
  const state = (await start('github')).searchParams.get('state')!;
  const callback = `/api/team/connect/github/callback?code=abc&state=${state}`;
  expect((await send(callback, {}, await session(member))).status).toBe(403);
  expect((await send(`${callback}x`)).status).toBe(403);
  expect(stub.teamStageGithub).not.toHaveBeenCalled();
  const done = await send(callback);
  expect(done.status).toBe(200);
  // the tab closes itself: its own policy allows exactly the script on the page, by hash
  const page = await done.text();
  const open = page.indexOf('<script>') + '<script>'.length;
  const script = page.slice(open, page.indexOf('</script>', open));
  expect(script).toBe('window.close()');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(script));
  const csp = done.headers.get('Content-Security-Policy')!;
  expect(csp).toContain(`script-src 'sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}';`);
  expect(csp).toContain("default-src 'none'");
  expect(page).toContain('เชื่อม GitHub แล้ว');
  expect(page).toContain('<a href="/">');
  // a failure stays open to be read, with no script
  const refused = await send(`${callback}x`);
  expect(await refused.text()).not.toContain('<script');
  expect(refused.headers.get('Content-Security-Policy')).not.toContain('script-src');
  expect(stub.teamStageGithub).toHaveBeenCalledWith(admin, 'rm2', [{ id: repo, label: repo, installation: '7' }]);
  // A redirect that only carries an installation id connects nothing.
  expect((await send('/api/team/connect/github/callback?installation_id=1')).status).toBe(200);
  expect(stub.teamStageGithub).toHaveBeenCalledTimes(1);

  const trello = await start('trello');
  const back = new URL(trello.searchParams.get('return_url')!);
  const give = (value: string) =>
    send('/api/team/connect/trello', {
      method: 'POST',
      body: JSON.stringify({ state: value, token: trelloToken }),
    });
  // A GitHub state cannot finish a Trello connection.
  expect((await give(state)).status).toBe(403);
  expect((await give(back.searchParams.get('state')!)).status).toBe(200);
  expect(stub.teamStageTrello).toHaveBeenCalledWith(admin, 'rm2', trelloToken);

  const body = JSON.stringify({
    repository: { full_name: repo },
    installation: { id: 7 },
    ref: 'refs/heads/main',
    after: 'a'.repeat(40),
  });
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(hookSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)));
  const signature = `sha256=${Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('')}`;
  const deliver = (sig: string) =>
    send('/api/team/hooks/github-app', {
      method: 'POST',
      body,
      headers: { 'x-hub-signature-256': sig, 'x-github-event': 'push' },
    });
  expect((await deliver(`sha256=${'0'.repeat(64)}`)).status).toBe(403);
  expect(bound).not.toHaveBeenCalled();
  expect((await deliver(signature)).status).toBe(204);
  expect(bound).toHaveBeenCalledWith('7', repo.toLowerCase());
  expect(stub.teamGithubHook).toHaveBeenCalledWith(
    '7',
    repo.toLowerCase(),
    expect.any(String),
    expect.objectContaining({ card: expect.objectContaining({ kind: 'push' }), branch: 'main' }),
  );
});
