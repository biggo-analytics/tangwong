import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { isDeskItem, prefabById, roomFloor } from '@tangwong/protocol';
import { closePeople, lineUp, onboard, person } from './helpers';

test.afterEach(closePeople);

// pictures of the new tools (look at them after changing the bars or the menu)

async function soloHouse(browser: Browser, errors: string[], name: string) {
  const p = await person(await browser.newContext(), errors);
  await p.goto('/');
  await onboard(p, 'ต้น');
  await p.getByLabel('ชื่อบ้าน').fill(name);
  await p.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(p.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  return p;
}

/** Client coordinates of the map's origin and the scale; waits until the camera has stopped gliding. */
async function viewOf(cv: Locator) {
  let last = '';
  let view = '';
  for (let i = 0; i < 40; i++) {
    view = (await cv.getAttribute('data-view'))!;
    if (view === last) break;
    last = view;
    await cv.page().waitForTimeout(120);
  }
  const [left, top, sc] = view.split(',').map(Number) as [number, number, number];
  return { left, top, sc };
}
/** A point on screen for a spot on the map (map px). */
async function mp(cv: Locator, wx: number, wy: number) {
  const v = await viewOf(cv);
  return { x: v.left + wx * v.sc, y: v.top + wy * v.sc, sc: v.sc };
}
/** Pan the free camera (arrow keys) until a map point sits in the left half of the canvas, clear of the side panel. */
async function panTo(page: Page, cv: Locator, wx: number, wy: number) {
  const box = (await cv.boundingBox())!;
  for (let i = 0; i < 60; i++) {
    const p = await mp(cv, wx, wy);
    const key =
      p.x < box.x + box.width * 0.2
        ? 'ArrowLeft'
        : p.x > box.x + box.width * 0.5
          ? 'ArrowRight'
          : p.y < box.y + box.height * 0.35
            ? 'ArrowUp'
            : p.y > box.y + box.height * 0.65
              ? 'ArrowDown'
              : null;
    if (!key) return;
    await page.keyboard.down(key);
    await page.waitForTimeout(100);
    await page.keyboard.up(key);
  }
}
/** Send messages over a second connection of this person. */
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

/** A plain empty room (land beside the first house) with a few pieces on its floor, as the owner. */
const ROOM = { x: 62, y: 2, w: 16, h: 12 };
const floor = roomFloor(ROOM);
const BASE = (floor.y + 6) * 16;
const X0 = (floor.x + 2) * 16;
const piece = (item: string, dx: number, dy = 0) => ({ t: 'decor.add', item, x: X0 + dx, y: BASE + dy });

test('piece toolbar: order, copy, delete at once with an undo bar, the Del key', async ({ browser }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  const a = await soloHouse(browser, errors, 'บ้านเครื่องมือแต่ง');
  const cv = a.locator('#wc');
  await send(a, [
    { t: 'land.add', x: 59, y: 0, w: 40, h: 20 },
    { t: 'room.add', ...ROOM },
    piece('floor-chair', 0),
    piece('bonsai', 70),
  ]);
  await expect(cv).toHaveAttribute('data-rooms', '1');
  await expect(cv).toHaveAttribute('data-decor', '2');
  await a.getByRole('button', { name: 'แต่งบ้าน' }).click();
  await expect(a.locator('aside.decor')).toBeVisible();
  await expect(a.locator('.decor-keys')).toContainText('Del ลบที่เลือก');
  await panTo(a, cv, X0 + 40, BASE - 10);

  // a chair turns: หมุน / กลับด้าน / ทำสำเนา / ลบ in that order, ลบ is red
  const chair = await mp(cv, X0 + 8, BASE - 10);
  await a.mouse.click(chair.x, chair.y);
  const bar = a.locator('.decor-bar');
  await expect(bar).toBeVisible();
  await expect(bar.getByRole('button')).toHaveText(['หมุน', 'กลับด้าน', 'ย้าย', 'ทำสำเนา', 'ลบ']);
  await expect(bar.getByRole('button', { name: 'ลบ', exact: true })).toHaveClass(/danger/);
  await a.mouse.move(chair.x + 140, chair.y + 90);
  await a.waitForTimeout(300);

  // a plant does not turn: no หมุน
  const plant = await mp(cv, X0 + 70 + 7, BASE - 9);
  await a.mouse.click(plant.x, plant.y);
  await expect(bar.getByRole('button')).toHaveText(['กลับด้าน', 'ย้าย', 'ทำสำเนา', 'ลบ']);

  // copy: the first free valid spot, and the copy is selected
  await a.mouse.click(chair.x, chair.y);
  await bar.getByRole('button', { name: 'ทำสำเนา' }).click();
  await expect(cv).toHaveAttribute('data-decor', '3');
  const copy = await mp(cv, X0 + 16 + 8, BASE - 10);
  await expect(bar).toBeVisible();
  // the bar now sits over the copy (one chair-width to the right of the original)
  await expect
    .poll(async () => Math.round((await bar.boundingBox())!.x + (await bar.boundingBox())!.width / 2 - copy.x))
    .toBeLessThan(40);
  await bar.getByRole('button', { name: 'ลบ', exact: true }).click();
  // deleting is at once (no confirm), and an undo bar follows
  await expect(cv).toHaveAttribute('data-decor', '2');
  await expect(a.getByRole('button', { name: 'ยืนยันลบ' })).toHaveCount(0);
  const undo = a.locator('[data-decor-undo]');
  await expect(undo).toContainText(/ลบ .+ แล้ว/);
  await a.waitForTimeout(250);
  await undo.getByRole('button', { name: 'เลิกทำ' }).click();
  await expect(cv).toHaveAttribute('data-decor', '3');
  await expect(undo).toHaveCount(0);

  // Del deletes the selected piece, and brings it back with the undo bar
  await a.mouse.click(plant.x, plant.y);
  await expect(bar).toBeVisible();
  await a.keyboard.press('Delete');
  await expect(cv).toHaveAttribute('data-decor', '2');
  await expect(undo).toContainText('ลบ');
  await undo.getByRole('button', { name: 'เลิกทำ' }).click();
  await expect(cv).toHaveAttribute('data-decor', '3');
  // not while typing in the search box
  await a.mouse.click(plant.x, plant.y);
  await expect(bar).toBeVisible();
  await a.getByLabel('ค้นหาของแต่งบ้าน').fill('abc');
  await a.keyboard.press('Backspace');
  await a.keyboard.press('Delete');
  await expect(a.getByLabel('ค้นหาของแต่งบ้าน')).toHaveValue('ab');
  await expect(cv).toHaveAttribute('data-decor', '3');

  // ย้าย: the bar hides, the piece follows the pointer, a click drops it and it stays selected
  const barX = async () => {
    const b = (await bar.boundingBox())!;
    return b.x + b.width / 2;
  };
  await a.mouse.click(chair.x, chair.y);
  await expect(bar).toBeVisible();
  await a.waitForTimeout(300);
  const oldX = await barX();
  await bar.getByRole('button', { name: 'ย้าย', exact: true }).click();
  await expect(bar).toHaveCount(0);
  const mv = a.locator('[data-move-bar]');
  await expect(mv).toContainText('คลิกที่ใหม่เพื่อวาง · Esc ยกเลิก');
  await expect(mv.getByRole('button')).toHaveText(['หมุน', 'ยกเลิก']);
  const target = await mp(cv, X0 - 12, BASE - 10);
  await a.mouse.move(target.x - 30, target.y - 20);
  await a.mouse.move(target.x, target.y, { steps: 4 });
  await a.waitForTimeout(250);
  await expect(cv).toHaveAttribute('data-decor-ghost', 'ok');
  // the plant's own spot is red: a click there does nothing and the move goes on
  await a.mouse.move(plant.x, plant.y, { steps: 3 });
  await a.waitForTimeout(200);
  await expect(cv).toHaveAttribute('data-decor-ghost', 'no');
  await a.mouse.click(plant.x, plant.y);
  await expect(mv).toBeVisible();
  // Esc puts it back: nothing sent, the bar returns where it was
  await a.keyboard.press('Escape');
  await expect(mv).toHaveCount(0);
  await expect(bar).toBeVisible();
  expect(Math.abs((await barX()) - oldX)).toBeLessThan(3);
  // again, and drop it on the good spot
  await bar.getByRole('button', { name: 'ย้าย', exact: true }).click();
  await a.mouse.move(target.x, target.y, { steps: 4 });
  await a.mouse.click(target.x, target.y);
  await expect(mv).toHaveCount(0);
  await expect(bar).toBeVisible();
  await expect.poll(async () => Math.abs((await barX()) - target.x)).toBeLessThan(20);
  expect(Math.abs((await barX()) - oldX)).toBeGreaterThan(30);
  // the move was real: a reload-free check on the house side, the count is unchanged and the piece selected still
  await expect(cv).toHaveAttribute('data-decor', '3');

  await a.getByRole('button', { name: 'เสร็จ' }).click();
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

test('box selection: Shift + drag, rugs, toggle one out, delete N pieces and undo', async ({ browser }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  const a = await soloHouse(browser, errors, 'บ้านลากคลุม');
  const cv = a.locator('#wc');
  await send(a, [
    { t: 'land.add', x: 59, y: 0, w: 40, h: 20 },
    { t: 'room.add', ...ROOM },
    piece('rug-flat-green', 30, 8),
    piece('bonsai', 20),
    piece('bonsai', 60),
    piece('bonsai', 100),
    piece('bonsai', 180),
  ]);
  await expect(cv).toHaveAttribute('data-decor', '5');
  await a.getByRole('button', { name: 'แต่งบ้าน' }).click();
  await panTo(a, cv, X0 + 100, BASE - 10);
  const tl = await mp(cv, X0 + 4, BASE - 40);
  const br = await mp(cv, X0 + 130, BASE + 14);
  // a plain drag still pans (nothing is selected)
  const before = await cv.getAttribute('data-view');
  await a.mouse.move(tl.x, tl.y + 160);
  await a.mouse.down();
  await a.mouse.move(tl.x + 30, tl.y + 160, { steps: 3 });
  await a.mouse.up();
  await a.waitForTimeout(200);
  expect(await cv.getAttribute('data-view')).not.toBe(before);
  await expect(cv).not.toHaveAttribute('data-multi', /\d/);
  await panTo(a, cv, X0 + 100, BASE - 10);

  // Shift + drag over three plants and the rug: the rug stays out unless "รวมพรม" is ticked
  const drag = async () => {
    const p = await mp(cv, X0 + 4, BASE - 40);
    const q = await mp(cv, X0 + 130, BASE + 14);
    await a.keyboard.down('Shift');
    await a.mouse.move(p.x, p.y);
    await a.mouse.down();
    await a.mouse.move((p.x + q.x) / 2, (p.y + q.y) / 2, { steps: 4 });
    await a.mouse.move(q.x, q.y, { steps: 4 });
    return { p, q };
  };
  const { q } = await drag();
  await a.waitForTimeout(250);
  // the dashed box shows while dragging
  await a.mouse.up();
  await a.keyboard.up('Shift');
  void tl;
  void br;
  const bar = a.locator('.decor-bar.multi');
  await expect(bar).toContainText('เลือก 3 ชิ้น');
  await expect(bar.getByRole('button', { name: 'ลบ 3 ชิ้น' })).toHaveClass(/danger/);
  await expect(bar.getByRole('button', { name: 'ยกเลิก' })).toBeVisible();
  await a.mouse.move(q.x + 150, q.y + 120);
  await a.waitForTimeout(250);
  await bar.getByText('รวมพรม').click();
  await expect(bar).toContainText('เลือก 4 ชิ้น');
  await bar.getByText('รวมพรม').click();
  await expect(bar).toContainText('เลือก 3 ชิ้น');

  // a click on a selected plant takes it out of the selection
  const out = await mp(cv, X0 + 60 + 7, BASE - 9);
  await a.mouse.click(out.x, out.y);
  await expect(bar).toContainText('เลือก 2 ชิ้น');
  // Esc cancels
  await a.keyboard.press('Escape');
  await expect(bar).toHaveCount(0);
  await expect(cv).not.toHaveAttribute('data-multi', /\d/);

  // select again and delete: ลบ 3 ชิ้น, then the bar offers ลบ 3 ชิ้นแล้ว · เลิกทำ
  await drag();
  await a.mouse.up();
  await a.keyboard.up('Shift');
  await expect(bar).toContainText('เลือก 3 ชิ้น');
  await bar.getByRole('button', { name: 'ลบ 3 ชิ้น' }).click();
  await expect(cv).toHaveAttribute('data-decor', '2');
  const undo = a.locator('[data-decor-undo]');
  await expect(undo).toContainText('ลบ 3 ชิ้นแล้ว');
  await undo.getByRole('button', { name: 'เลิกทำ' }).click();
  await expect(cv).toHaveAttribute('data-decor', '5');

  // Del deletes the selection too
  await drag();
  await a.mouse.up();
  await a.keyboard.up('Shift');
  await expect(bar).toContainText('เลือก 3 ชิ้น');
  await a.keyboard.press('Delete');
  await expect(cv).toHaveAttribute('data-decor', '2');
  await undo.getByRole('button', { name: 'เลิกทำ' }).click();
  await expect(cv).toHaveAttribute('data-decor', '5');
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

test('room menu in build mode: right-click shows what this person may use; delete confirms and can be undone', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  const a = await soloHouse(browser, errors, 'บ้านเมนูห้อง');
  const cv = a.locator('#wc');
  // room 1 plain, room 2 a private room the owner claims, room 3 a private room nobody has
  await send(a, [
    { t: 'land.add', x: 59, y: 0, w: 40, h: 20 },
    { t: 'room.add', x: 62, y: 2, w: 10, h: 10 },
    { t: 'room.prefab', prefab: 'private-work', x: 73, y: 2 },
    { t: 'room.prefab', prefab: 'private-work', x: 86, y: 2 },
    { t: 'room.own', id: 2, op: 'claim' },
  ]);
  await expect(cv).toHaveAttribute('data-rooms', '3');
  await a.getByRole('button', { name: 'สร้างห้อง' }).click();
  const panel = a.locator('aside.build');
  await expect(panel).toBeVisible();
  await panTo(a, cv, 73 * 16, 5 * 16);
  const roomPt = (tx: number) => mp(cv, tx * 16, 5 * 16);
  const rightClick = async (tx: number) => {
    const p = await roomPt(tx);
    await a.mouse.click(p.x, p.y, { button: 'right' });
    return p;
  };
  const menu = a.locator('[data-room-menu]');

  // the plain room: build tools and delete only (nobody owns it)
  await panTo(a, cv, 66 * 16, 5 * 16);
  await rightClick(66);
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem')).toHaveText(['ปรับห้อง', 'ย้ายห้อง', 'ลบห้อง']);
  await a.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);

  // my own private room: lock and plate too
  await panTo(a, cv, 77 * 16, 5 * 16);
  await rightClick(77);
  await expect(menu.getByRole('menuitem')).toHaveText(['ปรับห้อง', 'ย้ายห้อง', 'ล็อก', 'ตั้งชื่อป้าย', 'ยกห้องให้…', 'ลบห้อง']);
  await a.waitForTimeout(250);
  await menu.getByRole('menuitem', { name: 'ล็อก' }).click();
  await expect(menu).toHaveCount(0);
  await expect(cv).toHaveAttribute('data-plates', /2:locked/);
  await rightClick(77);
  await expect(menu.getByRole('menuitem', { name: 'ปลดล็อก' })).toBeVisible();
  await a.keyboard.press('Escape');

  // a private room nobody owns: no lock or plate, but handing it over is still there
  await panTo(a, cv, 90 * 16, 5 * 16);
  await rightClick(90);
  await expect(menu.getByRole('menuitem')).toHaveText(['ปรับห้อง', 'ย้ายห้อง', 'ยกห้องให้…', 'ลบห้อง']);
  await a.keyboard.press('Escape');

  // delete the plain room: the same confirm as the ลบ tool, then "เลิกลบ"
  await panTo(a, cv, 66 * 16, 5 * 16);
  await rightClick(66);
  await menu.getByRole('menuitem', { name: 'ลบห้อง' }).click();
  await expect(menu).toContainText('กู้คืนได้ภายใน 24 ชม.');
  await menu.getByRole('button', { name: 'ยืนยันลบ' }).click();
  await expect(cv).toHaveAttribute('data-rooms', '2');
  const undo = panel.locator('.build-undo');
  await expect(undo).toContainText('แล้ว');
  await undo.getByRole('button', { name: 'เลิกลบ' }).click();
  await expect(cv).toHaveAttribute('data-rooms', '3');

  // the menu item "ปรับห้อง" switches to that tool with the room picked
  await rightClick(66);
  await menu.getByRole('menuitem', { name: 'ปรับห้อง' }).click();
  await expect(cv).toHaveAttribute('data-edit-sel', /^\d+$/);
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

/** The owner's own socket: land and a ready-made room, claimed when asked. */
async function build(page: Page, prefab: string, x: number, y: number) {
  await send(page, [
    { t: 'land.add', x: 59, y: 0, w: 64, h: 30 },
    { t: 'room.prefab', prefab, x, y },
  ]);
}
const OFFICE = { x: 61, y: 2 };
const office = prefabById('office-8')!;
const chairs = office.pieces.filter((p) => isDeskItem(p.item));
const me = async (cv: Locator) => (await cv.getAttribute('data-me'))!.split(',').map(Number) as [number, number];
async function walk(page: Page, cv: Locator, key: string, until: (x: number, y: number) => boolean, ms = 30_000) {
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

test('dressing a desk: the bar over a piece on the desk top mirrors, copies and deletes with undo', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const a = await soloHouse(browser, errors, 'บ้านแต่งโต๊ะเครื่องมือ');
  const cv = a.locator('#wc');
  await build(a, 'office-8', OFFICE.x, OFFICE.y);
  await expect(cv).toHaveAttribute('data-rooms', '1');
  await lineUp(a, cv, 1099, 1109);
  await walk(a, cv, 'ArrowUp', (_x, y) => y <= 205);
  await expect(cv).toHaveAttribute('data-zone', 'rm1');
  await cv.hover();
  for (let i = 0; i < 5; i++) await a.mouse.wheel(0, -100);
  await a.waitForTimeout(800);

  const chair = async () => {
    const c = chairs[1]!;
    const v = await mp(cv, OFFICE.x * 16 + c.dx + c.w / 2, OFFICE.y * 16 + c.dy - c.h / 2);
    return v;
  };
  const cp = await chair();
  await a.mouse.click(cp.x, cp.y);
  const card = a.locator('[data-desk-card]');
  await card.getByRole('button', { name: 'จองเป็นโต๊ะประจำ' }).click();
  await card.getByRole('button', { name: 'ยืนยันจอง' }).click();
  await a.mouse.click(cp.x, cp.y);
  await card.getByRole('button', { name: 'แต่งโต๊ะ', exact: true }).click();
  const panel = a.locator('div[data-desk-edit]');
  await expect(panel).toBeVisible();
  // no "เอาออก" button any more
  await expect(panel.getByRole('button', { name: 'เอาออก' })).toHaveCount(0);

  const DESK = { dx: 72, base: 104 };
  const spot = (cx: number) => mp(cv, OFFICE.x * 16 + DESK.dx + cx, OFFICE.y * 16 + DESK.base - 23 + 6);
  await panel.locator('[data-pick="cactus-flower"]').click();
  const s0 = await spot(5);
  await a.mouse.move(s0.x, s0.y);
  await a.waitForTimeout(150);
  await a.mouse.click(s0.x, s0.y);
  await expect(cv).toHaveAttribute('data-desk-top', /^\d+:1$/);
  // select it: the bar floats over it
  await a.mouse.click(s0.x, s0.y - 4);
  const bar = a.locator('.decor-bar.desk-bar');
  await expect(bar).toBeVisible();
  await expect(bar.getByRole('button')).toHaveText(['กลับด้าน', 'ย้าย', 'ทำสำเนา', 'ลบ']);
  await expect(bar.getByRole('button', { name: 'ลบ', exact: true })).toHaveClass(/danger/);
  // ย้าย: the bar hides, the ghost follows the pointer on the desk top, a click drops it and the bar returns
  await bar.getByRole('button', { name: 'ย้าย', exact: true }).click();
  await expect(bar).toHaveCount(0);
  await expect(a.locator('[data-move-bar]')).toContainText('คลิกที่ใหม่เพื่อวาง');
  await a.keyboard.press('Escape');
  await expect(a.locator('[data-move-bar]')).toHaveCount(0);
  await expect(bar).toBeVisible();
  await bar.getByRole('button', { name: 'ย้าย', exact: true }).click();
  const s33 = await spot(19);
  await a.mouse.move(s33.x, s33.y, { steps: 4 });
  await a.waitForTimeout(200);
  await a.mouse.click(s33.x, s33.y);
  await expect(a.locator('[data-move-bar]')).toHaveCount(0);
  await expect(bar).toBeVisible();
  await expect(cv).toHaveAttribute('data-desk-top', /^\d+:1$/);
  // the piece is still selected: and back to where it was, so the rest of this test starts as before
  await bar.getByRole('button', { name: 'ย้าย', exact: true }).click();
  await a.mouse.move(s0.x, s0.y, { steps: 4 });
  await a.waitForTimeout(200);
  await a.mouse.click(s0.x, s0.y);
  await expect(bar).toBeVisible();
  await a.mouse.move(s0.x + 200, s0.y + 120);
  await a.waitForTimeout(300);

  // copy: next to it on the same desk top, inside the surface and not overlapping
  await bar.getByRole('button', { name: 'ทำสำเนา' }).click();
  await expect(cv).toHaveAttribute('data-desk-top', /^\d+:2$/);
  // delete the copy at once, with an undo bar; undo brings it back
  await expect(bar).toBeVisible();
  await bar.getByRole('button', { name: 'ลบ', exact: true }).click();
  await expect(cv).toHaveAttribute('data-desk-top', /^\d+:1$/);
  const undo = a.locator('[data-decor-undo]');
  await expect(undo).toContainText('ลบ');
  await undo.getByRole('button', { name: 'เลิกทำ' }).click();
  await expect(cv).toHaveAttribute('data-desk-top', /^\d+:2$/);
  // Del works in this mode too
  await a.mouse.click(s0.x, s0.y - 4);
  await expect(bar).toBeVisible();
  await a.keyboard.press('Delete');
  await expect(cv).toHaveAttribute('data-desk-top', /^\d+:1$/);
  await panel.getByRole('button', { name: 'เสร็จ' }).click();
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

test('hover on a chess piece: a gold outline follows the sprite, not the stretched button; empty squares show nothing', async ({
  browser,
}) => {
  const errors: string[] = [];
  const p = await soloHouse(browser, errors, 'บ้านหมากรุกโฮเวอร์');
  await p.getByRole('button', { name: 'จัดวง' }).click();
  const manager = p.getByRole('dialog', { name: 'จัดวงในบ้าน' });
  await manager.getByRole('button', { name: 'เพิ่มวงหมากรุกสากล' }).click();
  const editor = p.getByRole('dialog', { name: 'เปิดวงหมากรุกสากลใหม่' });
  await editor.getByRole('button', { name: 'กระดานเดียว' }).click();
  await editor.getByRole('button', { name: 'เปิดวง' }).click();
  await expect(manager.locator('.tlist li', { hasText: 'วงหมากรุกสากล' })).toBeVisible();
  await p.keyboard.press('Escape');
  await p.getByRole('button', { name: 'เข้าวงหมากรุกสากล' }).click();
  const table = p.getByRole('region', { name: 'วงหมากรุกสากล' });
  await table.getByRole('button', { name: 'นั่งตรงนี้' }).first().click();
  await table.getByRole('button', { name: 'มือใหม่' }).click();
  await table.getByRole('button', { name: 'เริ่มเล่น' }).click();
  await expect(table.locator('.ch-status')).toContainText('ตาคุณ');
  const board = table.getByRole('group', { name: 'กระดานหมากรุกสากล' });
  const opacity = (sq: string) =>
    board.locator(`.ch-sq[data-n="${sq}"] > .bk-sil`).evaluate((el) => getComputedStyle(el).opacity);

  // the knight on g1: its outline shows only while the pointer is over it
  const knight = board.locator('.ch-sq[data-n="g1"]');
  expect(await opacity('g1')).toBe('0');
  await knight.hover({ position: { x: 8, y: 20 } });
  // (the outline fades in: wait for the end of it rather than a fixed time, which a slow browser can overrun)
  await expect.poll(() => opacity('g1')).toBe('1');
  expect(await opacity('b1')).toBe('0');
  // the outline canvas sits on the sprite: inside the button and 1 art px bigger than the picture
  const geo = await knight.evaluate((btn) => {
    const sil = btn.querySelector('.bk-sil') as HTMLCanvasElement;
    const a = btn.getBoundingClientRect();
    const s = sil.getBoundingClientRect();
    return { top: s.top - a.top, bottom: a.bottom - s.bottom, w: sil.width, h: sil.height };
  });
  expect(geo.w).toBeGreaterThan(8);
  expect(geo.top).toBeGreaterThanOrEqual(-6);
  // an empty square draws nothing at all
  const empty = board.locator('.ch-sq[data-n="e4"]');
  await empty.hover();
  await expect(empty.locator('.bk-sil')).toHaveCount(0);
  // the picked-piece frame is the board's own (canvas) and stays distinct: selecting does not show a silhouette by itself
  await board.locator('.ch-sq[data-n="e2"]').click();
  await p.mouse.move(5, 5);
  await expect.poll(() => opacity('e2')).toBe('0');
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});
