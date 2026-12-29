import { expect, test } from '@playwright/test';
import { onboard } from './helpers';

test.use({ serviceWorkers: 'block', viewport: { width: 360, height: 640 }, hasTouch: true });
test('chat downloads only on demand and a missing chunk leaves the room open', async ({ page }) => {
  let requests = 0;
  await page.route(/\/assets\/Chat-[\w-]+\.js$/, (route) => {
    requests++;
    return route.abort();
  });
  await page.goto('/');
  await onboard(page, 'นิด');
  await page.getByLabel('ชื่อบ้าน').fill('ลองโหลดแชท');
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await page.getByRole('button', { name: 'สร้างบ้าน' }).click();
  const canvas = page.locator('#wc');
  await expect(canvas).toBeVisible();
  expect(requests).toBe(0);
  await page.getByRole('button', { name: /^แชท/ }).click();
  await expect(page.getByRole('alert')).toContainText('โหลดแชทไม่สำเร็จ');
  expect(requests).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'กลับบ้าน', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(canvas).toBeVisible();
  await expect(page).toHaveURL(/\/h\/[a-z0-9]{10}/);
});
