import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  markStale,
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

describe('release updates only show the notice', () => {
  const build = 1_797_580_000_000;
  const next = build + 1;
  const response = (build: unknown) => Response.json({ build });
  let stop = () => {};
  beforeEach(() => {
    vi.useFakeTimers();
    staleBuild.value = false;
    staleHidden.value = false;
  });
  afterEach(() => {
    stop();
    staleBusy.value = staleHidden.value = staleBuild.value = false;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('raises the bar on a new build, even if the chunk hint was hidden, and never reloads the page', async () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { ...location, reload });
    const request = vi
      .fn()
      .mockResolvedValueOnce(response(build))
      .mockImplementation(async () => response(next));
    vi.stubGlobal('fetch', request);
    staleHidden.value = true;
    stop = watchReleases(build);
    await vi.advanceTimersByTimeAsync(0);
    expect(request).toHaveBeenCalledWith(
      '/build.json',
      expect.objectContaining({ cache: 'no-store', redirect: 'error' }),
    );
    expect(staleBuild.value).toBe(false);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(staleBuild.value).toBe(true);
    expect(staleHidden.value).toBe(false);
    // the person hides it: later checks of the same build leave it hidden
    staleHidden.value = true;
    await vi.advanceTimersByTimeAsync(300_000);
    expect(staleHidden.value).toBe(true);
    expect(reload).not.toHaveBeenCalled();
  });

  it('rejects failures and invalid build markers, and drops the notice if the release rolls back', async () => {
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
    stop = watchReleases(build);
    for (const name of ['pageshow', 'online', 'vite:preloadError', 'visibilitychange', 'online']) {
      await vi.advanceTimersByTimeAsync(0);
      expect(staleBuild.value).toBe(false);
      dispatchEvent(new Event(name));
    }
    await vi.advanceTimersByTimeAsync(0);
    expect(staleBuild.value).toBe(true);
    dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(staleBuild.value).toBe(false);
  });

  it('keeps a chunk-failure notice when the build is unchanged', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => response(build)),
    );
    markStale();
    stop = watchReleases(build);
    await vi.advanceTimersByTimeAsync(0);
    expect(staleBuild.value).toBe(true);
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
    expect(staleBuild.value).toBe(true);
  });

  it('checks on controller changes, asks the worker to update once, and answers the legacy worker ping', async () => {
    const update = vi.fn().mockRejectedValue(new Error('blocked'));
    const worker = Object.assign(new EventTarget(), {
      getRegistration: vi.fn().mockResolvedValue({ update }),
    });
    vi.stubGlobal('navigator', { serviceWorker: worker, onLine: true });
    const request = vi.fn().mockImplementation(async () => response(next));
    vi.stubGlobal('fetch', request);
    stop = watchReleases(build);
    await vi.advanceTimersByTimeAsync(0);
    expect(staleBuild.value).toBe(true);
    expect(worker.getRegistration).toHaveBeenCalledOnce();
    worker.dispatchEvent(new Event('controllerchange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(worker.getRegistration).toHaveBeenCalledOnce();
    const postMessage = vi.fn();
    worker.dispatchEvent(
      new MessageEvent('message', { data: 'tw:watching', ports: [{ postMessage } as unknown as MessagePort] }),
    );
    expect(postMessage).toHaveBeenCalledWith(true);
    const calls = request.mock.calls.length;
    stop();
    worker.dispatchEvent(new Event('controllerchange'));
    await vi.advanceTimersByTimeAsync(65_000);
    expect(request).toHaveBeenCalledTimes(calls);
  });
});
