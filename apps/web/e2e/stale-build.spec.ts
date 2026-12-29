import { expect, test } from '@playwright/test';
import { closePeople, onboardAtHome, twoInHouse } from './helpers';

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

for (const platform of ['Apple', 'Android', 'Windows']) {
  test.describe(`${platform} web updates`, () => {
    test.use({ serviceWorkers: 'block', userAgent: `Mozilla/5.0 AppleWebKit/605.1.15 TangWong${platform}/1` });

    test('a foreground check reloads an idle home once and preserves a subsequent draft', async ({ page }) => {
      await page.goto('/');
      const field = page.getByLabel('ชื่อที่เพื่อนเรียก');
      await expect(field).toBeVisible();
      let version = 1_800_000_000_001;
      await page.route('**/build.json', (r) => r.fulfill({ json: { build: version } }));
      let loads = 0;
      page.on('load', () => loads++);
      const reloaded = page.waitForEvent('load');
      await page.evaluate(() => dispatchEvent(new Event('tw:active')));
      await reloaded;
      await expect(field).toBeVisible();
      await expect(page.locator('[data-stale-build]')).toBeVisible();
      await page.getByRole('button', { name: 'ซ่อน', exact: true }).click();
      await field.fill('ร่างชื่อ');
      await field.blur();
      version++;
      await page.evaluate(() => dispatchEvent(new Event('online')));
      await expect(page.locator('[data-stale-build]')).toBeVisible();
      await expect(field).toHaveValue('ร่างชื่อ');
      expect(loads).toBe(1);
    });

    test('keeps the house and microphone alive through a web release', async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('tw-tour-seen', 'true'));
      await page.goto('/');
      await onboardAtHome(page, 'ฟ้า');
      await page.getByLabel('ชื่อบ้าน').fill('บ้านอัปเดต');
      await page.getByRole('button', { name: 'ต่อไป', exact: true }).click();
      await page.getByRole('button', { name: 'สร้างบ้าน' }).click();
      await expect(page.getByText('เชื่อมต่อแล้ว')).toBeVisible();
      const mic = page.getByRole('button', { name: 'ไมค์', exact: true });
      await mic.click();
      await expect(mic).toHaveAttribute('aria-pressed', 'true');
      await page.route('**/build.json', (r) => r.fulfill({ json: { build: 1_800_000_000_002 } }));
      await page.evaluate(() => dispatchEvent(new Event('tw:active')));
      const bar = page.locator('[data-stale-build]');
      await expect(bar).toContainText('อัปเดตได้เมื่อคุยเสร็จ');
      await expect(bar.locator('.go')).toHaveCount(0);
      await expect(mic).toHaveAttribute('aria-pressed', 'true');
      await mic.click();
      await expect(bar.locator('.go')).toBeVisible();
      await expect(mic).toHaveAttribute('aria-pressed', 'false');
    });
  });
}
