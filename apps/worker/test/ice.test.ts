import { env } from 'cloudflare:test';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/** src/ice.ts keeps TURN credentials in module state, so every test loads a fresh copy of it. */
let iceServers: typeof import('../src/ice').iceServers;
beforeEach(async () => {
  vi.resetModules();
  ({ iceServers } = await import('../src/ice'));
});
afterEach(() => vi.restoreAllMocks());

const STUN = { urls: 'stun:stun.cloudflare.com:3478' };
const TURN = { urls: ['turn:turn.cloudflare.com:3478?transport=udp'], username: 'u', credential: 'c' };
const withTurn = { ...env, TURN_KEY_ID: 'key/1', TURN_KEY_API_TOKEN: 'token-1' } as Env;
const HOUR = 3600_000;

function turnApi(answer: () => Response | Promise<Response>) {
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => answer());
  return { fetch, quiet };
}

it('gives only STUN, without asking Cloudflare, when no TURN key is configured', async () => {
  const { fetch } = turnApi(() => Response.json({ iceServers: [TURN] }));
  expect(await iceServers({ ...env, TURN_KEY_ID: '', TURN_KEY_API_TOKEN: '' } as Env)).toEqual([STUN]);
  expect(await iceServers({ ...env, TURN_KEY_ID: 'key', TURN_KEY_API_TOKEN: '' } as Env)).toEqual([STUN]);
  expect(fetch).not.toHaveBeenCalled();
});

it('asks Cloudflare for 12-hour credentials with the TURN key and adds them after STUN', async () => {
  const { fetch } = turnApi(() => Response.json({ iceServers: [TURN] }));
  expect(await iceServers(withTurn, 0)).toEqual([STUN, TURN]);
  expect(fetch).toHaveBeenCalledTimes(1);
  const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
  expect(url).toBe('https://rtc.live.cloudflare.com/v1/turn/keys/key%2F1/credentials/generate-ice-servers');
  expect(init.method).toBe('POST');
  expect(new Headers(init.headers).get('Authorization')).toBe('Bearer token-1');
  expect(JSON.parse(String(init.body))).toEqual({ ttl: 12 * 3600 });
});

it('accepts a single ICE server object as well as a list, and an answer without any', async () => {
  turnApi(() => Response.json({ iceServers: TURN }));
  expect(await iceServers(withTurn, 0)).toEqual([STUN, TURN]);

  vi.resetModules();
  ({ iceServers } = await import('../src/ice'));
  turnApi(() => Response.json({}));
  expect(await iceServers(withTurn, 0)).toEqual([STUN]);
});

it('reuses the credentials for half their lifetime, then asks again', async () => {
  const { fetch } = turnApi(() => Response.json({ iceServers: [TURN] }));
  await iceServers(withTurn, 0);
  await iceServers(withTurn, 6 * HOUR - 1);
  expect(fetch).toHaveBeenCalledTimes(1);
  await iceServers(withTurn, 6 * HOUR);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('falls back to STUN, logs, and does not keep the failure when Cloudflare refuses or cannot be reached', async () => {
  const { fetch, quiet } = turnApi(() => new Response('nope', { status: 401 }));
  expect(await iceServers(withTurn, 0)).toEqual([STUN]);
  expect(quiet).toHaveBeenCalledWith(expect.stringContaining('TURN 401'));

  fetch.mockImplementation(async () => {
    throw new TypeError('network down');
  });
  expect(await iceServers(withTurn, 1)).toEqual([STUN]);
  expect(quiet).toHaveBeenLastCalledWith(expect.stringContaining('network down'));

  // nothing was cached, so the next call asks again and gets the relays
  fetch.mockImplementation(async () => Response.json({ iceServers: [TURN] }));
  expect(await iceServers(withTurn, 2)).toEqual([STUN, TURN]);
  expect(fetch).toHaveBeenCalledTimes(3);
});

it('never puts the TURN token in what it logs', async () => {
  const { quiet } = turnApi(() => new Response('nope', { status: 500 }));
  await iceServers(withTurn, 0);
  expect(JSON.stringify(quiet.mock.calls)).not.toContain('token-1');
});

it('keeps working relays through brief outages and bounds refresh traffic, but stops before their expiry', async () => {
  const { fetch } = turnApi(() => Response.json({ iceServers: [TURN] }));
  await iceServers(withTurn, 0);
  fetch.mockImplementation(async () => new Response(null, { status: 503 }));
  const arrivals = await Promise.all(Array.from({ length: 25 }, () => iceServers(withTurn, 6 * HOUR)));
  expect(arrivals.every((list) => list[1]?.username === TURN.username)).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(await iceServers(withTurn, 6 * HOUR + 30_000)).toEqual([STUN, TURN]);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(await iceServers(withTurn, 10 * HOUR)).toEqual([STUN]);
});

it('keeps different TURN configurations isolated and never logs raw fetch errors', async () => {
  const { fetch, quiet } = turnApi(() => Response.json({ iceServers: [TURN] }));
  await iceServers(withTurn, 0);
  fetch.mockRejectedValue(new Error('an upstream error containing token-1'));
  expect(await iceServers({ ...withTurn, TURN_KEY_ID: 'other' } as Env, 1)).toEqual([STUN]);
  expect(await iceServers({ ...withTurn, TURN_KEY_API_TOKEN: 'token-2' } as Env, 1)).toEqual([STUN]);
  expect(JSON.stringify(quiet.mock.calls)).not.toContain('token-1');
});

it('keeps malformed entries out of the browser and does not cache an empty answer', async () => {
  const bad = [{ urls: ['turn:example.org'] }, { ...TURN, urls: [42] }, { ...TURN, urls: 'https://example.org' }];
  const { fetch } = turnApi(() => Response.json({ iceServers: bad }));
  expect(await iceServers(withTurn, 0)).toEqual([STUN]);
  fetch.mockResolvedValueOnce(Response.json({ iceServers: [...bad, { ...TURN, unexpected: 1 }] }));
  expect(await iceServers(withTurn, 100)).toEqual([STUN, TURN]);
});

it('discards cached credentials when the key is no longer authorised', async () => {
  const { fetch } = turnApi(() => Response.json({ iceServers: [TURN] }));
  await iceServers(withTurn, 0);
  fetch.mockImplementation(async () => new Response(null, { status: 403 }));
  expect(await iceServers(withTurn, 6 * HOUR)).toEqual([STUN]);
  expect(await iceServers(withTurn, 6 * HOUR + 1)).toEqual([STUN]);
});
