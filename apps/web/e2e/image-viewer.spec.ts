import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test('a picture in the chat opens in the viewer, not a new tab', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านดูรูป');
  const pages: string[] = [];
  a.context().on('page', (p) => pages.push(p.url()));
  await a.getByRole('button', { name: /^แชท/ }).click();
  const chat = a.locator('.chat');
  await chat.locator('input[type=file]').setInputFiles([
    { name: 'หนึ่ง.png', mimeType: 'image/png', buffer: PNG },
    { name: 'สอง.png', mimeType: 'image/png', buffer: PNG },
  ]);
  await chat.getByRole('button', { name: 'ส่ง' }).click();
  const imgs = chat.locator('ol a.fmsg.img');
  await expect(imgs).toHaveCount(2);

  const dialog = a.getByRole('dialog', { name: 'ดูรูป' });
  await imgs.first().click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('1/2')).toBeVisible();
  expect(pages).toEqual([]);
  await expect(dialog.getByRole('link', { name: 'ดาวน์โหลด' })).toHaveAttribute('href', /\/files\/[^/?]+\?v=2&dl=1$/);
  await expect(dialog.getByRole('button', { name: 'รูปก่อนหน้า' })).toHaveCount(0);

  await a.keyboard.press('ArrowRight');
  await expect(dialog.getByText('2/2')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'รูปถัดไป' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'รูปก่อนหน้า' }).click();
  await expect(dialog.getByText('1/2')).toBeVisible();

  await a.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(imgs.first()).toBeFocused();

  // a click on the dark backdrop closes it, a click on the picture does not
  await imgs.nth(1).click();
  await expect(dialog.getByText('2/2')).toBeVisible();
  await dialog.locator('img').click();
  await expect(dialog).toBeVisible();
  await a.locator('.imgv').click({ position: { x: 4, y: 300 } });
  await expect(dialog).toBeHidden();
  await expect(imgs.nth(1)).toBeFocused();

  // the close button
  await imgs.first().click();
  await dialog.getByRole('button', { name: 'ปิด' }).click();
  await expect(dialog).toBeHidden();
  expect(pages).toEqual([]);
  expect(errors).toEqual([]);
});
