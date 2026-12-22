import { type Browser, type BrowserContext, devices, expect, type Locator, type Page, test } from '@playwright/test';
import { closePeople, DEFAULT_MAP, gamesTab, onboard, person, pickRoomItem } from './helpers';

test.afterEach(closePeople);

/** Android Chrome in the chrome project, iPhone Safari in the webkit project. */
const phone = (browser: Browser) => ({
  ...devices[browser.browserType().name() === 'webkit' ? 'iPhone 15' : 'Pixel 7'],
  locale: 'th-TH',
  permissions: ['microphone', 'camera'],
});

const noSideScroll = (p: Page) =>
  p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1).then((ok) => expect(ok).toBe(true));

async function box(l: Locator) {
  const b = await l.boundingBox();
  if (!b) throw new Error('not visible');
  return b;
}
const overlaps = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

async function phoneHouse(browser: Browser, errors: string[]) {
  const ctx: BrowserContext = await browser.newContext(phone(browser));
  const p = await person(ctx, errors);
  await p.goto('/');
  await noSideScroll(p);
  await onboard(p, 'ต้น');
  await noSideScroll(p);
  await p.getByLabel('ชื่อบ้าน').fill('บ้านมือถือ');
  await p.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(p.locator('.loc b')).toHaveText(DEFAULT_MAP === 'v2' ? 'ทางเดิน' : 'ลานหน้าบ้าน');
  return p;
}

