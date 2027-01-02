import { devices, expect, type Page, test } from '@playwright/test';
import { closePeople, onboard, person, twoInHouse } from './helpers';

test.afterEach(closePeople);

const accent = (p: Page) => p.locator('#app').evaluate((e) => getComputedStyle(e).getPropertyValue('--accent').trim());
const dockColour = (p: Page) => p.locator('.dock').evaluate((e) => getComputedStyle(e).backgroundColor);

/** A v1 house starts in the yard. Sample the live terrain, including the area beyond the map. */
const hasLawn = (p: Page, hex: string) =>
  p.locator('#wc').evaluate(
    (cv: HTMLCanvasElement, rgb) => {
      const pixels = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data;
      let found = 0;
      for (let i = 0; i < pixels.length; i += 64) {
        if (((pixels[i]! << 16) | (pixels[i + 1]! << 8) | pixels[i + 2]!) === rgb && ++found >= 100) return true;
      }
      return false;
    },
    Number.parseInt(hex, 16),
  );

test('an owner can preview then share a theme, retaining each member’s own day or night mode', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านริมทะเล', undefined, 'v1');
  if ((await a.locator('html').getAttribute('data-mode')) !== 'night')
    await a.getByRole('button', { name: 'สลับกลางวันกลางคืน' }).click();
  if ((await b.locator('html').getAttribute('data-mode')) !== 'day')
    await b.getByRole('button', { name: 'สลับกลางวันกลางคืน' }).click();
  await expect.poll(() => hasLawn(b, '479757')).toBe(true);
  const original = await accent(b);
  const dock = await dockColour(a);
  await b.getByRole('button', { name: 'สมาชิก' }).click();
  await expect(b.getByRole('tab', { name: 'ตั้งค่าบ้าน' })).toHaveCount(0);
  await b.keyboard.press('Escape');
  await a.getByRole('button', { name: 'สมาชิก' }).click();
  await a.getByRole('tab', { name: 'ตั้งค่าบ้าน' }).click();
  await a.getByRole('button', { name: /^ธีมบ้าน/ }).click();
  const save = a.getByRole('button', { name: /^ใช้ธีม.*(กับทั้งบ้าน|อยู่)$/ });
  await expect(save).toBeDisabled();
  await a.getByRole('radio', { name: 'ริมทะเล' }).check();
  await expect(save).toBeEnabled();
  await expect(a.locator('#app')).toHaveAttribute('data-house-theme', 'classic');
  await expect(b.locator('#app')).toHaveAttribute('data-house-theme', 'classic');
  await save.click();
  await expect(a.locator('#app')).toHaveAttribute('data-house-theme', 'coast');
  await expect(b.locator('#app')).toHaveAttribute('data-house-theme', 'coast');
  await expect(a.locator('html')).toHaveAttribute('data-mode', 'night');
  await expect(b.locator('html')).toHaveAttribute('data-mode', 'day');
  expect(await accent(b)).not.toBe(original);
  expect(await accent(a)).not.toBe(await accent(b));
  // the bar at the bottom and its menus follow the theme too, at night as well
  expect(await dockColour(a)).not.toBe(dock);
  await expect.poll(() => hasLawn(b, '48A390')).toBe(true);
  await b.reload();
  await expect(b.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await expect(b.locator('#app')).toHaveAttribute('data-house-theme', 'coast');
  await a.getByRole('radio', { name: 'ดั้งเดิม' }).check();
  await save.click();
  await expect.poll(() => hasLawn(b, '479757')).toBe(true);
  expect(await accent(b)).toBe(original);
  expect(errors).toEqual([]);
});

test('the owner can choose a theme on a phone without widening the settings sheet', async ({ browser }) => {
  const errors: string[] = [];
  const device = devices[browser.browserType().name() === 'webkit' ? 'iPhone 15' : 'Pixel 7'];
  const p = await person(await browser.newContext({ ...device, locale: 'th-TH' }), errors, 'v2');
  await p.goto('/');
  await onboard(p, 'เจ้าของ');
  await p.getByLabel('ชื่อบ้าน').fill('บ้านในสวน');
  await p.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await p.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await p.getByRole('button', { name: /เมนูบ้าน/ }).tap();
  await expect(p.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await p.locator('.side-nav').getByRole('button', { name: 'สมาชิก' }).tap();
  await p.getByRole('tab', { name: 'ตั้งค่าบ้าน' }).tap();
  const dialog = p.getByRole('dialog', { name: 'สมาชิกในบ้าน' });
  await dialog.getByRole('button', { name: /^ธีมบ้าน/ }).tap();
  await expect(dialog.getByRole('radio')).toHaveCount(4);
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await dialog.getByRole('radio', { name: 'สวนดอกไม้' }).tap();
  await dialog.getByRole('button', { name: 'ใช้ธีมสวนดอกไม้กับทั้งบ้าน' }).tap();
  await expect(p.locator('#app')).toHaveAttribute('data-house-theme', 'blossom');
  await expect(dialog.getByRole('radio', { name: 'สวนดอกไม้' })).toBeChecked();
  expect(errors).toEqual([]);
});
