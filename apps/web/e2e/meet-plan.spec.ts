import { type Browser, expect, test } from '@playwright/test';
import type { MeetPlan, MeetPlanHead, MeetPlanInfo, MeetPlanItem, MeetPlanRequest } from '@tangwong/protocol/meet-plan';
import { closePeople, joinMeeting, onboard, person } from './helpers';

/*
 * From a meeting to the task board (ADR 0051). The house, the room and the socket are real; the assistant's answers are
 * stand-ins, because no model runs in a test. What the house does with a plan (the alarm, the cards, undo, who may read
 * what) is tested with real Durable Objects in apps/worker/test/meet-plan.test.ts.
 */

test.afterEach(closePeople);

const board = { id: 1, name: 'งานวิ่ง', color: '#2f7d5b' };
const item = (over: Partial<MeetPlanItem> & Pick<MeetPlanItem, 'n' | 'title'>): MeetPlanItem => ({
  op: 'new',
  text: over.title,
  uid: 'praew',
  who: ['praew'],
  stage: 'todo',
  sure: true,
  state: 'open',
  heard: [{ at: Date.now() - 60_000, uid: 'praew', text: 'เดี๋ยวแพรวทำให้ค่ะ' }],
  ...over,
});
const planOf = (items: MeetPlanItem[]): MeetPlan => ({
  id: 5,
  state: items.some((i) => i.state === 'open') ? 'ready' : 'done',
  mode: 'ask',
  board: board.id,
  since: Date.now() - 600_000,
  until: Date.now() - 30_000,
  at: Date.now(),
  open: items.filter((i) => i.state === 'open').length,
  on: items.filter((i) => i.state === 'on').length,
  check: items.filter((i) => i.state === 'open' && !i.sure).length,
  room: 'meet',
  roomName: 'ห้องประชุม',
  boardName: board.name,
  boardColor: board.color,
  lists: [
    { id: 1, name: 'รอทำ', stage: 'todo' },
    { id: 2, name: 'กำลังทำ', stage: 'doing' },
    { id: 3, name: 'เสร็จแล้ว', stage: 'done' },
  ],
  members: [
    { uid: 'praew', name: 'แพรว' },
    { uid: 'boy', name: 'บอย' },
  ],
  cards: [{ id: 8, title: 'แก้หน้าเข้าสู่ระบบ' }],
  items,
});
const headOf = ({ items: _, lists: _l, members: _m, cards: _c, ...plan }: MeetPlan): MeetPlanHead => plan;

