import type { ActItem, SpaceServerMsg } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { customRemind, remindChoices, thaiInput } from '../src/lib/remind';
import { BellPanel } from '../src/ui/BellPanel';
import { RemindDialog } from '../src/ui/Remind';

vi.mock('../src/ui/Push', () => ({ PushSwitch: () => <div data-push /> }));

const host = document.createElement('div');
/** 2026-12-25 10:00 in Thailand. */
const morning = Date.parse('2026-12-25T10:00:00+07:00');
let house: HouseSession;
const click = (label: string) =>
  act(() => {
    [...host.querySelectorAll('button')]
      .find((b) => b.textContent?.includes(label) || b.getAttribute('aria-label') === label)!
      .click();
  });
const receive = (m: SpaceServerMsg) => (house as unknown as { handle(m: SpaceServerMsg): void }).handle(m);

beforeEach(() => {
  localStorage.clear();
  document.body.append(host);
  house = new HouseSession('home', 'me');
  vi.spyOn(Date, 'now').mockReturnValue(morning);
});
afterEach(() => {
  act(() => render(null, host));
  house.close();
  host.remove();
  vi.restoreAllMocks();
});

it('offers the afternoon only before 14:00, on the Thai clock', () => {
  expect(remindChoices(morning).map((c) => [c.label, thaiInput(c.at)])).toEqual([
    ['อีก 20 นาที', '2026-12-25T10:20'],
    ['อีก 1 ชั่วโมง', '2026-12-25T11:00'],
    ['บ่ายนี้ 14:00', '2026-12-25T14:00'],
    ['พรุ่งนี้ 09:00', '2026-12-26T09:00'],
  ]);
  const two = Date.parse('2026-12-25T14:00:00+07:00');
  expect(remindChoices(two).map((c) => c.label)).not.toContain('บ่ายนี้ 14:00');
  // just after midnight in Thailand is still the previous day in UTC
  expect(thaiInput(remindChoices(Date.parse('2026-12-26T00:30:00+07:00'))[2]!.at)).toBe('2026-12-26T14:00');
});

it('accepts a chosen time only within the next 30 days', () => {
  expect(customRemind('2026-12-26T08:15', morning)).toBe(Date.parse('2026-12-26T08:15:00+07:00'));
  expect(customRemind('', morning)).toBe('เลือกวันและเวลา');
  expect(customRemind('2026-12-25T09:00', morning)).toBe('เลือกเวลาที่ยังมาไม่ถึง');
  expect(customRemind('2027-02-01T09:00', morning)).toBe('ตั้งล่วงหน้าได้ไม่เกิน 30 วัน');
});

it('picks a time from the dialog, or explains why a typed one cannot be used', () => {
  const onPick = vi.fn();
  act(() => render(<RemindDialog onPick={onPick} onClose={() => {}} />, host));
  click('อีก 20 นาที');
  expect(onPick).toHaveBeenCalledWith(morning + 20 * 60_000);
  const type = (value: string) =>
    act(() => {
      const field = host.querySelector('input')!;
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
  const submit = () =>
    act(() => {
      host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
  type('2026-12-20T09:00');
  submit();
  expect(host.querySelector('[role=alert]')?.textContent).toBe('เลือกเวลาที่ยังมาไม่ถึง');
  type('2026-12-27T09:00');
  submit();
  expect(onPick).toHaveBeenLastCalledWith(Date.parse('2026-12-27T09:00:00+07:00'));
});

const item: ActItem = {
  id: 7,
  type: 'remind',
  ch: 0,
  msg: { id: 3, uid: 'u9', name: 'ตุ่น', text: 'ช่วยดูสไลด์', at: 1 },
  actor: 'u9',
  at: morning,
  read: false,
};

it('adds a due reminder to the bell once, without the text of the message', () => {
  receive({ v: 1, t: 'act', items: [item], unread: 1, fresh: [item] });
  receive({ v: 1, t: 'act', items: [item], unread: 1, fresh: [item] });
  expect(house.notices.value).toMatchObject([
    { text: 'เตือน: ข้อความจาก ตุ่น', remind: 7, target: { k: 'conv', ch: 0, id: 3 } },
  ]);
  expect(JSON.stringify(house.notices.value)).not.toContain('สไลด์');
  const gone: ActItem = { ...item, id: 8, gone: true, actor: '', msg: { id: 0, uid: '', name: '', text: '', at: 0 } };
  receive({ v: 1, t: 'act', items: [gone, item], unread: 2, fresh: [gone] });
  expect(house.notices.value[0]).toMatchObject({ text: 'เตือน: ข้อความถูกลบแล้ว' });
  expect(house.notices.value[0]!.target).toBeUndefined();
});

it('lists waiting reminders from the bell, goes to the message and cancels', () => {
  const send = vi.spyOn(house, 'send').mockImplementation(() => {});
  const onGo = vi.fn();
  act(() => render(<BellPanel house={house} onGo={onGo} onClose={() => {}} />, host));
  click('เตือนไว้');
  expect(send).toHaveBeenLastCalledWith({ t: 'remind.list' });
  expect(host.textContent).toContain('ยังไม่ได้ตั้งเตือน');
  act(() =>
    receive({
      v: 1,
      t: 'reminds',
      items: [
        { id: 1, at: morning + 3_600_000, ch: 0, msg: item.msg },
        { id: 2, at: morning + 7_200_000 },
      ],
    }),
  );
  expect(host.textContent).toContain('ตุ่น: ช่วยดูสไลด์');
  expect(host.textContent).toContain('ข้อความถูกลบหรือดูไม่ได้แล้ว');
  click('ยกเลิก');
  expect(send).toHaveBeenLastCalledWith({ t: 'remind.cancel', id: 1 });
  click('ตุ่น: ช่วยดูสไลด์');
  expect(onGo).toHaveBeenCalledWith({ k: 'conv', ch: 0, id: 3 });
});
