import { expect, test } from '@playwright/test';
import { closePeople, onboard, person, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('three people make a private group from the new-message list, chat in it, and one leaves', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b, invite } = await twoInHouse(browser, errors, 'บ้านกลุ่มแชท');
  const c = await person(await browser.newContext(), errors);
  await c.goto(invite);
  await onboard(c, 'บอย');
  await expect(c.getByText('เชื่อมต่อแล้ว')).toBeVisible({ timeout: 30000 });

  await a.getByRole('button', { name: /^แชท/ }).click();
  const chatA = a.locator('.chat');
  await chatA.getByRole('button', { name: 'คุยส่วนตัวกับคนใหม่' }).click();
  await chatA.getByRole('button', { name: 'สร้างกลุ่ม', exact: true }).click();
  await chatA.getByRole('button', { name: /แพรว/ }).click();
  await chatA.getByRole('button', { name: /บอย/ }).click();
  await chatA.getByLabel('ชื่อกลุ่ม (ไม่บังคับ)').fill('ทริป');
  await chatA.locator('.gbar').getByRole('button', { name: 'สร้างกลุ่ม' }).click();
  await chatA.getByRole('button', { name: /ทริป/ }).click();
  await chatA.getByLabel('ข้อความ').fill('ไปเที่ยวกัน');
  await chatA.getByRole('button', { name: 'ส่ง' }).click();

  // B finds the group among private messages, with the message
  await b.getByRole('button', { name: /^แชท/ }).click();
  const chatB = b.locator('.chat');
  await expect(chatB.getByRole('button', { name: /ทริป/ })).toContainText('ไปเที่ยวกัน');

  // B leaves: the group goes from their list, and A still has it
  await chatB.getByRole('button', { name: /ทริป/ }).click();
  await chatB.getByRole('button', { name: 'ตั้งค่าห้องนี้' }).click();
  await chatB.getByRole('button', { name: 'ออกจากกลุ่ม' }).click();
  await chatB.getByRole('button', { name: 'ยืนยันออกจากกลุ่ม' }).click();
  await expect(chatB.getByRole('button', { name: /ทริป/ })).toHaveCount(0);
  await expect(chatA.getByRole('button', { name: /ทริป/ })).toBeVisible();
  expect(errors).toEqual([]);
});
