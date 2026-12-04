import { expect, type Locator, type Page, test } from '@playwright/test';
import { closePeople, houseTool, lineUp, settledView, twoInHouse } from './helpers';

test.afterEach(closePeople);

// pictures of the screens (look at them after changing the owner, plate or knock screens)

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

/** The room sits at tile (60, 2), 11 × 10: its door is the 2 tiles at x 64..65 in the bottom wall (row 11). */
const ROOM = { x: 60, y: 2 };
const DOOR_X = (ROOM.x + 5) * 16;
const DOOR_Y = (ROOM.y + 9) * 16;

test('room ownership: claim, name plate, lock, knock at the door, let in, stay, walk out and knock again, "ไว้ก่อน"', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเจ้าของห้อง');
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');
  await addLand(a, 59, 0, 64, 30);
  await expect(cv).toHaveAttribute('data-land', '1');
  await expect(cvB).toHaveAttribute('data-land', '1');

  // A places a private room (ห้องพร้อมใช้) near the first house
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

  // vacant: a plate "ว่าง · ให้จอง" over the door for both, and a card with the claim button in the room list
  await expect(cv).toHaveAttribute('data-plates', '1:vacant:ว่าง · ให้จอง');
  await expect(cvB).toHaveAttribute('data-plates', '1:vacant:ว่าง · ให้จอง');
  const rowA = a.locator('[data-priv="1"]');
  const rowB = b.locator('[data-priv="1"]');
  await expect(rowB).toContainText('ยังไม่มีเจ้าของ');

  // A takes it in one tap and a confirm; the plate reads "ห้องของต้น" for both
  // the card is one line: a small "จอง" link (named after the room for screen readers), then the menu
  await expect(rowA.getByRole('button', { name: /^จองห้อง/ })).toHaveText('จอง');
  await rowA.getByRole('button', { name: /^จองห้อง/ }).click();
  await rowA.getByRole('button', { name: 'ยืนยันจอง' }).click();
  await expect(cv).toHaveAttribute('data-plates', '1:open:ห้องของต้น');
  await expect(cvB).toHaveAttribute('data-plates', '1:open:ห้องของต้น');
  await expect(rowA).toContainText('ห้องของฉัน');
  // another member cannot take it
  await expect(rowB.getByRole('button', { name: /^จองห้อง/ })).toHaveCount(0);
  // the owner locks it from the room list
  await rowA.getByRole('button', { name: 'ล็อก', exact: true }).click();
  await expect(cv).toHaveAttribute('data-plates', '1:locked:ห้องของต้น');
  await expect(cvB).toHaveAttribute('data-plates', '1:locked:ห้องของต้น');
  await expect(rowB).toContainText('ล็อก');
  await expect(a.locator('[data-locked="1"]')).toContainText('ล็อกอยู่');

  // B walks over to the door and is stopped; the card offers to knock
  await expect(cvB).toHaveAttribute('data-zone', 'yard');
  await lineUp(b, cvB, DOOR_X - 5, DOOR_X + 5);
  await walk(b, cvB, 'ArrowUp', (_x, y) => y <= DOOR_Y - 6, 10_000);
  await walk(b, cvB, 'ArrowUp', () => false, 1500);
  expect((await me(cvB))[1]).toBeGreaterThan(DOOR_Y - 14);
  await expect(cvB).not.toHaveAttribute('data-zone', 'rm1');
  const visit = b.locator('[data-bump="1"]');
  await expect(visit).toContainText('ห้องของต้นล็อกอยู่');
  await expect(visit).toContainText('เคาะประตูให้ต้นรู้');
  await b.waitForTimeout(400);

  // knock: B waits, A gets a card under the bell with a knocking sound
  await visit.getByRole('button', { name: 'เคาะประตู' }).click();
  await expect(b.locator('[data-knocked="wait"]')).toContainText('รอต้นตอบ');
  const card = a.locator('[data-knock]');
  await expect(card).toContainText('แพรวเคาะประตูห้องคุณ');
  await expect(card).toContainText('ห้องของต้น');
  await expect(a.locator('body')).toHaveAttribute('data-last-sfx', 'knock');
  await a.waitForTimeout(400);

  // A lets her in: B sees it and walks in; once inside she can stay
  await card.getByRole('button', { name: 'ให้เข้า' }).click();
  const allowed = b.locator('[data-knocked="allow"]');
  await expect(allowed).toContainText('ต้นเปิดให้แล้ว เดินเข้าได้ 5 นาที');
  await b.waitForTimeout(300);
  await walk(b, cvB, 'ArrowUp', () => false, 1800);
  await expect(cvB).toHaveAttribute('data-zone', 'rm1');
  await b.waitForTimeout(1500);
  await expect(cvB).toHaveAttribute('data-zone', 'rm1');

  // she walks out, and the way back is shut again until she knocks
  await walk(b, cvB, 'ArrowDown', (_x, y) => y >= DOOR_Y + 40, 8000);
  await expect(cvB).not.toHaveAttribute('data-zone', 'rm1');
  await walk(b, cvB, 'ArrowUp', () => false, 2500);
  await expect(cvB).not.toHaveAttribute('data-zone', 'rm1');
  await expect(b.locator('[data-bump="1"]')).toBeVisible();

  // "ไว้ก่อน": B hears that A is busy and may knock again only after a minute
  await b.locator('[data-bump="1"]').getByRole('button', { name: 'เคาะประตู' }).click();
  await a.locator('[data-knock]').getByRole('button', { name: 'ไว้ก่อน' }).click();
  const denied = b.locator('[data-knocked="deny"]');
  await expect(denied).toContainText('ต้นไม่สะดวกตอนนี้');
  await expect(denied).toContainText('1 นาที');
  await b.waitForTimeout(300);
  // knocking again at once (from the room list) is refused with the wait
  await rowB.getByRole('button', { name: 'เคาะประตู' }).click();
  await expect(b.getByText(/เคาะซ้ำได้อีกครั้งใน \d+ วินาที/)).toBeVisible();
  await walk(b, cvB, 'ArrowUp', () => false, 1500);
  await expect(cvB).not.toHaveAttribute('data-zone', 'rm1');

  // the owner's own menu (the ⋯ of the room card)
  await rowA.getByRole('button', { name: 'เมนูของห้อง' }).click();
  await expect(rowA.getByRole('menu')).toContainText('ปล่อยห้อง');
  // the menu opens inside the card, under its top line (not floating somewhere on the page)
  const rowBox = (await rowA.boundingBox())!;
  const menuBox = (await rowA.getByRole('menu').boundingBox())!;
  expect(menuBox.y).toBeGreaterThan(rowBox.y);
  expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(rowBox.y + rowBox.height + 1);
  expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(rowBox.x + rowBox.width + 1);
  // one menu item for handing the room over, whatever the old names were
  await expect(rowA.getByRole('menuitem', { name: /ยกห้องให้/ })).toHaveCount(1);
  await expect(rowA.getByRole('menu')).not.toContainText('โอนให้');
  await expect(rowA.getByRole('menu')).not.toContainText('มอบห้องให้');
  await rowA.getByRole('menu').scrollIntoViewIfNeeded();
  await a.waitForTimeout(300);
  // unlock from the corner card lets B walk in with no knock
  await a.keyboard.press('Escape');
  await a.locator('[data-locked="1"]').getByRole('button', { name: 'ปลดล็อก' }).click();
  await expect(cvB).toHaveAttribute('data-plates', '1:open:ห้องของต้น');
  await walk(b, cvB, 'ArrowUp', () => false, 2500);
  await expect(cvB).toHaveAttribute('data-zone', 'rm1');
  expect(errors).toEqual([]);
});

