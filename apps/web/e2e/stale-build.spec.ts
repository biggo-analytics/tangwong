import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

test.describe('release update', () => {
  test.use({ serviceWorkers: 'block' });
  test('a new release only shows the bar: the page is not reloaded until the button is pressed', async ({ page }) => {
    const path = '/?view=team#features';
    await page.goto(path);
    await expect(page.getByRole('button', { name: 'เริ่มใช้งานฟรี' })).toBeVisible();
    const bar = page.locator('[data-stale-build]');
    await expect(bar).toHaveCount(0);
    let loads = 0;
    page.on('load', () => loads++);
    await page.route('**/build.json', (route) => route.fulfill({ json: { build: 1_800_000_000_001 } }));
    await expect(async () => {
      await page.evaluate(() => dispatchEvent(new Event('online')));
      await expect(bar).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 10000 });
    await expect(bar).toContainText('มีเวอร์ชันใหม่');
    await expect(page.locator('[data-update-required]')).toHaveCount(0);
    // no countdown and no reload of its own
    await page.waitForTimeout(3000);
    expect(loads).toBe(0);
    await expect(bar).toBeVisible();
    await expect(page).toHaveURL(new URL(path, page.url()).href);
    await bar.getByRole('button', { name: 'ซ่อน' }).click();
    await expect(bar).toHaveCount(0);
  });
});

test('a failed on-demand file shows a small "new version" bar that ✕ hides for this load', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านเวอร์ชันใหม่');
  const bar = a.locator('[data-stale-build]');
  await expect(bar).toHaveCount(0);
  // the browser's own signal for a file that cannot be fetched (the service worker serves the e2e page, so a blocked request is not seen)
  await a.evaluate(() => dispatchEvent(new Event('vite:preloadError', { cancelable: true })));
  await expect(bar).toBeVisible();
  await expect(bar).toContainText('มีเวอร์ชันใหม่');
  await bar.getByRole('button', { name: 'ซ่อน' }).click();
  await expect(bar).toHaveCount(0);
  errors.length = 0;
});

test('the bar reloads the page when pressed', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านโหลดใหม่');
  await a.evaluate(() => dispatchEvent(new Event('vite:preloadError', { cancelable: true })));
  const bar = a.locator('[data-stale-build]');
  await expect(bar).toBeVisible();
  const reloaded = a.waitForEvent('load');
  await bar.getByRole('button', { name: 'โหลดใหม่' }).click();
  await reloaded;
  await expect(a.locator('#wc')).toBeVisible();
  await expect(bar).toHaveCount(0);
  errors.length = 0;
});
