import { expect, type Page, test } from '@playwright/test';
import { closePeople, me, onboard, person, settledView } from './helpers';

test.use({ isMobile: true, hasTouch: true, deviceScaleFactor: 1, viewport: { width: 390, height: 780 } });
test.afterEach(closePeople);

/** One finger dragging across the map with real touch events (Chrome only). */
async function swipe(page: Page, from: [number, number], to: [number, number]) {
  const cdp = await page.context().newCDPSession(page);
  const pt = (p: [number, number]) => [{ x: p[0], y: p[1], id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(from) });
  for (let i = 1; i <= 8; i++) {
    const p: [number, number] = [from[0] + ((to[0] - from[0]) * i) / 8, from[1] + ((to[1] - from[1]) * i) / 8];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(p) });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

test('dragging the map looks around, and the pill brings the view back to me', async ({ context, browserName }) => {
  test.skip(browserName !== 'chromium', 'uses Chrome touch events');
  const errors: string[] = [];
  const page = await person(context, errors);
  await page.goto('/');
  await onboard(page, 'ต้นทดสอบ');
  await page.getByLabel('ชื่อบ้าน').fill('บ้านทดสอบมองรอบ');
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).tap();
  await page.getByRole('button', { name: 'สร้างบ้าน' }).tap();
  await expect(page.locator('.loc b')).toBeVisible();
  const cv = page.locator('canvas[data-me]').first();
  const home = await settledView(cv);
  const spot = await me(cv);
  const back = page.getByRole('button', { name: 'กลับมาที่ฉัน' });
  await expect(back).toHaveCount(0);

  // drag the floor: the view moves, I stay where I am, and the pill appears
  await swipe(page, [300, 400], [100, 250]);
  await expect(cv).toHaveAttribute('data-look', '1');
  await expect(back).toBeVisible();
  await expect.poll(async () => settledView(cv)).not.toBe(home);
  expect(await me(cv)).toEqual(spot);

  // the pill glides the camera back and hides again
  // (a slow runner can lose a touch that lands while the page repaints: press again until the camera is free)
  await expect(async () => {
    if (await back.count()) await back.click({ timeout: 2000 });
    await expect(cv).toHaveAttribute('data-look', '0', { timeout: 1500 });
  }).toPass({ timeout: 15_000 });
  await expect(back).toHaveCount(0);
  await expect.poll(async () => settledView(cv)).toBe(home);

  // a short move under the threshold is still a tap: no look-around
  await swipe(page, [200, 300], [204, 303]);
  await expect(cv).not.toHaveAttribute('data-look', '1');
  expect(errors).toEqual([]);
});
