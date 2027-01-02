import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('hand the house to a friend, who then deletes it for everyone', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านโอนแล้วลบ');

  // A (owner) makes B the owner
  await a.getByRole('button', { name: 'สมาชิก' }).click();
  const rowB = a.locator('.members li', { hasText: 'แพรว' });
  await rowB.getByRole('button', { name: 'จัดการสมาชิก แพรว' }).click();
  await expect(rowB.getByText(/เจ้าของใหม่เข้าถึงทุกโครงการ/)).toBeVisible();
  await rowB.getByRole('button', { name: 'ให้เป็นเจ้าของ' }).click();
  await rowB.getByRole('button', { name: 'ยืนยันให้ แพรว' }).click();
  await expect(rowB).toContainText('เจ้าของบ้าน');
  await expect(a.locator('.members li', { has: a.getByText('ต้น', { exact: true }) })).toContainText('ผู้ช่วยดูแล');
  await expect(a.getByRole('button', { name: /ลบบ้านถาวร/ })).toHaveCount(0);
  await a.keyboard.press('Escape');

  // B is now the owner and deletes the house after typing its name
  await b.getByRole('button', { name: 'สมาชิก' }).click();
  await b.getByRole('tab', { name: 'ตั้งค่าบ้าน' }).click();
  await b.getByRole('button', { name: /^ลบบ้านถาวร ลบทุกอย่าง/ }).click();
  const del = b.getByRole('button', { name: 'ลบบ้านถาวร', exact: true });
  await expect(del).toBeDisabled();
  await b.getByLabel(/พิมพ์ชื่อบ้าน/).fill('บ้านโอนแล้วลบ');
  await del.click();
  await expect(b.getByRole('heading', { name: 'สร้างบ้านใหม่' })).toBeVisible();

  // A is sent home too, and the house is gone from their list
  await expect(a.getByRole('heading', { name: 'สร้างบ้านใหม่' })).toBeVisible();
  await expect(a.getByText('บ้านโอนแล้วลบ')).toHaveCount(0);
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});
