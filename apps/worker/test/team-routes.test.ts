import { DEFAULT_LOOK } from '@tangwong/protocol';
import { afterEach, expect, it, vi } from 'vitest';
import { issueSession, SESSION_COOKIE } from '../src/auth';
import app from '../src/index';
import { googleSlots, teamSlots } from '../src/team-availability';

const origin = 'https://tangwong.test';
const house = 'abcdefgh12';
const zone = 'rm2';
const uid = `u${'a'.repeat(20)}`;
const team = `/api/houses/${house}/team`;
const room = `${team}/${zone}`;
const executive = `${team}-executive`;
const overview = `${team}-overview`;
const availability = `${room}/availability`;
const hook = `/api/team/hooks/trello/${house}/${zone}`;
const shortcut = '/api/team/slack/shortcut';
const board = 'b'.repeat(24);
const channel = 'CTEST1234';
const teamId = 'TTEST1234';
const form = 'application/x-www-form-urlencoded';
const utf8 = new TextEncoder();
const monday = Date.parse('2026-01-05T02:00:00Z');
const minute = 60_000;
const now = monday + 5 * minute;
const busy = { start: '2026-01-05T10:10:00+07:00', end: '2026-01-05T10:45:00+07:00' };
const calendar = (ranges: unknown[]) => Response.json({ calendars: { primary: { busy: ranges } } });
afterEach(() => {
  vi.restoreAllMocks();
});

// Real Hono routing, signed cookies, OAuth flow and body limits. Only DO RPC and provider HTTP are doubles.
async function setup() {
  vi.spyOn(Date, 'now').mockReturnValue(now);
  const secret = crypto.randomUUID();
  const signature = crypto.randomUUID();
  const revoked = vi.fn(async () => false);
  const limit = vi.fn(async () => ({ success: true }));
  const stub = {
    access: vi.fn(async (): Promise<{ ok: boolean; code?: string }> => ({ ok: true })),
    team: vi.fn(async (): Promise<object> => ({ view: { name: 'ทีม' } })),
    teamExecutive: vi.fn(async () => []),
    teamOverview: vi.fn(async () => []),
    myWork: vi.fn(async () => ({ cards: [], projects: [], truncated: false })),
    teamEvent: vi.fn(async () => {}),
    teamShortcut: vi.fn(async () => true),
    availability: vi.fn(async (_uid: string, _zone: string, _revision: number, _slots?: number[]) => true),
  };
  const env = {
    SESSION_SECRET: secret,
    ALLOWED_ORIGINS: '',
    GOOGLE_CLIENT_ID: 'test',
    GOOGLE_CLIENT_SECRET: crypto.randomUUID(),
    ACCOUNTS: { idFromName: (id: string) => id, get: () => ({ revoked }) },
    SPACE: {
      idFromName: (id: string) => id,
      get: (id: string) => {
        expect(id).toBe(house);
        return stub;
      },
    },
    LIMITER: { limit },
    TEAM_INTEGRATIONS: JSON.stringify([
      {
        house,
        zone,
        trello: { board, key: crypto.randomUUID(), token: crypto.randomUUID(), webhookSecret: signature },
        slack: { channel, teamId, token: `xoxb-${crypto.randomUUID()}`, signingSecret: signature },
      },
    ]),
  } as unknown as Env;
  const cookie = `${SESSION_COOKIE}=${await issueSession(secret, { uid, name: 'ทดสอบ', look: DEFAULT_LOOK })}`;
  const send = (path: string, method = 'GET', body?: string, headers: Record<string, string> = {}) =>
    app.fetch(
      new Request(origin + path, {
        method,
        body,
        headers: { 'Content-Type': 'application/json', Cookie: cookie, ...headers },
      }),
      env,
    );
  const post = (path: string, value: unknown, headers?: Record<string, string>) =>
    send(path, 'POST', JSON.stringify(value), headers);
  const start = async () => {
    const response = await post(availability, { revision: 4 });
    expect(response.status).toBe(200);
    const params = new URL(((await response.json()) as { url: string }).url).searchParams;
    const flow = response.headers.get('Set-Cookie')!.split(';')[0]!;
    const finish = async (state = params.get('state'), session = cookie) => {
      const result = await send(`/api/auth/google/callback?code=test&state=${state}`, 'GET', undefined, {
        Cookie: `${flow}; ${session}`,
      });
      expect(result.status).toBe(302);
      expect(result.headers.get('Set-Cookie')).toContain('Max-Age=0');
      return result.headers.get('Location');
    };
    return { params, finish };
  };
  const mac = async (hash: string, text: string) => {
    const key = await crypto.subtle.importKey('raw', utf8.encode(signature), { name: 'HMAC', hash }, false, ['sign']);
    return new Uint8Array(await crypto.subtle.sign('HMAC', key, utf8.encode(text)));
  };
  return { send, post, stub, revoked, limit, start, mac, env };
}

