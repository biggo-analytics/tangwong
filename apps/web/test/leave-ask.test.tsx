import type { LvAction, LvState, Member } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HouseSession, type LeaveSpot } from '../src/lib/house';
import { toasts } from '../src/lib/store';
import { LeaveAsk } from '../src/ui/LeaveAsk';

// What the form says before anything is sent (ADR 0056). The rules themselves are tested in the protocol and the Worker.

const host = document.createElement('div');
const member = (uid: string, name: string, role: Member['role'] = 'member') =>
  ({ uid, name, role }) as unknown as Member;
const members = [member('me', 'มด'), member('boss', 'ตุ่น'), member('own', 'เจ้าของ', 'owner'), member('ton', 'ต้นไม้')];
const type = { days: 6, mode: 'approve', advance: 0, hourly: false } as const;
/** Friday 1 January 2027, a holiday; Monday 4 January is the first day the house works. */
const state = (over: Partial<LvState> = {}): LvState =>
  ({
    cfg: {
      on: true,
      types: [
        { ...type, id: 1, name: 'ลาพักร้อน', advance: 3 },
        { ...type, id: 2, name: 'ลาป่วย', mode: 'auto', days: 30, doc: 3, hourly: true },
        { ...type, id: 3, name: 'ลาไม่รับค่าจ้าง', pay: 'none', run: 2 },
        { ...type, id: 4, name: 'ลาคลอด', days: 120, every: true },
      ],
      steps: [{ kind: 'lead' }],
      room: null,
      week: [1, 2, 3, 4, 5],
    },
    route: [
      { kind: 'lead', uids: ['boss'] },
      { kind: 'owner', uids: ['own'] },
    ],
    hears: ['boss'],
    year: 2027,
    today: '2027-01-01',
    used: { 2027: { 1: { used: 480, wait: 480 } }, 2028: {} },
    holidays: [{ day: '2027-01-01', name: 'วันขึ้นปีใหม่' }],
    mine: [],
    inbox: [],
    can: { approve: false, all: false, forms: false },
    ...over,
  }) as unknown as LvState;

let house: HouseSession;
let sent: LvAction[];
const onDone = vi.fn();
const show = (st: LvState, spot?: LeaveSpot) =>
  act(() => render(<LeaveAsk house={house} st={st} members={members} spot={spot} onDone={onDone} />, host));
