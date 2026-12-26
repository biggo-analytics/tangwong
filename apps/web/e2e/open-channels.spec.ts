import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('a member makes an open room, the other finds it in the list and joins and leaves', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านห้องเปิด');
  // B is an ordinary member: no private rooms, but an open room is theirs to make
  await b.getByRole('button', { name: /^แชท/ }).click();
  const chatB = b.locator('.chat');
  await chatB.getByRole('button', { name: 'สร้างห้องแชท' }).click();
  await expect(chatB.getByText('ห้องส่วนตัว')).toHaveCount(0);
  await expect(chatB.getByText('ทุกคนในบ้านอ่านย้อนหลังได้ก่อนเข้าร่วม ต้องเข้าร่วมก่อนส่งข้อความ')).toBeVisible();
  await chatB.getByLabel('ชื่อห้อง').fill('คุยเล่น');
  await chatB.getByLabel(/ห้องนี้ไว้ทำอะไร/).fill('ห้องสำหรับคุยเล่น');
  await chatB.getByRole('button', { name: 'สร้างห้อง', exact: true }).click();
  await expect(chatB.getByRole('button', { name: /คุยเล่น/ })).toBeVisible();

  // A does not have it in their list, but finds it in all rooms
  await a.getByRole('button', { name: /^แชท/ }).click();
  const chatA = a.locator('.chat');
  await chatA.getByRole('button', { name: 'ดูห้องแชททั้งหมด' }).click();
  const row = chatA.locator('.openroom', { hasText: 'คุยเล่น' });
  await expect(row).toContainText('ห้องสำหรับคุยเล่น');
  await row.getByRole('button', { name: 'เข้าร่วม' }).click();
  await expect(row.getByRole('button', { name: 'ออก' })).toBeVisible();
  await expect(row).toContainText('2 คน');
  await row.getByRole('button', { name: 'ออก' }).click();
  await expect(row.getByRole('button', { name: 'เข้าร่วม' })).toBeVisible();
  expect(errors).toEqual([]);
});
