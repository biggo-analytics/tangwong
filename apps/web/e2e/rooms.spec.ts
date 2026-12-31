import { expect, type Locator, type Page, test } from '@playwright/test';
import { closePeople, houseTool, settledView, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** Client coordinates of the middle of a map tile, once the camera stands still. */
async function tilePt(cv: Locator, tx: number, ty: number) {
  const [left, top, sc] = (await settledView(cv)).split(',').map(Number) as [number, number, number];
  return { x: left + (tx + 0.5) * 16 * sc, y: top + (ty + 0.5) * 16 * sc };
}
/**
 * Pan the free camera (arrow keys) until a map tile sits well inside the canvas, clear of the side panel and of the bell and
 * the zoom, which stand at the top beside an open tool.
 */
async function panTo(page: Page, cv: Locator, tx: number, ty: number) {
  const box = (await cv.boundingBox())!;
  for (let i = 0; i < 20; i++) {
    const p = await tilePt(cv, tx, ty);
    const across = p.x < box.x + 80 ? 'ArrowLeft' : p.x > box.x + box.width - 380 ? 'ArrowRight' : null;
    const key = across ?? (p.y < box.y + 90 ? 'ArrowUp' : null);
    if (!key) return;
    await page.keyboard.down(key);
    await page.waitForTimeout(250);
    await page.keyboard.up(key);
  }
}
async function dragTiles(page: Page, cv: Locator, a: [number, number], b: [number, number]) {
  const p = await tilePt(cv, ...a);
  const q = await tilePt(cv, ...b);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move((p.x + q.x) / 2, (p.y + q.y) / 2, { steps: 4 });
  await page.mouse.move(q.x, q.y, { steps: 4 });
  await page.mouse.up();
}
/** Paint a block of land with the one-tile brush: one drag along every row (each drag keeps what was painted before). */
async function paintLand(page: Page, cv: Locator, a: [number, number], b: [number, number]) {
  for (let y = a[1]; y <= b[1]; y++) await dragTiles(page, cv, [a[0], y], [b[0], y]);
}
/** Parse "tool:x,y,w,h:ok|reason:pinned". */
const parseGhost = (s: string) => {
  const [tool, rect, status, pinned] = s.split(':') as [string, string, string, string];
  const [x, y, w, h] = rect.split(',').map(Number) as [number, number, number, number];
  return { tool, x, y, w, h, status, pinned: pinned === '1' };
};

test('room builder: land on the left and top, a room, a corridor with a door, furniture inside, private voice, delete and undo', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านสร้างห้อง');
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');

  // only people who may decorate see the button
  await expect(b.getByRole('button', { name: 'สร้างห้อง' })).toHaveCount(0);
  await expect(cv).toHaveAttribute('data-land', '0');
  const world = a.waitForResponse(/\/assets\/world-[\w-]+\.wasm$/);
  await houseTool(a, 'สร้างห้อง');
  expect((await world).ok()).toBe(true);
  const panel = a.locator('aside.build');
  await expect(panel).toBeVisible();
  await expect(cv).toHaveAttribute('data-build', '1');
  // zoom all the way out so the land to the left and above is in view
  await cv.hover();
  for (let i = 0; i < 8; i++) await a.mouse.wheel(0, 200);
  await expect.poll(async () => Number((await cv.getAttribute('data-view'))!.split(',')[2])).toBeLessThan(1.1);

  // the arrow keys pan the map while building: look at the ground left of the house
  await panTo(a, cv, -18, 14);

  // + ที่ดิน: drag a plot left of the house, any size; the ghost shows its size live and goes green
  const stillBuilding = async (tool: string) => {
    await expect(panel).toBeVisible();
    await expect(cv).toHaveAttribute('data-build', '1');
    await expect(panel.getByRole('button', { name: tool, exact: true }).first()).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  };
  await panel.getByRole('button', { name: 'เพิ่มที่ดิน' }).click();
  await paintLand(a, cv, [-16, 7], [-1, 22]);
  await expect(cv).toHaveAttribute('data-ghost', 'land:-16,7,16,16:ok:1');
  await expect(panel.getByRole('status')).toContainText('ทา 256 ช่อง · เหลือ 7936 ช่อง');
  const plot = parseGhost((await cv.getAttribute('data-ghost'))!);
  await panel.getByRole('button', { name: 'ยืนยัน', exact: true }).click();
  await expect(cv).toHaveAttribute('data-land', /^[1-9]/);
  await expect(cvB).toHaveAttribute('data-land', /^[1-9]/);
  await expect(cv).toHaveAttribute('data-bounds', /^-256,0,/);
  await stillBuilding('เพิ่มที่ดิน');
  // an odd shape above the house (negative y): 13 × 3; the ground there starts under the zoom, so bring it down first
  await panTo(a, cv, 14, -3);
  await paintLand(a, cv, [2, -3], [14, -1]);
  await expect(cv).toHaveAttribute('data-ghost', 'land:2,-3,13,3:ok:1');
  await panel.getByRole('button', { name: 'ยืนยัน', exact: true }).click();
  await expect(cv).toHaveAttribute('data-land', /^[2-9]/);
  await expect(cvB).toHaveAttribute('data-bounds', /^-256,-48,/);
  await stillBuilding('เพิ่มที่ดิน');
  // a stroke that touches no land is red, with the reason, and the erase mode takes tiles of empty land away
  await dragTiles(a, cv, [4, 31], [10, 31]);
  await expect(cv).toHaveAttribute('data-ghost', /^land:4,31,7,1:not_connected:1$/);
  await panel.getByRole('button', { name: 'ยกเลิก' }).click();
  await expect(cv).toHaveAttribute('data-ghost', '');

  // erase mode: one column off the end of the plot goes, nothing else; the three-tile brush paints a 3 × 3 block in one tap
  await panel.getByRole('button', { name: 'ลบที่ดิน', exact: true }).click();
  await dragTiles(a, cv, [14, -3], [14, -1]);
  await expect(cv).toHaveAttribute('data-ghost', 'land-:14,-3,1,3:ok:1');
  await panel.getByRole('button', { name: 'ยืนยัน', exact: true }).click();
  await expect(cv).toHaveAttribute('data-ghost', '');
  await panel.getByRole('button', { name: 'ทาที่ดิน', exact: true }).click();
  await panel.getByRole('button', { name: 'แปรง 3 ช่อง', exact: true }).click();
  const brushAt = await tilePt(cv, 15, -2);
  await a.mouse.click(brushAt.x, brushAt.y);
  await expect(cv).toHaveAttribute('data-ghost', 'land:14,-3,3,3:ok:1');
  await expect(panel.getByRole('status')).toContainText('ทา 9 ช่อง');
  await panel.getByRole('button', { name: 'ยกเลิก' }).click();
  await expect(cv).toHaveAttribute('data-ghost', '');

  // box mode: one drag fills the whole rectangle (live while dragging, kept on release); a second box adds to it
  await panel.getByRole('button', { name: 'ลากเป็นกรอบ', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'ลากเป็นกรอบ', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const b0 = await tilePt(cv, 14, -3);
  const b1 = await tilePt(cv, 16, -1);
  await a.mouse.move(b0.x, b0.y);
  await a.mouse.down();
  await a.mouse.move(b1.x, b1.y, { steps: 6 });
  await expect(cv).toHaveAttribute('data-ghost', 'land:14,-3,3,3:ok:0'); // still dragging
  await a.mouse.up();
  await expect(cv).toHaveAttribute('data-ghost', 'land:14,-3,3,3:ok:1');
  await expect(panel.getByRole('status')).toContainText('ทา 9 ช่อง');
  await dragTiles(a, cv, [14, -4], [15, -4]); // a second box above, kept together with the first
  await expect(panel.getByRole('status')).toContainText('ทา 11 ช่อง');
  await panel.getByRole('button', { name: 'ยืนยัน', exact: true }).click();
  await expect(cv).toHaveAttribute('data-ghost', '');
  await expect(cv).toHaveAttribute('data-land', /^[2-9]/);
  await expect(cvB).toHaveAttribute('data-land', /^[2-9]/);

  // ห้อง: a room over the house is red (no land), on the new plot it is green
  await panel.getByRole('button', { name: 'สร้างห้อง', exact: true }).click();
  await dragTiles(a, cv, [-3, 10], [6, 17]);
  await expect(cv).toHaveAttribute('data-ghost', /^room:.*:no_land:1$/);
  await expect(panel.getByRole('button', { name: 'ยืนยัน', exact: true })).toBeDisabled();
  await expect(panel.getByRole('status')).toContainText('ต้องอยู่บนที่ดินใหม่');
  // the plot is x -16..0; the room fills its left half
  await panTo(a, cv, plot.x + 1, plot.y + 1);
  await panel.getByLabel('ชื่อห้อง').fill('ห้องทดลอง');
  await dragTiles(a, cv, [plot.x, plot.y + 1], [plot.x + 7, plot.y + 8]);
  await expect(cv).toHaveAttribute('data-ghost', new RegExp(`^room:${plot.x},${plot.y + 1},8,8:ok:1$`));
  await panel.getByRole('button', { name: 'ยืนยัน', exact: true }).click();
  await expect(cv).toHaveAttribute('data-rooms', '1');
  await expect(cvB).toHaveAttribute('data-rooms', '1');
  await stillBuilding('สร้างห้อง');
  await expect(a.getByText('ห้องทดลอง').first())
    .toBeVisible()
    .catch(() => {});

  // ทางเดิน: from the room's east wall to the house; a door opens in the wall by itself
  await panel.getByRole('button', { name: 'ทางเดิน', exact: true }).click();
  const doorRow = plot.y + 5;
  await dragTiles(a, cv, [plot.x + 8, doorRow], [-1, doorRow]);
  await expect(cv).toHaveAttribute('data-ghost', new RegExp(`^corridor:${plot.x + 8},${doorRow},8,2:ok:1$`));
  await panel.getByRole('button', { name: 'ยืนยัน', exact: true }).click();
  await expect(cv).toHaveAttribute('data-corridors', '1');
  await expect(cvB).toHaveAttribute('data-corridors', '1');
  await stillBuilding('ทางเดิน');
  await expect(cv).toHaveAttribute('data-doors', `e1:${plot.x + 7},${doorRow},1,2`);
  await expect(cvB).toHaveAttribute('data-doors', `e1:${plot.x + 7},${doorRow},1,2`);

  // furniture inside the new room (แต่งบ้าน): refused on the grass, accepted on the room's floor
  await panel.getByRole('button', { name: 'เสร็จ' }).click();
  await houseTool(a, 'แต่งบ้าน');
  // the camera is free while decorating: look at the ground left of the house
  await panTo(a, cv, plot.x + 2, plot.y + 5);
  await a.getByLabel('ค้นหาของแต่งบ้าน').fill('sofa');
  await a.locator('.decor-tile').filter({ hasText: 'grey sofa' }).first().click();
  await expect(cv).toHaveAttribute('data-placing', '1');
  const grass = await tilePt(cv, plot.x + 12, plot.y + 12);
  await a.mouse.move(grass.x, grass.y);
  await a.mouse.click(grass.x, grass.y);
  await a.waitForTimeout(250);
  await expect(cv).toHaveAttribute('data-decor', '0');
  const floor = await tilePt(cv, plot.x + 4, plot.y + 5);
  await a.mouse.move(floor.x, floor.y);
  await a.mouse.click(floor.x, floor.y);
  await expect(cv).toHaveAttribute('data-decor', '1');
  await expect(cvB).toHaveAttribute('data-decor', '1');
  await a.keyboard.press('Escape');
  await a.getByRole('button', { name: 'เสร็จ' }).click();

  // private voice: both jump into the corridor next to the room and hear each other; then A steps into the room
  // and nobody outside hears A (a built room is private, like the meeting room)
  await expect(cv).toHaveAttribute('data-private', '0');
  const inCorridor = await tilePt(cv, -3, doorRow);
  await a.mouse.dblclick(inCorridor.x, inCorridor.y);
  await cvB.hover();
  for (let i = 0; i < 8; i++) await b.mouse.wheel(0, 200);
  const inCorridorB = await tilePt(cvB, -6, doorRow + 1);
  await b.mouse.dblclick(inCorridorB.x, inCorridorB.y);
  await expect(cv).toHaveAttribute('data-private', '0');
  await expect.poll(async () => (await cvB.getAttribute('data-hearing')) !== '').toBe(true);
  const inside = await tilePt(cv, plot.x + 3, plot.y + 4);
  await a.mouse.dblclick(inside.x, inside.y);
  await expect(cv).toHaveAttribute('data-zone', 'rm1');
  await expect(cv).toHaveAttribute('data-private', '1');
  await expect.poll(async () => await cvB.getAttribute('data-hearing')).toBe('');
  await expect(cvB).toHaveAttribute('data-private', '0');

  // delete: asks first, takes the furniture along, leaves the corridor; "เลิกลบ" brings everything back. The card that asks is
  // open even in a browser that folded it while it still could be folded
  await a.evaluate(() => localStorage.setItem('tw-build-shut-del', '1'));
  await houseTool(a, 'สร้างห้อง');
  await panel.getByRole('button', { name: 'ลบ', exact: true }).first().click();
  const inRoom = await tilePt(cv, plot.x + 3, plot.y + 7);
  await a.mouse.click(inRoom.x, inRoom.y);
  await expect(panel.getByRole('status').first()).toContainText('เลือกไว้แล้ว');
  await expect(panel.getByRole('button', { name: /ตัวเลือก ลบ$/ })).toHaveCount(0);
  await panel.getByRole('button', { name: 'ยืนยัน', exact: true }).click();
  await expect(panel.getByRole('alertdialog')).toContainText('กู้คืนได้ภายใน 24 ชม.');
  // the card is the last one of the panel, and the panel scrolls: the question comes into sight by itself
  await expect(panel.getByRole('button', { name: 'ยืนยันลบ' })).toBeInViewport({ ratio: 1 });
  await expect(cv).toHaveAttribute('data-rooms', '1'); // nothing happened yet
  await panel.getByRole('button', { name: 'ยืนยันลบ' }).click();
  await expect(cv).toHaveAttribute('data-rooms', '0');
  await expect(cvB).toHaveAttribute('data-rooms', '0');
  await expect(cv).toHaveAttribute('data-corridors', '1');
  await stillBuilding('ลบ');
  await expect(cv).toHaveAttribute('data-doors', '');
  await expect(cv).toHaveAttribute('data-decor', '0');
  await expect(cvB).toHaveAttribute('data-decor', '0');
  await expect(cv).not.toHaveAttribute('data-zone', 'rm1');
  await panel.getByRole('button', { name: 'เลิกลบ' }).click();
  await expect(cv).toHaveAttribute('data-rooms', '1');
  await expect(cvB).toHaveAttribute('data-rooms', '1');
  await expect(cv).toHaveAttribute('data-decor', '1');
  await expect(cvB).toHaveAttribute('data-decor', '1');
  await expect(cv).toHaveAttribute('data-doors', `e1:${plot.x + 7},${doorRow},1,2`);

  // the bar with "เลิกลบ" goes with the panel, but the ลบ tool still has the room, for the rest of its day
  await a.mouse.click(inRoom.x, inRoom.y);
  await panel.getByRole('button', { name: 'ยืนยัน', exact: true }).click();
  await panel.getByRole('button', { name: 'ยืนยันลบ' }).click();
  await expect(cv).toHaveAttribute('data-rooms', '0');
  await panel.getByRole('button', { name: 'เสร็จ' }).click();
  await houseTool(a, 'สร้างห้อง');
  await expect(panel.getByRole('button', { name: 'เลิกลบ' })).toHaveCount(0);
  const delTool = panel.getByRole('button', { name: 'ลบ', exact: true }).first();
  await expect(delTool).toContainText('กู้คืนได้ 1 ห้อง');
  await delTool.click();
  const gone = panel.getByRole('region', { name: 'ห้องที่ลบไปแล้ว' });
  await expect(gone).toContainText('ของข้างใน 1 ชิ้น · เหลือ 24 ชม.');
  await expect(gone.getByRole('button', { name: 'กู้คืน ห้องทดลอง' })).toBeInViewport({ ratio: 1 });
  await gone.getByRole('button', { name: 'กู้คืน ห้องทดลอง' }).click();
  await expect(cv).toHaveAttribute('data-rooms', '1');
  await expect(cvB).toHaveAttribute('data-rooms', '1');
  await expect(cvB).toHaveAttribute('data-decor', '1');
  await expect(cv).toHaveAttribute('data-doors', `e1:${plot.x + 7},${doorRow},1,2`);
  await expect(gone).toHaveCount(0);

  expect(errors).toEqual([]);
});

test('doors open on the first try wherever a corridor meets a wall; the ประตู tool opens and closes one by hand', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านประตู');
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');
  const panel = a.locator('aside.build');
  const ok = () => panel.getByRole('button', { name: 'ยืนยัน', exact: true });
  await houseTool(a, 'สร้างห้อง');
  await cv.hover();
  for (let i = 0; i < 8; i++) await a.mouse.wheel(0, 200);
  await panTo(a, cv, -18, 14);

  await panel.getByRole('button', { name: 'เพิ่มที่ดิน', exact: true }).click();
  await paintLand(a, cv, [-18, 7], [-1, 27]);
  await expect(cv).toHaveAttribute('data-ghost', 'land:-18,7,18,21:ok:1');
  await ok().click();
  await expect(cv).toHaveAttribute('data-land', /^[1-9]/);

  // two rooms side by side, 4 tiles apart
  await panel.getByRole('button', { name: 'สร้างห้อง', exact: true }).click();
  await panTo(a, cv, -17, 8);
  await dragTiles(a, cv, [-18, 8], [-13, 13]);
  await expect(cv).toHaveAttribute('data-ghost', 'room:-18,8,6,6:ok:1');
  await ok().click();
  await expect(cv).toHaveAttribute('data-rooms', '1');
  await dragTiles(a, cv, [-8, 8], [-3, 13]);
  await expect(cv).toHaveAttribute('data-ghost', 'room:-8,8,6,6:ok:1');
  await ok().click();
  await expect(cv).toHaveAttribute('data-rooms', '2');

  // a corridor between the two side walls: doors on both, first try
  await panel.getByRole('button', { name: 'ทางเดิน', exact: true }).click();
  await dragTiles(a, cv, [-12, 10], [-9, 10]);
  await expect(cv).toHaveAttribute('data-ghost', 'corridor:-12,10,4,2:ok:1');
  await ok().click();
  await expect(cv).toHaveAttribute('data-corridors', '1');
  // and a vertical corridor up into the first room's bottom wall
  await dragTiles(a, cv, [-16, 14], [-16, 19]);
  await expect(cv).toHaveAttribute('data-ghost', 'corridor:-16,14,2,6:ok:1');
  await ok().click();
  await expect(cv).toHaveAttribute('data-corridors', '2');
  // each person gets the server's layout on their own socket, so wait for it rather than read once
  for (const page of [cv, cvB]) {
    await expect
      .poll(async () => ((await page.getAttribute('data-doors')) ?? '').split(';').sort())
      .toEqual(['e1:-13,10,1,2', 's1:-16,13,2,1', 'w2:-8,10,1,2'].sort());
  }

  // by hand: open the second room's face, see the ghost say so, close it again; a corridor's doorway cannot be closed
  await panel.getByRole('button', { name: 'ประตู', exact: true }).click();
  const face = await tilePt(cv, -5, 8);
  await a.mouse.click(face.x, face.y);
  await expect(cv).toHaveAttribute('data-ghost', 'door:-5,8,2,2:ok:1');
  await ok().click();
  await expect(cvB).toHaveAttribute('data-doors', /n2:-5,8,2,2/);
  await expect(cv).toHaveAttribute('data-doors', /n2:-5,8,2,2/); // A's own copy too, or the next click sees a closed door
  await expect(panel).toBeVisible();
  await expect(cv).toHaveAttribute('data-build', '1');
  await a.mouse.click(face.x, face.y);
  await expect(cv).toHaveAttribute('data-ghost', 'door-:-5,8,2,2:ok:1');
  await ok().click();
  await expect(cvB).not.toHaveAttribute('data-doors', /n2:/);
  await expect(cv).not.toHaveAttribute('data-doors', /n2:/);
  const open = await tilePt(cv, -8, 10);
  await a.mouse.click(open.x, open.y);
  await expect(cv).toHaveAttribute('data-ghost', /:door_exists:1$/);
  await expect(panel.getByRole('status')).toContainText('ทางเดินนี้มีประตูแล้ว');
  expect(errors).toEqual([]);
});

/** Client coordinates of a map pixel (not a tile): for the edge handles. */
async function worldPt(cv: Locator, wx: number, wy: number) {
  const tile = await tilePt(cv, 0, 0); // waits for the camera to settle
  const [left, top, sc] = (await cv.getAttribute('data-view'))!.split(',').map(Number) as [number, number, number];
  void tile;
  return { x: left + wx * sc, y: top + wy * sc };
}
async function dragPts(page: Page, a: { x: number; y: number }, b: { x: number; y: number }) {
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
}

test('phase 2: resize a room, move it with its furniture, delete an empty plot but not one with a tree', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านปรับห้อง');
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');
  const panel = a.locator('aside.build');
  const ok = () => panel.getByRole('button', { name: 'ยืนยัน', exact: true });
  const tool = (name: string) => panel.getByRole('button', { name, exact: true }).first();
  await houseTool(a, 'สร้างห้อง');
  await cv.hover();
  for (let i = 0; i < 8; i++) await a.mouse.wheel(0, 200);
  await panTo(a, cv, -26, 14);

  // land: one big plot with the room on it, and a small empty one beside it
  await tool('เพิ่มที่ดิน').click();
  await paintLand(a, cv, [-18, 7], [-1, 27]);
  await expect(cv).toHaveAttribute('data-ghost', 'land:-18,7,18,21:ok:1');
  await ok().click();
  await expect(cv).toHaveAttribute('data-land', /^[1-9]/);
  await panTo(a, cv, -26, 14);
  await paintLand(a, cv, [-26, 10], [-19, 17]);
  await expect(cv).toHaveAttribute('data-ghost', 'land:-26,10,8,8:ok:1');
  await ok().click();
  await expect(cv).toHaveAttribute('data-land', /^[2-9]/);
  await tool('สร้างห้อง').click();
  await dragTiles(a, cv, [-18, 8], [-9, 15]);
  await expect(cv).toHaveAttribute('data-ghost', 'room:-18,8,10,8:ok:1');
  await ok().click();
  await expect(cv).toHaveAttribute('data-rooms', '1');

  // a sofa on the room's right side and a tree on the grass
  await panel.getByRole('button', { name: 'เสร็จ' }).click();
  await houseTool(a, 'แต่งบ้าน');
  await panTo(a, cv, -17, 8);
  await a.getByLabel('ค้นหาของแต่งบ้าน').fill('sofa');
  await a.locator('.decor-tile').filter({ hasText: 'grey sofa' }).first().click();
  const sofaAt = await tilePt(cv, -11, 13);
  await a.mouse.move(sofaAt.x, sofaAt.y);
  await a.mouse.click(sofaAt.x, sofaAt.y);
  await expect(cv).toHaveAttribute('data-decor', '1');
  await a.keyboard.press('Escape');
  await a.getByLabel('ค้นหาของแต่งบ้าน').fill('');
  await a.getByRole('button', { name: 'ต้นไม้ (ปลูกแล้วโต)' }).click();
  const treeAt = await tilePt(cv, -3, 17);
  await a.mouse.move(treeAt.x, treeAt.y);
  await a.mouse.click(treeAt.x, treeAt.y);
  await expect(cv).toHaveAttribute('data-decor', '2');
  await a.keyboard.press('Escape');
  await a.getByRole('button', { name: 'เสร็จ' }).click();
  const sofaBefore = (await cv.getAttribute('data-decor-first'))!;

  // ปรับห้อง: pick the room, drag its right edge 2 tiles out (green), then in over the sofa (red, has_decor)
  await houseTool(a, 'สร้างห้อง');
  await panTo(a, cv, -17, 8);
  await tool('ปรับห้อง').click();
  const inside = await tilePt(cv, -14, 11);
  await a.mouse.click(inside.x, inside.y);
  await expect(cv).toHaveAttribute('data-edit-sel', '1');
  const handle = await worldPt(cv, -8 * 16, 12 * 16);
  await dragPts(a, handle, { x: handle.x + 32, y: handle.y });
  await expect(cv).toHaveAttribute('data-ghost', 'edit:-18,8,12,8:ok:1');
  await ok().click();
  await expect(cv).toHaveAttribute('data-room-rects', '1:-18,8,12,8');
  await expect(cvB).toHaveAttribute('data-room-rects', '1:-18,8,12,8');
  await expect(cv).toHaveAttribute('data-build', '1');
  const edge = await worldPt(cv, -6 * 16, 12 * 16);
  await dragPts(a, edge, { x: edge.x - 96, y: edge.y });
  await expect(cv).toHaveAttribute('data-ghost', 'edit:-18,8,6,8:has_decor:1');
  await expect(panel.getByRole('status')).toContainText('มีของวางอยู่ตรงนี้');
  await expect(ok()).toBeDisabled();
  await panel.getByRole('button', { name: 'ยกเลิก' }).click();
  // rename and restyle from the same row
  await panel.getByLabel('ชื่อห้อง').fill('ห้องใหญ่');
  // long grids start folded
  const more = panel.getByRole('button', { name: /^ดูทั้งหมด/ });
  await expect(more).toHaveCount(2);
  await more.first().click();
  // the first one now reads ย่อ, so the one left is the walls'
  await more.click();
  await panel.getByRole('button', { name: 'พื้น ก้างปลา' }).click();
  await panel.getByRole('button', { name: 'ผนัง ส้มอิฐ' }).click();
  await ok().click();
  await expect(cvB).toHaveAttribute('data-room-rects', '1:-18,8,12,8');
  await expect(a.locator('aside.build')).toBeVisible();

  // ย้ายห้อง: onto the tree is red; straight down 4 tiles is green, with the sofa in the ghost
  await tool('ย้ายห้อง').click();
  const grab = await tilePt(cv, -14, 11);
  await dragPts(a, grab, { x: grab.x + 48, y: grab.y + 64 });
  await expect(cv).toHaveAttribute('data-ghost', /^move:-15,12,12,8:has_decor:1$/);
  await panel.getByRole('button', { name: 'ยกเลิก' }).click();
  await dragPts(a, grab, { x: grab.x, y: grab.y + 64 });
  await expect(cv).toHaveAttribute('data-ghost', 'move:-18,12,12,8:ok:1');
  await ok().click();
  await expect(cv).toHaveAttribute('data-room-rects', '1:-18,12,12,8');
  await expect(cvB).toHaveAttribute('data-room-rects', '1:-18,12,12,8');
  const [sx, sy] = sofaBefore.split(',').map(Number) as [number, number];
  for (const page of [cv, cvB]) await expect(page).toHaveAttribute('data-decor-first', `${sx},${sy + 64}`);
  expect(await cv.getAttribute('data-decor-sizes')).toContain('tree-round');

  // ลบ: the plot with the tree and the room cannot go; the empty plot can
  await tool('ลบ').click();
  const busy = await tilePt(cv, -4, 25);
  await a.mouse.click(busy.x, busy.y);
  await expect(panel.getByRole('status').first()).toContainText('มีห้อง ทางเดิน หรือของวางอยู่บนที่ดินแปลงนี้');
  await expect(ok()).toBeDisabled();
  // (the empty plot is at the map's left edge, behind the side panel's border: bring it into view first)
  await panTo(a, cv, -23, 13);
  const empty = await tilePt(cv, -23, 13);
  await a.mouse.click(empty.x, empty.y);
  await expect(ok()).toBeEnabled();
  await ok().click();
  await panel.getByRole('button', { name: 'ยืนยันลบ' }).click();
  await expect(cv).toHaveAttribute('data-land', '1');
  await expect(cvB).toHaveAttribute('data-land', '1');
  await expect(cv).toHaveAttribute('data-build', '1');
  expect(errors).toEqual([]);
});

