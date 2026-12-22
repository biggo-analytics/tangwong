import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

// a 1x1 picture made in code, so no image file is committed
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test('a picture sent in a private chat shows as a thumbnail to the other person', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านรูปส่วนตัว');
  await a.getByRole('button', { name: /^แชท/ }).click();
  const chatA = a.locator('.chat');
  await chatA.getByRole('button', { name: 'คุยส่วนตัวกับคนใหม่' }).click();
  await chatA.getByLabel('ค้นหาชื่อเพื่อน').fill('แพรว');
  await chatA.getByRole('button', { name: /แพรว/ }).click();
  await expect(chatA.getByPlaceholder('ข้อความถึง แพรว')).toBeVisible();

  // the same 📎 button as in a room
  await chatA.locator('input[type=file]').setInputFiles([{ name: 'รูปลับ.png', mimeType: 'image/png', buffer: PNG }]);
  await chatA.getByRole('button', { name: 'ส่ง' }).click();
  const mine = chatA.locator('ol .fmsg.img');
  await expect(mine).toHaveCount(1);

  await b.getByRole('button', { name: /^แชท/ }).click();
  const chatB = b.locator('.chat');
  const dmItem = chatB.getByRole('button', { name: /ต้น/ });
  await expect(dmItem).toContainText('รูปลับ.png');
  await dmItem.click();
  const theirs = chatB.locator('ol .fmsg.img');
  await expect(theirs).toHaveCount(1);
  await expect(theirs.locator('img')).toBeVisible();
  // the picture really loads for the other person
  await expect
    .poll(() => theirs.locator('img').evaluate((el) => (el as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);

  // tap for full size
  await theirs.click();
  await expect(b.locator('[role=dialog]').first()).toBeVisible();
  expect(errors).toEqual([]);
});
