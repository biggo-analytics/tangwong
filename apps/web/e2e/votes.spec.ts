import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test('a choice vote with a picture is created, shows as a chat card and is voted from the card', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านโหวต');
  await a.getByRole('button', { name: 'กิจกรรมในบ้าน', exact: true }).first().click();
  const modal = a.getByRole('dialog', { name: 'กิจกรรมในบ้าน' });
  await modal.getByRole('button', { name: 'โหวต', exact: true }).click();
  const pane = modal.locator('.social-pane');
  await pane.getByRole('button', { name: '＋ สร้างใหม่' }).click();
  await pane.getByRole('button', { name: '📊 ตัวเลือก' }).click();
  await pane.getByLabel('หัวข้อ', { exact: true }).fill('กินข้าวเย็นที่ไหนดี');
  await pane.getByLabel('ชื่อตัวเลือกที่ 1').fill('ส้มตำป้าแดง');
  await pane.getByLabel('ลิงก์ตัวเลือกที่ 1').fill('https://example.com/somtam');
  const picture = pane.getByLabel('รูปตัวเลือกที่ 1');
  // Safari can skip file inputs when full keyboard access is disabled.
  if (browser.browserType().name() === 'webkit') await picture.focus();
  else await a.keyboard.press('Tab');
  await expect(picture).toBeFocused();
  await expect(pane.locator('.vote-file').first()).toHaveCSS('outline-style', 'solid');
  await picture.setInputFiles({ name: 'ร้าน.png', mimeType: 'image/png', buffer: PNG });
  await pane.getByLabel('ชื่อตัวเลือกที่ 2').fill('ชาบู');
  await pane.getByRole('button', { name: 'สร้างโหวต' }).click();
  await expect(pane.getByText('กินข้าวเย็นที่ไหนดี')).toBeVisible();
  await modal.getByRole('button', { name: 'ปิด', exact: true }).click();

  await b.getByRole('button', { name: /^แชท/ }).click();
  const card = b.locator('.chat .vote-card');
  await expect(card.getByText('กินข้าวเย็นที่ไหนดี')).toBeVisible();
  await expect(card.locator('img')).toHaveCount(1);
  await expect(card.getByRole('link', { name: /example\.com/ })).toHaveAttribute('rel', /noopener/);
  await card.getByRole('button', { name: /ชาบู/ }).click();
  await expect(card.getByRole('button', { name: /ชาบู/ })).toHaveAttribute('aria-pressed', 'true');
  // the creator's own card follows live
  await a.getByRole('button', { name: /^แชท/ }).click();
  await expect(a.locator('.chat .vote-card').getByText('1 คนโหวตแล้ว')).toBeVisible();
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});
