import { env } from 'cloudflare:test';
import { afterEach, expect, it, vi } from 'vitest';
import app from '../src/index';
import { api, ORIGIN } from './helpers';

const path = '/api/client-errors';
const web = { source: 'web', code: 'script_error', build: '1790123456789', platform: 'web' };
const mac = { source: 'sparkle', code: 'updater_start_failed', build: '5', app_version: '0.4.1', platform: 'macos' };
afterEach(() => {
  vi.restoreAllMocks();
});

it('accepts anonymous, bounded reports from the web and each native shell', async () => {
  for (const body of [
    web,
    mac,
    { ...web, source: 'manual', code: 'unexpected_exit_reported' },
    ...['macos', 'ios', 'android', 'windows'].map((platform) => ({
      ...mac,
      source: 'webview',
      platform,
      code: 'renderer_stopped',
    })),
  ]) {
    const res = await api(path, { body });
    expect(res.status).toBe(204);
    expect(res.headers.has('set-cookie')).toBe(false);
    expect(await res.text()).toBe('');
  }
});
it('rejects arbitrary strings, identifiers, invalid platform pairs and oversized bodies', async () => {
  for (const body of [
    { ...web, url: 'private' },
    { ...web, code: 'private' },
    { ...web, build: 'private' },
    { ...mac, app_version: 'private' },
    { ...mac, platform: 'ios' },
    { ...mac, source: 'webview' },
    { ...web, source: 'manual' },
    [],
    null,
  ]) {
    const res = await api(path, { body });
    expect(res.status).toBe(400);
    expect(await res.text()).not.toContain('private');
  }
  expect((await api(path, { body: { ...web, code: 'x'.repeat(1025) } })).status).toBe(413);
  expect((await api(`${path}?token=private`, { body: web })).status).toBe(400);
  expect((await api(path, { origin: null, body: web })).status).toBe(400);
  expect((await api(path, { origin: 'https://other.invalid', body: web })).status).toBe(403);
});
it('uses a separate budget without parsing the session and honors the emergency stop', async () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const limit = vi.fn().mockResolvedValue({ success: true });
  const send = (paused: string) =>
    app.fetch(
      new Request(ORIGIN + path, {
        method: 'POST',
        headers: {
          Origin: ORIGIN,
          'Content-Type': 'application/json',
          Cookie: 'tw_session=private',
          'CF-Connecting-IP': '192.0.2.1',
        },
        body: JSON.stringify(mac),
      }),
      { ...env, CLIENT_ERRORS_DISABLED: paused, LIMITER: { limit } } as Env,
    );
  expect((await send('all')).status).toBe(410);
  expect((await send('android, macos')).status).toBe(410);
  expect(log).not.toHaveBeenCalled();
  expect((await send('web')).status).toBe(204);
  expect(limit).toHaveBeenCalledWith({ key: 'client-errors:192.0.2.1' });
  expect(log.mock.calls).toEqual([[{ msg: 'client_error', ...mac }]]);
  limit.mockResolvedValue({ success: false });
  const res = await send('');
  expect(res.status).toBe(429);
  expect(res.headers.get('Retry-After')).toBe('60');
  expect(log).toHaveBeenCalledTimes(1);
});
