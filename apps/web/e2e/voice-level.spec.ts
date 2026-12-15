import { expect, test } from '@playwright/test';
import { closePeople, me, twoInHouse, walk } from './helpers';

test.afterEach(closePeople);

const heardLevels = (p: import('@playwright/test').Page) =>
  p.evaluate(() => [...document.querySelectorAll<HTMLAudioElement>('.rtc-audio audio')].map((a) => a.volume));

test('everyone inside my voice circle plays at full level, near me or near its edge', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเสียงเท่ากัน');
  await a.getByRole('button', { name: 'ไมค์', exact: true }).click();
  await b.getByRole('button', { name: 'ไมค์', exact: true }).click();
  await expect(b.locator('#wc')).toHaveAttribute('data-hearing', /^\d+$/);

  // A walks away from B but stays inside the 112 px circle (the old level there was 1.25 - d / 112, about 0.4)
  const cvA = a.locator('#wc');
  const cvB = b.locator('#wc');
  const [bx] = await me(cvB);
  await walk(a, cvA, 'ArrowRight', (x) => x - bx >= 88, 10_000);
  const [ax, ay] = await me(cvA);
  const [, by] = await me(cvB);
  const d = Math.hypot(ax - bx, ay - by);
  expect(d, 'A must stand well apart from B, but inside the circle').toBeGreaterThan(80);
  expect(d).toBeLessThan(112);
  await expect(b.locator('#wc')).toHaveAttribute('data-hearing', /^\d+$/);
  await expect.poll(() => heardLevels(b)).toEqual([1]);
  expect(errors).toEqual([]);
});
