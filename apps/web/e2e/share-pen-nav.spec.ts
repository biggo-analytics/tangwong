import { expect, type Locator, type Page, test } from '@playwright/test';
import { closePeople, skipScreenShareOnLinuxWebkit, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** Count getDisplayMedia calls and keep every captured track, so the test can see whether the share ever dropped. */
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
const mine = (p: Page) =>
  p.evaluate(() => {
    const w = window as unknown as { __gdm: number; __tr: MediaStreamTrack[] };
    return { gdm: w.__gdm, tracks: w.__tr.map((t) => t.readyState) };
  });
/** Every <video> that shows a screen on this page is playing a live track. */
const shown = (p: Page) =>
  p.evaluate(() =>
    [...document.querySelectorAll('.shv video')].map(
      (v) => ((v as HTMLVideoElement).srcObject as MediaStream | null)?.getVideoTracks()[0]?.readyState ?? 'none',
    ),
  );

async function drag(p: Page, ink: Locator) {
  const b = (await ink.boundingBox())!;
  await p.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.3);
  await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(b.x + b.width * (0.2 + i * 0.07), b.y + b.height * (0.3 + i * 0.03));
  await p.mouse.up();
}

test('pressing the pen never stops the share; the pen survives switching views', async ({ browser }) => {
  skipScreenShareOnLinuxWebkit();
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านปากกาเลื่อน');
  await expect(a.locator('.locnear')).toContainText('ได้ยินกัน: แพรว');
  await a.evaluate(WATCH);

  await a.getByRole('button', { name: 'แชร์จอ', exact: true }).click();
  const pipA = a.getByRole('region', { name: 'จอของคุณ (กำลังแชร์)' });
  const pipB = b.getByRole('region', { name: 'จอของ ต้น' });
  await expect(pipA).toBeVisible();
  await expect(pipB).toBeVisible();
  await expect
    .poll(async () => (await pipB.locator('.shv-ink').boundingBox())?.width ?? 0, { timeout: 25_000 })
    .toBeGreaterThan(50);

  // both press the pen: pen state shows, the share is the same single capture and still live on both sides
  const penA = pipA.getByRole('button', { name: 'วาดบนจอ' });
  const penB = pipB.getByRole('button', { name: 'วาดบนจอ' });
  await penA.click();
  await penB.click();
  await expect(penA).toHaveAttribute('aria-pressed', 'true');
  await expect(penB).toHaveAttribute('aria-pressed', 'true');
  await a.waitForTimeout(1500);
  expect(await mine(a)).toEqual({ gdm: 1, tracks: ['live'] });
  expect(await shown(a)).toEqual(['live']);
  expect(await shown(b)).toEqual(['live']);
  await expect(a.getByRole('button', { name: 'แชร์จอ', exact: true })).toHaveAttribute('aria-pressed', 'true');

  // switch views: side panel tabs, then the full-screen house call, then back to the small picture
  await a.getByRole('button', { name: 'สมาชิก', exact: true }).first().click();
  await expect(a.getByRole('dialog')).toBeVisible();
  await a.getByRole('dialog').getByRole('button', { name: 'ปิด', exact: true }).click();
  await expect(a.getByRole('dialog')).toHaveCount(0);
  await expect(pipA.getByRole('button', { name: 'วาดบนจอ' })).toHaveAttribute('aria-pressed', 'true');
  await a.getByRole('button', { name: 'คอลรวมทั้งบ้าน' }).click();
  const call = a.getByRole('region', { name: 'คอลทั้งบ้าน' });
  await expect(call).toBeVisible();
  const penCall = call.getByRole('button', { name: 'วาดบนจอ' });
  await expect(penCall).toBeVisible();
  await expect(penCall).toHaveAttribute('aria-pressed', 'true'); // the pen did not reset in the new view
  await call.getByRole('button', { name: 'ย่อคอล' }).click();
  await expect(pipA).toBeVisible();
  await expect(pipA.getByRole('button', { name: 'วาดบนจอ' })).toHaveAttribute('aria-pressed', 'true');
  await pipA.getByRole('button', { name: 'ขยาย' }).click();
  await pipA.getByRole('button', { name: 'ย่อ', exact: true }).click();
  // fit the web area: the box fills the stage but the dock under it stays visible, and the pen stays on
  await pipA.getByRole('button', { name: 'พอดีเว็บ' }).click();
  await expect(pipA).toHaveClass(/fit/);
  const dockTop = await a.getByRole('button', { name: /^แชท/ }).evaluate((el) => el.getBoundingClientRect().top);
  const fitBox = await pipA.boundingBox();
  expect(fitBox!.y + fitBox!.height).toBeLessThanOrEqual(dockTop);
  await expect(pipA.getByRole('button', { name: 'วาดบนจอ' })).toHaveAttribute('aria-pressed', 'true');
  await pipA.getByRole('button', { name: 'พอดีเว็บ' }).click();
  await expect(pipA).not.toHaveClass(/fit/);
  await expect(pipA.getByRole('button', { name: 'วาดบนจอ' })).toHaveAttribute('aria-pressed', 'true');

  // still one capture, still live, viewer still sees it, and strokes still sync both ways
  expect(await mine(a)).toEqual({ gdm: 1, tracks: ['live'] });
  expect(await shown(a)).toEqual(['live']);
  expect(await shown(b)).toEqual(['live']);
  await expect(pipB).toBeVisible();
  const inkA = pipA.locator('.shv-ink');
  const inkB = pipB.locator('.shv-ink');
  const seenA = Number(await inkA.getAttribute('data-seen'));
  await drag(b, inkB);
  await expect.poll(async () => Number(await inkA.getAttribute('data-seen'))).toBeGreaterThan(seenA);
  await drag(a, inkA);
  await expect(inkB).toHaveAttribute('data-seen', /^[1-9]/);
  expect(await mine(a)).toEqual({ gdm: 1, tracks: ['live'] });
  expect(errors).toEqual([]);
});
