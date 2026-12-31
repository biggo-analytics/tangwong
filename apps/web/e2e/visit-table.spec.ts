import { expect, test } from '@playwright/test';
import { closePeople, onboard, openSection, person } from './helpers';

test.afterEach(closePeople);

test('a guest and host can sit at the invited XO table without joining the house', async ({ browser }) => {
  const errors: string[] = [];
  const a = await person(await browser.newContext(), errors, 'v1');
  await a.goto('/');
  await onboard(a, 'ต้น');
  await a.getByLabel('ชื่อบ้าน').fill('บ้านโต๊ะแขก');
  await a.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await a.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await openSection(a, 'นัด', 'นัดวง');
  const form = a.locator('.sched-form');
  await form.locator('select').first().selectOption('board');
  await form.getByLabel('โต๊ะเกม').selectOption('xo-1');
  await form.getByRole('button', { name: 'สร้างนัด' }).click();
  await a.locator('.sched article.ev').getByRole('button', { name: 'เปิดห้องรอแขก' }).click();
  const host = a.locator('.visit-room');
  const url = await host.getByLabel('ลิงก์แขกชั่วคราว').inputValue();
  const b = await person(await browser.newContext(), errors, 'v1');
  await b.goto(url);
  await onboard(b, 'ทิว');
  await host.getByRole('button', { name: 'อนุมัติ', exact: true }).click();
  for (const page of [a, b]) {
    await page.getByRole('button', { name: 'เข้าร่วมโต๊ะ xo-1' }).click();
    const table = page.getByRole('region', { name: 'วงโอเอ็กซ์' });
    await table.getByRole('button', { name: 'นั่งตรงนี้' }).first().click();
    await expect(table.locator('.x-seat').filter({ hasText: 'ต้น' })).toBeVisible();
  }
  await expect(a.locator('.x-seat').filter({ hasText: 'ทิว' })).toBeVisible();
  await a.close();
  await expect(b.getByRole('alert')).toContainText('สิ้นสุด');
  expect(errors).toEqual([]);
});
