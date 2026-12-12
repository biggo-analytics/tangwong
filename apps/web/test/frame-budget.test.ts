import { describe, expect, it } from 'vitest';
import { FrameBudget } from '../src/world/frame-budget';

describe('Map frame budget', () => {
  it('limits active painting to about 30 fps on both 60 Hz and 120 Hz screens only when requested', () => {
    const frames = new FrameBudget();
    const count = (hz: number) => {
      let last = 0;
      let paints = 0;
      for (let i = 1; i <= hz; i++) {
        const now = (i * 1000) / hz;
        if (now - last < frames.paintGap) continue;
        last = now;
        paints++;
      }
      return paints;
    };
    expect([count(60), count(120), frames.pixelRatioCap]).toEqual([60, 120, 2]);
    frames.saving = true;
    expect([count(60), count(120), frames.pixelRatioCap]).toEqual([30, 30, 1]);
    expect(frames.idleGap(false, false)).toBeGreaterThan(frames.idleGap(true, false));
    frames.saving = false;
    expect(frames.pixelRatioCap).toBe(2);
    expect(frames.idleGap(true, false)).toBeLessThan(frames.idleGap(false, false));
  });

  it('ignores skipped paints and transient stalls, lowers resolution once and bounds the wait on slow renderers', () => {
    const frames = new FrameBudget();
    for (let i = 0; i < 50; i++) frames.observe(200, false);
    frames.observe(4000, true);
    for (let i = 0; i < 100; i++) frames.observe(16, true);
    expect([frames.pixelRatioCap, frames.paintGap]).toEqual([2, 0]);
    for (let i = 0; i < 6; i++) frames.observe(250, true);
    expect([frames.pixelRatioCap, frames.paintGap]).toEqual([1, 0]);
    for (let i = 0; i < 3; i++) frames.observe(4000, true);
    expect(frames.paintGap).toBe(1500);
    for (let i = 0; i < 15; i++) frames.observe(16, true);
    expect([frames.pixelRatioCap, frames.paintGap]).toEqual([1, 0]);
  });

  it('sleeps only until the next idle update, accounting for elapsed frames and old rAF timestamps', () => {
    const frames = new FrameBudget(true);
    const gap = frames.idleGap(true, false);
    const at60 = frames.sleepUntil(100, false, gap, 32);
    expect(at60).toBeCloseTo(100 + (3.5 * 1000) / 60);
    expect(frames.sleepUntil(100, true, gap, 32)).toBeCloseTo(at60 + 1000 / 60);
    frames.observe(1000 / 120, false);
    expect(frames.sleepUntil(100, false, gap, gap)).toBeCloseTo(100 + (11.5 * 1000) / 120);
  });
});
