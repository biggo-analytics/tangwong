import { render } from 'preact';
import { describe, expect, it, vi } from 'vitest';
import { lazyOf } from '../src/lib/lazy';
import { staleBuild } from '../src/lib/stale-build';

describe('lazyOf', () => {
  it('marks the build stale when its chunk cannot be fetched, and draws nothing', async () => {
    staleBuild.value = false;
    const Gone = lazyOf(() => Promise.reject(new Error('404')), null);
    const host = document.createElement('div');
    render(<Gone />, host);
    await vi.waitFor(() => expect(staleBuild.value).toBe(true));
    expect(host.textContent).toBe('');
  });
});
