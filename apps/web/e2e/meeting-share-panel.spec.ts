import { expect, type Page, test } from '@playwright/test';
import { closePeople, pickRoomItem, skipScreenShareOnLinuxWebkit, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** Both sit in the meeting room, ต้น starts sharing, then แพรว's window takes the given size. */
async function shareInRoom(browser: Parameters<typeof twoInHouse>[0], size: { width: number; height: number }) {
  skipScreenShareOnLinuxWebkit();
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านจอข้างแผง');
  for (const p of [a, b]) await pickRoomItem(p.locator('.meetcard'), 'นั่งในห้อง');
  await a.getByRole('button', { name: 'แชร์จอ', exact: true }).click();
  await b.setViewportSize(size);
  await expect(b.getByRole('region', { name: 'ห้องประชุม (ในห้อง)' })).toBeVisible();
  return { a, b, errors };
}

const playing = (p: Page, name: string) =>
  p
    .getByRole('region', { name })
    .locator('video')
    .evaluate((v: HTMLVideoElement) => v.videoWidth);

test('a wide window shows the shared screen beside the open meeting panel', async ({ browser }) => {
  const { b, errors } = await shareInRoom(browser, { width: 1200, height: 700 });
  const pip = b.getByRole('region', { name: 'จอของ ต้น' });
  await expect(pip).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => playing(b, 'จอของ ต้น'), { timeout: 60_000 }).toBeGreaterThan(0);
  const hud = (await b.locator('.meet-hud').boundingBox())!;
  const box = (await pip.boundingBox())!;
  // to the right of the panel, not under it, and wider than the small corner picture
  expect(box.x).toBeGreaterThanOrEqual(hud.x + hud.width);
  expect(box.width).toBeGreaterThan(300);
  expect(errors).toEqual([]);
});

test('a narrow window shows the shared screen as a tab of the meeting panel', async ({ browser }) => {
  const { b, errors } = await shareInRoom(browser, { width: 390, height: 844 });
  const tab = b.getByRole('tab', { name: /^จอ/ });
  await expect(tab.locator('.tdot')).toBeVisible({ timeout: 30_000 });
  // the floating picture is hidden while the panel is open, so it cannot sit half under it
  await expect(b.getByRole('region', { name: 'จอของ ต้น' }).locator('.shv')).toHaveCount(0);
  await tab.click();
  await expect(b.locator('.hud-screen .stage')).toBeVisible();
  await expect
    .poll(() => b.locator('.hud-screen video').evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 60_000 })
    .toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('a wide window shows the camera box beside the open meeting panel, above the shared screen', async ({
  browser,
}) => {
  const { a, b, errors } = await shareInRoom(browser, { width: 1200, height: 700 });
  await a.getByRole('button', { name: 'กล้อง', exact: true }).click();
  const cam = b.getByRole('region', { name: 'กล้องของ ต้น' });
  const pip = b.getByRole('region', { name: 'จอของ ต้น' });
  await expect(cam).toBeVisible({ timeout: 30_000 });
  await expect(pip).toBeVisible();
  // The shared video's metadata changes its height. The share ResizeObserver lifts the camera on the next frame.
  await expect(async () => {
    const hud = (await b.locator('.meet-hud').boundingBox())!;
    const c = (await cam.boundingBox())!;
    const s = (await pip.boundingBox())!;
    expect(await cam.evaluate((el) => parseFloat(getComputedStyle(el).getPropertyValue('--lift')))).toBe(
      Math.round(s.height) + 8,
    );
    expect(c.x).toBeGreaterThanOrEqual(hud.x + hud.width);
    // the two boxes stack without covering each other, and stay under the top buttons
    expect(c.y).toBeGreaterThanOrEqual(66);
    expect(c.y + c.height).toBeLessThanOrEqual(s.y);
  }).toPass({ timeout: 10_000 });
  expect(errors).toEqual([]);
});

test('a narrow window shows the camera under the shared screen in the same tab, and the floating box returns when the panel is folded', async ({
  browser,
}) => {
  const { a, b, errors } = await shareInRoom(browser, { width: 390, height: 844 });
  await a.getByRole('button', { name: 'กล้อง', exact: true }).click();
  const tab = b.getByRole('tab', { name: /^จอ/ });
  await expect(tab.locator('.tdot')).toBeVisible({ timeout: 30_000 });
  await tab.click();
  const screen = b.locator('.hud-screen .stage:not(.cam)');
  const cam = b.locator('.hud-screen .stage.cam');
  await expect(screen).toBeVisible();
  await expect(cam).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(() => cam.locator('video').evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 60_000 })
    .toBeGreaterThan(0);
  const s = (await screen.boundingBox())!;
  const c = (await cam.boundingBox())!;
  expect(c.y).toBeGreaterThanOrEqual(s.y + s.height);
  // the floating boxes stay out of the way while the panel is open
  await expect(b.getByRole('region', { name: 'กล้องของ ต้น' })).toBeHidden();
  await b.getByRole('button', { name: 'พับแผงห้องประชุม' }).click();
  await expect(b.getByRole('region', { name: 'กล้องของ ต้น' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a narrow window shows only a camera in the tab when nobody shares a screen', async ({ browser }) => {
  skipScreenShareOnLinuxWebkit();
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านกล้องในแท็บ');
  for (const p of [a, b]) await pickRoomItem(p.locator('.meetcard'), 'นั่งในห้อง');
  await a.getByRole('button', { name: 'กล้อง', exact: true }).click();
  await b.setViewportSize({ width: 390, height: 844 });
  const tab = b.getByRole('tab', { name: /^จอ/ });
  await expect(tab.locator('.tdot')).toBeVisible({ timeout: 30_000 });
  await tab.click();
  await expect(b.locator('.hud-screen .stage.cam')).toBeVisible({ timeout: 30_000 });
  await expect(b.locator('.hud-screen .stage:not(.cam)')).toHaveCount(0);
  expect(errors).toEqual([]);
});
