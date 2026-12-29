import { expect, type Page, test } from '@playwright/test';
import { closePeople, houseTool, onboard, person } from './helpers';

const portrait = { width: 320, height: 568 };
const landscape = { width: 568, height: 320 };

test.use({ isMobile: true, hasTouch: true, deviceScaleFactor: 1, viewport: portrait });
test.afterEach(closePeople);

async function enter(page: Page) {
  await page.goto('/');
  await onboard(page, 'ต้นทดสอบ');
  await page.getByLabel('ชื่อบ้าน').fill('บ้านทดสอบหลายขนาดหน้าจอ');
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).tap();
  await page.getByRole('button', { name: 'สร้างบ้าน' }).tap();
  await expect(page.locator('.loc b')).toBeVisible();
}

test('primary controls fit the map and have reachable touch targets from phone to desktop', async ({ context }) => {
  const errors: string[] = [];
  const page = await person(context, errors);
  await enter(page);
  const dock = page.getByRole('toolbar', { name: 'แถบควบคุม' });
  const sizes = [
    [320, 568],
    [360, 640],
    [390, 844],
    [568, 320],
    [844, 390],
    [768, 1024],
    // The rail and side panel take space from the map at widths above 900.
    [912, 720],
    [1024, 768],
    [1280, 720],
    [1360, 820],
  ] as const;
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await expect(dock).toBeInViewport({ ratio: 1 });
    const issues = await dock.evaluate((el) => {
      const problems: string[] = [];
      const world = el.closest('.world')!;
      const map = world.getBoundingClientRect();
      const bar = el.getBoundingClientRect();
      if (el.scrollWidth > el.clientWidth || bar.left < map.left || bar.right > map.right)
        problems.push('dock overflow');
      if (map.bottom > innerHeight || document.documentElement.scrollWidth > innerWidth) problems.push('page overflow');
      const controls = Array.from(el.querySelectorAll<HTMLButtonElement>('button.dk')).filter((b) => b.offsetWidth);
      for (const name of ['สถานะ', 'ไมค์', 'กล้อง', 'ตั้งวง', 'คอลรวมทั้งบ้าน', 'แชท', 'อื่น ๆ']) {
        if (!controls.some((b) => b.ariaLabel?.startsWith(name))) problems.push(name);
      }
      for (const button of controls) {
        const r = button.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (r.width < 40 || r.height < 40 || !button.contains(hit)) problems.push(`unreachable ${button.ariaLabel}`);
      }
      const location = world.querySelector('.loc')!.getBoundingClientRect();
      const tools = world.querySelector('.topr')!.getBoundingClientRect();
      if (location.right > tools.left && location.bottom > tools.top) problems.push('overlapping map controls');
      return problems;
    });
    expect(issues, `${width}×${height}`).toEqual([]);
  }
  expect(errors).toEqual([]);
});

