import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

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
