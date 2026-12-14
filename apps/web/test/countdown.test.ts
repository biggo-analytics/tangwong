import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { secondsLeft } from '../src/games/kit/hooks';
import { RING_STEP_MS, ringGone, TurnRing } from '../src/games/kit/TurnRing';
import { untilNextSecond, useCountdown } from '../src/lib/countdown';

/*
 * The game tables and draw & guess show the seconds left of a turn. They are drawn again when that number changes (once
 * a second, on the second), not four times a second; the turn ring drains on a timer, over the whole turn.
 */

let root: HTMLElement;
/** Let `ms` go by, drawing what the timers asked for. */
const tick = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
  root = document.createElement('div');
  document.body.append(root);
});
afterEach(async () => {
  await act(() => render(null, root));
  root.remove();
  vi.useRealTimers();
});

describe('untilNextSecond', () => {
  it('waits until just after the rounded-up seconds left change', () => {
    expect(untilNextSecond(10_000, 0)).toBe(1005);
    expect(untilNextSecond(10_000, 1)).toBe(1004);
    expect(untilNextSecond(12_345, 0)).toBe(350);
    expect(untilNextSecond(10_000, 9_999)).toBe(6);
    expect(untilNextSecond(10_000, 10_000)).toBeNull();
    expect(untilNextSecond(10_000, 12_000)).toBeNull();
    // and the number shown has changed by then
    for (const now of [0, 1, 345, 999, 5_432]) {
      const at = now + untilNextSecond(12_345, now)!;
      expect(secondsLeft(12_345, at)).toBe(secondsLeft(12_345, now)! - 1);
    }
  });
});

/** Render a countdown to `deadline`; returns how many times it was drawn and what it showed. */
async function countdown(deadline: number | null) {
  const shown: (number | null)[] = [];
  function Clock(p: { deadline: number | null }) {
    shown.push(secondsLeft(p.deadline, useCountdown(p.deadline)));
    return null;
  }
  await act(() => render(h(Clock, { deadline }), root));
  return { shown, again: (d: number | null) => act(() => render(h(Clock, { deadline: d }), root)) };
}

describe('useCountdown', () => {
  it('draws once a second, on the second, and stops at zero', async () => {
    const { shown } = await countdown(Date.now() + 3_500);
    expect(shown.at(-1)).toBe(4);
    const drawn = shown.length;
    await tick(499);
    expect(shown.length).toBe(drawn);
    await tick(10);
    expect(shown.at(-1)).toBe(3);
    for (const n of [2, 1, 0]) {
      await tick(1_000);
      expect(shown.at(-1)).toBe(n);
    }
    const done = shown.length;
    expect(done - drawn).toBe(4);
    await tick(10_000);
    expect(shown.length).toBe(done);
  });

  it('does not draw at all without a deadline, and catches up at once when one comes', async () => {
    const { shown, again } = await countdown(null);
    await tick(5_000);
    expect(shown.every((s) => s === null)).toBe(true);
    expect(shown.length).toBeLessThanOrEqual(2);
    await again(Date.now() + 20_000);
    expect(shown.at(-1)).toBe(20);
  });
});

describe('the turn ring', () => {
  it('is gone in proportion to the time used, and empty at the deadline or without one', () => {
    expect(ringGone(8_000, 8_000)).toBe(0);
    expect(ringGone(2_000, 8_000)).toBe(75);
    expect(ringGone(0, 8_000)).toBe(100);
    expect(ringGone(-5, 8_000)).toBe(100);
    expect(ringGone(0, 0)).toBe(100);
  });

  it('drains from full to empty over the whole turn, a step every RING_STEP_MS, and starts again with a new deadline', async () => {
    const gone = () => root.querySelector('rect')!.style.strokeDashoffset;
    const ring = (deadline: number | null, on = true) =>
      act(() => render(h(TurnRing, { deadline, on, label: 'เวลาของตา' }), root));
    const deadline = Date.now() + 8_000;
    await ring(deadline);
    expect(gone()).toBe('0.00');
    expect(root.querySelector('svg')!.getAttribute('aria-label')).toBe('เวลาของตา');
    await tick(4_000);
    expect(Number(gone())).toBeCloseTo(50, 0);
    // drawn again with the same deadline: it keeps going, it does not start over
    await ring(deadline);
    await tick(RING_STEP_MS);
    expect(Number(gone())).toBeGreaterThan(50);
    await tick(4_000);
    expect(gone()).toBe('100.00');
    // stopped at the deadline: no more steps
    const steps = vi.getTimerCount();
    expect(steps).toBe(0);
    // the next turn
    await ring(Date.now() + 6_000);
    expect(gone()).toBe('0.00');
    // not this seat's turn: back to the plain ring, which the CSS hides
    await ring(Date.now() + 6_000, false);
    expect(gone()).toBe('');
    // a turn without a deadline shows no ring
    await ring(null);
    expect(gone()).toBe('100.00');
  });
});
