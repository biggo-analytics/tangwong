import { expect, type Page, test } from '@playwright/test';
import { OfficeCamera } from '../src/world/office-camera';
import { closePeople, lineUp, me, twoInHouse } from './helpers';

test.afterEach(closePeople);

const view = (p: Page) => p.getByRole('combobox', { name: 'มุมมองบ้าน' });

test('3D office shares the map, people, room and media session with both other views', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'สตูดิโอตั้งวง', undefined, 'v2', true);
  const supported = await a.evaluate(() => !!document.createElement('canvas').getContext('webgl'));
  test.skip(!supported, 'This browser has no WebGL context. The fallback is checked separately.');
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
  await a.getByRole('button', { name: 'กลับไปที่ตัวเอง' }).click();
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
