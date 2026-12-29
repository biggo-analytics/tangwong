import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { roomFloor } from '@tangwong/protocol';
import { spySeats } from '../src/art/spy-set';
import { closePeople, gamesTab, houseTool, onboard, person, settledView } from './helpers';

test.afterEach(closePeople);

// The หาสายลับ sofa set: one piece (94 x 82 px) with eight seats, bound to a spy table like the board sets are.
const NAMES = ['ต้น', 'แพรว', 'มิ้น', 'กล้า'];
const ITEM = 'spy-set';
const NAME = 'โต๊ะหาสายลับ (8 ที่นั่ง)';
const LAND = { x: 14, y: 28, w: 24, h: 16 };
const ROOM = { x: 16, y: 30, w: 16, h: 12 };
const floor = roomFloor(ROOM);

async function viewOf(cv: Locator) {
  const view = await settledView(cv);
  const [left, top, sc] = view.split(',').map(Number) as [number, number, number];
  return { left, top, sc };
}
async function mp(cv: Locator, wx: number, wy: number) {
  const v = await viewOf(cv);
  return { x: v.left + wx * v.sc, y: v.top + wy * v.sc };
}
async function panTo(page: Page, cv: Locator, wx: number, wy: number) {
  const box = (await cv.boundingBox())!;
  for (let i = 0; i < 80; i++) {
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
/** Where the engine says the set's middle is on screen (client px). */
async function screenOf(cv: Locator) {
  const all = ((await cv.getAttribute('data-decor-screen')) ?? '').split(';');
  const hit = all.find((s) => s.startsWith(`${ITEM}:`));
  if (!hit) throw new Error(`${ITEM} is not on the map: ${all.join(' ')}`);
  const [x, y] = hit
    .slice(ITEM.length + 1)
    .split(',')
    .map(Number) as [number, number];
  return { x, y };
}
/** Client px of the centre of a seat's box (a double click there sits in that seat). */
async function seatAt(cv: Locator, seat: number) {
  const mid = await screenOf(cv);
  const v = await viewOf(cv);
  // the piece's bottom-left corner in the map, from its middle (94 x 82)
  const x0 = (mid.x - v.left) / v.sc - 47;
  const y0 = (mid.y - v.top) / v.sc + 41;
  const [bx, by, bw, bh] = spySeats({ x: x0, y: y0 })[seat]!.box;
  return mp(cv, bx + bw / 2, by + bh / 2);
}

async function fourInHouse(browser: Browser, errors: string[]) {
  const a = await person(await browser.newContext(), errors);
  await a.goto('/');
  await onboard(a, NAMES[0]!);
  await a.getByLabel('ชื่อบ้าน').fill('บ้านโซฟาสายลับ');
  await a.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await a.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  const invite = await a.evaluate(async () => {
    const id = location.pathname.split('/')[2];
    const r = await fetch(`/api/houses/${id}/invite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    return ((await r.json()) as { url: string }).url;
  });
  const others: Page[] = [];
  for (const name of NAMES.slice(1)) {
    const p = await person(await browser.newContext(), errors);
    await p.goto(invite);
    await onboard(p, name);
    await expect(p.getByText('เชื่อมต่อแล้ว')).toBeVisible();
    others.push(p);
  }
  return [a, ...others] as [Page, Page, Page, Page];
}

async function buildRoom(a: Page) {
  await send(a, [
    { t: 'land.add', ...LAND },
    { t: 'room.add', ...ROOM },
  ]);
  await expect(a.locator('#wc')).toHaveAttribute('data-rooms', '1');
}
/** Place a set from the "เกมกระดาน" tab: pick, click the floor (the click is the middle of the piece; dy moves its bottom edge). */
async function placeSet(a: Page, dx: number, dy: number, count: number) {
  const cv = a.locator('#wc');
  const x = (floor.x + 2) * 16 + dx;
  const y = (floor.y + 8) * 16 + dy;
  await houseTool(a, 'แต่งบ้าน');
  await expect(a.locator('aside.decor')).toBeVisible();
  await a
    .locator('.decor-nav')
    .getByRole('button', { name: /^เกมกระดาน/ })
    .click();
  // one set per board game and the spy sofa (board-sets.spec counts the same tab)
  await expect(a.locator('.decor-grid .decor-tile')).toHaveCount(8);
  await a.getByRole('button', { name: NAME }).click();
  await panTo(a, cv, x + 47, y - 40);
  const at = await mp(cv, x + 47, y - 41);
  await a.mouse.move(at.x - 20, at.y - 10);
  await a.mouse.move(at.x, at.y, { steps: 4 });
  await a.waitForTimeout(200);
  await a.mouse.click(at.x, at.y);
  await expect(cv).toHaveAttribute('data-decor', String(count));
  await a.keyboard.press('Escape');
  await a.getByRole('button', { name: 'เสร็จ' }).click();
}
const settle = (p: Page) => p.waitForTimeout(500);
/** Zoom with the wheel about the middle of the map until the zoom passes the test (the dock buttons are too coarse to reach the whole house). */
async function zoomTo(p: Page, more: boolean, done: (sc: number) => boolean) {
  const cv = p.locator('#wc');
  const box = (await cv.boundingBox())!;
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < 16 && !done((await viewOf(cv)).sc); i++) {
    await p.mouse.wheel(0, more ? -120 : 240);
    await p.waitForTimeout(250);
  }
  await p.waitForTimeout(500);
}
/** Walk (jump) to the front of the set, as a person would, then back at the game's own zoom; stopping there opens the set's card. */
async function goNear(p: Page) {
  const cv = p.locator('#wc');
  const sc0 = (await viewOf(cv)).sc;
  await zoomTo(p, false, (sc) => sc < 1.05);
  const mid = await screenOf(cv);
  const v = await viewOf(cv);
  const wx = (mid.x - v.left) / v.sc;
  const wy = (mid.y - v.top) / v.sc + 41 + 8;
  const to = await mp(cv, wx, wy);
  await p.mouse.dblclick(to.x, to.y);
  await expect
    .poll(async () => {
      const [mx, my] = (await cv.getAttribute('data-me'))!.split(',').map(Number) as [number, number];
      return Math.hypot(mx - wx, my - wy);
    })
    .toBeLessThan(24);
  await zoomTo(p, true, (sc) => sc >= sc0 * 0.97);
  await settle(p);
}
const tableOf = (p: Page) => p.getByRole('region', { name: 'วงหาสายลับ' });

test('spy sofa set: place, sit by double click, start a round, tag, card, spectate without secrets, delete and undo', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  const [a, b, c, d] = await fourInHouse(browser, errors);
  const cv = a.locator('#wc');
  await buildRoom(a);

  // placing: one piece 94 x 82 px with its own spy table; the others see it
  await placeSet(a, 0, 0, 1);
  await expect(cv).toHaveAttribute('data-decor-sizes', /spy-set:94x82/);
  await expect(d.locator('#wc')).toHaveAttribute('data-decor', '1');

  // walking up to it (and stopping) opens its card: nobody is there yet
  await goNear(a);
  const card = a.locator('[data-board-card]');
  await expect(card).toBeVisible();
  await expect(card).toContainText('โต๊ะหาสายลับ');
  await expect(card).toContainText('ยังไม่มีใครนั่ง (0/8)');
  await expect(card.getByRole('button', { name: 'นั่งเล่น' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'ดูเกม' })).toBeVisible();
  await a.keyboard.press('Escape');
  await expect(card).toHaveCount(0);

  // a double click on a seat joins that seat of the spy table: A top left (seat 0), B left sofa (4), C behind (2)
  const seats: [Page, number][] = [
    [a, 0],
    [b, 4],
    [c, 2],
  ];
  for (const [p, seat] of seats) {
    const pc = p.locator('#wc');
    if (p !== a) {
      await goNear(p);
      // the card opens when the walk stops: wait for it, or it appears after Escape and covers the seat
      await expect(p.locator('[data-board-card]')).toBeVisible();
    }
    await p.keyboard.press('Escape');
    await expect(p.locator('[data-board-card]')).toHaveCount(0);
    // the camera may still be gliding and a slow browser may eat the double click: aim again until the table opens
    await expect(async () => {
      // a card left open by a missed try would cover the seat
      await p.keyboard.press('Escape');
      await expect(p.locator('[data-board-card]')).toHaveCount(0);
      await settledView(pc);
      const at = await seatAt(pc, seat);
      await p.mouse.dblclick(at.x, at.y);
      await expect(tableOf(p).getByRole('heading', { name: 'วงหาสายลับ' })).toBeVisible({ timeout: 4_000 });
    }).toPass({ timeout: 45_000 });
    await expect(tableOf(p).locator('.spy-chip')).toHaveCount(seats.findIndex((s) => s[0] === p) + 1);
  }
  // the sofas show them seated: each seat is the one double clicked (the table's seat numbers)
  const t0 = tableOf(a);
  await expect(t0.locator('.spy-chip')).toHaveCount(3);
  await expect(t0.getByRole('button', { name: 'เริ่มเกม', exact: true })).toBeEnabled();
  await t0.getByRole('button', { name: 'เริ่มเกม', exact: true }).click();
  for (const [p] of seats) await expect(tableOf(p).locator('[data-card-place]')).toBeVisible();
  // (they stay on their game screens: leaving a screen stands the avatar up, so the others see them seated only while it is open)

  // D (not seated) sees the live tag over the heads: "กำลังเล่น · ต้น กับ มิ้น +1 คน" (the tag is drawn on the canvas), and the list shows the table
  const dcv = d.locator('#wc');
  // from afar (D stands outside everybody's circle, so no video tiles hide the sitters): the whole set, a smaller scale
  const dsc = (await viewOf(dcv)).sc;
  await zoomTo(d, false, (sc) => sc < 1.35);
  await zoomTo(d, true, (sc) => sc >= dsc * 0.97);
  // Check the live table before approaching the set so the dialog cannot cover its card.
  const gallery = await gamesTab(d);
  await expect(gallery.locator('article.wong', { hasText: 'วงหาสายลับ' })).toBeVisible();
  await d.keyboard.press('Escape');
  await expect(gallery).toBeHidden();
  await goNear(d);

  // D stopped at the front: the card says it is running; D watches
  const dcard = d.locator('[data-board-card]');
  await expect(dcard).toBeVisible();
  await expect(dcard).toContainText('กำลังเล่น');
  await expect(dcard).toContainText('ต้น กับ มิ้น กับ แพรว');
  await dcard.getByRole('button', { name: 'ดูเกม' }).click();
  const watch = tableOf(d);
  await expect(watch).toBeVisible();
  await expect(watch).toHaveAttribute('data-spectate', '1');
  // read-only and no secret: no seat to take, no card with the place, no hide button
  await expect(watch.getByRole('button', { name: 'นั่งเล่น' })).toHaveCount(0);
  await expect(watch.locator('[data-card-place]')).toHaveCount(0);
  await expect(watch.locator('.spy-gcard')).toHaveCount(0);
  await expect(watch.locator('.spy-chip')).toHaveCount(3);
  await d.waitForTimeout(400);
  await watch.getByRole('button', { name: 'กลับเข้าบ้าน' }).click();
  await expect(watch).toHaveCount(0);

  // the games popup's picture for หาสายลับ is this set (live: with cards on the table)
  await d.getByRole('button', { name: 'ตั้งวง', exact: true }).click();
  const popup = d.getByRole('dialog', { name: 'เกม' });
  await expect(popup.getByRole('button', { name: /^เล่นหาสายลับ/ })).toBeVisible();
  await d.waitForTimeout(800);
  await popup.getByRole('button', { name: 'ปิด' }).first().click();

  // A leaves the screen (and stands up; the round goes on with B and C), then deleting the set while it runs is turned down
  await tableOf(a).getByRole('button', { name: 'กลับเข้าบ้าน' }).click();
  await expect(tableOf(a)).toHaveCount(0);
  await houseTool(a, 'แต่งบ้าน');
  const bar = a.locator('.decor-bar');
  // the camera and the decorate mode settle on a slow runner: aim again until the piece is picked
  await expect(async () => {
    const at = await screenOf(cv);
    // the side panel can lie over the piece: slide the camera until the piece is clear of it
    const panel = await a.locator('aside.decor').boundingBox();
    if (panel && at.x > panel.x - 40) {
      await a.keyboard.down('ArrowRight');
      await a.waitForTimeout(150);
      await a.keyboard.up('ArrowRight');
      throw new Error('piece under the panel, panned');
    }
    await a.mouse.click(at.x, at.y - 6);
    await expect(bar).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await bar.getByRole('button', { name: 'ลบ', exact: true }).click();
  await expect(a.getByText('รอให้จบเกมก่อนลบโต๊ะนี้')).toBeVisible();
  await expect(cv).toHaveAttribute('data-decor', '1');
  await a.getByRole('button', { name: 'เสร็จ' }).click();
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

test('spy sofa set: delete an idle set and undo; the fifth set gives the friendly error', async ({ browser }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  const [a] = await fourInHouse(browser, errors);
  const cv = a.locator('#wc');
  await buildRoom(a);
  await placeSet(a, 0, 0, 1);
  const gallery = await gamesTab(a);
  await expect(gallery.locator('article.wong', { hasText: 'วงหาสายลับ' })).toHaveCount(0);
  await a.keyboard.press('Escape');
  await expect(gallery).toBeHidden();

  // delete (idle) closes its table; undo brings the piece back with a table
  await houseTool(a, 'แต่งบ้าน');
  await panTo(a, cv, (floor.x + 2) * 16 + 47, (floor.y + 8) * 16 - 41);
  const at = await screenOf(cv);
  await a.mouse.click(at.x, at.y - 6);
  const bar = a.locator('.decor-bar');
  await expect(bar).toBeVisible();
  await bar.getByRole('button', { name: 'ลบ', exact: true }).click();
  await expect(cv).toHaveAttribute('data-decor', '0');
  await expect(cv).toHaveAttribute('data-set-boards', '');
  const undo = a.locator('[data-decor-undo]');
  await expect(undo).toContainText(/ลบ .+ แล้ว/);
  await undo.getByRole('button', { name: 'เลิกทำ' }).click();
  await expect(cv).toHaveAttribute('data-decor', '1');
  await a.getByRole('button', { name: 'เสร็จ' }).click();
  // the spy table is back (a table of its own, spy-1)
  const tid = await a.evaluate(async () => {
    const id = location.pathname.split('/')[2];
    const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/houses/${id}/ws`);
    return await new Promise<string[]>((ok) => {
      ws.addEventListener('message', (e) => {
        const m = JSON.parse(String(e.data));
        if (m.t !== 'welcome') return;
        ws.close();
        ok(m.tables.map((t: { table: string }) => t.table));
      });
    });
  });
  expect(tid).toContain('spy-1');

  // four sets in all, a fifth is turned down: the friendly message, no piece added
  for (const [i, [dx, dy]] of (
    [
      [-90, 0],
      [90, 0],
      [0, 100],
    ] as const
  ).entries())
    await send(a, [{ t: 'decor.add', item: ITEM, x: 200 + dx + i, y: 700 + dy }]);
  await expect(cv).toHaveAttribute('data-decor', '4');
  // (the answer goes to the connection that asked, so ask over a socket of our own and read it)
  const code = await a.evaluate(async () => {
    const id = location.pathname.split('/')[2];
    const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/houses/${id}/ws`);
    await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
    const got = new Promise<string>((ok) =>
      ws.addEventListener('message', (e) => {
        const m = JSON.parse(String(e.data));
        if (m.t === 'error') ok(m.code);
      }),
    );
    ws.send(JSON.stringify({ v: 1, t: 'decor.add', item: 'spy-set', x: 500, y: 700 }));
    const r = await Promise.race([got, new Promise<string>((ok) => setTimeout(() => ok('none'), 4000))]);
    ws.close();
    return r;
  });
  expect(code).toBe('set_no_table');
  await expect(cv).toHaveAttribute('data-decor', '4');
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});
