import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { loadNotices } from '../src/lib/notices';
import { BellPanel } from '../src/ui/BellPanel';

vi.mock('../src/ui/Push', async (orig) => ({
  ...(await orig<typeof import('../src/ui/Push')>()),
  PushSwitch: () => <div data-push />,
}));

const host = document.createElement('div');
let house: HouseSession;
const onGo = vi.fn();
const onClose = vi.fn();
const show = () => act(() => render(<BellPanel house={house} onGo={onGo} onClose={onClose} />, host));
const items = () => [...host.querySelectorAll('.bp-item')];
const click = (label: string) =>
  act(
    () =>
      void (
        [...host.querySelectorAll('button')].find(
          (b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label,
        ) as HTMLElement
      ).click(),
  );

beforeEach(() => {
  localStorage.clear();
  document.body.append(host);
  house = new HouseSession('home', 'me');
  onGo.mockClear();
  onClose.mockClear();
});
afterEach(() => {
  act(() => render(null, host));
  house.close();
  host.remove();
});

it('lists notices by day with an unread dot, counts them and goes to the target on a click', () => {
  house.notify('ตุ่น ส่งข้อความส่วนตัวถึงคุณ', 'dm', { who: 'ตุ่น', uid: 'u9', target: { k: 'conv', dm: 'u9' } });
  house.notify('Daily standup เริ่มแล้ว', 'event');
  expect(house.unseen.value).toBe(2);
  show();
  // shown is read: the count clears at once, the dots stay until the bell is closed
  expect(house.unseen.value).toBe(0);
  expect(host.querySelector('h4')?.textContent).toBe('วันนี้');
  expect(items()).toHaveLength(2);
  expect(host.querySelectorAll('.bp-dot')).toHaveLength(2);
  // the name is bold, the rest is the line under it
  const dm = items().find((i) => i.textContent?.includes('ตุ่น'))!;
  expect(dm.querySelector('b')?.textContent).toBe('ตุ่น');
  expect(dm.querySelector('small')?.textContent).toBe('ส่งข้อความส่วนตัวถึงคุณ');
  act(() => (dm as HTMLElement).click());
  expect(onGo).toHaveBeenCalledWith({ k: 'conv', dm: 'u9' });
  expect(onClose).toHaveBeenCalled();
  // the read state survives a reload
  expect(loadNotices('home', 'me').filter((n) => n.read)).toHaveLength(2);
  expect(new HouseSession('home', 'me').notices.value).toHaveLength(2);
});

it('filters by kind and reads everything at once', () => {
  house.notify('a', 'dm');
  house.notify('b', 'mention');
  house.notify('c', 'missed');
  show();
  click('@ถึงฉัน');
  expect(items().map((i) => i.textContent)).toEqual([expect.stringContaining('b')]);
  click('เรียกและชวน');
  expect(items()).toHaveLength(1);
  click('ข้อความ');
  expect(items()).toHaveLength(1);
  click('ทั้งหมด');
  expect(items()).toHaveLength(3);
  click('อ่านทั้งหมด');
  expect(house.unseen.value).toBe(0);
  expect(host.querySelectorAll('.bp-dot')).toHaveLength(0);
});

it('marks what arrives while open as read, and drops the dots on the next opening', () => {
  house.notify('a', 'dm');
  show();
  act(() => void house.notify('b', 'event'));
  expect(house.unseen.value).toBe(0);
  expect(host.querySelectorAll('.bp-dot')).toHaveLength(2);
  act(() => render(null, host));
  show();
  expect(host.querySelectorAll('.bp-dot')).toHaveLength(0);
});

it('opens the settings behind the gear, with the push switch and the room messages choice', () => {
  show();
  expect(host.textContent).toContain('ยังไม่มีแจ้งเตือน');
  click('ตั้งค่าแจ้งเตือน');
  expect(host.querySelector('[data-push]')).toBeTruthy();
  const box = [...host.querySelectorAll('label')]
    .find((l) => l.textContent?.includes('ข้อความในห้อง'))!
    .querySelector('input')!;
  expect(box.checked).toBe(true);
  act(() => box.click());
  expect(house.roomNotices.value).toBe(false);
  expect(localStorage.getItem('tw-notice-rooms')).toBe('false');
  click('กลับไปรายการแจ้งเตือน');
  expect(host.querySelector('.bp-filt')).toBeTruthy();
});
