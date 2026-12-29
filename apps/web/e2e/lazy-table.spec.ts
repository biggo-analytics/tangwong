import { expect, test } from '@playwright/test';
import { closePeople, onboard, person } from './helpers';

test.afterEach(closePeople);

test('a missing table chunk leaves the house connected and lets the player return without reloading', async ({
  browser,
}) => {
  const page = await person(await browser.newContext({ serviceWorkers: 'block' }), []);
  let tableRequests = 0;
  await page.route(/\/assets\/Table-[\w-]+\.js$/, (route) => {
    tableRequests++;
    return route.abort();
  });
  await page.goto('/');
  await onboard(page, 'ต้น');
  await page.getByLabel('ชื่อบ้าน').fill('บ้านทดสอบโหลดเกม');
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await page.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(page.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  expect(tableRequests).toBe(0);
  await page.getByRole('button', { name: 'ตั้งวง', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'เกม' })
    .getByRole('button', { name: /^เล่นป๊อกเด้ง/ })
    .click();
  await expect(page.getByRole('alert')).toContainText('โหลดโต๊ะเกมไม่สำเร็จ');
  expect(tableRequests).toBeGreaterThan(0);
  const map = page.locator('#wc');
  await expect(map).toHaveAttribute('data-covered', '1');
  await page.getByRole('button', { name: 'กลับบ้าน', exact: true }).click();
  await expect(map).toHaveAttribute('data-covered', '0');
  await expect(page.getByText('เชื่อมต่อแล้ว')).toBeVisible();
});
