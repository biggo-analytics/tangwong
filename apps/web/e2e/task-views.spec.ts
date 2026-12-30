import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

/* The calendar, the timeline, the summary and the sprint windows of a task board. */

/** The tests below ask several times what day it is: near the end of a day in Thailand they wait for the next one. */
test.beforeEach(async () => {
  const left = 86_400_000 - ((Date.now() + 7 * 3_600_000) % 86_400_000);
  if (left > 60_000) return;
  test.setTimeout(150_000);
  await new Promise((ok) => setTimeout(ok, left + 1000));
});
test.afterEach(closePeople);

const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
/** A day some days from today, as the boards keep it (in Thailand), and as they write it. */
const day = (n: number) => new Date(Date.now() + 7 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const fmt = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
const span = (a: string, z: string) =>
  a.slice(0, 7) === z.slice(0, 7) ? `${Number(a.slice(8))} – ${fmt(z)}` : `${fmt(a)} – ${fmt(z)}`;

type Seed = { title: string; start?: string; due?: string; pts?: number };
/** The first board of a new house opens in this view (the choice is kept on the device). */
const inView = (view: string) => `localStorage.setItem('tk-views', '{"1":"${view}"}')`;

/** Says something about the boards over a second connection of the same person. */
async function tell(p: Page, make: { board?: string; cards?: Seed[]; done?: string }) {
  await p.evaluate(async ({ board, cards = [], done }) => {
    type Got = {
      t: string;
      board?: number | { id: number };
      lists?: { id: number }[];
      cards?: { id: number; title: string }[];
      card?: { id: number; title: string };
    };
    const ws = new WebSocket(
      `${location.origin.replace('http', 'ws')}/api/houses/${location.pathname.split('/')[2]}/ws`,
    );
    const got: Got[] = [];
    ws.addEventListener('message', (m) => typeof m.data === 'string' && got.push(JSON.parse(m.data)));
    await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
    const send = (m: object) => ws.send(JSON.stringify({ v: 1, ...m }));
    const answer = async (is: (m: Got) => unknown) => {
      for (;;) {
        const m = got.find(is);
        if (m) return m;
        await new Promise((ok) => setTimeout(ok, 30));
      }
    };
    await answer((m) => m.t === 'welcome');
    let id = 1;
    if (board) {
      send({ t: 'tk.board.add', name: board, kit: 'agile', vis: 'house', members: [], ref: 'e2e-board-1' });
      id = (await answer((m) => m.t === 'tk.board.created')).board as number;
    }
    send({ t: 'tk.open', board: id });
    const b = await answer((m) => m.t === 'tk.board');
    for (const { title, start, ...rest } of cards) {
      send({ t: 'tk.card.add', list: b.lists?.[0]?.id, title, ...rest });
      const k = (await answer((m) => m.t === 'tk.card' && m.card?.title === title)).card;
      if (start) send({ t: 'tk.card.edit', id: k?.id, start });
    }
    const last = b.cards?.find((k) => k.title === done);
    if (last) {
      got.length = 0;
      send({ t: 'tk.card.edit', id: last.id, done: true });
      await answer((m) => m.t === 'tk.card' && m.card?.id === last.id);
    }
    await new Promise((ok) => setTimeout(ok, 200));
    ws.close();
  }, make);
}
async function openBoard(p: Page, name: string) {
  await p.locator('.rail-btn', { hasText: 'งาน' }).first().click();
  await p.locator('.tk-bcard', { hasText: name }).click();
  await expect(p.locator('.tkv')).toBeVisible();
}

test('a card is added on a day of the calendar, dragged to another day and given a date from the tray', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านปฏิทิน', inView('calendar'));
  await tell(a, { board: 'บอร์ดปฏิทิน', cards: [{ title: 'ซื้อสีทาบ้าน' }] });
  await openBoard(a, 'บอร์ดปฏิทิน');
  await openBoard(b, 'บอร์ดปฏิทิน');

  // press a day: the window of the day opens with the cursor in the name of a new card
  const today = a.locator(`[data-day="${day(0)}"]`);
  await today.click({ position: { x: 30, y: 14 } });
  const box = a.getByLabel(`ชื่อการ์ดใหม่ ครบ ${fmt(day(0))}`);
  await expect(box).toBeFocused();
  await box.fill('ส่งใบเสนอราคา');
  await box.press('Enter');
  const bar = (p: Page) => p.locator('.tkv-bar', { hasText: 'ส่งใบเสนอราคา' });
  await expect(bar(a)).toHaveAttribute('aria-label', new RegExp(`, ${fmt(day(0))}, Sprint นี้`));
  await a.keyboard.press('Escape');
  await expect(a.locator('.tkv-pop')).toHaveCount(0);
  await expect(today).toBeFocused();

  // drag it to the other end of the week (every week of the month is on screen)
  const weekday = (new Date(`${day(0)}T00:00:00Z`).getUTCDay() + 6) % 7;
  const to = day(weekday ? -weekday : 6);
  const from = await bar(a).boundingBox();
  const cell = await a.locator(`[data-day="${to}"]`).boundingBox();
  if (!from || !cell) throw new Error('the bar and the day are not on screen');
  await a.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await a.mouse.down();
  await a.mouse.move(cell.x + cell.width / 2, cell.y + cell.height / 2, { steps: 6 });
  await expect(a.locator(`[data-day="${to}"]`)).toHaveClass(/\baim\b/);
  await a.mouse.up();
  await expect(bar(a)).toHaveAttribute('aria-label', new RegExp(`, ${fmt(to)}, `));
  // letting go is not a press: no card has opened; and the other person sees the new day
  await expect(a.locator('.tkv-ghost')).toHaveCount(0);
  await expect(bar(b)).toHaveAttribute('aria-label', new RegExp(`, ${fmt(to)}, `));
  // the message about it has the way back
  const toast = a.locator('.tk-toast');
  await expect(toast).toContainText(`วันที่ของ “ส่งใบเสนอราคา” เป็น ${fmt(to)} แล้ว`);
  await toast.getByRole('button', { name: 'เลิกทำ' }).click();
  for (const p of [a, b]) await expect(bar(p)).toHaveAttribute('aria-label', new RegExp(`, ${fmt(day(0))}, `));

  // a card without a date waits in the tray; its menu gives it one without dragging
  const tray = a.locator('[data-tray]');
  await expect(tray).toContainText('ซื้อสีทาบ้าน');
  await a.getByRole('button', { name: 'ใส่วันที่ให้ ซื้อสีทาบ้าน' }).click();
  await a.getByRole('menuitem', { name: /^วันนี้/ }).click();
  await expect(tray).not.toContainText('ซื้อสีทาบ้าน');
  await expect(b.locator('.tkv-bar', { hasText: 'ซื้อสีทาบ้าน' })).toHaveAttribute(
    'aria-label',
    new RegExp(`, ${fmt(day(0))}, `),
  );
  expect(errors).toEqual([]);
});

