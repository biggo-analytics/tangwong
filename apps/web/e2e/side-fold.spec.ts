import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('side panel: folds to the rail, remembers it, and the rail music button opens a small player', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านพับแผง');
  const app = a.locator('#app');
  await expect(app).toHaveAttribute('data-side', 'open');
  const map = a.locator('#wc');
  const wide = (await map.boundingBox())!.width;

  // the edge button folds the panel and the map grows
  await a.getByRole('button', { name: 'พับแผงข้าง' }).click();
  await expect(app).toHaveAttribute('data-side', 'fold');
  await expect.poll(async () => (await map.boundingBox())!.width).toBeGreaterThan(wide + 200);
  // remembered after a reload
  await a.reload();
  await expect(a.locator('#app')).toHaveAttribute('data-side', 'fold');

  // the rail music button opens the small player, and a press outside closes it
  await a.getByRole('button', { name: 'เพลงของบ้าน' }).click();
  await expect(a.locator('[data-mini-music]')).toBeVisible();
  // the player starts listening for outside presses a moment after it shows, so press again until it closes
  await expect(async () => {
    await a.mouse.click(600, 300);
    await expect(a.locator('[data-mini-music]')).toHaveCount(0, { timeout: 1000 });
  }).toPass();

  // the icon of the open tab unfolds it; pressing it again folds; another tab while folded opens on that tab
  await a.locator('.rail-btn.on').first().click();
  await expect(a.locator('#app')).toHaveAttribute('data-side', 'open');
  await a.locator('.rail-btn.on').first().click();
  await expect(a.locator('#app')).toHaveAttribute('data-side', 'fold');
  await a.locator('.rail-btn', { hasText: 'วงเกม' }).click();
  await expect(a.locator('#app')).toHaveAttribute('data-side', 'open');
  await expect(a.locator('.rail-btn.on')).toContainText('วงเกม');
  expect(errors).toEqual([]);
});
