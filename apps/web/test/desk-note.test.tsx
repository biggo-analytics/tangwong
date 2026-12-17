import { applyWork } from '@tangwong/meeting';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { toasts } from '../src/lib/store';
import { DeskInbox, DeskNote, DeskWork, deskBody } from '../src/ui/DeskNote';
import { DeskCard } from '../src/ui/Desks';

const audio = vi.hoisted(() => ({ discard: vi.fn(), release: vi.fn(), input: vi.fn() }));
vi.mock('../src/lib/speech-session', () => ({
  borrowModel: async () => ({ model: {}, release: audio.release }),
  dictate: (_model: unknown, input: string, text: (t: string) => void, end: (failed: boolean) => void) => {
    audio.input(input);
    text('ช่วยตรวจยอด');
    return { stop: () => end(false), discard: audio.discard };
  },
}));
vi.mock('../src/ui/DailyWork', () => ({
  WorkLink: ({ id }: { id: string }) => <span data-work={id} />,
}));

const host = document.createElement('div');
const to = { uid: 'peer', name: 'ต้น' };
const id = '34c5b73b-7b67-4a67-9a1e-32184fda4547';
const onClose = vi.fn();
let house: HouseSession;
const note = (micOn = false) =>
  act(() => render(<DeskNote house={house} to={to} micOn={micOn} onClose={onClose} />, host));
const button = (name: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === name);
const click = (name: string) => act(() => button(name)!.click());
const type = (text: string) =>
  act(() => {
    const el = host.querySelector('textarea')!;
    el.value = text;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });

beforeEach(() => {
  vi.useFakeTimers();
  document.body.append(host);
  house = new HouseSession('home', 'me');
  house.status.value = 'open';
  vi.spyOn(house, 'send');
});
afterEach(() => {
  act(() => render(null, host));
  house.close();
  host.remove();
  toasts.value = [];
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('opens a note for the absent desk owner, never the person sitting in their place', () => {
  house.desks.value = [{ chair: 1, owner: to.uid, ownerName: to.name, sit: 'guest', sitName: 'แพรว' }];
  const onNote = vi.fn();
  act(() =>
    render(
      <DeskCard
        house={house}
        chair={1}
        at={{ x: 1, y: 1 }}
        world={null}
        myUid={house.uid}
        members={[]}
        staff={false}
        onNote={onNote}
        onClose={onClose}
      />,
      host,
    ),
  );
  click('ฝากข้อความที่โต๊ะ');
  expect(onNote).toHaveBeenCalledExactlyOnceWith(to);
  expect(onClose).toHaveBeenCalledOnce();
  expect(house.send).not.toHaveBeenCalled();
  act(() => {
    house.desks.value = [{ chair: 1, owner: house.uid }];
  });
  expect(button('ฝากข้อความที่โต๊ะ')).toBeUndefined();
});

it('keeps dictated text local until review, sends only a DM, and waits for confirmation from the server', async () => {
  const created = applyWork(
    null,
    { kind: 'create', id, zone: 'meet', title: 'ยอดรายงาน', due: '', blocker: '' },
    { by: to, now: 1 },
  );
  if (!created.ok || !created.item) throw new Error('Missing task');
  const ask = vi.spyOn(house, 'ask').mockResolvedValue({ v: 1, t: 'work', req: 1, items: [created.item] });
  note();
  expect(button('ส่งข้อความส่วนตัว')!.disabled).toBe(true);
  expect(ask).not.toHaveBeenCalled();
  await act(async () => button('เตรียมถอดเสียง')!.click());
  click('เริ่มถอดเสียง');
  expect(audio.input).toHaveBeenCalledWith('private');
  click('หยุดถอดเสียง');
  click('เพิ่มข้อความ');
  expect(host.querySelector('textarea')!.value).toBe('ช่วยตรวจยอด');
  await act(async () => button('แนบงานจากสแตนด์อัป')!.click());
  expect(ask).toHaveBeenCalledExactlyOnceWith({ t: 'work', action: { kind: 'list' } });
  act(() => {
    const select = host.querySelector('select')!;
    select.value = id;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  click('ส่งข้อความส่วนตัว');
  expect(house.send).not.toHaveBeenCalled();
  click('ยืนยันส่งถึงต้น');
  const text = `📌 ฝากที่โต๊ะ\nช่วยตรวจยอด\nงานที่เกี่ยวข้อง · ยอดรายงาน\n[งาน ${id}]`;
  expect(house.send).toHaveBeenCalledExactlyOnceWith({ t: 'dm', to: to.uid, text });
  expect(onClose).not.toHaveBeenCalled();
  act(() => {
    house.dms.value = [{ peer: to.uid, unread: 0, last: { id: 7, uid: house.uid, to: to.uid, at: 11, text } }];
  });
  expect(onClose).toHaveBeenCalledOnce();
  expect(deskBody(text)).toBe('📌 ฝากที่โต๊ะ\nช่วยตรวจยอด\nงานที่เกี่ยวข้อง · ยอดรายงาน');
  act(() => render(<DeskWork house={house} text={text} />, host));
  expect(host.querySelector('[data-work]')?.getAttribute('data-work')).toBe(id);
  const plain = `ข้อความปกติ\n[งาน ${id}]`;
  expect(deskBody(plain)).toBe(plain);
  act(() => render(<DeskWork house={house} text={plain} />, host));
  expect(host.querySelector('[data-work]')).toBeNull();
});

it('stops private dictation when the public mic opens and preserves text after a delivery timeout', async () => {
  note();
  await act(async () => button('เตรียมถอดเสียง')!.click());
  click('เริ่มถอดเสียง');
  note(true);
  expect(audio.discard).toHaveBeenCalledOnce();
  expect(audio.release).toHaveBeenCalledOnce();
  expect(host.textContent).toContain('ปิดไมค์ในบ้าน');
  type('กรุณาตรวจงาน');
  click('ส่งข้อความส่วนตัว');
  click('ยืนยันส่งถึงต้น');
  act(() => {
    vi.advanceTimersByTime(10000);
  });
  expect(onClose).not.toHaveBeenCalled();
  expect(host.querySelector('textarea')!.value).toBe('กรุณาตรวจงาน');
  expect(button('ส่งข้อความส่วนตัว')!.disabled).toBe(false);
  act(() => {
    house.status.value = 'retrying';
  });
  expect(button('ส่งข้อความส่วนตัว')!.disabled).toBe(true);
});

it('opens the unread note even after a later ordinary DM, without disclosing its text in the toolbar', () => {
  const onOpen = vi.fn();
  house.dms.value = [
    {
      peer: to.uid,
      unread: 2,
      deskId: 10,
      last: {
        uid: to.uid,
        to: house.uid,
        id: 11,
        text: 'ข้อความใหม่กว่า',
        at: 1,
      },
    },
  ];
  act(() => render(<DeskInbox house={house} onOpen={onOpen} />, host));
  expect(host.textContent).not.toContain('ข้อความใหม่กว่า');
  act(() => host.querySelector('button')!.click());
  expect(onOpen).toHaveBeenCalledExactlyOnceWith(to.uid, 10);
  act(() => house.markRead('dm:peer'));
  expect(host.querySelector('button')).toBeNull();
  expect(house.dms.value[0]?.deskId).toBeUndefined();
});