it('requires a valid session and current house membership, then forwards only verified identity', async () => {
  const { send, post, stub, revoked, limit } = await setup();
  for (const path of [room, overview, executive])
    expect((await send(path, 'GET', undefined, { Cookie: '' })).status).toBe(401);
  expect((await post(availability, { revision: 0 }, { Cookie: '' })).status).toBe(401);
  revoked.mockResolvedValueOnce(true);
  expect((await send(room)).status).toBe(401);
  expect(stub.access).not.toHaveBeenCalled();
  stub.access.mockResolvedValueOnce({ ok: false, code: 'not_allowed' });
  expect((await send(overview)).status).toBe(403);
  expect(stub.teamOverview).not.toHaveBeenCalled();
  const result = await send(room, 'GET', undefined, { 'x-tw-uid': 'other' });
  expect(result.headers.get('cache-control')).toBe('no-store');
  expect(await result.json()).toEqual({ name: 'ทีม' });
  expect(stub.team).toHaveBeenCalledWith(uid, zone, undefined);
  expect(await (await send(overview)).json()).toEqual([]);
  expect(stub.teamOverview).toHaveBeenCalledWith(uid);
  stub.access.mockResolvedValueOnce({ ok: false, code: 'not_allowed' });
  expect((await send(executive)).status).toBe(403);
  expect(stub.teamExecutive).not.toHaveBeenCalled();
  const summary = await send(executive, 'GET', undefined, { 'x-tw-uid': 'other' });
  expect(summary.headers.get('cache-control')).toBe('no-store');
  expect(await summary.json()).toEqual([]);
  expect(stub.teamExecutive).toHaveBeenCalledWith(uid);
  const request = { revision: 4, action: { kind: 'provider', action: { op: 'githubSync' } } };
  expect((await post(room, request)).status).toBe(200);
  expect(stub.team).toHaveBeenCalledWith(uid, zone, request);
  expect(limit).toHaveBeenCalledWith({ key: `team-write:${uid}` });
  revoked.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  stub.team.mockClear();
  expect((await post(room, request)).status).toBe(403);
  expect(stub.team).not.toHaveBeenCalled();
  stub.team.mockResolvedValueOnce({ status: 409, error: 'changed' });
  expect((await post(room, request)).status).toBe(409);
});

it('never loads private assignments or changes a room under a different tab’s login', async () => {
  const { send, post, stub } = await setup();
  const inbox = `/api/houses/${house}/my-work`;
  const stale = { 'X-TW-Viewer': 'old-user' };
  for (const path of [inbox, overview, executive, room]) {
    const result = await send(path, 'GET', undefined, stale);
    expect(result.status).toBe(409);
    expect(await result.json()).toMatchObject({ error: 'account_changed' });
  }
  expect((await post(room, { revision: 1 }, stale)).status).toBe(409);
  for (const operation of [stub.team, stub.teamOverview, stub.teamExecutive, stub.myWork])
    expect(operation).not.toHaveBeenCalled();
  const result = await send(inbox, 'GET', undefined, { 'X-TW-Viewer': uid });
  expect(result.status).toBe(200);
  expect(result.headers.get('Cache-Control')).toContain('no-store');
  expect(stub.myWork).toHaveBeenCalledWith(uid);
  expect((await send(inbox, 'GET', undefined, { Cookie: '' })).status).toBe(401);
});

it('blocks bad zones, malformed and oversized writes, cross-origin requests and throttled users before RPC', async () => {
  const { send, post, stub, limit } = await setup();
  for (const zone of ['rm0', 'rm9999999999999999', 'other']) expect((await send(`${team}/${zone}`)).status).toBe(404);
  expect(
    (await post(room, { revision: 1, action: { kind: 'provider', action: { op: 'githubSync', url: 'bad' } } })).status,
  ).toBe(400);
  expect((await send(room, 'POST', '{')).status).toBe(400);
  expect((await post(room, 'a'.repeat(8193))).status).toBe(413);
  expect((await post(room, {}, { Origin: 'https://example.invalid' })).status).toBe(403);
  limit.mockResolvedValueOnce({ success: false });
  expect((await send(room)).status).toBe(429);
  expect(stub.team).not.toHaveBeenCalled();
});

