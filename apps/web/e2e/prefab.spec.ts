import { expect, type Locator, type Page, test } from '@playwright/test';
import { PREFABS, prefabById } from '@tangwong/protocol';
import { closePeople, houseTool, settledView, twoInHouse } from './helpers';

test.afterEach(closePeople);

// pictures of the placed rooms (look at them after changing a template or a piece)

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

/** Pan until a map tile is in the middle of the part of the canvas the side panel leaves free. */
async function centerOn(page: Page, cv: Locator, tx: number, ty: number) {
  const box = (await cv.boundingBox())!;
  const goal = { x: box.x + (box.width - 330) / 2, y: box.y + box.height / 2 };
  for (let i = 0; i < 60; i++) {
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
    await page.waitForTimeout(60);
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

/** Where each template goes on the test land (a 64 × 30 plot east of the house): [x, y] of the footprint. */
const AT: Record<string, [number, number]> = {
  'office-8': [61, 2],
  'private-work': [82, 2],
  'private-rest': [95, 2],
  'private-suite': [92, 18],
  pantry: [61, 18],
  bath: [78, 18],
  meeting: [108, 2],
};

test('prefab rooms: pick, see the ghost go green or red with a reason, confirm, and a friend sees the room and its furniture', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านห้องพร้อมใช้');
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');
  await addLand(a, 59, 0, 64, 30);
  await expect(cv).toHaveAttribute('data-land', '1');
  await expect(cvB).toHaveAttribute('data-land', '1');

  // A stale tab can receive the SPA fallback for a missing asset. Room previews must keep working.
  // Intercept before the page's service worker can serve a cached copy.
  await a.evaluate(() => {
    const fetchAsset = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (/\/assets\/world-[\w-]+\.wasm$/.test(url)) {
        performance.mark('missing-world');
        return new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html' } });
      }
      return fetchAsset(input, init);
    };
  });
  await houseTool(a, 'สร้างห้อง');
  const panel = a.locator('aside.build');
  await panel.getByRole('button', { name: 'ห้องพร้อมใช้', exact: true }).click();
  // every template is a card with a picture, its size and what is in it
  // (the compact-c plan's smaller variants, named -c and -cl, are placed by that plan)
  for (const p of PREFABS.filter((q) => !/-cl?$/.test(q.id))) {
    const card = panel.locator(`[data-prefab="${p.id}"]`);
    await expect(card).toContainText(p.name);
    await expect(card).toContainText(`${p.w} × ${p.h} ช่อง`);
    await expect(card.locator('canvas')).toBeVisible();
  }
  await cv.hover();
  for (let i = 0; i < 6; i++) await a.mouse.wheel(0, 200);
  await expect.poll(async () => Number((await cv.getAttribute('data-view'))!.split(',')[2])).toBeLessThan(1.1);

  // the pantry: over the first house it is red (no land) with the reason
  await panel.locator('[data-prefab="pantry"]').click();
  const p = prefabById('pantry')!;
  await panTo(a, cv, 56, 12);
  const onHouse = await tilePt(cv, 50, 14);
  await a.mouse.move(onHouse.x, onHouse.y);
  await expect(cv).toHaveAttribute('data-ghost', /^prefab:\d+,\d+,14,10:no_land:0$/);
  await expect(panel.getByRole('status')).toContainText('ต้องอยู่บนที่ดินใหม่');
  await expect(panel.getByRole('button', { name: 'ยืนยัน', exact: true })).toBeDisabled();
  // out on the grass beyond the land it is red too
  await panTo(a, cv, 70, 12);
  const far = await tilePt(cv, 70, 40);
  await a.mouse.move(far.x, far.y);
  await expect(cv).toHaveAttribute('data-ghost', /^prefab:.*:no_land:0$/);

  // on the new land it follows the pointer and goes green; a click pins it, confirm places it
  const [px, py] = AT.pantry!;
  await panTo(a, cv, px + 7, py + 5);
  const spot = await tilePt(cv, px + Math.floor(p.w / 2), py + Math.floor(p.h / 2));
  await a.mouse.move(spot.x, spot.y);
  await expect(cv).toHaveAttribute('data-ghost', `prefab:${px},${py},14,10:ok:0`);
  await a.mouse.click(spot.x, spot.y);
  await expect(cv).toHaveAttribute('data-ghost', `prefab:${px},${py},14,10:ok:1`);
  await expect(cv).toHaveAttribute('data-decor', '0');
  await panel.getByRole('button', { name: 'ยืนยัน', exact: true }).click();
  await expect(cv).toHaveAttribute('data-rooms', '1');
  await expect(cvB).toHaveAttribute('data-rooms', '1');
  // all the furniture came in the same step, for both of them
  await expect(cv).toHaveAttribute('data-decor', String(p.pieces.length));
  await expect(cvB).toHaveAttribute('data-decor', String(p.pieces.length));
  await expect(cv).toHaveAttribute('data-doors', new RegExp(`^s\\d+:${px + 6},${py + 9},2,1$`));
  await expect(cvB).toHaveAttribute('data-doors', /^s\d+:/);
  await expect(panel).toBeVisible();

  // the same spot again is now taken: red, overlap
  await a.mouse.move(spot.x + 2, spot.y + 2);
  await expect(cv).toHaveAttribute('data-ghost', /^prefab:.*:overlap:0$/);
  expect(await a.evaluate(() => performance.getEntriesByName('missing-world').length)).toBe(1);
  expect(errors).toEqual([]);
});

