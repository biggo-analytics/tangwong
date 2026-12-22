import { expect, type Page, test } from '@playwright/test';
import { closePeople, pickRoomItem, skipScreenShareOnLinuxWebkit, twoInHouse } from './helpers';

test.afterEach(closePeople);

const WATCH = () => {
  const w = window as unknown as { __gdm: number; __tr: MediaStreamTrack[] };
  w.__gdm = 0;
  w.__tr = [];
  // on the prototype: WebKit may drop the navigator.mediaDevices object and make a fresh one, which would lose a
  // method set on the object itself (the app then calls the real one and this sees nothing)
  const proto = MediaDevices.prototype;
  const orig = proto.getDisplayMedia;
  proto.getDisplayMedia = async function (this: MediaDevices, c?: DisplayMediaStreamOptions) {
    w.__gdm++;
    const s = await orig.call(this, c);
    w.__tr.push(...s.getVideoTracks());
    return s;
  };
};
/** One capture, and it is still live. */
const capture = (p: Page) =>
  p.evaluate(() => {
    const w = window as unknown as { __gdm: number; __tr: MediaStreamTrack[] };
    return { gdm: w.__gdm, tracks: w.__tr.map((t) => t.readyState) };
  });

/** Sit down before switching to the online view so that only screen sharing is active on exit. */
async function enterMuted(page: Page) {
  await pickRoomItem(page.locator('.meetcard'), 'นั่งในห้อง');
  const hud = page.getByRole('region', { name: 'ห้องประชุม (ในห้อง)' });
  await hud.getByRole('button', { name: 'ออนไลน์', exact: true }).click();
  const room = page.getByRole('region', { name: 'ห้องประชุม', exact: true });
  await expect(room.getByRole('button', { name: 'ไมค์', exact: true })).toHaveAttribute('aria-pressed', 'false');
  return room;
}

test('leaving the meeting stops the real display track in recommended mode', async ({ browser }) => {
  skipScreenShareOnLinuxWebkit();
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านหยุดแชร์');
  await a.evaluate(WATCH);
  await a.getByRole('button', { name: 'อื่น ๆ', exact: true }).click();
  await a.getByRole('button', { name: 'ป้องกันลืมปิด ไมค์ กล้อง แชร์จอ', exact: true }).click();
  const settings = a.getByRole('dialog', { name: 'ป้องกันลืมปิดไมค์และกล้อง' });
  await settings.getByRole('radio', { name: 'แนะนำ' }).check();
  await settings.getByRole('button', { name: 'ปิด', exact: true }).click();
  const room = await enterMuted(a);
  const roomB = await enterMuted(b);
  await room.getByRole('button', { name: 'แชร์จอ' }).click();
  await expect.poll(() => capture(a)).toEqual({ gdm: 1, tracks: ['live'] });
  await expect(roomB.locator('.stag', { hasText: 'จอของ ต้น' })).toBeVisible();
  await room.getByRole('button', { name: 'ออกจากห้อง' }).click();
  await expect(room).toHaveCount(0);
  await expect.poll(() => capture(a)).toEqual({ gdm: 1, tracks: ['ended'] });
  await expect(a.getByRole('button', { name: 'แชร์จอ', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(a.getByRole('region', { name: 'จอของคุณ (กำลังแชร์)' })).toHaveCount(0);
  await roomB.getByRole('button', { name: 'ออกจากห้อง' }).click();
  await expect(roomB).toHaveCount(0);
  await expect(b.locator('.locnear')).toContainText('ได้ยินกัน: ต้น');
  await expect(b.getByRole('region', { name: 'จอของ ต้น' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('by default a share follows the sharer out only after explicit consent', async ({ browser }) => {
  skipScreenShareOnLinuxWebkit();
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านแชร์ตาม');
  await a.evaluate(WATCH);

  const room = await enterMuted(a);
  const roomB = await enterMuted(b);
  await room.getByRole('button', { name: 'แชร์จอ' }).click();
  await expect(roomB.locator('.stag', { hasText: 'จอของ ต้น' })).toBeVisible();
  await expect.poll(async () => (await capture(a)).tracks).toEqual(['live']);

  // The choice is made while A is still in the meeting, before the audience changes.
  await room.getByRole('button', { name: /ออกจากห้อง/ }).click();
  const proceed = a.getByRole('dialog').getByRole('button', { name: 'ใช้งานต่อ', exact: true });
  await expect(proceed).toBeVisible();
  await expect(room).toBeVisible();
  await expect(roomB).toContainText('2 คนในห้อง');
  await proceed.click();
  await expect(room).toHaveCount(0);
  const pipA = a.getByRole('region', { name: 'จอของคุณ (กำลังแชร์)' });
  await expect(pipA).toBeVisible();
  await expect(a.getByRole('button', { name: 'แชร์จอ', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(await capture(a)).toEqual({ gdm: 1, tracks: ['live'] });

  // B leaves the room too: both are outside next to each other, so B sees A's share as the floating picture
  await roomB.getByRole('button', { name: /ออกจากห้อง/ }).click();
  const pipB = b.getByRole('region', { name: 'จอของ ต้น' });
  await expect(pipB).toBeVisible({ timeout: 20_000 });
  await expect
    .poll(async () => (await pipB.locator('.shv-ink').boundingBox())?.width ?? 0, { timeout: 25_000 })
    .toBeGreaterThan(50);

  // A picks another room in the side list: still the same live capture
  await a.getByRole('button', { name: 'ห้องกระซิบ' }).click();
  await expect(a.locator('.loc b')).toHaveText('ห้องกระซิบ');
  await expect(pipA).toBeVisible();
  expect(await capture(a)).toEqual({ gdm: 1, tracks: ['live'] });

  // the share is still announced to the house, and stopping it works
  await expect(a.getByRole('button', { name: 'แชร์จอ', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await a.getByRole('button', { name: 'แชร์จอ', exact: true }).click();
  await expect(pipA).toHaveCount(0);
  expect((await capture(a)).tracks).toEqual(['ended']);
  await expect(pipB).toHaveCount(0);
  expect(errors).toEqual([]);
});
