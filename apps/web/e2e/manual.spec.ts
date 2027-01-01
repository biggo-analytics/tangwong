import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('the manual opens from อื่น ๆ and from the "?" of a window', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors);

  await a.getByRole('button', { name: 'อื่น ๆ', exact: true }).click();
  await a.getByRole('button', { name: /^คู่มือ/ }).click();
  const manual = a.getByRole('dialog', { name: 'คู่มือ', exact: true });
  await expect(manual.getByRole('heading', { name: 'เริ่มใช้ตั้งวง' })).toBeVisible();
  await manual.getByLabel('ค้นหาในคู่มือ').fill('แชร์จอ');
  await expect(manual.getByText(/พบ \d+ เรื่อง/)).toBeVisible();
  await a.keyboard.press('Escape');
  await expect(manual).toHaveCount(0);

  await a.getByRole('button', { name: 'แชท', exact: true }).click();
  await a.getByRole('button', { name: 'คู่มือเรื่องนี้' }).first().click();
  const chat = manual.locator('#manual-talk-and-chat--chat');
  await expect(chat).toBeInViewport();
  await expect(chat.getByText('ใครใช้ได้')).toBeVisible();
  await manual.getByRole('button', { name: 'ปิดคู่มือ' }).click();
  await expect(manual).toHaveCount(0);
  await expect(a.getByRole('button', { name: 'คู่มือเรื่องนี้' }).first()).toBeVisible();

  expect(errors).toEqual([]);
});
