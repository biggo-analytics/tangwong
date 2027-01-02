import { expect, test } from '@playwright/test';
import { closePeople, onboard, person, pickRoomItem } from './helpers';

const portrait = { width: 320, height: 568 };
const landscape = { width: 568, height: 320 };

test.use({ isMobile: true, hasTouch: true, viewport: portrait });
test.afterEach(closePeople);

test('meeting controls, board and chat stay usable when a small phone rotates mid-call', async ({ context }) => {
  const errors: string[] = [];
  const page = await person(context, errors);
  await page.goto('/');
  await onboard(page, 'ต้น');
  await page.getByLabel('ชื่อบ้าน').fill('บ้านประชุม');
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).tap();
  await page.getByRole('button', { name: 'สร้างบ้าน' }).tap();
  await page.getByRole('button', { name: /เมนูบ้าน/ }).tap();
  await pickRoomItem(page.locator('.meetcard'), 'ประชุมออนไลน์');

  const room = page.getByRole('region', { name: 'ห้องประชุม', exact: true });
  await room.getByRole('tab', { name: 'ไวท์บอร์ด' }).tap();
  await room.getByRole('tab', { name: /แชท/ }).tap();
  const input = room.getByLabel('ข้อความถึงทุกคนในห้อง');
  for (const size of [portrait, landscape, { width: 844, height: 390 }]) {
    await page.setViewportSize(size);
    await expect(room.locator('.meet-board canvas')).toBeInViewport({ ratio: 0.99 });
    await expect(input).toBeInViewport({ ratio: 0.99 });
    for (const name of ['ไมค์', 'ออกจากห้อง']) {
      const control = room.getByRole('button', { name, exact: true });
      await expect(control).toBeInViewport({ ratio: 0.99 });
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    }
    await room.getByRole('button', { name: 'ส่งความรู้สึก' }).tap();
    await expect(room.locator('.meet-emoji')).toBeInViewport({ ratio: 0.99 });
    await room.locator('.meet-emoji button').last().tap();
  }

  // A phone keyboard can leave less height than the two stacked panes need.
  await page.setViewportSize(portrait);
  await input.tap();
  await page.setViewportSize({ width: 320, height: 305 });
  await expect(input).toBeInViewport({ ratio: 0.99 });
  await input.fill('เห็นไวท์บอร์ดแล้ว');
  await input.press('Enter');
  await page.setViewportSize(landscape);
  await expect(room.locator('.mchat-list')).toContainText('เห็นไวท์บอร์ดแล้ว');

  await room.getByRole('button', { name: 'ในห้อง', exact: true }).tap();
  const hud = page.getByRole('region', { name: 'ห้องประชุม (ในห้อง)' });
  await hud.getByRole('button', { name: 'กางแผงห้องประชุม' }).tap();
  await expect(hud.getByLabel('ข้อความถึงทุกคนในห้อง')).toBeInViewport({ ratio: 0.99 });
  await expect(hud.getByRole('button', { name: 'คู่มือเรื่องนี้' })).toBeInViewport({ ratio: 0.99 });
  await hud.getByRole('button', { name: 'ออก', exact: true }).tap();
  await expect(hud).toHaveCount(0);
  expect(errors).toEqual([]);
});
