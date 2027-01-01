import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { closePeople, onboard, person, twoInHouse } from './helpers';

test.afterEach(closePeople);

// สีไหนเอ่ย: guess a secret colour from a clue (packages/game-colorcue + src/games/colorcue). It needs three people.
const ROWS = [...'กขคงจชดตนบปผมยรลวส'];
interface Spot {
  c: number;
  r: number;
}

async function threeAtTable(browser: Browser, errors: string[], house: string) {
  const { a, b, invite } = await twoInHouse(browser, errors, house);
  const c = await person(await browser.newContext(), errors);
  await c.goto(invite);
  await onboard(c, 'มีนา');
  await expect(c.getByText('เชื่อมต่อแล้ว')).toBeVisible({ timeout: 30_000 });
  const open = async (p: Page, start: RegExp) => {
    await p.getByRole('button', { name: 'ตั้งวง', exact: true }).click();
    await p.getByRole('dialog', { name: 'เกม' }).getByRole('button', { name: start }).click();
    const table = p.getByRole('region', { name: 'สีไหนเอ่ย' });
    await table.getByRole('button', { name: 'นั่งเล่น' }).click();
    await expect(table.getByRole('button', { name: /^(รออีก \d คน|เริ่มเกม)$/ })).toBeVisible();
    return table;
  };
  const ta = await open(a, /^เล่นสีไหนเอ่ย/);
  const tb = await open(b, /สีไหนเอ่ย/);
  const tc = await open(c, /สีไหนเอ่ย/);
  return { tables: [ta, tb, tc] as const, pages: [a, b, c] as const };
}

/** Tap a cell of the whole board. */
async function tap(table: Locator, { c, r }: Spot) {
  const board = table.locator('canvas.cue-full');
  const box = (await board.boundingBox())!;
  const side = (box.width - 22) / 32;
  await board.click({ position: { x: 22 + (c + 0.5) * side, y: 18 + (r + 0.5) * side } });
}
const pinAt = async (table: Locator, at: Spot) => {
  await tap(table, at);
  await table.getByRole('button', { name: 'วางหมุด' }).click();
};
/** The secret, as the hinter's own screen names it. */
async function secretOf(table: Locator): Promise<Spot> {
  const name = table.locator('.cue-clue .cue-word').first();
  await expect(name).toHaveText(/^[ก-ส] \d+$/);
  const [row, column] = (await name.textContent())!.split(' ');
  return { c: Number(column) - 1, r: ROWS.indexOf(row!) };
}
const beside = (at: Spot, dx: number): Spot => ({ c: at.c + (at.c + dx < 32 ? dx : -dx), r: at.r });
const below = (at: Spot): Spot => ({ c: at.c, r: at.r + (at.r < 17 ? 1 : -1) });
const farFrom = (at: Spot, i: number): Spot => ({ c: (at.c + 12 + i * 3) % 32, r: (at.r + 6) % 18 });

