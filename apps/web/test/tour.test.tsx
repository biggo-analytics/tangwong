import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { markTourSeen, replayTour, TOUR_KEY, tourOpen, tourSeen, tourSteps } from '../src/lib/tour';
import { Tour } from '../src/ui/Tour';

const host = document.createElement('div');
const world = { selfScreen: () => ({ x: 100, y: 200 }) } as never;
const rect = (x: number, y: number) =>
  ({ left: x, top: y, width: 40, height: 40, right: x + 40, bottom: y + 40 }) as DOMRect;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  tourOpen.value = false;
  document.body.append(host);
  for (const [label, x] of [
    ['ไมค์', 10],
    ['กล้อง', 60],
    ['แชท', 110],
    ['กิจกรรมในบ้าน', 160],
  ] as const) {
    const b = document.createElement('button');
    b.setAttribute('aria-label', label);
    b.setAttribute('data-tour-test', '');
    b.getBoundingClientRect = () => rect(x, 500);
    document.body.append(b);
  }
  const bell = document.createElement('button');
  bell.className = 'bell';
  bell.setAttribute('data-tour-test', '');
  bell.getBoundingClientRect = () => rect(300, 20);
  document.body.append(bell);
  const bar = document.createElement('div');
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('data-tour-test', '');
  document.body.append(bar);
  for (const b of document.querySelectorAll('button[aria-label]')) bar.append(b);
  const cv = document.createElement('canvas');
  // the map canvas, by its id: the page has other canvases
  cv.id = 'wc';
  cv.setAttribute('data-tour-test', '');
  cv.getBoundingClientRect = () => new DOMRect(0, 0, 390, 700);
  document.body.append(cv);
});
afterEach(() => {
  act(() => render(null, host));
  for (const el of document.querySelectorAll('[data-tour-test]')) el.remove();
  host.remove();
  vi.useRealTimers();
});

const show = (blocked = false) => act(() => render(<Tour world={world} blocked={blocked} />, host));
const press = (label: string) =>
  act(() => void ([...host.querySelectorAll('button')].find((b) => b.textContent === label) as HTMLElement).click());

it('remembers that it was seen, replays, and words the touch steps with taps and drags', () => {
  expect(tourSeen()).toBe(false);
  markTourSeen();
  expect(tourSeen()).toBe(true);
  expect(localStorage.getItem(TOUR_KEY)).toBe('true');
  replayTour();
  expect(tourOpen.value).toBe(true);
  const desktop = tourSteps(false);
  const phone = tourSteps(true);
  expect(desktop).toHaveLength(5);
  expect(phone).toHaveLength(5);
  expect(phone[0]?.text).not.toBe(desktop[0]?.text);
  expect(phone[1]?.text).toContain('นิ้วเดียว');
  expect(desktop[1]?.text).toContain('เมาส์');
});

it('starts by itself on a first visit, walks the five steps and is never shown again', () => {
  show();
  expect(host.querySelector('.tour')).toBeNull();
  act(() => void vi.advanceTimersByTime(1600));
  expect(host.querySelector('.tour')).not.toBeNull();
  expect(tourSeen()).toBe(true);
  expect(host.querySelectorAll('.tour-steps i')).toHaveLength(5);
  for (let i = 0; i < 4; i++) press('ต่อไป');
  expect(host.querySelector('h5')?.textContent).toBe('กิจกรรมในบ้าน');
  press('เริ่มเลย');
  expect(host.querySelector('.tour')).toBeNull();
  act(() => render(null, host));
  show();
  act(() => void vi.advanceTimersByTime(3000));
  expect(host.querySelector('.tour')).toBeNull();
});

it('skips from any step, and rings the bell beside the chat button', () => {
  show();
  act(() => void vi.advanceTimersByTime(1600));
  press('ต่อไป');
  press('ต่อไป');
  press('ต่อไป');
  expect(host.querySelector('h5')?.textContent).toBe('แชทและกระดิ่ง');
  expect(host.querySelectorAll('.tour-ring')).toHaveLength(1);
  press('ข้าม');
  expect(host.querySelector('.tour')).toBeNull();
});

it('does not start while something else is on the screen, and starts once it is free', () => {
  show(true);
  act(() => void vi.advanceTimersByTime(5000));
  expect(host.querySelector('.tour')).toBeNull();
  expect(tourSeen()).toBe(false);
  show(false);
  act(() => void vi.advanceTimersByTime(1600));
  expect(host.querySelector('.tour')).not.toBeNull();
});

it('Escape closes it, and a replay from the menu starts at the first step', () => {
  markTourSeen();
  show();
  act(() => void replayTour());
  expect(host.querySelector('h5')?.textContent).toBe('ยินดีต้อนรับสู่บ้าน');
  act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' })));
  expect(host.querySelector('.tour')).toBeNull();
});
