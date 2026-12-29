import { expect, test } from '@playwright/test';
import { closePeople, gamesTab, houseTool, onboard, person } from './helpers';

test.afterEach(closePeople);

/** หมากฮอส is a module like XO: open it from "จัดวง", play a move against the bot, and the bot answers. */
test('the owner opens a ฮอส table, makes a move and the bot replies', async ({ browser }) => {
  const errors: string[] = [];
  const p = await person(await browser.newContext(), errors);
  await p.goto('/');
  await onboard(p, 'ต้น');
  await p.getByLabel('ชื่อบ้าน').fill('บ้านหมากฮอส');
  await p.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await p.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(p.getByText('เชื่อมต่อแล้ว')).toBeVisible();

  await houseTool(p, 'จัดวง');
  const manager = p.getByRole('dialog', { name: 'จัดวงในบ้าน' });
  await manager.getByRole('button', { name: 'เพิ่มวงหมากฮอส' }).click();
  const editor = p.getByRole('dialog', { name: 'เปิดวงหมากฮอสใหม่' });
  await expect(editor.getByLabel('ชื่อวง')).toHaveValue('วงหมากฮอส');
  await editor.getByRole('button', { name: 'กระดานเดียว' }).click();
  await editor.getByRole('button', { name: 'เปิดวง' }).click();
  await expect(manager.locator('.tlist li', { hasText: 'วงหมากฮอส' })).toContainText('ชนะก่อน 1 กระดาน');
  await p.keyboard.press('Escape');

  await gamesTab(p);
  await p.getByRole('button', { name: 'เข้าวงหมากฮอส' }).click();
  const table = p.getByRole('region', { name: 'วงหมากฮอส' });
  await expect(table.getByRole('heading', { name: 'วงหมากฮอส' })).toBeVisible();
  await table.getByRole('button', { name: 'นั่งตรงนี้' }).first().click();
  // three bot levels for the empty seat
  await expect(table.getByRole('button', { name: 'ใจถึง' })).toBeVisible();
  await expect(table.getByRole('button', { name: 'เซียน' })).toBeVisible();
  await table.getByRole('button', { name: 'มือใหม่' }).click();
  await expect(table.locator('.h-seat').filter({ hasText: 'ไอ้ด่าง' })).toBeVisible();
  await table.getByRole('button', { name: 'เริ่มเล่น' }).click();
  await expect(table.locator('.h-status')).toContainText('ตาคุณ (ขาว)');

  // the board: 8 cream and 8 red men; a capture-free opening move is legal for a front-row man
  const board = table.getByRole('group', { name: 'กระดานหมากฮอส' });
  await expect(board.locator('.h-sq[data-p="1"]')).toHaveCount(8);
  await expect(board.locator('.h-sq[data-p="2"]')).toHaveCount(8);
  await board.locator('.h-sq[data-sq="49"]').click(); // row 7, column 2
  await board.locator('.h-sq[data-sq="42"]').click(); // forward to row 6, column 3
  await expect(board.locator('.h-sq[data-sq="42"]')).toHaveAttribute('data-p', '1');
  await expect(board.locator('.h-sq[data-sq="49"]')).toHaveAttribute('data-p', '0');
  // the bot answers and it is our turn again
  await expect(table.locator('.h-status')).toContainText('รอ');
  await expect(table.locator('.h-status')).toContainText('ตาคุณ', { timeout: 10_000 });
  // the bot has moved one of its men off the first two rows
  await expect(board.locator('.h-sq[data-p="2"]')).toHaveCount(8);
  const moved = await board
    .locator('.h-sq[data-p="2"]')
    .evaluateAll((els) => els.map((e) => Number((e as HTMLElement).dataset.sq)));
  expect(moved.some((i) => i >= 16)).toBe(true);

  // the gear opens the table's rules, including the draw rule
  await table.getByRole('button', { name: 'กติกาวง' }).click();
  await expect(p.getByRole('dialog', { name: 'ตั้งค่าวง' })).toContainText('ชนะแมตช์');
  await p.keyboard.press('Escape');
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

/** The OX spot on the map offers OX and ฮอส: the owner picks ฮอส and the table opens on the spot. */
test('the OX spot offers a choice of games and opens a ฮอส table', async ({ browser }) => {
  const errors: string[] = [];
  const p = await person(await browser.newContext(), errors);
  await p.goto('/');
  await onboard(p, 'ต้น');
  await p.getByLabel('ชื่อบ้าน').fill('บ้านเลือกเกม');
  await p.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await p.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(p.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await gamesTab(p);
  await p.locator('[data-room="checkers"]').getByRole('button', { name: 'เข้าวง', exact: true }).click();
  const pick = p.getByRole('dialog', { name: 'เล่นเกมอะไรดี' });
  await expect(pick).toContainText('โอเอ็กซ์');
  await expect(pick).toContainText('หมากฮอส');
  await pick.getByRole('button', { name: 'เล่นหมากฮอส' }).click();
  await expect(p.getByRole('region', { name: 'วงหมากฮอส' })).toBeVisible();
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});
