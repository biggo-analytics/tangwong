import { expect, test } from '@playwright/test';
import { closePeople, onboard, person } from './helpers';

test.afterEach(closePeople);

test('play Dummy against a bot: deal, draw, discard, bot turn', async ({ browser }) => {
  const errors: string[] = [];
  const a = await person(await browser.newContext(), errors);
  await a.goto('/');
  await onboard(a, 'ต้น');
  await a.getByLabel('ชื่อบ้าน').fill('บ้านดัมมี่');
  await a.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();

  await a.locator('article.wong', { hasText: 'ดัมมี่' }).getByRole('button', { name: 'เข้าวง' }).click();
  const t = a.getByRole('region', { name: 'วงดัมมี่' });
  await expect(t.getByRole('heading', { name: 'วงดัมมี่' })).toBeVisible();
  await t.getByRole('button', { name: 'นั่งที่นี่' }).first().click();
  await t.getByRole('button', { name: 'เติมบอท' }).first().click();
  await t.getByRole('button', { name: 'บอทเซียน' }).click();
  await expect(t.locator('.d-plate', { hasText: 'ป้าแจ่ม' })).toBeVisible();
  await t.getByRole('button', { name: 'เริ่มเกม' }).click();

  // two players → 11 cards each, a head card on the discard pile
  const hand = t.getByRole('group', { name: 'ไพ่ในมือ' }).getByRole('button');
  await expect(hand).toHaveCount(11);
  await expect(t.locator('.d-pc.head')).toHaveCount(1);
  await expect(t.getByText('กองจั่ว 29 ใบ')).toBeVisible();
  await expect(t.locator('.lockchip')).toContainText('ล็อกสำรับ');

  // my turn: draw, pick one card, discard it
  await t.getByRole('button', { name: 'จั่ว', exact: true }).click();
  await expect(hand).toHaveCount(12);
  await hand.first().click();
  await t.getByRole('button', { name: /^ทิ้ง / }).click();
  await expect(hand).toHaveCount(11);
  await expect(t.locator('.d-log')).toContainText('คุณ ทิ้ง');
  // the bot takes its turn by itself and hands it back
  await expect(t.locator('.d-log')).toContainText(/ป้าแจ่ม (จั่ว|เก็บ)/, { timeout: 15_000 });
  await expect(t.locator('.d-plate.me.turn')).toBeVisible({ timeout: 15_000 });
  await a.screenshot({ path: 'test-results/dummy-table.png' });

  expect(errors).toEqual([]);
});
