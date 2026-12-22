import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../src/art/art.js';
import { ctxOf, usePixelCanvas } from './pixel-canvas';

// A person who changes their layered look keeps the picture they had until the new parts are loaded. Dropping it at once
// showed the plain chibi (the old style of character) for as long as the new parts took to arrive.
describe('changing a layered look', () => {
  const RealImage = globalThis.Image;
  /** Part images wait here until the test lets them load. */
  let waiting: (() => void)[] = [];
  let hold = false;
  beforeEach(() => {
    hold = false;
    globalThis.Image = class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_url: string) {
        const go = () => this.onload?.();
        if (hold) waiting.push(go);
        else queueMicrotask(go);
      }
    } as unknown as typeof Image;
  });
  afterEach(() => {
    globalThis.Image = RealImage;
    waiting = [];
  });

  it('keeps the old picture until the new parts are in, then switches in one step', async () => {
    A.setPersonLz('sw1', ['/chars/body/1.png']);
    await untilTrue(() => A.lzReady('sw1'));
    const before = A.lzKey('sw1');

    hold = true;
    A.setPersonLz('sw1', ['/chars/body/2.png']);
    // the new parts are on their way: the old picture is still there, and still the one the poses key on
    expect(A.lzReady('sw1')).toBe(true);
    expect(A.lzKey('sw1')).toBe(before);

    for (const go of waiting) go();
    await untilTrue(() => A.lzKey('sw1') !== before);
    expect(A.lzReady('sw1')).toBe(true);
    expect(A.lzKey('sw1')).toBe('/chars/body/2.png');
    A.setPersonLz('sw1', null);
  });

  it('shows the newest look when the look changes again before the first change arrived', async () => {
    A.setPersonLz('sw2', ['/chars/body/1.png']);
    await untilTrue(() => A.lzReady('sw2'));

    hold = true;
    A.setPersonLz('sw2', ['/chars/body/2.png']);
    A.setPersonLz('sw2', ['/chars/body/3.png']);
    // the first change arrives late: it must not replace the look asked for after it
    for (const go of waiting) go();
    await untilTrue(() => A.lzKey('sw2') === '/chars/body/3.png');
    expect(A.lzKey('sw2')).toBe('/chars/body/3.png');
    A.setPersonLz('sw2', null);
  });

  it('frames hair, eyes and shoulders in a layered portrait and restores the chibi crop', async () => {
    const canvas = usePixelCanvas();
    try {
      const chibi = A.portrait('me');
      A.setPersonLz('me', ['/chars/body/1.png']);
      await untilTrue(() => A.lzReady('me'));
      // Mark the rows of the front-facing layered sheet without depending on private assets.
      const frame = ctxOf(A.sprite('me', 'down', 0, false));
      frame.fillStyle = '#123456';
      frame.fillRect(9, 10, 1, 1);
      frame.fillRect(6, 20, 1, 2);
      frame.fillRect(9, 25, 1, 1);
      const face = ctxOf(A.portrait('me'));
      expect(face.pixel(9, 0)).toBe('#123456');
      expect(face.pixel(6, 10)).toBe('#123456');
      expect(face.pixel(9, 15)).toBe('#123456');
      A.setPersonLz('me', null);
      expect(A.portrait('me').height).toBe(chibi.height);
    } finally {
      A.setPersonLz('me', null);
      canvas.mockRestore();
    }
  });

  it('goes back to the chibi at once when the person drops the layered look', async () => {
    A.setPersonLz('sw3', ['/chars/body/1.png']);
    await untilTrue(() => A.lzReady('sw3'));
    A.setPersonLz('sw3', null);
    expect(A.lzReady('sw3')).toBe(false);
    expect(A.lzKey('sw3')).toBe('');
  });

  it('does not bring a layered look back that was dropped while its parts were loading', async () => {
    hold = true;
    A.setPersonLz('sw4', ['/chars/body/1.png']);
    A.setPersonLz('sw4', null);
    for (const go of waiting) go();
    await new Promise((r) => setTimeout(r, 10));
    expect(A.lzReady('sw4')).toBe(false);
  });
});

const untilTrue = (f: () => boolean) => vi.waitFor(() => expect(f()).toBe(true));
