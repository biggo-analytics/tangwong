import { expect, test } from '@playwright/test';
import { closePeople, gamesTab, houseTool, onboard, person } from './helpers';

test.afterEach(closePeople);

/** A game added as a module (packages/game-xo + src/games/xo) shows up and plays with no house code of its own. */
test('the owner opens an XO table and plays a game against the bot', async ({ browser }) => {
  const errors: string[] = [];
  const p = await person(await browser.newContext(), errors);
  await p.goto('/');
  await onboard(p, 'ต้น');
  await p.getByLabel('ชื่อบ้าน').fill('บ้านโอเอ็กซ์');
  await p.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await p.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(p.getByText('เชื่อมต่อแล้ว')).toBeVisible();

  await houseTool(p, 'จัดวง');
  const manager = p.getByRole('dialog', { name: 'จัดวงในบ้าน' });
  // the house already runs the XO lawn's table (xo-1, "วงโอเอ็กซ์"), so the one opened here is the second
  await manager.getByRole('button', { name: 'เพิ่มวงโอเอ็กซ์' }).click();
  const editor = p.getByRole('dialog', { name: 'เปิดวงโอเอ็กซ์ใหม่' });
  await expect(editor.getByLabel('ชื่อวง')).toHaveValue('วงโอเอ็กซ์ 2');
  await editor.getByRole('button', { name: 'กระดานเดียว' }).click();
  await editor.getByRole('button', { name: 'เปิดวง' }).click();
  await expect(manager.locator('.tlist li', { hasText: 'วงโอเอ็กซ์ 2' })).toContainText('ชนะก่อน 1 กระดาน');
  await p.keyboard.press('Escape');

  await gamesTab(p);
  await p.getByRole('button', { name: 'เข้าวงโอเอ็กซ์ 2' }).click();
  const table = p.getByRole('region', { name: 'วงโอเอ็กซ์' });
  await expect(table.getByRole('heading', { name: 'วงโอเอ็กซ์' })).toBeVisible();
  await table.getByRole('button', { name: 'นั่งตรงนี้' }).first().click();
  await table.getByRole('button', { name: 'เซียน' }).click();
  await expect(table.locator('.x-seat').filter({ hasText: 'ป้าแจ่ม' })).toBeVisible();
  await table.getByRole('button', { name: 'เริ่มเล่น' }).click();
  await expect(table.locator('.x-status')).toContainText('ตาคุณ (X)');

  // play the first free cell whenever it is our turn, until the game ends
  const board = table.getByRole('group', { name: 'กระดานโอเอ็กซ์' });
  for (let i = 0; i < 5; i++) {
    const free = board.locator('.x-cell:not([disabled])').first();
    if (!(await free.isVisible().catch(() => false))) break;
    await free.click();
    await expect(table.locator('.x-status'))
      .not.toContainText('ตาคุณ', { timeout: 3000 })
      .catch(() => {});
    await expect(table.locator('.x-status')).toContainText(/ตาคุณ|ชนะ|เสมอ/, { timeout: 5000 });
  }
  // the perfect bot never loses
  await expect(table.locator('.x-status')).toContainText(/ป้าแจ่ม ชนะแมตช์|เสมอ/);
  await expect(table.getByRole('button', { name: /เริ่มแมตช์ใหม่|กระดานต่อไป/ })).toBeVisible();

  // the gear opens the table's rules (the owner may edit them)
  await table.getByRole('button', { name: 'กติกาวง' }).click();
  await expect(p.getByRole('dialog', { name: 'ตั้งค่าวง' })).toContainText('ชนะแมตช์');
  await p.keyboard.press('Escape');
  await table.getByRole('button', { name: 'ลุกจากวง' }).click();
  await gamesTab(p);
  await expect(p.locator('article.wong', { hasText: 'วงโอเอ็กซ์ 2' })).toContainText('ตาที่ 1');
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});
