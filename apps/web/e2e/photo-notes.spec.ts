import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test('a note that is a picture alone, and a comment that is a picture alone', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านโน้ตรูป');
  await a.getByRole('button', { name: 'บอร์ด' }).click();

  // A attaches a picture and presses แปะโน้ต without typing anything
  await a.locator('.bc-form input[type=file]').setInputFiles({ name: 'ร้าน.png', mimeType: 'image/png', buffer: PNG });
  await expect(a.locator('.bc-drafts li')).toHaveCount(1);
  await a.getByRole('button', { name: 'แปะโน้ต' }).click();
  const cardA = a.locator('.bc.photo');
  await expect(cardA).toHaveCount(1);
  await expect(cardA.locator('.bc-pics img')).toBeVisible();
  await expect(cardA.locator('.bc-text')).toHaveCount(0);
  await expect(a.locator('.bc-drafts li')).toHaveCount(0);

  // B sees the picture card, and comments with a picture and no words
  await b.getByRole('button', { name: 'บอร์ด' }).click();
  const cardB = b.locator('.bc.photo');
  await expect(cardB.locator('.bc-pics img')).toBeVisible();
  await cardB.getByRole('button', { name: /ความคิดเห็น 0/ }).click();
  await cardB
    .locator('.bs-form input[type=file]')
    .setInputFiles({ name: 'เมนู.png', mimeType: 'image/png', buffer: PNG });
  await expect(cardB.locator('.bs-thumb img')).toBeVisible();
  await cardB.locator('.bs-form').getByRole('button', { name: 'ส่ง' }).click();
  await expect(cardB.locator('.bs-c .bs-pic img')).toBeVisible();
  await expect(cardB.locator('.bs-thumb')).toHaveCount(0);

  // A sees the comment picture and taps it: the viewer opens
  await expect(a.locator('.bc.photo').getByRole('button', { name: /ความคิดเห็น 1/ })).toBeVisible();
  await a
    .locator('.bc.photo')
    .getByRole('button', { name: /ความคิดเห็น 1/ })
    .click();
  await a.locator('.bs-c .bs-pic').click();
  await expect(a.getByRole('dialog', { name: 'ดูรูป' })).toBeVisible();
  await a.keyboard.press('Escape');

  // B deletes the comment: its picture goes with it
  const src = await cardB.locator('.bs-c .bs-pic img').getAttribute('src');
  expect(src).toBeTruthy();
  await cardB.locator('.bs-c').getByRole('button', { name: 'ลบ' }).first().click();
  await expect(cardB.locator('.bs-c')).toHaveCount(0);
  await expect.poll(async () => (await b.request.get(src!)).status()).toBe(404);
  expect(errors).toEqual([]);
});
