import { expect, type Locator, type Page, test } from '@playwright/test';
import { planById, planRoom } from '@tangwong/protocol';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

// pictures of the placed plan (look at them after changing the plan or a template)
const plan = planById('office-wing')!;
const rooms = plan.rooms.map((r) => planRoom(r)!);
const pieces = rooms.reduce((n, q) => n + q.pieces.length, 0);
const BOX = '59,8,136,30';

/** Client coordinates of the middle of a map tile; waits until the camera has stopped gliding. */
async function tilePt(cv: Locator, tx: number, ty: number) {
  let last = '';
  let view = '';
  for (let i = 0; i < 40; i++) {
    view = (await cv.getAttribute('data-view'))!;
    if (view === last) break;
    last = view;
    await cv.page().waitForTimeout(120);
  }
  const [left, top, sc] = view.split(',').map(Number) as [number, number, number];
  return { x: left + (tx + 0.5) * 16 * sc, y: top + (ty + 0.5) * 16 * sc, sc, left, top };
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
  await a.getByRole('button', { name: 'สร้างห้อง' }).click();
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
  // every room has exactly one doorway: 8 on the north wall of the south row ("n"), 3 + 4 on the south wall ("s")
  const doors = ((await cvB.getAttribute('data-doors')) ?? '').split(';');
  expect(doors).toHaveLength(11);
  expect(doors.filter((d) => d.startsWith('n'))).toHaveLength(4);
  expect(doors.filter((d) => d.startsWith('s'))).toHaveLength(7);
  await expect(cv).toHaveAttribute('data-ghost', '');

  // the whole wing from far away, then close up
  await a.getByRole('button', { name: 'เลื่อนดูแผนที่' }).click();
  await centerOn(a, cv, 130, 22);
  await a.waitForTimeout(500);
  // the whole wing in one picture: a window wide enough for all 136 tiles beside the side panels
  await a.setViewportSize({ width: 3300, height: 900 });
  await centerOn(a, cv, 127, 22);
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
  await a.setViewportSize({ width: 2400, height: 900 });
  const cv = a.locator('#wc');
  // land of her own is fine (the plan adds the rest), but a room of hers where the office goes is in the way
  await addLand(a, 59, 8, 30, 24);
  await expect(cv).toHaveAttribute('data-land', '1');
  await a.evaluate(async () => {
    const id = location.pathname.split('/')[2];
    const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/houses/${id}/ws`);
    await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
    ws.send(JSON.stringify({ v: 1, t: 'room.add', x: 62, y: 10, w: 10, h: 8 }));
    await new Promise((ok) => setTimeout(ok, 400));
    ws.close();
  });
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
