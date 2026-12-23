import { signal } from '@preact/signals';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { visibleInterval } from '../src/lib/visible-tick';

describe('visibleInterval', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('ticks on its own while nothing holds it', () => {
    const update = vi.fn();
    const stop = visibleInterval(update, 150);
    vi.advanceTimersByTime(450);
    expect(update).toHaveBeenCalledTimes(3);
    stop();
    vi.advanceTimersByTime(450);
    expect(update).toHaveBeenCalledTimes(3);
  });

  it('stops while a full-screen view covers the page and runs once at once when it goes', () => {
    const hold = signal(false);
    const update = vi.fn();
    const stop = visibleInterval(update, 150, hold);
    vi.advanceTimersByTime(300);
    expect(update).toHaveBeenCalledTimes(2);
    hold.value = true;
    vi.advanceTimersByTime(3000);
    expect(update).toHaveBeenCalledTimes(2);
    hold.value = false;
    expect(update).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(300);
    expect(update).toHaveBeenCalledTimes(5);
    stop();
  });

  it('does not start while it is covered from the beginning, and lets go of the signal when stopped', () => {
    const hold = signal(true);
    const update = vi.fn();
    const stop = visibleInterval(update, 150, hold);
    vi.advanceTimersByTime(1500);
    expect(update).not.toHaveBeenCalled();
    stop();
    hold.value = false;
    vi.advanceTimersByTime(1500);
    expect(update).not.toHaveBeenCalled();
  });
});
