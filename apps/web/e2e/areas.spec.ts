import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse, walk } from './helpers';

test.afterEach(closePeople);

async function openAreas(page: Page) {
  await page.getByRole('button', { name: /^พื้นที่ของบ้าน/ }).click();
  return page.getByRole('dialog', { name: 'พื้นที่ของบ้าน' });
}

test('the owner adds an area, and people walk through its door and back', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors);
  const mapA = a.locator('#wc');
  await (await openAreas(a)).getByRole('button', { name: 'เพิ่มพื้นที่ใหม่' }).click();
  const form = a.getByRole('dialog', { name: 'เพิ่มพื้นที่ใหม่' });
  await form.getByLabel('ชื่อ').fill('สวนผัก');
  await form.getByRole('button', { name: 'สร้างพื้นที่' }).click();
  const list = a.getByRole('dialog', { name: 'พื้นที่ของบ้าน' });
  await list.getByRole('listitem').filter({ hasText: 'สวนผัก' }).getByRole('button', { name: 'ไป' }).click();
  await expect(mapA).toHaveAttribute('data-area', '1');
  await expect(a.locator('.loc b')).toHaveText('สวนผัก');

  // the other person is not in the garden: the list counts one here and one at home
  await expect((await openAreas(b)).getByRole('listitem').filter({ hasText: 'สวนผัก' })).toContainText('1 คน');
  await b.keyboard.press('Escape');

  // arriving, I stand just inside the garden's door: walking up goes home
  await walk(a, mapA, 'ArrowUp', () => false, 1500);
  await expect(mapA).toHaveAttribute('data-area', '0');
  // and just inside the house's door: walking down goes to the garden again
  await walk(a, mapA, 'ArrowDown', () => false, 1500);
  await expect(mapA).toHaveAttribute('data-area', '1');
  expect(errors).toEqual([]);
});
