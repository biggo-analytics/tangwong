import { expect, type Locator, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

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
  return { x: left + (tx + 0.5) * 16 * sc, y: top + (ty + 0.5) * 16 * sc };
}

/** Pan the free camera (arrow keys) until a map tile sits well inside the canvas. */
async function panTo(page: Page, cv: Locator, tx: number, ty: number) {
  const box = (await cv.boundingBox())!;
  for (let i = 0; i < 60; i++) {
    const p = await tilePt(cv, tx, ty);
    const key =
      p.x < box.x + box.width * 0.45
        ? 'ArrowLeft'
        : p.x > box.x + box.width * 0.55
          ? 'ArrowRight'
          : p.y < box.y + box.height * 0.45
            ? 'ArrowUp'
            : p.y > box.y + box.height * 0.55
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

test("a friend who owns a room: the furniture ghost is red in someone else's room and in a vacant one, white in their own", async ({
  browser,
}) => {
  test.setTimeout(200_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเจ้าของห้องแต่ง');
  const cvB = b.locator('#wc');
  // three private rooms side by side: A owns the first, B the second, the third is vacant
  await send(a, [
    { t: 'land.add', x: 59, y: 0, w: 40, h: 20 },
    { t: 'room.prefab', prefab: 'private-work', x: 60, y: 2 },
    { t: 'room.prefab', prefab: 'private-work', x: 72, y: 2 },
    { t: 'room.prefab', prefab: 'private-work', x: 84, y: 2 },
    { t: 'room.own', id: 1, op: 'claim' },
  ]);
  await send(b, [{ t: 'room.own', id: 2, op: 'claim' }]);
  await expect(cvB).toHaveAttribute('data-rooms', '3');
  await expect(cvB).toHaveAttribute('data-plates', /1:open:ห้องของต้น;2:open:ห้องของแพรว;3:vacant/);

  // B is not a decorator, but owns a room: the furnishing button is there, and the ghost follows the rules
  await expect(b.getByRole('button', { name: 'แต่งบ้าน' })).toBeVisible();
  await b.getByRole('button', { name: 'แต่งบ้าน' }).click();
  await b.getByLabel('ค้นหาของแต่งบ้าน').fill('plant');
  await b.locator('.decor-tile').first().click();
  await expect(cvB).toHaveAttribute('data-placing', '1');
  await cvB.hover();
  // zoomed out so all three rooms are in view, the free camera panned over them
  for (let i = 0; i < 6; i++) await b.mouse.wheel(0, 200);
  await b.waitForTimeout(600);
  await panTo(b, cvB, 78, 8);
  // the floor of each room: the middle of its inner floor
  const spot = async (x: number) => {
    const p = await tilePt(cvB, x + 6, 8);
    await b.mouse.move(p.x, p.y);
    await b.waitForTimeout(250);
  };
  await spot(72); // B's own room
  await expect(cvB).toHaveAttribute('data-decor-ghost', 'ok');
  await spot(60); // A's room
  await expect(cvB).toHaveAttribute('data-decor-ghost', 'no');
  await spot(84); // the vacant room
  await expect(cvB).toHaveAttribute('data-decor-ghost', 'no');
  // outside any room (the lawn of the plot) is not theirs to furnish either
  const lawn = await tilePt(cvB, 90, 17);
  await b.mouse.move(lawn.x, lawn.y);
  await b.waitForTimeout(250);
  await expect(cvB).toHaveAttribute('data-decor-ghost', 'no');

  // clicking in a red spot places nothing; in their own room it places the piece
  const before = Number(await cvB.getAttribute('data-decor'));
  await spot(60);
  await b.mouse.down();
  await b.mouse.up();
  await b.waitForTimeout(500);
  await expect(cvB).toHaveAttribute('data-decor', String(before));
  await spot(72);
  await b.mouse.down();
  await b.mouse.up();
  await expect(cvB).toHaveAttribute('data-decor', String(before + 1));
  expect(errors).toEqual([]);
});
