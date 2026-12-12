import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { BoardStage } from '../src/games/board/BoardStage';

const host = document.createElement('div');

afterEach(async () => {
  await act(() => render(null, host));
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('measures the board once per frame outside resize delivery and cancels work on unmount', async () => {
  vi.useFakeTimers();
  let resize!: () => void;
  const disconnect = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe() {}
      disconnect = disconnect;
    },
  );
  await act(() => render(<BoardStage top="A" bottom="B" board={() => 'board'} />, host));
  const stage = host.querySelector<HTMLElement>('.bk-stage')!;
  const width = vi.fn(() => 320);
  Object.defineProperties(stage, { clientWidth: { get: width }, clientHeight: { value: 480 } });
  resize();
  resize();
  expect(width).not.toHaveBeenCalled();
  await act(() => {
    vi.advanceTimersToNextFrame();
  });
  expect(width).toHaveBeenCalledTimes(1);
  expect(stage.hasAttribute('data-compact')).toBe(true);
  expect(stage.textContent).toContain('board');

  resize();
  await act(() => render(null, host));
  vi.advanceTimersToNextFrame();
  expect(disconnect).toHaveBeenCalledOnce();
  expect(width).toHaveBeenCalledTimes(1);
});