test('first visit asks only for a name, and the page scrolls on a short screen', async ({ browser }) => {
  const errors: string[] = [];
  const ctx = await browser.newContext({ ...phone(browser), viewport: { width: 390, height: 520 } });
  const p = await person(ctx, errors);
  await p.goto('/');
  await expect(p.getByLabel('ชื่อที่เพื่อนเรียก')).toBeVisible();
  // the look is random; the detailed options wait behind "แต่งเอง"
  await expect(p.getByRole('group', { name: 'สีผิว' })).toHaveCount(0);
  await p.getByRole('button', { name: 'แต่งเอง' }).click();
  await expect(p.getByRole('group', { name: 'สีผิว' })).toBeVisible();
  // the page itself scrolls (html and body never do), by wheel and by touch-style scrolling
  const page = p.locator('.onboard');
  expect(await page.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  expect(await page.evaluate((el) => getComputedStyle(el).overflowY)).toBe('auto');
  if (browser.browserType().name() === 'webkit') {
    // Playwright has no wheel or swipe on mobile WebKit; a scrollable box is what touch scrolling needs
    await page.evaluate((el) => el.scrollBy(0, 2000));
  } else {
    await p.mouse.move(195, 300);
    await p.mouse.wheel(0, 2000);
  }
  await expect.poll(() => page.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await expect(p.getByRole('button', { name: /^เข้าบ้าน$/ })).toBeInViewport();
  await noSideScroll(p);
  await p.getByLabel('ชื่อที่เพื่อนเรียก').fill('ต้น');
  await p.getByRole('button', { name: /^เข้าบ้าน$/ }).click();
  await expect(p.getByRole('heading', { name: 'สร้างบ้านใหม่' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('the house works on a phone: drawer menu, joystick, dock and chat', async ({ browser }) => {
  const errors: string[] = [];
  const p = await phoneHouse(browser, errors);
  await noSideScroll(p);
  const vw = p.viewportSize()!.width;

  // the dock fits on screen and every control has a name
  const dock = await box(p.getByRole('toolbar', { name: 'แถบควบคุม' }));
  expect(dock.x).toBeGreaterThanOrEqual(0);
  expect(dock.x + dock.width).toBeLessThanOrEqual(vw);
  for (const name of ['ไมค์', 'กล้อง', 'แชท', 'อื่น ๆ', 'คอลรวมทั้งบ้าน'])
    await expect(p.getByRole('button', { name, exact: true })).toBeVisible();

  // the joystick walks the avatar out of the yard and under the house
  const joy = await box(p.locator('.joy'));
  const cx = joy.x + joy.width / 2;
  const cy = joy.y + joy.height / 2;
  await p.mouse.move(cx, cy);
  await p.mouse.down();
  // the yard of an old house lies below the house; a new house starts in the corridor above it, so it walks down and in at the entrance
  await p.mouse.move(DEFAULT_MAP === 'v2' ? cx + 25 : cx, DEFAULT_MAP === 'v2' ? cy + 55 : cy - 60, { steps: 4 });
  await expect(p.locator('.loc b')).not.toHaveText(DEFAULT_MAP === 'v2' ? 'ทางเดิน' : 'ลานหน้าบ้าน', {
    timeout: DEFAULT_MAP === 'v2' ? 20_000 : 6000,
  });
  await p.mouse.up();

  // the drawer replaces the desktop rail and side panel
  await p.getByRole('button', { name: /เมนูบ้าน/ }).click();
  const side = p.getByRole('complementary', { name: 'คนและวงในบ้าน' });
  await expect(side.getByRole('heading', { name: 'ห้อง', exact: true })).toBeInViewport();
  await side.getByRole('navigation').getByRole('button', { name: 'บอร์ด' }).click();
  await expect(p.getByRole('dialog', { name: 'บอร์ดใต้ถุน' })).toBeVisible();
  await p.keyboard.press('Escape');
  await expect(side.getByText('วงในบ้าน')).not.toBeInViewport();

  await p.getByRole('button', { name: 'แชท', exact: true }).click();
  // a phone shows the list first; tapping a room opens it full width
  await p
    .locator('.chat')
    .getByRole('button', { name: /ห้องรวม/ })
    .click();
  await p.getByLabel('ข้อความ').fill('เล่นจากมือถือ');
  await p.getByRole('button', { name: 'ส่ง' }).click();
  await expect(p.locator('.chat').getByText('เล่นจากมือถือ')).toBeInViewport();
  expect(errors).toEqual([]);
});

test('card tables fit a phone: Pok Deng hands never overlap, Dummy hand stays on screen', async ({ browser }) => {
  const errors: string[] = [];
  const p = await phoneHouse(browser, errors);

  await p.getByRole('button', { name: /เมนูบ้าน/ }).click();
  const gallery = await gamesTab(p);
  await gallery.getByRole('button', { name: 'ปิด', exact: true }).tap();
  await expect(gallery).toBeHidden();
  await expect(p.getByRole('navigation', { name: 'เมนูบ้าน (มือถือ)' })).toBeVisible();
  await gamesTab(p);
  await p.locator('article.wong', { hasText: 'ป๊อกเด้ง' }).getByRole('button', { name: 'เข้าวง' }).click();
  await p.getByRole('button', { name: /นั่งลงเล่น/ }).click();
  await expect(p.locator('.seat.me')).toBeVisible();
  await p.getByRole('button', { name: 'เติมบอท' }).first().click();
  await p.getByRole('button', { name: 'เซียน' }).click();
  await p.getByRole('button', { name: 'เริ่มแจกไพ่' }).click();
  const next = p.getByRole('button', { name: 'แจกตาต่อไป' });
  for (let i = 0; i < 60 && !(await next.isVisible()); i++) {
    const stand = p.getByRole('button', { name: 'ไม่จั่ว' });
    if (await stand.isVisible()) await stand.click();
    await p.waitForTimeout(400);
  }
  await expect(next).toBeVisible();
  const mine = await box(p.locator('.seat.me .hand'));
  for (const other of await p.locator('.seat:not(.me) .hand').all()) {
    if (!(await other.locator('.card').count())) continue;
    expect(overlaps(mine, await box(other))).toBe(false);
  }
  await noSideScroll(p);
  await p.getByRole('button', { name: 'ลุกจากวง' }).click();

  await p.getByRole('button', { name: /เมนูบ้าน/ }).click();
  await gamesTab(p);
  await p.locator('article.wong', { hasText: 'ดัมมี่' }).getByRole('button', { name: 'เข้าวง' }).click();
  const t = p.getByRole('region', { name: 'วงดัมมี่' });
  await t.getByRole('button', { name: 'นั่งที่นี่' }).first().click();
  await t.getByRole('button', { name: 'เติมบอท' }).first().click();
  await t.getByRole('button', { name: 'บอทเซียน' }).click();
  await t.getByRole('button', { name: 'เริ่มเกม' }).click();
  const cards = t.getByRole('group', { name: 'ไพ่ในมือ' }).getByRole('button');
  await expect(cards).toHaveCount(11);
  for (const c of await cards.all()) await expect(c).toBeInViewport();
  await noSideScroll(p);
  expect(errors).toEqual([]);
});

test('the meeting room fits a phone: stage, standup panel and controls', async ({ browser }) => {
  const errors: string[] = [];
  const p = await phoneHouse(browser, errors);
  const vw = p.viewportSize()!.width;
  const vh = p.viewportSize()!.height;

  // in from the drawer's room card
  await p.getByRole('button', { name: /เมนูบ้าน/ }).click();
  await pickRoomItem(p.locator('.meetcard'), 'ประชุมออนไลน์');
  const room = p.getByRole('region', { name: 'ห้องประชุม', exact: true });
  await expect(room).toBeVisible();
  await noSideScroll(p);

  // the bar fits and its main controls stay on screen
  for (const name of ['ไมค์', 'กล้อง', 'ยกมือ', 'ออกจากห้อง']) {
    const b = await box(room.getByRole('button', { name, exact: true }));
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(vw + 1);
    expect(b.y + b.height).toBeLessThanOrEqual(vh + 1);
  }
  // the stage and the standup panel share the screen; the panel scrolls
  const stage = await box(room.locator('.meet-main'));
  const side = await box(room.locator('.meet-side'));
  expect(overlaps(stage, side)).toBe(false);
  const start = room.getByRole('button', { name: /เริ่ม Daily standup/ });
  await start.scrollIntoViewIfNeeded();
  await expect(start).toBeInViewport();
  await start.click();
  await expect(room.locator('.su-now')).toContainText('ต้น (คุณ)');
  await room.getByRole('button', { name: 'จบสแตนด์อัป' }).click();
  await expect(room.locator('.su-sum').first()).toBeVisible();

  // sitting in the room on a phone: the panel stays on screen and leaves room for the map
  await room.getByRole('button', { name: 'ในห้อง', exact: true }).click();
  const hud = p.getByRole('region', { name: 'ห้องประชุม (ในห้อง)' });
  const h = await box(hud);
  expect(h.x).toBeGreaterThanOrEqual(0);
  expect(h.x + h.width).toBeLessThanOrEqual(vw + 1);
  expect(h.y + h.height).toBeLessThan(vh);
  await noSideScroll(p);
  await hud.getByRole('button', { name: 'ออนไลน์', exact: true }).click();

  await room.getByRole('button', { name: 'ออกจากห้อง' }).click();
  await expect(room).toHaveCount(0);
  await expect(p.locator('.loc b')).not.toHaveText('ห้องประชุม');
  expect(errors).toEqual([]);
});