test('a bar of the timeline is moved and made longer with the keys', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านไทม์ไลน์', inView('timeline'));
  await tell(a, { board: 'บอร์ดเวลา', cards: [{ title: 'ทาสีห้อง', start: day(1), due: day(3) }] });
  await openBoard(a, 'บอร์ดเวลา');
  await openBoard(b, 'บอร์ดเวลา');
  const bar = (p: Page) => p.locator('.tkv-tb', { hasText: 'ทาสีห้อง' });
  const dates = (from: number, to: number) => new RegExp(`^ทาสีห้อง, ${span(day(from), day(to))}, `);
  await expect(bar(a)).toHaveAttribute('aria-label', dates(1, 3));

  // two days later, and the end one day more; the bar keeps the focus
  await bar(a).focus();
  await a.keyboard.press('ArrowRight');
  await a.keyboard.press('ArrowRight');
  await a.keyboard.press('Shift+ArrowRight');
  await expect(bar(a)).toHaveAttribute('aria-label', dates(3, 6));
  await expect(bar(b)).toHaveAttribute('aria-label', dates(3, 6));
  await expect(bar(a)).toBeFocused();

  // by person: nobody is on it
  await a.getByRole('button', { name: 'คน', exact: true }).click();
  await expect(a.getByRole('region', { name: 'ยังไม่มีคนรับผิดชอบ' })).toContainText('ทาสีห้อง');
  expect(errors).toEqual([]);
});

