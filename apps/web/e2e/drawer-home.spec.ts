import { expect, test } from '@playwright/test';
import { closePeople, onboard, person } from './helpers';

test.afterEach(closePeople);

test('a phone goes back to the house list from the first row of its drawer; a wide screen keeps the rail', async ({
  context,
}) => {
  const errors: string[] = [];
  const page = await person(context, errors);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await onboard(page, 'ต้น');
  await page.getByLabel('ชื่อบ้าน').fill('บ้านมีทางกลับ');
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await page.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(page.getByText('เชื่อมต่อแล้ว')).toBeVisible();

  const row = page.getByRole('button', { name: 'กลับหน้าแรก · สลับบ้าน' });
  await expect(page.locator('.home-btn')).toBeVisible();
  await expect(row).toBeHidden();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.home-btn')).toBeHidden();
  await expect(row).toBeHidden();
  await page.getByRole('button', { name: /^เมนูบ้าน/ }).click();
  await expect(row).toBeInViewport();
  // the row is the first thing in the drawer
  expect(await page.locator('#house-side > :first-child').textContent()).toBe('กลับหน้าแรก · สลับบ้าน');

  // the arrow sits at the row's right end
  const gap = await row.evaluate(
    (el) => el.getBoundingClientRect().right - el.querySelector('.ico:last-child .pxi')!.getBoundingClientRect().right,
  );
  expect(gap).toBeLessThanOrEqual(16);

  await row.click();
  const ask = page.getByRole('dialog', { name: 'ออกจากบ้านนี้?' });
  await ask.getByRole('button', { name: 'อยู่ต่อ' }).click();
  await expect(ask).toBeHidden();
  await expect(row).toBeVisible();

  await row.click();
  await ask.getByRole('button', { name: 'ออกจากบ้าน', exact: true }).click();
  // the house list, still with this house in it: nobody stopped being a member
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('main').getByText('บ้านมีทางกลับ')).toBeVisible();
  expect(errors).toEqual([]);
});
