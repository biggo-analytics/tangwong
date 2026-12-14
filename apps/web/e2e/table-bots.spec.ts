import { expect, type Page, test } from '@playwright/test';
import { closePeople, houseTool, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** Walk up to the Pok Deng mat (the house runs one Pok Deng table, so there is no table picker). */
async function openPokDeng(p: Page) {
  await p.getByRole('button', { name: 'ตั้งวง', exact: true }).click();
  await p
    .getByRole('dialog', { name: 'เกม' })
    .getByRole('button', { name: /^เล่นป๊อกเด้ง/ })
    .click();
  const table = p.getByRole('region', { name: 'วงป๊อกเด้ง' });
  await expect(table.getByRole('heading', { name: 'วงป๊อกเด้ง' })).toBeVisible();
  return table;
}

test('the owner turns bots off for a table in จัดวง: a member there can no longer add one, until the owner turns them back on from กติกาวง', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านคนล้วน');

  // the member sits down; bots can be added as always
  const table = await openPokDeng(b);
  await table.getByRole('button', { name: /นั่งลงเล่น/ }).click();
  await expect(table.locator('.seat.me')).toBeVisible();
  const addBot = table.getByRole('button', { name: 'เติมบอท' });
  await expect(addBot.first()).toBeVisible();
  await expect(table.locator('.t-title')).not.toContainText('เล่นกับคนเท่านั้น');

  // the owner turns bots off for that table in จัดวง
  await houseTool(a, 'จัดวง');
  const manager = a.getByRole('dialog', { name: 'จัดวงในบ้าน' });
  await manager.getByRole('button', { name: 'แก้กติกา วงป๊อกเด้ง' }).click();
  const edit = a.getByRole('dialog', { name: 'แก้วงป๊อกเด้ง' });
  const toggle = edit.getByLabel('ให้เติมบอทได้');
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await expect(edit.getByText(/เล่นกับคนเท่านั้น ไม่มีใครเติมบอทได้/)).toBeVisible();
  await edit.getByRole('button', { name: 'บันทึก' }).click();
  await expect(manager.locator('.tlist li', { hasText: 'วงป๊อกเด้ง' })).toContainText('ปิดเติมบอท');
  await a.keyboard.press('Escape');

  // at the table, the member's add-bot buttons are gone and the table says why
  await expect(addBot).toHaveCount(0);
  await expect(table.locator('.t-title')).toContainText('เล่นกับคนเท่านั้น');
  // the member reads the setting in กติกาวง but cannot change it
  await table.getByRole('button', { name: 'กติกาวง' }).click();
  const sheet = b.getByRole('dialog', { name: 'กติกาวงนี้' });
  await expect(sheet.locator('dl')).toContainText('ไม่ได้ · เล่นกับคนเท่านั้น');
  await expect(sheet.getByLabel('ให้เติมบอทได้')).toHaveCount(0);
  await b.keyboard.press('Escape');

  // the owner turns them back on from inside the table
  const own = await openPokDeng(a);
  await own.getByRole('button', { name: 'กติกาวง' }).click();
  const settings = a.getByRole('dialog', { name: 'ตั้งค่าวง' });
  await expect(settings.getByLabel('ให้เติมบอทได้')).not.toBeChecked();
  await settings.getByLabel('ให้เติมบอทได้').check();
  await settings.getByRole('button', { name: 'บันทึก' }).click();
  await expect(settings).toHaveCount(0);

  // the member can add bots again
  await expect(addBot.first()).toBeVisible();
  await expect(table.locator('.t-title')).not.toContainText('เล่นกับคนเท่านั้น');
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});