test('the drawer, popovers and status editor remain usable through rotation, safe insets and keyboard changes', async ({
  context,
}) => {
  const errors: string[] = [];
  const page = await person(context, errors);
  await enter(page);
  await page.setViewportSize(landscape);
  await page.getByRole('button', { name: /เมนูบ้าน/ }).tap();
  const drawer = page.locator('.side.open');
  await expect(drawer).toBeInViewport({ ratio: 0.99 });
  await drawer.getByRole('button', { name: 'ตั้งค่าเสียง' }).tap();
  const voice = page.getByRole('dialog', { name: 'ตั้งค่าเสียงและกล้อง' });
  await expect(voice).toBeInViewport({ ratio: 0.99 });
  await expect(drawer).toHaveCount(0);
  await voice.getByRole('button', { name: 'ปิด', exact: true }).tap();
  await page.getByRole('button', { name: 'อื่น ๆ', exact: true }).tap();
  const pop = page.locator('.world > .pop');
  await expect(pop).toBeInViewport({ ratio: 1 });
  await page.setViewportSize(portrait);
  await expect(pop).toBeInViewport({ ratio: 1 });
  await pop.getByRole('button', { name: 'ความรู้สึก' }).tap();
  await expect(pop.locator('.pose-row')).toBeInViewport({ ratio: 1 });
  await pop.locator('[data-pose="phone"]').tap();
  await expect(pop).toHaveCount(0);

  await page.addStyleTag({ content: ':root { --safe-top: 24px; --safe-bottom: 18px; }' });
  await expect(page.locator('.world')).toHaveCSS('height', '526px');
  await page.getByRole('button', { name: /^สถานะ/ }).tap();
  const label = page.getByLabel('กำลังทำอะไรอยู่');
  await label.fill('ทำงาน');
  // A browser that pans the visual viewport over a keyboard without changing the layout viewport.
  await page.evaluate(() => {
    const view = window.visualViewport!;
    Object.defineProperties(view, {
      height: { configurable: true, value: 280 },
      offsetTop: { configurable: true, value: 80 },
    });
    view.dispatchEvent(new Event('resize'));
  });
  await expect(page.locator('.world')).toHaveCSS('height', '238px');
  await label.scrollIntoViewIfNeeded();
  const input = (await label.boundingBox())!;
  expect(input.y).toBeGreaterThanOrEqual(104);
  expect(input.y + input.height).toBeLessThanOrEqual(342);
  await expect(label).toHaveCSS('font-size', '16px');
  await pop.getByRole('button', { name: 'ตั้ง', exact: true }).tap();
  await expect(pop).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('house call keeps a single video in view and exposes named controls without screen capture', async ({
  context,
}) => {
  const errors: string[] = [];
  await context.addInitScript(() => {
    // WebKit can replace navigator.mediaDevices. The simulated capability must survive that change.
    if (typeof MediaDevices !== 'undefined')
      Object.defineProperty(MediaDevices.prototype, 'getDisplayMedia', { value: undefined });
  });
  const page = await person(context, errors);
  await enter(page);
  expect(await page.evaluate(() => typeof navigator.mediaDevices?.getDisplayMedia)).toBe('undefined');
  await page.getByRole('button', { name: 'คอลรวมทั้งบ้าน' }).tap();
  const call = page.getByRole('region', { name: 'คอลทั้งบ้าน' });
  await expect(call.getByRole('button', { name: 'แชร์จอ' })).toHaveCount(0);
  for (const size of [portrait, landscape, { width: 844, height: 390 }]) {
    await page.setViewportSize(size);
    await expect(call.locator('.vt')).toBeInViewport({ ratio: 0.99 });
    for (const name of ['ไมค์', 'กล้อง', 'ออกจากคอล']) {
      const button = call.getByRole('button', { name, exact: true });
      await expect(button).toBeInViewport({ ratio: 1 });
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
  }
  await call.getByRole('button', { name: 'ออกจากคอล' }).tap();
  await expect(call).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('furniture and room tools keep a scrollable catalog and leave the map center free', async ({ context }) => {
  const errors: string[] = [];
  const page = await person(context, errors);
  await enter(page);
  const view = page.getByRole('combobox', { name: 'มุมมองบ้าน' });
  for (const [tool, list] of [
    ['แต่งบ้าน', '.decor-grid'],
    ['สร้างห้อง', '.build-list'],
  ] as const) {
    await page.getByRole('button', { name: /เมนูบ้าน/ }).tap();
    await houseTool(page, tool);
    const panel = page.getByRole('complementary', { name: tool });
    // the furniture catalog opens on its grid of categories on a phone: go into "all" first
    if (tool === 'แต่งบ้าน') await panel.locator('.dct').first().tap();
    await expect(panel.locator(list).getByRole('button').first()).toBeVisible();
    await expect(view).toBeHidden();
    await expect(page.locator('.loc')).toHaveCSS('pointer-events', 'none');
    for (const size of [portrait, landscape]) {
      await page.setViewportSize(size);
      await expect(panel).toBeInViewport({ ratio: 1 });
      await expect(panel.locator(list)).toBeInViewport({ ratio: 0.75 });
      const bounds = (await panel.boundingBox())!;
      expect(bounds.x > size.width / 2 || bounds.y > size.height / 2).toBe(true);
      expect((await panel.locator(list).boundingBox())!.height).toBeGreaterThan(100);
    }
    await panel.getByRole('button', { name: 'เสร็จ' }).tap();
    await expect(panel).toHaveCount(0);
    await expect(view).toBeVisible();
  }
  expect(errors).toEqual([]);
});
