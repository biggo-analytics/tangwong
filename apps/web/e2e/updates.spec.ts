import { expect, type Locator, test } from '@playwright/test';
import { DEFAULT_LOOK } from '@tangwong/protocol';
// @ts-expect-error plain ESM helper without types
import { pages } from '../scripts/updates-pages.mjs';
import { closePeople, reserveSignup } from './helpers';

test.afterEach(closePeople);
test.use({ locale: 'th-TH', serviceWorkers: 'block' });

/** Scroll down as far as it goes. Returns the days that are there, and what the page says under the last one of all. */
const scroll = (feed: Locator) =>
  feed.evaluate((el) => {
    el.scrollTo(0, el.scrollHeight);
    const days = [...el.querySelectorAll('time[datetime]')].map((node) => node.getAttribute('datetime') ?? '');
    return { days, end: el.querySelector('.news-end')?.textContent ?? '' };
  });
/** Scroll on until the page says that there are no older days, and return them all. */
async function toTheEnd(feed: Locator) {
  await expect
    .poll(async () => (await scroll(feed)).end, { intervals: [100], timeout: 30_000 })
    .toMatch(/^(ครบทุกวันแล้ว|That is everything)/);
  return (await scroll(feed)).days;
}
const checkWidth = async (feed: Locator) =>
  expect(await feed.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);

test('a guest can open the real daily updates, switch language and read them on a narrow screen', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'มีอะไรใหม่' }).first().click();
  await expect(page).toHaveURL(/\/updates\/?$/);
  const feed = page.locator('.updates');
  await expect(feed.getByRole('heading', { level: 1 })).toContainText('มีอะไรใหม่');
  await expect(feed.getByRole('tab', { name: 'สรุปรายวัน' })).toHaveAttribute('aria-selected', 'true');
  await expect(feed.locator('.news-day summary').first()).toBeVisible();
  const dates = await toTheEnd(feed);
  expect(dates.length).toBeGreaterThan(0);
  expect(dates).toEqual([...new Set(dates)].sort().reverse());
  await page.setViewportSize({ width: 320, height: 568 });
  const month = feed.getByRole('combobox', { name: 'เดือนที่อัปเดต' });
  await expect(month).toHaveValue('');
  const period = dates[0]!.slice(0, 7);
  await month.selectOption(period);
  // a month comes in steps as well
  await expect
    .poll(async () => (await scroll(feed)).days, { intervals: [100] })
    .toEqual(dates.filter((day) => day.startsWith(period)));
  await checkWidth(feed);
  await page.getByLabel('ธีม', { exact: true }).selectOption('night');
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'night');
  await page.getByLabel('ภาษา / Language').selectOption('en');
  await expect(feed.getByRole('heading', { level: 1 })).toContainText('What’s new');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  const english = feed.getByRole('combobox', { name: 'Update month' });
  await expect(english).toHaveValue(period);
  await feed.getByRole('button', { name: 'Clear filters' }).click();
  await expect(english).toHaveValue('');
  expect(await toTheEnd(feed)).toEqual(dates);
  await checkWidth(feed);
  // A direct public visit should remain readable while the separate session endpoint is unavailable.
  await page.route('**/api/me', (route) => route.fulfill({ status: 503, json: { error: 'unavailable' } }));
  await page.reload();
  await expect(feed.locator('.news-day summary').first()).toBeVisible();
  await expect(feed.getByRole('heading', { level: 1 })).toContainText('What’s new');
});

test('a long history arrives file by file while people scroll, as a summary and in full', async ({ page }) => {
  // ten days with 15 entries each: three files of three days, and the newest day in a fourth
  const notes = Array.from({ length: 150 }, (_, i) => {
    const day = `2026-03-${String(10 - Math.floor(i / 15)).padStart(2, '0')}`;
    const kind = ['new', 'improved', 'fixed'][i % 3];
    return { id: `n-${i}`, day, kind, th: [`ข่าวที่ ${i}`, `วิธีใช้ที่ ${i}`], en: [`News ${i}`, `How to ${i}`] };
  });
  const { latest, files } = pages(notes);
  const asked: string[] = [];
  await page.route(/\/updates(\/\w+)?\.json$/, (route) => {
    const path = new URL(route.request().url()).pathname;
    asked.push(path);
    if (path === '/updates.json') return route.fulfill({ json: notes });
    return route.fulfill({ json: path.endsWith('/latest.json') ? latest : files[Number(/\d+/.exec(path)) - 1] });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/updates');
  const feed = page.locator('.updates');
  const newest = feed.locator('.news-day').first();

  // a headline opens where it stands, and the button turns the card into the whole day
  await newest.getByText('ข่าวที่ 0', { exact: true }).click();
  await expect(newest.getByText('วิธีใช้ที่ 0', { exact: true })).toBeVisible();
  await expect(newest.getByText('วิธีใช้ที่ 1', { exact: true })).toBeHidden();
  await newest.getByRole('button', { name: 'อ่านครบ 15 เรื่อง' }).click();
  await expect(newest.getByRole('article')).toHaveCount(15);
  await newest.getByRole('button', { name: 'ย่อเหลือสรุป' }).click();
  await expect(newest.getByRole('article')).toHaveCount(0);
  await expect(newest).toBeInViewport();

  expect(asked).not.toContain('/updates/1.json');
  expect(await toTheEnd(feed)).toEqual(latest.days.map(([day]: [string]) => day));
  expect([...asked].sort()).toEqual(['/updates/1.json', '/updates/2.json', '/updates/3.json', '/updates/latest.json']);
  await checkWidth(feed);
  await feed.getByRole('button', { name: 'ขึ้นบนสุด' }).click();
  await expect(feed.getByRole('heading', { level: 1 })).toBeInViewport();

  await feed.getByRole('tab', { name: 'ทุกเรื่อง' }).click();
  await expect(page).toHaveURL(/\/updates#all$/);
  await expect(feed.getByRole('article').first()).toContainText('วิธีใช้ที่ 0');
  await toTheEnd(feed);
  await expect(feed.getByRole('article')).toHaveCount(150);
  await expect(feed.getByRole('article').last()).toContainText('วิธีใช้ที่ 149');
  expect(asked).toHaveLength(4);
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
  const results = page.locator('.news-day');
  await expect(results.first()).toBeVisible();
  const input = page.getByRole('searchbox', { name: 'ค้นหาอัปเดต' });
  await input.fill('no-match-q874205');
  await expect(page.getByText('ไม่พบอัปเดตที่ตรงกัน')).toBeVisible();
  await expect(results).toHaveCount(0);
  await page.getByRole('button', { name: 'ล้างตัวกรอง' }).click();
  await expect(input).toHaveValue('');
  await expect(results.first()).toBeVisible();
});
