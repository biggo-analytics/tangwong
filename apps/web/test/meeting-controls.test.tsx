import { meetInitial, meetView } from '@tangwong/meeting';
import { CO_OWNER_ROLE_ID, DEFAULT_LOOK } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SFX } from '../src/art/art.js';
import { ApiError, api } from '../src/lib/api';
import { HouseSession } from '../src/lib/house';
import { LocalMedia } from '../src/lib/media';
import { Mesh } from '../src/lib/rtc';
import { me, toasts } from '../src/lib/store';
import { clock } from '../src/lib/util';
import { dailyLine, MeetCard, MeetingHud, MeetingRoom, type MeetTab } from '../src/ui/Meeting';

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
const choose = (selector: string, value: string) =>
  act(() => {
    const el = host.querySelector<HTMLSelectElement>(selector)!;
    el.value = value;
    el.dispatchEvent(new Event('change', { bubbles: true }));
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

it('separates room speech from chat with matching IDs and includes only loaded speech in the minutes', () => {
  const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  const older = vi.spyOn(house, 'loadTranscript').mockImplementation(() => {});
  const at = Date.now();
  house.speechEnabled.value = true;
  house.moreTranscript.value = true;
  house.transcript.value = [
    { ...bob, id: 6, at: at - 3600000, text: 'ก่อนเริ่มงาน' },
    { ...bob, id: 7, at, text: 'ตกลงติดตามพรุ่งนี้' },
  ];
  house.meetChat.value = [{ ...alice, id: 7, at, text: 'เคลียร์หรือยัง?' }];
  hud('standup');
  expect(button('เตรียมถอดเสียง')).toBeUndefined();
  click('เครื่องมือประชุม');
  const panel = host.querySelector('.mt-tools')!;
  expect(panel.textContent).toContain('คำถาม · 1');
  expect(panel.textContent).toContain('ข้อความที่อาจเป็นข้อสรุป · 1');
  expect(panel.textContent).toContain('แชท · อลิส');
  expect(panel.textContent).toContain('เสียง · บ็อบ');
  expect(panel.textContent).not.toContain('ก่อนเริ่มงาน');
  expect(panel.querySelector('select')!.value).toBe('cloud');
  choose('.mt-tools select', 'local');
  expect(house.speechMode.value).toBe('local');
  expect(panel.textContent).toContain('เครื่องนี้ถอดเสียงแล้วส่งข้อความ');
  act(() => {
    const timeline = panel.querySelector('details')!;
    timeline.open = true;
    timeline.dispatchEvent(new Event('toggle'));
  });
  click('ดูคำพูดก่อนหน้า');
  expect(older).toHaveBeenCalledOnce();
  click('คัดลอกส่วนที่โหลดแล้ว');
  const speech = write.mock.calls[0]![0];
  expect(speech).toContain(`${clock(at)} · บ็อบ: ตกลงติดตามพรุ่งนี้`);
  expect(speech).toContain('ก่อนเริ่มงาน');
  expect(speech).not.toContain('เคลียร์หรือยัง');
  hud('agenda');
  click('คัดลอกบันทึกประชุมพร้อมบทถอดเสียงที่โหลดแล้ว');
  expect(write.mock.calls[1]![0]).toContain(speech);
  expect(house.send).not.toHaveBeenCalled();
});

it('shows only the selected Daily interval, including speech during skipped turns, and keeps copying separate', () => {
  const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  const older = vi.spyOn(house, 'loadTranscript').mockImplementation(() => {});
  const start = Date.parse('2026-12-18T09:00:00+07:00');
  const end = start + 19 * 60_000;
  const round = {
    by: bob,
    day: '2026-12-18',
    id: 1,
    startedAt: start,
    endedAt: end,
    turnSecs: 90,
    turns: [{ ...bob, secs: 0, skipped: true }],
    blockers: [],
    slack: 'failed' as const,
  };
  house.meet.value!.history = [
    { ...round, id: 2, startedAt: start + 7 * 3600000, endedAt: end + 7 * 3600000, slack: 'sent' },
    round,
  ];
  house.speechEnabled.value = true;
  house.moreTranscript.value = true;
  house.transcript.value = [
    { ...bob, id: 2, at: end - 1, text: 'ตกลงส่งรายงาน' },
    { ...bob, id: 3, at: end, text: 'หลังจบรอบ' },
    { ...bob, id: 4, at: end + 6 * 3600000, text: 'ระหว่างรอบ' },
  ];
  hud('standup');
  expect(host.querySelector('.su-sum')!.textContent).toContain('16:00–16:19');
  expect(host.querySelector('.su-sum')!.textContent).toContain('ส่งสรุปไป Slack แล้ว');
  click('ดูย้อนหลัง 1 ครั้ง');
  const card = host.querySelector('.su-sum.compact')!;
  expect(card.textContent).toContain('09:00–09:19');
  expect(card.textContent).toContain('จับเวลา 0 จาก 1 คิว');
  expect(card.textContent).not.toContain('คนพูด');
  expect(card.textContent).toContain('ยืนยันการส่งไม่ได้');
  act(() => {
    const panel = card.querySelector('details')!;
    panel.open = true;
    panel.dispatchEvent(new Event('toggle'));
  });
  expect(card.textContent).toContain('ตกลงส่งรายงาน');
  click('ดูคำพูดก่อนหน้า');
  expect(older).toHaveBeenCalledOnce();
  act(() => {
    house.moreTranscript.value = false;
    house.transcript.value = [
      { ...bob, id: 5, at: start - 1, text: 'ก่อนเริ่มรอบ' },
      { ...bob, id: 1, at: start, text: 'เริ่มงาน' },
      ...house.transcript.value,
    ];
  });
  expect(card.textContent).toContain('เริ่มงาน');
  expect(button('ดูคำพูดก่อนหน้า')).toBeUndefined();
  click('คัดลอกส่วนที่โหลดแล้ว');
  expect(write.mock.calls[0]![0]).toContain('เริ่มงาน');
  expect(write.mock.calls[0]![0]).toContain('ตกลงส่งรายงาน');
  expect(write.mock.calls[0]![0]).not.toMatch(/ก่อนเริ่มรอบ|หลังจบรอบ|ระหว่างรอบ/);
  act(() => card.querySelector<HTMLButtonElement>('header button')!.click());
  expect(write.mock.calls[1]![0]).not.toContain('ตกลงส่งรายงาน');
  act(() => {
    house.transcript.value = [];
  });
  expect(card.textContent).toContain('ยังไม่พบบทถอดเสียงในช่วงเวลานี้');
  expect(card.textContent).not.toContain('ตกลงส่งรายงาน');
  expect(house.send).not.toHaveBeenCalled();
});

it('lets only the starter in a pending round open the private draft, handles empty and stale previews and never auto-sends', async () => {
  const now = Date.now();
  const round = {
    id: 7,
    startedAt: now - 60000,
    endedAt: now,
    turnSecs: 90,
    day: house.meet.value!.day,
    turns: [],
    blockers: [],
    slackReview: true as const,
    by: bob,
  };
  const meeting = { ...house.meet.value!, slackDaily: true, slackReview: true as const };
  house.meet.value = { ...meeting, history: [round] };
  house.status.value = 'open';
  house.sid.value = 3;
  const draft = { header: 'รอบทดสอบ', text: '', clips: 0, speakers: 0, partial: false, revision: 'a'.repeat(43) };
  const preview = vi.spyOn(api, 'previewStandup').mockResolvedValue(draft);
  const send = vi.spyOn(api, 'sendStandup').mockRejectedValueOnce(new ApiError(409, 'standup_changed'));
  hud('standup');
  expect(host.textContent).toContain('รอ บ็อบ ตรวจสรุป');
  expect(button('ตรวจสรุปก่อนส่ง Slack')).toBeUndefined();
  act(() => {
    house.meet.value = { ...meeting, history: [round, { ...round, id: 6, by: alice }] };
  });
  click('ดูย้อนหลัง 1 ครั้ง');
  expect(preview).not.toHaveBeenCalled();
  click('ตรวจสรุปก่อนส่ง Slack');
  await act(() => vi.dynamicImportSettled());
  await act(() => Promise.resolve());
  expect(preview).toHaveBeenCalledExactlyOnceWith('home', {
    action: 'preview',
    sid: 3,
    room: 'meet',
    id: 6,
    startedAt: round.startedAt,
  });
  const dialog = document.querySelector<HTMLElement>('.su-review')!;
  const control = (name: string) => [...dialog.querySelectorAll('button')].find((b) => b.textContent === name)!;
  const press = (name: string) => act(() => control(name).click());
  const editor = () => dialog.querySelector('textarea')!;
  expect(control('ส่งไป Slack').disabled).toBe(true);
  act(() => {
    editor().value = 'ตรวจครบแล้ว';
    editor().dispatchEvent(new Event('input', { bubbles: true }));
  });
  press('ส่งไป Slack');
  expect(send).not.toHaveBeenCalled();
  press('กลับไปแก้ไข');
  expect(editor().value).toBe('ตรวจครบแล้ว');
  // Someone else starting a new round must not silently discard the review or retarget the send.
  act(() => {
    house.meet.value = {
      ...house.meet.value!,
      standup: {
        by: bob,
        order: [{ ...bob, secs: null, skipped: false }],
        at: 0,
        turnAt: now,
        startedAt: now,
        turnSecs: 90,
      },
    };
  });
  expect(document.querySelector('.su-review')).toBe(dialog);
  expect(editor().value).toBe('ตรวจครบแล้ว');
  press('ส่งไป Slack');
  press('ยืนยันส่งไป Slack');
  await act(() => Promise.resolve());
  expect(send).toHaveBeenCalledExactlyOnceWith('home', {
    ...preview.mock.calls[0]![1],
    action: 'send',
    text: 'ตรวจครบแล้ว',
    revision: draft.revision,
  });
  expect(dialog.textContent).toContain('ข้อมูลรอบนี้เปลี่ยนแล้ว');
  expect(control('ส่งไป Slack').disabled).toBe(true);
  preview.mockResolvedValueOnce({ ...draft, revision: 'b'.repeat(43), text: 'ข้อความที่มาช้า', speakers: 1, clips: 1 });
  press('โหลดร่างใหม่');
  expect(editor().value).toBe('ตรวจครบแล้ว');
  press('แทนที่ร่างที่แก้ไข');
  await act(() => Promise.resolve());
  expect(editor().value).toBe('ข้อความที่มาช้า');
  expect(control('ส่งไป Slack').disabled).toBe(false);
  press('ปิดโดยไม่ส่ง');
  expect(document.querySelector('.su-review')).toBeNull();
  expect(send).toHaveBeenCalledOnce();
});

it('keeps speech excerpts editable and private until the usual task or agenda save', () => {
  house.status.value = 'open';
  house.speechEnabled.value = true;
  house.transcript.value = [{ ...bob, id: 1, at: Date.now(), text: `สรุป${'ก'.repeat(141)}` }];
  hud('standup');
  click('เครื่องมือประชุม');
  click('ใช้เป็นร่าง');
  expect(button('เพิ่มงาน')!.disabled).toBe(true);
  expect(host.querySelector('[role=alert]')?.textContent).toContain('140');
  type('.ml-add textarea', 'ส่งเอกสาร\nพรุ่งนี้');
  type('[aria-label="ใครทำ"]', alice.name);
  expect(house.send).not.toHaveBeenCalled();
  click('เพิ่มงาน');
  expect(house.send).toHaveBeenCalledExactlyOnceWith({
    t: 'mt.add',
    list: 'todo',
    text: 'ส่งเอกสาร พรุ่งนี้',
    who: alice.name,
    assignee: alice.uid,
  });
  click('เครื่องมือประชุม');
  click('ใช้เป็นร่าง');
  type('.ml-add textarea', 'ปรับขั้นตอน');
  type('[aria-label="ใครทำ"]', alice.name);
  choose('.ml-add select', 'agenda');
  click('เพิ่มวาระ');
  expect(house.send).toHaveBeenLastCalledWith({ t: 'mt.add', list: 'agenda', text: 'ปรับขั้นตอน', who: '' });
});

it('keeps an unsent standup draft through transcript edits and clears a selected excerpt when the room changes', () => {
  house.status.value = 'open';
  house.speechEnabled.value = true;
  house.transcript.value = [{ ...bob, id: 4, at: Date.now(), text: 'มติตามงาน' }];
  hud('standup');
  type('.su-form label:nth-of-type(2) textarea', 'ของเดิม');
  click('เครื่องมือประชุม');
  click('ใช้เป็นร่าง');
  choose('.ml-add select', '1');
  type('.ml-add textarea', 'ก'.repeat(300));
  click('ใส่ในร่างอัปเดต');
  expect(toasts.value.at(-1)?.text).toContain('ข้อความรวมเกิน 300');
  type('.ml-add textarea', 'ตามผล');
  click('ใส่ในร่างอัปเดต');
  expect(host.querySelectorAll('textarea')[1]?.value).toBe('ของเดิม\nตามผล');
  expect(house.send).not.toHaveBeenCalled();
  click('บันทึกอัปเดต');
  expect(house.send).toHaveBeenCalledExactlyOnceWith({
    t: 'mt.update',
    yesterday: '',
    today: 'ของเดิม\nตามผล',
    blockers: '',
  });
  click('เครื่องมือประชุม');
  click('ใช้เป็นร่าง');
  act(() => {
    house.meetAt.value = 'rm4';
  });
  expect(host.querySelector('.ml-add')).toBeNull();
  expect(host.textContent).not.toContain('มติตามงาน');
});

it('keeps the draft if disconnected or if the server never confirms the update', () => {
  hud('standup');
  type('.su-form textarea', 'ตรวจใบงาน');
  click('บันทึกอัปเดต');
  expect(house.send).not.toHaveBeenCalled();
  expect(toasts.value.at(-1)?.text).toContain('ยังไม่ได้บันทึก');
  act(() => {
    house.status.value = 'open';
  });
  click('บันทึกอัปเดต');
  act(() => {
    vi.advanceTimersByTime(8000);
  });
  expect(toasts.value.at(-1)?.text).toContain('ยังยืนยันการบันทึกไม่ได้');
  expect(host.querySelector<HTMLTextAreaElement>('.su-form textarea')?.value).toBe('ตรวจใบงาน');
  click('บันทึกอัปเดต');
  act(() => {
    house.status.value = 'closed';
  });
  expect(button('บันทึกอัปเดต')!.disabled).toBe(false);
  expect(house.send).toHaveBeenCalledTimes(2);
  expect(toasts.value.some((t) => t.text.includes('บันทึกอัปเดตแล้ว'))).toBe(false);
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

it('leaves the holidays of the house out of the time to the next standup', () => {
  // New Year's Day, a Friday, at nine in Bangkok
  vi.setSystemTime(Date.UTC(2027, 0, 1, 2));
  const meet = { ...house.meet.value!, settings: { daily: '09:30', days: [1, 2, 3, 4, 5], turnSecs: 90 } };
  expect(dailyLine(meet)).toBe('Daily จ–ศ 09:30 น. · อีก 30 นาที');
  expect(dailyLine({ ...meet, off: ['2027-01-01'] })).toBe('Daily จ–ศ 09:30 น. · อีก 3 วัน');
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

it('lets only the linked house owner request a task-only LINE review when speech capture is disabled', async () => {
  house.status.value = 'open';
  house.sid.value = 3;
  house.role.value = 'owner';
  const preview = vi.spyOn(api, 'previewStandup').mockResolvedValue({
    header: 'ประชุมทั่วไป',
    text: 'ส่งรายงาน',
    canSend: true,
    clips: 0,
    speakers: 0,
    partial: false,
    revision: 'a'.repeat(43),
  });
  const send = vi.spyOn(api, 'sendStandup').mockResolvedValue({ ok: true, sent: true });
  hud('standup');
  click('เครื่องมือประชุม');
  expect(host.querySelector('.mt-range')).toBeNull();
  act(() => {
    house.role.value = 'member';
    house.memberRoles.value = { [house.uid]: [CO_OWNER_ROLE_ID] };
    house.meet.value = { ...house.meet.value!, lineReview: true };
  });
  await act(() => vi.dynamicImportSettled());
  expect(house.isCoOwner()).toBe(true);
  expect(host.querySelector('.mt-range')).toBeNull();
  act(() => {
    house.memberRoles.value = {};
    house.role.value = 'owner';
  });
  await act(() => vi.dynamicImportSettled());
  expect(preview).not.toHaveBeenCalled();
  expect(host.querySelector('.su-transcript')).toBeNull();
  click('ตรวจสรุปก่อนส่งกลุ่ม LINE');
  await act(() => Promise.resolve());
  expect(preview).toHaveBeenCalledExactlyOnceWith(
    'home',
    expect.objectContaining({ room: 'meet', sid: 3, action: 'meeting-preview', provider: 'line' }),
  );
  const dialog = document.querySelector('.su-review')!;
  expect(dialog.querySelector('textarea')?.value).toBe('ส่งรายงาน');
  expect(dialog.querySelector('.su-ai')).toBeNull();
  expect(dialog.textContent).toContain('ส่งไป LINE');
  expect(send).not.toHaveBeenCalled();
  act(() => {
    // The private review panel remains available when speech is on.
    house.speechEnabled.value = true;
    house.role.value = 'member';
  });
  expect(document.querySelector('.su-review')).toBeNull();
  act(() => {
    house.role.value = 'owner';
  });
  expect(button('ตรวจสรุปก่อนส่งกลุ่ม LINE')).toBeDefined();
  expect(document.querySelector('.su-review')).toBeNull();
});

it.each([true, false])(
  'offers private meeting review and accepts only an explicit AI opt-in and authorized send (%s)',
  async (canSend) => {
    house.speechEnabled.value = true;
    house.status.value = 'open';
    house.sid.value = 3;
    const draft = {
      header: 'ประชุมทั่วไป',
      text: 'ตรวจการบ้าน',
      clips: 1,
      speakers: 1,
      partial: false,
      revision: 'a'.repeat(43),
      canSend,
    };
    const preview = vi
      .spyOn(api, 'previewStandup')
      .mockResolvedValueOnce(draft)
      .mockResolvedValue({
        ...draft,
        ai: 'ready',
        unresolvedSpeakers: ['คนที่สอง'],
        coverage: { total: 10, eligible: 8, processed: 6 },
        partial: true,
        clips: 2,
        evidence: [
          {
            name: 'คนแรก',
            label: 'ทำแล้ว',
            text: 'ทดสอบงานเสร็จแล้ว',
            sources: [
              {
                at: Date.parse('2027-01-01T16:59:59Z'),
                text: 'ทดสอบ เอพีไอ <b>ชื่อระบบ</b>',
                corrections: ['เอพีไอ → API'],
              },
              { at: Date.parse('2027-01-01T17:00:01Z'), text: 'เรียบร้อยแล้วครับ' },
            ],
            asked: [{ name: 'คนถาม', text: 'ระบบ <i>ค้นหา</i> ทดสอบหรือยัง' }],
          },
        ],
        text: 'ทดสอบงานเสร็จแล้ว',
        revision: 'b'.repeat(43),
      });
    const send = vi.spyOn(api, 'sendStandup').mockResolvedValue({ ok: true, sent: true });
    hud('standup');
    click('เครื่องมือประชุม');
    await act(() => vi.dynamicImportSettled());
    expect(preview).not.toHaveBeenCalled();
    const field = host.querySelector<HTMLInputElement>('.mt-range input')!;
    const valid = field.value;
    type('.mt-range input', '');
    click('เปิดร่างสรุปประชุม');
    expect(preview).not.toHaveBeenCalled();
    type('.mt-range input', valid);
    click('เปิดร่างสรุปประชุม');
    await act(() => Promise.resolve());
    const dialog = document.querySelector<HTMLElement>('.su-review')!;
    const control = (name: string) => [...dialog.querySelectorAll('button')].find((b) => b.textContent === name);
    const press = (name: string) => act(() => control(name)!.click());
    expect(preview).toHaveBeenCalledTimes(1);
    const first = preview.mock.calls[0]![1];
    expect(first).toMatchObject({ room: 'meet', sid: 3, action: 'meeting-preview' });
    expect(first.ai).toBeUndefined();
    expect(dialog.textContent).toContain('บทถอดเสียงทุกช่วงที่มีเนื้อหา');
    expect(dialog.textContent).toContain('เครื่องประมวลผล');
    expect(dialog.querySelector('.su-evidence')).toBeNull();
    press('ให้ AI ช่วยร่าง');
    await act(() => Promise.resolve());
    expect(preview).toHaveBeenLastCalledWith('home', { ...first, ai: true });
    expect(dialog.textContent).toContain('ร่างจาก AI');
    expect(dialog.textContent).toContain('ยังสรุปคำพูดของ คนที่สอง ไม่ได้');
    expect(dialog.textContent).toContain('โหลดบทถอดเสียงได้ 10 ช่วง');
    expect(dialog.textContent).toContain('AI ประมวลผลได้ 6 จาก 8 ช่วงที่มีเนื้อหา');
    expect(dialog.textContent).toContain('ยังขาด 2 ช่วง');
    const evidence = dialog.querySelector<HTMLDetailsElement>('.su-evidence')!;
    expect(evidence.open).toBe(false);
    expect(evidence.querySelector('summary')!.textContent).toContain('ตรวจคำพูดต้นฉบับ · 1 ข้อ');
    const point = evidence.querySelector('details')!;
    expect(point.querySelector('summary')!.textContent).toContain('คนแรก · ทำแล้ว · ทดสอบงานเสร็จแล้ว');
    expect(point.querySelector('small')!.textContent).toBe('คนถาม พูดก่อนหน้า');
    expect(point.textContent).toContain('ระบบ <i>ค้นหา</i> ทดสอบหรือยัง');
    expect(point.querySelector('i')).toBeNull();
    expect([...point.querySelectorAll('time')].map((time) => time.textContent)).toEqual(['23:59:59 น.', '00:00:01 น.']);
    expect(point.querySelectorAll('p')[1]!.textContent).toBe('ทดสอบ เอพีไอ <b>ชื่อระบบ</b>');
    expect(point.querySelector('p b')).toBeNull();
    expect(point.textContent).toContain('คำที่ปรับก่อนสรุป · เอพีไอ → API');
    expect(evidence.textContent).not.toContain('แก้ไขข้อความแล้ว');
    const editor = dialog.querySelector('textarea')!;
    expect(editor.value).toBe('ทดสอบงานเสร็จแล้ว');
    act(() => {
      editor.value = 'ทดสอบผ่านแล้ว';
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(evidence.querySelector('summary')!.textContent).toContain('อ้างอิงร่างเดิมจาก AI เท่านั้น');
    expect(send).not.toHaveBeenCalled();
    if (canSend) {
      press('ส่งไป Slack');
      expect(dialog.textContent).not.toMatch(/เอพีไอ|23:59:59|เรียบร้อยแล้วครับ|คนที่สอง|ทดสอบงานเสร็จแล้ว/);
      expect(dialog.querySelector('.su-evidence')).toBeNull();
      expect(send).not.toHaveBeenCalled();
      press('ยืนยันส่งไป Slack');
      await act(() => Promise.resolve());
      expect(send).toHaveBeenCalledExactlyOnceWith('home', {
        ...first,
        action: 'meeting-send',
        ai: true,
        text: 'ทดสอบผ่านแล้ว',
        revision: 'b'.repeat(43),
      });
      expect(document.querySelector('.su-review')).toBeNull();
    } else {
      expect(control('ส่งไป Slack')).toBeUndefined();
      press('คัดลอกสรุป');
      expect(await navigator.clipboard.readText()).toBe('ประชุมทั่วไป\n\nทดสอบผ่านแล้ว');
      act(() => {
        house.meetAt.value = 'rm3';
      });
      expect(document.querySelector('.su-review')).toBeNull();
      expect(send).not.toHaveBeenCalled();
    }
  },
);

it('shows the message the way the channel will, and copies it with its layout where the browser can', async () => {
  house.speechEnabled.value = true;
  house.status.value = 'open';
  house.sid.value = 3;
  const header = 'สรุปการประชุม · 4 ม.ค. 2027 · 09:00–09:12 น. (เวลาไทย)';
  const text = [
    'AI สรุปจากคำพูดในที่ประชุม',
    '⚠️ งานค้างหรือปัญหา · เมฆ',
    '',
    'เมฆ <i>',
    '⚠️ งานค้างหรือปัญหา',
    '• หน้าค้นหา — ติด <img src=x> อยู่',
    '  รอไฟล์',
    '• ส่งรายงานไม่ทัน',
    '',
    'เจอกันพรุ่งนี้',
  ].join('\n');
  const draft = { header, text, clips: 2, speakers: 1, partial: false, revision: 'x'.repeat(43), canSend: true };
  vi.spyOn(api, 'previewStandup').mockResolvedValue(draft);
  hud('standup');
  click('เครื่องมือประชุม');
  await act(() => vi.dynamicImportSettled());
  click('เปิดร่างสรุปประชุม');
  await act(() => Promise.resolve());
  const dialog = document.querySelector<HTMLElement>('.su-review')!;
  const press = (name: string) =>
    act(() => [...dialog.querySelectorAll('button')].find((b) => b.textContent === name)!.click());

  const write = vi.spyOn(navigator.clipboard, 'write').mockResolvedValueOnce();
  const plain = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  press('คัดลอกสรุป');
  await act(() => Promise.resolve());
  const [item] = write.mock.calls[0]![0];
  const copied = async (kind: string) => (await item!.getType(kind)).text();
  expect(item!.types).toEqual(['text/plain', 'text/html']);
  expect(await copied('text/plain')).toBe(`${header}\n\n${text}`);
  const html = await copied('text/html');
  expect(html).toContain('<b>เมฆ &lt;i&gt;</b>');
  expect(html).toContain('<li><b>หน้าค้นหา</b> ติด &lt;img src=x&gt; อยู่<ul><li>รอไฟล์</li></ul></li>');
  expect(plain).not.toHaveBeenCalled();
  // a browser that refuses the layout still copies the words
  write.mockRejectedValueOnce(new Error('NotAllowedError'));
  press('คัดลอกสรุป');
  await act(() => Promise.resolve());
  expect(plain).toHaveBeenCalledExactlyOnceWith(`${header}\n\n${text}`);

  expect(dialog.querySelector('.su-view')).toBeNull();
  press('ส่งไป Slack');
  const view = dialog.querySelector('.su-view')!;
  const all = (selector: string) => [...view.querySelectorAll(selector)].map((el) => el.textContent!.trim());
  expect(all('.su-view-title')).toEqual(['สรุปการประชุม · 4 ม.ค. 2027']);
  expect(all('small')).toEqual(['09:00–09:12 น. (เวลาไทย) · AI สรุปจากคำพูดในที่ประชุม']);
  expect(dialog.textContent!.split('สรุปการประชุม')).toHaveLength(2);
  expect(all('.head')).toEqual(['เมฆ <i>']);
  expect(all('.mark')).toEqual(['⚠️งานค้างหรือปัญหา · เมฆ', '⚠️งานค้างหรือปัญหา']);
  expect(all('section > ul > li')).toEqual(['หน้าค้นหา ติด <img src=x> อยู่รอไฟล์', 'ส่งรายงานไม่ทัน']);
  expect(all('li > b')).toEqual(['หน้าค้นหา']);
  expect(all('ul ul > li')).toEqual(['รอไฟล์']);
  expect(all('.text')).toEqual(['เจอกันพรุ่งนี้']);
  expect(view.querySelector('img, i')).toBeNull();
});

it('distinguishes complete processing with no reliable points from an unavailable AI', async () => {
  house.speechEnabled.value = true;
  house.status.value = 'open';
  house.sid.value = 3;
  const result = { header: 'ประชุมทั่วไป', text: '', clips: 0, speakers: 0, partial: false, revision: 'x'.repeat(43) };
  vi.spyOn(api, 'previewStandup')
    .mockResolvedValueOnce(result)
    .mockResolvedValueOnce({ ...result, ai: 'empty', coverage: { total: 6, eligible: 4, processed: 4 }, evidence: [] })
    .mockResolvedValueOnce({
      ...result,
      ai: 'unavailable',
      partial: true,
      coverage: { total: 6, eligible: 4, processed: 0 },
    });
  hud('standup');
  click('เครื่องมือประชุม');
  await act(() => vi.dynamicImportSettled());
  click('เปิดร่างสรุปประชุม');
  await act(() => Promise.resolve());
  const dialog = document.querySelector<HTMLElement>('.su-review')!;
  const ask = async () => {
    act(() => dialog.querySelector<HTMLButtonElement>('.su-ai button')!.click());
    await act(() => Promise.resolve());
    expect(dialog.querySelector('.su-evidence')).toBeNull();
  };
  await ask();
  expect(dialog.textContent).toContain('ยังสรุปจากเสียงไม่ได้');
  expect(dialog.textContent).toContain('ประมวลผลได้ 4 จาก 4');
  expect(dialog.textContent).not.toContain('ยังขาด');
  await ask();
  expect(dialog.textContent).toContain('AI ไม่พร้อม');
  expect(dialog.textContent).toContain('ประมวลผลได้ 0 จาก 4');
  expect(dialog.textContent).toContain('ยังขาด 4 ช่วง');
});

it('downloads the complete room transcript with speaker, time and clip ID, and never exports a failed page', async () => {
  house.speechEnabled.value = true;
  house.status.value = 'open';
  house.sid.value = 3;
  const at = Date.now();
  const download = vi
    .spyOn(house, 'downloadTranscript')
    .mockResolvedValueOnce([{ ...bob, id: 7, at, text: 'บันทึกเก่าที่ไม่ได้โหลด' }])
    .mockRejectedValueOnce(new Error('offline'));
  const url = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test');
  const save = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  hud('standup');
  click('เครื่องมือประชุม');
  act(() => {
    const timeline = host.querySelector<HTMLDetailsElement>('.su-transcript')!;
    timeline.open = true;
    timeline.dispatchEvent(new Event('toggle'));
  });
  await act(() => vi.dynamicImportSettled());
  const press = () => click('ดาวน์โหลดทุกช่วงที่เก็บไว้ (.txt)');
  press();
  await act(() => Promise.resolve());
  expect(download.mock.calls[0]![0]).toBe(0);
  expect(save).toHaveBeenCalledOnce();
  const text = await (url.mock.calls[0]![0] as Blob).text();
  expect(text).toContain('เวลาไทย');
  expect(text).toMatch(/\d\d:\d\d:\d\d · #7 · บ็อบ · บันทึกเก่าที่ไม่ได้โหลด/u);
  press();
  await act(() => Promise.resolve());
  expect(host.textContent).toContain('โหลดไม่ครบ');
  expect(save).toHaveBeenCalledOnce();
});
