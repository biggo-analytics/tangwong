import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test('the files and links tab lists pictures, files and links with chips, search and sort', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านไฟล์และลิงก์');
  await a.getByRole('button', { name: /^แชท/ }).click();
  const chatA = a.locator('.chat');
  await chatA.locator('input[type=file]').setInputFiles([
    { name: 'รูปทีม.png', mimeType: 'image/png', buffer: PNG },
    { name: 'กติกา.txt', mimeType: 'text/plain', buffer: Buffer.from('ห้ามโกง') },
  ]);
  await chatA.getByRole('button', { name: 'ส่ง' }).click();
  await expect(chatA.locator('ol .fmsg')).toHaveCount(2);
  for (const t of [
    'แผนงาน https://docs.google.com/document/d/abc123/edit ดูด้วย',
    'ตารางเวร https://docs.google.com/spreadsheets/d/xyz/edit#gid=0',
    'คลิป https://www.youtube.com/watch?v=dQw4w9WgXcQ และดีไซน์ https://www.figma.com/file/AbC/Board',
  ]) {
    await chatA.getByLabel('ข้อความ').fill(t);
    await chatA.getByRole('button', { name: 'ส่ง' }).click();
    await expect(chatA.locator('ol').getByText(t.slice(0, 8), { exact: false }).first()).toBeVisible();
  }

  await b.getByRole('button', { name: /^แชท/ }).click();
  const chat = b.locator('.chat');
  await chat.getByRole('tab', { name: 'ไฟล์และลิงก์' }).click();
  await expect(chat.getByText('รูปภาพและวิดีโอ')).toBeVisible();
  await expect(chat.locator('.mstrip .mthumb')).toHaveCount(1);
  await expect(chat.locator('.lrow')).toHaveCount(4);

  await chat.getByRole('button', { name: /^ลิงก์\d*$/ }).click();
  await expect(chat.locator('.lrow')).toHaveCount(4);
  await expect(chat.locator('.frow:not(.lrow)')).toHaveCount(0);
  await expect(chat.locator('.lrow .ficon').allInnerTexts()).resolves.toEqual(
    expect.arrayContaining(['Figma', 'YT', 'Sheet', 'Doc']),
  );
  // sort oldest first, then search the link text
  await chat.getByLabel('เรียงลำดับ').selectOption('old');
  await expect(chat.locator('.lrow .ficon').first()).toHaveText('Doc');
  await chat.getByLabel('ค้นหาไฟล์และลิงก์').fill('youtube');
  await expect(chat.locator('.lrow')).toHaveCount(1);
  await chat.getByLabel('ค้นหาไฟล์และลิงก์').fill('');

  await chat.getByRole('button', { name: /^ไฟล์\d*$/ }).click();
  await expect(chat.locator('.frow')).toHaveCount(1);
  await expect(chat.locator('.frow')).toContainText('กติกา.txt');
  await chat.getByRole('button', { name: /^มีเดีย\d*$/ }).click();
  await expect(chat.locator('.mgrid .mthumb')).toHaveCount(1);

  // a video has no player here: its tile saves it, like the chip in the chat, and a picture still opens
  await chatA.locator('input[type=file]').setInputFiles({
    name: 'คลิปทีม.mp4',
    mimeType: 'video/mp4',
    buffer: Buffer.from('not really a video'),
  });
  await chatA.getByRole('button', { name: 'ส่ง' }).click();
  const video = chat.locator('.mgrid .mthumb', { hasText: 'คลิปทีม.mp4' });
  const [saved] = await Promise.all([b.waitForEvent('download'), video.click()]);
  expect(saved.suggestedFilename()).toBe('คลิปทีม.mp4');
  await expect(chat.locator('.mgrid .mthumb', { has: b.locator('img') })).not.toHaveAttribute('download');

  // the overview row lists the same across every conversation
  await chat.getByRole('button', { name: /ไฟล์และลิงก์/ }).click();
  await expect(chat.locator('.cfiles2')).toBeVisible();
  await expect(chat.getByRole('button', { name: /^ทั้งหมด$/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(chat.locator('.lrow')).toHaveCount(4);
  expect(errors).toEqual([]);
});
