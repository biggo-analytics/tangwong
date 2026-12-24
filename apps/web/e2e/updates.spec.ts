import { expect, test } from '@playwright/test';
import { DEFAULT_LOOK } from '@tangwong/protocol';
import { closePeople, reserveSignup } from './helpers';

test.afterEach(closePeople);
test.use({ locale: 'th-TH', serviceWorkers: 'block' });

test('a guest can open the real daily updates, switch language and read them on a narrow screen', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'มีอะไรใหม่' }).first().click();
  await expect(page).toHaveURL(/\/updates\/?$/);
  const feed = page.locator('.updates');
  await expect(feed.getByRole('heading', { level: 1 })).toContainText('มีอะไรใหม่');
  await expect(feed.getByRole('article').first()).toBeVisible();
  const dates = await feed
    .locator('time[datetime]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('datetime')));
  expect(dates.length).toBeGreaterThan(0);
  expect(dates).toEqual([...new Set(dates)].sort().reverse());
  await page.setViewportSize({ width: 320, height: 568 });
  const checkWidth = async () =>
    expect(await feed.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  const month = feed.getByRole('combobox', { name: 'เดือนที่อัปเดต' });
  await expect(month).toHaveValue('');
  const period = dates[0]!.slice(0, 7);
  await month.selectOption(period);
  await expect(feed.locator('time[datetime]')).toHaveCount(dates.filter((day) => day?.startsWith(period)).length);
  await checkWidth();
  await page.getByLabel('ธีม', { exact: true }).selectOption('night');
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'night');
  await page.getByLabel('ภาษา / Language').selectOption('en');
  await expect(feed.getByRole('heading', { level: 1 })).toContainText('What’s new');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  const english = feed.getByRole('combobox', { name: 'Update month' });
  await expect(english).toHaveValue(period);
  await feed.getByRole('button', { name: 'Clear filters' }).click();
  await expect(english).toHaveValue('');
  await expect(feed.locator('time[datetime]')).toHaveCount(dates.length);
  await checkWidth();
  // A direct public visit should remain readable while the separate session endpoint is unavailable.
  await page.route('**/api/me', (route) => route.fulfill({ status: 503, json: { error: 'unavailable' } }));
  await page.reload();
  await expect(feed.getByRole('article').first()).toBeVisible();
  await expect(feed.getByRole('heading', { level: 1 })).toContainText('What’s new');
});

test('a signed-in visitor can narrow the history from home and clear an empty search', async ({ page }) => {
  await reserveSignup();
  await expect(
    await page.request.post('/api/me', {
      data: { name: 'ผู้ทดสอบ', look: { ...DEFAULT_LOOK, lz: { body: 1, eyes: 1, outfit: 1, hair: 1, acc: -1 } } },
    }),
  ).toBeOK();
  await page.goto('/');
  await expect(page.getByLabel('ชื่อบ้าน')).toBeVisible();
  await page.getByRole('link', { name: 'มีอะไรใหม่' }).first().click();
  await expect(page).toHaveURL(/\/updates\/?$/);
  const results = page.getByRole('article');
  await expect(results.first()).toBeVisible();
  const initial = await results.count();
  const input = page.getByRole('searchbox', { name: 'ค้นหาอัปเดต' });
  await input.fill('no-match-q874205');
  await expect(results).toHaveCount(0);
  await page.getByRole('button', { name: 'ล้างตัวกรอง' }).click();
  await expect(input).toHaveValue('');
  await expect(results).toHaveCount(initial);
});
