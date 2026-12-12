import { expect, test } from '@playwright/test';
import { onboard } from './helpers';

test('a second device sees the same houses with no local history or invitation', async ({ browser, page }) => {
  await page.goto('/');
  await onboard(page, 'เจ้าของบ้าน');
  await page.getByLabel('ชื่อบ้าน').fill('บ้านข้ามเครื่อง');
  await page.getByRole('button', { name: 'สร้างบ้าน', exact: true }).click();
  await expect(page.locator('#wc')).toBeVisible();
  const path = new URL(page.url()).pathname;
  await page.goto('/');
  // Reuse just this test account's session. A fresh context has no house cache and no OAuth provider is needed.
  const phone = await browser.newContext({
    storageState: { cookies: await page.context().cookies(), origins: [] },
    viewport: { width: 320, height: 568 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const other = await phone.newPage();
    await other.goto('/');
    const list = other.locator('.house-list');
    await expect(list.getByRole('button', { name: /บ้านข้ามเครื่อง.*เจ้าของบ้าน/ })).toBeVisible();
    const rename = await page.request.patch(`/api/houses/${path.split('/')[2]}`, { data: { name: 'ชื่อใหม่' } });
    expect(rename.ok()).toBe(true);
    await other.reload();
    await list.getByRole('button', { name: /ชื่อใหม่/ }).tap();
    await expect(other.locator('#wc')).toBeVisible();
    expect(new URL(other.url()).pathname).toBe(path);
  } finally {
    await phone.close();
  }
});
