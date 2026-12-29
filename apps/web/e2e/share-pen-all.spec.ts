import { expect, type Locator, type Page, test } from '@playwright/test';
import { closePeople, skipScreenShareOnLinuxWebkit, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** Drag a stroke across a box given as fractions of its size. */
async function dragIn(p: Page, b: { x: number; y: number; width: number; height: number }) {
  await p.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.3);
  await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(b.x + b.width * (0.2 + i * 0.07), b.y + b.height * (0.3 + i * 0.03));
  await p.mouse.up();
}
const box = async (l: Locator) => (await l.boundingBox())!;
/** A box once it has stopped moving: a picture that opens big grows for a moment after the pen is pressed. */
async function settledBox(p: Page, l: Locator) {
  let last = await box(l);
  for (let i = 0; i < 40; i++) {
    await p.waitForTimeout(100);
    const b = await box(l);
    const same = [b.x - last.x, b.y - last.y, b.width - last.width, b.height - last.height].every(
      (d) => Math.abs(d) < 0.5,
    );
    if (same) return b;
    last = b;
  }
  return last;
}

/** The fake share is a "monitor"; with `asTab` it claims to be a browser tab the shape of the window. */
for (const asTab of [false, true]) {
  test(`pen on a shared picture: ${asTab ? 'tab share draws on the whole page' : 'a screen share opens a big picture'}`, async ({
    browser,
  }) => {
    skipScreenShareOnLinuxWebkit();
    // the fake capture needs a while to deliver its first frame on a slow runner
    test.setTimeout(180_000);
    const errors: string[] = [];
    const { a, b } = await twoInHouse(browser, errors, asTab ? 'บ้านปากกาแท็บ' : 'บ้านปากกาจอ');
    if (asTab) {
      await a.setViewportSize({ width: 1360, height: 766 });
      await a.evaluate(() => {
        // on the prototype: WebKit may replace the navigator.mediaDevices object, losing a method set on it
        const proto = MediaDevices.prototype;
        const orig = proto.getDisplayMedia;
        proto.getDisplayMedia = async function (this: MediaDevices, c?: DisplayMediaStreamOptions) {
          const st = await orig.call(this, c);
          for (const t of st.getVideoTracks()) {
            const g = t.getSettings.bind(t);
            t.getSettings = () => ({ ...g(), displaySurface: 'browser' });
          }
          return st;
        };
      });
    }
    await expect(a.locator('.locnear')).toContainText('ได้ยินกัน: แพรว');
    await a.getByRole('button', { name: 'แชร์จอ', exact: true }).click();
    const pipA = a.getByRole('region', { name: 'จอของคุณ (กำลังแชร์)' });
    const pipB = b.getByRole('region', { name: 'จอของ ต้น' });
    await expect(pipB).toBeVisible();
    // the ink canvas is sized from the video's picture: wait until both videos really have one
    for (const pip of [pipA, pipB])
      await expect
        .poll(async () => pip.locator('video').evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 60_000 })
        .toBeGreaterThan(0);
    await expect
      .poll(async () => (await pipA.locator('.shv-ink').boundingBox())?.width ?? 0, { timeout: 45_000 })
      .toBeGreaterThan(50);
    await expect
      .poll(async () => (await pipB.locator('.shv-ink').boundingBox())?.width ?? 0, { timeout: 45_000 })
      .toBeGreaterThan(50);
    const surface = await a.evaluate(() => {
      const v = document.querySelector('.pip video') as HTMLVideoElement;
      const t = (v.srcObject as MediaStream).getVideoTracks()[0]!;
      return { s: t.getSettings().displaySurface, w: v.videoWidth, h: v.videoHeight, iw: innerWidth, ih: innerHeight };
    });

    // viewer: pen on opens the picture big, with a hint
    expect((await box(pipB)).width).toBeLessThan(320);
    await pipB.getByRole('button', { name: 'วาดบนจอ' }).click();
    await expect(pipB).toHaveClass(/drawing/);
    await expect(b.getByText('ลากเพื่อวาดได้ทั่วหน้า · กด Esc เพื่อหยุดวาด')).toBeVisible();
    // it opens at about two thirds of the stage: part of the map stays visible
    const worldW = (await box(b.locator('.world'))).width;
    await expect.poll(async () => (await box(pipB)).width).toBeGreaterThan(worldW * 0.5);
    expect((await box(pipB)).width).toBeLessThan(worldW * 0.75);
    const midW = (await box(pipB)).width;
    // the size button widens it and shrinks it again, the pen stays on
    await pipB.getByRole('button', { name: 'ใหญ่', exact: true }).click();
    await expect.poll(async () => (await box(pipB)).width).toBeGreaterThan(midW + 100);
    await expect(pipB.getByRole('button', { name: 'วาดบนจอ' })).toHaveAttribute('aria-pressed', 'true');
    await pipB.getByRole('button', { name: 'เล็กลง', exact: true }).click();
    await expect.poll(async () => Math.abs((await box(pipB)).width - midW)).toBeLessThan(4);
    await expect(pipB.getByRole('button', { name: 'วาดบนจอ' })).toHaveAttribute('aria-pressed', 'true');
    // the big view never covers the dock
    expect((await box(pipB)).y + (await box(pipB)).height).toBeLessThanOrEqual((await box(b.locator('.dock'))).y + 1);
    // the pressed pen button stays red while the mouse is on it (it used to turn purple on hover)
    await expect(pipB.getByRole('button', { name: 'วาดบนจอ' })).toHaveCSS('background-color', 'rgb(229, 72, 77)');
    // pen off: back to the small picture
    await b.keyboard.press('Escape');
    await expect.poll(async () => (await box(pipB)).width).toBeLessThan(320);
    await expect(pipB).not.toHaveClass(/drawing/);

    // sharer: pen on. This page is the shared tab only when the browser says so (the fake share may be a screen)
    await pipA.getByRole('button', { name: 'วาดบนจอ' }).click();
    await expect(a.getByText('ลากเพื่อวาดได้ทั่วหน้า · กด Esc เพื่อหยุดวาด')).toBeVisible();
    const whole = surface.s === 'browser';
    if (whole) {
      const inkA = a.locator('.shv-ink.fp');
      await expect(inkA).toHaveAttribute('data-pen', 'on');
      const vp = a.viewportSize()!;
      const bb = await box(inkA);
      expect(Math.round(bb.width)).toBe(vp.width);
      expect(Math.round(bb.height)).toBe(vp.height);
      await expect(pipA).not.toHaveClass(/drawing/);
      // the toolbar stays above the ink
      const tb = a.locator('.shv-tools.fp');
      await expect(tb.getByRole('button', { name: 'วาดบนจอ' })).toBeVisible();
      // the toolbar sits above the dock, never on it, and the dock stays above the ink so it can be clicked
      const dock = await box(a.locator('.dock'));
      const tbb = await box(tb);
      expect(tbb.y + tbb.height).toBeLessThanOrEqual(dock.y);
      const top = await a.evaluate(
        ([x, y]) => !!document.elementFromPoint(x!, y!)?.closest('.dock'),
        [dock.x + dock.width / 2, dock.y + dock.height / 2],
      );
      expect(top).toBe(true);
      // viewers learn that this ink is in the video
      await expect
        .poll(() => b.evaluate(() => document.querySelector('.pip .shv-ink')?.getAttribute('data-pen')))
        .toBe('off');
      await a.getByRole('button', { name: 'เส้นชั่วคราว' }).click();
      // draw over the middle of the page (far from the small picture)
      await dragIn(a, { x: vp.width * 0.4, y: vp.height * 0.2, width: vp.width * 0.5, height: vp.height * 0.4 });
      await expect(inkA).toHaveAttribute('data-strokes', '1');
      const inkB = pipB.locator('.shv-ink');
      await expect(inkB).toHaveAttribute('data-seen', '1');
      // ...but the viewer does not draw it again on its copy: it is already in the video (no ghost trail)
      await b.waitForTimeout(500);
      await expect(inkB).toHaveAttribute('data-strokes', '0');
      // a viewer's stroke still reaches the sharer's page overlay (which is what the video carries)
      await pipB.getByRole('button', { name: 'วาดบนจอ' }).click();
      // pen on opens the picture big: draw once it has finished growing (drawing on the small picture's old place
      // while it grows lands outside the ink, and nothing is drawn)
      await expect(pipB).toHaveClass(/drawing/);
      await dragIn(b, await settledBox(b, inkB));
      await expect(inkB).toHaveAttribute('data-strokes', '1'); // its own stroke is drawn at once
      await expect(inkA).toHaveAttribute('data-seen', '1');
      await expect.poll(async () => Number(await inkA.getAttribute('data-strokes'))).toBeGreaterThanOrEqual(2);
      await b.keyboard.press('Escape');
      // the viewer sees the stroke at the same relative place: its first point is ~(0.4+0.1, 0.2+0.12) of the picture
      // the sharer's page still works after Esc: the ink canvas lets clicks through
      await a.keyboard.press('Escape');
      await expect(a.locator('.shv-ink.fp.on')).toHaveCount(0);
    } else {
      await expect(pipA).toHaveClass(/drawing/);
      const inkA = pipA.locator('.shv-ink');
      await expect.poll(async () => (await box(pipA)).width).toBeGreaterThan(600);
      await dragIn(a, await box(inkA));
      await expect(inkA).toHaveAttribute('data-strokes', '1');
      await a.keyboard.press('Escape');
      await expect(pipA).not.toHaveClass(/drawing/);
    }
    expect(errors).toEqual([]);
  });
}
