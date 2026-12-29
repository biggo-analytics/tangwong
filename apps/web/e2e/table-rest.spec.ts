import { expect, test } from '@playwright/test';
import { closePeople, gamesTab, onboard, person } from './helpers';

test.afterEach(closePeople);

// The weather layer under the map (.ls-air) is painted over the whole page every frame; behind an opaque game table it rests.
test('the weather animation rests while a game table covers the page and runs again after it', async ({ browser }) => {
  const errors: string[] = [];
  const p = await person(await browser.newContext(), errors);
  await p.goto('/');
  await onboard(p, 'ต้น');
  await p.getByLabel('ชื่อบ้าน').fill('บ้านพักแอนิเมชัน');
  await p.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await p.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(p.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  // a stand-in for the layer (the real one appears with rain or wind)
  await p.evaluate(() => {
    const scene = document.createElement('div');
    scene.className = 'life-scene';
    scene.dataset.weather = 'rain';
    const air = document.createElement('div');
    air.className = 'ls-air';
    air.id = 'probe-air';
    scene.append(air);
    document.querySelector('.world')?.append(scene);
  });
  const state = () => p.evaluate(() => getComputedStyle(document.getElementById('probe-air')!).animationPlayState);
  await expect.poll(state).toBe('running');

  await gamesTab(p);
  await p.locator('article.wong[data-game="pokdeng"] button.primary').first().click();
  await expect(p.locator('.tview')).toBeVisible();
  await expect.poll(state).toBe('paused');
  await expect(p.locator('html')).toHaveAttribute('data-tview', '');

  await p.locator('.tview .t-back').click();
  await expect(p.locator('.tview')).toBeHidden();
  await expect.poll(state).toBe('running');
  await expect(p.locator('html')).not.toHaveAttribute('data-tview', '');
  expect(errors).toEqual([]);
});