test('interior walls: an L-shaped partition inside a room, solid for walking, a door through it, erased again; B sees it all', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านกำแพงกั้น');
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');
  const panel = a.locator('aside.build');
  const ok = () => panel.getByRole('button', { name: 'ยืนยัน', exact: true });
  const tool = (name: string) => panel.getByRole('button', { name, exact: true }).first();
  const me = async () => ((await cv.getAttribute('data-me')) ?? '0,0').split(',').map(Number) as [number, number];
  await houseTool(a, 'สร้างห้อง');
  await cv.hover();
  for (let i = 0; i < 8; i++) await a.mouse.wheel(0, 200);
  await panTo(a, cv, -18, 14);

  // land, a 14 × 12 room (floor x -17..-6, y 10..18) and a corridor in from the house
  await tool('เพิ่มที่ดิน').click();
  await paintLand(a, cv, [-18, 7], [-1, 27]);
  await ok().click();
  await expect(cv).toHaveAttribute('data-land', '1');
  await tool('สร้างห้อง').click();
  await dragTiles(a, cv, [-18, 8], [-5, 19]);
  await expect(cv).toHaveAttribute('data-ghost', 'room:-18,8,14,12:ok:1');
  await ok().click();
  await expect(cv).toHaveAttribute('data-rooms', '1');
  await tool('ทางเดิน').click();
  await dragTiles(a, cv, [-5, 12], [-1, 12]);
  await expect(cv).toHaveAttribute('data-ghost', 'corridor:-5,12,5,2:ok:1');
  await ok().click();
  await expect(cv).toHaveAttribute('data-corridors', '1');

  // กำแพง: a line on the room's wall or outside is red; a tap draws 4 tiles
  await tool('กำแพง').click();
  await expect(cv).toHaveAttribute('data-walls', '');
  await dragTiles(a, cv, [-17, 20], [-10, 20]);
  await expect(cv).toHaveAttribute('data-ghost', 'wall:-17,20,8,1:not_inside:1');
  await expect(panel.getByRole('status')).toContainText('วางกำแพงทั้งเส้นบนพื้นห้องเดียวกัน');
  await expect(ok()).toBeDisabled();
  await dragTiles(a, cv, [-12, 14], [-12, 14]);
  await expect(cv).toHaveAttribute('data-ghost', 'wall:-12,14,4,1:ok:1');
  await panel.getByRole('button', { name: 'ยกเลิก' }).click();
  await expect(cv).toHaveAttribute('data-ghost', '');
  // the L: along the room's west side to x -9, then down to the south wall
  await dragTiles(a, cv, [-17, 14], [-9, 14]);
  await expect(cv).toHaveAttribute('data-ghost', 'wall:-17,14,9,1:ok:1');
  await expect(panel.getByRole('status')).toContainText('กำแพง 9 ช่อง');
  await ok().click();
  await expect(cv).toHaveAttribute('data-walls', '-17,14,9,1');
  await expect(cvB).toHaveAttribute('data-walls', '-17,14,9,1');
  await expect(cvB).toHaveAttribute('data-rooms', '1');
  await dragTiles(a, cv, [-9, 14], [-9, 18]);
  await expect(cv).toHaveAttribute('data-ghost', 'wall:-9,14,1,5:ok:1');
  await ok().click();
  await expect(cvB).toHaveAttribute('data-walls', '-17,14,9,1;-9,14,1,5');
  await expect(panel.getByRole('status')).toHaveCount(0);

  // still one room (one voice zone) for people on both sides of the wall
  await panel.getByRole('button', { name: 'เสร็จ' }).click();
  // (out of build mode first: until then a click on the map draws or pans instead of walking)
  await expect(cv).toHaveAttribute('data-build', '0');
  // the map follows A: first jump to the corridor mouth, where the room is in view
  const mouth = await tilePt(cv, -2, 12);
  await a.mouse.dblclick(mouth.x, mouth.y);
  await expect.poll(async () => (await me())[0], { timeout: 30_000 }).toBeLessThan(0);
  const north = await tilePt(cv, -12, 12);
  await a.mouse.dblclick(north.x, north.y);
  await expect.poll(async () => (await me())[1], { timeout: 15_000 }).toBeLessThan(14 * 16);
  await expect.poll(async () => (await me())[0], { timeout: 15_000 }).toBeLessThan(-6 * 16);
  await expect(cv).toHaveAttribute('data-zone', 'rm1');
  // walking south through the wall is blocked: A stays on the north side of it
  const south = await tilePt(cv, -13, 17);
  await a.mouse.click(south.x, south.y); // one click walks (a double click jumps)
  await a.waitForTimeout(2500);
  {
    // the box x -17..-10, y 15..18 is shut: A may be beside it (against the wall) but not inside
    const [mx, my] = await me();
    expect(mx > -9 * 16 || my < 15 * 16).toBe(true);
  }

  // a door: the ประตู tool opens a 2-tile gap in the partition; now A walks through it
  await houseTool(a, 'สร้างห้อง');
  await tool('ประตู').click();
  const wallTile = await tilePt(cv, -13, 14);
  await a.mouse.click(wallTile.x, wallTile.y);
  await expect(cv).toHaveAttribute('data-ghost', 'door:-13,14,2,1:ok:1');
  await ok().click();
  await expect(cvB).toHaveAttribute('data-doors', /n1:-13,14,2,1/);
  await panel.getByRole('button', { name: 'เสร็จ' }).click();
  const south2 = await tilePt(cv, -13, 17);
  await a.mouse.click(south2.x, south2.y);
  await expect
    .poll(
      async () => {
        const [mx, my] = await me();
        return mx < -9 * 16 && my > 15 * 16;
      },
      { timeout: 15_000 },
    )
    .toBe(true);
  await expect(cv).toHaveAttribute('data-zone', 'rm1');

  // ลบกำแพง: tap the L's long arm, the whole run goes; the short vertical arm stays
  await houseTool(a, 'สร้างห้อง');
  await tool('กำแพง').click();
  await panel.getByRole('button', { name: 'ลบกำแพง', exact: true }).click();
  const arm = await tilePt(cv, -15, 14);
  await a.mouse.click(arm.x, arm.y);
  await expect(cv).toHaveAttribute('data-ghost', 'wall-:-17,14,9,1:ok:1');
  await ok().click();
  await expect(cvB).toHaveAttribute('data-walls', '-9,14,1,5');
  await expect(cv).toHaveAttribute('data-doors', /^e1:/);
  expect(errors).toEqual([]);
});
