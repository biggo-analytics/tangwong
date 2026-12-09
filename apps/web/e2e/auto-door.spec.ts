import { expect, type Locator, type Page, test } from '@playwright/test';
import { houseRect, planById } from '@tangwong/protocol';
import { closePeople, DEFAULT_MAP, houseTool, lineUp, removeWing, settledView, twoInHouse } from './helpers';

test.afterEach(closePeople);

// pictures of the doors (look at them after changing the face, the door sheet or the door rules)

/** Client coordinates of the middle of a map tile; waits until the camera has stopped gliding. */
async function tilePt(cv: Locator, tx: number, ty: number) {
  const view = await settledView(cv);
  const [left, top, sc] = view.split(',').map(Number) as [number, number, number];
  return { x: left + (tx + 0.5) * 16 * sc, y: top + (ty + 0.5) * 16 * sc, sc, left, top };
}

/** Pan the free camera (arrow keys) until a map tile sits well inside the canvas, clear of the side panel. */
async function panTo(page: Page, cv: Locator, tx: number, ty: number) {
  const box = (await cv.boundingBox())!;
  for (let i = 0; i < 40; i++) {
    const p = await tilePt(cv, tx, ty);
    const key =
      p.x < box.x + 120
        ? 'ArrowLeft'
        : p.x > box.x + box.width - 420
          ? 'ArrowRight'
          : p.y < box.y + 90
            ? 'ArrowUp'
            : p.y > box.y + box.height - 120
              ? 'ArrowDown'
              : null;
    if (!key) return;
    await page.keyboard.down(key);
    await page.waitForTimeout(160);
    await page.keyboard.up(key);
  }
}

/** Pan with the arrow keys until a tile is in the middle of the part of the canvas the side panel leaves free. */
async function centerOn(page: Page, cv: Locator, tx: number, ty: number) {
  const box = (await cv.boundingBox())!;
  const goal = { x: box.x + (box.width - 330) / 2, y: box.y + box.height / 2 };
  for (let i = 0; i < 80; i++) {
    const p = await tilePt(cv, tx, ty);
    const key =
      p.x < goal.x - 25
        ? 'ArrowLeft'
        : p.x > goal.x + 25
          ? 'ArrowRight'
          : p.y < goal.y - 25
            ? 'ArrowUp'
            : p.y > goal.y + 25
              ? 'ArrowDown'
              : null;
    if (!key) return;
    await page.keyboard.down(key);
    await page.waitForTimeout(70);
    await page.keyboard.up(key);
  }
}

