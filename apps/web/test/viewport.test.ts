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

  it('keeps a clipped input in view when the whole WebView shrinks after focus', () => {
    const viewport = setup();
    const input = document.createElement('input');
    input.scrollIntoView = vi.fn();
    document.body.append(input);
    try {
      input.focus();
      vi.spyOn(input, 'getBoundingClientRect').mockReturnValue(new DOMRect(34, 335, 323, 46));
      const resize = (h: number) => {
        vi.stubGlobal('innerHeight', h);
        viewport.height = h;
        window.dispatchEvent(new Event('resize'));
        vi.advanceTimersToNextFrame();
      };
      resize(450);
      expect(input.scrollIntoView).not.toHaveBeenCalled();
      resize(350);
      expect(input.scrollIntoView).toHaveBeenCalledWith({ block: 'center', inline: 'nearest', behavior: 'instant' });
      viewport.dispatchEvent(new Event('scroll'));
      vi.advanceTimersToNextFrame();
      resize(670);
      input.blur();
      resize(310);
      expect(input.scrollIntoView).toHaveBeenCalledTimes(1);
    } finally {
      input.remove();
    }
  });

  it('uses the visible offset and leaves large editors and zoom gestures alone', () => {
    const viewport = setup();
    const field = document.createElement('textarea');
    field.scrollIntoView = vi.fn();
    document.body.append(field);
    try {
      field.focus();
      const box = vi.spyOn(field, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 5, 200, 44));
      viewport.offsetTop = 20;
      viewport.height = 340;
      viewport.scale = 2;
      viewport.dispatchEvent(new Event('resize'));
      vi.advanceTimersToNextFrame();
      expect(field.scrollIntoView).not.toHaveBeenCalled();
      viewport.scale = 1;
      viewport.dispatchEvent(new Event('resize'));
      vi.advanceTimersToNextFrame();
      expect(field.scrollIntoView).toHaveBeenCalledTimes(1);
      box.mockReturnValue(new DOMRect(0, 5, 200, 500));
      viewport.height = 280;
      viewport.dispatchEvent(new Event('resize'));
      vi.advanceTimersToNextFrame();
      expect(field.scrollIntoView).toHaveBeenCalledTimes(1);
    } finally {
      field.remove();
    }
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

describe('Android WebView', () => {
  it('uses the current window height on load, after keyboard dismissal and after rotation', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 TangWongAndroid/1');
    const viewport = setup();
    expect(height()).toBe('670px');
    viewport.height = 316;
    viewport.offsetTop = 18;
    viewport.dispatchEvent(new Event('resize'));
    vi.advanceTimersToNextFrame();
    expect([height(), top()]).toEqual(['316px', '18px']);
    viewport.height = 670;
    viewport.offsetTop = 0;
    viewport.dispatchEvent(new Event('resize'));
    vi.advanceTimersToNextFrame();
    expect([height(), top()]).toEqual(['670px', '']);
    vi.stubGlobal('innerHeight', 360);
    viewport.height = 360;
    window.dispatchEvent(new Event('resize'));
    vi.advanceTimersToNextFrame();
    expect(height()).toBe('360px');
    viewport.scale = 2;
    viewport.height = 180;
    viewport.dispatchEvent(new Event('resize'));
    vi.advanceTimersToNextFrame();
    expect(height()).toBe('360px');
    stop?.();
    expect(height()).toBe('');
  });

  it('sizes older Android clients without visualViewport', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 TangWongAndroid/1');
    vi.stubGlobal('visualViewport', undefined);
    vi.stubGlobal('innerHeight', 636);
    stop = watchViewport();
    expect(height()).toBe('636px');
  });
});
