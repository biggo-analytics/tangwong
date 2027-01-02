import type { LvAction, LvDetail, LvReq, LvState, Member } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { toasts } from '../src/lib/store';
import { LeaveForms } from '../src/ui/LeaveForms';

// The window of leave requests (ADR 0056): what waits for an answer, one request with its history, and its answers.

const host = document.createElement('div');
const member = (uid: string, name: string, role: Member['role'] = 'member') =>
  ({ uid, name, role }) as unknown as Member;
const members = [member('me', 'ตุ่น', 'owner'), member('mod', 'มด'), member('ton', 'ต้นไม้')];
const ask = (over: Partial<LvReq> = {}): LvReq =>
  ({
    id: 5,
    uid: 'mod',
    name: 'มด',
    type: 1,
    from: '2027-01-18',
    to: '2027-01-19',
    part: 'full',
    mins: 960,
    reason: 'กลับบ้าน',
    status: 'wait',
    step: 0,
    steps: 2,
    at: Date.UTC(2027, 0, 4, 2),
    no: '2570/0005',
    can: true,
    left: 960,
    ...over,
  }) as unknown as LvReq;
const state = (over: Partial<LvState> = {}): LvState =>
  ({
    cfg: {
      on: true,
      types: [{ id: 1, name: 'ลาพักร้อน', days: 6, mode: 'approve', advance: 3, hourly: false, pay: 'full' }],
      steps: [{ kind: 'lead' }, { kind: 'owner' }],
      room: null,
    },
    route: [],
    hears: [],
    year: 2027,
    today: '2027-01-04',
    used: { 2027: {}, 2028: {} },
    holidays: [],
    mine: [],
    inbox: [ask(), ask({ id: 6, uid: 'ton', name: 'ต้นไม้', reason: 'ทำฟัน', files: 1 })],
    can: { approve: true, all: true, forms: true },
    ...over,
  }) as unknown as LvState;
const detail = (req: LvReq, over: Partial<LvDetail> = {}): LvDetail =>
  ({
    req,
    log: [{ act: 'new', at: req.at, by: req.name }],
    way: [
      { kind: 'lead', uids: ['me'] },
      { kind: 'owner', uids: ['me'] },
    ],
    files: [],
    mates: [],
    returns: '2027-01-20',
    ...over,
  }) as unknown as LvDetail;

let house: HouseSession;
let sent: LvAction[];
const draw = () => act(() => render(<LeaveForms house={house} members={members} onClose={() => undefined} />, host));
/** A new state from the house: every change ends in one. */
const news = (st: LvState) =>
  act(() => {
    house.lv.value = st;
  });
/** The request the page asked for. */
const got = (d: LvDetail) =>
  act(() => {
    house.lvReq.value = d;
  });
const buttons = () => [...document.querySelectorAll<HTMLButtonElement>('button')];
const button = (name: string | RegExp) =>
  buttons().find((b) => {
    const says = b.getAttribute('aria-label') ?? b.textContent?.trim() ?? '';
    return typeof name === 'string' ? says === name : name.test(says);
  })!;
