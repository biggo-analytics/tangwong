import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  markStale,
  reloadIn,
  staleBuild,
  staleBusy,
  staleHidden,
  watchPreloadErrors,
  watchReleases,
} from '../src/lib/stale-build';

describe('stale build notice', () => {
  beforeEach(() => {
    staleBuild.value = false;
    staleHidden.value = false;
  });
  it('is set by markStale', () => {
    expect(staleBuild.value).toBe(false);
    markStale();
    expect(staleBuild.value).toBe(true);
  });
  it('is set by a failed preload event, which is left alone so the import still fails for its own handler', () => {
    const stop = watchPreloadErrors();
    const e = new Event('vite:preloadError', { cancelable: true });
    dispatchEvent(e);
    expect(staleBuild.value).toBe(true);
    expect(e.defaultPrevented).toBe(false);
    stop();
    staleBuild.value = false;
    dispatchEvent(new Event('vite:preloadError'));
    expect(staleBuild.value).toBe(false);
  });
});

describe('mandatory release updates', () => {
  const build = 1_797_580_000_000;
  const next = build + 1;
  const response = (build: unknown) => Response.json({ build });
  let stop = () => {};
  beforeEach(() => {
    vi.useFakeTimers();
    history.replaceState({ route: 1 }, '');
  });
  afterEach(() => {
    stop();
    history.replaceState(null, '');
    staleBusy.value = staleHidden.value = false;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('warns even in a call, confirms a release twice, and prevents loops in the same tab', async () => {
    const reload = vi.fn();
    const request = vi
      .fn()
      .mockResolvedValueOnce(response(build))
      .mockImplementation(async () => response(next));
    vi.stubGlobal('fetch', request);
    staleBusy.value = staleHidden.value = true;
    stop = watchReleases(build, reload);
    await vi.advanceTimersByTimeAsync(59_999);
    expect(request).toHaveBeenCalledExactlyOnceWith(
      '/build.json',
      expect.objectContaining({ cache: 'no-store', redirect: 'error' }),
    );
    expect(reloadIn.value).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(reloadIn.value).toBe(15);
    dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(14_999);
    expect(reloadIn.value).toBe(1);
    expect(reload).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(request).toHaveBeenCalledTimes(3);
    expect(reload).toHaveBeenCalledOnce();
    expect(history.state).toMatchObject({ route: 1, twReload: Date.now() });
    stop();
    stop = watchReleases(build, reload);
    await vi.advanceTimersByTimeAsync(61_000);
    expect(reload).toHaveBeenCalledOnce();
    expect(reloadIn.value).toBe(0);
  });

  it('rejects failures and invalid build markers and cancels the update if the release rolls back', async () => {
    const reload = vi.fn();
    const request = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(new Response('<html>'))
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockResolvedValueOnce(response('invalid'))
      .mockResolvedValueOnce(response(45))
      .mockResolvedValueOnce(response(next))
      .mockResolvedValueOnce(response(build));
    vi.stubGlobal('fetch', request);
    stop = watchReleases(build, reload);
    for (const name of ['pageshow', 'online', 'vite:preloadError', 'visibilitychange', 'online']) {
      await vi.advanceTimersByTimeAsync(0);
      expect(reloadIn.value).toBe(0);
      dispatchEvent(new Event(name));
    }
    await vi.advanceTimersByTimeAsync(0);
    expect(reloadIn.value).toBe(15);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(reload).not.toHaveBeenCalled();
    expect(reloadIn.value).toBe(0);
  });

  it('skips the departing document and checks again when the tab becomes visible', async () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    const request = vi.fn().mockResolvedValueOnce(response(build)).mockResolvedValueOnce(response(next));
    vi.stubGlobal('fetch', request);
    stop = watchReleases(build);
    await vi.advanceTimersByTimeAsync(0);
    dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(request).toHaveBeenCalledTimes(1);
    hidden.mockReturnValue(false);
    dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(request).toHaveBeenCalledTimes(2);
    expect(reloadIn.value).toBe(15);
  });

  it('checks on controller changes without reloading on install and handles the legacy worker ping', async () => {
    const worker = Object.assign(new EventTarget(), {
      getRegistration: vi.fn().mockResolvedValue({ update: vi.fn().mockRejectedValue(new Error('blocked')) }),
    });
    vi.stubGlobal('navigator', { serviceWorker: worker, onLine: true });
    const request = vi.fn().mockResolvedValueOnce(response(build)).mockResolvedValueOnce(response(next));
    vi.stubGlobal('fetch', request);
    const reload = vi.fn();
    stop = watchReleases(build, reload);
    worker.dispatchEvent(new Event('controllerchange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(reloadIn.value).toBe(0);
    const postMessage = vi.fn();
    worker.dispatchEvent(
      new MessageEvent('message', { data: 'tw:watching', ports: [{ postMessage } as unknown as MessagePort] }),
    );
    expect(postMessage).toHaveBeenCalledWith(true);
    worker.dispatchEvent(new Event('controllerchange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(reloadIn.value).toBe(15);
    expect(worker.getRegistration).toHaveBeenCalledOnce();
    stop();
    worker.dispatchEvent(new Event('controllerchange'));
    await vi.advanceTimersByTimeAsync(65_000);
    expect(request).toHaveBeenCalledTimes(2);
    expect(reload).not.toHaveBeenCalled();
  });
});
