import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFullscreen } from '../src/ui/fullscreen';

/*
 * Full screen for one element: the browser's Fullscreen API where there is one (webkit-prefixed on older Safari),
 * else a CSS overlay. happy-dom has neither, so each test gives the page the API it wants.
 */

let root: HTMLElement;
let fs: ReturnType<typeof useFullscreen>;
function Box() {
  fs = useFullscreen();
  return h('div', { ref: fs.ref as never, id: 'box' });
}
const box = () => root.querySelector<HTMLElement>('#box')!;
type Doc = Record<string, unknown>;

beforeEach(async () => {
  root = document.createElement('div');
  document.body.append(root);
  await act(() => render(h(Box, null), root));
});
afterEach(async () => {
  await act(() => render(null, root));
  root.remove();
  for (const k of ['fullscreenElement', 'webkitFullscreenElement', 'exitFullscreen', 'webkitExitFullscreen'])
    delete (document as unknown as Doc)[k];
});

/** The browser puts `el` in full screen (or takes it out with null) and says so. */
function browserShows(el: Element | null, prefix = '') {
  Object.defineProperty(document, prefix ? 'webkitFullscreenElement' : 'fullscreenElement', {
    configurable: true,
    value: el,
  });
  document.dispatchEvent(new Event(`${prefix}fullscreenchange`));
}

describe('useFullscreen', () => {
  it('asks the browser for real full screen and follows what the browser says', async () => {
    const request = vi.fn(async () => undefined);
    box().requestFullscreen = request;
    await act(() => fs.enter());
    expect(request).toHaveBeenCalledOnce();
    // not full yet: the browser has not said so
    expect(fs.full).toBe(false);
    await act(() => browserShows(box()));
    expect(fs.full).toBe(true);
    expect(fs.fallback).toBe(false);

    const exit = vi.fn(async () => undefined);
    (document as unknown as Doc).exitFullscreen = exit;
    await act(() => fs.toggle());
    expect(exit).toHaveBeenCalledOnce();
    // Esc in the browser's own full screen: the browser says it left
    await act(() => browserShows(null));
    expect(fs.full).toBe(false);
  });

  it('does not count another element in full screen as its own', async () => {
    await act(() => browserShows(document.body));
    expect(fs.full).toBe(false);
    const exit = vi.fn(async () => undefined);
    (document as unknown as Doc).exitFullscreen = exit;
    await act(() => fs.exit());
    expect(exit).not.toHaveBeenCalled();
  });

  it('uses the webkit names on older Safari', async () => {
    const request = vi.fn();
    (box() as unknown as Doc).webkitRequestFullscreen = request;
    await act(() => fs.toggle());
    expect(request).toHaveBeenCalledOnce();
    await act(() => browserShows(box(), 'webkit'));
    expect(fs.full).toBe(true);
    const exit = vi.fn();
    (document as unknown as Doc).webkitExitFullscreen = exit;
    await act(() => fs.exit());
    expect(exit).toHaveBeenCalledOnce();
  });

  it('falls back to the overlay where the element cannot go full screen, and Esc closes it', async () => {
    await act(() => fs.enter());
    expect([fs.full, fs.fallback]).toEqual([true, true]);
    await act(() => {
      dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    });
    expect(fs.fallback).toBe(true);
    await act(() => {
      dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect([fs.full, fs.fallback]).toEqual([false, false]);
    // the overlay's Esc handler went with it
    await act(() => fs.toggle());
    await act(() => fs.toggle());
    expect(fs.full).toBe(false);
  });

  it('falls back to the overlay when the browser refuses', async () => {
    box().requestFullscreen = vi.fn(async () => {
      throw new TypeError('not allowed');
    });
    await act(() => fs.enter());
    expect(fs.fallback).toBe(true);
  });

  it('does nothing before the element is on the page', async () => {
    await act(() => render(null, root));
    await act(() => fs.enter());
    expect(fs.full).toBe(false);
  });
});
