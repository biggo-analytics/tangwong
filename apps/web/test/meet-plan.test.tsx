import { DEFAULT_LOOK, type Member } from '@tangwong/protocol';
import type { MeetPlan, MeetPlanHead, MeetPlanInfo, MeetPlanItem, MeetPlanRequest } from '@tangwong/protocol/meet-plan';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError, api } from '../src/lib/api';
import { HouseSession } from '../src/lib/house';
import { toasts } from '../src/lib/store';
import { MeetPlanNotice, MeetPlanStrip, SpeakerCards } from '../src/ui/MeetPlan';
import { byPerson, edited, MeetLinkDialog, MeetPlanDialog } from '../src/ui/MeetPlanDialog';

/* From a meeting to the task board (ADR 0051), as people see it. The house's answers are written here. */

const host = document.createElement('div');
const members: Member[] = [
  ['ton', 'ต้น'],
  ['praew', 'แพรว'],
  ['boy', 'บอย'],
].map(([uid, name]) => ({ uid: uid!, name: name!, look: DEFAULT_LOOK, role: 'member', joined: 1 }));
const item = (over: Partial<MeetPlanItem> = {}): MeetPlanItem => ({
  n: 1,
  op: 'new',
  title: 'ทำป้าย',
  text: 'แพรวจะทำป้ายงาน',
  uid: 'praew',
  who: ['praew'],
  sure: true,
  state: 'open',
  heard: [{ at: Date.now(), uid: 'praew', text: 'เดี๋ยวแพรวทำป้ายนะ' }],
  ...over,
});
const head = (over: Partial<MeetPlanHead> = {}): MeetPlanHead => ({
  id: 5,
  state: 'ready',
  mode: 'ask',
  board: 1,
  since: Date.now() - 60_000,
  until: Date.now(),
  at: Date.now(),
  open: 2,
  on: 0,
  check: 1,
  ...over,
});
const planOf = (items: MeetPlanItem[], over: Partial<MeetPlan> = {}): MeetPlan => ({
  ...head({
    open: items.filter((i) => i.state === 'open').length,
    on: items.filter((i) => i.state === 'on').length,
    check: items.filter((i) => i.state === 'open' && !i.sure).length,
  }),
  room: 'meet',
  roomName: 'ห้องประชุม',
  boardName: 'งานทีม',
  boardColor: '#336699',
  lists: [
    { id: 1, name: 'รอทำ', stage: 'todo' },
    { id: 2, name: 'กำลังทำ', stage: 'doing' },
    { id: 3, name: 'จบแล้ว', stage: 'done' },
  ],
  members: [
    { uid: 'ton', name: 'ต้น' },
    { uid: 'praew', name: 'แพรว' },
  ],
  cards: [
    { id: 8, title: 'แก้หน้าเข้าสู่ระบบ' },
    { id: 9, title: 'ทำป้ายงานวิ่ง' },
  ],
  items,
  ...over,
});
const board = { id: 1, name: 'งานทีม', color: '#336699' };
const infoOf = (over: Partial<MeetPlanInfo> = {}): MeetPlanInfo => ({
  on: true,
  link: { mode: 'ask', board, mine: true },
  boards: [{ ...board, admin: true }],
  plans: [],
  ...over,
});

let turn = 0;
let house: HouseSession;
let info: MeetPlanInfo;
let plan: MeetPlan;
/** What the house refuses next, by action. */
let refuse: Partial<Record<MeetPlanRequest['action'], ApiError>>;
let asked: MeetPlanRequest[];

const settle = () =>
  act(async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
    await vi.dynamicImportSettled();
  });
const show = async (node: preact.ComponentChild) => {
  await act(async () => render(node, host));
  await settle();
};
const find = (label: string | RegExp, tag = 'button') =>
  [...document.querySelectorAll<HTMLButtonElement>(tag)].find((b) => {
    const text = b.getAttribute('aria-label') ?? b.textContent?.trim() ?? '';
    return typeof label === 'string' ? text === label : label.test(text);
  });
const click = async (label: string | RegExp, tag?: string) => {
  const el = find(label, tag);
  expect(el, String(label)).toBeDefined();
  await act(async () => el!.click());
  await settle();
};
const text = () => document.querySelector('[role="dialog"]')?.textContent ?? '';
const rowOf = (title: string) =>
  [...document.querySelectorAll('.mp-row')].find((r) => r.querySelector('.mp-title')?.textContent === title)!;
