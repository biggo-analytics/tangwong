import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { roomFloor } from '@tangwong/protocol';
import { closePeople, houseTool, onboard, person, settledView } from './helpers';

test.afterEach(closePeople);

async function soloHouse(browser: Browser, errors: string[], name: string) {
  const p = await person(await browser.newContext(), errors);
  await p.goto('/');
  await onboard(p, 'ต้น');
  await p.getByLabel('ชื่อบ้าน').fill(name);
  await p.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await p.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(p.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  return p;
}

/** Send messages over a second connection of this person (so that they are not drops made on this screen). */
async function send(page: Page, msgs: object[]) {
  await page.evaluate(async (list) => {
    const id = location.pathname.split('/')[2];
    const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/houses/${id}/ws`);
    await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
    for (const m of list) {
      ws.send(JSON.stringify({ v: 1, ...m }));
      await new Promise((ok) => setTimeout(ok, 450));
    }
    ws.close();
  }, msgs);
}

/** A point on screen for a spot on the map (map px), once the camera stands still. */
async function mp(cv: Locator, wx: number, wy: number) {
  const [left, top, sc] = (await settledView(cv)).split(',').map(Number) as [number, number, number];
  return { x: left + wx * sc, y: top + wy * sc };
}

/** Pan the free camera (arrow keys) until a map point is near the middle of what the side panel leaves. */
async function panTo(page: Page, cv: Locator, wx: number, wy: number) {
  const box = (await cv.boundingBox())!;
  for (let i = 0; i < 60; i++) {
    const p = await mp(cv, wx, wy);
    const key =
      p.x < box.x + box.width * 0.2
        ? 'ArrowLeft'
        : p.x > box.x + box.width * 0.45
          ? 'ArrowRight'
          : p.y < box.y + box.height * 0.4
            ? 'ArrowUp'
            : p.y > box.y + box.height * 0.7
              ? 'ArrowDown'
              : null;
    if (!key) return;
    await page.keyboard.down(key);
    await page.waitForTimeout(100);
    await page.keyboard.up(key);
  }
}

async function drag(page: Page, cv: Locator, from: [number, number], to: [number, number]) {
  const a = await mp(cv, ...from);
  const b = await mp(cv, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
}

const ROOM = { x: 62, y: 2, w: 16, h: 12 };
const floor = roomFloor(ROOM);
/** The room's south wall, and the doorway in it. */
const WALL = (ROOM.y + ROOM.h - 1) * 16;
const DOOR_X = (ROOM.x + 6) * 16;
const TABLE = { x: DOOR_X - 16, y: WALL - 64, w: 64, h: 30 };

test('a table dropped over the only door warns, and moves to the nearest free spot', async ({ browser }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  const a = await soloHouse(browser, errors, 'บ้านทางเดิน');
  const cv = a.locator('#wc');
  await send(a, [
    { t: 'land.add', x: 59, y: 0, w: 40, h: 20 },
    { t: 'room.add', ...ROOM },
    { t: 'door.toggle', x: ROOM.x + 6, y: ROOM.y + ROOM.h - 1 },
    { t: 'decor.add', item: 'floor-chair', x: (floor.x + 1) * 16, y: (floor.y + 3) * 16 },
    { t: 'decor.add', item: 'table-wood', ...TABLE },
  ]);
  await expect(cv).toHaveAttribute('data-rooms', '1');
  await expect(cv).toHaveAttribute('data-decor', '2');
  await houseTool(a, 'แต่งบ้าน');
  await expect(a.locator('aside.decor')).toBeVisible();
  await panTo(a, cv, DOOR_X, WALL - 40);

  const card = a.locator('[data-walk-card]');
  const middle: [number, number] = [TABLE.x + TABLE.w / 2, TABLE.y - 12];
  const doorway: [number, number] = [middle[0], WALL - 12];
  await expect(card).toHaveCount(0);
  await drag(a, cv, middle, doorway);
  await expect(card).toContainText('ตรงนี้ปิดทางเดิน');
  await expect(card).toContainText('เดินไม่ถึงประตู 1 บาน และ ที่นั่ง 1 ที่');
  await expect(cv).toHaveAttribute('data-walkway', '1,1');

  await card.getByRole('button', { name: 'ย้ายไปที่ว่างใกล้สุด' }).click();
  await expect(card).toHaveCount(0);
  await expect(cv).toHaveAttribute('data-walkway', '');
  await expect(a.getByText('ย้ายให้แล้ว')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a table placed from the catalog over the door warns, and can be left there', async ({ browser }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  const a = await soloHouse(browser, errors, 'บ้านปล่อยไว้');
  const cv = a.locator('#wc');
  await send(a, [
    { t: 'land.add', x: 59, y: 0, w: 40, h: 20 },
    { t: 'room.add', ...ROOM },
    { t: 'door.toggle', x: ROOM.x + 6, y: ROOM.y + ROOM.h - 1 },
  ]);
  await expect(cv).toHaveAttribute('data-rooms', '1');
  await houseTool(a, 'แต่งบ้าน');
  const panel = a.locator('aside.decor');
  await expect(panel).toBeVisible();
  await panTo(a, cv, DOOR_X, WALL - 40);

  await panel.getByLabel('ค้นหาของแต่งบ้าน').fill('table-wood');
  await panel.getByRole('button', { name: 'โต๊ะยืดได้ ลายไม้', exact: true }).click();
  await expect(cv).toHaveAttribute('data-placing', '1');
  const spot = await mp(cv, DOOR_X + 16, WALL - 19);
  await a.mouse.move(spot.x, spot.y);
  await expect(cv).toHaveAttribute('data-decor-ghost', 'ok');
  await a.mouse.click(spot.x, spot.y);

  const card = a.locator('[data-walk-card]');
  await expect(card).toContainText('เดินไม่ถึงประตู 1 บาน');
  await card.getByRole('button', { name: 'ปล่อยไว้' }).click();
  await expect(card).toHaveCount(0);
  await expect(cv).toHaveAttribute('data-walkway', '');
  await expect(cv).toHaveAttribute('data-decor', '1');
  expect(errors).toEqual([]);
});
