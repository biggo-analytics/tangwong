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

const tk = (id: number, over: Record<string, unknown> = {}) => ({
  id,
  kind: 'assign' as const,
  board: 4,
  card: 9,
  actor: 'u2',
  at: Date.now(),
  read: false,
  ...over,
});
const give = (items: ReturnType<typeof tk>[], off: ('assign' | 'mention' | 'due' | 'update')[] = []) =>
  act(() => {
    house.tasks.notices.value = { items, unread: items.filter((i) => !i.read).length, off };
  });

it('shows task notices with the right words, counts them and opens the board and card on a click', () => {
  const asked: (object | string)[] = [];
  vi.spyOn(house.tasks, 'markRead').mockImplementation((ids) => void asked.push({ read: ids ?? 'all' }));
  vi.spyOn(house.tasks, 'loadNotices').mockImplementation(() => void asked.push('load'));
  give([tk(1), tk(2, { kind: 'mention', actor: 'u3' }), tk(3, { kind: 'due', actor: '' })]);
  house.tasks.boards.value = [
    { id: 4, name: 'งานทีม', color: '', vis: 'members', tpl: false, role: 'admin', members: 2, cards: 1, watch: false },
  ];
  expect(house.unseen.value).toBe(3);
  act(() =>
    render(
      <BellPanel house={house} onGo={onGo} onClose={onClose} nameOf={(u) => ({ u2: 'ตุ่น', u3: 'ใบเตย' })[u]} />,
      host,
    ),
  );
  expect(asked).toContain('load');
  // shown is read: the server is told, the dots stay
  expect(asked).toContainEqual({ read: 'all' });
  expect(host.querySelectorAll('.bp-dot')).toHaveLength(3);
  const rows = items().map((i) => i.textContent);
  expect(rows.some((t) => t?.includes('ตุ่น') && t.includes('มอบหมายงานให้คุณ · งานทีม'))).toBe(true);
  expect(rows.some((t) => t?.includes('ใบเตย') && t.includes('กล่าวถึงคุณในความคิดเห็น'))).toBe(true);
  expect(rows.some((t) => t?.includes('งานของคุณใกล้ครบกำหนด'))).toBe(true);
  // the งาน filter keeps only these
  house.notify('a', 'dm');
  click('งาน');
  expect(items()).toHaveLength(3);
  const first = items().find((i) => i.textContent?.includes('ตุ่น')) as HTMLElement;
  act(() => first.click());
  expect(onGo).toHaveBeenCalledWith({ k: 'task', board: 4, card: 9 });
  expect(onClose).toHaveBeenCalled();
});

it('asks once for the names of the boards when a task notice needs one', () => {
  const load = vi.spyOn(house.tasks, 'loadBoards').mockImplementation(() => undefined);
  show();
  expect(load).not.toHaveBeenCalled();
  give([tk(1, { actor: 'sys:meet' })]);
  give([tk(2), tk(1, { actor: 'sys:meet' })]);
  expect(load).toHaveBeenCalledOnce();
  act(() => {
    house.tasks.boards.value = [
      { id: 4, name: 'งานทีม', color: '', vis: 'house', tpl: false, role: 'member', members: 2, cards: 1, watch: false },
    ];
  });
  expect(items().some((i) => i.textContent?.includes('ผู้ช่วยประชุมมอบหมายงานให้คุณ · งานทีม'))).toBe(true);
  expect(load).toHaveBeenCalledOnce();
});

it('has a งาน group in the settings with a switch per kind that tells the server', () => {
  const set = vi.spyOn(house.tasks, 'setNotify').mockImplementation(() => undefined);
  give([], ['due']);
  show();
  click('ตั้งค่าแจ้งเตือน');
  const box = (label: string) =>
    [...host.querySelectorAll('label')].find((l) => l.textContent?.includes(label))!.querySelector('input')!;
  expect(host.textContent).toContain('งาน');
  expect(box('มอบหมายงานให้ฉัน').checked).toBe(true);
  expect(box('งานใกล้ครบกำหนด').checked).toBe(false);
  act(() => box('มอบหมายงานให้ฉัน').click());
  expect(set).toHaveBeenCalledWith('assign', false);
  act(() => box('งานใกล้ครบกำหนด').click());
  expect(set).toHaveBeenCalledWith('due', true);
});

it('reads one task notice on a click and marks the rest when all are read', () => {
  const read = vi.spyOn(house.tasks, 'markRead').mockImplementation(() => undefined);
  vi.spyOn(house.tasks, 'loadNotices').mockImplementation(() => undefined);
  give([tk(5, { read: true })]);
  show();
  expect(read).not.toHaveBeenCalled(); // nothing unread: nothing to tell the server
  act(() => (items()[0] as HTMLElement).click());
  expect(read).not.toHaveBeenCalled();
  expect(onGo).toHaveBeenCalledWith({ k: 'task', board: 4, card: 9 });
});

it('opens the request a leave notice is about', () => {
  const onLeave = vi.fn();
  house.lvNotices.value = {
    items: [{ id: 1, kind: 'wait', req: 7, actor: 'มด', text: 'มด ขอลาพักร้อน', at: Date.now(), read: false }],
    unread: 1,
  };
  act(() => render(<BellPanel house={house} onGo={onGo} onLeave={onLeave} onClose={onClose} />, host));
  act(() => (items()[0] as HTMLElement).click());
  expect(onLeave).toHaveBeenCalledWith(7);
  expect(onClose).toHaveBeenCalled();
});

it('opens the appointment a notice of the calendar is about, at the time it names', () => {
  const send = vi.spyOn(house, 'send').mockImplementation(() => undefined);
  house.calNotices.value = {
    items: [
      { id: 3, kind: 'edit', item: 12, own: '2027-01-11', text: 'มด เลื่อนประชุมทีม', at: Date.now(), read: false },
      { id: 2, kind: 'yes', item: 9, text: 'ต้น จะมา ทานข้าว', at: Date.now() - 1000, read: true },
    ],
    unread: 1,
  };
  expect(house.unseen.value).toBe(1);
  show();
  // shown is read, and the dot stays until the bell is closed
  expect(send).toHaveBeenCalledWith({ t: 'cal', req: 0, action: { op: 'read' } });
  expect(items().map((i) => !!i.querySelector('.bp-dot'))).toEqual([true, false]);
  act(() => (items()[0] as HTMLElement).click());
  expect(onGo).toHaveBeenCalledWith({ k: 'cal', id: 12, own: '2027-01-11' });
  expect(onClose).toHaveBeenCalled();
});