const inRow = async (title: string, label: string) => {
  const el = [...rowOf(title).querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
  expect(el, `${title}: ${label}`).toBeDefined();
  await act(async () => el!.click());
  await settle();
};
const said = (zone = 'meet') =>
  act(async () => {
    house.meetPlanned.value = { zone, n: (house.meetPlanned.peek()?.n ?? 0) + 1 };
  });
const last = () => asked.at(-1);

beforeEach(() => {
  localStorage.clear();
  document.body.append(host);
  // what was seen is remembered per house
  house = new HouseSession(`home${++turn}`, 'ton', 'v1');
  house.status.value = 'open';
  house.sid.value = 7;
  info = infoOf();
  plan = planOf([item()]);
  refuse = {};
  asked = [];
  vi.spyOn(api, 'meetPlan').mockImplementation((async (_house: string, m: MeetPlanRequest) => {
    asked.push(m);
    const no = refuse[m.action];
    if (no) throw no;
    return structuredClone(m.action === 'get' || m.action === 'apply' || m.action === 'undo' ? plan : info);
  }) as typeof api.meetPlan);
});
afterEach(() => {
  act(() => render(null, host));
  house.close();
  host.remove();
  toasts.value = [];
  vi.restoreAllMocks();
});

it('groups lines under whoever does the work: mine first, the ones nobody took last', () => {
  const lines = [
    item({ n: 1, who: [] }),
    item({ n: 2, op: 'done', uid: 'praew', who: [] }),
    item({ n: 3, op: 'assign', uid: 'praew', who: ['ton'] }),
    item({ n: 4, op: 'progress', uid: 'ton', who: [] }),
  ];
  expect(byPerson(lines, 'ton').map(([uid, mine]) => [uid, mine.map((i) => i.n)])).toEqual([
    ['ton', [3, 4]],
    ['praew', [2]],
    ['', [1]],
  ]);
});

it('shows a changed line the way the house will take it', () => {
  const { cards } = plan;
  const line = item({ due: '2027-01-05', stage: 'todo', from: undefined });
  expect(edited(line, undefined, { cards })).toBe(line);
  expect(edited(line, { title: 'ป้ายใหม่', who: ['boy'] }, { cards })).toMatchObject({
    op: 'new',
    title: 'ป้ายใหม่',
    who: ['boy'],
  });
  // onto a card that is there: it hands that card over, moves its date, or only tells
  expect(edited(line, { card: 9 }, { cards })).toMatchObject({ op: 'assign', card: 9, title: 'ทำป้ายงานวิ่ง' });
  expect(edited(line, { card: 9 }, { cards }).stage).toBeUndefined();
  expect(edited(line, { card: 9, who: [] }, { cards }).op).toBe('due');
  expect(edited(line, { card: 9, who: [], due: '' }, { cards }).op).toBe('progress');
  // a card nobody knows here keeps the title, and what the line said about the old card goes
  const moved = edited(
    item({ op: 'done', card: 8, from: { stage: 'doing', list: 'กำลังทำ', who: [], due: '' } }),
    { card: 77 },
    { cards },
  );
  expect(moved).toMatchObject({ op: 'done', card: 77, title: 'ทำป้าย' });
  expect(moved.from).toBeUndefined();
});

it('says nothing where the assistant is not set up, and links the room to a board', async () => {
  info = infoOf({ on: false, link: null });
  await show(<MeetPlanStrip house={house} />);
  expect(host.textContent).toBe('');

  info = infoOf({
    link: null,
    boards: [
      { ...board, admin: true },
      { id: 2, name: 'บัญชี', color: '#aa3311', admin: false },
    ],
  });
  await said();
  await settle();
  expect(host.textContent).toContain('ยังไม่ได้เชื่อมบอร์ดงาน');
  await click('เชื่อมบอร์ด');
  expect(text()).toContain('คำพูดเดิมเห็นเฉพาะคนในบอร์ดที่อยู่ในประชุม');
  const modes = () => [...document.querySelectorAll<HTMLInputElement>('input[name="mp-mode"]')];
  expect(modes().map((m) => [m.checked, m.disabled])).toEqual([
    [true, false],
    [false, false],
  ]);
  // only somebody who runs the board lets it change by itself
  await act(async () => document.querySelectorAll<HTMLInputElement>('input[name="mp-board"]')[1]!.click());
  expect(modes().map((m) => [m.checked, m.disabled])).toEqual([
    [false, true],
    [true, false],
  ]);
  info = infoOf({ link: { mode: 'ask', board: { id: 2, name: 'บัญชี', color: '#aa3311' }, mine: true } });
  await act(async () => document.querySelector<HTMLButtonElement>('[role="dialog"] .btn.primary')!.click());
  await settle();
  expect(asked.find((m) => m.action === 'link')).toEqual({
    action: 'link',
    room: 'meet',
    sid: 7,
    board: 2,
    mode: 'ask',
  });
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(host.textContent).toContain('บัญชี');
  expect(host.textContent).toContain('ตรวจก่อน');
  expect(toasts.value.at(-1)?.text).toBe('เชื่อมกับ บัญชี แล้ว');
});

it('ends a link after a second press, and explains a refusal', async () => {
  const close = vi.fn();
  const onInfo = vi.fn();
  await show(<MeetLinkDialog house={house} info={info} onInfo={onInfo} onClose={close} />);
  refuse.unlink = new ApiError(403, 'not_board_member');
  await click('เลิกเชื่อม');
  expect(asked).toEqual([]);
  await click('กดอีกครั้งเพื่อเลิกเชื่อม');
  expect(document.querySelector('[role="alert"]')?.textContent).toBe('เฉพาะสมาชิกของบอร์ดนั้นที่ทำได้');
  expect(close).not.toHaveBeenCalled();
  refuse = {};
  await click('เลิกเชื่อม');
  await click('กดอีกครั้งเพื่อเลิกเชื่อม');
  expect(last()).toEqual({ action: 'unlink', room: 'meet', sid: 7 });
  expect(onInfo).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
  // nobody without a board can link one
  await show(
    <MeetLinkDialog house={house} info={infoOf({ link: null, boards: [] })} onInfo={onInfo} onClose={close} />,
  );
  expect(text()).toContain('คุณยังไม่ได้อยู่ในบอร์ดไหน');
});

it('tells what the assistant is doing with the newest meeting', async () => {
  await show(<MeetPlanStrip house={house} />);
  expect(host.textContent).toContain('จบ Daily หรือทุกคนออกจากห้องแล้ว');
  for (const [over, words, button] of [
    [{ state: 'run' }, 'ผู้ช่วยกำลังอ่านประชุม', undefined],
    [{ state: 'wait' }, 'ผู้ช่วยกำลังอ่านประชุม', undefined],
    [{ state: 'wait', again: true }, 'จะลองใหม่ให้เอง', 'ลองใหม่'],
    [{ state: 'fail' }, 'บอร์ดยังเหมือนเดิม', 'ลองใหม่'],
    [{ state: 'empty' }, 'ไม่พบเรื่องที่ต้องลงบอร์ด', undefined],
    [{ state: 'ready' }, 'พบ 2 เรื่องจากประชุม', 'ตรวจ 2 รายการ'],
    [{ state: 'ready', on: 4, open: 1 }, 'ลงบอร์ดแล้ว 4 รายการ', 'ตรวจ 1 รายการ'],
    [{ state: 'done', on: 4, open: 0 }, 'ลงบอร์ดแล้ว 4 รายการ', 'ดูรายการ'],
    [{ state: 'done', on: 0, open: 0 }, 'ไม่มีรายการลงบอร์ด', 'ดูรายการ'],
  ] as const) {
    info = infoOf({ plans: [head(over as Partial<MeetPlanHead>)] });
    await said();
    await settle();
    expect(host.querySelector('.mp-now')?.textContent).toContain(words);
    if (button) expect(find(button), button).toBeDefined();
    else expect(host.querySelector('.mp-now button')).toBeNull();
  }
  await click('ดูรายการ');
  expect(house.openPlan.value).toBe(5);

  // an earlier meeting stays in reach
  info = infoOf({ plans: [head({ id: 6, state: 'empty' }), head({ id: 5, on: 3, open: 0, state: 'done' })] });
  await said();
  await settle();
  expect(host.querySelector('summary')?.textContent).toBe('ประชุมก่อนหน้า 1 ครั้ง');
  house.openPlan.value = null;
  await act(async () => host.querySelector<HTMLButtonElement>('.mp-old button')!.click());
  expect(house.openPlan.value).toBe(5);

  // a notice about another room asks for nothing
  const before = asked.length;
  await said('rm3');
  await settle();
  expect(asked).toHaveLength(before);
});

it('reads the meeting up to now when asked, and says why it can not', async () => {
  await show(<MeetPlanStrip house={house} />);
  refuse.run = new ApiError(409, 'no_speech');
  await click('อัปเดตบอร์ดจากประชุมนี้');
  expect(last()).toEqual({ action: 'run', room: 'meet', sid: 7 });
  expect(toasts.value.at(-1)?.text).toBe('ยังไม่มีคำพูดใหม่ตั้งแต่ครั้งก่อน');
  refuse = {};
  info = infoOf({ plans: [head({ state: 'run' })] });
  await click('อัปเดตบอร์ดจากประชุมนี้');
  expect(host.textContent).toContain('ผู้ช่วยกำลังอ่านประชุม');
  expect(find('อัปเดตบอร์ดจากประชุมนี้')).toBeUndefined();
});

it('keeps the name of a board from people who may not see it', async () => {
  info = infoOf({ link: { mode: 'auto', mine: false }, boards: [] });
  await show(<MeetPlanStrip house={house} />);
  expect(host.textContent).toBe('งานจากห้องนี้เข้าบอร์ดที่คุณไม่ได้อยู่');
  expect(host.querySelector('button')).toBeNull();
});

it('shows the open cards of whoever is speaking', async () => {
  const open = vi.fn();
  info = infoOf({
    cards: [
      { id: 8, title: 'แก้หน้าเข้าสู่ระบบ', stage: 'doing', list: 'กำลังทำ', due: '2020-01-02' },
      { id: 9, title: 'ทำป้ายงานวิ่ง', stage: 'todo', list: 'รอทำ', due: '2099-01-02' },
    ],
  });
  await show(<SpeakerCards house={house} uid="praew" onOpenCard={open} />);
  expect(asked).toContainEqual({ action: 'info', room: 'meet', who: 'praew' });
  const times = [...host.querySelectorAll('time')];
  expect(times.map((t) => [t.className, t.textContent?.split(' ')[0]])).toEqual([
    ['late', 'เลยกำหนด'],
    ['', 'ส่ง'],
  ]);
  await act(async () => host.querySelectorAll<HTMLButtonElement>('li button')[1]!.click());
  expect(open).toHaveBeenCalledExactlyOnceWith(1, 9);
  // a card of this room's board may have moved; news of another room is not about them
  const before = asked.length;
  await said('rm3');
  await settle();
  expect(asked).toHaveLength(before);
  await said();
  await settle();
  expect(asked.slice(before).filter((m) => m.action === 'info' && m.who === 'praew')).toHaveLength(1);
  info = infoOf({ cards: [] });
  await show(<SpeakerCards house={house} uid="boy" onOpenCard={open} />);
  expect(host.textContent).toBe('');
});

it('tells people who left the room once, and only about the newest meeting', async () => {
  info = infoOf({ plans: [head({ id: 9, on: 3, open: 1, state: 'ready' }), head({ id: 8, on: 2 })] });
  await show(<MeetPlanNotice house={house} />);
  // nothing before the house says so
  expect(host.textContent).toBe('');
  await said();
  await settle();
  expect(host.textContent).toContain('ผู้ช่วยประชุมลงบอร์ดให้แล้ว 3 รายการ · รอตรวจ 1');
  await click('ตรวจ');
  expect(house.openPlan.value).toBe(9);
  await act(async () => {
    house.openPlan.value = null;
  });
  await said();
  await settle();
  // seen: neither again, nor the older one in its place
  expect(host.textContent).toBe('');

  info = infoOf({ plans: [head({ id: 10, state: 'ready' })] });
  await said();
  await settle();
  expect(host.textContent).toContain('ผู้ช่วยประชุมสรุปงานแล้ว · รอตรวจ 2');
  await click('ปิดการแจ้งงานจากประชุม');
  expect(host.textContent).toBe('');

  // too old to interrupt anybody, or nothing in it
  info = infoOf({ plans: [head({ id: 11, at: Date.now() - 3_600_000 })] });
  await said();
  await settle();
  expect(host.textContent).toBe('');
  info = infoOf({ plans: [head({ id: 12, state: 'done', on: 0, open: 0 })] });
  await said();
  await settle();
  expect(host.textContent).toBe('');
});

it('puts the ticked lines on the board with what was put right in them, and takes them back', async () => {
  plan = planOf([
    item({ n: 1, due: '2027-01-05', stage: 'todo' }),
    item({
      n: 2,
      op: 'done',
      card: 8,
      title: 'แก้หน้าเข้าสู่ระบบ',
      text: 'แก้เสร็จแล้ว',
      uid: 'ton',
      who: [],
      stage: 'done',
      from: { stage: 'doing', list: 'กำลังทำ', who: ['ton'], due: '' },
    }),
    item({ n: 3, title: 'จองห้อง', text: 'จองห้องประชุม', uid: 'praew', who: [], sure: false, why: ['nobody'] }),
    item({ n: 4, title: 'ซื้อของ', text: 'ซื้อของเข้าออฟฟิศ', who: [], call: 'พี่กบ', sure: false, why: ['who'] }),
  ]);
  const onCard = vi.fn();
  const onClose = vi.fn();
  await show(<MeetPlanDialog house={house} plan={5} members={members} onOpenCard={onCard} onClose={onClose} />);
  expect(asked).toEqual([{ action: 'get', plan: 5 }]);
  expect([...document.querySelectorAll('.mp-person h3')].map((h) => h.textContent)).toEqual([
    'ต้นคุณ',
    'แพรว',
    'ยังไม่มีคนทำ',
  ]);
  expect(rowOf('แก้หน้าเข้าสู่ระบบ').textContent).toContain('กำลังทำ → จบแล้ว');
  expect(rowOf('ซื้อของ').textContent).toContain('ไม่แน่ใจว่า “พี่กบ” คือใคร');
  // certain lines are ticked, the others wait for a person
  const ticks = () => [...document.querySelectorAll<HTMLInputElement>('.mp-row .tg')].map((t) => t.checked);
  expect(ticks()).toEqual([true, true, false, false]);
  expect(find('ลงบอร์ด 2 รายการ')).toBeDefined();
  expect(text()).toContain('อีก 2 รายการจะไม่ลงบอร์ด');

  await inRow('ทำป้าย', 'ดูคำพูด');
  expect(rowOf('ทำป้าย').querySelector('q')?.textContent).toBe('เดี๋ยวแพรวทำป้ายนะ');
  // taking the work settles the question and ticks the line
  await inRow('จองห้อง', 'ฉันรับเอง');
  expect(rowOf('จองห้อง').textContent).not.toContain('ควรตรวจ');
  expect(ticks()).toEqual([true, true, true, false]);
  await inRow('ทำป้าย', 'แก้ไข');
  const field = rowOf('ทำป้าย').querySelector<HTMLInputElement>('input[type="text"]')!;
  const type = (value: string) =>
    act(async () => {
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
  // a space at the end stays while more words are on their way, and an empty field takes the first name back
  await type('ป้าย ');
  expect(field.value).toBe('ป้าย ');
  await type('');
  expect(rowOf('ทำป้าย')).toBeDefined();
  await type('  ทำป้ายใหม่ ');
  expect(rowOf('ทำป้ายใหม่')).toBeDefined();

  // closing the window loses none of it
  await show(null);
  await show(<MeetPlanDialog house={house} plan={5} members={members} onOpenCard={onCard} onClose={onClose} />);
  expect(rowOf('ทำป้ายใหม่')).toBeDefined();

  refuse.apply = new ApiError(403, 'not_board_admin');
  await click('ลงบอร์ด 3 รายการ');
  expect(document.querySelector('[role="alert"]')?.textContent).toContain('คนทำบางคนยังไม่อยู่ในบอร์ด');
  refuse = {};
  const sent = plan.items;
  plan = planOf([
    { ...sent[0]!, title: 'ทำป้ายใหม่', state: 'on', card: 20 },
    { ...sent[1]!, state: 'on' },
    { ...sent[2]!, state: 'on', card: 21, who: ['ton'] },
    { ...sent[3]!, state: 'off' },
  ]);
  await click('ลงบอร์ด 3 รายการ');
  expect(last()).toEqual({
    action: 'apply',
    plan: 5,
    items: [
      { n: 1, on: true, title: 'ทำป้ายใหม่' },
      { n: 2, on: true },
      { n: 3, on: true, who: ['ton'] },
      { n: 4, on: false },
    ],
  });
  expect(document.querySelector('.mp-did')?.textContent).toBe('ลงบอร์ดแล้ว 3 รายการ และแจ้งคนที่เกี่ยวข้องแล้ว');
  await inRow('แก้หน้าเข้าสู่ระบบ', 'เปิดการ์ด');
  expect(onCard).toHaveBeenCalledExactlyOnceWith(1, 8);
  expect(onClose).toHaveBeenCalledOnce();

  plan = planOf([{ ...plan.items[0]!, state: 'undone', kept: true }, ...plan.items.slice(1)]);
  await inRow('ทำป้ายใหม่', 'เลิกทำ');
  expect(last()).toEqual({ action: 'undo', plan: 5, n: 1 });
  plan = planOf(plan.items.map((i) => ({ ...i, state: i.state === 'on' ? 'undone' : i.state })));
  await click('เลิกทำทั้งหมด');
  await click('กดอีกครั้งเพื่อเลิกทำ 2 รายการ');
  expect(last()).toEqual({ action: 'undo', plan: 5 });
  expect(document.querySelector('.mp-did')?.textContent).toBe('เลิกทำแล้ว การ์ดกลับไปเหมือนก่อนประชุม');
  expect(rowOf('ทำป้ายใหม่').textContent).toContain('มีคนแก้การ์ดต่อแล้ว ส่วนนั้นยังอยู่เหมือนเดิม');
  // what was left out can still go to the board
  await act(async () => rowOf('ซื้อของ').querySelector<HTMLInputElement>('.tg')!.click());
  await click('ลงบอร์ด 1 รายการ');
  expect(last()).toEqual({ action: 'apply', plan: 5, items: [{ n: 4, on: true }] });
});

it('leaves everything off the board when nothing is ticked, and points a line at another card', async () => {
  plan = planOf(
    [
      item({
        n: 1,
        title: 'ทำป้ายวิ่ง',
        sure: false,
        why: ['similar'],
        like: { card: 9, title: 'ทำป้ายงานวิ่ง' },
      }),
    ],
    { partial: true },
  );
  await show(<MeetPlanDialog house={house} plan={5} members={members} onOpenCard={vi.fn()} onClose={vi.fn()} />);
  expect(text()).toContain('อาจมีงานตกหล่น');
  expect(find('ไม่ลงบอร์ด')).toBeDefined();
  await inRow('ทำป้ายวิ่ง', 'ใช้การ์ด “ทำป้ายงานวิ่ง”');
  expect(rowOf('ทำป้ายงานวิ่ง').textContent).toContain('เปลี่ยนคนทำ');
  await act(async () => rowOf('ทำป้ายงานวิ่ง').querySelector<HTMLInputElement>('.tg')!.click());
  await settle();
  plan = planOf([{ ...plan.items[0]!, state: 'off' }]);
  await click('ไม่ลงบอร์ด');
  expect(last()).toEqual({ action: 'apply', plan: 5, items: [{ n: 1, on: false }] });
});

it('says so when a plan is gone, still being read, or empty', async () => {
  refuse.get = new ApiError(409, 'no_plan');
  const at = (n: number) => (
    <MeetPlanDialog house={house} plan={n} members={members} onOpenCard={vi.fn()} onClose={vi.fn()} />
  );
  await show(at(5));
  expect(text()).toContain('รายการชุดนี้ไม่มีแล้ว');
  refuse = {};
  for (const [n, state, words] of [
    [6, 'run', 'ผู้ช่วยกำลังอ่านประชุม เสร็จแล้วรายการจะขึ้นที่นี่เอง'],
    [7, 'fail', 'ผู้ช่วยยังไม่พร้อม บอร์ดยังเหมือนเดิม'],
    [8, 'empty', 'ไม่พบเรื่องที่ต้องลงบอร์ดในประชุมนี้'],
  ] as const) {
    plan = planOf([], { state });
    await show(at(n));
    expect(text()).toContain(words);
  }
  // it fills in by itself when the assistant is done
  plan = planOf([item()]);
  await said();
  await settle();
  expect(rowOf('ทำป้าย')).toBeDefined();
  // and stays on the screen when reading it again fails
  refuse.get = new ApiError(429, 'rate_limited');
  await said();
  await settle();
  expect(rowOf('ทำป้าย')).toBeDefined();
  expect(document.querySelector('[role="alert"]')).toBeNull();
});
