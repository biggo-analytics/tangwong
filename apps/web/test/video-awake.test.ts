import { afterEach, expect, it, vi } from 'vitest';
import { keepVideoVisible } from '../src/lib/video-awake';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('requests only one screen lock while visible, then releases it on hide and on teardown', async () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const release = vi.fn().mockResolvedValue(undefined);
  const request = vi.fn().mockResolvedValue({ release });
  vi.stubGlobal('navigator', { wakeLock: { request } });
  const stop = keepVideoVisible();
  dispatchEvent(new Event('tw:active'));
  await Promise.resolve();
  dispatchEvent(new Event('tw:active'));
  expect(request).toHaveBeenCalledExactlyOnceWith('screen');
  hidden.mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(release).toHaveBeenCalledOnce();
  hidden.mockReturnValue(false);
  dispatchEvent(new Event('tw:active'));
  await Promise.resolve();
  stop?.();
  dispatchEvent(new Event('tw:active'));
  expect(release).toHaveBeenCalledTimes(2);
  expect(request).toHaveBeenCalledTimes(2);
});

it('handles unsupported devices, low battery and late responses after leaving the house', async () => {
  vi.stubGlobal('navigator', {});
  expect(keepVideoVisible()).toBeUndefined();
  const release = vi.fn().mockResolvedValue(undefined);
  const request = vi.fn().mockRejectedValueOnce(new Error('denied')).mockResolvedValue({ release });
  vi.stubGlobal('navigator', { wakeLock: { request } });
  const stop = keepVideoVisible();
  await Promise.resolve();
  dispatchEvent(new Event('tw:active'));
  stop?.();
  await Promise.resolve();
  expect(release).toHaveBeenCalledOnce();
});
