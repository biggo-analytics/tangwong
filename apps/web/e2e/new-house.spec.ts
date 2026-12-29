import { expect, test } from '@playwright/test';
import { planById } from '@tangwong/protocol';
import { closePeople, me, onboard, person } from './helpers';

test.afterEach(closePeople);

// The other v2 specs ask the server for the office wing they were written for; this one makes a house as a real person does.
test('a new house starts with the compact plan, and its owner arrives inside, by the under-house entrance', async ({
  browser,
}) => {
  const errors: string[] = [];
  const page = await person(await browser.newContext(), errors, 'v2', true);
  await page.goto('/');
  await onboard(page, 'ต้น');
  await page.getByLabel('ชื่อบ้าน').fill('บ้านใหม่');
  await page.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(page.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  const plan = planById('compact-c', 'v2')!;
  const cv = page.locator('#wc');
  await expect(cv).toHaveAttribute('data-rooms', String(plan.rooms.length));
  expect(await me(cv)).toEqual([plan.spawn!.x, plan.spawn!.y]);
  expect(errors).toEqual([]);
});
