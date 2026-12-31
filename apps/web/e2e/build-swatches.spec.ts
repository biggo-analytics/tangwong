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

test('the chosen tool card folds to its header, tool by tool, and stays folded', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านพับการ์ด');
  await houseTool(a, 'สร้างห้อง');
  const panel = a.locator('aside.build');
  const room = panel.getByRole('button', { name: 'สร้างห้อง', exact: true });
  const path = panel.getByRole('button', { name: 'ทางเดิน', exact: true });
  const floors = panel.getByRole('button', { name: /^พื้น / });
  await room.click();
  await expect(floors.first()).toBeVisible();

  // the header folds it and unfolds it, and the tool stays chosen
  await room.click();
  await expect(floors).toHaveCount(0);
  await expect(room).toHaveAttribute('aria-pressed', 'true');
  // folded, a room drawn where it cannot go still says why
  const map = (await a.locator('#wc').boundingBox())!;
  await a.mouse.click(map.x + map.width / 2, map.y + map.height / 2);
  await expect(panel.getByRole('status')).toHaveAttribute('data-ok', '0');
  await expect(floors).toHaveCount(0);
  await panel.getByRole('button', { name: 'ยกเลิก' }).click();
  await room.click();
  await expect(floors.first()).toBeVisible();
  // so does the chevron
  await panel.getByRole('button', { name: 'พับตัวเลือก สร้างห้อง' }).click();
  await expect(floors).toHaveCount(0);

  // another tool has its own state
  await path.click();
  await expect(floors.first()).toBeVisible();
  await room.click();
  await expect(floors).toHaveCount(0);

  await panel.getByRole('button', { name: 'เสร็จ' }).click();
  await a.reload();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await houseTool(a, 'สร้างห้อง');
  await room.click();
  await expect(floors).toHaveCount(0);
  await panel.getByRole('button', { name: 'กางตัวเลือก สร้างห้อง' }).click();
  await expect(floors.first()).toBeVisible();
  expect(errors).toEqual([]);
});
