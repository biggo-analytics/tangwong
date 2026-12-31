import { expect, test } from '@playwright/test';
import { closePeople, houseTool, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('long floor and wall grids in the room builder fold, and each remembers whether it was open', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านพับสี');
  await houseTool(a, 'สร้างห้อง');
  const panel = a.locator('aside.build');
  await panel.getByRole('button', { name: 'สร้างห้อง', exact: true }).click();
  const floors = panel.getByRole('button', { name: /^พื้น / });
  const walls = panel.getByRole('button', { name: /^ผนัง / });
  const more = panel.getByRole('button', { name: /^ดูทั้งหมด/ });
  await expect(more).toHaveCount(2);
  const all = Number(/\d+/.exec((await more.first().textContent()) ?? '')![0]);
  expect(all).toBeGreaterThan(9);
  // two rows, plus the one in use when it is further down
  expect([6, 7]).toContain(await floors.count());

  await more.first().click();
  await expect(floors).toHaveCount(all);
  expect([6, 7]).toContain(await walls.count());
  // the last one is picked while open, and is still there when folded
  const last = (await floors.last().getAttribute('aria-label'))!;
  await floors.last().click();
  await panel.getByRole('button', { name: 'ย่อ', exact: true }).click();
  await expect(floors).toHaveCount(7);
  await expect(panel.getByRole('button', { name: last, exact: true })).toHaveAttribute('aria-pressed', 'true');

  // what was left open is open again after the panel is closed and after a reload
  await more.first().click();
  await panel.getByRole('button', { name: 'เสร็จ' }).click();
  await a.reload();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await houseTool(a, 'สร้างห้อง');
  await panel.getByRole('button', { name: 'สร้างห้อง', exact: true }).click();
  await expect(floors).toHaveCount(all);
  await expect(more).toHaveCount(1);
  expect(errors).toEqual([]);
});