test('a sprint is planned, started, followed in the summary and finished', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านสปรินต์', inView('dash'));
  const cards = [{ title: 'ทำหน้าแรก', pts: 5 }, { title: 'ต่อระบบจ่ายเงิน', pts: 8 }, { title: 'เขียนคู่มือ' }];
  await tell(a, { board: 'บอร์ดรอบงาน', cards });
  await openBoard(a, 'บอร์ดรอบงาน');
  const tile = (p: Page, name: string) => p.locator('.tkv-tile', { hasText: name });
  await expect(tile(a, 'ยังไม่เสร็จ')).toContainText('13 แต้ม');

  // the plan: a week, two cards, and points for the one that had none
  await a.getByRole('button', { name: 'วางแผนและเริ่ม' }).click();
  const plan = a.getByRole('dialog', { name: 'วางแผน Sprint 1' });
  await plan.getByRole('button', { name: '1 สัปดาห์' }).click();
  await expect(plan.getByLabel('จบ', { exact: true })).toHaveValue(day(6));
  await plan.getByRole('checkbox', { name: /ทำหน้าแรก/ }).check();
  await plan.getByRole('checkbox', { name: /เขียนคู่มือ/ }).check();
  await plan.getByLabel('แต้มของ เขียนคู่มือ').fill('2');
  await expect(plan.locator('.tkv-sum')).toContainText('2 การ์ด · 7 แต้ม');
  await plan.getByRole('button', { name: 'บันทึกแผน' }).click();
  const sprint = a.getByRole('region', { name: 'Sprint 1', exact: true });
  await expect(sprint).toContainText('วางไว้ 2 การ์ด 7 แต้ม');

  await a.getByRole('button', { name: 'วางแผนและเริ่ม' }).click();
  await plan.getByRole('button', { name: 'เริ่ม Sprint' }).click();
  await expect(sprint).toContainText('เสร็จ 0 จาก 2 การ์ด');
  await expect(tile(a, 'แต้มที่เหลือใน Sprint')).toContainText('จาก 7 แต้ม');

  // the other person sees the numbers move when a card is finished
  await openBoard(b, 'บอร์ดรอบงาน');
  await tell(a, { done: 'ทำหน้าแรก' });
  for (const p of [a, b]) {
    await expect(p.getByRole('region', { name: 'งานที่เหลือใน Sprint' })).toContainText('เหลือ 2 จาก 7 แต้ม');
    await expect(tile(p, 'เสร็จแล้ว').locator('b')).toHaveText('1');
  }

  // the end: what is not finished goes back to the backlog, and the speed is known
  await a.getByRole('button', { name: 'จบ Sprint', exact: true }).click();
  const end = a.getByRole('dialog', { name: 'จบ Sprint 1' });
  await expect(end.locator('.tkv-tile').first()).toContainText('1 / 2');
  await end.getByRole('radio', { name: 'กลับไปที่ Backlog' }).check();
  await end.getByRole('button', { name: 'จบ Sprint', exact: true }).click();
  await expect(a.getByRole('region', { name: 'ความเร็วของทีม' })).toContainText('ทำได้เฉลี่ย 5 แต้ม');
  await expect(a.getByRole('button', { name: 'เพิ่ม Sprint' })).toBeVisible();
  expect(errors).toEqual([]);
});
