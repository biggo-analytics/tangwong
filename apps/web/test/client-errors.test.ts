import { afterEach, expect, it, vi } from 'vitest';
import { diagnostics } from '../src/lib/client-errors';

const build = '1790123456789';
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  sessionStorage.clear();
});

it('sends only categories, never an error, a query, a user agent or a session', async () => {
  const fetch = vi.fn().mockResolvedValue({ status: 204 });
  vi.stubGlobal('fetch', fetch);
  const remove = diagnostics(build).listen();
  try {
    dispatchEvent(new ErrorEvent('error', { message: 'private', filename: 'https://example.invalid/?private' }));
    dispatchEvent(new ErrorEvent('error'));
    dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: new Error('private') }));
    dispatchEvent(new Event('vite:preloadError'));
  } finally {
    remove();
  }
  dispatchEvent(new Event('error'));
  expect(fetch).toHaveBeenCalledTimes(3);
  for (const [i, code] of ['script_error', 'unhandled_rejection', 'chunk_failed'].entries()) {
    const [url, init] = fetch.mock.calls[i]!;
    expect(url).toBe('/api/client-errors');
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', referrerPolicy: 'origin', redirect: 'error' });
    expect(JSON.parse(init.body)).toEqual({ platform: 'web', code, source: 'web', build });
  }
  expect(await diagnostics(build).send('script_error')).toBe(false);
  expect(await diagnostics('1790123456790').send('script_error')).toBe(true);
});

it.each(['android', 'windows', 'macos', 'ios'])(
  'limits %s webviews and previews a user report exactly',
  async (platform) => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(`private TwBuild/${platform}/0.4.1`);
    const fetch = vi.fn().mockResolvedValue({ status: 204 });
    vi.stubGlobal('fetch', fetch);
    const d = diagnostics(build);
    const code = 'unexpected_exit_reported';
    expect(d.payload(code)).toEqual({ platform, app_version: '0.4.1', build, source: 'manual', code });
    expect(fetch).not.toHaveBeenCalled();
    expect(await d.send(code)).toBe(true);
    expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual(d.payload(code));
    expect(await d.send('render_failed')).toBe(true);
    expect(await d.send('script_error')).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(2);
  },
);

it.each([410, 429, 500])('stops on status %i even across refreshes', async (status) => {
  const fetch = vi.fn().mockResolvedValue({ status });
  vi.stubGlobal('fetch', fetch);
  expect(await diagnostics(build).send('script_error')).toBe(false);
  expect(await diagnostics(build).send('render_failed')).toBe(false);
  expect(fetch).toHaveBeenCalledTimes(1);
});
it('does not retry on offline failures and honors a disabled build', async () => {
  const fetch = vi.fn().mockRejectedValue(new Error('offline'));
  vi.stubGlobal('fetch', fetch);
  const d = diagnostics(build);
  expect(await d.send('script_error')).toBe(false);
  expect(await d.send('script_error')).toBe(false);
  vi.stubEnv('VITE_CLIENT_ERRORS', 'off');
  expect(await d.send('unhandled_rejection')).toBe(false);
  expect(fetch).toHaveBeenCalledTimes(1);
});
