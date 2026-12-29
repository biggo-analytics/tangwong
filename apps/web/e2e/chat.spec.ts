import { expect, test } from '@playwright/test';
import { closePeople, onboard, person, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('house chat and private messages between two people', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านแชทส่วนตัว');

  // the whole-house room is open first and everyone in the house reads it
  await a.getByRole('button', { name: /^แชท/ }).click();
  const chatA = a.locator('.chat');
  await expect(chatA.getByRole('button', { name: /ห้องรวม/ })).toBeVisible();
  await expect(chatA.getByPlaceholder('ข้อความถึง # ห้องรวม')).toBeVisible();
  await chatA.getByLabel('ข้อความ').fill('สวัสดีทุกคน');
  await chatA.getByRole('button', { name: 'ส่ง' }).click();
  await b.getByRole('button', { name: /^แชท/ }).click();
  await expect(b.locator('.chat ol').getByText('สวัสดีทุกคน')).toBeVisible();

  // A starts a private conversation with B from the picker
  await chatA.getByRole('button', { name: 'คุยส่วนตัวกับคนใหม่' }).click();
  await chatA.getByLabel('ค้นหาชื่อเพื่อน').fill('แพรว');
  await chatA.getByRole('button', { name: /แพรว/ }).click();
  await expect(chatA.getByPlaceholder('ข้อความถึง แพรว')).toBeVisible();
  await chatA.getByLabel('ข้อความ').fill('เรื่องลับนะ');
  await chatA.getByRole('button', { name: 'ส่ง' }).click();

  // B sees an unread badge on A in the private list; the house room is not affected
  const chatB = b.locator('.chat');
  const dmItem = chatB.getByRole('button', { name: /ต้น/ });
  await expect(dmItem.locator('.cbadge')).toHaveText(/1/);
  await expect(dmItem).toContainText('เรื่องลับนะ');
  await dmItem.click();
  await expect(chatB.getByPlaceholder('ข้อความถึง ต้น')).toBeVisible();
  await expect(chatB.locator('ol').getByText('เรื่องลับนะ')).toBeVisible();
  await expect(dmItem.locator('.cbadge')).toHaveCount(0);
  await chatB.getByLabel('ข้อความ').fill('รับทราบ');
  await chatB.getByRole('button', { name: 'ส่ง' }).click();

  await expect(chatA.locator('ol').getByText('รับทราบ')).toBeVisible();
  // a private message never shows in the whole-house room
  await chatA.getByRole('button', { name: /ห้องรวม/ }).click();
  await expect(chatA.locator('ol').getByText('เรื่องลับนะ')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('on a phone the list opens a conversation full width and the back arrow returns', async ({ browser }) => {
  const errors: string[] = [];
  const p = await person(await browser.newContext({ viewport: { width: 390, height: 800 }, locale: 'th-TH' }), errors);
  await p.goto('/');
  await onboard(p, 'ต้น');
  await p.getByLabel('ชื่อบ้าน').fill('บ้านแชทมือถือ');
  await p.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await p.getByRole('button', { name: 'สร้างบ้าน' }).click();
  // The connection badge lives inside the closed mobile drawer.
  await expect(p.getByText('เชื่อมต่อแล้ว')).toBeAttached();

  await p.getByRole('button', { name: 'แชท', exact: true }).click();
  const chat = p.locator('.chat');
  await expect(chat.getByText('ข้อความส่วนตัว', { exact: true })).toBeVisible();
  await expect(chat.getByLabel('ข้อความ')).toHaveCount(0);
  await chat.getByRole('button', { name: /ห้องรวม/ }).click();
  await expect(chat.getByLabel('ข้อความ')).toBeVisible();
  await expect(chat.getByText('ข้อความส่วนตัว', { exact: true })).toHaveCount(0);
  const box = await chat.boundingBox();
  const input = await chat.getByLabel('ข้อความ').boundingBox();
  expect(input!.width).toBeGreaterThan(box!.width * 0.6);
  await chat.getByRole('button', { name: 'กลับไปรายการแชท' }).click();
  await expect(chat.getByText('ข้อความส่วนตัว', { exact: true })).toBeVisible();
  await expect(chat.getByLabel('ข้อความ')).toHaveCount(0);
  expect(errors).toEqual([]);
});
