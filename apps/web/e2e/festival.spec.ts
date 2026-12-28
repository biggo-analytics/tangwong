import { expect, type Page, test } from '@playwright/test';
import { closePeople, pickRoomItem, twoInHouse } from './helpers';

test.afterEach(closePeople);

const layer = (page: Page) => page.locator('.world > .festival-layer');
const dialog = (page: Page) => page.getByRole('dialog', { name: 'เทศกาลของบ้าน' });
const button = (page: Page, name: string) => dialog(page).getByRole('button', { name, exact: true });
async function open(page: Page) {
  await page.getByRole('button', { name: 'อื่น ๆ', exact: true }).click();
  await page.getByRole('button', { name: /^เพิ่มเติม/ }).click();
  await page.getByRole('button', { name: /^เทศกาลของบ้าน/ }).click();
  await expect(dialog(page)).toBeVisible();
}

test('members share a celebration across visits, but previews and display preferences stay local', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านดาวทอง');
  await expect(layer(b)).toHaveCount(0);
  await b.setViewportSize({ width: 375, height: 720 });
  await open(b);
  await expect(dialog(b).locator('.fp-grid button')).toHaveCount(16);
  await expect(button(b, 'ใช้ธีมนี้ทั้งบ้าน')).toHaveCount(0);
  await button(b, 'ดูตัวอย่างสงกรานต์').click();
  await button(b, 'มะลิ').click();
  await expect(button(b, 'มะลิ')).toHaveAttribute('aria-pressed', 'true');
  await expect(layer(a)).toHaveCount(0);
  await expect.poll(() => dialog(b).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await open(a);
  await button(a, 'ดูตัวอย่างคริสต์มาส').click();
  await button(a, 'ใช้ธีมนี้ทั้งบ้าน').click();
  await expect(layer(b)).toHaveAttribute('data-theme-id', 'xmas');
  await expect(layer(b)).toHaveCSS('pointer-events', 'none');
  await button(b, 'ห้องวันนี้').click();
  await button(a, 'ดาวทอง').click();
  await expect(button(b, 'ดาวทอง')).toHaveAttribute('aria-pressed', 'true');
  await button(b, 'ถุงเท้า').click();
  await expect(button(a, 'ถุงเท้า')).toHaveAttribute('aria-pressed', 'true');
  await button(b, 'ซ่อน').click();
  await expect(layer(b)).toHaveCount(0);
  await button(a, 'โบแดง').click();
  await expect(layer(a)).toHaveAttribute('data-complete', 'true');
  await b.reload();
  await open(b);
  await expect(button(b, 'ซ่อน')).toHaveAttribute('aria-pressed', 'true');
  await expect(layer(b)).toHaveCount(0);
  await button(b, 'ภาพนิ่ง').click();
  await expect(layer(b)).toHaveAttribute('data-display', 'still');
  await expect(layer(a)).toHaveAttribute('data-display', 'full');
  await button(b, 'สมุดบ้าน').click();
  await expect(dialog(b)).toContainText('ดาวประจำบ้าน');
  await button(a, 'ปฏิทิน').click();
  await button(a, 'เปิดตามปฏิทิน').click();
  await expect(dialog(b)).toContainText('ทั้งบ้าน · ตามปฏิทิน');
  await button(a, 'ปฏิทิน').click();
  await button(a, 'ปิดเทศกาลทั้งบ้าน').click();
  await expect(dialog(b)).toContainText('ทั้งบ้าน · ปิดอยู่');
  await expect(dialog(b)).toContainText('ดาวประจำบ้าน');
  await expect(layer(b)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('sitting in a meeting pauses only my decorations and activity', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านริมน้ำ');
  await open(a);
  await button(a, 'ดูตัวอย่างสงกรานต์').click();
  await button(a, 'ใช้ธีมนี้ทั้งบ้าน').click();
  await expect(layer(b)).toHaveAttribute('data-theme-id', 'songkran');
  await button(a, 'ปิด').click();
  await b.emulateMedia({ reducedMotion: 'reduce' });
  await expect(layer(b).locator('.fest-drift').first()).toHaveCSS('animation-name', 'none');
  await pickRoomItem(b.locator('.meetcard'), 'นั่งในห้อง');
  await expect(b.getByRole('region', { name: 'ห้องประชุม (ในห้อง)' })).toBeVisible();
  await expect(layer(b)).toHaveCount(0);
  await expect(layer(a)).toHaveAttribute('data-theme-id', 'songkran');
  await open(b);
  await expect(button(b, 'มะลิ')).toBeDisabled();
  expect(errors).toEqual([]);
});
