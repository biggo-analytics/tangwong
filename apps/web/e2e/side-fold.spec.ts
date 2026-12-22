import { expect, test } from '@playwright/test';
import { closePeople, gamesTab, twoInHouse } from './helpers';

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

  // The rooms button toggles the panel. Opening games leaves its folded state alone.
  const rooms = a
    .getByRole('navigation', { name: 'เมนูบ้าน', exact: true })
    .getByRole('button', { name: 'ห้อง', exact: true });
  await expect(rooms).toHaveAttribute('aria-pressed', 'false');
  await rooms.click();
  await expect(app).toHaveAttribute('data-side', 'open');
  await expect(rooms).toHaveAttribute('aria-pressed', 'true');
  await rooms.click();
  await expect(app).toHaveAttribute('data-side', 'fold');
  const gallery = await gamesTab(a);
  await expect(app).toHaveAttribute('data-side', 'fold');
  await a.keyboard.press('Escape');
  await expect(gallery).toBeHidden();
  await expect(app).toHaveAttribute('data-side', 'fold');
  await expect(rooms).toHaveAttribute('aria-pressed', 'false');
  expect(errors).toEqual([]);
});
