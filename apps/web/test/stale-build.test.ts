import { beforeEach, describe, expect, it } from 'vitest';
import { markStale, staleBuild, staleHidden, watchPreloadErrors } from '../src/lib/stale-build';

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
