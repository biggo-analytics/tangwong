import { expect, type Page, test } from '@playwright/test';
import { closePeople, skipScreenShareOnLinuxWebkit, twoInHouse } from './helpers';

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

test('a screen share follows the sharer out of the meeting room and into another room', async ({ browser }) => {
  skipScreenShareOnLinuxWebkit();
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านแชร์ตาม');
  await a.evaluate(WATCH);

  // A enters the online meeting and shares there
  await a.getByRole('button', { name: 'ประชุม', exact: true }).click();
  const room = a.getByRole('region', { name: 'ห้องประชุม', exact: true });
  await expect(room).toBeVisible();
  await b.locator('.meetcard').getByRole('button', { name: 'ประชุมออนไลน์' }).click();
  const roomB = b.getByRole('region', { name: 'ห้องประชุม', exact: true });
  await expect(roomB).toBeVisible();
  await room.getByRole('button', { name: 'แชร์จอ' }).click();
  await expect(roomB.locator('.stag', { hasText: 'จอของ ต้น' })).toBeVisible();
  await expect.poll(async () => (await capture(a)).tracks).toEqual(['live']);

  // A leaves the meeting room: the share keeps going and A has the floating preview of it
  await room.getByRole('button', { name: /ออกจากห้อง/ }).click();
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
  await a.waitForTimeout(1500);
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
