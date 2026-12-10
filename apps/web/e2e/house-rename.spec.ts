import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('the owner renames the house: both people see it live, a member has no pencil', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านชื่อเก่า');
  await expect(a.locator('.side-head h1')).toContainText('บ้านชื่อเก่า');
  await expect(b.locator('.side-head h1')).toContainText('บ้านชื่อเก่า');
  await expect(b.getByRole('button', { name: 'เปลี่ยนชื่อบ้าน' })).toHaveCount(0);

  // cancel leaves the name alone
  await a.getByRole('button', { name: 'เปลี่ยนชื่อบ้าน' }).click();
  await expect(a.getByRole('button', { name: 'ชวน' })).toHaveCount(0);
  await a.locator('#house-name-edit').fill('ไม่เอาชื่อนี้');
  await a.keyboard.press('Escape');
  await expect(a.locator('.side-head h1')).toContainText('บ้านชื่อเก่า');
  await expect(a.getByRole('button', { name: 'ชวน' })).toBeVisible();

  // unchanged name cannot be saved; a new one can
  await a.getByRole('button', { name: 'เปลี่ยนชื่อบ้าน' }).click();
  await expect(a.getByRole('button', { name: 'บันทึก' })).toBeDisabled();
  await a.locator('#house-name-edit').fill('บ้านชื่อใหม่');
  await a.locator('#house-name-edit').press('Enter');
  await expect(a.getByText('เปลี่ยนชื่อบ้านแล้ว')).toBeVisible();
  await expect(a.locator('.side-head h1')).toContainText('บ้านชื่อใหม่');
  await expect(b.locator('.side-head h1')).toContainText('บ้านชื่อใหม่');
  await expect(b.getByRole('button', { name: 'เปลี่ยนชื่อบ้าน' })).toHaveCount(0);
  expect(errors).toEqual([]);
});
