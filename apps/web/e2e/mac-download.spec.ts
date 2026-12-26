import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block', locale: 'th-TH' });

test('the Mac download points to a public package only after a release', async ({ page }) => {
  const version = process.env.VITE_MAC_VERSION;
  await page.goto('/');
  await expect(page.locator('.welcome-join')).toBeVisible();
  const download = page.locator('.mac-download');
  if (!version) {
    await expect(download).toHaveCount(0);
    return;
  }
  await expect(download).toHaveAttribute(
    'href',
    `https://github.com/biggo-analytics/tangwong/releases/download/mac-v${version}/TangWong.dmg`,
  );
  for (const theme of ['day', 'night']) {
    await page.getByLabel('ธีม', { exact: true }).selectOption(theme);
    await expect(page.locator('html')).toHaveAttribute('data-mode', theme);
    for (const width of [1280, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(download).toContainText('ดาวน์โหลดสำหรับ Mac');
      await expect(download).toBeVisible();
      if (width === 1280 && process.env.TW_MAC_PREVIEW === '1')
        await page.locator('.welcome-join').screenshot({ path: `../../dist/mac-work/${theme}.png` });
      expect(await page.locator('.welcome').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    }
  }
});

test('the native client never offers a second copy of itself', async ({ browser }) => {
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 TangWongApple/1',
  });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('.welcome-join')).toBeVisible();
    await expect(page.locator('.mac-download')).toHaveCount(0);
  } finally {
    await context.close();
  }
});
