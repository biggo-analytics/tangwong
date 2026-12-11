import { expect, type Locator, type Page, test } from '@playwright/test';
import { closePeople, DEFAULT_MAP, lineUp, settledView, twoInHouse, upThroughEntrance } from './helpers';

test.afterEach(closePeople);

/**
 * The land is built where each map has its way out. A map v1 house is 59 tiles wide (the old meeting room stands beside it) and has
 * a door in its east wall: land from tile 59. A map v2 house (the smaller under-house) is shut on every side but the entrance in
 * its back wall (x 384..432), so its land goes above it, over the yard, as the office wing's does. The private room sits 1 tile into
 * the land (x), 11 x 10 tiles: its door is the 2 tiles in the middle of the bottom wall, and in v2 it lines up with the entrance.
 */
const LAND = DEFAULT_MAP === 'v2' ? { x: 0, y: -30 } : { x: 59, y: 0 };
const ROOM = DEFAULT_MAP === 'v2' ? { x: 20, y: -28 } : { x: 60, y: 2 };
const DOOR_X = (ROOM.x + 5) * 16;
const DOOR_Y = (ROOM.y + 9) * 16;
/** Standing places along the room's wall (v1: x 985 and 1025 in a room whose door is at x 1040). */
const APART_X = DOOR_X - 55;
const TOGETHER_X = DOOR_X - 15;

const me = async (cv: Locator) => (await cv.getAttribute('data-me'))!.split(',').map(Number) as [number, number];

