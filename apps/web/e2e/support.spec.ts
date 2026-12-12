import { expect, test } from '@playwright/test';
import { onboard } from './helpers';

test.use({ hasTouch: true, isMobile: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
test('reporting survives rotation and a failed send on a small phone', async ({ page }) => {
  const portrait = { width: 320, height: 568 };
  await page.setViewportSize(portrait);
  await page.goto('/');
  await onboard(page, 'ผู้ใช้มือถือ');
  const open = page.getByRole('button', { name: 'แจ้งปัญหาหรือร้องเรียน' });
  // The browser's transient tap tint can cover the new dialog in the first screenshot.
  await open.evaluate((button) => button.style.setProperty('-webkit-tap-highlight-color', 'transparent'));
  await open.tap();
  const dialog = page.getByRole('dialog', { name: 'แจ้งปัญหาหรือร้องเรียน' });
  await expect(dialog).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const details = dialog.getByRole('textbox', { name: 'รายละเอียด' });
  const send = dialog.getByRole('button', { name: 'ส่งรายงาน' });
  await expect(send).toBeDisabled();
  const originalBounds = await dialog.boundingBox();
  if (!originalBounds) throw new Error('missing report dialog');
  // The outer 8 CSS pixels blend with the scrolling page. Compare all content inside
  // that edge and separately check the position and dimensions of the full dialog.
  const { x, y, width, height } = originalBounds;
  const shot = () =>
    page.screenshot({
      animations: 'disabled',
      scale: 'css',
      caret: 'hide',
      clip: { x: x + 8, y: y + 8, width: width - 16, height: height - 16 },
    });
  const before = await shot();
  for (const size of [{ width: 568, height: 320 }, { width: 768, height: 1024 }, portrait]) {
    await page.setViewportSize(size);
    await page.waitForFunction(({ width, height }) => innerWidth === width && innerHeight === height, size);
    expect(await dialog.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);
    for (const control of [send, details, dialog.getByRole('combobox')]) {
      const bounds = await control.boundingBox();
      expect(bounds?.height).toBeGreaterThanOrEqual(44);
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(size.width);
    }
  }
  await expect.poll(() => dialog.boundingBox()).toEqual(originalBounds);
  expect((await shot()).equals(before), 'the report form must look the same after rotating back').toBe(true);
  await dialog.getByRole('combobox').selectOption('privacy');
  await details.fill(' ขอสอบถามการเก็บข้อมูล ');
  await page.route('**/api/reports', (r) => r.fulfill({ status: 503, json: { error: 'feature_paused' } }), {
    times: 1,
  });
  await send.tap();
  await expect(dialog.getByRole('alert')).toContainText('ชั่วคราว');
  await expect(details).toHaveValue(' ขอสอบถามการเก็บข้อมูล ');
  const received = page.waitForResponse('**/api/reports');
  await send.tap();
  const response = await received;
  expect(response.status()).toBe(201);
  expect(response.request().postDataJSON()).toEqual({ category: 'privacy', message: 'ขอสอบถามการเก็บข้อมูล' });
  await expect(dialog.getByRole('status')).toContainText((await response.json()).id);
  await dialog.getByRole('button', { name: 'ปิด' }).tap();
  await expect(dialog).toBeHidden();
});