const press = (name: string | RegExp) => act(() => button(name).click());
const type = (label: string, value: string) =>
  act(() => {
    const field = document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
const all = (selector: string) => [...document.querySelectorAll(selector)].map((e) => e.textContent);
const last = () => sent.at(-1);

beforeEach(() => {
  document.body.append(host);
  toasts.value = [];
  house = new HouseSession('home', 'me');
  sent = [];
  house.send = (m) => {
    if (m.t === 'lv') sent.push(m.action);
    return true;
  };
  house.lvBadge.value = { on: true, wait: 2, news: 0 };
  house.lv.value = state();
  house.status.value = 'open';
});
afterEach(() => {
  act(() => render(null, host));
  house.close();
  host.remove();
  vi.restoreAllMocks();
});

describe('the leave window', () => {
  it('asks once the house is there, and again after the connection was lost', () => {
    const status = (now: 'connecting' | 'open' | 'retrying') =>
      act(() => {
        house.status.value = now;
      });
    house.lv.value = null;
    house.status.value = 'connecting';
    draw();
    expect(sent).toEqual([]);
    expect(document.body.textContent).toContain('กำลังโหลด');
    status('open');
    expect(sent).toEqual([{ op: 'state' }, { op: 'read' }]);
    news(state());
    expect(all('.lvopen')).toHaveLength(2);
    status('retrying');
    expect(sent).toHaveLength(2);
    status('open');
    expect(sent.slice(2)).toEqual([{ op: 'state' }, { op: 'read' }]);
  });

  it('opens on what waits for me, and answers several requests at once', () => {
    draw();
    expect(button('รออนุมัติ 2').getAttribute('aria-selected')).toBe('true');
    expect(all('.lvopen')).toEqual(['ลาพักร้อน · มด', 'ลาพักร้อน · ต้นไม้']);
    expect(document.body.textContent).toContain('มดเหลือลาพักร้อน 4 วัน → หลังลา 2 วัน');
    press(/อนุมัติหลายคำขอพร้อมกัน/);
    // nothing is ticked yet, and the quick answers of each card are put away
    expect(button('อนุมัติที่เลือก 0 คำขอ').disabled).toBe(true);
    expect(button('ไม่อนุมัติ')).toBeUndefined();
    press('เลือกทั้งหมด');
    press('อนุมัติที่เลือก 2 คำขอ');
    expect(last()).toEqual({ op: 'bulk', ids: [5, 6] });
    news(state({ inbox: [] }));
    expect(toasts.value.map((t) => t.text)).toContain('อนุมัติแล้ว 2 คำขอ');
    expect(document.body.textContent).toContain('ไม่มีคำขอรออนุมัติ');
  });

  it('asks why before a request is refused from the list', () => {
    draw();
    act(() =>
      buttons()
        .filter((b) => b.textContent === 'ไม่อนุมัติ')[0]!
        .click(),
    );
    type('เหตุผลที่ไม่อนุมัติ', 'ช่วงปิดงบ');
    press('ยืนยันไม่อนุมัติ');
    expect(last()).toEqual({ op: 'decide', id: 5, ok: false, note: 'ช่วงปิดงบ' });
  });

  it('opens the request a notice names, and never sends one back without a word', () => {
    house.openLeave.value = 5;
    draw();
    expect(house.openLeave.value).toBeNull();
    expect(last()).toEqual({ op: 'open', id: 5 });
    got(detail(ask()));
    expect(all('.lvtop p b')).toEqual(['18–19 ม.ค. 2570']);
    expect(all('.lvfacts dd')).toEqual(['กลับบ้าน', 'พ. 20 ม.ค.', 'ได้ค่าจ้าง', '2 วัน หลังลาครั้งนี้']);
    expect(all('.lvline b')).toEqual(['ยื่นคำขอ', 'รอ ตุ่น (หัวหน้าทีม)', 'ตุ่น (เจ้าของบ้าน)']);
    const before = sent.length;
    press('ส่งกลับให้แก้ไข');
    expect(sent).toHaveLength(before);
    expect(toasts.value.map((t) => t.text)).toContain('เขียนก่อนว่าต้องแก้อะไร');
    type('ข้อความถึง มด', ' ขอวันอื่น ');
    press('ส่งกลับให้แก้ไข');
    expect(last()).toEqual({ op: 'back', id: 5, note: 'ขอวันอื่น' });
    // the house has it: the page asks for the request again, and then offers the next one that waits
    news(state({ inbox: [ask({ id: 6, uid: 'ton', name: 'ต้นไม้' })] }));
    expect(last()).toEqual({ op: 'open', id: 5 });
    got(detail(ask({ can: false, back: { by: 'ตุ่น', at: 1, note: 'ขอวันอื่น' } })));
    expect(document.querySelector('.lvtop .lvpill')?.textContent).toBe('ต้องแก้ไข');
    expect(all('.lvline b').at(-1)).toBe('รอ มด แก้ไขแล้วส่งใหม่');
    press(/คำขอถัดไปที่รอคุณ/);
    expect(last()).toEqual({ op: 'open', id: 6 });
  });

  it('opens the form at the day and time that were picked in the calendar', () => {
    const own = state({ inbox: [] });
    own.cfg.types = [{ ...own.cfg.types[0]!, hourly: true }];
    house.lv.value = own;
    house.openLeave.value = { day: '2027-01-18', t1: 600, mins: 120 };
    draw();
    expect(house.openLeave.value).toBeNull();
    expect(button('ขอลา').getAttribute('aria-selected')).toBe('true');
    expect(button('วันที่').textContent).toContain('18 ม.ค. 2570');
    type('เหตุผล', 'ไปธนาคาร');
    press('ลงวันลา');
    expect(last()).toMatchObject({ op: 'new', from: '2027-01-18', to: '2027-01-18', part: 'hours' });
    expect(last()).toMatchObject({ t1: '10:00', t2: '12:00' });
    // another day, while the window is open: the form is filled in again
    act(() => {
      house.openLeave.value = { day: '2027-01-20' };
    });
    expect(button('วันเริ่ม').textContent).toContain('20 ม.ค. 2570');
    expect(button('ช่วงเวลา').textContent).toBe('เต็มวัน');
  });

  it('lets who asked change, remind and take back, and asks twice before the last', () => {
    vi.useFakeTimers({ now: Date.UTC(2027, 0, 4, 3) });
    const mine = ask({ uid: 'me', name: 'ตุ่น', mine: true, can: false, waits: ['mod'] });
    house.lv.value = state({ inbox: [], mine: [mine] });
    house.openLeave.value = 5;
    draw();
    got(detail(mine));
    press(/เตือนผู้อนุมัติ/);
    expect(last()).toEqual({ op: 'nudge', id: 5 });
    // reminded today: once a day is enough
    news(state({ inbox: [], mine: [mine] }));
    got(detail(mine, { log: [{ act: 'nudge', at: Date.now(), by: 'ตุ่น' }] as never }));
    expect(button(/เตือนแล้ววันนี้/).disabled).toBe(true);
    press('ยกเลิกคำขอ');
    expect(last()).not.toMatchObject({ op: 'cancel' });
    press('กดอีกครั้งเพื่อยืนยัน');
    expect(last()).toEqual({ op: 'cancel', id: 5 });
    vi.useRealTimers();
    // changing it is the form again, with what was asked
    news(state({ inbox: [], mine: [mine] }));
    press(/แก้ไขคำขอ/);
    expect(document.querySelector('.modal h2, dialog h2')?.textContent ?? document.body.textContent).toContain(
      'แก้ไขใบลา',
    );
    expect(document.querySelector<HTMLInputElement>('input[aria-label="เหตุผล"]')?.value).toBe('กลับบ้าน');
    press('บันทึกและส่งใหม่');
    expect(last()).toMatchObject({ op: 'edit', id: 5, type: 1, from: '2027-01-18', to: '2027-01-19' });
  });

  it('gives my place to somebody who may approve, for some days', () => {
    house.permsOf = ((uid: string) => new Set(uid === 'ton' ? ['leave.approve'] : [])) as never;
    draw();
    press(/ผู้อนุมัติแทน/);
    press('คนที่ตอบแทน');
    expect(all('[role=option]')).toEqual(['ต้นไม้']);
    act(() => document.querySelector<HTMLElement>('[role=option]')!.click());
    press('บันทึก');
    expect(last()).toEqual({ op: 'sub', uid: 'ton', from: '2027-01-04', to: '2027-01-04' });
    news(state({ sub: { uid: 'ton', from: '2027-01-04', to: '2027-01-04' } }));
    expect(document.body.textContent).toContain('ต้นไม้ ตอบแทนคุณ 4 ม.ค.');
    press(/ผู้อนุมัติแทน/);
    press('เลิกให้ตอบแทน');
    expect(last()).toEqual({ op: 'sub', uid: null });
  });
});
