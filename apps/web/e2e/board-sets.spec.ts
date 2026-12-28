import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { roomFloor } from '@tangwong/protocol';
import { closePeople, houseTool, settledView, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** A room on new land just south of the first house, a few steps from where people appear. */
const LAND = { x: 14, y: 28, w: 24, h: 16 };
const ROOM = { x: 16, y: 30, w: 16, h: 12 };
const floor = roomFloor(ROOM);

/** Client coordinates of the map's origin and the scale; waits until the camera has stopped gliding. */
async function viewOf(cv: Locator) {
  const view = await settledView(cv);
  const [left, top, sc] = view.split(',').map(Number) as [number, number, number];
  return { left, top, sc };
}
async function mp(cv: Locator, wx: number, wy: number) {
  const v = await viewOf(cv);
  return { x: v.left + wx * v.sc, y: v.top + wy * v.sc };
}
/** Pan the free camera (arrow keys while decorating) until a map point sits in the left half of the canvas. */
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
/**
 * Where the engine says a placed piece is on screen (client px): "item:x,y;…". The default zoom depends on the browser's
 * pixel ratio, so the set can sit under the dock; then zoom out a little more until a click would reach the map.
 */
async function screenOf(cv: Locator, item: string) {
  const page = cv.page();
  let at = { x: 0, y: 0 };
  for (let i = 0; i < 4; i++) {
    // the camera glides after a zoom or a walk: wait until it stands still, or the click lands beside the piece
    await settledView(cv);
    const all = ((await cv.getAttribute('data-decor-screen')) ?? '').split(';');
    const hit = all.find((s) => s.startsWith(`${item}:`));
    if (!hit) throw new Error(`${item} is not on the map: ${all.join(' ')}`);
    const [x, y] = hit
      .slice(item.length + 1)
      .split(',')
      .map(Number) as [number, number];
    at = { x, y };
    const open = await page.evaluate(([px, py]) => document.elementFromPoint(px!, py!)?.id === 'wc', [x, y]);
    if (open) break;
    await page.getByRole('button', { name: 'ซูมออก' }).click();
    await page.waitForTimeout(500);
  }
  return at;
}

const NAMES = {
  'board-xo': 'โต๊ะโอเอ็กซ์ (2 ที่นั่ง)',
  'board-hos': 'โต๊ะหมากฮอส (2 ที่นั่ง)',
  'board-chess': 'โต๊ะหมากรุกสากล (2 ที่นั่ง)',
  'board-makruk': 'โต๊ะหมากรุกไทย (2 ที่นั่ง)',
} as const;

/** Build the room (as the owner), then place a set from the "เกมกระดาน" tab: pick it, click the floor. */
async function buildRoom(a: Page) {
  await send(a, [
    { t: 'land.add', ...LAND },
    { t: 'room.add', ...ROOM },
  ]);
  await expect(a.locator('#wc')).toHaveAttribute('data-rooms', '1');
}
async function placeSet(a: Page, item: keyof typeof NAMES, dx: number, count: number) {
  const cv = a.locator('#wc');
  const x = (floor.x + 2) * 16 + dx;
  const y = (floor.y + 4) * 16;
  await houseTool(a, 'แต่งบ้าน');
  await expect(a.locator('aside.decor')).toBeVisible();
  await a
    .locator('.decor-nav')
    .getByRole('button', { name: /^เกมกระดาน/ })
    .click();
  await expect(a.locator('.decor-grid .decor-tile')).toHaveCount(8);
  await a.getByRole('button', { name: NAMES[item] }).click();
  await panTo(a, cv, x + 37, y - 20);
  const at = await mp(cv, x + 37, y);
  await a.mouse.move(at.x - 20, at.y - 10);
  await a.mouse.move(at.x, at.y, { steps: 4 });
  await a.waitForTimeout(200);
  await a.mouse.click(at.x, at.y);
  await expect(cv).toHaveAttribute('data-decor', String(count));
  await a.keyboard.press('Escape');
  await a.getByRole('button', { name: 'เสร็จ' }).click();
}

const settle = (p: Page) => p.waitForTimeout(400);

async function twoWithRoom(browser: Browser, errors: string[], name: string) {
  const { a, b } = await twoInHouse(browser, errors, name);
  await buildRoom(a);
  return { a, b };
}

test('chess set: the owner places it, A sits in the left chair and plays the bot, B watches', async ({ browser }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { a, b } = await twoWithRoom(browser, errors, 'บ้านเกมกระดาน');
  const cv = a.locator('#wc');
  const bcv = b.locator('#wc');

  // placing: the piece is one item, 74 x 42 px, and the house opened its own table for it
  await placeSet(a, 'board-chess', 0, 1);
  await expect(cv).toHaveAttribute('data-decor-sizes', /board-chess:74x42/);
  await expect(bcv).toHaveAttribute('data-decor', '1');
  await expect(bcv).toHaveAttribute('data-set-boards', /^chs-1:$/);

  // a click on the set (outside decorating) opens its card: nobody is there yet
  // zoomed out a little, so the set is clear of the dock at the bottom of the map
  await a.getByRole('button', { name: 'ซูมออก' }).click();
  await a.getByRole('button', { name: 'ซูมออก' }).click();
  await settle(a);
  await viewOf(cv);
  const set = await screenOf(cv, 'board-chess');
  await a.mouse.click(set.x, set.y);
  const card = a.locator('[data-board-card]');
  await expect(card).toBeVisible();
  await expect(card).toContainText('โต๊ะหมากรุกสากล');
  await expect(card).toContainText('ยังไม่มีใครนั่ง');
  await expect(card.getByRole('button', { name: 'นั่งเล่น' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'ดูเกม' })).toBeVisible();

  // sit: in the left chair, the full game screen opens and the seat is taken for us
  await card.getByRole('button', { name: 'นั่งเล่น' }).click();
  const table = a.getByRole('region', { name: 'วงหมากรุกสากล' });
  await expect(table.getByRole('heading', { name: 'วงหมากรุกสากล' })).toBeVisible();
  await expect(table.getByRole('button', { name: 'มือใหม่' })).toBeVisible();
  await expect(table.getByRole('button', { name: 'นั่งตรงนี้' })).toHaveCount(0);
  await table.getByRole('button', { name: 'มือใหม่' }).click();
  await expect(table.locator('.ch-seat').filter({ hasText: 'บอทมือใหม่' })).toBeVisible();
  await table.getByRole('button', { name: 'เริ่มเล่น' }).click();
  await expect(table.locator('.ch-status')).toContainText('ตาคุณ');

  // B sees the live start position on the map (the table's summary carries it)
  const START = `rnbqkbnr${'p'.repeat(8)}${'.'.repeat(32)}${'P'.repeat(8)}RNBQKBNR`;
  await expect(bcv).toHaveAttribute('data-set-boards', `chs-1:${START}`);
  // A moves e2-e4: B's map shows the new position
  const board = table.getByRole('group', { name: 'กระดานหมากรุกสากล' });
  await board.locator('.ch-sq[data-n="e2"]').click();
  await board.locator('.ch-sq[data-n="e4"]').click();
  await expect(board.locator('.ch-sq[data-n="e4"]')).toHaveAttribute('data-p', 'P');
  await expect(bcv).not.toHaveAttribute('data-set-boards', `chs-1:${START}`);
  await expect(bcv).toHaveAttribute('data-set-boards', /^chs-1:.{64}$/);
  const moved = (await bcv.getAttribute('data-set-boards'))!.slice(6);
  expect(moved[52]).toBe('.');
  expect(moved[36]).toBe('P');
  await expect(table.locator('.ch-status')).toContainText('ตาคุณ', { timeout: 15_000 });

  // A goes back to the house (still seated, the game goes on)
  await table.getByRole('button', { name: 'กลับเข้าบ้าน' }).click();
  await expect(table).toHaveCount(0);

  // B zooms out so the set is in view, clicks it: "กำลังเล่น · ต้น กับ …", and watches
  await b.getByRole('button', { name: 'ซูมออก' }).click();
  await b.getByRole('button', { name: 'ซูมออก' }).click();
  await settle(b);
  await viewOf(bcv);
  const bset = await screenOf(bcv, 'board-chess');
  await b.mouse.click(bset.x, bset.y);
  const bcard = b.locator('[data-board-card]');
  await expect(bcard).toBeVisible();
  await expect(bcard).toContainText('กำลังเล่น');
  await expect(bcard).toContainText('ต้น กับ ไอ้ด่าง');
  await expect(bcard.getByRole('button', { name: 'นั่งเล่น' })).toHaveCount(0);
  await bcard.getByRole('button', { name: 'ดูเกม' }).click();
  const watch = b.getByRole('region', { name: 'วงหมากรุกสากล' });
  await expect(watch).toBeVisible();
  await expect(watch).toHaveAttribute('data-spectate', '1');
  // read-only: no seat to take, no bot to add, the live position is the one on the map
  await expect(watch.getByRole('button', { name: 'นั่งตรงนี้' })).toHaveCount(0);
  await expect(watch.getByRole('button', { name: 'มือใหม่' })).toHaveCount(0);
  await expect(watch.locator('.ch-seat').filter({ hasText: 'ต้น' })).toBeVisible();
  await expect(watch.getByRole('group', { name: 'กระดานหมากรุกสากล' }).locator('.ch-sq[data-n="e4"]')).toHaveAttribute(
    'data-p',
    'P',
  );
  await watch.getByRole('button', { name: 'กลับเข้าบ้าน' }).click();
  await expect(watch).toHaveCount(0);

  // deleting a set while a game is running is turned down, in Thai, and the piece stays
  await houseTool(a, 'แต่งบ้าน');
  await panTo(a, cv, (floor.x + 2) * 16 + 37, (floor.y + 4) * 16 - 20);
  const at = await screenOf(cv, 'board-chess');
  await a.mouse.click(at.x, at.y - 6);
  const bar = a.locator('.decor-bar');
  await expect(bar).toBeVisible();
  await expect(bar.getByRole('button')).toHaveText(['ไว้หน้า', 'ไว้หลัง', 'ย้าย', 'ทำสำเนา', 'ลบ']);
  await bar.getByRole('button', { name: 'ลบ', exact: true }).click();
  await expect(a.getByText('รอให้จบเกมก่อนลบโต๊ะนี้')).toBeVisible();
  await expect(cv).toHaveAttribute('data-decor', '1');
  await expect(a.locator('[data-decor-undo]')).toHaveCount(0);
  await a.getByRole('button', { name: 'เสร็จ' }).click();
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

test('หมากรุกไทย set: A plays the bot at it, B sees the position on the map and watches', async ({ browser }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { a, b } = await twoWithRoom(browser, errors, 'บ้านหมากรุกไทย');
  const cv = a.locator('#wc');
  const bcv = b.locator('#wc');
  await placeSet(a, 'board-makruk', 0, 1);
  await expect(cv).toHaveAttribute('data-decor-sizes', /board-makruk:74x42/);
  await expect(bcv).toHaveAttribute('data-set-boards', /^mkr-1:$/);

  await a.getByRole('button', { name: 'ซูมออก' }).click();
  await a.getByRole('button', { name: 'ซูมออก' }).click();
  await settle(a);
  await viewOf(cv);
  const set = await screenOf(cv, 'board-makruk');
  await a.mouse.click(set.x, set.y);
  const card = a.locator('[data-board-card]');
  await expect(card).toContainText('โต๊ะหมากรุกไทย');
  await card.getByRole('button', { name: 'นั่งเล่น' }).click();
  const table = a.getByRole('region', { name: 'วงหมากรุกไทย' });
  await expect(table.getByRole('heading', { name: 'วงหมากรุกไทย' })).toBeVisible();
  await table.getByRole('button', { name: 'มือใหม่' }).click();
  await expect(table.locator('.ch-seat').filter({ hasText: 'บอทมือใหม่' })).toBeVisible();
  await table.getByRole('button', { name: 'เริ่มเล่น' }).click();
  await expect(table.locator('.ch-status')).toContainText('ตาคุณ');

  // B's map carries the live start position: เบี้ย on the third rows, ขุน and เม็ด on opposite sides
  const START = `rnsmksnr${'.'.repeat(8)}${'p'.repeat(8)}${'.'.repeat(16)}${'P'.repeat(8)}${'.'.repeat(8)}RNSKMSNR`;
  await expect(bcv).toHaveAttribute('data-set-boards', `mkr-1:${START}`);
  const board = table.getByRole('group', { name: 'กระดานหมากรุกไทย' });
  await board.locator('.mk-sq[data-n="e3"]').click();
  await board.locator('.mk-sq[data-n="e4"]').click();
  await expect(board.locator('.mk-sq[data-n="e4"]')).toHaveAttribute('data-p', 'P');
  await expect(bcv).not.toHaveAttribute('data-set-boards', `mkr-1:${START}`);
  await expect(bcv).toHaveAttribute('data-set-boards', /^mkr-1:.{64}$/);
  const moved = (await bcv.getAttribute('data-set-boards'))!.slice(6);
  expect(moved[44]).toBe('.');
  expect(moved[36]).toBe('P');
  await expect(table.locator('.ch-status')).toContainText('ตาคุณ', { timeout: 15_000 });
  await table.getByRole('button', { name: 'กลับเข้าบ้าน' }).click();
  await expect(table).toHaveCount(0);

  // B clicks the set on the map and watches
  await b.getByRole('button', { name: 'ซูมออก' }).click();
  await b.getByRole('button', { name: 'ซูมออก' }).click();
  await settle(b);
  await viewOf(bcv);
  const bset = await screenOf(bcv, 'board-makruk');
  await b.mouse.click(bset.x, bset.y);
  const bcard = b.locator('[data-board-card]');
  await expect(bcard).toContainText('กำลังเล่น');
  await bcard.getByRole('button', { name: 'ดูเกม' }).click();
  const watch = b.getByRole('region', { name: 'วงหมากรุกไทย' });
  await expect(watch).toHaveAttribute('data-spectate', '1');
  await expect(watch.getByRole('button', { name: 'นั่งตรงนี้' })).toHaveCount(0);
  await expect(watch.getByRole('group', { name: 'กระดานหมากรุกไทย' }).locator('.mk-sq[data-n="e4"]')).toHaveAttribute(
    'data-p',
    'P',
  );
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

test('XO and checkers sets place from the tab and open their own tables', async ({ browser }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { a } = await twoWithRoom(browser, errors, 'บ้านสามโต๊ะ');
  const cv = a.locator('#wc');
  await placeSet(a, 'board-xo', 0, 1);
  await placeSet(a, 'board-hos', 84, 2);
  await expect(cv).toHaveAttribute('data-decor-sizes', /board-xo:74x42.*board-hos:74x42/);
  // both tables exist in the house, one for each set (xo-1 is the lawn easel's, so the XO set got xo-2)
  await expect(cv).toHaveAttribute('data-set-boards', /^xo-2:;hos-1:$/);

  for (const [item, name, region] of [
    ['board-xo', 'โต๊ะโอเอ็กซ์', 'วงโอเอ็กซ์'],
    ['board-hos', 'โต๊ะหมากฮอส', 'วงหมากฮอส'],
  ] as const) {
    const at = await screenOf(cv, item);
    await a.mouse.click(at.x, at.y);
    const card = a.locator('[data-board-card]');
    await expect(card).toContainText(name);
    await card.getByRole('button', { name: 'นั่งเล่น' }).click();
    const table = a.getByRole('region', { name: region });
    await expect(table).toBeVisible();
    await expect(table.getByRole('button', { name: 'มือใหม่' }).first()).toBeVisible();
    await table.getByRole('button', { name: /กลับเข้าบ้าน|ลุกจากวง/ }).click();
    await expect(table).toHaveCount(0);
  }
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

test('deleting the room takes its set table off the list; undoing the room brings it back', async ({ browser }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { a } = await twoWithRoom(browser, errors, 'บ้านลบห้อง');
  const cv = a.locator('#wc');
  await placeSet(a, 'board-xo', 0, 1);
  // xo-1 belongs to the lawn easel (it stays, and reports no board), the set in the room got xo-2
  await expect(cv).toHaveAttribute('data-set-boards', 'xo-2:');
  // the id of the room just built, read from a fresh welcome
  const roomId = await a.evaluate(async (r) => {
    const id = location.pathname.split('/')[2];
    const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/houses/${id}/ws`);
    return await new Promise<number>((ok) => {
      ws.addEventListener('message', (e) => {
        const m = JSON.parse(String(e.data));
        if (m.t !== 'welcome') return;
        ws.close();
        ok(m.layout.rooms.find((q: { x: number; y: number }) => q.x === r.x && q.y === r.y).id);
      });
    });
  }, ROOM);
  await send(a, [{ t: 'room.del', id: roomId }]);
  // the set is gone from the map and its table from the house's list
  await expect(cv).toHaveAttribute('data-decor', '0');
  await expect(cv).toHaveAttribute('data-set-boards', '');
  await send(a, [{ t: 'room.undo', id: roomId }]);
  await expect(cv).toHaveAttribute('data-decor', '1');
  await expect(cv).toHaveAttribute('data-set-boards', 'xo-2:');
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});
