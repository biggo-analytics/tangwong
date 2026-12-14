import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { pollWhileVisible } from '../src/lib/poll';
import { useVisibleTick } from '../src/lib/visible-tick';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('suspends hidden polling, catches up once, and never schedules after disposal', async () => {
  vi.useFakeTimers();
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const visibility = (value: boolean) => {
    hidden.mockReturnValue(value);
    document.dispatchEvent(new Event('visibilitychange'));
  };
  let finish!: () => void;
  const refresh = vi
    .fn(async () => {})
    .mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
  const stop = pollWhileVisible(refresh, 1000);
  await vi.advanceTimersByTimeAsync(3000);
  expect(refresh).toHaveBeenCalledTimes(1);
  finish();
  await vi.advanceTimersByTimeAsync(1000);
  expect(refresh).toHaveBeenCalledTimes(2);
  visibility(true);
  await vi.advanceTimersByTimeAsync(6000);
  expect(vi.getTimerCount()).toBe(0);
  expect(refresh).toHaveBeenCalledTimes(2);
  visibility(false);
  expect(refresh).toHaveBeenCalledTimes(3);
  stop();
  visibility(false);
  await vi.advanceTimersByTimeAsync(3000);
  expect(refresh).toHaveBeenCalledTimes(3);
  expect(vi.getTimerCount()).toBe(0);
});

it('suspends polling offline, resumes once when overdue and removes network listeners on disposal', async () => {
  vi.useFakeTimers();
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const refresh = vi.fn(async () => {});
  const stop = pollWhileVisible(refresh, 1000);
  expect(refresh).not.toHaveBeenCalled();
  const network = (value: boolean) => {
    online.mockReturnValue(value);
    window.dispatchEvent(new Event(value ? 'online' : 'offline'));
  };
  network(true);
  await vi.advanceTimersByTimeAsync(500);
  expect(refresh).toHaveBeenCalledOnce();
  network(false);
  expect(vi.getTimerCount()).toBe(0);
  await vi.advanceTimersByTimeAsync(10_000);
  network(true);
  network(true);
  expect(refresh).toHaveBeenCalledTimes(2);
  stop();
  await vi.advanceTimersByTimeAsync(1500);
  network(true);
  expect(refresh).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});

it('redraws once on resume, stops while inactive, and releases the visibility listener when unmounted', async () => {
  vi.useFakeTimers();
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  const root = document.createElement('div');
  const update = vi.fn();
  function Label({ ms }: { ms: number | null }) {
    useVisibleTick(ms);
    update();
    return null;
  }
  const visibility = (value: boolean) =>
    act(() => {
      hidden.mockReturnValue(value);
      document.dispatchEvent(new Event('visibilitychange'));
    });
  const show = (ms: number | null) => act(() => render(h(Label, { ms }), root));
  await show(1000);
  expect(vi.getTimerCount()).toBe(0);
  await visibility(false);
  expect(update).toHaveBeenCalledTimes(2);
  await act(() => {
    vi.advanceTimersByTime(1000);
  });
  expect(update).toHaveBeenCalledTimes(3);
  await visibility(true);
  expect(vi.getTimerCount()).toBe(0);
  await show(null);
  await visibility(false);
  expect(vi.getTimerCount()).toBe(0);
  await show(500);
  expect(vi.getTimerCount()).toBe(1);
  await act(() => render(null, root));
  await visibility(true);
  await visibility(false);
  expect(vi.getTimerCount()).toBe(0);
});
