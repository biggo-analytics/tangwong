import { DEFAULT_LOOK, DND_FOREVER } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { dndBarText, dndClock, dndNote, dndOn, dndUntil } from '../src/lib/dnd';
import { HouseSession } from '../src/lib/house';
import { me } from '../src/lib/store';
import { DndBar, DndMenu } from '../src/ui/Dnd';

const root = document.createElement('div');
let house: HouseSession;
let send: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 25, 22, 30));
  document.body.append(root);
  me.value = { uid: 'self', name: 'ฉัน', look: DEFAULT_LOOK };
  house = new HouseSession('abcdefghij', 'self');
  house.status.value = 'open';
  send = vi.spyOn(house, 'send').mockImplementation(() => {});
  dndUntil.value = 0;
  dndClock.value = Date.now();
});
afterEach(() => {
  act(() => render(null, root));
  root.remove();
  vi.useRealTimers();
});

it('the menu sends the end time of the chosen length, and the morning choice is 08:00 tomorrow', () => {
  const done = vi.fn();
  act(() => render(<DndMenu house={house} onDone={done} />, root));
  const chip = (name: string) =>
    [...root.querySelectorAll<HTMLButtonElement>('.dnd-chip')].find((b) => b.textContent === name)!;
  act(() => chip('30 นาที').click());
  expect(send).toHaveBeenLastCalledWith({ t: 'dnd', until: Date.now() + 30 * 60_000 });
  act(() => chip('1 ชั่วโมง').click());
  expect(send).toHaveBeenLastCalledWith({ t: 'dnd', until: Date.now() + 3600_000 });
  act(() => chip('ถึงพรุ่งนี้เช้า').click());
  expect(send).toHaveBeenLastCalledWith({ t: 'dnd', until: new Date(2026, 11, 26, 8, 0).getTime() });
  act(() => chip('จนกว่าจะปิด').click());
  expect(send).toHaveBeenLastCalledWith({ t: 'dnd', until: DND_FOREVER });
  expect(done).toHaveBeenCalledTimes(4);
});

it('shows the bar with the minutes left only while it is on, counts down and turns it off', () => {
  act(() => render(<DndBar house={house} />, root));
  expect(root.querySelector('.dndbar')).toBeNull();
  act(() => {
    dndUntil.value = Date.now() + 52 * 60_000;
  });
  expect(root.querySelector('.dndbar')?.textContent).toContain('ห้ามรบกวน · เหลือ 52 นาที');
  act(() => {
    vi.advanceTimersByTime(10 * 60_000);
  });
  expect(root.querySelector('.dndbar')?.textContent).toContain('เหลือ 42 นาที');
  act(() => root.querySelector<HTMLButtonElement>('.dndbar button')!.click());
  expect(send).toHaveBeenLastCalledWith({ t: 'dnd', until: 0 });
  // the house answers with the new state: the bar goes
  act(() => {
    dndUntil.value = 0;
  });
  expect(root.querySelector('.dndbar')).toBeNull();
});

it('ends by itself when its time comes, with nothing sent', () => {
  act(() => {
    dndUntil.value = Date.now() + 60_000;
  });
  act(() => render(<DndBar house={house} />, root));
  expect(root.querySelector('.dndbar')).not.toBeNull();
  expect(dndOn()).toBe(true);
  act(() => {
    vi.advanceTimersByTime(61_000);
  });
  expect(root.querySelector('.dndbar')).toBeNull();
  expect(dndOn()).toBe(false);
  expect(send).not.toHaveBeenCalled();
});

it('texts: a friend is quiet until a time, or until they turn it off; long settings show the end time', () => {
  const now = Date.now();
  expect(dndNote(undefined, now)).toBe('');
  expect(dndNote(now - 1, now)).toBe('');
  expect(dndNote(new Date(2026, 11, 25, 23, 41).getTime(), now)).toBe('ห้ามรบกวนอยู่ ถึง 23:41');
  expect(dndNote(DND_FOREVER, now)).toBe('ห้ามรบกวนอยู่');
  expect(dndBarText(DND_FOREVER, now)).toBe('ห้ามรบกวน · จนกว่าจะปิด');
  expect(dndBarText(new Date(2026, 11, 26, 8, 0).getTime(), now)).toBe('ห้ามรบกวน · ถึง 08:00');
});

it('my own state follows the house: welcome and a state of one of my tabs set it, a friend does not', () => {
  const h = house as unknown as { handle(m: unknown): void };
  const peer = (sid: number, uid: string) => ({
    sid,
    uid,
    name: uid,
    look: DEFAULT_LOOK,
    x: 0,
    y: 0,
    dir: 'down',
    zone: 'yard',
    status: 'free',
  });
  const until = Date.now() + 3600_000;
  act(() =>
    h.handle({
      v: 1,
      t: 'welcome',
      sid: 1,
      dnd: until,
      house: { id: 'abcdefghij', name: 'บ้าน', owner: 'self' },
      role: 'owner',
      peers: [peer(2, 'other'), peer(3, 'self')],
      chat: [],
    }),
  );
  expect(dndUntil.value).toBe(until);
  act(() => h.handle({ v: 1, t: 'state', sid: 2, dnd: until + 5 }));
  expect(dndUntil.value).toBe(until);
  act(() => h.handle({ v: 1, t: 'state', sid: 3, dnd: 0 }));
  expect(dndUntil.value).toBe(0);
});
