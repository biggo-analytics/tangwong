import { expect, test } from '@playwright/test';
import { onboardAtHome } from './helpers';

test.use({ hasTouch: true, isMobile: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
test('reporting survives rotation and a failed send on a small phone', async ({ page }) => {
  const portrait = { width: 320, height: 568 };
  await page.setViewportSize(portrait);
  await page.goto('/');
  await onboardAtHome(page, 'ผู้ใช้มือถือ');
  const open = page.getByRole('button', { name: 'แจ้งปัญหาหรือเสนอไอเดีย' });
  // The browser's transient tap tint can cover the new dialog in the first screenshot.
  await open.evaluate((button) => button.style.setProperty('-webkit-tap-highlight-color', 'transparent'));
  await open.tap();
  const dialog = page.getByRole('dialog', { name: 'แจ้งปัญหาหรือเสนอไอเดีย' });
  await expect(dialog).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await dialog.locator('.m-scene').evaluate((img: HTMLImageElement) => img.decode());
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
  // Bounds can settle before Chrome finishes painting the tap or viewport change.
  // Require two identical frames independently on each side of the rotation.
  const settledShot = async () => {
    // A synthetic tap can leave a sticky hover on the form until rotation.
    // Compare two neutral pointer states, including the exact control borders.
    await page.mouse.move(0, 0);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    let previous = await shot();
    await expect
      .poll(
        async () => {
          await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
          const current = await shot();
          const stable = current.equals(previous);
          previous = current;
          return stable;
        },
        { message: 'the report form must finish painting' },
      )
      .toBe(true);
    return previous;
  };
  const before = await settledShot();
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
  // A pair of identical composited frames can still show the pre-rotation control paint.
  // Wait for the original portrait pixels, preserving exactly the same comparison and corner tolerance.
  const comparePortrait = async () => {
    const after = await settledShot();
    if (after.equals(before)) return null;
    // Chrome can round the antialiased corners of the close button by one level after rotation.
    // Keep the rest of the dialog pixel-exact, including the entire form.
    return dialog.locator('.m-head .icon-btn').evaluate(
      async (close, { shots, left, top }) => {
        const read = async (png: string) => {
          const image = new Image();
          image.src = `data:image/png;base64,${png}`;
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          const ctx = canvas.getContext('2d')!;
          ctx.drawImage(image, 0, 0);
          return ctx.getImageData(0, 0, canvas.width, canvas.height);
        };
        const [a, b] = await Promise.all([read(shots[0]), read(shots[1])]);
        if (a.width !== b.width || a.height !== b.height) return 'size changed';
        const rect = close.getBoundingClientRect();
        const radius = Number.parseFloat(getComputedStyle(close).borderRadius);
        for (let i = 0; i < a.data.length; i++) {
          if (a.data[i] === b.data[i]) continue;
          const px = (Math.floor(i / 4) % a.width) + left;
          const py = Math.floor(i / 4 / a.width) + top;
          const dx = Math.min(px - rect.left, rect.right - px);
          const dy = Math.min(py - rect.top, rect.bottom - py);
          const corner = dx >= -1 && dx <= radius + 1 && dy >= -4 && dy <= radius + 1;
          if (!corner || Math.abs(a.data[i]! - b.data[i]!) > 1) return { px, py };
        }
        return null;
      },
      { shots: [before.toString('base64'), after.toString('base64')] as const, left: x + 8, top: y + 8 },
    );
  };
  await expect.poll(comparePortrait, { message: 'the report form must look the same after rotating back' }).toBeNull();
  await expect(dialog.getByRole('combobox').locator('option')).toHaveText([
    'การใช้งาน',
    'ขอฟีเจอร์ใหม่',
    'ขอปรับปรุง',
    'พฤติกรรมไม่เหมาะสม',
    'ความเป็นส่วนตัว',
  ]);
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