/** Land and the private room, made over a second connection of the house owner. */
async function buildRoom(page: Page) {
  await page.evaluate(
    async ([x, y, landX, landY]) => {
      const id = location.pathname.split('/')[2];
      const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/houses/${id}/ws`);
      await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
      ws.send(JSON.stringify({ v: 1, t: 'land.add', x: landX, y: landY, w: 64, h: 30 }));
      await new Promise((ok) => setTimeout(ok, 400));
      ws.send(JSON.stringify({ v: 1, t: 'room.prefab', prefab: 'private-work', x, y }));
      await new Promise((ok) => setTimeout(ok, 800));
      ws.close();
    },
    [ROOM.x, ROOM.y, LAND.x, LAND.y],
  );
}

/** Hold a key until a condition on where I stand holds (or a time limit passes). */
async function walk(
  page: Page,
  cv: Locator,
  key: string,
  until: (x: number, y: number) => boolean,
  ms = 15_000,
  run = true,
) {
  if (run) await page.keyboard.down('Shift');
  await page.keyboard.down(key);
  const t0 = Date.now();
  try {
    while (Date.now() - t0 < ms) {
      const [x, y] = await me(cv);
      if (until(x, y)) return;
      await page.waitForTimeout(60);
    }
  } finally {
    await page.keyboard.up(key);
    if (run) await page.keyboard.up('Shift');
  }
}

/** Both people choose the two-person circle (40 px), small enough for the room to hold people out of each other's circle. */
async function smallCircle(page: Page) {
  await page.getByRole('button', { name: 'ตั้งค่าเสียง', exact: true }).first().click();
  await page.getByRole('button', { name: /^สองคน$/ }).click();
  await page.keyboard.press('Escape');
}

/** Walk in through the door of the room (x lined up with the doorway, then up). */
async function enter(page: Page, cv: Locator, zone: string) {
  await upThroughEntrance(page, cv);
  await lineUp(page, cv, DOOR_X - 5, DOOR_X + 5);
  await walk(page, cv, 'ArrowUp', (_x, y) => y <= DOOR_Y - 6, 10_000);
  await walk(page, cv, 'ArrowUp', () => false, 1500);
  await expect(cv).toHaveAttribute('data-zone', zone);
}

test('room voice: "ได้ยินคนใกล้ ๆ" keeps the circle inside a room, and "ปิดไมค์ตอนเดินเข้า" mutes on entering', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเสียงในห้อง');
  const cvA = a.locator('#wc');
  const cvB = b.locator('#wc');
  await smallCircle(a);
  await smallCircle(b);
  await buildRoom(a);
  await expect(cvA).toHaveAttribute('data-rooms', '1');
  await expect(cvB).toHaveAttribute('data-rooms', '1');
  await settledView(cvA);

  // A takes the room and opens ⋯ › เสียงในห้อง: the whole room is the start
  // the room's id is not 1 on a map v2 house (the office wing took the first ids before it was taken back): its zone is read off its row
  const rowA = a.locator('[data-priv]');
  const rowB = b.locator('[data-priv]');
  await expect(rowA).toHaveCount(1);
  const zone = (await rowA.getAttribute('data-room'))!;
  await rowA.getByRole('button', { name: /^จองห้อง/ }).click();
  await rowA.getByRole('button', { name: 'ยืนยันจอง' }).click();
  await expect(rowA).toContainText('ห้องของฉัน');
  await rowA.getByRole('button', { name: 'เมนูของห้อง' }).click();
  const item = rowA.getByRole('menuitem', { name: /เสียงในห้อง/ });
  await expect(item).toContainText('ได้ยินทั้งห้อง');
  // another member has no menu at all
  await expect(rowB.getByRole('button', { name: 'เมนูของห้อง' })).toHaveCount(0);
  await item.click();
  const group = rowA.getByRole('radiogroup', { name: 'เสียงในห้อง' });
  await expect(group.getByRole('radio', { name: /ได้ยินทั้งห้อง/ })).toHaveAttribute('aria-checked', 'true');
  await group.getByRole('radio', { name: /ได้ยินคนใกล้ ๆ/ }).click();
  await expect(group.getByRole('radio', { name: /ได้ยินคนใกล้ ๆ/ })).toHaveAttribute('aria-checked', 'true');
  await rowA.getByRole('button', { name: 'บันทึก' }).click();
  await rowA.getByRole('button', { name: 'เมนูของห้อง' }).click();
  await expect(rowA.getByRole('menuitem', { name: /เสียงในห้อง/ })).toContainText('ได้ยินคนใกล้ ๆ');
  await rowA.getByRole('button', { name: 'เมนูของห้อง' }).click();

  // both walk in (the room is not locked); the pill names the mode
  await enter(a, cvA, zone);
  await expect(a.locator('.loc')).toContainText('ได้ยินคนใกล้ ๆ');
  await enter(b, cvB, zone);
  await expect(b.locator('.loc')).toContainText('ได้ยินคนใกล้ ๆ');

  // inside, standing together they hear each other; A steps away along the wall: still in the room, not heard
  // (the house sends a person's position when they move, so A moves once for B to see where A stands)
  await walk(a, cvA, 'ArrowRight', () => false, 200, false);
  await expect(cvA).toHaveAttribute('data-hearing', /^\d+$/);
  await expect(cvB).toHaveAttribute('data-hearing', /^\d+$/);
  await walk(a, cvA, 'ArrowLeft', (x) => x <= APART_X, 6000, false);
  await expect(cvA).toHaveAttribute('data-zone', zone);
  await expect(cvB).toHaveAttribute('data-zone', zone);
  await expect(cvA).toHaveAttribute('data-hearing', '');
  await expect(cvB).toHaveAttribute('data-hearing', '');
  // and back together: heard again
  await walk(a, cvA, 'ArrowRight', (x) => x >= TOGETHER_X, 6000, false);
  await expect(cvA).toHaveAttribute('data-hearing', /^\d+$/);
  await expect(cvB).toHaveAttribute('data-hearing', /^\d+$/);

  // B goes out through the door and A comes to the doorway inside: a few steps apart, but one is out of the room.
  // Both stop in a narrow band: "walk until past a mark" lets go one slow position read late (WebKit on CI: B went 30 px
  // past the mark, and A, walking down to within 34 px of him, left the room through the door), so line up on the bands.
  await lineUp(b, cvB, DOOR_Y + 14, DOOR_Y + 20, 'y');
  await expect(cvB).not.toHaveAttribute('data-zone', zone);
  await lineUp(a, cvA, DOOR_X - 5, DOOR_X + 5);
  const [ox, oy] = await me(cvB);
  // the room's floor ends at DOOR_Y (the bottom wall's row): stay above it, within 34 px of B
  await lineUp(a, cvA, oy - 30, DOOR_Y - 3, 'y');
  await expect(cvA).toHaveAttribute('data-zone', zone);
  expect(Math.hypot(...((await me(cvA)).map((v, i) => v - [ox, oy][i]!) as [number, number]))).toBeLessThan(40);
  await a.waitForTimeout(1200);
  await expect(cvB).toHaveAttribute('data-hearing', '');
  await expect(cvA).toHaveAttribute('data-hearing', '');
  await expect(b.locator('.loc')).not.toContainText('ได้ยินคนใกล้ ๆ');

  // back to the whole room: the setting reaches everybody; the mic mutes on entering when asked
  await rowA.getByRole('button', { name: 'เมนูของห้อง' }).click();
  await rowA.getByRole('menuitem', { name: /เสียงในห้อง/ }).click();
  await rowA.getByRole('radio', { name: /ได้ยินทั้งห้อง/ }).click();
  await rowA.getByRole('checkbox', { name: 'ปิดไมค์ตอนเดินเข้า' }).check();
  await rowA.getByRole('button', { name: 'บันทึก' }).click();
  await rowA.getByRole('button', { name: 'เมนูของห้อง' }).click();
  await expect(rowA.getByRole('menuitem', { name: /เสียงในห้อง/ })).toContainText('ได้ยินทั้งห้อง · ปิดไมค์ตอนเข้า');
  await rowA.getByRole('button', { name: 'เมนูของห้อง' }).click();

  // B opens the mic outside, walks in: the mic goes off by itself, once; B turns it back on inside
  const mic = b.getByRole('button', { name: 'ไมค์', exact: true });
  await mic.click();
  await expect(mic).toHaveAttribute('aria-pressed', 'true');
  await enter(b, cvB, zone);
  await expect(mic).toHaveAttribute('aria-pressed', 'false');
  await expect(mic).toContainText('ปิดไมค์');
  await b.waitForTimeout(800);
  await mic.click();
  await expect(mic).toHaveAttribute('aria-pressed', 'true');
  await b.waitForTimeout(1200);
  await expect(mic).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('shared room: staff change its voice from its card (⋯ has only เสียงในห้อง); a member sees the chips but no ⋯', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านห้องรวม');
  await a.evaluate(
    async ([landX, landY]: [number, number]) => {
      const id = location.pathname.split('/')[2];
      const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/houses/${id}/ws`);
      await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
      ws.send(JSON.stringify({ v: 1, t: 'land.add', x: landX, y: landY, w: 64, h: 30 }));
      await new Promise((ok) => setTimeout(ok, 400));
      ws.send(JSON.stringify({ v: 1, t: 'room.prefab', prefab: 'pantry', x: landX + 3, y: landY + 14 }));
      await new Promise((ok) => setTimeout(ok, 800));
      ws.close();
    },
    [LAND.x, LAND.y] as [number, number],
  );
  const cardA = a.locator('[data-shared]');
  const cardB = b.locator('[data-shared]');
  await expect(cardA).toHaveCount(1);
  await expect(cardB).toHaveCount(1);
  // under the "ห้องรวม" heading, nobody inside, no chip for the default
  await expect(a.locator('.room-grp', { hasText: 'ห้องรวม' })).toBeVisible();
  await expect(cardA).toContainText('แพนทรี');
  await expect(cardA).toContainText('ตอนนี้ไม่มีใครอยู่');
  await expect(cardA.locator('.chip')).toHaveCount(0);

  // a member has no ⋯ on it
  await expect(cardB.getByRole('button', { name: 'เมนูของห้อง' })).toHaveCount(0);

  // staff: the menu has no header block, just the voice item
  await cardA.getByRole('button', { name: 'เมนูของห้อง' }).click();
  const menu = cardA.getByRole('menu');
  await expect(menu.locator('.pm-h')).toHaveCount(0);
  await expect(menu.getByRole('menuitem')).toHaveCount(1);
  const item = menu.getByRole('menuitem', { name: /เสียงในห้อง/ });
  await expect(item).toContainText('ได้ยินทั้งห้อง');
  await item.click();
  await cardA.getByRole('radio', { name: /ได้ยินคนใกล้ ๆ/ }).click();
  await cardA.getByRole('checkbox', { name: 'ปิดไมค์ตอนเดินเข้า' }).check();
  await cardA.getByRole('button', { name: 'บันทึก' }).click();

  // the chips reach everybody
  for (const p of [a, b]) {
    const c = p.locator('[data-shared]');
    await expect(c.locator('.chip')).toHaveText(['ได้ยินคนใกล้ ๆ', 'ปิดไมค์อัตโนมัติ']);
  }
  await cardA.getByRole('button', { name: 'เมนูของห้อง' }).click();
  await expect(cardA.getByRole('menuitem', { name: /เสียงในห้อง/ })).toContainText('ได้ยินคนใกล้ ๆ · ปิดไมค์ตอนเข้า');
  expect(errors).toEqual([]);
});
