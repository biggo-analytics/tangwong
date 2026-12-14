import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../src/art/art.js';

// A layered look's full pose sheet (896x640, 2.3 MB) is put together from its part images the first time a pose needs it.
// One that no pose has asked for in a few minutes is let go, and put together again at once when a pose needs it.
describe('the full pose sheet', () => {
  const made: string[] = [];
  const RealImage = globalThis.Image;
  beforeEach(() => {
    // part images that load as soon as they are asked for
    globalThis.Image = class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(url: string) {
        made.push(url);
        queueMicrotask(() => this.onload?.());
      }
    } as unknown as typeof Image;
    vi.useFakeTimers({ toFake: ['performance'] });
  });
  afterEach(() => {
    globalThis.Image = RealImage;
    vi.useRealTimers();
    made.length = 0;
  });

  it('loads once, is let go after three minutes without a pose, and comes back at once without loading again', async () => {
    A.setPersonLz('p1', ['/chars/body/1.png', '/chars/hair/2.png']);
    expect(A.lzFull('p1')).toBeNull();
    await vi.waitFor(() => expect(A.lzFull('p1')).not.toBeNull());
    expect(made.filter((u) => u.includes('/chars/full/'))).toHaveLength(2);
    const first = A.lzFull('p1')!;

    // posing keeps it
    vi.advanceTimersByTime(170_000);
    expect(A.lzFull('p1')).toBe(first);
    A.lzTrim(performance.now());
    expect(A.lzFull('p1')).toBe(first);

    // three minutes without a pose: let go, and its memory with it
    vi.advanceTimersByTime(181_000);
    A.lzTrim(performance.now());
    expect(first.width).toBe(0);
    const again = A.lzFull('p1');
    expect(again).not.toBeNull();
    expect(again).not.toBe(first);
    expect(again!.width).toBe(896);
    expect(made.filter((u) => u.includes('/chars/full/'))).toHaveLength(2);
    A.setPersonLz('p1', null);
  });

  it('leaves a sheet that is still loading alone', () => {
    A.setPersonLz('p2', ['/chars/body/3.png']);
    expect(A.lzFull('p2')).toBeNull();
    vi.advanceTimersByTime(400_000);
    A.lzTrim(performance.now());
    expect(A.lzFull('p2')).toBeNull();
    A.setPersonLz('p2', null);
  });
});
