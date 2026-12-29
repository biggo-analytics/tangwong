import { type Browser, devices, expect, type Locator, test } from '@playwright/test';
import { closePeople, DEFAULT_MAP, gamesTab, houseTool, onboard, person, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** หมากรุกไทย is a module like chess: open it from "จัดวง", play the bot, and a friend in the house watches. */
test('the owner opens a หมากรุกไทย table, plays the bot, and a friend watches', async ({ browser }) => {
  test.skip(DEFAULT_MAP === 'v2', 'a new house already has its own หมากรุกไทย table; this test adds the first one');
  test.setTimeout(120_000);
  const errors: string[] = [];
  const { a: p, b: friend } = await twoInHouse(browser, errors, 'บ้านหมากรุกไทย');

  await houseTool(p, 'จัดวง');
  const manager = p.getByRole('dialog', { name: 'จัดวงในบ้าน' });
  await manager.getByRole('button', { name: 'เพิ่มวงหมากรุกไทย' }).click();
  const editor = p.getByRole('dialog', { name: 'เปิดวงหมากรุกไทยใหม่' });
  await expect(editor.getByLabel('ชื่อวง')).toHaveValue('วงหมากรุกไทย');
  await editor.getByRole('button', { name: 'กระดานเดียว' }).click();
  await editor.getByRole('button', { name: 'เปิดวง' }).click();
  await expect(manager.locator('.tlist li', { hasText: 'วงหมากรุกไทย' })).toContainText('ชนะก่อน 1 กระดาน');
  await p.keyboard.press('Escape');

  await gamesTab(p);
  await p.getByRole('button', { name: 'เข้าวงหมากรุกไทย' }).click();
  const table = p.getByRole('region', { name: 'วงหมากรุกไทย' });
  await expect(table.getByRole('heading', { name: 'วงหมากรุกไทย' })).toBeVisible();
  await table.getByRole('button', { name: 'นั่งตรงนี้' }).first().click();
  await table.getByRole('button', { name: 'มือใหม่' }).click();
  await expect(table.locator('.ch-seat').filter({ hasText: 'บอทมือใหม่' })).toBeVisible();
  await table.getByRole('button', { name: 'เริ่มเล่น' }).click();
  await expect(table.locator('.ch-status')).toContainText('ตาคุณ (ขาว)');

  // the start position: เบี้ย on the third rows, ขุน d1 facing the black เม็ด d8, เม็ด e1 facing the black ขุน e8
  const board = table.getByRole('group', { name: 'กระดานหมากรุกไทย' });
  const sq = (n: string) => board.locator(`.mk-sq[data-n="${n}"]`);
  await expect(board.locator('.mk-sq[data-p="P"]')).toHaveCount(8);
  await expect(board.locator('.mk-sq[data-p="p"]')).toHaveCount(8);
  for (const [n, piece] of [
    ['a3', 'P'],
    ['h6', 'p'],
    ['d1', 'K'],
    ['e1', 'M'],
    ['d8', 'm'],
    ['e8', 'k'],
    ['c1', 'S'],
    ['b8', 'n'],
    ['a1', 'R'],
  ] as const)
    await expect(sq(n)).toHaveAttribute('data-p', piece);
  await expect(sq('d1')).toHaveAttribute('aria-label', 'd1 ขุนขาว');

  // select the e3 pawn: one move dot, on e4 only (a เบี้ย never steps two squares)
  const centre = (name: string) =>
    sq(name).evaluate((btn) => {
      const cv = btn.closest('fieldset')!.querySelector('canvas')!;
      const a = btn.getBoundingClientRect();
      const c = cv.getBoundingClientRect();
      const k = c.width / cv.width;
      // the square's own rectangle is the bottom `cell` rows of its (taller) button
      const cell = (cv.width - 2) / 8;
      const x = Math.floor((a.left + a.width / 2 - c.left) / k);
      const y = Math.floor((a.bottom - (cell * k) / 2 - c.top) / k);
      const d = cv.getContext('2d')!.getImageData(x, y, 1, 1).data;
      return [d[0]!, d[1]!, d[2]!];
    });
  const isYellow = ([r, g, b]: number[]) => r! > 240 && g! > 215 && b! < 200;
  expect(isYellow(await centre('e4'))).toBe(false);
  await sq('e3').click();
  await expect(table.locator('.ch-status')).toContainText('เลือกช่องที่จะเดิน');
  expect(isYellow(await centre('e4'))).toBe(true);
  expect(isYellow(await centre('e5'))).toBe(false);
  await sq('e4').click();
  await expect(sq('e4')).toHaveAttribute('data-p', 'P');
  await expect(sq('e3')).toHaveAttribute('data-p', '');
  // the bot answers and it is our turn again; the move list has both moves
  await expect(table.locator('.ch-status')).toContainText('ตาคุณ', { timeout: 10_000 });
  await expect(table.locator('.ch-moves li').first().locator('i')).toHaveCount(2);
  await expect(table.locator('.ch-moves li').first().locator('i').first()).toHaveText('e4');
  // no counting while the เบี้ย are still face down
  await expect(table.getByRole('button', { name: 'เริ่มนับ' })).toHaveCount(0);

  // the friend opens the same table from the house: the live board, read-only (both seats are taken)
  await gamesTab(friend);
  await friend.getByRole('button', { name: 'เข้าชมวงหมากรุกไทย', exact: true }).click();
  const watch = friend.getByRole('region', { name: 'วงหมากรุกไทย' });
  await expect(watch).toBeVisible();
  await expect(watch.getByRole('group', { name: 'กระดานหมากรุกไทย' }).locator('.mk-sq[data-n="e4"]')).toHaveAttribute(
    'data-p',
    'P',
  );
  await expect(watch.locator('.ch-status')).toContainText('รอ ต้น (ขาว)');
  await expect(watch.getByRole('button', { name: 'นั่งตรงนี้' })).toHaveCount(0);
  await expect(watch.getByRole('button', { name: 'มือใหม่' })).toHaveCount(0);
  await expect(watch.getByRole('button', { name: 'ยอมแพ้' })).toHaveCount(0);
  await expect(watch.locator('.mk-sq:not([disabled])')).toHaveCount(0);

  // a draw offer needs a second press; the bot says no to an even position, and there is no asking again this move
  await table.getByRole('button', { name: 'เสนอเสมอ' }).click();
  await table.getByRole('button', { name: 'ยืนยันเสนอเสมอ' }).click();
  await expect(table.getByRole('button', { name: 'รออีกฝั่งตอบ…' })).toBeVisible();
  await expect(table.getByRole('button', { name: 'รออีกฝั่งตอบ…' })).toHaveCount(0, { timeout: 10_000 });
  await expect(table.getByRole('button', { name: 'เสนอเสมอ' })).toHaveCount(0);
  await expect(table.locator('.ch-status')).toContainText('ตาคุณ');

  // resigning also asks twice, and ends the single-board match; the friend sees the result too
  await table.getByRole('button', { name: 'ยอมแพ้' }).click();
  await table.getByRole('button', { name: 'ยืนยันยอมแพ้' }).click();
  await expect(table.locator('.banner')).toContainText('คุณแพ้');
  await expect(table.getByRole('button', { name: 'เริ่มแมตช์ใหม่' })).toBeVisible();
  await expect(watch.locator('.ch-status')).toContainText('ชนะแมตช์');

  // the gear opens the table's rules, with the counting rules in the short help
  await table.getByRole('button', { name: 'กติกาวง' }).click();
  const rules = p.getByRole('dialog', { name: 'ตั้งค่าวง' });
  await expect(rules).toContainText('กติกาหมากรุกไทยย่อ');
  await p.keyboard.press('Escape');
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

/** The OX spot on the map offers OX, ฮอส, chess and หมากรุกไทย: the owner picks หมากรุกไทย and the table opens. */
test('the OX spot offers หมากรุกไทย and opens its table', async ({ browser }) => {
  const errors: string[] = [];
  const p = await person(await browser.newContext(), errors);
  await p.goto('/');
  await onboard(p, 'ต้น');
  await p.getByLabel('ชื่อบ้าน').fill('บ้านเลือกหมากรุกไทย');
  await p.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await p.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(p.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await gamesTab(p);
  await p.locator('[data-room="checkers"]').getByRole('button', { name: 'เข้าวง', exact: true }).click();
  const pick = p.getByRole('dialog', { name: 'เล่นเกมอะไรดี' });
  await expect(pick).toContainText('หมากรุกสากล');
  await expect(pick).toContainText('หมากรุกไทย');
  await pick.getByRole('button', { name: 'เล่นหมากรุกไทย' }).click();
  const table = p.getByRole('region', { name: 'วงหมากรุกไทย' });
  await expect(table).toBeVisible();
  await expect(table.getByRole('group', { name: 'กระดานหมากรุกไทย' })).toBeVisible();
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

/** Android Chrome in the chrome project, iPhone Safari in the webkit project (as in mobile.spec.ts). */
const phone = (browser: Browser) => ({
  ...devices[browser.browserType().name() === 'webkit' ? 'iPhone 15' : 'Pixel 7'],
  locale: 'th-TH',
});
const inView = async (l: Locator) => {
  const b = (await l.boundingBox())!;
  const vp = l.page().viewportSize()!;
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(vp.width + 1);
  expect(b.y + b.height).toBeLessThanOrEqual(vp.height + 1);
};

test('the หมากรุกไทย table fits a phone: the whole board, both seats and the buttons on screen', async ({ browser }) => {
  const errors: string[] = [];
  const p = await person(await browser.newContext(phone(browser)), errors);
  await p.goto('/');
  await onboard(p, 'ต้น');
  await p.getByLabel('ชื่อบ้าน').fill('บ้านหมากรุกมือถือ');
  await p.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await p.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(p.locator('.loc b')).toHaveText(DEFAULT_MAP === 'v2' ? 'ทางเดิน' : 'ลานหน้าบ้าน');
  const made = await p.evaluate(async () => {
    const id = location.pathname.split('/')[2];
    const r = await fetch(`/api/houses/${id}/tables`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ game: 'makruk' }),
    });
    return r.status;
  });
  expect(made).toBe(201);
  await p.getByRole('button', { name: /เมนูบ้าน/ }).click();
  await gamesTab(p);
  await p.locator('article.wong', { hasText: 'หมากรุกไทย' }).getByRole('button', { name: 'เข้าวง' }).last().click();
  const table = p.getByRole('region', { name: 'วงหมากรุกไทย' });
  await table.getByRole('button', { name: 'นั่งตรงนี้' }).first().click();
  await table.getByRole('button', { name: 'มือใหม่' }).click();
  await table.getByRole('button', { name: 'เริ่มเล่น' }).click();
  await expect(table.locator('.ch-status')).toContainText('ตาคุณ');
  const board = table.getByRole('group', { name: 'กระดานหมากรุกไทย' });
  await board.locator('.mk-sq[data-n="e3"]').click();
  await board.locator('.mk-sq[data-n="e4"]').click();
  await expect(board.locator('.mk-sq[data-n="e4"]')).toHaveAttribute('data-p', 'P');
  // the bot's answer is the last move now
  await expect(table.locator('.ch-last b')).not.toHaveText('e4', { timeout: 10_000 });
  await expect(table.locator('.ch-status')).toContainText('ตาคุณ');
  // the board with the ขุน standing over the top row, both seats, the status and the buttons are all on screen
  await inView(board.locator('canvas.ch-cv'));
  for (const seat of await table.locator('.ch-seat').all()) await inView(seat);
  await inView(table.locator('.ch-status'));
  await inView(table.getByRole('button', { name: 'ยอมแพ้' }));
  await inView(table.getByRole('button', { name: /ประวัติ/ }));
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});
