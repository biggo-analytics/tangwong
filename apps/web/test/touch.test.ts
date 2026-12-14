import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Joystick } from '../src/ui/Touch';
import type { World } from '../src/world/engine';

let host: HTMLDivElement;
let base: HTMLDivElement;
const setStick = vi.fn();
const pointer = (event: string, id: number, x: number, y = 50) =>
  base.dispatchEvent(new PointerEvent(event, { pointerId: id, clientX: x, clientY: y, button: 0 }));

beforeEach(async () => {
  host = document.createElement('div');
  document.body.append(host);
  setStick.mockClear();
  await act(() => render(h(Joystick, { world: { setStick } as unknown as World }), host));
  base = host.querySelector('.joy')!;
  vi.spyOn(base, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 100));
});
afterEach(async () => {
  await act(() => render(null, host));
  host.remove();
  vi.restoreAllMocks();
});

it('scales the stick with its base and reads layout only once per drag', () => {
  pointer('pointerdown', 1, 70);
  expect(setStick).toHaveBeenLastCalledWith(0.5, 0);
  pointer('pointermove', 1, 110, 130);
  expect(setStick).toHaveBeenLastCalledWith(0.6, 0.8);
  pointer('pointerdown', 2, 0);
  pointer('pointermove', 2, 0);
  pointer('pointerup', 2, 0);
  expect(setStick).toHaveBeenCalledTimes(2);
  expect(base.getBoundingClientRect).toHaveBeenCalledOnce();
  pointer('pointerup', 1, 0);
  expect(setStick).toHaveBeenLastCalledWith(0, 0);
  expect(base.classList.contains('on')).toBe(false);
});

it('stops on interruption and ignores old pointer movement after rotation', () => {
  for (const event of ['blur', 'resize', 'visibilitychange', 'lostpointercapture', 'pointercancel']) {
    pointer('pointerdown', 1, 100);
    if (event === 'blur' || event === 'resize') window.dispatchEvent(new Event(event));
    else if (event === 'visibilitychange') document.dispatchEvent(new Event(event));
    else pointer(event, 1, 100);
    pointer('pointermove', 1, 90);
    expect(setStick).toHaveBeenLastCalledWith(0, 0);
    expect(base.querySelector('i')!.style.transform).toBe('');
  }
});
