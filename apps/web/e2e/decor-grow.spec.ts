import { expect, test } from '@playwright/test';
import { closePeople, houseTool, placeDecorOnce, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('a planted tree starts as a seedling and grows as days pass', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านปลูกต้นไม้');
  await houseTool(a, 'แต่งบ้าน');
  const tile = a.getByRole('button', { name: 'ต้นไม้ (ปลูกแล้วโต)' });
  await expect(tile).toBeVisible();
  await expect(tile).toContainText('โตทุกวัน · 3 วันเต็มต้น');
  await tile.click();

  const cv = a.locator('#wc');
  await placeDecorOnce(a, { top: 0.45 });
  await expect(cv).toHaveAttribute('data-decor-sizes', 'tree-round:62x65');
  await expect(b.locator('#wc')).toHaveAttribute('data-decor-sizes', 'tree-round:62x65');

  // two real days later (test clock): the next stage, without a reload
  await a.evaluate(() => {
    window.__decorNow = 2 * 86_400_000 + 60_000;
  });
  await expect(cv).toHaveAttribute('data-decor-sizes', 'tree-round:82x94');
  await a.evaluate(() => {
    window.__decorNow = 5 * 86_400_000;
  });
  await expect(cv).toHaveAttribute('data-decor-sizes', 'tree-round:114x130');
  expect(errors).toEqual([]);
});

test('a tree of a chosen size: placed full grown, "ปรับขนาด" steps through the 4 sizes', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเลือกขนาดต้นไม้');
  await houseTool(a, 'แต่งบ้าน');
  const tile = a.getByRole('button', { name: 'ต้นไม้ (เลือกขนาด)' });
  await expect(tile).toContainText('ปรับได้ 4 ขนาด');
  await tile.click();

  const cv = a.locator('#wc');
  await placeDecorOnce(a, { top: 0.45 });
  await a.keyboard.press('Escape');
  await expect(cv).toHaveAttribute('data-placing', '0');
  await expect(cv).toHaveAttribute('data-decor-sizes', 'tree-round-sized:114x130');

  const m = /:(-?\d+),(-?\d+)/.exec((await cv.getAttribute('data-decor-screen')) ?? '')!;
  await a.mouse.click(Number(m[1]), Number(m[2]));
  const bar = a.locator('.decor-bar');
  await expect(bar).toBeVisible();
  await expect(bar).not.toContainText('ปลูกเมื่อ');
  const size = bar.getByRole('button', { name: 'ปรับขนาด' });
  // full tree -> stage 1 -> 2 -> 3 (each fits where a full tree stood)
  for (const s of ['62x65', '66x76', '82x94', '114x130']) {
    await size.click();
    await expect(cv).toHaveAttribute('data-decor-sizes', `tree-round-sized:${s}`);
  }
  await expect(b.locator('#wc')).toHaveAttribute('data-decor-sizes', 'tree-round-sized:114x130');
  expect(errors).toEqual([]);
});
