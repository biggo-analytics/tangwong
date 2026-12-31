import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FridgeMenu } from '../src/ui/FridgeMenu';
import type { World } from '../src/world/engine';

const host = document.createElement('div');
const world = { closeFridge: vi.fn(), takeFromFridge: vi.fn() };
const row = (name: string) =>
  [...host.querySelectorAll<HTMLElement>('[role=option]')].find((r) => r.textContent === name)!;
const chosen = () => host.querySelector('[aria-selected=true]')?.textContent;

/** Press a key on `on`; true when it reached the element, that is when the menu left it alone. */
function press(key: string, on: Element = document.body, code = key) {
  const seen = vi.fn();
  on.addEventListener('keydown', seen);
  const e = new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true });
  act(() => void on.dispatchEvent(e));
  on.removeEventListener('keydown', seen);
  return { reached: seen.mock.calls.length === 1, prevented: e.defaultPrevented };
}

beforeEach(() => {
  document.body.append(host);
  act(() => render(<FridgeMenu world={world as unknown as World} />, host));
});
afterEach(() => {
  act(() => render(null, host));
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

it('takes the arrows, E and Esc from the page while it is open', () => {
  expect(chosen()).toBe('เบียร์');
  expect(press('ArrowRight')).toEqual({ reached: false, prevented: true });
  expect(chosen()).toBe('ข้าวโพด');
  // E by its place on the keyboard: with a Thai layout it types another letter
  expect(press('ำ', document.body, 'KeyE')).toEqual({ reached: false, prevented: true });
  expect(world.takeFromFridge).toHaveBeenCalledExactlyOnceWith('corn');
  expect(press('Escape')).toEqual({ reached: false, prevented: true });
  expect(world.closeFridge).toHaveBeenCalledOnce();
  expect(press('s', document.body, 'KeyS')).toEqual({ reached: true, prevented: false });
});

it('leaves every key to the field somebody is typing in and to a window on top', () => {
  const field = document.createElement('textarea');
  document.body.append(field);
  for (const [key, code] of [
    ['e', 'KeyE'],
    ['ำ', 'KeyE'],
    ['Enter', 'Enter'],
    ['ArrowLeft', 'ArrowLeft'],
    ['Escape', 'Escape'],
  ] as const)
    expect(press(key, field, code), key).toEqual({ reached: true, prevented: false });
  const window = document.createElement('div');
  window.className = 'modal-wrap';
  document.body.append(window);
  expect(press('Escape')).toEqual({ reached: true, prevented: false });
  window.hidden = true;
  expect(press('ArrowDown')).toEqual({ reached: false, prevented: true });
  expect(world.takeFromFridge).not.toHaveBeenCalled();
  expect(world.closeFridge).not.toHaveBeenCalled();
});

it('presses the close button with Enter, and chooses the row reached with Tab', () => {
  const close = host.querySelector<HTMLElement>('.fridge-x')!;
  // not prevented: the browser clicks the button. Not reached: the house does not open its chat with the same key
  expect(press('Enter', close)).toEqual({ reached: false, prevented: false });
  expect(world.takeFromFridge).not.toHaveBeenCalled();
  act(() => row('กล้วย').focus());
  expect(chosen()).toBe('กล้วย');
  expect(press('Enter', row('กล้วย'))).toEqual({ reached: false, prevented: true });
  expect(world.takeFromFridge).toHaveBeenCalledExactlyOnceWith('banana');
});

it('chooses the row a mouse moves over, not the one it opened under', () => {
  act(() => void row('แครอต').dispatchEvent(new MouseEvent('mouseenter')));
  expect(chosen()).toBe('เบียร์');
  act(() => void row('แครอต').dispatchEvent(new MouseEvent('mousemove', { bubbles: true })));
  expect(chosen()).toBe('แครอต');
});
