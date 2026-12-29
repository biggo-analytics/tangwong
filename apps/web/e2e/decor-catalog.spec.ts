import { expect, test } from '@playwright/test';
import { closePeople, houseTool, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('catalog on a wide screen: category list, filter popover, recent, keyboard', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านหมวด');
  await a.setViewportSize({ width: 1280, height: 800 });
  await houseTool(a, 'แต่งบ้าน');
  const panel = a.locator('aside.decor');
  await expect(panel).toBeVisible();
  const nav = panel.getByRole('navigation', { name: 'หมวดของแต่งบ้าน' });
  await expect(nav).toBeVisible();
  // no sideways-scrolling bar any more, and no "recent" row before anything was placed
  await expect(panel.locator('.decor-cats')).toHaveCount(0);
  await expect(nav.getByRole('button', { name: /^ใช้ล่าสุด/ })).toHaveCount(0);
  const all = nav.getByRole('button', { name: /^ทั้งหมด/ });
  await expect(all).toHaveAttribute('aria-pressed', 'true');

  // a far category is one click away and the grid shows only it
  const plants = nav.getByRole('button', { name: /^ต้นไม้/ });
  await plants.scrollIntoViewIfNeeded();
  await plants.click();
  await expect(plants).toHaveAttribute('aria-pressed', 'true');
  await expect(panel.locator('.decor-crumb b')).toHaveText('ต้นไม้');
  const count = Number((await panel.locator('.decor-crumb small').innerText()).replace(/\D/g, ''));
  expect(count).toBeGreaterThan(0);

  // the arrow keys walk the list
  await plants.focus();
  await a.keyboard.press('ArrowDown');
  await expect(nav.locator('button:focus')).not.toHaveText(/^ต้นไม้/);

  // the filter popover: pick two categories, the grid shows both, Escape closes and returns focus
  await all.click();
  const filter = panel.getByRole('button', { name: 'ตัวกรอง' });
  await filter.click();
  const pop = panel.getByRole('dialog', { name: 'ตัวกรอง' });
  await expect(pop).toBeVisible();
  await pop.getByRole('switch', { name: /^ต้นไม้/ }).click();
  await pop.getByRole('switch', { name: /^พรม/ }).click();
  await expect(panel.locator('.decor-crumb b')).toHaveText('2 หมวด');
  await pop.getByRole('button', { name: 'ชื่อ ก-ฮ' }).click();
  await a.keyboard.press('Escape');
  await expect(pop).toHaveCount(0);
  await expect(filter).toBeFocused();
  await expect(panel).toBeVisible();

  // placing a piece records it under "ใช้ล่าสุด"
  await filter.click();
  await pop.getByRole('button', { name: 'ล้าง' }).click();
  await pop.getByRole('button', { name: /^ดู/ }).click();
  await a.getByLabel('ค้นหาของแต่งบ้าน').fill('lamp');
  await panel.locator('.decor-tile').first().click();
  await a.getByLabel('ค้นหาของแต่งบ้าน').fill('');
  const recent = nav.getByRole('button', { name: /^ใช้ล่าสุด/ });
  await expect(recent).toBeVisible();
  await recent.click();
  await expect(panel.locator('.decor-crumb b')).toHaveText('ใช้ล่าสุด');
  await expect(panel.locator('.decor-grid .decor-tile')).toHaveCount(1);
  const saved = await a.evaluate(() => localStorage.getItem('tw-decor-recent'));
  expect(JSON.parse(saved ?? '[]')).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('catalog on a phone: category grid first, tap in, back', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านหมวดมือถือ');
  await houseTool(a, 'แต่งบ้าน');
  // opened on the wide screen (where the owner tools are), then the window narrows to a phone
  await a.setViewportSize({ width: 390, height: 760 });
  const panel = a.locator('aside.decor');
  await expect(panel).toBeVisible();
  // first screen: the grid of categories, no list, no item grid
  await expect(panel.locator('.decor-nav')).toBeHidden();
  await expect(panel.locator('.decor-cgrid')).toBeVisible();
  await expect(panel.locator('.decor-grid')).toBeHidden();
  await panel.locator('.dct', { hasText: 'ต้นไม้' }).click();
  await expect(panel.locator('.decor-crumb b')).toHaveText('ต้นไม้');
  await expect(panel.locator('.decor-tile').first()).toBeVisible();
  await expect(panel.locator('.decor-cgrid')).toBeHidden();
  // back goes to the grid of categories
  await panel.getByRole('button', { name: 'กลับไปหมวดทั้งหมด' }).click();
  await expect(panel.locator('.decor-cgrid')).toBeVisible();
  // typing a search goes straight to the results
  await a.getByLabel('ค้นหาของแต่งบ้าน').fill('โคมไฟ');
  await expect(panel.locator('.decor-tile').first()).toBeVisible();
  await expect(panel.locator('.decor-cgrid')).toBeHidden();
  expect(errors).toEqual([]);
});
