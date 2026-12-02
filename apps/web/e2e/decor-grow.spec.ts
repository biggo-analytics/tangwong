import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('a planted tree starts as a seedling and grows as days pass', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านปลูกต้นไม้');
  await a.getByRole('button', { name: 'แต่งบ้าน' }).click();
  const tile = a.getByRole('button', { name: 'ต้นไม้ (ปลูกแล้วโต)' });
  await expect(tile).toBeVisible();
  await expect(tile).toContainText('โตทุกวัน · 3 วันเต็มต้น');
  await tile.click();

  const cv = a.locator('#wc');
  const box = (await cv.boundingBox())!;
  let placed = false;
  for (let i = 0; i < 60 && !placed; i++) {
    const x = box.x + box.width * (0.25 + (0.5 * ((i * 7) % 10)) / 10);
    const y = box.y + box.height * (0.45 + (0.4 * ((i * 3) % 10)) / 10);
    await a.mouse.move(x, y);
    await a.mouse.click(x, y);
    await a.waitForTimeout(150);
    placed = (await cv.getAttribute('data-decor')) === '1';
  }
  expect(placed).toBe(true);
  await expect(cv).toHaveAttribute('data-decor-sizes', 'tree-round:29x37');
  await expect(b.locator('#wc')).toHaveAttribute('data-decor-sizes', 'tree-round:29x37');

  // two real days later (test clock): the next stage, without a reload
  await a.evaluate(() => {
    window.__decorNow = 2 * 86_400_000 + 60_000;
  });
  await expect(cv).toHaveAttribute('data-decor-sizes', 'tree-round:59x68');
  await a.evaluate(() => {
    window.__decorNow = 5 * 86_400_000;
  });
  await expect(cv).toHaveAttribute('data-decor-sizes', 'tree-round:72x79');
  expect(errors).toEqual([]);
});

test('a tree of a chosen size: placed full grown, "ปรับขนาด" steps through the 4 sizes', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเลือกขนาดต้นไม้');
  await a.getByRole('button', { name: 'แต่งบ้าน' }).click();
  const tile = a.getByRole('button', { name: 'ต้นไม้ (เลือกขนาด)' });
  await expect(tile).toContainText('ปรับได้ 4 ขนาด');
  await tile.click();

  const cv = a.locator('#wc');
  const box = (await cv.boundingBox())!;
  for (let i = 0; i < 60 && (await cv.getAttribute('data-decor')) !== '1'; i++) {
    const x = box.x + box.width * (0.25 + (0.5 * ((i * 7) % 10)) / 10);
    const y = box.y + box.height * (0.45 + (0.4 * ((i * 3) % 10)) / 10);
    await a.mouse.move(x, y);
    await a.mouse.click(x, y);
    await a.waitForTimeout(150);
  }
  await expect(cv).toHaveAttribute('data-decor', '1');
  await a.keyboard.press('Escape');
  await expect(cv).toHaveAttribute('data-decor-sizes', 'tree-round-sized:72x79');

  const m = /:(-?\d+),(-?\d+)/.exec((await cv.getAttribute('data-decor-screen')) ?? '')!;
  await a.mouse.click(Number(m[1]), Number(m[2]));
  const bar = a.locator('.decor-bar');
  await expect(bar).toBeVisible();
  await expect(bar).not.toContainText('ปลูกเมื่อ');
  const size = bar.getByRole('button', { name: 'ปรับขนาด' });
  // full tree -> stage 1 -> 2 -> 3 (each fits where a full tree stood)
  for (const s of ['29x37', '46x53', '59x68', '72x79']) {
    await size.click();
    await expect(cv).toHaveAttribute('data-decor-sizes', `tree-round-sized:${s}`);
  }
  await expect(b.locator('#wc')).toHaveAttribute('data-decor-sizes', 'tree-round-sized:72x79');
  expect(errors).toEqual([]);
});