const byLabel = (label: string) => host.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
const press = (el: HTMLElement) => act(() => el.click());
const choose = (label: string, option: string) => {
  press(byLabel(label));
  press([...host.querySelectorAll<HTMLElement>('[role=option]')].find((o) => o.textContent?.startsWith(option))!);
};
const pickDay = (label: string, date: string) => {
  press(byLabel(label));
  press(host.querySelector<HTMLElement>(`.lvgridc [aria-label="${date}"]`)!);
};
const why = (text: string) =>
  act(() => {
    const field = byLabel('เหตุผล') as HTMLInputElement;
    field.value = text;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
const button = () => host.querySelector<HTMLButtonElement>('.lvsend')!;
const text = (selector: string) => host.querySelector(selector)?.textContent ?? '';

beforeEach(() => {
  document.body.append(host);
  house = new HouseSession('home', 'me');
  sent = [];
  house.send = (m) => {
    if (m.t === 'lv') sent.push(m.action);
    return true;
  };
  onDone.mockClear();
});
afterEach(() => {
  act(() => render(null, host));
  house.close();
  host.remove();
});

describe('asking for leave', () => {
  it('starts on the first day the type allows and the house works, and shows what it comes to', () => {
    show(state());
    // three days ahead of a Friday, over the holiday and the weekend
    expect(byLabel('วันเริ่ม').textContent).toContain('4 ม.ค. 2570');
    expect(text('.lvsum')).toContain('1 วัน');
    // six days a year, one taken, one waiting, one more now
    expect(text('.lvsum')).toContain('3 วัน');
    expect(text('.lvsum')).toContain('อ. 5 ม.ค.');
    expect([...host.querySelectorAll('.lvway li')].map((li) => li.textContent)).toEqual([
      'ตุ่น (หัวหน้าทีม)',
      'เจ้าของ (เจ้าของบ้าน)',
    ]);
    // only the reason is missing
    expect(button().disabled).toBe(true);
    expect(text('.lvhint')).toContain('ยังไม่ได้กรอกเหตุผล');
    why('  กลับบ้าน ');
    choose('ฝากงานไว้กับ', 'ต้นไม้');
    press(button());
    expect(sent.at(-1)).toEqual({
      op: 'new',
      type: 1,
      from: '2027-01-04',
      to: '2027-01-04',
      part: 'full',
      reason: 'กลับบ้าน',
      cover: 'ton',
    });
  });

  it('moves the last day with the first, and says every reason why it cannot be sent', () => {
    show(
      state({ mine: [{ id: 9, type: 2, from: '2027-01-12', to: '2027-01-12', part: 'full', status: 'ok' }] as never }),
    );
    pickDay('วันเริ่ม', '11 ม.ค. 2570');
    expect(byLabel('วันสุดท้าย').textContent).toContain('11 ม.ค. 2570');
    pickDay('วันสุดท้าย', '18 ม.ค. 2570');
    const stuck = () => text('.lvwarn.bad');
    expect(stuck()).toContain('ลาพักร้อนเหลือ 4 วัน แต่ขอ 6 วัน');
    expect(stuck()).toContain('คุณมีลาป่วย 12 ม.ค. อยู่แล้ว');
    pickDay('วันเริ่ม', '2 ม.ค. 2570');
    pickDay('วันสุดท้าย', '2 ม.ค. 2570');
    expect(stuck()).toContain('ช่วงนี้ไม่มีวันทำงาน');
    expect(stuck()).toContain('ต้องยื่นก่อนวันลาอย่างน้อย 3 วัน');
    choose('ประเภทการลา', 'ลาไม่รับค่าจ้าง');
    pickDay('วันสุดท้าย', '7 ม.ค. 2570');
    expect(stuck()).toContain('ลาได้ครั้งละไม่เกิน 2 วัน');
    expect(host.textContent).toContain('ลาประเภทนี้ไม่ได้ค่าจ้าง');
    expect(button().disabled).toBe(true);
  });

  it('tells who hears of leave that needs no approval, and asks for the paper it needs', () => {
    show(state());
    choose('ประเภทการลา', 'ลาป่วย');
    expect(text('.lvto')).toContain('ลาได้เลย ไม่ต้องรออนุมัติ แจ้ง ตุ่น ให้');
    expect(button().textContent).toBe('แจ้งลา');
    expect(host.textContent).not.toContain('ต้องมีเอกสาร');
    pickDay('วันสุดท้าย', '6 ม.ค. 2570');
    expect(host.textContent).toContain('ลาตั้งแต่ 3 วันต้องมีเอกสาร');
    // by the hour: one day, two times
    choose('ช่วงเวลา', 'ระบุเวลา');
    expect(byLabel('วันสุดท้าย')).toBeNull();
    expect(text('.lvsum')).toContain('3 ชม.');
  });

  it('is filled in with the day, or the time of it, that was picked in the calendar', () => {
    const day = '2027-01-12';
    const fields = (spot: LeaveSpot, st = state()) => {
      act(() => render(null, host));
      show(st, spot);
      expect((byLabel('วันเริ่ม') ?? byLabel('วันที่')).textContent).toContain('12 ม.ค. 2570');
      return ['ประเภทการลา', 'ช่วงเวลา', 'ตั้งแต่เวลา', 'ถึงเวลา'].map((label) => byLabel(label)?.textContent ?? '');
    };
    expect(fields({ day })).toEqual(['ลาพักร้อน', 'เต็มวัน', '', '']);
    // the first type that may be taken by the hour
    const hours = ['ลาป่วย (ลาได้เลย)', 'ระบุเวลา (ลาเป็นชั่วโมง)'];
    expect(fields({ day, t1: 600, mins: 120 })).toEqual([...hours, '10:00 น.', '12:00 น.']);
    expect(text('.lvsum')).toContain('2 ชม.');
    // a day is eight hours without lunch: 10:00–15:00 is four of them, which is half a day
    expect(fields({ day, t1: 600, mins: 300 })).toEqual([...hours, '10:00 น.', '15:00 น.']);
    expect(text('.lvsum')).toContain('นับเป็น 0.5 วัน');
    expect(host.textContent).toContain('1 วัน = 8 ชม. ไม่นับพักเที่ยง 12–13 น.');
    // a quarter past goes to the half hour around it, and what the lists do not have to the nearest they do
    expect(fields({ day, t1: 615, mins: 60 }).slice(2)).toEqual(['10:00 น.', '11:30 น.']);
    expect(fields({ day, t1: 300, mins: 60 }).slice(2)).toEqual(['08:00 น.', '08:30 น.']);
    expect(fields({ day, t1: 1380, mins: 60 }).slice(2)).toEqual(['17:30 น.', '18:00 น.']);
    // a house where nothing can be taken by the hour: the day alone, and a word on who can change that
    const whole = state();
    whole.cfg.types = whole.cfg.types.map((t) => ({ ...t, hourly: false }));
    expect(fields({ day, t1: 600, mins: 120 }, whole)).toEqual(['ลาพักร้อน', 'เต็มวัน', '', '']);
    press(byLabel('ช่วงเวลา'));
    expect(host.textContent).toContain('ลาพักร้อนลาเป็นชั่วโมงไม่ได้ ผู้ดูแลเปิดได้ที่แท็บ กฎวันลา');
  });

  it('says what the whole house will read in the calendar and beside the name', () => {
    show(state());
    expect(text('.lvto small')).not.toContain('ปฏิทิน');
    show(state({ shown: 'away' }));
    expect(text('.lvto small')).toContain('ทุกคนในบ้านเห็นชื่อและวันเวลาในปฏิทินกับที่ชื่อคุณ');
    show(state({ shown: 'type' }));
    expect(text('.lvto small')).toContain('ทุกคนในบ้านเห็นชื่อ ประเภท และวันเวลาในปฏิทินกับที่ชื่อคุณ');
  });

  it('counts every day of the calendar for a type that says so', () => {
    show(state());
    choose('ประเภทการลา', 'ลาคลอด');
    // nothing has to be waited for, so it starts today although today is a holiday
    expect(byLabel('วันเริ่ม').textContent).toContain('1 ม.ค. 2570');
    pickDay('วันสุดท้าย', '10 ม.ค. 2570');
    expect(text('.lvsum')).toContain('10 วัน');
    expect(host.textContent).toContain('นับทุกวันรวมวันหยุด');
  });

  it('tells an owner nobody approves that the request passes at once', () => {
    show(state({ route: [], hears: [] }));
    expect(text('.lvto')).toContain('ไม่มีใครต้องอนุมัติ คำขอของคุณผ่านทันที');
    expect(button().textContent).toBe('ลงวันลา');
    choose('ประเภทการลา', 'ลาป่วย');
    expect(text('.lvto p')).toBe('ลาได้เลย ไม่ต้องรออนุมัติ');
  });

  it('files for somebody else only where that is allowed, with their days', () => {
    show(state({ can: { approve: true, all: false, forms: false } as never }));
    expect(sent).toContainEqual({ op: 'people' });
    act(() => {
      house.lvPeople.value = [
        { uid: 'ton', file: true, bal: { 1: { used: 0, wait: 0, total: 2 * 480 } } },
        { uid: 'own', file: false },
      ] as never;
    });
    press(byLabel('ผู้ลา'));
    expect([...host.querySelectorAll('[role=option]')].map((o) => o.textContent)).toEqual(['ตัวฉันเอง', 'ต้นไม้']);
    press(byLabel('ผู้ลา'));
    choose('ผู้ลา', 'ต้นไม้');
    expect(text('.lvto')).toContain('ส่งให้ผู้อนุมัติของ ต้นไม้');
    expect(text('.lvsum')).toContain('เหลือหลังลา 1 วัน');
    why('ฝากยื่น');
    press(button());
    expect(sent.at(-1)).toMatchObject({ op: 'new', for: 'ton', type: 1 });
    // it is not among my own requests, so the form stays, ready for the next person
    act(() => {
      house.lv.value = state();
    });
    expect(toasts.value.at(-1)?.text).toBe('ส่งคำขอแทน ต้นไม้ แล้ว');
    expect(onDone).not.toHaveBeenCalled();
    expect(byLabel('ผู้ลา').textContent).toBe('ตัวฉันเอง');
    expect((byLabel('เหตุผล') as HTMLInputElement).value).toBe('');
  });
});