test('the name plate is tappable: a card to reserve, lock and knock right at the door', async ({ browser }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านป้ายกดได้');
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');
  await addLand(a, 59, 0, 64, 30);
  await expect(cv).toHaveAttribute('data-land', '1');
  await houseTool(a, 'สร้างห้อง');
  const panel = a.locator('aside.build');
  await panel.getByRole('button', { name: 'ห้องพร้อมใช้', exact: true }).click();
  await cv.hover();
  for (let i = 0; i < 6; i++) await a.mouse.wheel(0, 200);
  await panel.locator('[data-prefab="private-work"]').click();
  await panTo(a, cv, ROOM.x + 5, ROOM.y + 5);
  const spot = await tilePt(cv, ROOM.x + 5, ROOM.y + 5);
  await a.mouse.move(spot.x, spot.y);
  await a.mouse.click(spot.x, spot.y);
  await panel.getByRole('button', { name: 'ยืนยัน', exact: true }).click();
  await expect(cvB).toHaveAttribute('data-rooms', '1');
  await panel.getByRole('button', { name: 'เสร็จ' }).click();
  // A walks to the door and taps the vacant plate
  const toDoor = async (page: Page) => {
    const c = page.locator('#wc');
    await lineUp(page, c, DOOR_X - 5, DOOR_X + 5);
    await walk(page, c, 'ArrowUp', (_x, y) => y <= DOOR_Y + 30, 10_000);
  };
  await toDoor(a);
  await toDoor(b);
  const tapPlate = async (page: Page) => {
    const c = page.locator('#wc');
    await expect(c).toHaveAttribute('data-plate-pt', /^1:\d+,\d+$/);
    const [x, y] = (await c.getAttribute('data-plate-pt'))!.slice(2).split(',').map(Number) as [number, number];
    await page.mouse.click(x, y);
  };
  await tapPlate(a);
  const card = a.locator('[data-plate-card="1"]');
  await expect(card).toContainText('ว่าง');
  await card.getByRole('button', { name: /^จองห้อง/ }).click();
  await card.getByRole('button', { name: 'ยืนยันจอง' }).click();
  await expect(cv).toHaveAttribute('data-plates', '1:open:ห้องของต้น');
  await expect(card).toContainText('ห้องของฉัน');
  // the owner locks it from the same card
  await card.getByRole('button', { name: 'ล็อก', exact: true }).click();
  await expect(cvB).toHaveAttribute('data-plates', '1:locked:ห้องของต้น');
  await a.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  // a visitor taps the plate of the locked room: a card with "เคาะประตู"
  await tapPlate(b);
  const cardB = b.locator('[data-plate-card="1"]');
  await expect(cardB).toContainText('ล็อก');
  await expect(cardB.getByRole('button', { name: 'เคาะประตู' })).toBeVisible();
  expect(errors).toEqual([]);
});