test('prefab rooms: all seven templates place, look right, and the furniture is ordinary afterwards', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านห้องพร้อมใช้ 7 แบบ');
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');
  await addLand(a, 59, 0, 64, 30);
  await expect(cv).toHaveAttribute('data-land', '1');
  await houseTool(a, 'สร้างห้อง');
  const panel = a.locator('aside.build');
  await panel.getByRole('button', { name: 'ห้องพร้อมใช้', exact: true }).click();
  await cv.hover();
  for (let i = 0; i < 6; i++) await a.mouse.wheel(0, 200);

  let rooms = 0;
  let pieces = 0;
  // (the compact-c plan's smaller variants, named -c and -cl, are placed by that plan)
  for (const p of PREFABS.filter((q) => !/-cl?$/.test(q.id))) {
    const [x, y] = AT[p.id]!;
    await panel.locator(`[data-prefab="${p.id}"]`).click();
    await panTo(a, cv, x + Math.floor(p.w / 2), y + Math.floor(p.h / 2));
    const at = await tilePt(cv, x + Math.floor(p.w / 2), y + Math.floor(p.h / 2));
    await a.mouse.move(at.x, at.y);
    await expect(cv).toHaveAttribute('data-ghost', `prefab:${x},${y},${p.w},${p.h}:ok:0`);
    await a.mouse.click(at.x, at.y);
    await expect(cv).toHaveAttribute('data-ghost', `prefab:${x},${y},${p.w},${p.h}:ok:1`);
    await panel.getByRole('button', { name: 'ยืนยัน', exact: true }).click();
    rooms += 1;
    pieces += p.pieces.length;
    await expect(cv).toHaveAttribute('data-rooms', String(rooms));
    await expect(cvB).toHaveAttribute('data-rooms', String(rooms));
    await expect(cv).toHaveAttribute('data-decor', String(pieces));
    await expect(cvB).toHaveAttribute('data-decor', String(pieces));
  }
  // the interior walls of the bathroom (stall partitions) and of the suite (the partition) are all there
  const wallCount = PREFABS.filter((q) => !/-cl?$/.test(q.id)).reduce((n, p) => n + p.walls.length, 0);
  expect(((await cvB.getAttribute('data-walls')) ?? '').split(';')).toHaveLength(wallCount);

  // a picture of every room, zoomed in
  await panel.getByRole('button', { name: 'เลื่อนดูแผนที่' }).click();
  await expect(cv).toHaveAttribute('data-ghost', '');
  await a.mouse.move(500, 400);
  for (let i = 0; i < 12; i++) {
    const sc = Number((await cv.getAttribute('data-view'))!.split(',')[2]);
    if (sc >= 1.9) break;
    await a.mouse.wheel(0, -60);
    await a.waitForTimeout(200);
  }

  // furniture is ordinary: in decorate mode the first piece of the first room drags to a new spot, a friend sees it
  await panel.getByRole('button', { name: 'เสร็จ' }).click();
  await houseTool(a, 'แต่งบ้าน');
  const first = prefabById('office-8')!.pieces[0]!;
  await centerOn(a, cv, 61 + 9, 2 + 7);
  const before = (await cv.getAttribute('data-decor-first'))!;
  expect(before).toBe(`${61 * 16 + first.dx},${2 * 16 + first.dy}`);
  const c = await tilePt(cv, 0, 0);
  const sx = c.left + (61 * 16 + first.dx + 3) * c.sc;
  const sy = c.top + (2 * 16 + first.dy - 8) * c.sc;
  await a.mouse.move(sx, sy);
  await a.mouse.down();
  await a.mouse.move(sx, sy - 24 * c.sc, { steps: 6 });
  await a.mouse.up();
  // (a desk with a monitor on it moves up, where its foot is free; the monitor stays where it was as its own piece)
  await expect(cv).toHaveAttribute('data-decor-first', `${61 * 16 + first.dx},${2 * 16 + first.dy - 24}`);
  await expect(cvB).toHaveAttribute('data-decor-first', `${61 * 16 + first.dx},${2 * 16 + first.dy - 24}`);
  await expect(cv).toHaveAttribute('data-decor', String(pieces));
  expect(errors).toEqual([]);
});
