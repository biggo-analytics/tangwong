import { afterEach, describe, expect, it } from 'vitest';
import * as A from '../src/art/art.js';

// The TV in the under-house plays a small idle picture: a scan line and a few dots. The map's idle frame loop repaints
// when tvKey changes, so the key has to change exactly when the picture would.
describe("the TV's idle screen", () => {
  afterEach(() => {
    A.TV.on = false;
    A.TV.cv = null;
  });

  it('is drawn from whole numbers only, so the key tells every change of the picture', () => {
    for (const old of [true, false])
      for (let t = 0; t < 5000; t += 37) expect(A.tvPic(t, old).every(Number.isInteger)).toBe(true);
  });

  it('moves its scan line one row every 70 ms and wraps at the foot of the screen', () => {
    expect(A.tvPic(0, true)[0]).toBe(0);
    expect(A.tvPic(69, true)[0]).toBe(0);
    expect(A.tvPic(70, true)[0]).toBe(1);
    expect(A.tvPic(70 * 15, true)[0]).toBe(0);
    expect(A.tvPic(70 * 11, false)[0]).toBe(0);
  });

  it('has a key that is the picture of one of the two TVs, the same one at every time', () => {
    const old = A.tvKey(0) === A.tvPic(0, true).join();
    for (let t = 0; t < 3000; t += 7) expect(A.tvKey(t)).toBe(A.tvPic(t, old).join());
    // far fewer pictures than screen frames in a second
    const seen = new Set<string | null>();
    for (let t = 0; t < 1000; t += 1) seen.add(A.tvKey(t));
    expect(seen.size).toBeGreaterThanOrEqual(14);
    expect(seen.size).toBeLessThan(60);
  });

  it('has no key while the TV shows a shared screen (a moving picture)', () => {
    A.TV.on = true;
    A.TV.cv = document.createElement('canvas');
    expect(A.tvKey(0)).toBeNull();
    A.TV.cv = null;
    expect(A.tvKey(0)).not.toBeNull();
  });
});
