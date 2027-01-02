import { type BrowserContext, expect, test } from '@playwright/test';
import { closePeople, expectPokSeat, gamesTab, onboard, person } from './helpers';

const portrait = { width: 320, height: 568 };
const landscape = { width: 568, height: 320 };
const wide = { width: 844, height: 390 };

test.use({ isMobile: true, hasTouch: true, viewport: portrait });
test.afterEach(closePeople);

async function openGames(context: BrowserContext, errors: string[]) {
  const page = await person(context, errors);
  await page.goto('/');
  await onboard(page, 'ต้น');
  await page.getByLabel('ชื่อบ้าน').fill('บ้านเกมมือถือ');
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).tap();
  await page.getByRole('button', { name: 'สร้างบ้าน' }).tap();
  await page.getByRole('button', { name: /เมนูบ้าน/ }).tap();
  await gamesTab(page);
  return page;
}

test('both seats and the playable chess grid fit after rotating a small phone mid-turn', async ({ context }) => {
  const errors: string[] = [];
  const page = await openGames(context, errors);
  await page.locator('[data-room="checkers"]').getByRole('button', { name: 'เข้าวง', exact: true }).tap();
  await page.getByRole('button', { name: 'เล่นหมากรุกสากล' }).tap();
  const table = page.getByRole('region', { name: 'วงหมากรุกสากล' });
  await table.getByRole('button', { name: 'นั่งตรงนี้' }).first().tap();
  await table.getByRole('button', { name: 'มือใหม่' }).tap();
  await table.getByRole('button', { name: 'เริ่มเล่น' }).tap();
  await expect(table.locator('.ch-status')).toContainText('ตาคุณ');
  for (const size of [portrait, wide, landscape]) {
    await page.setViewportSize(size);
    for (const name of ['.bk-top', '.bk-bot', '.bk-mat', '.t-back', '.bk-foot']) {
      await expect(table.locator(name)).toBeInViewport({ ratio: 0.99 });
    }
    await expect.poll(async () => (await table.locator('.bk-grid').boundingBox())!.width).toBeGreaterThan(144);
  }
  await table.locator('.ch-sq[data-n="e2"]').tap();
  await page.setViewportSize(portrait);
  await table.locator('.ch-sq[data-n="e4"]').tap();
  await expect(table.locator('.ch-sq[data-n="e4"]')).toHaveAttribute('data-p', 'P');
  expect(errors).toEqual([]);
});

test('the Dummy draw pile and hand remain usable in both phone orientations', async ({ context }) => {
  const errors: string[] = [];
  const page = await openGames(context, errors);
  await page.locator('article.wong', { hasText: 'ดัมมี่' }).getByRole('button', { name: 'เข้าวง' }).tap();
  const table = page.getByRole('region', { name: 'วงดัมมี่' });
  await table.getByRole('button', { name: 'นั่งที่นี่' }).first().tap();
  await table.getByRole('button', { name: 'เติมบอท' }).first().tap();
  await table.getByRole('button', { name: 'บอทเซียน' }).tap();
  await table.getByRole('button', { name: 'เริ่มเกม', exact: true }).tap();
  const draw = table.getByRole('button', { name: 'จั่ว', exact: true });
  const cards = table.getByRole('group', { name: 'ไพ่ในมือ' }).getByRole('button');
  await expect(cards).toHaveCount(11);
  for (const size of [portrait, wide, landscape]) {
    await page.setViewportSize(size);
    await expect(draw).toBeInViewport({ ratio: 0.99 });
    await expect(cards.first()).toBeInViewport({ ratio: 0.95 });
    await expect(cards.last()).toBeInViewport({ ratio: 0.95 });
    await draw.tap({ trial: true });
  }
  await draw.tap();
  await expect(cards).toHaveCount(12);
  await page.setViewportSize(portrait);
  await cards.last().tap();
  await expect(table.getByRole('button', { name: /^ทิ้ง / })).toBeVisible();
  expect(errors).toEqual([]);
});

test('every Pok Deng seat can be reached on a short phone', async ({ context }) => {
  const errors: string[] = [];
  const page = await openGames(context, errors);
  await page.locator('article.wong', { hasText: 'ป๊อกเด้ง' }).getByRole('button', { name: 'เข้าวง' }).tap();
  const table = page.getByRole('region', { name: 'วงป๊อกเด้ง' });
  const seats = table.getByRole('button', { name: 'นั่งที่นี่' });
  await expect(seats.first()).toBeVisible();
  for (const size of [portrait, landscape]) {
    await page.setViewportSize(size);
    // ten seats do not all fit a phone this short: the mat scrolls, and every one can be brought into view
    for (const seat of await seats.all()) {
      await seat.scrollIntoViewIfNeeded();
      await expect(seat).toBeInViewport({ ratio: 0.99 });
    }
  }
  await seats.last().tap();
  await expectPokSeat(table);
  await table.getByRole('button', { name: 'เติมบอท' }).first().tap();
  await page.setViewportSize(portrait);
  await table.getByRole('button', { name: 'เซียน' }).tap();
  await expect(table.getByRole('button', { name: 'เริ่มแจกไพ่' })).toBeEnabled();
  expect(errors).toEqual([]);
});