/** Land made over a second connection of the owner (drawing land by hand is covered by rooms.spec). */
async function addLand(page: Page, x: number, y: number, w: number, h: number) {
  await page.evaluate(
    async ([x, y, w, h]) => {
      const id = location.pathname.split('/')[2];
      const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/houses/${id}/ws`);
      await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
      ws.send(JSON.stringify({ v: 1, t: 'land.add', x, y, w, h }));
      await new Promise((ok) => setTimeout(ok, 300));
      ws.close();
    },
    [x, y, w, h],
  );
}

const me = async (cv: Locator) => (await cv.getAttribute('data-me'))!.split(',').map(Number) as [number, number];

/** Hold a key until a condition on where I stand holds (or a time limit passes). */
async function walk(page: Page, cv: Locator, key: string, until: (x: number, y: number) => boolean, ms = 25_000) {
  await page.keyboard.down('Shift');
  await page.keyboard.down(key);
  const t0 = Date.now();
  try {
    while (Date.now() - t0 < ms) {
      const [x, y] = await me(cv);
      if (until(x, y)) return;
      await page.waitForTimeout(80);
    }
  } finally {
    await page.keyboard.up(key);
    await page.keyboard.up('Shift');
  }
}

/** The room sits at tile (60, 2), 11 × 10: its door is the 2 tiles at x 64..65 in the bottom wall, in the tall face below. */
// (on map v2 the room stands on the land just above the house, its door straight over the entrance in the back wall
// (x 384..432), so a person walks up out of the under-house and through the door; on v1 it stands east of the house)
const V2 = DEFAULT_MAP === 'v2';
const HOUSE_W = houseRect({ map: DEFAULT_MAP }).w;
// (v2: the room's door is over the entrance in the under-house's back wall, x 336..384: the wall either side is solid)
const ROOM = V2 ? { x: 17, y: -12 } : { x: HOUSE_W + 1, y: 2 };
const LAND = V2 ? { x: 15, y: -14, w: 15, h: 14 } : { x: HOUSE_W, y: 0, w: 64, h: 30 };
/** The zone of someone standing in front of the door: the yard on v1, the under-house on v2. */
// (a room's zone is rm<id>; on v2 the removed wing used the first ids)
const ROOM_ZONE = V2 ? /^rm\d+$/ : 'rm1';
const OUTSIDE = V2 ? 'under' : 'yard';
const DOOR_X = (ROOM.x + 5) * 16;
/** The top of the tall face = the cap line of the door (the room's bottom edge). */
const FACE_TOP = (ROOM.y + 10) * 16;

const doorFrame = async (cv: Locator) => Number(((await cv.getAttribute('data-doorf')) ?? '').split(':')[1] ?? 0);

async function placeRoom(a: Page, cv: Locator, cvB: Locator) {
  await addLand(a, LAND.x, LAND.y, LAND.w, LAND.h);
  await expect(cv).toHaveAttribute('data-land', '1');
  await expect(cvB).toHaveAttribute('data-land', '1');
  await houseTool(a, 'สร้างห้อง');
  const panel = a.locator('aside.build');
  await panel.getByRole('button', { name: 'ห้องพร้อมใช้', exact: true }).click();
  await cv.hover();
  for (let i = 0; i < 6; i++) await a.mouse.wheel(0, 200);
  await panel.locator('[data-prefab="private-work"]').click();
  await panTo(a, cv, ROOM.x + 5, ROOM.y + 5);
  const spot = await tilePt(cv, ROOM.x + 5, ROOM.y + 5);
  await a.mouse.move(spot.x, spot.y);
  await expect(cv).toHaveAttribute('data-ghost', `prefab:${ROOM.x},${ROOM.y},11,10:ok:0`);
  await a.mouse.click(spot.x, spot.y);
  await panel.getByRole('button', { name: 'ยืนยัน', exact: true }).click();
  await expect(cv).toHaveAttribute('data-rooms', '1');
  await expect(cvB).toHaveAttribute('data-rooms', '1');
  await panel.getByRole('button', { name: 'เสร็จ' }).click();
}

test('an unlocked door opens when someone comes near, lets them through, closes behind them, and a friend sees it open', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านประตูอัตโนมัติ');
  // (a new v2 house starts with the wing placed: this spec starts from bare land)
  if (DEFAULT_MAP === 'v2') await removeWing(a, b);
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');
  await placeRoom(a, cv, cvB);
  // the door is shut and the face under the room is a wall: nobody has come near
  await expect(cv).toHaveAttribute('data-doorf', /^\d+s:0$/);
  await expect(cvB).toHaveAttribute('data-doorf', /^\d+s:0$/);

  // the friend stands within the house's interest radius (640 px) of the door: positions are only sent to those near
  // (a v2 house is narrower and its spawn is already within it)
  if (DEFAULT_MAP === 'v1') await walk(b, cvB, 'ArrowRight', (x) => x >= 640);
  // A walks to the door (the way the owner's room spec does: along the yard, then up under the door)
  await lineUp(a, cv, DOOR_X - 5, DOOR_X + 5);
  await a.keyboard.down('ArrowUp');
  const seen: number[] = [];
  const t0 = Date.now();
  let atDoor = false;
  while (Date.now() - t0 < 12_000 && !atDoor) {
    seen.push(await doorFrame(cv));
    // stop once the door is wide open (a walker is held up by the shut door until it is)
    atDoor = seen[seen.length - 1] === 7;
    await a.waitForTimeout(30);
  }
  await a.keyboard.up('ArrowUp');
  // it opened by itself while A came up to it
  expect(Math.max(...seen)).toBe(7);
  // and the friend, far away, sees the same door open from A's position
  await expect(cvB).toHaveAttribute('data-doorf', /^\d+s:7$/);
  await a.waitForTimeout(250);

  // A walks through: up into the doorway and on into the room
  await walk(a, cv, 'ArrowUp', () => false, 2500);
  await expect(cv).toHaveAttribute('data-zone', ROOM_ZONE);
  // standing in the doorway the door stays open (never on someone in it): walk back down into it, slowly
  await a.keyboard.down('ArrowDown');
  const tw = Date.now();
  while (Date.now() - tw < 6000) {
    const [, y] = await me(cv);
    if (y >= FACE_TOP + 22) break;
    await a.waitForTimeout(25);
  }
  await a.keyboard.up('ArrowDown');
  await a.waitForTimeout(900);
  expect(await doorFrame(cv)).toBe(7);

  // A goes into the room and away from the door: it closes behind her
  await walk(a, cv, 'ArrowUp', (_x, y) => y <= (ROOM.y + 7) * 16, 5000);
  await expect(cv).toHaveAttribute('data-doorf', /^\d+s:0$/, { timeout: 6000 });
  await expect(cvB).toHaveAttribute('data-doorf', /^\d+s:0$/);
  expect(errors).toEqual([]);
});

test('a locked door stays shut and solid, and walking into it shows the knock card', async ({ browser }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านประตูล็อก');
  // (a new v2 house starts with the wing placed: this spec starts from bare land)
  if (DEFAULT_MAP === 'v2') await removeWing(a, b);
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');
  await placeRoom(a, cv, cvB);
  const rowA = a.locator('[data-priv]');
  await rowA.getByRole('button', { name: /^จองห้อง/ }).click();
  await rowA.getByRole('button', { name: 'ยืนยันจอง' }).click();
  await expect(cvB).toHaveAttribute('data-plates', /^\d+:open:ห้องของต้น$/);
  await rowA.getByRole('button', { name: 'ล็อก', exact: true }).click();
  await expect(cvB).toHaveAttribute('data-plates', /^\d+:locked:ห้องของต้น$/);

  // B walks up to the door: it never opens, it is solid, and the knock card comes up
  await expect(cvB).toHaveAttribute('data-zone', OUTSIDE);
  await lineUp(b, cvB, DOOR_X - 5, DOOR_X + 5);
  // walk up into the door until it holds B and the knock card comes up (a slow browser walks fewer pixels per second,
  // so walking for a fixed time could stop short of the door), then keep pushing a moment: it must still hold
  await b.keyboard.down('Shift');
  await b.keyboard.down('ArrowUp');
  try {
    await expect(b.locator('[data-bump]')).toBeVisible({ timeout: 25_000 });
    await b.waitForTimeout(600);
  } finally {
    await b.keyboard.up('ArrowUp');
    await b.keyboard.up('Shift');
  }
  const [, y] = await me(cvB);
  expect(y).toBeGreaterThan(FACE_TOP + 32);
  expect(await doorFrame(cvB)).toBe(0);
  expect(await doorFrame(cv)).toBe(0);
  await expect(cvB).not.toHaveAttribute('data-zone', ROOM_ZONE);
  await expect(b.locator('[data-bump]')).toContainText('ห้องของต้นล็อกอยู่');
  await b.waitForTimeout(500);

  // the owner may still go through her own door
  await lineUp(a, cv, DOOR_X - 5, DOOR_X + 5);
  // walk until she is through the door (a slow browser walks fewer pixels per second, so a fixed time is not enough)
  await walk(a, cv, 'ArrowUp', (_x, y) => y < FACE_TOP - 16, 20_000);
  await expect(cv).toHaveAttribute('data-zone', ROOM_ZONE);
  expect(errors).toEqual([]);
});

/** Send one message to the house over a second connection of the owner. */
async function sendOnce(page: Page, msg: object) {
  await page.evaluate(async (m) => {
    const id = location.pathname.split('/')[2];
    const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/houses/${id}/ws`);
    await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
    ws.send(JSON.stringify({ v: 1, ...m }));
    await new Promise((ok) => setTimeout(ok, 600));
    ws.close();
  }, msg);
}