test('a typed game to the goal: banned words, a taken cell, and everybody hinting once', async ({ browser }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { tables } = await threeAtTable(browser, errors, 'บ้านใบ้สี');
  const [host, friend] = tables;

  // only the host sets the table up: a goal of their own
  await expect(friend.getByRole('button', { name: /^แต้มเป้า/ })).toBeDisabled();
  await host.getByRole('button', { name: /^แต้มเป้า/ }).click();
  await host.getByRole('option', { name: /กำหนดเอง/ }).click();
  const goal = host.getByRole('textbox', { name: 'แต้มเป้าที่กำหนดเอง' });
  await goal.fill('120');
  await expect(host.getByRole('button', { name: 'เริ่มเกม' })).toBeDisabled();
  await goal.fill('5');
  await goal.press('Enter');
  await expect(friend.getByRole('button', { name: /^แต้มเป้า/ })).toContainText('5 แต้ม');
  await host.getByRole('button', { name: 'เริ่มเกม' }).click();

  for (let turn = 0; turn < 3; turn++) {
    const hinter = tables[turn]!;
    const guessers = tables.filter((t) => t !== hinter);
    await expect(hinter.getByRole('radiogroup', { name: 'สีลับ 4 ตัวเลือก' })).toBeVisible();
    for (const g of guessers) await expect(g.getByRole('radiogroup')).toHaveCount(0);
    await hinter.getByRole('radio').nth(1).click();
    const clue = hinter.getByRole('textbox', { name: 'คำใบ้ 1 คำ' });
    if (turn === 0) {
      await clue.fill('สีแดง');
      await clue.press('Enter');
      await expect(hinter.getByRole('alert')).toContainText('ใช้ชื่อสีไม่ได้');
    }
    await clue.fill('ทะเล');
    await hinter.getByRole('button', { name: 'ส่งคำใบ้' }).click();
    const secret = await secretOf(hinter);
    const [first, second] = guessers as [Locator, Locator];
    await expect(first.getByText('ทะเล')).toBeVisible();
    await expect(first.getByText('สีลับ', { exact: true })).toHaveCount(0);

    // in the first turn แพรว pins the secret itself; after that both stay far from it
    const one = turn === 0 ? secret : farFrom(secret, 0);
    await pinAt(first, one);
    if (turn === 0) {
      await tap(second, one);
      await expect(second.getByText('แพรววางช่องนี้แล้ว')).toBeVisible();
      await expect(second.getByRole('button', { name: 'วางหมุด' })).toBeDisabled();
    }
    await pinAt(second, turn === 0 ? beside(secret, 1) : farFrom(secret, 1));

    await hinter.getByRole('textbox', { name: 'คำใบ้เพิ่ม' }).fill('ตอนเช้า');
    await hinter.getByRole('button', { name: 'ส่งคำใบ้' }).click();
    await expect(first.getByText('ตอนเช้า')).toBeVisible();
    await pinAt(first, turn === 0 ? below(secret) : farFrom(secret, 2));
    await pinAt(second, turn === 0 ? beside(secret, 3) : farFrom(secret, 3));

    for (const t of tables) await expect(t.getByText('เฉลย', { exact: true })).toBeVisible();
    if (turn === 0) await expect(host.getByText('เล่นอีก 2 ตาให้ทุกคนได้ใบ้เท่ากัน')).toBeVisible();
    await friend.getByRole('button', { name: turn < 2 ? 'ตาถัดไป' : 'ดูผล' }).click();
  }

  for (const t of tables) await expect(t.getByRole('heading', { name: /ชนะ$/ })).toBeVisible();
  await expect(host.getByRole('heading', { name: 'แพรวชนะ' })).toBeVisible();
  await expect(host.locator('.cue-log > div')).toHaveCount(3);
  await host.getByRole('button', { name: 'กลับไปตั้งวง' }).click();
  await expect(host.getByRole('button', { name: 'เริ่มเกม' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a spoken turn, with one guesser on a phone', async ({ browser }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  const { tables, pages } = await threeAtTable(browser, errors, 'บ้านพูดใบ้');
  const [host, friend, phone] = tables;
  await pages[2].setViewportSize({ width: 390, height: 780 });

  await host.getByRole('button', { name: /^วิธีใบ้/ }).click();
  await host.getByRole('option', { name: /^พูด/ }).click();
  await expect(friend.getByRole('button', { name: /^วิธีใบ้/ })).toContainText('พูด');
  await host.getByRole('button', { name: 'เริ่มเกม' }).click();

  // nobody can pin, and no clock runs, until the hinter says the clue is out
  await expect(friend.getByText(/วางหมุดได้เมื่อ/)).toBeVisible();
  await expect(friend.getByRole('timer')).toHaveCount(0);
  await host.getByRole('button', { name: 'ใบ้แล้ว' }).click();
  await expect(friend.getByRole('timer')).toBeVisible();
  await expect(friend.getByRole('textbox')).toHaveCount(0);

  // the phone has a map of the whole board over a part of it that drags; the arrows step a cell at a time
  await expect(phone.locator('canvas.cue-mini')).toBeVisible();
  await expect(phone.locator('canvas.cue-zoom')).toBeVisible();
  const round = async () => {
    await phone.getByRole('button', { name: 'ขยับขวา 1 ช่อง' }).click();
    await phone.getByRole('button', { name: 'ขยับลง 1 ช่อง' }).click();
    await phone.getByRole('button', { name: 'วางหมุด' }).click();
    await expect(phone.getByText('วางหมุดแล้ว รอคนอื่น')).toBeVisible();
  };
  await round();
  await pinAt(friend, { c: 20, r: 12 });
  await host.getByRole('button', { name: 'ไม่ใบ้เพิ่ม' }).click();
  await expect(friend.getByText('ไม่ใบ้เพิ่ม')).toBeVisible();
  await round();
  await pinAt(friend, { c: 22, r: 13 });

  for (const t of tables) await expect(t.getByText('เฉลย', { exact: true })).toBeVisible();
  await phone.getByRole('button', { name: 'ตาถัดไป' }).click();
  await expect(friend.getByRole('button', { name: 'ใบ้แล้ว' })).toBeVisible();
  expect(errors).toEqual([]);
});