it('accepts only Trello HEAD and routes a signed, size-limited board event without a browser session', async () => {
  const { send, stub, mac, revoked } = await setup();
  expect((await send(hook, 'HEAD')).status).toBe(200);
  expect((await send(hook)).status).toBe(404);
  expect((await send(hook.replace('trello', 'github'), 'HEAD')).status).toBe(404);
  const id = 'c'.repeat(24);
  const data = JSON.stringify({ model: { id: board }, action: { id }, extra: 'x'.repeat(8500) });
  const signature = btoa(String.fromCharCode(...(await mac('SHA-1', data + origin + hook))));
  expect((await send(hook, 'POST', data)).status).toBe(403);
  expect((await send(hook, 'POST', 'x'.repeat(65537))).status).toBe(413);
  expect((await send(hook, 'POST', data, { 'x-trello-webhook': signature, Cookie: '' })).status).toBe(204);
  expect(stub.teamEvent).toHaveBeenCalledExactlyOnceWith(zone, 'trello', id, undefined);
  expect(revoked).not.toHaveBeenCalled();
});

it('charges the address of a provider only for what is not signed, so forged webhooks never hold up a real one', async () => {
  const { send, stub, mac, limit, env } = await setup();
  // somebody else's repository or board used up what the shared address of the provider may send
  limit.mockResolvedValue({ success: false });
  const data = JSON.stringify({ model: { id: board }, action: { id: 'd'.repeat(24) } });
  const signature = btoa(String.fromCharCode(...(await mac('SHA-1', data + origin + hook))));
  expect((await send(hook, 'POST', data)).status).toBe(429);
  expect((await send(hook, 'POST', data, { 'x-trello-webhook': signature })).status).toBe(204);
  expect(stub.teamEvent).toHaveBeenCalledTimes(1);

  const secret = crypto.randomUUID();
  const github = vi.fn(async () => {});
  const app2 = {
    ...env,
    TEAM_GITHUB_WEBHOOK_SECRET: secret,
    DIRECTORY: { idFromName: (id: string) => id, get: () => ({ teamBoundHouses: async () => [house] }) },
    SPACE: { idFromName: (id: string) => id, get: () => ({ teamGithubHook: github }) },
  } as unknown as Env;
  const body = JSON.stringify({ repository: { full_name: 'a/b' }, installation: { id: 7 }, ref: 'refs/heads/main' });
  const key = await crypto.subtle.importKey('raw', utf8.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, utf8.encode(body)));
  const deliver = async (signed: Uint8Array) => {
    const hex = Array.from(signed, (x) => x.toString(16).padStart(2, '0')).join('');
    const headers = {
      'Content-Type': 'application/json',
      'x-github-event': 'push',
      'x-hub-signature-256': `sha256=${hex}`,
    };
    const request = new Request(`${origin}/api/team/hooks/github-app`, { method: 'POST', body, headers });
    return (await app.fetch(request, app2)).status;
  };
  expect(await deliver(new Uint8Array(32))).toBe(429);
  expect(github).not.toHaveBeenCalled();
  expect(await deliver(digest)).toBe(204);
  expect(github).toHaveBeenCalledTimes(1);
});

it('stages only the Slack permalink from an authorized form, respects disabled rooms and ignores browser credentials', async () => {
  const { send, stub, mac, revoked } = await setup();
  const payload = {
    type: 'message_action',
    callback_id: 'tangwong_team_task',
    team: { id: teamId, domain: 'test-team' },
    channel: { id: channel },
    message: { type: 'message', ts: '1700000000.000100', text: 'private' },
  };
  const data = new URLSearchParams({ payload: JSON.stringify(payload) }).toString();
  const ts = String(now / 1000);
  const digest = await mac('SHA-256', `v0:${ts}:${data}`);
  const headers = {
    'Content-Type': form,
    'x-slack-request-timestamp': ts,
    'x-slack-signature': `v0=${Array.from(digest, (x) => x.toString(16).padStart(2, '0')).join('')}`,
  };
  expect((await send(shortcut, 'POST', data)).status).toBe(400);
  expect((await send(shortcut, 'POST', data, { 'Content-Type': form })).status).toBe(403);
  expect((await send(shortcut, 'POST', data, headers)).status).toBe(200);
  expect(stub.teamShortcut).toHaveBeenCalledExactlyOnceWith(
    zone,
    expect.stringMatching(/^[a-f0-9]{64}$/),
    `https://test-team.slack.com/archives/${channel}/p1700000000000100`,
  );
  stub.teamShortcut.mockResolvedValueOnce(false);
  expect((await send(shortcut, 'POST', data, headers)).status).toBe(403);
  expect(revoked).not.toHaveBeenCalled();
});

