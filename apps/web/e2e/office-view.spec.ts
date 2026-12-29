import { expect, type Locator, type Page, test } from '@playwright/test';
import { OfficeCamera } from '../src/world/office-camera';
import { closePeople, lineUp, me, twoInHouse } from './helpers';

test.afterEach(closePeople);

const view = (p: Page) => p.getByRole('combobox', { name: 'มุมมองบ้าน' });
const hasWebGL = (p: Page) => p.evaluate(() => !!document.createElement('canvas').getContext('webgl'));

/**
 * What the 3D view itself shows, without the names and buttons over it: how many colours, how much of it is the most common
 * one, and how light it is. The picture stays in memory (the furniture in it is not ours to hand out).
 */
async function painted(office: Locator) {
  const png = await office.screenshot({
    style: 'body * { visibility: hidden !important } .office-stage canvas { visibility: visible !important }',
  });
  return office.evaluate(async (_, data) => {
    const picture = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]));
    const cv = document.createElement('canvas');
    const [w, h] = [160, 100];
    cv.width = w;
    cv.height = h;
    const g = cv.getContext('2d')!;
    g.drawImage(picture, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data;
    const seen = new Map<number, number>();
    let light = 0;
    for (let i = 0; i < px.length; i += 4) {
      const color = ((px[i]! >> 4) << 8) | ((px[i + 1]! >> 4) << 4) | (px[i + 2]! >> 4);
      seen.set(color, (seen.get(color) ?? 0) + 1);
      light += px[i]! + px[i + 1]! + px[i + 2]!;
    }
    return { colors: seen.size, most: Math.max(...seen.values()) / (w * h), light: light / (w * h * 3) };
  }, png.toString('base64'));
}

