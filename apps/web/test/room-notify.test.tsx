import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { DmNotifyMenu, nextMorning, notifyText, RoomNotifyMenu } from '../src/ui/RoomNotify';

const host = document.createElement('div');
document.body.append(host);
afterEach(() => act(() => render(null, host)));

it('"until tomorrow morning" is the next 8:00, today if it is still night', () => {
  const at = (d: string) => new Date(d);
  expect(nextMorning(at('2026-12-22T15:00:00'))).toBe(at('2026-12-23T08:00:00').getTime());
  expect(nextMorning(at('2026-12-22T03:00:00'))).toBe(at('2026-12-22T08:00:00').getTime());
  expect(nextMorning(at('2026-12-22T08:00:00'))).toBe(at('2026-12-23T08:00:00').getTime());
});

it('words for each setting', () => {
  expect(notifyText(undefined)).toBe('ตามค่าเริ่มต้น');
  expect(notifyText('all')).toBe('ทุกข้อความ');
  expect(notifyText('mentions')).toBe('เฉพาะเมื่อถูกแท็ก');
  expect(notifyText('mute')).toBe('ปิดเสียง');
});

it('the bell menu offers every choice and sends the pick for that room', () => {
  const h = new HouseSession('h', 'me');
  const send = vi.spyOn(h, 'send').mockImplementation(() => {});
  act(() => render(<RoomNotifyMenu house={h} ch={7} />, host));
  const bell = host.querySelector<HTMLButtonElement>('button[aria-haspopup=menu]')!;
  act(() => bell.click());
  const items = [...document.querySelectorAll('[role=menuitemradio]')];
  expect(items.map((i) => i.textContent)).toEqual([
    'ทุกข้อความ',
    'เฉพาะเมื่อถูกแท็ก (รวม @ทุกคน)',
    'ปิดเสียง',
    'ปิดเสียง 1 ชั่วโมง',
    'ปิดเสียงถึงพรุ่งนี้เช้า',
    'ตามค่าเริ่มต้น',
  ]);
  act(() => (items[3] as HTMLButtonElement).click());
  const sent = send.mock.calls.at(-1)![0] as { until: number };
  expect(sent).toMatchObject({ t: 'chat.notify', ch: 7, mode: 'mute' });
  expect(sent.until).toBeGreaterThan(Date.now() + 3500_000);
  expect(document.querySelector('[role=menu]')).toBeNull();
});

it('the private chat bell offers every choice, sends the pick for that person and shows mute', () => {
  const h = new HouseSession('h', 'me');
  const send = vi.spyOn(h, 'send').mockImplementation(() => {});
  h.roomNotify.value = [{ ch: -1, dm: 'u2', mode: 'mute' }];
  act(() => render(<DmNotifyMenu house={h} peer="u2" />, host));
  expect(host.querySelector('button[aria-haspopup=menu]')!.getAttribute('title')).toBe('ปิดเสียง');
  expect(h.dmMode('u2')).toBe('mute');
  expect(h.dmMode('u3')).toBeUndefined();
  expect(h.roomMode(-1)).toBeUndefined();
  act(() => host.querySelector<HTMLButtonElement>('button[aria-haspopup=menu]')!.click());
  const items = [...document.querySelectorAll('[role=menuitemradio]')];
  expect(items.map((i) => i.textContent)).toEqual([
    'แจ้งทุกข้อความ',
    'ปิดเสียง',
    'ปิดเสียง 1 ชั่วโมง',
    'ปิดเสียงถึงพรุ่งนี้เช้า',
    'ตามค่าเริ่มต้น',
  ]);
  act(() => (items[0] as HTMLButtonElement).click());
  expect(send.mock.calls.at(-1)![0]).toEqual({ t: 'chat.notify', dm: 'u2', mode: 'all' });
});

it('a muted private chat makes no sound or toast, but still counts as unread', () => {
  const h = new HouseSession('h', 'me');
  h.roomNotify.value = [{ ch: -1, dm: 'u2', mode: 'mute' }];
  const heard = vi.fn();
  h.onDm = heard;
  (h as unknown as { handle(m: object): void }).handle({
    v: 1,
    t: 'dm',
    msg: { id: 1, uid: 'u2', to: 'me', text: 'หวัดดี', at: 1 },
  });
  expect(heard).not.toHaveBeenCalled();
  expect(h.dms.value[0]).toMatchObject({ peer: 'u2', unread: 1 });
});
