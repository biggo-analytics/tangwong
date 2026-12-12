import { afterEach, describe, expect, it, vi } from 'vitest';
import { watchViewport } from '../src/lib/viewport';

const style = document.documentElement.style;
const height = () => style.getPropertyValue('--app-height');
const top = () => style.getPropertyValue('--app-top');
let stop: ReturnType<typeof watchViewport>;

function setup() {
  const viewport = Object.assign(new EventTarget(), { height: 670, offsetTop: 0, scale: 1 });
  vi.stubGlobal('visualViewport', viewport);
  vi.stubGlobal('innerHeight', 670);
  vi.useFakeTimers();
  stop = watchViewport();
  return viewport;
}

afterEach(() => {
  stop?.();
  stop = undefined;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('on-screen keyboard', () => {
  it('uses CSS when the visual viewport API is missing', () => {
    vi.stubGlobal('visualViewport', undefined);
    expect(watchViewport()).toBeUndefined();
    expect(height()).toBe('');
  });

  it('coalesces viewport events and restores CSS sizing when the keyboard closes', () => {
    const viewport = setup();
    const set = vi.spyOn(style, 'setProperty');
    viewport.height = 360;
    viewport.dispatchEvent(new Event('resize'));
    viewport.height = 310.4;
    viewport.offsetTop = 21;
    viewport.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));
    expect(set).not.toHaveBeenCalled();
    vi.advanceTimersToNextFrame();
    expect([height(), top()]).toEqual(['310px', '21px']);
    viewport.dispatchEvent(new Event('resize'));
    vi.advanceTimersToNextFrame();
    expect(set).toHaveBeenCalledTimes(2);
    viewport.height = 670;
    viewport.dispatchEvent(new Event('resize'));
    vi.advanceTimersToNextFrame();
    expect([height(), top()]).toEqual(['', '']);
  });

  it('leaves pinch zoom alone and cancels pending work on unmount', () => {
    const viewport = setup();
    viewport.scale = 2;
    viewport.height = 335;
    viewport.dispatchEvent(new Event('resize'));
    vi.advanceTimersToNextFrame();
    expect(height()).toBe('');
    viewport.scale = 1;
    viewport.dispatchEvent(new Event('resize'));
    stop?.();
    viewport.dispatchEvent(new Event('scroll'));
    vi.advanceTimersToNextFrame();
    expect(height()).toBe('');
  });
});
