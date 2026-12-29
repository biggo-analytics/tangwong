import { expect, test } from '@playwright/test';
import { closePeople, gamesTab, houseTool, onboard, person } from './helpers';

test.afterEach(closePeople);

/** หมากรุกสากล is a module like ฮอส: open it from "จัดวง", pick a piece, move it and the bot answers. */
test('the owner opens a chess table, selects a piece, moves and the bot replies', async ({ browser }) => {
  const errors: string[] = [];
  const p = await person(await browser.newContext(), errors);
  await p.goto('/');
  await onboard(p, 'ต้น');
  await p.getByLabel('ชื่อบ้าน').fill('บ้านหมากรุก');
  await p.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await p.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(p.getByText('เชื่อมต่อแล้ว')).toBeVisible();

  await houseTool(p, 'จัดวง');
  const manager = p.getByRole('dialog', { name: 'จัดวงในบ้าน' });
  await manager.getByRole('button', { name: 'เพิ่มวงหมากรุกสากล' }).click();
  const editor = p.getByRole('dialog', { name: 'เปิดวงหมากรุกสากลใหม่' });
  await expect(editor.getByLabel('ชื่อวง')).toHaveValue('วงหมากรุกสากล');
  await editor.getByRole('button', { name: 'กระดานเดียว' }).click();
  await editor.getByRole('button', { name: 'ทอง–ดำ' }).click();
  await editor.getByRole('button', { name: 'เปิดวง' }).click();
  await expect(manager.locator('.tlist li', { hasText: 'วงหมากรุกสากล' })).toContainText('ชนะก่อน 1 กระดาน');
  await p.keyboard.press('Escape');

  await gamesTab(p);
  await p.getByRole('button', { name: 'เข้าวงหมากรุกสากล' }).click();
  const table = p.getByRole('region', { name: 'วงหมากรุกสากล' });
  await expect(table.getByRole('heading', { name: 'วงหมากรุกสากล' })).toBeVisible();
  await table.getByRole('button', { name: 'นั่งตรงนี้' }).first().click();
  await table.getByRole('button', { name: 'มือใหม่' }).click();
  await expect(table.locator('.ch-seat').filter({ hasText: 'บอทมือใหม่' })).toBeVisible();
  await table.getByRole('button', { name: 'เริ่มเล่น' }).click();
  await expect(table.locator('.ch-status')).toContainText('ตาคุณ (ทอง)');

  // the start position: 16 pawns, 32 pieces
  const board = table.getByRole('group', { name: 'กระดานหมากรุกสากล' });
  await expect(board.locator('.ch-sq[data-p="P"]')).toHaveCount(8);
  await expect(board.locator('.ch-sq[data-p="p"]')).toHaveCount(8);
  await expect(board.locator('.ch-sq[data-p="K"]')).toHaveCount(1);

  // select the e2 pawn: the move dots show on e3 and e4 (a yellow pixel in the middle of those squares)
  const centre = (name: string) =>
    board.locator(`.ch-sq[data-n="${name}"]`).evaluate((btn) => {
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
  expect(isYellow(await centre('e3'))).toBe(false);
  await board.locator('.ch-sq[data-n="e2"]').click();
  await expect(table.locator('.ch-status')).toContainText('เลือกช่องที่จะเดิน');
  expect(isYellow(await centre('e3'))).toBe(true);
  expect(isYellow(await centre('e4'))).toBe(true);
  expect(isYellow(await centre('e5'))).toBe(false);
  // an illegal square just drops the selection
  await board.locator('.ch-sq[data-n="e5"]').click();
  expect(isYellow(await centre('e3'))).toBe(false);

  await board.locator('.ch-sq[data-n="e2"]').click();
  await board.locator('.ch-sq[data-n="e4"]').click();
  await expect(board.locator('.ch-sq[data-n="e4"]')).toHaveAttribute('data-p', 'P');
  await expect(board.locator('.ch-sq[data-n="e2"]')).toHaveAttribute('data-p', '');
  // the bot answers and it is our turn again; the move list has both moves
  await expect(table.locator('.ch-status')).toContainText('ตาคุณ', { timeout: 10_000 });
  await expect(table.locator('.ch-moves li').first().locator('i')).toHaveCount(2);
  await expect(table.locator('.ch-moves li').first().locator('i').first()).toHaveText('e4');

  // a draw offer needs a second press; the bot says no to an even position
  await table.getByRole('button', { name: 'เสนอเสมอ' }).click();
  await table.getByRole('button', { name: 'ยืนยันเสนอเสมอ' }).click();
  await expect(table.getByRole('button', { name: 'เสนอเสมอ' })).toBeVisible({ timeout: 10_000 });
  await expect(table.locator('.ch-status')).toContainText('ตาคุณ');

  // resigning also asks twice, and ends the single-board match
  await table.getByRole('button', { name: 'ยอมแพ้' }).click();
  await table.getByRole('button', { name: 'ยืนยันยอมแพ้' }).click();
  await expect(table.locator('.banner')).toContainText('คุณแพ้');
  await expect(table.getByRole('button', { name: 'เริ่มแมตช์ใหม่' })).toBeVisible();

  // the gear opens the table's rules, including the colour pair
  await table.getByRole('button', { name: 'กติกาวง' }).click();
  await expect(p.getByRole('dialog', { name: 'ตั้งค่าวง' })).toContainText('สีหมาก');
  await p.keyboard.press('Escape');
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

/** The OX spot on the map offers OX, ฮอส and หมากรุกสากล: the owner picks chess and the table opens on the spot. */
test('the OX spot offers หมากรุกสากล and opens a chess table', async ({ browser }) => {
  const errors: string[] = [];
  const p = await person(await browser.newContext(), errors);
  await p.goto('/');
  await onboard(p, 'ต้น');
  await p.getByLabel('ชื่อบ้าน').fill('บ้านเลือกหมากรุก');
  await p.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await p.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(p.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await gamesTab(p);
  await p.locator('[data-room="checkers"]').getByRole('button', { name: 'เข้าวง', exact: true }).click();
  const pick = p.getByRole('dialog', { name: 'เล่นเกมอะไรดี' });
  await expect(pick).toContainText('โอเอ็กซ์');
  await expect(pick).toContainText('หมากฮอส');
  await expect(pick).toContainText('หมากรุกสากล');
  await pick.getByRole('button', { name: 'เล่นหมากรุกสากล' }).click();
  await expect(p.getByRole('region', { name: 'วงหมากรุกสากล' })).toBeVisible();
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});
