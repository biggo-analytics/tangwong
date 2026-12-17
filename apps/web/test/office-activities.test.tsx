import { meetInitial, meetView } from '@tangwong/meeting';
import {
  DEFAULT_LOOK,
  type OfficeBooking,
  type OfficeStage,
  type OfficeTimer,
  type PeerInfo,
} from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SFX } from '../src/art/art.js';
import { HouseSession } from '../src/lib/house';
import { LocalMedia } from '../src/lib/media';
import { Mesh } from '../src/lib/rtc';
import { me, toasts } from '../src/lib/store';
import { MeetingRoom } from '../src/ui/Meeting';
import { OfficeActivities, OfficeStatus } from '../src/ui/OfficeActivities';

const host = document.createElement('div');
const self = { uid: 'first', name: 'ผู้ใช้', look: DEFAULT_LOOK };
const other = { uid: 'second', name: 'เพื่อน' };
const peer: PeerInfo = {
  ...other,
  look: DEFAULT_LOOK,
  sid: 2,
  role: 'member',
  x: 0,
  y: 0,
  zone: 'meet',
  dir: 'down',
  mic: false,
  cam: false,
  share: false,
  status: 'free',
  call: false,
  sit: true,
  lock: false,
  label: '',
  ring: 112,
  pair: 0,
  pose: '',
  carry: '',
};
const now = Date.UTC(2026, 11, 20, 0, 0);
const minute = 60000;
const timer: OfficeTimer = { ...self, id: 1, start: now, work: 15, rest: 5, rounds: 1, participants: [self] };
const booking: OfficeBooking = {
  ...other,
  id: 1,
  zone: 'meet',
  title: 'นัดทีม',
  start: now + 30 * minute,
  end: now + 90 * minute,
  attendees: [other.uid],
};
const stage: OfficeStage = { ...other, zone: 'meet', id: 9, title: 'เวทีทีม', until: now + 3600000, questions: [] };
const controls = { enter: vi.fn(), talk: vi.fn(), close: vi.fn() };
let house: HouseSession;
let media: LocalMedia;
const pane = (tab: string, zone = 'yard') =>
  act(() => render(<OfficeActivities members={[]} house={house} {...controls} tab={tab} zone={zone} />, host));
const status = (zone = 'yard') =>
  act(() => render(<OfficeStatus house={house} zone={zone} media={media} open={controls.close} />, host));
