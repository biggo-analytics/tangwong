import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** The “อื่น ๆ” menu must show everything at once on a phone-sized window: no scrolling inside it. */
const fits = (page: Page) =>
  page.locator('.more-menu').evaluate((el) => ({ scroll: el.scrollHeight, client: el.clientHeight }));

test('the “อื่น ๆ” menu needs no scrolling at 410x736, and the rare items sit behind เพิ่มเติม', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเมนูพอดีจอ');
  for (const [page, owner] of [
    [a, true],
    [b, false],
  ] as const) {
    await page.setViewportSize({ width: 410, height: 736 });
    await page.getByRole('button', { name: 'อื่น ๆ', exact: true }).click();
    const menu = page.locator('.more-menu');
    await expect(menu).toBeVisible();
    const m = await fits(page);
    expect(m.scroll, `scrollHeight ${m.scroll} / clientHeight ${m.client}`).toBeLessThanOrEqual(m.client);

    // the festival, plan and tour rows are one level down; the rest stay on the first level
    await expect(menu.getByRole('button', { name: /^เทศกาลของบ้าน/ })).toHaveCount(0);
    await expect(menu.getByRole('button', { name: /ดูทัวร์แนะนำอีกครั้ง/ })).toHaveCount(0);
    await expect(menu.getByRole('button', { name: /^แพ็กเกจและการใช้งาน/ })).toHaveCount(0);
    await expect(menu.getByRole('button', { name: /^ชวนเพื่อนเข้าบ้าน/ })).toBeVisible();
    // one plan entry per person: the owner's plan row replaces the price icon at the bottom
    await expect(menu.getByRole('button', { name: 'แพ็กเกจและราคา' })).toHaveCount(owner ? 0 : 1);

    // in: the three items, focus on the back button
    await menu.getByRole('button', { name: /^เพิ่มเติม/ }).click();
    await expect(menu.getByRole('button', { name: /^เทศกาลของบ้าน/ })).toBeVisible();
    await expect(menu.getByRole('button', { name: /ดูทัวร์แนะนำอีกครั้ง/ })).toBeVisible();
    await expect(menu.getByRole('button', { name: /^แพ็กเกจและการใช้งาน/ })).toHaveCount(owner ? 1 : 0);
    const back = menu.getByRole('button', { name: 'เพิ่มเติม ย้อนกลับ' });
    await expect(back).toBeFocused();
    const s = await fits(page);
    expect(s.scroll).toBeLessThanOrEqual(s.client);

    // out with the back button, focus returns to the เพิ่มเติม row
    await back.click();
    await expect(menu.getByRole('button', { name: /^เพิ่มเติม/ })).toBeFocused();
    await expect(menu.getByRole('button', { name: /^เทศกาลของบ้าน/ })).toHaveCount(0);

    // Escape goes up one level first, and only the next Escape closes the menu
    await menu.getByRole('button', { name: /^เพิ่มเติม/ }).click();
    await expect(menu.getByRole('button', { name: 'เพิ่มเติม ย้อนกลับ' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('button', { name: /^เพิ่มเติม/ })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);

    // a second opening starts on the first level again
    await page.getByRole('button', { name: 'อื่น ๆ', exact: true }).click();
    await menu.getByRole('button', { name: /^เพิ่มเติม/ }).click();
    await expect(menu.getByRole('button', { name: 'เพิ่มเติม ย้อนกลับ' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu.getByRole('button', { name: /^เพิ่มเติม/ })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await page.getByRole('button', { name: 'อื่น ๆ', exact: true }).click();
    await expect(menu.getByRole('button', { name: /^เพิ่มเติม/ })).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('the “อื่น ๆ” menu still fits on a shorter window (667)', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านเมนูเตี้ย');
  await a.setViewportSize({ width: 410, height: 667 });
  await a.getByRole('button', { name: 'อื่น ๆ', exact: true }).click();
  await expect(a.locator('.more-menu')).toBeVisible();
  const m = await fits(a);
  expect(m.scroll, `scrollHeight ${m.scroll} / clientHeight ${m.client}`).toBeLessThanOrEqual(m.client);
  expect(errors).toEqual([]);
});
