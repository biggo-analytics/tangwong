import { expect, test } from '@playwright/test';
import { closePeople, onboard, person } from './helpers';

test.afterEach(closePeople);

async function firstHouse(page: import('@playwright/test').Page, name: string) {
  await page.goto('/');
  await onboard(page, 'ต้นทดสอบ');
  await page.getByLabel('ชื่อบ้าน').fill(name);
  await page.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(page.locator('.loc b')).toBeVisible();
}

test('a first visit shows the five-step tour once, and the menu replays it', async ({ context }) => {
  const errors: string[] = [];
  const page = await person(context, errors);
  // this person has not seen it yet (the helper marks everyone as having seen it)
  // (only on the first load of the page: a reload must find the key the tour wrote)
  await page.addInitScript(() => {
    if (sessionStorage.getItem('tour-test')) return;
    sessionStorage.setItem('tour-test', '1');
    localStorage.removeItem('tw-tour-seen');
  });
  await firstHouse(page, 'บ้านทดสอบทัวร์');
  const tour = page.getByRole('dialog', { name: 'ทัวร์แนะนำบ้าน' });
  await expect(tour).toBeVisible();
  await expect(tour.locator('.tour-steps i')).toHaveCount(5);
  await expect(tour.getByRole('heading', { name: 'ยินดีต้อนรับสู่บ้าน' })).toBeVisible();
  for (let i = 0; i < 4; i++) await tour.getByRole('button', { name: 'ต่อไป' }).click();
  await expect(tour.getByRole('heading', { name: 'กิจกรรมในบ้าน' })).toBeVisible();
  await tour.getByRole('button', { name: 'เริ่มเลย' }).click();
  await expect(tour).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('tw-tour-seen'))).toBe('true');

  // another visit: nothing
  await page.reload();
  await expect(page.locator('.loc b')).toBeVisible();
  await page.waitForTimeout(2500);
  await expect(tour).toHaveCount(0);

  // the “อื่น ๆ” menu plays it again, and ข้าม closes it
  await page.getByRole('button', { name: 'อื่น ๆ' }).click();
  await page.getByRole('button', { name: /ดูทัวร์แนะนำอีกครั้ง/ }).click();
  await expect(tour).toBeVisible();
  await tour.getByRole('button', { name: 'ข้าม' }).click();
  await expect(tour).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the tour stays away from a person who has seen it', async ({ context }) => {
  const errors: string[] = [];
  const page = await person(context, errors);
  await firstHouse(page, 'บ้านไม่มีทัวร์');
  await page.waitForTimeout(2500);
  await expect(page.getByRole('dialog', { name: 'ทัวร์แนะนำบ้าน' })).toHaveCount(0);
});
