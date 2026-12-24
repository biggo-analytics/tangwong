import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { RoomNotifyMenu } from '../src/ui/RoomNotify';

const app = document.createElement('div');
app.className = 'app';
const header = document.createElement('header');
header.style.overflow = 'hidden';
app.append(header);
let house: HouseSession;
const button = () => header.querySelector('button[aria-haspopup="menu"]') as HTMLButtonElement;
const menu = () => document.querySelector('.rn-menu') as HTMLElement | null;

beforeEach(() => {
  document.body.append(app);
  house = new HouseSession('home', 'me');
  vi.spyOn(house, 'setRoomNotify').mockImplementation(() => {});
  act(() => render(<RoomNotifyMenu house={house} ch={0} />, header));
});
afterEach(() => {
  act(() => render(null, header));
  house.close();
  app.remove();
});

it('opens a themed menu outside the clipping header, marks the current choice and closes on a pick', () => {
  expect(menu()).toBeNull();
  act(() => button().click());
  const m = menu()!;
  // drawn into the app root, so the header (or the chat panel) cannot clip it
  expect(m.parentElement).toBe(app);
  expect(header.contains(m)).toBe(false);
  expect(m.textContent).toContain('ตอนนี้: ตามค่าเริ่มต้น');
  const checked = [...m.querySelectorAll('[aria-checked="true"]')].map((e) => e.textContent);
  expect(checked).toEqual(['ตามค่าเริ่มต้น']);
  act(() => (m.querySelectorAll('button')[0] as HTMLButtonElement).click());
  expect(house.setRoomNotify).toHaveBeenCalledWith(0, 'all', undefined);
  expect(menu()).toBeNull();
});

it('closes on Escape and on a press outside', () => {
  act(() => button().click());
  act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
  expect(menu()).toBeNull();
  vi.useFakeTimers();
  act(() => button().click());
  act(() => void vi.runOnlyPendingTimers());
  act(() => void document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })));
  expect(menu()).toBeNull();
  vi.useRealTimers();
});
