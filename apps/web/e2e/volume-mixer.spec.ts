import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

async function mixer(page: Page) {
  await page.getByRole('button', { name: 'อื่น ๆ', exact: true }).click();
  await page.getByRole('button', { name: /^ปรับความดังเสียง/ }).click();
  return page.getByRole('dialog', { name: 'ปรับความดังเสียง' });
}

test('each kind of sound has its own volume, kept on this device only', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านปรับเสียง');
  const m = await mixer(a);
  for (const name of ['เสียงเพื่อน', 'เพลงในบ้าน', 'เสียงเกมและเอฟเฟกต์', 'เสียงแจ้งเตือน']) {
    await expect(m.getByRole('slider', { name })).toBeVisible();
  }
  await expect(m.getByRole('slider', { name: 'เสียงเพื่อน' })).toHaveValue('100');
  await m.getByRole('slider', { name: 'เสียงเพื่อน' }).fill('40');
  await m.getByRole('slider', { name: 'เพลงในบ้าน' }).fill('20');
  await m.getByRole('slider', { name: 'เสียงเกมและเอฟเฟกต์' }).fill('60');
  await m.getByRole('slider', { name: 'เสียงแจ้งเตือน' }).fill('0');
  await expect(m.getByText('40%')).toBeVisible();
  await m.getByRole('button', { name: 'เสร็จแล้ว' }).click();

  await a.reload();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible({ timeout: 30000 });
  const again = await mixer(a);
  await expect(again.getByRole('slider', { name: 'เสียงเพื่อน' })).toHaveValue('40');
  await expect(again.getByRole('slider', { name: 'เพลงในบ้าน' })).toHaveValue('20');
  await expect(again.getByRole('slider', { name: 'เสียงเกมและเอฟเฟกต์' })).toHaveValue('60');
  await expect(again.getByRole('slider', { name: 'เสียงแจ้งเตือน' })).toHaveValue('0');
  await again.getByRole('button', { name: 'คืนค่าเดิม' }).click();
  await expect(again.getByRole('slider', { name: 'เสียงเพื่อน' })).toHaveValue('100');
  await expect(again.getByRole('slider', { name: 'เพลงในบ้าน' })).toHaveValue('70');

  // another person's browser is not touched
  await expect((await mixer(b)).getByRole('slider', { name: 'เสียงเพื่อน' })).toHaveValue('100');
  expect(errors).toEqual([]);
});
