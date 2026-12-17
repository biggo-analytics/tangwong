import { meetInitial, meetView } from '@tangwong/meeting';
import { DEFAULT_LOOK } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SFX } from '../src/art/art.js';
import { HouseSession } from '../src/lib/house';
import { LocalMedia } from '../src/lib/media';
import { Mesh } from '../src/lib/rtc';
import { me, toasts } from '../src/lib/store';
import { MeetCard, MeetingHud, MeetingRoom, type MeetTab } from '../src/ui/Meeting';

const host = document.createElement('div');
const alice = { uid: 'alice', name: 'อลิส', look: DEFAULT_LOOK };
const bob = { uid: 'bob', name: 'บ็อบ' };
let house: HouseSession;
const button = (label: string) =>
  [...host.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent?.trim()) === label);
const click = (label: string) => act(() => button(label)!.click());
const type = (selector: string, value: string) =>
  act(() => {
    const el = host.querySelector<HTMLInputElement>(selector)!;
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
const unmount = () => act(() => render(null, host));
const controls = () => ({ house, members: [], onMode: vi.fn(), onTab: vi.fn(), onLock: vi.fn(), onLeave: vi.fn() });
const hud = (tab: MeetTab) =>
  act(() => render(<MeetingHud {...controls()} media={new LocalMedia()} tab={tab} onBoard={vi.fn()} />, host));

beforeEach(() => {
  vi.useFakeTimers();
  document.body.append(host);
  me.value = alice;
  house = new HouseSession('home', alice.uid);
  house.meet.value = meetView(meetInitial(), Date.now());
  vi.spyOn(house, 'send');
});
afterEach(() => {
  unmount();
  house.close();
  host.remove();
  me.value = undefined;
  toasts.value = [];
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('offers knocking to a visitor, unlocking to staff and online entry only with a valid room pass', () => {
  house.meet.value = { ...house.meet.value!, locked: { by: bob, at: Date.now() } };
  const actions = { house, onKnock: vi.fn(), onLock: vi.fn(), onEnter: vi.fn() };
  const card = (staff: boolean) =>
    act(() => render(<MeetCard {...actions} here={false} mode="room" staff={staff} />, host));
  card(false);
  click('เมนูของห้อง');
  expect(host.querySelectorAll('[role=menuitem]')).toHaveLength(1);
  click('เคาะประตู');
  expect(actions.onKnock).toHaveBeenCalledOnce();
  expect(host.querySelector('[role=menu]')).toBeNull();
  card(true);
  click('เมนูของห้อง');
  click('ปลดล็อก');
  expect(actions.onLock).toHaveBeenCalledExactlyOnceWith(false);
  house.setMeetPass('meet', Date.now() + 1000);
  card(false);
  click('เมนูของห้อง');
  click('ประชุมออนไลน์');
  expect(actions.onEnter).toHaveBeenCalledExactlyOnceWith('online');
  vi.advanceTimersByTime(1001);
  click('เมนูของห้อง');
  expect(button('ประชุมออนไลน์')).toBeUndefined();
  expect(button('เคาะประตู')).toBeDefined();
});

it('marks chat read only while expanded on a phone and pages from the oldest message', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  house.meetChat.value = [{ ...bob, id: 7, at: Date.now(), text: 'สวัสดี' }];
  house.meetChatMore.value = true;
  house.meetUnread.value = 1;
  hud('chat');
  expect(house.meetUnread.value).toBe(1);
  click('กางแผงห้องประชุม');
  expect(house.meetChatOpen).toBe(true);
  expect(house.meetUnread.value).toBe(0);
  click('ดูข้อความก่อนหน้า');
  expect(house.send).toHaveBeenCalledWith({ t: 'mt.chat.sync', before: 7 });
  type('input', '   ');
  expect(button('ส่ง')!.disabled).toBe(true);
  type('input', '  ขอบคุณ  ');
  click('ส่ง');
  expect(house.send).toHaveBeenLastCalledWith({ t: 'mt.chat', text: 'ขอบคุณ' });
  expect(host.querySelector('input')!.value).toBe('');
  click('พับแผงห้องประชุม');
  expect(house.meetChatOpen).toBe(false);
});

it('distinguishes board permissions from build permissions when editing tasks', () => {
  house.meet.value!.todo = [{ ...bob, id: 4, at: Date.now(), who: '', done: false, text: 'ส่งเอกสาร' }];
  house.roleDefs.value = [{ id: 'staff', name: 'Staff', color: '#abcdef', perms: ['build'] }];
  house.memberRoles.value = { alice: ['staff'] };
  hud('todo');
  expect(button('ลบ ส่งเอกสาร')).toBeUndefined();
  type('input[placeholder]', ' นัดหมาย ');
  type('[aria-label="ใครทำ"]', ' บ็อบ ');
  click('เพิ่ม');
  expect(house.send).toHaveBeenCalledWith({ t: 'mt.add', list: 'todo', text: 'นัดหมาย', who: 'บ็อบ' });
  act(() => host.querySelector<HTMLInputElement>('input[type=checkbox]')!.click());
  expect(house.send).toHaveBeenCalledWith({ t: 'mt.done', id: 4, done: true });
  act(() => {
    house.roleDefs.value = [{ ...house.roleDefs.value[0]!, perms: ['board'] }];
  });
  click('ลบ ส่งเอกสาร');
  expect(house.send).toHaveBeenCalledWith({ t: 'mt.del', id: 4 });
  act(() => {
    house.memberRoles.value = {};
  });
  expect(button('ลบ ส่งเอกสาร')).toBeUndefined();
});

it('checks scheduling permissions and submits the selected daily time and speaking order', () => {
  hud('standup');
  expect(button('ตั้งเวลา')).toBeUndefined();
  act(() => {
    house.role.value = 'owner';
  });
  click('ตั้งเวลา');
  type('input[type=time]', '09:30');
  click('บันทึก');
  expect(house.send).toHaveBeenCalledWith({ t: 'mt.config', daily: '09:30', days: [1, 2, 3, 4, 5], turnSecs: 90 });
  act(() => host.querySelector<HTMLInputElement>('input[type=checkbox]')!.click());
  click('เริ่ม Daily standup (1 คน)');
  expect(house.send).toHaveBeenLastCalledWith({ t: 'mt.start', secs: 90, shuffle: false });
});

it('catches up on resume, chimes once per turn and releases the visible timer', () => {
  const pop = vi.spyOn(SFX, 'pop').mockImplementation(() => {});
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const now = Date.now() - 59000;
  const order = [alice, bob].map((p) => ({ ...p, secs: null, skipped: false }));
  house.meet.value!.standup = { by: alice, order, at: 0, turnAt: now, startedAt: now, turnSecs: 60 };
  const visible = (show: boolean) =>
    act(() => {
      hidden.mockReturnValue(!show);
      document.dispatchEvent(new Event('visibilitychange'));
    });
  hud('standup');
  const timer = () => host.querySelector('[role=timer]')?.textContent;
  expect(timer()).toBe('0:59/1:00');
  visible(false);
  vi.advanceTimersByTime(2000);
  expect(timer()).toBe('0:59/1:00');
  expect(pop).not.toHaveBeenCalled();
  visible(true);
  expect(timer()).toBe('1:01/1:00');
  act(() => {
    vi.advanceTimersByTime(2000);
  });
  expect(pop).toHaveBeenCalledOnce();
  click('จบเลย');
  expect(house.send).not.toHaveBeenCalled();
  click('กดอีกครั้งเพื่อจบ');
  expect(house.send).toHaveBeenCalledExactlyOnceWith({ t: 'mt.end' });
  unmount();
  visible(true);
  expect(vi.getTimerCount()).toBe(0);
});

it('shows reactions briefly, syncs the whiteboard on entry and detaches both listeners', () => {
  const media = new LocalMedia();
  const mesh = new Mesh(house, media);
  try {
    act(() => render(<MeetingRoom {...controls()} tab="agenda" media={media} mesh={mesh} />, host));
    click('ยกมือ');
    expect(house.send).toHaveBeenCalledWith({ t: 'mt.hand', up: true });
    click('ส่งความรู้สึก');
    click('wave');
    expect(house.send).toHaveBeenCalledWith({ t: 'emote', e: 'wave' });
    act(() => house.onEmote!(house.sid.value, 'wave'));
    expect(host.querySelector('.vreact')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(2600);
    });
    expect(host.querySelector('.vreact')).toBeNull();
    click('ไวท์บอร์ด');
    expect(house.send).toHaveBeenCalledWith({ t: 'mt.wb.sync' });
    vi.mocked(house.send).mockClear();
    act(() => {
      house.sid.value++;
    });
    expect(house.send).toHaveBeenCalledExactlyOnceWith({ t: 'mt.wb.sync' });
    expect(house.onMeetStroke).toBeDefined();
    click('วิดีโอ');
    expect(house.onMeetStroke).toBeUndefined();
    unmount();
    expect(house.onEmote).toBeUndefined();
  } finally {
    mesh.closeAll();
    media.stopAll();
  }
});