/** How the sign of a room reads: whether its card is dark, and how the name stands out on it (WCAG contrast). */
const sign = (p: Page) =>
  p
    .locator('.office-room')
    .first()
    .evaluate((el) => {
      const light = (css: string) => {
        const [r, g, b] = css.match(/[\d.]+/g)!.map((v) => {
          const x = Number(v) / 255;
          return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const { color, backgroundColor } = getComputedStyle(el);
      const [name, card] = [light(color), light(backgroundColor)];
      return { dark: card < name, contrast: (Math.max(name, card) + 0.05) / (Math.min(name, card) + 0.05) };
    });

test('3D office shares the map, people, room and media session with both other views', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'สตูดิโอตั้งวง', undefined, 'v2', true);
  test.skip(!(await hasWebGL(a)), 'This browser has no WebGL context. The fallback is checked separately.');
  const map = a.locator('#wc');
  const office = a.locator('.office-stage canvas');
  await expect(map).toHaveAttribute('data-me', /^-?\d+,-?\d+$/);
  const start = await map.getAttribute('data-me');
  await view(a).selectOption('office');
  await expect(office).toBeVisible();
  await expect(map).toBeHidden();
  const peer = a.locator('button.office-name');
  await expect(peer).toHaveText('แพรว');
  await expect(a.locator('.office-name.mine')).toHaveText('ต้น');
  expect(await office.evaluate((c: HTMLCanvasElement) => c.getContext('webgl')?.getError())).toBe(0);
  const before = await peer.evaluate((el) => el.getBoundingClientRect().x);
  await peer.click();
  await expect(a.getByRole('button', { name: 'คุยกับคนนี้' })).toBeVisible();
  await a.keyboard.press('Escape');
  await office.focus();
  await a.keyboard.down('KeyD');
  try {
    await expect.poll(() => peer.evaluate((el) => el.getBoundingClientRect().x)).toBeLessThan(before - 42);
  } finally {
    await a.keyboard.up('KeyD');
  }
  const tag = a.locator('.office-room').filter({ hasText: 'ห้องประชุม' }).first();
  await expect(tag).toBeVisible();
  // Nearby name tags are moved to avoid overlaps and rounded to whole pixels. Use the
  // fixed room signs as landmarks for rotation, including signs leaving the viewport.
  const landmarks = () =>
    a.locator('.office-room').evaluateAll((pins) => pins.map((pin) => [pin.textContent, pin.getAttribute('style')]));
  const at = await landmarks();
  await a.getByRole('button', { name: 'หมุนกล้องขวา' }).click();
  await expect.poll(landmarks).not.toEqual(at);
  await expect(peer).toBeVisible();
  await a.getByRole('button', { name: 'กลับมาที่ตัวฉัน' }).click();
  await view(a).selectOption('map');
  await expect(map).toBeVisible();
  await expect(map).not.toHaveAttribute('data-me', start!);
  // A slow WebKit frame can leave KeyD down long enough to move the desk off screen.
  // Stand in the entrance corridor before projecting the chair into the new view.
  await map.focus();
  await lineUp(a, map, 350, 370);
  const pos = await me(map);
  await view(a).selectOption('office');
  await expect(peer).toBeVisible();
  const box = (await office.boundingBox())!;
  const camera = new OfficeCamera();
  const frame = camera.frame(...pos, box.width, box.height);
  // The third chair in the front row of office-8, at the actual seat height.
  const seat = frame.project(16 + 144 + 8, -18 * 16 + 180 - 10, 7)!;
  await office.click({ position: { x: seat.x, y: seat.y } });
  await a.locator('[data-desk-card]').getByRole('button', { name: 'นั่งทำงาน' }).click();
  await expect(a.locator('.dk.status')).toContainText('กำลังทำงาน');
  await expect(a.locator('.loc b')).toContainText('ออฟฟิศ');
  await a.getByRole('button', { name: 'ซูมเข้า' }).click();
  await a.getByRole('button', { name: 'ไมค์', exact: true }).click();
  await view(a).selectOption('simple');
  await expect(a.locator('.simple-now')).toContainText('ออฟฟิศ');
  await expect(a.getByRole('button', { name: 'ไมค์', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await a.setViewportSize({ width: 390, height: 844 });
  await a.getByRole('button', { name: 'คนออนไลน์' }).click();
  await expect(a.locator('.simple-person')).toContainText('แพรว');
  await expect(b.locator('[data-room][data-shared]').filter({ hasText: 'ออฟฟิศ' }).first().locator('..')).toContainText(
    'ต้น',
  );
  await a.getByRole('button', { name: 'ออกจากห้อง' }).click();
  await expect(a.getByRole('button', { name: 'ไมค์', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(a.locator('.simple-now')).not.toContainText('ออฟฟิศ');
  // A room sign uses the same entry rules as the directory, keeping the 3D camera in the room.
  await view(b).selectOption('office');
  await b.locator('.office-room', { hasText: 'ห้องประชุม' }).first().click();
  await expect(b.locator('.loc b')).toContainText('ห้องประชุม');
  await expect(b.locator('.office-stage canvas')).toBeVisible();
  await expect(a.locator('.simple-person')).toContainText('ห้องประชุม');
  expect(errors).toEqual([]);
});

test('3D office paints a whole scene by day and by night, and hands over to the map when the graphics card is lost', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านสามมิติ', undefined, 'v2', true);
  test.skip(!(await hasWebGL(a)), 'This browser has no WebGL context. The fallback is checked separately.');
  const office = a.locator('.office-stage canvas');
  const page = a.locator('html');
  await view(a).selectOption('office');
  await expect(office).toHaveClass(/ready/, { timeout: 30_000 });
  /** Waits for a picture with rooms, floors and furniture in it instead of one flat colour. */
  const scene = async () => {
    let now = await painted(office);
    await expect(async () => {
      now = await painted(office);
      expect(now.colors).toBeGreaterThan(100);
      expect(now.most).toBeLessThan(0.6);
    }).toPass({ timeout: 30_000 });
    return now;
  };
  /** The signs over the rooms follow the theme of the page, and stay easy to read. */
  const signs = async (night: boolean) => {
    const { dark, contrast } = await sign(a);
    expect(dark).toBe(night);
    expect(contrast).toBeGreaterThan(4.5);
  };
  const first = await scene();
  const mode = await page.getAttribute('data-mode');
  await signs(mode === 'night');
  await a.getByRole('button', { name: 'สลับกลางวันกลางคืน' }).click();
  await expect(page).toHaveAttribute('data-mode', mode === 'day' ? 'night' : 'day');
  await expect
    .poll(
      async () => {
        const { light } = await painted(office);
        return mode === 'day' ? first.light / light : light / first.light;
      },
      { timeout: 30_000 },
    )
    .toBeGreaterThan(1.25);
  await scene();
  await signs(mode === 'day');

  await office.evaluate((c: HTMLCanvasElement) =>
    c.getContext('webgl')!.getExtension('WEBGL_lose_context')!.loseContext(),
  );
  await expect(a.getByText(/เครื่องนี้แสดงออฟฟิศ 3D ไม่ได้/)).toBeVisible();
  await expect(view(a)).toHaveValue('map');
  await expect(a.locator('#wc')).toBeVisible();
  // the next try gets a new drawing surface
  await view(a).selectOption('office');
  await expect(office).toHaveClass(/ready/, { timeout: 30_000 });
  expect(errors).toEqual([]);
});

test('a browser without WebGL gets a usable map and can still choose simple view', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors);
  await a.evaluate(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...args: unknown[]) {
      return type.startsWith('webgl') ? null : Reflect.apply(get, this, [type, ...args]);
    } as typeof get;
  });
  await view(a).selectOption('office');
  await expect(a.getByText(/เครื่องนี้แสดงออฟฟิศ 3D ไม่ได้/)).toBeVisible();
  await expect(view(a)).toHaveValue('map');
  await expect(a.locator('#wc')).toBeVisible();
  await view(a).selectOption('simple');
  await expect(a.locator('.simple-view')).toBeVisible();
  expect(errors).toEqual([]);
});
