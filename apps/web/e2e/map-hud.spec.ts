import { expect, type Page, test } from '@playwright/test';
import { closePeople, onboard, person, settledView } from './helpers';

test.use({ isMobile: true, hasTouch: true, deviceScaleFactor: 1, viewport: { width: 390, height: 844 } });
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

test('zoomed in, the top of the map pans out from under the buttons', async ({ context, browserName }) => {
  test.skip(browserName !== 'chromium', 'uses Chrome touch events');
  const errors: string[] = [];
  const page = await person(context, errors);
  await page.goto('/');
  await onboard(page, 'ต้นทดสอบ');
  await page.getByLabel('ชื่อบ้าน').fill('บ้านทดสอบขอบแผนที่');
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).tap();
  await page.getByRole('button', { name: 'สร้างบ้าน' }).tap();
  await expect(page.locator('.loc b')).toBeVisible();
  const cv = page.locator('canvas[data-me]').first();
  await settledView(cv);
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'ซูมเข้า' }).tap();
  await settledView(cv);
  // drag the map down until it stops: the camera is at its top edge
  let view = '';
  await expect(async () => {
    const before = view;
    await swipe(page, [200, 300], [200, 620]);
    view = await settledView(cv);
    expect(view).toBe(before);
  }).toPass({ timeout: 40_000 });

  const hud = await page.evaluate(() =>
    Math.max(
      ...[...document.querySelectorAll('.menu-btn, .loc, .topr, .small-activities, .floor-controls')].map(
        (el) => el.getBoundingClientRect().bottom,
      ),
    ),
  );
  // data-view is "x,y,scale" of the map's own corner on screen; the house starts at map row 0
  const top = Number(view.split(',')[1]);
  expect(top).toBeGreaterThanOrEqual(hud - 1);
  expect(errors).toEqual([]);
});
