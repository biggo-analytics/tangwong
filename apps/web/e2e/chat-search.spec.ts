import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('search finds a Thai word inside a sentence across rooms and private chats, and jumps to it', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านค้นหา');
  await a.getByRole('button', { name: /^แชท/ }).click();
  await b.getByRole('button', { name: /^แชท/ }).click();
  const chatA = a.locator('.chat');
  const chatB = b.locator('.chat');

  // a private room only A and B are in, with a message in it
  await chatA.getByRole('button', { name: 'สร้างห้องแชต' }).click();
  await chatA.getByLabel('ชื่อห้อง').fill('ทีมลับ');
  await chatA.getByRole('checkbox', { name: /แพรว/ }).check();
  await chatA.getByRole('button', { name: 'สร้างห้อง', exact: true }).click();
  await chatA.getByRole('button', { name: /ทีมลับ/ }).click();
  await chatA.getByLabel('ข้อความ').fill('ประชุมลับเรื่องงบประมาณ');
  await chatA.getByRole('button', { name: 'ส่ง' }).click();
  await chatA.getByRole('button', { name: /ห้องรวม/ }).click();
  await chatA.getByLabel('ข้อความ').fill('พรุ่งนี้มีการประชุมทีมตอนเก้าโมงนะ');
  await chatA.getByRole('button', { name: 'ส่ง' }).click();
  await chatA.getByLabel('ข้อความ').fill('วันนี้อากาศดีมาก');
  await chatA.getByRole('button', { name: 'ส่ง' }).click();
  await chatA.getByRole('button', { name: 'คุยส่วนตัวกับคนใหม่' }).click();
  await chatA.getByLabel('ค้นหาชื่อเพื่อน').fill('แพรว');
  await chatA.getByRole('button', { name: /แพรว/ }).click();
  await chatA.getByLabel('ข้อความ').fill('ขอคุยเรื่องประชุมแบบส่วนตัวหน่อย');
  await chatA.getByRole('button', { name: 'ส่ง' }).click();
  await expect(chatB.getByRole('button', { name: /ทีมลับ/ })).toBeVisible();
  await expect(chatB.getByRole('button', { name: /ต้น/ })).toBeVisible();

  // B searches by a Thai word that sits in the middle of sentences
  await chatB.getByLabel('ค้นหาแชท').fill('ประชุม');
  const res = chatB.locator('.sres');
  await expect(res.locator('section')).toHaveCount(3);
  await expect(res.locator('mark').first()).toHaveText('ประชุม');
  await expect(res.locator('h4').allInnerTexts()).resolves.toEqual(
    expect.arrayContaining([
      expect.stringContaining('ห้องรวม'),
      expect.stringContaining('ทีมลับ'),
      expect.stringContaining('ส่วนตัว'),
    ]),
  );
  await expect(res).not.toContainText('อากาศดี');

  // a plain member who is not in the room never gets its messages: A leaves C-like test by searching a word only in the room
  await chatB.getByLabel('ค้นหาแชท').fill('งบประมาณ');
  await expect(res.locator('.shit')).toHaveCount(1);
  await expect(res.locator('h4')).toContainText('ทีมลับ');

  // click a hit: opens that room at the message
  await res.locator('.shit').click();
  await expect(chatB.getByPlaceholder('ข้อความถึง # ทีมลับ')).toBeVisible();
  await expect(chatB.locator('ol li[data-mid]', { hasText: 'ประชุมลับเรื่องงบประมาณ' })).toHaveClass(/flash/);
  await expect(chatB.getByLabel('ค้นหาแชท')).toHaveValue('');

  // search inside one conversation from its header: only that conversation's hits
  await chatB.getByRole('button', { name: /ห้องรวม/ }).click();
  await chatB.getByRole('button', { name: 'ค้นหาในการสนทนานี้' }).click();
  await chatB.getByRole('textbox', { name: 'ค้นหาในการสนทนานี้' }).fill('ประชุม');
  await expect(chatB.locator('.sres .shit')).toHaveCount(1);
  await expect(chatB.locator('.sres .shit')).toContainText('มีการประชุมทีม');
  await chatB.getByRole('textbox', { name: 'ค้นหาในการสนทนานี้' }).fill('ไม่มีคำนี้แน่นอน');
  await expect(chatB.getByText(/ไม่พบข้อความที่มี/)).toBeVisible();
  expect(errors).toEqual([]);
});
