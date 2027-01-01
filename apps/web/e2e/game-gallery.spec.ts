import { type BrowserContext, expect, test } from '@playwright/test';
import { closePeople, gamesTab, onboard, person } from './helpers';

test.use({ viewport: { width: 1280, height: 800 } });
test.afterEach(closePeople);

async function newOwner(context: BrowserContext, errors: string[]) {
  const page = await person(context, errors);
  await page.goto('/');
  await onboard(page, 'ต้น');
  await page.getByLabel('ชื่อบ้าน').fill('บ้านรวมเกม');
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await page.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(page.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  return page;
}

test('the illustrated game gallery filters by players, restores keyboard focus and opens a new table', async ({
  context,
}) => {
  const errors: string[] = [];
  const page = await newOwner(context, errors);
  const launcher = page.getByRole('button', { name: 'เล่น', exact: true });
  await launcher.press('Enter');
  const gallery = page.getByRole('dialog', { name: 'วงเกม', exact: true });
  const cards = gallery.locator('article.gallery-card');
  await expect(cards).toHaveCount(10);
  await expect(cards.filter({ has: page.locator('.gallery-cover svg') })).toHaveCount(10);
  await expect(cards.filter({ has: page.locator('.gallery-tagline', { hasText: /\S/ }) })).toHaveCount(10);
  await expect(cards.filter({ has: page.getByRole('button') })).toHaveCount(10);
  await expect(cards.first().getByRole('heading')).toHaveText('วงป๊อกเด้ง');
  await expect(cards.nth(1).getByRole('heading')).toHaveText('วงดัมมี่');

  await gallery.getByRole('button', { name: 'มีคนเล่น', exact: true }).click();
  await expect(cards).toHaveCount(0);
  await expect(gallery.getByRole('status')).toContainText('ยังไม่มีใครนั่งเล่นในวง');
  await gallery.getByRole('button', { name: 'วงว่าง', exact: true }).click();
  await expect(gallery.locator('article.wong[data-game="pokdeng"]')).toBeVisible();
  await expect(gallery.locator('article.wong[data-game="dummy"]')).toBeVisible();
  await expect(gallery.locator('article.gallery-card:not(.wong)')).toHaveCount(0);
  await gallery.getByRole('button', { name: 'ทั้งหมด', exact: true }).click();
  await expect(cards).toHaveCount(10);
  await page.keyboard.press('Escape');
  await expect(gallery).toBeHidden();
  await expect(launcher).toBeFocused();
  await expect(page.locator('.chat')).toBeHidden();

  await gamesTab(page);
  await gallery.getByRole('button', { name: 'เปิดวงตอไม้กลางป่า', exact: true }).click();
  await expect(gallery).toBeHidden();
  await expect(page.getByRole('region', { name: 'ตอไม้กลางป่า' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('ตั้งวงใหม่ opens another table of the game every time, until the game is full', async ({ context }) => {
  const errors: string[] = [];
  const page = await newOwner(context, errors);
  const gallery = page.getByRole('dialog', { name: 'วงเกม', exact: true });
  const fresh = page.getByRole('dialog', { name: 'ตั้งวงใหม่', exact: true });
  const pick = async () => {
    await gamesTab(page);
    await gallery.getByRole('button', { name: 'ตั้งวงใหม่' }).click();
    await fresh.getByRole('button', { name: 'ตั้งวงดัมมี่ใหม่' }).click();
  };
  // a new house has one dummy table, and dummy runs two
  await pick();
  const table = page.getByRole('region', { name: 'วงดัมมี่' });
  await expect(table).toBeVisible();
  await table.getByRole('button', { name: 'กลับเข้าบ้าน' }).click();
  await pick();
  await expect(page.getByText('วงดัมมี่เต็มแล้ว (2 วง) เลือกเข้าวงจากรายการ')).toBeVisible();
  await expect(gallery.locator('article.wong[data-game="dummy"]')).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('game cards reflow without horizontal scrolling and launch draw & guess on a short screen', async ({
  context,
}) => {
  const errors: string[] = [];
  const page = await newOwner(context, errors);
  const gallery = await gamesTab(page);
  await expect(gallery.locator('article.gallery-card')).toHaveCount(10);
  for (const [width, height, columns] of [
    [1280, 800, 4],
    [900, 800, 3],
    [600, 800, 2],
    [390, 844, 1],
    [320, 568, 1],
    [568, 320, 2],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(
        () =>
          gallery.evaluate((dialog) => {
            const cards = Array.from(dialog.querySelectorAll('article.gallery-card'));
            const bounds = dialog.getBoundingClientRect();
            const scroller = dialog.querySelector('.gallery-scroll')!;
            const rects = cards.map((card) => card.getBoundingClientRect());
            return {
              columns: new Set(rects.map((r) => Math.round(r.left))).size,
              fits:
                bounds.left >= -1 &&
                bounds.right <= innerWidth + 1 &&
                dialog.scrollWidth <= dialog.clientWidth + 1 &&
                scroller.scrollWidth <= scroller.clientWidth + 1 &&
                rects.every((r) => r.left >= bounds.left - 1 && r.right <= bounds.right + 1) &&
                cards.every((card) => card.scrollWidth <= card.clientWidth + 1),
            };
          }),
        { message: `Game cards at ${width}×${height}` },
      )
      .toEqual({ columns, fits: true });
  }
  await expect(gallery.getByRole('button', { name: 'ปิด', exact: true })).toBeInViewport();
  await gallery.locator('article[data-game="drawguess"]').getByRole('button', { name: 'เล่นวาดทายคำ' }).click();
  await expect(gallery).toBeHidden();
  // the game opens straight into the circle: joined already, no board or tab in between
  const board = page.getByRole('dialog', { name: 'วาดทายคำ', exact: true });
  await expect(board.getByRole('button', { name: 'ออกจากวง' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(board).toBeHidden();
  // now someone plays: the count stands beside the section's name, and the switch stays one row of equal tabs
  await page.setViewportSize({ width: 1280, height: 800 });
  const sections = (await gamesTab(page)).getByRole('tablist', { name: 'เล่น' }).getByRole('tab');
  await expect(sections.first()).toHaveText(/1$/);
  const tops = await sections.evaluateAll((all) =>
    all.map((tab) => {
      const { top, height } = tab.getBoundingClientRect();
      return `${Math.round(top)} ${Math.round(height)}`;
    }),
  );
  expect(new Set(tops).size, tops.join(', ')).toBe(1);
  expect(errors).toEqual([]);
});

test('identically named tables keep distinct join buttons as the house list updates', async ({ context }) => {
  const errors: string[] = [];
  const page = await newOwner(context, errors);
  const gallery = await gamesTab(page);
  for (let i = 0; i < 2; i++) {
    const status = await page.evaluate(async () => {
      const id = location.pathname.split('/')[2];
      const response = await fetch(`/api/houses/${id}/tables`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ game: 'hos', name: 'วงหมากฮอส' }),
      });
      return response.status;
    });
    expect(status).toBe(201);
  }
  await expect(gallery.getByRole('button', { name: 'เข้าวงหมากฮอส · วงที่ 1', exact: true })).toHaveCount(1);
  await gallery.getByRole('button', { name: 'เข้าวงหมากฮอส · วงที่ 2', exact: true }).click();
  await expect(gallery).toBeHidden();
  await expect(page.getByRole('region', { name: 'วงหมากฮอส' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('วิธีเล่น opens from a card before entering, and from inside the table', async ({ context }) => {
  const errors: string[] = [];
  const page = await newOwner(context, errors);
  const gallery = await gamesTab(page);
  const how = page.getByRole('dialog', { name: 'วิธีเล่นดัมมี่' });
  const card = gallery.locator('article.wong[data-game="dummy"]');
  await card.getByRole('button', { name: 'วิธีเล่น', exact: true }).click();
  await expect(how).toContainText('น็อค');
  await how.getByRole('button', { name: 'ปิด', exact: true }).click();
  await card.getByRole('button', { name: /^เข้า/ }).click();
  const table = page.getByRole('region', { name: 'วงดัมมี่' });
  await table.getByRole('button', { name: 'วิธีเล่น' }).click();
  await expect(how).toContainText('น็อค');
  await how.getByRole('button', { name: 'ปิด', exact: true }).click();
  await expect(how).toBeHidden();
  await expect(table).toBeVisible();
  expect(errors).toEqual([]);
});

test('a card closes its table with two presses, and says why when it may not', async ({ context }) => {
  const errors: string[] = [];
  const page = await newOwner(context, errors);
  const gallery = await gamesTab(page);
  // the dummy table of a new house has furniture at it, which has to go first
  const dummy = gallery.locator('article.wong[data-game="dummy"]');
  await dummy.getByRole('button', { name: 'ปิดวง วงดัมมี่' }).click();
  await dummy.getByRole('button', { name: 'กดอีกครั้งเพื่อปิดวง' }).click();
  await expect(page.getByText('วงนี้มีโต๊ะวางอยู่ ลบโต๊ะในบ้านก่อนจึงจะปิดวงได้')).toBeVisible();
  await expect(dummy).toHaveCount(1);
  // a table opened without furniture closes
  await gallery.getByRole('button', { name: 'ตั้งวงใหม่' }).click();
  await page.getByRole('dialog', { name: 'ตั้งวงใหม่' }).getByRole('button', { name: 'ตั้งวงดัมมี่ใหม่' }).click();
  await page.getByRole('region', { name: 'วงดัมมี่' }).getByRole('button', { name: 'กลับเข้าบ้าน' }).click();
  await gamesTab(page);
  const cards = gallery.locator('article.wong[data-game="dummy"]');
  await expect(cards).toHaveCount(2);
  const second = cards.filter({ hasText: 'วงดัมมี่ 2' });
  await second.getByRole('button', { name: /^ปิดวง / }).click();
  await second.getByRole('button', { name: 'กดอีกครั้งเพื่อปิดวง' }).click();
  await expect(cards).toHaveCount(1);
  expect(errors).toEqual([]);
});
