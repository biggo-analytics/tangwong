import { expect, test } from '@playwright/test';
import { planById, STARTERS } from '@tangwong/protocol';
import { closePeople, houseTool, me, onboard, person } from './helpers';

test.afterEach(closePeople);

// The other v2 specs ask the server for the office wing they were written for; these make a house as a real person does.
async function start(browser: import('@playwright/test').Browser, errors: string[], intercept = false) {
  const page = await person(
    await browser.newContext({ serviceWorkers: intercept ? 'block' : 'allow' }),
    errors,
    'v2',
    true,
  );
  await page.goto('/');
  await onboard(page, 'ต้น');
  return page;
}

test('a new house starts with the compact plan unless another is picked, and its owner arrives by its entrance', async ({
  browser,
}) => {
  const errors: string[] = [];
  const page = await start(browser, errors);
  await page.getByLabel('ชื่อบ้าน').fill('บ้านใหม่');
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  const group = page.getByRole('radiogroup', { name: 'แบบบ้าน' });
  await expect(group.getByRole('radio')).toHaveCount(STARTERS.length);
  await expect(group.locator('[data-starter="space"]')).toContainText('อวกาศ');
  await expect(group.getByRole('radio', { checked: true })).toHaveAttribute('data-starter', 'compact-c');
  await page.getByRole('button', { name: 'สร้างบ้าน', exact: true }).click();
  await expect(page.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  const plan = planById('compact-c', 'v3')!;
  const cv = page.locator('#wc');
  await expect(cv).toHaveAttribute('data-rooms', String(plan.rooms.length));
  await expect.poll(() => me(cv)).toEqual([plan.spawn!.x, plan.spawn!.y]);
  // no first house: the map is only the plan's land (no under-house, lawn or yard around it)
  const x0 = Math.min(...plan.land.map((r) => r.x)) * 16;
  const y0 = Math.min(...plan.land.map((r) => r.y)) * 16;
  const x1 = Math.max(...plan.land.map((r) => r.x + r.w)) * 16;
  const y1 = Math.max(...plan.land.map((r) => r.y + r.h)) * 16;
  await expect(cv).toHaveAttribute('data-bounds', `${x0},${y0},${x1},${y1}`);
  await expect(page.getByText(/แต่งเพิ่มได้ที่เมนู ห้อง แล้วกดจัดการ/)).toBeVisible();
  expect(errors).toEqual([]);
});

test('a narrow screen can preview every plan and enter a space station', async ({ browser }) => {
  const errors: string[] = [];
  const page = await start(browser, errors);
  await page.setViewportSize({ width: 375, height: 740 });
  await page.getByLabel('ชื่อบ้าน').fill('บ้านอวกาศ');
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  const group = page.getByRole('radiogroup', { name: 'แบบบ้าน' });
  for (const id of STARTERS) {
    await group.locator(`[data-view="${id}"]`).click();
    await page.getByRole('button', { name: 'เลือกแบบนี้' }).click();
    await expect(group.getByRole('radio', { checked: true })).toHaveAttribute('data-starter', id);
  }
  await group.locator('[data-starter="space"]').click();
  await page.getByRole('button', { name: 'สร้างบ้าน', exact: true }).click();
  await expect(page.locator('#wc')).toBeVisible();
  const plan = planById('space', 'v3')!;
  await expect(page.locator('#wc')).toHaveAttribute('data-rooms', String(plan.rooms.length));
  await expect.poll(() => me(page.locator('#wc'))).toEqual([plan.spawn!.x, plan.spawn!.y]);
  expect(errors).toEqual([]);
});

test('the picked plan is the house, and going back keeps the name and the pick; Escape and the arrows work', async ({
  browser,
}) => {
  const errors: string[] = [];
  const page = await start(browser, errors);
  // no name: told under the field, and not taken on
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByLabel('ชื่อบ้าน').fill('บ้านไร่ของเรา');
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  const group = page.getByRole('radiogroup', { name: 'แบบบ้าน' });
  const checked = group.getByRole('radio', { checked: true });
  // the arrows move the pick, and wrap
  await checked.focus();
  await page.keyboard.press('ArrowRight');
  await expect(checked).toHaveAttribute('data-starter', 'farmhouse');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(checked).toHaveAttribute('data-starter', STARTERS.at(-1)!);
  await group.locator('[data-starter="farmhouse"]').click();
  // the big picture, and back from it with Escape (to the cards, not out of the dialog)
  await page.locator('[data-view="farmhouse"]').click();
  await expect(page.getByRole('button', { name: 'เลือกแบบนี้' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(group).toBeVisible();
  // Escape again goes back to the name, which is still there
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('ชื่อบ้าน')).toHaveValue('บ้านไร่ของเรา');
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await expect(checked).toHaveAttribute('data-starter', 'farmhouse');
  await page.getByRole('button', { name: 'สร้างบ้าน', exact: true }).click();
  await expect(page.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  const plan = planById('farmhouse', 'v3')!;
  const cv = page.locator('#wc');
  await expect(cv).toHaveAttribute('data-rooms', String(plan.rooms.length));
  await expect.poll(() => me(cv)).toEqual([plan.spawn!.x, plan.spawn!.y]);
  expect(errors).toEqual([]);
});

test('when making the house fails, the dialog stays with the plan that was picked, and trying again works', async ({
  browser,
}) => {
  const errors: string[] = [];
  const page = await start(browser, errors, true);
  let attempts = 0;
  await page.route('**/api/houses', (route) => {
    if (route.request().method() !== 'POST' || ++attempts > 1) return route.continue();
    return route.fulfill({ status: 503, json: { error: 'unavailable' } });
  });
  await page.getByLabel('ชื่อบ้าน').fill('บ้านลองใหม่');
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await page.locator('[data-starter="compact-b"]').click();
  await page.getByRole('button', { name: 'สร้างบ้าน', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('[data-starter="compact-b"]')).toHaveAttribute('aria-checked', 'true');
  expect(attempts).toBe(1);
  await page.getByRole('button', { name: 'ลองอีกครั้ง' }).click();
  await expect(page.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await expect(page.locator('#wc')).toHaveAttribute('data-rooms', String(planById('compact-b', 'v3')!.rooms.length));
  expect(attempts).toBe(2);
  expect(errors).toEqual([]);
});

test('another whole plan can be placed beside the first one in a house with no first house', async ({ browser }) => {
  const errors: string[] = [];
  const page = await start(browser, errors);
  await page.getByLabel('ชื่อบ้าน').fill('บ้านต่อผัง');
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await page.getByRole('button', { name: 'สร้างบ้าน', exact: true }).click();
  await expect(page.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  const cv = page.locator('#wc');
  const first = planById('compact-c', 'v3')!;
  await expect(cv).toHaveAttribute('data-rooms', String(first.rooms.length));
  await houseTool(page, 'สร้างห้อง');
  const panel = page.locator('aside.build');
  await panel.getByRole('button', { name: 'ห้องพร้อมใช้', exact: true }).click();
  await panel.locator('[data-plan="farmhouse"]').click();
  // the ghost is beside the house, not on it, and ready to confirm
  await expect(cv).toHaveAttribute('data-ghost', /^plan:.*:ok:1$/);
  await panel.getByRole('button', { name: 'ยืนยัน', exact: true }).click();
  const second = planById('farmhouse', 'v3')!;
  await expect(cv).toHaveAttribute('data-rooms', String(first.rooms.length + second.rooms.length));
  expect(errors).toEqual([]);
});
