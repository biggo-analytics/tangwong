import { expect, type Locator, type Page, test } from '@playwright/test';
import { planBounds, planById, planRoom } from '@tangwong/protocol';
import { closePeople, DEFAULT_MAP, houseTool, removeWing, settledView, twoInHouse } from './helpers';

test.afterEach(closePeople);

// pictures of the placed plan (look at them after changing the plan or a template)
// (the plan of the house's map: v1 east of the built-in meeting room, v2 ringed round the smaller house)
const plan = planById('office-wing', DEFAULT_MAP)!;
const rooms = plan.rooms.map((r) => planRoom(r)!);
const pieces = rooms.reduce((n, q) => n + q.pieces.length, 0);
const wing = planBounds(plan);
const BOX = `${wing.x},${wing.y},${wing.w},${wing.h}`;
// the middle of the plan, in tiles
const MID = { x: Math.round(wing.x + wing.w / 2), y: Math.round(wing.y + wing.h / 2) };
// where a room of her own goes to be in the way of the office: v1 east of the house, v2 on the office's own spot
const OFFICE = rooms[0]!.rect;

/** Pan the hand tool by the distance to the target, in CSS pixels. A wide viewport can reach the
 * camera bounds before the target is exactly centred, so verify visibility instead of panning forever. */
async function centerOn(page: Page, cv: Locator, tx: number, ty: number) {
  const box = (await cv.boundingBox())!;
  const width = box.width - 330; // keep clear of the builder panel
  const x = box.x + width / 2;
  const y = box.y + box.height / 2;
  const offset = async () => {
    const [left, top, scale] = (await settledView(cv)).split(',').map(Number) as [number, number, number];
    return { dx: x - (left + (tx + 0.5) * 16 * scale), dy: y - (top + (ty + 0.5) * 16 * scale) };
  };
  let pos = await offset();
  for (let step = 0; step < 6 && Math.hypot(pos.dx, pos.dy) > 25; step++) {
    const ratio = Math.max(1, Math.abs(pos.dx) / (width * 0.4), Math.abs(pos.dy) / (box.height * 0.4));
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + pos.dx / ratio, y + pos.dy / ratio, { steps: 3 });
    await page.mouse.up();
    const next = await offset();
    if (next.dx === pos.dx && next.dy === pos.dy) break;
    pos = next;
  }
  expect(Math.abs(pos.dx)).toBeLessThan(width / 2);
  expect(Math.abs(pos.dy)).toBeLessThan(box.height / 2);
}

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

async function openPlanCard(a: Page) {
  await houseTool(a, 'สร้างห้อง');
  const panel = a.locator('aside.build');
  await panel.getByRole('button', { name: 'ห้องพร้อมใช้', exact: true }).click();
  return panel;
}

test('office wing: one card places the whole plan on fresh land, doors open onto the corridor, a friend sees it all, and it can be taken back', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านผังออฟฟิศ');
  // (a new v2 house starts with the wing placed: these specs place it themselves)
  if (DEFAULT_MAP === 'v2') await removeWing(a, b);
  // wide enough for the whole 100-tile wing at the farthest zoom (1 map px = 1 screen px)
  await a.setViewportSize({ width: 2400, height: 900 });
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');
  await expect(cv).toHaveAttribute('data-land', '0');

  const panel = await openPlanCard(a);
  const card = panel.locator(`[data-plan="${plan.id}"]`);
  await expect(card).toContainText('ผังออฟฟิศทั้งชุด');
  await expect(card.locator('canvas')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'ยืนยัน', exact: true })).toBeDisabled();

  // one tap: the ghost of the whole plan sits at its own place, green, ready to confirm; nothing is placed yet
  await card.click();
  await expect(cv).toHaveAttribute('data-ghost', `plan:${BOX}:ok:1`);
  await expect(panel.getByRole('status')).toContainText('วางได้');
  await expect(cv).toHaveAttribute('data-rooms', '0');
  await a.waitForTimeout(1500);
  await panel.getByRole('button', { name: 'ยืนยัน', exact: true }).click();

  // everything arrived in one step, for both of them
  for (const c of [cv, cvB]) {
    await expect(c).toHaveAttribute('data-rooms', String(plan.rooms.length));
    await expect(c).toHaveAttribute('data-land', String(plan.land.length));
    await expect(c).toHaveAttribute('data-corridors', String(plan.corridors.length));
    await expect(c).toHaveAttribute('data-decor', String(pieces));
  }
  // every room has exactly one doorway: v1 has 4 on the north wall ("n") and 7 on the south wall ("s"); v2 has 2 on the
  // north wall (work rooms 7 and 8), 2 on the side walls (pantry, bath) and 8 on the south wall
  const doors = ((await cvB.getAttribute('data-doors')) ?? '').split(';');
  expect(doors).toHaveLength(plan.rooms.length);
  expect(doors.filter((d) => d.startsWith('n'))).toHaveLength(DEFAULT_MAP === 'v2' ? 2 : 4);
  expect(doors.filter((d) => d.startsWith('s'))).toHaveLength(DEFAULT_MAP === 'v2' ? 8 : 7);
  await expect(cv).toHaveAttribute('data-ghost', '');

  // the whole wing from far away, then close up
  await a.getByRole('button', { name: 'เลื่อนดูแผนที่' }).click();
  await centerOn(a, cv, MID.x, MID.y);
  await a.waitForTimeout(500);
  // the whole wing in one picture: a window wide enough for all 136 tiles beside the side panels
  await a.setViewportSize({ width: 3300, height: 900 });
  await centerOn(a, cv, MID.x, MID.y);
  await a.waitForTimeout(800);
  await a.setViewportSize({ width: 2400, height: 900 });
  await cv.hover();
  for (let i = 0; i < 14; i++) {
    const sc = Number((await cv.getAttribute('data-view'))!.split(',')[2]);
    if (sc >= 2.6) break;
    await a.mouse.wheel(0, -80);
    await a.waitForTimeout(200);
  }

  expect(errors).toEqual([]);
});

