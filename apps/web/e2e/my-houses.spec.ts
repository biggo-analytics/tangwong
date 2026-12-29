import { expect, test } from '@playwright/test';
import { onboard } from './helpers';

test('a second device sees the same houses with no local history or invitation', async ({ browser, page }) => {
  await page.goto('/');
  await onboard(page, 'เจ้าของบ้าน');
  await page.getByLabel('ชื่อบ้าน').fill('บ้านข้ามเครื่อง');
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).click();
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
    await expect(list.getByRole('button', { name: /บ้านข้ามเครื่อง.*เจ้าของบ้าน.*เข้าบ้าน/ })).toBeVisible();
    await expect(list.getByText('เข้าล่าสุด')).toHaveCount(0);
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

test('returning to an older house puts its entrance first on the same phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await onboard(page, 'สมาชิก');
  const entrance = page.locator('.house-list button').first();
  // The map can render before the house confirms a visit. Wait for the connection, even with the drawer closed.
  const connected = page.getByText('เชื่อมต่อแล้ว', { exact: true });
  for (const name of ['บ้านริมคลอง', 'บ้านสวน']) {
    if (name === 'บ้านสวน') await page.getByRole('button', { name: 'สร้างบ้านใหม่', exact: true }).click();
    await page.getByLabel('ชื่อบ้าน').fill(name);
    await page.getByRole('button', { name: 'ต่อไป', exact: true }).click();
    await page.getByRole('button', { name: 'สร้างบ้าน', exact: true }).click();
    await expect(connected).toBeAttached();
    await page.goto('/');
    await expect(entrance).toContainText(name);
    await expect(entrance.getByText('เข้าล่าสุด')).toBeVisible();
  }
  await page
    .locator('.house-list')
    .getByRole('button', { name: /บ้านริมคลอง/ })
    .click();
  await expect(connected).toBeAttached();
  const path = new URL(page.url()).pathname;
  await page.goto('/');
  await expect(entrance).toContainText('บ้านริมคลอง');
  await expect(entrance.getByText('เข้าบ้าน')).toBeInViewport({ ratio: 1 });
  await entrance.click();
  await expect(connected).toBeAttached();
  expect(new URL(page.url()).pathname).toBe(path);
});