const type = (selector: string, value: string) =>
  act(() => {
    const el = host.querySelector<HTMLInputElement>(selector)!;
    el.value = value;
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });
const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!;
const click = (label: string) => act(() => button(label).click());
const setOffice = (change: Partial<typeof house.office.value>) =>
  act(() => {
    house.office.value = { ...house.office.value, ...change };
  });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  vi.clearAllMocks();
  me.value = self;
  document.body.append(host);
  house = new HouseSession('home', self.uid);
  house.roster.value = [peer];
  house.meet.value = meetView(meetInitial(), now);
  media = new LocalMedia();
  vi.spyOn(house, 'send');
});
afterEach(() => {
  act(() => render(null, host));
  host.remove();
  house.close();
  media.stopAll();
  me.value = undefined;
  toasts.value = [];
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('starts a custom focus round, joins an existing group and requires confirmation to stop it', () => {
  pane('cowork');
  type('select', '45');
  type('label:nth-child(2) select', '15');
  type('label:nth-child(3) select', '3');
  click('เริ่มจับเวลา');
  expect(house.send).toHaveBeenCalledWith({ t: 'office', action: { kind: 'start', work: 45, rest: 15, rounds: 3 } });
  setOffice({ timer: { ...timer, ...other, participants: [other] } });
  click('เข้าร่วมรอบ');
  expect(house.send).toHaveBeenCalledWith({ t: 'office', action: { kind: 'join', id: 1, on: true } });
  setOffice({ timer: { ...timer, ...other, participants: [other, self] } });
  click('ออกจากรอบ');
  expect(house.send).toHaveBeenCalledWith({ t: 'office', action: { kind: 'join', id: 1, on: false } });
  setOffice({ timer });
  click('หยุดจับเวลาทุกคน');
  click('ยืนยันหยุดจับเวลา');
  expect(house.send).toHaveBeenCalledWith({ t: 'office', action: { kind: 'stop', id: 1 } });
});

it('keeps the mini timer aligned to the server after sleep and rings exactly once at each boundary', () => {
  const pop = vi.spyOn(SFX, 'pop').mockImplementation(() => {});
  house.musicOffset = 15 * minute - 1000;
  setOffice({ timer });
  status();
  click('ทำงาน · 0:01');
  expect(controls.close).toHaveBeenCalledOnce();
  act(() => {
    vi.advanceTimersByTime(1000);
  });
  expect(host.textContent).toContain('พัก · 5:00');
  expect(pop).toHaveBeenCalledOnce();
  act(() => {
    vi.setSystemTime(now + 5 * minute);
    vi.advanceTimersByTime(1000);
  });
  expect(host.querySelector('button')).toBeNull();
  expect(pop).toHaveBeenCalledTimes(2);
});

it('shows a help request, connects directly to the requesting socket and hides expired requests', () => {
  pane('help');
  type('input', '  ช่วยดูหน่อย  ');
  click('ติดป้าย');
  expect(house.send).toHaveBeenCalledWith({ t: 'office', action: { kind: 'help', text: 'ช่วยดูหน่อย' } });
  const sign = { text: 'ขอความช่วยเหลือ', until: now + minute };
  setOffice({
    help: [
      { ...self, ...sign },
      { ...other, ...sign },
    ],
  });
  click('เก็บป้าย');
  expect(house.send).toHaveBeenCalledWith({ t: 'office', action: { kind: 'clear' } });
  click('เข้าไปช่วย');
  expect(controls.close).toHaveBeenCalledOnce();
  expect(controls.talk).toHaveBeenCalledWith(2);
  act(() => {
    vi.advanceTimersByTime(minute);
  });
  expect(host.querySelectorAll('article')).toHaveLength(0);
});

it('books in Bangkok time, reports overlaps, links the correct calendar slot and handles RSVP and cancellation', () => {
  pane('booking');
  type('[placeholder="เช่น ประชุมทีม"]', 'นัดทีม');
  type('input[type="datetime-local"]', '2026-12-20T07:30');
  type('select', '60');
  click('ยืนยันการจอง');
  expect(house.send).toHaveBeenCalledWith({
    t: 'office',
    action: { kind: 'book', zone: 'meet', title: booking.title, start: booking.start, end: booking.end },
  });
  setOffice({ bookings: [booking] });
  expect(button('ยืนยันการจอง').disabled).toBe(true);
  expect(host.textContent).toContain('ไม่ว่าง');
  const link = new URL(host.querySelector('a')!.href);
  expect(link.host).toBe('calendar.google.com');
  expect(link.searchParams.get('dates')).toBe('20261220T003000Z/20261220T013000Z');
  click('ลงชื่อเข้าร่วม');
  expect(house.send).toHaveBeenCalledWith({ t: 'office', action: { kind: 'attend', on: true, id: 1 } });
  click('เข้าห้องประชุม');
  expect(controls.enter).toHaveBeenCalledWith('meet');
  setOffice({ bookings: [{ ...booking, ...self }] });
  click('ยกเลิกการจอง');
  click('ยืนยันยกเลิกการจอง');
  expect(house.send).toHaveBeenCalledWith({ t: 'office', action: { kind: 'cancel', id: 1 } });
  type('input[type="datetime-local"]', '2025-01-01T01:00');
  expect(host.querySelector('[role=alert]')).not.toBeNull();
  act(() => {
    house.map.value = 'v2';
  });
  expect(host.textContent).toContain('เพิ่มห้องประชุม');
});

it('collects tasks across rooms using assignee IDs ahead of names, plus daily blockers and upcoming meetings', () => {
  const task = { ...other, id: 1, at: now, who: self.name, text: 'รวบรวมเอกสาร', done: false };
  const view = house.meet.value!;
  house.meet.value = {
    ...view,
    todo: [task, { ...task, id: 2, assignee: other.uid, text: 'งานของคนอื่น' }],
    updates: [{ ...self, day: view.day, at: now, yesterday: '', today: 'เตรียมข้อมูล', blockers: 'รอเอกสาร' }],
  };
  house.layout.value = {
    ...house.layout.value,
    rooms: [{ id: 4, name: 'ห้องเหนือ', meet: true, x: 30, y: 10, w: 8, h: 8, floor: 1, wall: 1 }],
  };
  house.meets.value = { rm4: { ...view, todo: [{ ...task, who: 'ชื่อเดิม', assignee: self.uid, text: 'ส่งข้อสรุป' }] } };
  house.events.value = [{ ...other, game: 'meeting', id: 3, note: 'ประชุมทีม', rsvp: {}, at: now }];
  setOffice({ bookings: [{ ...booking, attendees: [self.uid] }] });
  pane('dashboard');
  for (const text of [task.text, 'ส่งข้อสรุป', 'ห้องเหนือ', 'เตรียมข้อมูล', 'รอเอกสาร', 'ประชุมทีม', booking.title])
    expect(host.textContent).toContain(text);
  expect(host.textContent).not.toContain('งานของคนอื่น');
  act(() => host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[1]!.click());
  expect(house.send).toHaveBeenCalledWith({ t: 'mt.done', room: 'rm4', id: 1, done: true });
  click('ยืนยันเข้าร่วม');
  expect(house.send).toHaveBeenCalledWith({ t: 'event.rsvp', id: 3, rsvp: 'yes' });
});

it('routes seminar controls through the current room and only offers the presenter an answer form', () => {
  pane('stage');
  click('เข้าห้องประชุม');
  expect(controls.enter).toHaveBeenCalledWith('meet');
  pane('stage', 'meet');
  expect(host.querySelector('input')).toBeNull();
  act(() => {
    house.role.value = 'owner';
  });
  type('input', stage.title);
  click('เปิดเวที');
  expect(house.send).toHaveBeenCalledWith({ t: 'office', action: { kind: 'present', title: stage.title } });
  act(() => {
    house.role.value = 'member';
  });
  setOffice({ stages: [stage] });
  type('input', 'ทำไม');
  click('ส่งคำถาม');
  expect(house.send).toHaveBeenCalledWith({ t: 'office', action: { kind: 'ask', id: 9, text: 'ทำไม' } });
  const q = { ...other, id: 10, text: 'อย่างไร' };
  setOffice({ stages: [{ ...stage, ...self, questions: [q] }] });
  type('input', 'ตามนี้');
  click('ส่งคำตอบ');
  expect(house.send).toHaveBeenCalledWith({
    t: 'office',
    action: { kind: 'answer', id: 9, question: 10, text: 'ตามนี้' },
  });
  setOffice({ stages: [{ ...stage, ...self, questions: [{ ...q, answer: 'ตามนี้' }] }] });
  expect(host.querySelector('blockquote')?.textContent).toBe('ตามนี้');
  click('ปิดเวที');
  click('ยืนยันปิดเวที');
  expect(house.send).toHaveBeenCalledWith({ t: 'office', action: { kind: 'end', id: 9 } });
});

it('mutes audience devices, spotlights the presenter, and does not reopen a device on exit', () => {
  const mesh = new Mesh(house, media);
  try {
    media.mic.value = media.cam.value = media.share.value = true;
    setOffice({ stages: [stage] });
    const mount = (zone: string) =>
      act(() =>
        render(
          <>
            <OfficeStatus house={house} zone={zone} media={media} open={controls.close} />
            <MeetingRoom
              house={house}
              media={media}
              mesh={mesh}
              members={[]}
              tab="stage"
              onTab={vi.fn()}
              onLock={vi.fn()}
              onMode={vi.fn()}
              onLeave={vi.fn()}
            />
          </>,
          host,
        ),
      );
    mount('meet');
    expect(media.mic.value || media.cam.value || media.share.value).toBe(false);
    expect(host.querySelector('.seminar-speaker')?.textContent).toContain(other.name);
    expect(host.querySelector<HTMLButtonElement>('[aria-label="ไมค์"]')?.disabled).toBe(true);
    setOffice({ stages: [] });
    expect(host.querySelector<HTMLButtonElement>('[aria-label="ไมค์"]')?.disabled).toBe(false);
    expect(media.mic.value || media.cam.value || media.share.value).toBe(false);
  } finally {
    mesh.closeAll();
  }
});
