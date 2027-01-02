import type { Stroke } from '@tangwong/protocol';
import { render } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { act } from 'preact/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { ERASER_WIDTH, type Pen } from '../src/lib/draw-pen';
import { useSketch } from '../src/ui/Board';

const root = document.createElement('div');
const ink: Pen = { color: 19, width: 5, erase: false };
const eraser: Pen = { ...ink, erase: true };
const send = vi.fn();
let remote: ((s: Stroke | null) => void) | undefined;
const pointer = (kind: string, x: number) => {
  const cv = root.querySelector('canvas')!;
  cv.dispatchEvent(new PointerEvent(kind, { pointerId: 1, clientX: x, clientY: 100 }));
};

function Surface({ pen, enabled, immediate }: { pen: Pen; enabled: boolean; immediate: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useSketch(ref, {
    enabled,
    pen,
    send,
    strokes: () => [],
    listen(fn) {
      remote = fn;
      return () => {
        remote = undefined;
      };
    },
  });
  useLayoutEffect(() => {
    ref.current!.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 1000);
    // Press in the commit that makes the new tool visible, before passive effects run.
    if (immediate) pointer('pointerdown', 20);
  }, [immediate, pen]);
  return <canvas ref={ref} />;
}

const show = (pen: Pen, enabled = true, immediate = false) =>
  act(() => render(<Surface pen={pen} enabled={enabled} immediate={immediate} />, root));
const finish = () => {
  pointer('pointermove', 80);
  pointer('pointerup', 80);
  pointer('lostpointercapture', 80);
};

afterEach(async () => {
  await act(() => render(null, root));
  send.mockClear();
});

it('sends the very first line after the drawer gets the pen and after choosing a colour', async () => {
  await show(ink, false);
  await show(ink, true, true);
  finish();
  await show({ ...ink, color: 1 }, true, true);
  finish();
  expect(send.mock.calls.map(([s]) => s)).toEqual([
    { c: 19, w: 5, e: false, p: [20, 100, 80, 100] },
    { c: 1, w: 5, e: false, p: [20, 100, 80, 100] },
  ]);
});

it('keeps an in-progress line when the pen changes and uses the new tool on the next press', async () => {
  await show(ink);
  const listener = remote;
  pointer('pointerdown', 20);
  await show(eraser);
  finish();
  pointer('pointerdown', 20);
  finish();
  expect(send.mock.calls.map(([s]) => s)).toEqual([
    { c: 19, w: 5, e: false, p: [20, 100, 80, 100] },
    { c: 19, w: ERASER_WIDTH, e: true, p: [20, 100, 80, 100] },
  ]);
  expect(remote).toBe(listener);
});

it('drops unfinished strokes on a remote clear or a turn change and detaches on unmount', async () => {
  await show(ink);
  pointer('pointerdown', 20);
  remote!(null);
  finish();
  pointer('pointerdown', 20);
  await show(ink, false);
  finish();
  pointer('pointerdown', 20);
  finish();
  expect(send).not.toHaveBeenCalled();
  await act(() => render(null, root));
  expect(remote).toBeUndefined();
});
