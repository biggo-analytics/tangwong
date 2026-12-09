import { expect, type Locator, type Page, test } from '@playwright/test';
import { closePeople, onboard, openRoomMenu, person, pickRoomItem, twoInHouse } from './helpers';

test.afterEach(closePeople);

const connected = (p: Page) =>
  p.waitForFunction(
    () => (window as unknown as { __pcs: RTCPeerConnection[] }).__pcs.some((pc) => pc.connectionState === 'connected'),
    null,
    { timeout: 20_000 },
  );

/** Hold a key until a locator shows up (or a time limit passes), then let go: robust however slowly the browser walks. */
async function walkUntil(page: Page, key: string, until: Locator, ms = 20_000) {
  await page.keyboard.down(key);
  try {
    await expect(until).toBeVisible({ timeout: ms });
  } finally {
    await page.keyboard.up(key);
  }
}

test('lock the meeting room: people outside knock, someone inside lets them in, and it opens when everyone leaves', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านห้องประชุมล็อก');
  // a third person joins the same way B did
  const c = await person(await browser.newContext(), errors);
  const invite = await a.evaluate(async () => {
    const id = location.pathname.split('/')[2];
    const r = await fetch(`/api/houses/${id}/invite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    return ((await r.json()) as { url: string }).url;
  });
  await c.goto(invite);
  await onboard(c, 'มะลิ');
  await expect(c.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  const cvC = c.locator('#wc');

  // A and B hold an online meeting; B locks the room from its header
  await a.getByRole('button', { name: 'ประชุม', exact: true }).click();
  await pickRoomItem(b.locator('.meetcard'), 'ประชุมออนไลน์');
  const roomA = a.getByRole('region', { name: 'ห้องประชุม', exact: true });
  const roomB = b.getByRole('region', { name: 'ห้องประชุม', exact: true });
  await expect(roomA).toContainText('2 คนในห้อง');
  await Promise.all([connected(a), connected(b)]);
  const lockB = roomB.getByRole('button', { name: 'ล็อกห้อง' });
  await expect(lockB).toHaveAttribute('aria-pressed', 'false');
  await lockB.click();
  await expect(lockB).toHaveAttribute('aria-pressed', 'true');
  await expect(roomA.getByRole('button', { name: 'ล็อกห้อง' })).toHaveAttribute('aria-pressed', 'true');
  await expect(roomA.locator('.call-head .ttl')).toContainText('ล็อกอยู่');

  // everyone sees it: the card in C's side panel and the door on C's map
  const cardC = c.locator('.meetcard');
  await expect(cardC.locator('.mc-lock')).toContainText('ล็อกอยู่');
  await expect(cvC).toHaveAttribute('data-meetlock', '1');
  await openRoomMenu(cardC);
  await expect(cardC.getByRole('menuitem', { name: 'ประชุมออนไลน์' })).toHaveCount(0);
  // the people inside keep talking: the room's chat still goes round
  await roomA.getByRole('button', { name: /^แชทห้องประชุม/ }).click();
  await roomA.getByLabel('ข้อความถึงทุกคนในห้อง').fill('ล็อกไว้ก่อนนะ');
  await roomA.getByRole('button', { name: 'ส่ง', exact: true }).click();
  await roomB.getByRole('tab', { name: /แชท/ }).click();
  await expect(roomB.locator('.mchat-list')).toContainText('ล็อกไว้ก่อนนะ');

  // "ประชุม" on the rail does not take C in: the knock card comes up instead
  await c.getByRole('button', { name: 'ประชุม', exact: true }).click();
  const bump = c.locator('[data-bump="meet"]');
  await expect(bump).toContainText('ห้องประชุมล็อกอยู่');
  await expect(c.getByRole('region', { name: 'ห้องประชุม', exact: true })).toHaveCount(0);
  await expect(cvC).not.toHaveAttribute('data-zone', 'meet');

  // C knocks: both people inside get a card over their full-screen meeting, with the knocking sound
  await bump.getByRole('button', { name: 'เคาะประตู' }).click();
  await expect(c.locator('[data-knocked="wait"][data-door="meet"]')).toContainText('รอคนในห้องประชุมตอบ');
  const knockA = a.locator('[data-meet-knock]');
  const knockB = b.locator('[data-meet-knock]');
  await expect(knockA).toContainText('มะลิเคาะประตูห้องประชุม');
  await expect(knockB).toContainText('มะลิเคาะประตูห้องประชุม');
  await expect(a.locator('body')).toHaveAttribute('data-last-sfx', 'knock');

  // A lets her in: B's card goes too, and C walks in with one tap
  await knockA.getByRole('button', { name: 'ให้เข้า' }).click();
  await expect(knockB).toHaveCount(0);
  const allowed = c.locator('[data-knocked="allow"][data-door="meet"]');
  await expect(allowed).toContainText('ต้นเปิดให้แล้ว');
  await allowed.getByRole('button', { name: 'เข้าห้อง' }).click();
  const roomC = c.getByRole('region', { name: 'ห้องประชุม', exact: true });
  await expect(roomC).toContainText('3 คนในห้อง');
  await expect(roomA).toContainText('3 คนในห้อง');
  await expect(roomC.getByRole('button', { name: 'ล็อกห้อง' })).toHaveAttribute('aria-pressed', 'true');

  // C leaves: the door is shut to her again. Walking into it stops her at the door with the knock card
  await roomC.getByRole('button', { name: 'ออกจากห้อง' }).click();
  await expect(roomC).toHaveCount(0);
  await expect(roomA).toContainText('2 คนในห้อง');
  await walkUntil(c, 'ArrowRight', bump);
  await c.waitForTimeout(600);
  await expect(cvC).not.toHaveAttribute('data-zone', 'meet');

  // "ไว้ก่อน": C hears the people inside are busy, and knocking again at once is refused
  await bump.getByRole('button', { name: 'เคาะประตู' }).click();
  await knockB.getByRole('button', { name: 'ไว้ก่อน' }).click();
  await expect(knockA).toHaveCount(0);
  await expect(c.locator('[data-knocked="deny"][data-door="meet"]')).toContainText('คนในห้องประชุมไม่สะดวกตอนนี้');
  await pickRoomItem(cardC, 'เคาะประตู');
  await expect(c.getByText(/เคาะซ้ำได้อีกครั้งใน \d+ วินาที/)).toBeVisible();

  // both leave: the room opens by itself and C walks straight in through the door, sitting in the room on the map
  await roomA.getByRole('button', { name: 'ออกจากห้อง' }).click();
  await roomB.getByRole('button', { name: 'ออกจากห้อง' }).click();
  await expect(cvC).toHaveAttribute('data-meetlock', '0');
  await expect(cardC.locator('.mc-lock')).toHaveCount(0);
  await walkUntil(c, 'ArrowRight', c.getByRole('region', { name: 'ห้องประชุม (ในห้อง)' }));
  await expect(cvC).toHaveAttribute('data-zone', 'meet');

  // C locks it from the panel in the room; A (the house's owner) opens it from outside with the card
  const hudC = c.getByRole('region', { name: 'ห้องประชุม (ในห้อง)' });
  const lockC = hudC.getByRole('button', { name: 'ล็อกห้อง' });
  await lockC.click();
  await expect(lockC).toHaveAttribute('aria-pressed', 'true');
  const cardA = a.locator('.meetcard');
  await expect(cardA.locator('.mc-lock')).toContainText('ล็อกอยู่');
  await openRoomMenu(b.locator('.meetcard'));
  await expect(b.locator('.meetcard').getByRole('menuitem', { name: 'ปลดล็อก' })).toHaveCount(0);
  await pickRoomItem(cardA, 'ปลดล็อก');
  await expect(lockC).toHaveAttribute('aria-pressed', 'false');
  await openRoomMenu(cardA);
  await expect(cardA.getByRole('menuitem', { name: 'ประชุมออนไลน์' })).toBeVisible();
  expect(errors).toEqual([]);
});
