import { houseDay } from '@tangwong/protocol';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { useHouseDay } from '../src/ui/Journal';

it('changes days at Thai midnight on the house clock and refreshes a suspended tab only while open', async () => {
  vi.useFakeTimers();
  const root = document.createElement('div');
  const house = new HouseSession('abcdefghij', 'me');
  const midnight = Date.parse('2026-12-13T17:00:00Z');
  const offset = 3_600_000;
  vi.setSystemTime(midnight - offset - 1_000);
  vi.spyOn(house, 'serverNow').mockImplementation(() => Date.now() + offset);
  const Clock = ({ open }: { open: boolean }) => h('span', {}, String(useHouseDay(house, open)));
  try {
    await act(() => render(h(Clock, { open: true }), root));
    const today = houseDay(midnight);
    expect(root.textContent).toBe(String(today - 1));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_100);
    });
    expect(root.textContent).toBe(String(today));
    vi.setSystemTime(midnight - offset + 2 * 86_400_000);
    await act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(root.textContent).toBe(String(today + 2));
    await act(() => render(h(Clock, { open: false }), root));
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    await act(() => render(null, root));
    vi.useRealTimers();
    vi.restoreAllMocks();
  }
});