test('office wing: when something is in the way the ghost is red with the reason, and nothing is placed', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านผังติด');
  // (a new v2 house starts with the wing placed: these specs place it themselves)
  if (DEFAULT_MAP === 'v2') await removeWing(a, b);
  await a.setViewportSize({ width: 2400, height: 900 });
  const cv = a.locator('#wc');
  // land of her own is fine (the plan adds the rest), but a room of hers where the office goes is in the way
  await addLand(a, OFFICE.x - 2, OFFICE.y, 30, DEFAULT_MAP === 'v2' ? 18 : 24);
  await expect(cv).toHaveAttribute('data-land', '1');
  await a.evaluate(
    async ([x, y]) => {
      const id = location.pathname.split('/')[2];
      const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/houses/${id}/ws`);
      await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
      ws.send(JSON.stringify({ v: 1, t: 'room.add', x, y, w: 10, h: 8 }));
      await new Promise((ok) => setTimeout(ok, 400));
      ws.close();
    },
    [OFFICE.x + 1, OFFICE.y + 2],
  );
  await expect(cv).toHaveAttribute('data-rooms', '1');
  const panel = await openPlanCard(a);
  await panel.locator(`[data-plan="${plan.id}"]`).click();
  await expect(cv).toHaveAttribute('data-ghost', `plan:${BOX}:overlap:1`);
  await expect(panel.getByRole('status')).toContainText('ซ้อนกับของที่สร้างไว้แล้ว');
  await expect(panel.getByRole('button', { name: 'ยืนยัน', exact: true })).toBeDisabled();
  await a.waitForTimeout(800);
  await expect(b.locator('#wc')).toHaveAttribute('data-rooms', '1');
  expect(errors).toEqual([]);
});

test('office wing: the bar after placing takes the whole plan back in one tap, for everyone', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านผังเลิกวาง');
  // (a new v2 house starts with the wing placed: these specs place it themselves)
  if (DEFAULT_MAP === 'v2') await removeWing(a, b);
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');
  const panel = await openPlanCard(a);
  await panel.locator(`[data-plan="${plan.id}"]`).click();
  await expect(cv).toHaveAttribute('data-ghost', `plan:${BOX}:ok:1`);
  await panel.getByRole('button', { name: 'ยืนยัน', exact: true }).click();
  await expect(cvB).toHaveAttribute('data-rooms', String(plan.rooms.length));
  await expect(cvB).toHaveAttribute('data-decor', String(pieces));
  await expect(panel.locator('[data-plan-undo]')).toBeVisible();
  await panel.locator('[data-plan-undo]').click();
  for (const c of [cv, cvB]) {
    await expect(c).toHaveAttribute('data-rooms', '0');
    await expect(c).toHaveAttribute('data-corridors', '0');
    await expect(c).toHaveAttribute('data-land', '0');
    await expect(c).toHaveAttribute('data-decor', '0');
  }
  // and the same plan can be placed again
  await panel.locator(`[data-plan="${plan.id}"]`).click();
  await expect(cv).toHaveAttribute('data-ghost', `plan:${BOX}:ok:1`);
  expect(errors).toEqual([]);
});

test('office wing (map v2): a new house starts with the whole wing placed, arrivals stand at its junction, and without the wing at the map spawn', async ({
  browser,
}) => {
  test.skip(DEFAULT_MAP !== 'v2', 'the wing is for houses made with map v2');
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านผังจุดเกิด', undefined, DEFAULT_MAP, true);
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');
  const stand = async (c: Locator) => ((await c.getAttribute('data-me')) ?? '').split(',').map(Number);
  // already placed at creation, exactly the plan: rooms, land, corridors and furniture
  for (const c of [cv, cvB]) {
    await expect(c).toHaveAttribute('data-rooms', String(plan.rooms.length));
    await expect(c).toHaveAttribute('data-land', String(plan.land.length));
    await expect(c).toHaveAttribute('data-corridors', String(plan.corridors.length));
    await expect(c).toHaveAttribute('data-decor', String(pieces));
  }
  // both arrived at (336, -24)
  await expect.poll(async () => (await stand(cvB))[0]).toBe(336);
  expect((await stand(cvB))[1]).toBe(-24);
  // standing on a corridor the location chip says ทางเดิน, not ลานหน้าบ้าน
  await expect(b.locator('.loc b')).toHaveText('ทางเดิน');
  await expect.poll(async () => (await stand(cv))[0]).toBe(336);
  // without the wing: the map's own spawn, inside the under-house
  await removeWing(a);
  await b.reload();
  await expect(cvB).toHaveAttribute('data-me', /^360,\d+/);
  // and back: the plan card places it again, and a person who comes in now arrives at the junction
  const panel = await openPlanCard(a);
  await panel.locator(`[data-plan="${plan.id}"]`).click();
  await a.waitForTimeout(1500);
  await panel.getByRole('button', { name: 'ยืนยัน', exact: true }).click();
  await expect(cvB).toHaveAttribute('data-rooms', String(plan.rooms.length));
  await b.reload();
  await expect(cvB).toHaveAttribute('data-rooms', String(plan.rooms.length));
  await expect.poll(async () => (await stand(cvB))[0]).toBe(336);
  expect((await stand(cvB))[1]).toBe(-24);
  expect(errors).toEqual([]);
});

test('farmhouse: a new house places the whole farmhouse below itself, and a friend sees it all', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const farm = planById('farmhouse', 'v2')!;
  const count = farm.rooms.map((r) => planRoom(r)!).reduce((n, q) => n + q.pieces.length, 0);
  const box = planBounds(farm);
  const { a, b } = await twoInHouse(browser, errors, 'บ้านไร่', undefined, 'v2');
  await a.setViewportSize({ width: 1600, height: 900 });
  const cv = a.locator('#wc');
  const panel = await openPlanCard(a);
  const card = panel.locator('[data-plan="farmhouse"]');
  await expect(card).toContainText(farm.name);
  await card.click();
  await expect(cv).toHaveAttribute('data-ghost', `plan:${box.x},${box.y},${box.w},${box.h}:ok:1`);
  await panel.getByRole('button', { name: 'ยืนยัน', exact: true }).click();
  for (const c of [cv, b.locator('#wc')]) {
    await expect(c).toHaveAttribute('data-rooms', String(farm.rooms.length));
    await expect(c).toHaveAttribute('data-corridors', String(farm.corridors.length));
    await expect(c).toHaveAttribute('data-decor', String(count));
  }
  await a.getByRole('button', { name: 'เลื่อนดูแผนที่' }).click();
  await centerOn(a, cv, box.x + box.w / 2, box.y + 14);
  await cv.hover();
  for (let i = 0; i < 6; i++) await a.mouse.wheel(0, 200);
  await a.waitForTimeout(800);
  await a.screenshot({ path: test.info().outputPath('farmhouse.png') });
  expect(errors).toEqual([]);
});

test('space: a new house places the whole space station below itself, and a friend sees it all', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const space = planById('space', 'v2')!;
  const count = space.rooms.map((r) => planRoom(r)!).reduce((n, q) => n + q.pieces.length, 0);
  const box = planBounds(space);
  const { a, b } = await twoInHouse(browser, errors, 'อวกาศ', undefined, 'v2');
  await a.setViewportSize({ width: 1600, height: 900 });
  const cv = a.locator('#wc');
  const panel = await openPlanCard(a);
  const card = panel.locator('[data-plan="space"]');
  await expect(card).toContainText(space.name);
  await card.click();
  await expect(cv).toHaveAttribute('data-ghost', `plan:${box.x},${box.y},${box.w},${box.h}:ok:1`);
  await panel.getByRole('button', { name: 'ยืนยัน', exact: true }).click();
  for (const c of [cv, b.locator('#wc')]) {
    await expect(c).toHaveAttribute('data-rooms', String(space.rooms.length));
    await expect(c).toHaveAttribute('data-corridors', String(space.corridors.length));
    await expect(c).toHaveAttribute('data-decor', String(count));
  }
  expect(errors).toEqual([]);
});
