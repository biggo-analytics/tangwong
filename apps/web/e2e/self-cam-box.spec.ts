import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

// One floating camera box (bottom left) holds only the people whose camera is on: me, and the people near me.
test('the camera box holds only people with a camera on, and stays while one of them is left', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านกล้องรวม');
  const box = a.locator('section.camstage');
  const cameraA = a.getByRole('button', { name: 'กล้อง', exact: true });
  const cameraB = b.getByRole('button', { name: 'กล้อง', exact: true });
  const tiles = box.locator('.cammain video, .camthumbs button');
  await expect(box).toHaveCount(0);

  // a friend is near (camera off), my camera goes on: only my own tile, marked as seen only by me
  await cameraA.click();
  await expect(cameraA).toHaveAttribute('aria-pressed', 'true');
  await expect(box).toBeVisible();
  await expect(box).toContainText('มีแต่คุณเห็น');
  await expect(box.locator('video')).toHaveCount(1);
  await expect
    .poll(() =>
      box
        .locator('video')
        .first()
        .evaluate((v: HTMLVideoElement) => v.videoWidth),
    )
    .toBeGreaterThan(0);
  await expect(box.locator('video').first()).toHaveClass(/mirror/);
  // nothing is drawn over heads for a camera: the tags are names only
  const tags = ((await a.locator('#wc').getAttribute('data-name-tags')) ?? '').split(';').filter(Boolean);
  for (const t of tags) expect(t).toMatch(/^[^:]+:pill,/);

  // the friend turns the camera on too: two people in the box, and the note goes
  await cameraB.click();
  await expect(box.locator('.camthumbs button')).toHaveCount(2);
  await expect(box).not.toContainText('มีแต่คุณเห็น');

  // my camera off, the friend's on: the friend only
  await cameraA.click();
  await expect(cameraA).toHaveAttribute('aria-pressed', 'false');
  await expect(box).toHaveAccessibleName(/กล้องของ/);
  await expect(box).not.toContainText('มีแต่คุณเห็น');
  await expect(box.locator('.camthumbs')).toHaveCount(0);
  await expect(tiles).toHaveCount(1);

  // both off: the box is gone
  await cameraB.click();
  await expect(box).toHaveCount(0);
  errors.length = 0;
});