it('requests FreeBusy for one calendar and shares only future 30-minute Thai weekday openings after authorization', async () => {
  const { start, stub, send } = await setup();
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ access_token: 'temporary' }))
    .mockResolvedValueOnce(calendar([busy]));
  const { params, finish } = await start();
  expect(params.get('scope')).toBe('https://www.googleapis.com/auth/calendar.freebusy');
  expect(params.get('code_challenge_method')).toBe('S256');
  expect(params.has('access_type')).toBe(false);
  expect(await finish()).toBe('/api/team/availability/shared');
  expect(fetch).toHaveBeenCalledTimes(2);
  const [url, init] = fetch.mock.calls[1]!;
  expect(url).toBe('https://www.googleapis.com/calendar/v3/freeBusy');
  expect(init?.redirect).toBe('manual');
  expect(JSON.parse(String(init?.body))).toEqual({
    timeMin: '2026-01-05T02:00:00.000Z',
    timeMax: '2026-01-12T02:00:00.000Z',
    items: [{ id: 'primary' }],
  });
  const slots = stub.availability.mock.calls[2]?.[3];
  expect(slots).toHaveLength(77);
  expect(slots?.slice(0, 2)).toEqual([monday + 30 * minute, monday + 120 * minute]);
  expect(slots?.at(-1)).toBe(Date.parse('2026-01-09T16:30:00+07:00'));
  expect(stub.availability.mock.calls).toEqual([
    [uid, zone, 4],
    [uid, zone, 4],
    [uid, zone, 4, slots],
  ]);
  expect(await (await send('/api/team/availability/shared')).text()).toContain('แชร์เวลาว่างแล้ว');
  expect(await (await send('/api/team/availability/cancelled')).text()).toContain('ยังไม่ได้แชร์');
});

it('rejects stale consent, lost membership and malformed calendar responses without exposing busy data', async () => {
  const { start, stub, post, env } = await setup();
  const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
  const cancel = '/api/team/availability/cancelled';
  expect((await post(availability, { revision: -1 })).status).toBe(400);
  expect((await post(availability.replace(zone, 'no'), { revision: 4 })).status).toBe(403);
  stub.availability.mockResolvedValueOnce(false);
  expect((await post(availability, { revision: 4 })).status).toBe(403);
  const { finish } = await start();
  expect(await finish('wrong')).toBe(cancel);
  expect(await finish(undefined, '')).toContain('login=expired');
  stub.availability.mockResolvedValueOnce(false);
  expect(await finish()).toBe(cancel);
  expect(fetch).not.toHaveBeenCalled();
  expect(await finish()).toBe(cancel);
  fetch.mockResolvedValueOnce(Response.json({}));
  expect(await finish()).toBe(cancel);
  for (const response of [
    calendar([{ ...busy, end: busy.start }]),
    Response.json({ calendars: { primary: { busy: [], errors: [{}] } } }),
  ]) {
    fetch.mockResolvedValueOnce(Response.json({ access_token: 'temporary' })).mockResolvedValueOnce(response);
    expect(await finish()).toBe(cancel);
  }
  expect(stub.availability.mock.calls.every((c) => !c[3])).toBe(true);
  fetch.mockResolvedValueOnce(Response.json({ access_token: 'temporary' })).mockResolvedValueOnce(calendar([]));
  stub.availability.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  expect(await finish()).toBe(cancel);
  env.GOOGLE_CLIENT_ID = '';
  expect((await post(availability, { revision: 4 })).status).toBe(404);
});

it('does not infer availability from provider errors and shows only common upcoming times', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(null, { status: 403 }));
  expect(await googleSlots('test', now)).toBeNull();
  const times = Array.from({ length: 20 }, (_, i) => now + i * minute);
  const rows = [{ uid, slots: JSON.stringify(times), expiry: now + minute }];
  const exec = vi.fn(() => ({ toArray: () => rows }));
  const sql = { exec } as unknown as SqlStorage;
  expect(teamSlots(sql, zone, uid, now)).toEqual({ sharedUntil: now + minute, count: 1, common: [] });
  rows.push({ uid: 'other', slots: JSON.stringify(times.slice(2)), expiry: now + minute });
  expect(teamSlots(sql, zone, uid, now).common).toEqual(times.slice(2, 14));
  expect(exec).toHaveBeenCalledWith(expect.stringContaining('expiry>?'), zone, now);
});

it('drops a pending FreeBusy result when the consenting session is revoked mid-request', async () => {
  const { start, stub, revoked } = await setup();
  vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ access_token: 'temporary' }))
    .mockImplementationOnce(async () => {
      revoked.mockResolvedValue(true);
      return calendar([busy]);
    });
  const { finish } = await start();
  expect(await finish()).toBe('/api/team/availability/cancelled');
  expect(stub.availability.mock.calls.every((call) => !call[3])).toBe(true);
});
