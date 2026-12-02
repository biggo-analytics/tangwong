import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

const sizeOf = async (cv: import('@playwright/test').Locator) =>
  /table-wood:(\d+)x(\d+)/
    .exec((await cv.getAttribute('data-decor-sizes')) ?? '')
    ?.slice(1)
    .map(Number) ?? [];

test('stretch table: place, drag the corner handle wider, friend sees it, survives reload', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านโต๊ะยืด');
  await a.getByRole('button', { name: 'แต่งบ้าน' }).click();
  await a.getByLabel('ค้นหาของแต่งบ้าน').fill('ยืดได้ ลายไม้');
  await a.locator('.decor-tile').first().click();

  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');
  const box = (await cv.boundingBox())!;
  for (let i = 0; i < 60 && (await cv.getAttribute('data-decor')) !== '1'; i++) {
    const x = box.x + box.width * (0.25 + (0.5 * ((i * 7) % 10)) / 10);
    const y = box.y + box.height * (0.3 + (0.4 * ((i * 3) % 10)) / 10);
    await a.mouse.move(x, y);
    await a.mouse.click(x, y);
    await a.waitForTimeout(150);
  }
  await expect(cv).toHaveAttribute('data-decor', '1');
  await a.keyboard.press('Escape');
  await expect(cv).toHaveAttribute('data-decor-sizes', 'table-wood:46x39');

  // select it: the corner handle shows
  const m = /:(-?\d+),(-?\d+)/.exec((await cv.getAttribute('data-decor-screen')) ?? '')!;
  await a.mouse.click(Number(m[1]), Number(m[2]));
  await expect(a.locator('.decor-bar')).toBeVisible();
  await expect.poll(() => cv.getAttribute('data-decor-handle')).not.toBe('');
  const [hx, hy] = (await cv.getAttribute('data-decor-handle'))!.split(',').map(Number) as [number, number];

  // drag it to the right (about 40 map px): the toolbar shows the live size, then the new size is kept
  const before = (await sizeOf(cv))[0]!;
  await a.mouse.move(hx, hy);
  await a.mouse.down();
  await a.mouse.move(hx + 30, hy, { steps: 4 });
  await a.mouse.move(hx + 70, hy, { steps: 4 });
  await expect(a.locator('.decor-size')).toContainText('×');
  await a.mouse.up();
  await expect.poll(async () => (await sizeOf(cv))[0]).toBeGreaterThan(before);
  const [w = 0, h = 0] = await sizeOf(cv);
  // the corner snaps both sides to the 4 px grid, so the height may move a little
  expect(h % 4).toBe(0);
  await expect(cvB).toHaveAttribute('data-decor-sizes', `table-wood:${w}x${h}`);

  // the size survives a reload
  await b.reload();
  await expect(b.locator('#wc')).toHaveAttribute('data-decor-sizes', `table-wood:${w}x${h}`);
  await a.reload();
  await expect(a.locator('#wc')).toHaveAttribute('data-decor-sizes', `table-wood:${w}x${h}`);
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});