/** A house with speech, and one person in it. `answer` stands in for the assistant behind the house. */
async function assistantHouse(browser: Browser, answer: (m: MeetPlanRequest) => MeetPlan | MeetPlanInfo) {
  const errors: string[] = [];
  const page = await person(await browser.newContext({ serviceWorkers: 'block' }), errors, 'v1');
  let tell: (m: object) => void = () => {};
  await page.routeWebSocket(/\/api\/houses\/[^/]+\/ws\?/, (client) => {
    client.connectToServer().onMessage((data) => {
      if (typeof data === 'string' && data.startsWith('{')) {
        const m = JSON.parse(data);
        if (m.t === 'welcome') return client.send(JSON.stringify({ ...m, speech: true }));
      }
      client.send(data);
    });
    tell = (m) => client.send(JSON.stringify({ v: 1, ...m }));
  });
  const asked: MeetPlanRequest[] = [];
  await page.route('**/meet-plan', async (route) => {
    const m = route.request().postDataJSON() as MeetPlanRequest;
    asked.push(m);
    await route.fulfill({ json: answer(m) });
  });
  await page.goto('/');
  await onboard(page, 'ทดสอบ');
  await page.getByLabel('ชื่อบ้าน').fill('บ้านทดสอบบอร์ด');
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await page.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(page.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  return { page, errors, asked, tell: (m: object) => tell(m) };
}

test('a meeting feeds a board: its plan is checked, put right, put on the board and taken back', async ({
  browser,
}) => {
  let info: MeetPlanInfo = { on: true, link: null, boards: [{ ...board, admin: true }], plans: [] };
  let plan = planOf([
    item({ n: 1, title: 'ทำป้ายจุดให้น้ำ', due: '2027-01-05' }),
    item({
      n: 2,
      op: 'done',
      card: 8,
      title: 'แก้หน้าเข้าสู่ระบบ',
      text: 'แก้เสร็จและทดสอบแล้ว',
      uid: 'boy',
      who: [],
      stage: 'done',
      from: { stage: 'doing', list: 'กำลังทำ', who: ['boy'], due: '' },
    }),
    item({ n: 3, title: 'หาคนถ่ายรูป', who: [], sure: false, why: ['nobody'] }),
  ]);
  const { page, errors, asked, tell } = await assistantHouse(browser, (m) => {
    if (m.action === 'link') info = { ...info, link: { mode: m.mode, board, mine: true } };
    if (m.action === 'run') info = { ...info, plans: [{ ...headOf(planOf([])), state: 'run' }] };
    if (m.action === 'apply') {
      const on = new Map(m.items.map((c) => [c.n, c]));
      plan = planOf(
        plan.items.map((i) => {
          const c = on.get(i.n);
          return c ? { ...i, title: c.title ?? i.title, who: c.who ?? i.who, state: c.on ? 'on' : 'off' } : i;
        }),
      );
    }
    if (m.action === 'undo') plan = planOf(plan.items.map((i) => ({ ...i, state: 'undone' })));
    if (m.action === 'info')
      return m.who
        ? { ...info, cards: [{ id: 8, title: 'แก้หน้าเข้าสู่ระบบ', stage: 'doing', list: 'กำลังทำ', due: '' }] }
        : info;
    return m.action === 'get' || m.action === 'apply' || m.action === 'undo' ? plan : info;
  });
  await joinMeeting(page);
  const room = page.getByRole('region', { name: 'ห้องประชุม', exact: true });
  const strip = room.getByRole('region', { name: 'งานจากประชุมเข้าบอร์ด' });

  // a board for the room, and everything to be checked first
  await strip.getByRole('button', { name: 'เชื่อมบอร์ด' }).click();
  const link = page.getByRole('dialog', { name: 'เชื่อมประชุมกับบอร์ด' });
  await expect(link.getByRole('radio', { name: /ลงบอร์ดให้เลย/ })).toBeChecked();
  await link.getByText('ให้ฉันตรวจก่อน').click();
  await link.getByRole('button', { name: 'เชื่อมบอร์ด' }).click();
  await expect(link).toBeHidden();
  await expect(strip).toContainText(board.name);
  await expect(strip).toContainText('ตรวจก่อน');

  // read it now: the strip says so, and offers the plan when the house has it
  await strip.getByRole('button', { name: 'อัปเดตบอร์ดจากประชุมนี้' }).click();
  await expect(strip).toContainText('ผู้ช่วยกำลังอ่านประชุม');
  info = { ...info, plans: [headOf(plan)] };
  tell({ t: 'mt.plan' });
  await strip.getByRole('button', { name: 'ตรวจ 3 รายการ' }).click();

  const dialog = page.getByRole('dialog', { name: 'งานจากประชุม' });
  const row = (n: number) => dialog.locator('.mp-row').nth(n);
  await expect(dialog.locator('.mp-person')).toHaveCount(3);
  await expect(row(1)).toContainText('กำลังทำ → เสร็จแล้ว');
  await expect(row(2)).toContainText('ยังไม่มีคนรับ');
  await expect(dialog.getByRole('button', { name: 'ลงบอร์ด 2 รายการ' })).toBeInViewport();
  await row(0).getByRole('button', { name: 'ดูคำพูด' }).click();
  await expect(row(0).locator('q')).toHaveText('เดี๋ยวแพรวทำให้ค่ะ');

  // typed the way people type, with spaces, and Escape puts away only the open list
  await row(0).getByRole('button', { name: 'แก้ไข' }).click();
  const title = row(0).getByLabel('ชื่อการ์ด');
  await title.fill('');
  await title.pressSequentially('ป้าย จุดให้น้ำ');
  await expect(title).toHaveValue('ป้าย จุดให้น้ำ');
  await row(0).getByRole('button', { name: 'คนทำ', exact: true }).click();
  await row(0).getByRole('option', { name: 'บอย', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(row(0).getByRole('listbox')).toBeHidden();
  await expect(dialog).toBeVisible();
  await expect(row(0)).toContainText('แพรว, บอย');
  await row(2).getByRole('button', { name: 'ฉันรับเอง' }).click();
  await expect(row(2)).not.toContainText('ควรตรวจ');

  // on the board, and back
  await dialog.getByRole('button', { name: 'ลงบอร์ด 3 รายการ' }).click();
  await expect(dialog.locator('.mp-did')).toContainText('ลงบอร์ดแล้ว 3 รายการ');
  expect(asked.at(-1)).toEqual({
    action: 'apply',
    plan: 5,
    items: [
      { n: 1, on: true, title: 'ป้าย จุดให้น้ำ', who: ['praew', 'boy'] },
      { n: 2, on: true },
      { n: 3, on: true, who: [expect.any(String)] },
    ],
  });
  await dialog.getByRole('button', { name: 'เลิกทำทั้งหมด' }).click();
  await dialog.getByRole('button', { name: 'กดอีกครั้งเพื่อเลิกทำ 3 รายการ' }).click();
  await expect(dialog.locator('.mp-did')).toContainText('เลิกทำแล้ว');
  expect(asked.at(-1)).toEqual({ action: 'undo', plan: 5 });
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // in a stand-up, the open cards of whoever is speaking stand under the clock
  await room.getByRole('button', { name: /เริ่ม Daily standup/ }).click();
  await expect(room.getByRole('region', { name: 'การ์ดของคนที่กำลังพูด' })).toContainText('แก้หน้าเข้าสู่ระบบ');
  await expect(strip).toBeHidden();
  expect(errors).toEqual([]);
});

test('whoever left the meeting is told once, and the plan fits a phone', async ({ browser }) => {
  const long = 'ทำป้ายบอกทางจุดให้น้ำสำหรับนักวิ่งทุกระยะพร้อมไฟส่องสว่างตอนกลางคืนและป้ายภาษาอังกฤษ '.repeat(2).trim();
  const plan: MeetPlan = {
    ...planOf([
      item({ n: 1, title: long, due: '2027-01-05', state: 'on', card: 20 }),
      item({
        n: 2,
        title: `${long} อีกชุด`,
        sure: false,
        why: ['who', 'due'],
        call: 'พี่ที่อยู่ฝ่ายอาคาร',
        said: 'ช่วงกลางเดือนหน้า',
      }),
      item({
        n: 3,
        title: 'คำที่ยาวมากและไม่มีช่องว่างเลย'.repeat(5),
        sure: false,
        why: ['similar'],
        like: { card: 8, title: long },
      }),
    ]),
    mode: 'auto',
  };
  const { page, errors, tell } = await assistantHouse(browser, (m) =>
    m.action === 'get'
      ? plan
      : {
          on: true,
          link: { mode: 'auto', board, mine: true },
          boards: [{ ...board, admin: true }],
          plans: [headOf(plan)],
        },
  );
  await page.setViewportSize({ width: 390, height: 844 });
  tell({ t: 'mt.plan' });
  const note = page.locator('.mp-notice');
  await expect(note).toContainText('ผู้ช่วยประชุมลงบอร์ดให้แล้ว 1 รายการ · รอตรวจ 2');
  await note.getByRole('button', { name: 'ตรวจ', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'งานจากประชุม' });
  await expect(dialog.locator('.mp-row')).toHaveCount(2);
  await dialog.locator('.mp-row').first().getByRole('button', { name: 'แก้ไข' }).click();
  await expect(dialog.locator('.mp-edit')).toBeVisible();
  // the switch and the buttons stay on the screen, however long the words are
  const over = await dialog.evaluate((d) =>
    [d, ...d.querySelectorAll('.mp-row, .tg, .mp-edit, .mp-foot, .mp-foot button')]
      .filter((el) => el.getBoundingClientRect().right > innerWidth + 0.5 || el.getBoundingClientRect().left < -0.5)
      .map((el) => el.className),
  );
  expect(over).toEqual([]);
  await expect(dialog.locator('.mp-foot button')).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  // seen, so the same plan is not announced again
  tell({ t: 'mt.plan' });
  await expect(note).toBeHidden();
  expect(errors).toEqual([]);
});
