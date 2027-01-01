import { expect, type Locator, type Page, test } from '@playwright/test';
import { closePeople, houseTool, settledView, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** Client coordinates of a map point given in tiles (fractions allowed), once the camera stands still. */
async function at(cv: Locator, tx: number, ty: number) {
  const [left, top, sc] = (await settledView(cv)).split(',').map(Number) as [number, number, number];
  return { x: left + tx * 16 * sc, y: top + ty * 16 * sc };
}
/** Pan the free camera until a map point sits clear of the side panel, the bell and the edges. */
async function panTo(page: Page, cv: Locator, tx: number, ty: number) {
  const box = (await cv.boundingBox())!;
  for (let i = 0; i < 30; i++) {
    const p = await at(cv, tx, ty);
    const key =
      p.x < box.x + 80
        ? 'ArrowLeft'
        : p.x > box.x + box.width - 380
          ? 'ArrowRight'
          : p.y < box.y + 90
            ? 'ArrowUp'
            : p.y > box.y + box.height - 60
              ? 'ArrowDown'
              : null;
    if (!key) return;
    await page.keyboard.down(key);
    await page.waitForTimeout(150);
    await page.keyboard.up(key);
  }
}

test('a ready-made room gets its door at the front, and the door tool opens one where the pointer is', async ({
  browser,
}) => {
  const { a } = await twoInHouse(browser, [], 'บ้านวางประตู');
  const cv = a.locator('#wc');
  await houseTool(a, 'สร้างห้อง');
  const panel = a.locator('aside.build');
  await expect(panel).toBeVisible();
  const confirm = panel.getByRole('button', { name: 'ยืนยัน', exact: true });
  await cv.hover();
  for (let i = 0; i < 8; i++) await a.mouse.wheel(0, 200);
  await expect.poll(async () => Number((await cv.getAttribute('data-view'))!.split(',')[2])).toBeLessThan(1.1);
  await panTo(a, cv, -18, 14);

  // land left of the house: x -16..-1, y 7..22
  await panel.getByRole('button', { name: 'เพิ่มที่ดิน' }).click();
  await panel.getByRole('button', { name: 'ลากเป็นกรอบ', exact: true }).click();
  const p = await at(cv, -15.5, 7.5);
  const q = await at(cv, -0.5, 22.5);
  await a.mouse.move(p.x, p.y);
  await a.mouse.down();
  await a.mouse.move(q.x, q.y, { steps: 8 });
  await a.mouse.up();
  await expect(cv).toHaveAttribute('data-ghost', 'land:-16,7,16,16:ok:1');
  await confirm.click();
  await expect(cv).toHaveAttribute('data-land', /^[1-9]/);

  // the living room has a second door on its right for the farmhouse plan: placed alone it gets the front one only
  await panel.getByRole('button', { name: 'ห้องพร้อมใช้', exact: true }).click();
  await panel.getByRole('button', { name: /ห้องนั่งเล่นบ้านไร่/ }).click();
  await panTo(a, cv, -8, 13);
  const mid = await at(cv, -7.5, 13.5);
  await a.mouse.click(mid.x, mid.y);
  await expect(cv).toHaveAttribute('data-ghost', /^prefab:.*:ok:1$/);
  const [x, y, w, h] = (await cv.getAttribute('data-ghost'))!.split(':')[1]!.split(',').map(Number) as [
    number,
    number,
    number,
    number,
  ];
  await confirm.click();
  const front = `s1:${x + 7},${y + h - 1},2,1`;
  await expect(cv).toHaveAttribute('data-doors', front);
  expect(w).toBe(16);

  // the door tool, on the tall face drawn under the front wall, left of the first door, zoomed out and then in
  await panel.getByRole('button', { name: 'ประตู', exact: true }).click();
  const south = y + h - 1;
  for (const zoom of [0, -3]) {
    if (zoom) {
      await cv.hover();
      for (let i = 0; i < 3; i++) await a.mouse.wheel(0, -200);
    }
    await panTo(a, cv, x + 3, south + 2);
    // in the left half of a tile the pair reaches left; in the right half it reaches right
    for (const [px, left] of [
      [x + 3.2, x + 2],
      [x + 3.8, x + 3],
    ] as const) {
      const spot = await at(cv, px, south + 2.4);
      await a.mouse.click(spot.x, spot.y);
      await expect(cv).toHaveAttribute('data-ghost', `door:${left},${south},2,1:ok:1`);
    }
  }
  await confirm.click();
  await expect(cv).toHaveAttribute('data-doors', new RegExp(`s1:${x + 3},${south},2,1`));
  await expect(cv).toHaveAttribute('data-doors', new RegExp(front));
});