test('the office wing in a fresh house: every room has its tall face and an automatic door, the lower rooms across the 4-tile corridor', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const plan = planById('office-wing', DEFAULT_MAP)!;
  const { a } = await twoInHouse(browser, errors, 'บ้านผังประตู');
  // (a new v2 house starts with the wing placed: this spec starts from bare land)
  if (DEFAULT_MAP === 'v2') await removeWing(a);
  await a.setViewportSize({ width: 2400, height: 900 });
  const cv = a.locator('#wc');
  await sendOnce(a, { t: 'room.plan', plan: plan.id });
  await expect(cv).toHaveAttribute('data-rooms', String(plan.rooms.length));
  // one automatic door per room with a door (11 in v1, 10 in v2 and the pantry's and the bath's side doors), each one shut
  const frames = ((await cv.getAttribute('data-doorf')) ?? '').split(';');
  expect(frames).toHaveLength(plan.rooms.length);
  expect(frames.filter((f) => /\d[we]:/.test(f))).toHaveLength(V2 ? 2 : 0);
  expect(frames.every((f) => f.endsWith(':0'))).toBe(true);
  expect(frames.filter((f) => f.includes('s:'))).toHaveLength(V2 ? 8 : 7);
  expect(frames.filter((f) => f.includes('n:'))).toHaveLength(V2 ? 2 : 4);

  await houseTool(a, 'สร้างห้อง');
  await a.getByRole('button', { name: 'เลื่อนดูแผนที่' }).click();
  // the middle of the wing in v1 (108, 24); in v2 the top corridor under the work rooms
  const mid = V2 ? { x: 18, y: -20 } : { x: 108, y: 24 };
  await centerOn(a, cv, mid.x, mid.y);
  await a.waitForTimeout(600);
  // close up on the corridor: an upper room's door (south) and the lower room's door (north) face each other
  await cv.hover();
  for (let i = 0; i < 16; i++) {
    if (Number((await cv.getAttribute('data-view'))!.split(',')[2]) >= 3.4) break;
    await a.mouse.wheel(0, -120);
    await a.waitForTimeout(150);
  }
  await centerOn(a, cv, mid.x + 7, mid.y);
  await a.waitForTimeout(600);
  expect(errors).toEqual([]);
});
