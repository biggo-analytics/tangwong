import { expect, type Locator, type Page, test } from '@playwright/test';
import { closePeople, skipScreenShareOnLinuxWebkit, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** In real full screen the browser reports the element; where the browser cannot, the CSS overlay class stands in. */
async function expectFull(box: Locator) {
  await expect(box).toHaveClass(/\bfs\b/);
  await expect
    .poll(async () => box.evaluate((el) => document.fullscreenElement === el || el.classList.contains('fs-fb')))
    .toBe(true);
}
async function expectNotFull(p: Page, box: Locator) {
  await expect(box).not.toHaveClass(/\bfs\b/);
  expect(await p.evaluate(() => document.fullscreenElement === null)).toBe(true);
}

// A connected peer may still have an empty video element. Observe each
// page in the foreground so WebKit can present a captured or received frame.
async function expectCameraFrame(video: Locator) {
  await expect(video).toBeVisible();
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => (v.readyState >= v.HAVE_CURRENT_DATA ? v.videoWidth : 0)), {
      timeout: 25_000,
    })
    .toBeGreaterThan(0);
}

test('a friend with the camera on gets a floating camera box that goes full screen and back', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านกล้องใหญ่');
  // Socket admission precedes the proximity update that lets both peers subscribe to video.
  await Promise.all([a, b].map((p) => expect(p.locator('#wc')).toHaveAttribute('data-hearing', /^\d+$/)));
  const box = b.getByRole('region', { name: 'กล้องของ ต้น' });
  await expect(box).toHaveCount(0);

  // A turns the camera on: B gets the box with A's picture (muted, so it can autoplay; the voice is elsewhere)
  const camera = a.getByRole('button', { name: 'กล้อง', exact: true });
  await a.bringToFront();
  await camera.click();
  await expect(camera).toHaveAttribute('aria-pressed', 'true');
  const own = a.getByRole('region', { name: 'กล้องของคุณ' });
  await expectCameraFrame(own.locator('video').first());
  // The local preview and a connected audio link can both predate the first outbound video packet.
  // Keep the sender in front through negotiation, then observe actual frames on the receiving page.
  await Promise.all(
    [a, b].map((p) =>
      p.waitForFunction(
        async (sender) => {
          const { __pcs } = window as unknown as { __pcs: RTCPeerConnection[] };
          for (const pc of __pcs) {
            if (pc.connectionState !== 'connected') continue;
            if (!sender) return true;
            let sending = false;
            (await pc.getStats()).forEach((r) => {
              if (r.type === 'outbound-rtp' && (r.kind ?? r.mediaType) === 'video' && r.bytesSent > 0) sending = true;
            });
            if (sending) return true;
          }
          return false;
        },
        p === a,
        { timeout: 25_000, polling: 100 },
      ),
    ),
  );
  await b.bringToFront();
  await expect(box).toBeVisible({ timeout: 25_000 });
  const video = box.locator('video').first();
  await expect(video).toHaveJSProperty('muted', true);
  await expectCameraFrame(video);
  // B sees A despite having no camera on. Hiding the self-preview does not stop capture.
  await expect(own).toContainText('เปิดอยู่');
  await expect(own).not.toContainText('มีแต่คุณเห็น');
  await own.getByRole('button', { name: 'ซ่อนกล่องกล้อง' }).click();
  await expect(own).toHaveCount(0);
  await expect(camera).toHaveAttribute('aria-pressed', 'true');
  await expect(video).toBeVisible();

  // full screen and back
  await box.getByRole('button', { name: 'เต็มจอ', exact: true }).click();
  const full = b.getByRole('region', { name: 'กล้อง 1 คน' });
  await expectFull(full);
  await full.getByRole('button', { name: 'ออกจากเต็มจอ' }).click();
  await expectNotFull(b, box);
  await expect(box).toBeVisible();

  // closing hides the box; turning the camera off and on again brings it back
  await box.getByRole('button', { name: 'ซ่อนกล่องกล้อง' }).click();
  await expect(box).toHaveCount(0);
  await camera.click();
  await expect(camera).toHaveAttribute('aria-pressed', 'false');
  await expect(box).toHaveCount(0);
  await camera.click();
  await expect(camera).toHaveAttribute('aria-pressed', 'true');
  await expect(box).toBeVisible({ timeout: 25_000 });
  expect(errors).toEqual([]);
});

test('the shared screen picture has a full-screen button that works and leaves again', async ({ browser }) => {
  skipScreenShareOnLinuxWebkit();
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านจอใหญ่');
  await a.getByRole('button', { name: 'แชร์จอ', exact: true }).click();
  const pip = b.getByRole('region', { name: 'จอของ ต้น' });
  await expect(pip).toBeVisible({ timeout: 25_000 });
  await expect
    .poll(async () => (await pip.locator('.shv-ink').boundingBox())?.width ?? 0, { timeout: 25_000 })
    .toBeGreaterThan(50);

  await pip.getByRole('button', { name: 'เต็มจอ', exact: true }).click();
  await expectFull(pip);
  // the picture fills the screen and the pen tools are still there
  await expect(pip.getByRole('button', { name: 'วาดบนจอ' })).toBeVisible();
  await expect
    .poll(async () => (await pip.locator('video').boundingBox())?.height ?? 0)
    .toBeGreaterThan((b.viewportSize()?.height ?? 600) * 0.5);
  await pip.getByRole('button', { name: 'ออกจากเต็มจอ' }).click();
  await expectNotFull(b, pip);

  // a double-click on the picture does the same
  await pip.locator('video').dblclick();
  await expectFull(pip);
  await pip.getByRole('button', { name: 'ออกจากเต็มจอ' }).click();
  await expectNotFull(b, pip);
  expect(errors).toEqual([]);
});
