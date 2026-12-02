import { expect, type Locator, type Page, test } from '@playwright/test';
import { isDeskItem, prefabById } from '@tangwong/protocol';
import { closePeople, lineUp, twoInHouse } from './helpers';

test.afterEach(closePeople);

// pictures of the screens (look at them after changing the desk card or the desk edit mode)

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
/** The owner's own socket: build land and a ready-made room, optionally claim it; returns the room's id. */
async function build(page: Page, prefab: string, x: number, y: number, claim = false) {
  return page.evaluate(
    async ([prefab, x, y, claim]) => {
      const id = location.pathname.split('/')[2];
      const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/houses/${id}/ws`);
      await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
      const got = new Promise<number>((ok) =>
        ws.addEventListener('message', (e) => {
          const m = JSON.parse(String(e.data));
          if (m.t === 'layout' && m.did === 'prefab') ok(m.room);
        }),
      );
      ws.send(JSON.stringify({ v: 1, t: 'land.add', x: 59, y: 0, w: 64, h: 30 }));
      await new Promise((ok) => setTimeout(ok, 400));
      ws.send(JSON.stringify({ v: 1, t: 'room.prefab', prefab, x, y }));
      const room = await got;
      if (claim) {
        ws.send(JSON.stringify({ v: 1, t: 'room.own', id: room, op: 'claim' }));
        await new Promise((ok) => setTimeout(ok, 400));
      }
      ws.close();
      return room;
    },
    [prefab, x, y, claim] as const,
  );
}

const OFFICE = { x: 61, y: 2 };
const office = prefabById('office-8')!;
const chairs = office.pieces.filter((p) => isDeskItem(p.item));
/** A point on screen for a spot on the map (map px relative to the room's corner). */
async function pt(cv: Locator, origin: { x: number; y: number }, dx: number, dy: number) {
  const v = await viewOf(cv);
  return { x: v.left + (origin.x * 16 + dx) * v.sc, y: v.top + (origin.y * 16 + dy) * v.sc, sc: v.sc };
}
const chairPt = (cv: Locator, i: number) =>
  pt(cv, OFFICE, chairs[i]!.dx + chairs[i]!.w / 2, chairs[i]!.dy - chairs[i]!.h / 2);
const clickChair = async (page: Page, i: number) => {
  const p = await chairPt(page.locator('#wc'), i);
  await page.mouse.click(p.x, p.y);
};
/** From the yard into the office through its door (2 tiles in the bottom wall, at x 68..69). */
async function goToOffice(page: Page) {
  const cv = page.locator('#wc');
  await lineUp(page, cv, 1099, 1109);
  await walk(page, cv, 'ArrowUp', (_x, y) => y <= 205);
  await expect(cv).toHaveAttribute('data-zone', 'rm1');
  await cv.hover();
  for (let i = 0; i < 5; i++) await page.mouse.wheel(0, -100);
  await page.waitForTimeout(800);
}

test('a desk of my own: claim it, dress its top, a friend sees it and cannot change it, release it with the things deleted', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านแต่งโต๊ะ');
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');
  await build(a, 'office-8', OFFICE.x, OFFICE.y);
  await expect(cv).toHaveAttribute('data-rooms', '1');
  await expect(cvB).toHaveAttribute('data-rooms', '1');
  await goToOffice(a);
  await goToOffice(b);

  // A claims the second desk; the card then has a plain "แต่งโต๊ะ" button
  await clickChair(a, 1);
  const card = a.locator('[data-desk-card]');
  await expect(card).toContainText('ว่าง');
  await expect(card.getByRole('button', { name: 'แต่งโต๊ะ' })).toHaveCount(0);
  await card.getByRole('button', { name: 'จองเป็นโต๊ะประจำ' }).click();
  await card.getByRole('button', { name: 'ยืนยันจอง' }).click();
  await expect(cvB).toHaveAttribute('data-desks', /^\d+:ต้น:$/);
  await clickChair(a, 1);
  await expect(card).toContainText('โต๊ะประจำของฉัน');
  await expect(card.getByRole('button', { name: 'แต่งโต๊ะ', exact: true })).toBeVisible();
  await a.waitForTimeout(300);

  // edit mode: the panel with its tabs, the desk top lit up
  await card.getByRole('button', { name: 'แต่งโต๊ะ', exact: true }).click();
  const panel = a.locator('div[data-desk-edit]');
  await expect(panel).toBeVisible();
  await expect(cv).toHaveAttribute('data-desk-edit', /^\d+$/);
  for (const tab of ['ทั้งหมด', 'ออฟฟิศ', 'ต้นไม้', 'ของกิน', 'ตุ๊กตา'])
    await expect(panel.getByText(tab, { exact: true })).toBeVisible();
  await a.waitForTimeout(900);

  // pick a cactus and put it on the back strip of the desk (the PC set stands in front of it: feet may not overlap)
  const DESK = { dx: 72, base: 104 }; // the second desk of the office: its left edge and base line (map px)
  const spotAt = (cx: number, depth: number) => pt(cv, OFFICE, DESK.dx + cx, DESK.base - 23 + depth);
  const clickAt = async (p: { x: number; y: number }) => {
    await a.mouse.move(p.x, p.y);
    await a.waitForTimeout(150);
    await a.mouse.click(p.x, p.y);
  };
  await panel.locator('[data-pick="cactus-flower"]').click();
  await clickAt(await spotAt(5, 6));
  await expect(cv).toHaveAttribute('data-desk-top', /^\d+:1$/);
  await expect(cvB).toHaveAttribute('data-desk-top', /^\d+:1$/);
  // a second one on the same spot overlaps: nothing is added, and the ghost is red there
  await panel.locator('[data-pick="bonsai"]').click();
  const same = await spotAt(5, 6);
  await a.mouse.move(same.x, same.y);
  await a.waitForTimeout(300);
  await a.mouse.click(same.x, same.y);
  await a.waitForTimeout(500);
  await expect(cv).toHaveAttribute('data-desk-top', /^\d+:1$/);
  // off the desk: also refused
  await clickAt(await pt(cv, OFFICE, DESK.dx + 70, DESK.base - 5));
  await a.waitForTimeout(300);
  await expect(cv).toHaveAttribute('data-desk-top', /^\d+:1$/);
  // a tray of muffins (food tab) and a frog clock (office tab) along the same strip
  await panel.getByText('ของกิน', { exact: true }).click();
  await panel.locator('[data-pick="tray-muffin"]').click();
  await clickAt(await spotAt(19, 6));
  await expect(cv).toHaveAttribute('data-desk-top', /^\d+:2$/);
  await panel.getByText('ออฟฟิศ', { exact: true }).click();
  await panel.locator('[data-pick="clock-frog"]').click();
  await clickAt(await spotAt(33, 6));
  await expect(cv).toHaveAttribute('data-desk-top', /^\d+:3$/);
  await panel.getByText('ตุ๊กตา', { exact: true }).click();
  await a.mouse.move(same.x + 200, same.y + 120);
  await a.waitForTimeout(500);
  // take the clock off: tap it to select it, then "ลบ" on the bar over it
  const clock = await spotAt(33, 3);
  await a.mouse.click(clock.x, clock.y);
  await expect(a.locator('.decor-bar.desk-bar').getByRole('button', { name: 'ลบ', exact: true })).toBeVisible();
  await a.waitForTimeout(300);
  await a.locator('.decor-bar.desk-bar').getByRole('button', { name: 'ลบ', exact: true }).click();
  await expect(cv).toHaveAttribute('data-desk-top', /^\d+:2$/);
  await expect(cvB).toHaveAttribute('data-desk-top', /^\d+:2$/);
  await panel.getByRole('button', { name: 'เสร็จ' }).click();
  await expect(cv).toHaveAttribute('data-desk-edit', '');
  await expect(panel).toHaveCount(0);

  // B walks up to the desk: the things are there, the card has no "แต่งโต๊ะ" and the house refuses her anyway
  await b.waitForTimeout(500);
  await clickChair(b, 1);
  const cardB = b.locator('[data-desk-card]');
  await expect(cardB).toContainText('โต๊ะประจำของต้น');
  await expect(cardB.getByRole('button', { name: 'แต่งโต๊ะ' })).toHaveCount(0);
  const chairId = Number(((await cvB.getAttribute('data-desks')) ?? '').split(':')[0]);
  const refused = await b.evaluate(async (chairId) => {
    const id = location.pathname.split('/')[2];
    const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/houses/${id}/ws`);
    await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
    const codes: string[] = [];
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(String(e.data));
      if (m.t === 'error') codes.push(m.code);
    });
    await new Promise((ok) => setTimeout(ok, 300));
    ws.send(JSON.stringify({ v: 1, t: 'decor.add', item: 'cactus-flower', x: 80, y: 90, desk: chairId }));
    await new Promise((ok) => setTimeout(ok, 500));
    ws.close();
    return codes;
  }, chairId);
  expect(refused).toEqual(['not_allowed']);
  await b.keyboard.press('Escape');

  // A releases the desk and asks for the things to go: a card with the toggle, then everything is gone for both
  await clickChair(a, 1);
  await card.getByRole('button', { name: 'ปล่อยโต๊ะประจำ' }).click();
  await expect(card).toContainText('ของที่วางบนโต๊ะจะอยู่ต่อ');
  await a.waitForTimeout(300);
  const wipeBtn = card.getByRole('button', { name: 'ลบของบนโต๊ะ' });
  await expect(wipeBtn).toHaveAttribute('aria-pressed', 'false');
  await wipeBtn.click();
  await expect(wipeBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(card).toContainText('ของทุกชิ้นบนโต๊ะจะถูกลบทิ้ง');
  await a.waitForTimeout(300);
  await card.getByRole('button', { name: 'ปล่อยโต๊ะ', exact: true }).click();
  await expect(cv).toHaveAttribute('data-desks', '');
  await expect(cv).toHaveAttribute('data-desk-top', '');
  await expect(cvB).toHaveAttribute('data-desk-top', '');
  expect(errors.filter((e) => !/403|WebSocket|Failed to load/.test(e))).toEqual([]);
});

test('a desk in my own private room needs no claim: "โต๊ะในห้องของฉัน", with the dress-up button and no claim or release', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านห้องส่วนตัว');
  const cv = a.locator('#wc');
  const ROOM = { x: 60, y: 2 };
  const room = prefabById('private-work')!;
  const chair = room.pieces.find((p) => isDeskItem(p.item))!;
  await build(a, 'private-work', ROOM.x, ROOM.y, true);
  await expect(cv).toHaveAttribute('data-rooms', '1');
  await expect(cv).toHaveAttribute('data-desk-rooms', /^\d+:ต้น$/);
  // in through the door (2 tiles at x 64..65 in the bottom wall, centre line at doorX)
  const doorX = (ROOM.x + 5) * 16;
  await lineUp(a, cv, doorX - 5, doorX + 5);
  await walk(a, cv, 'ArrowUp', (_x, y) => y <= (ROOM.y + 7) * 16, 6000);
  await expect(cv).toHaveAttribute('data-zone', 'rm1');
  await cv.hover();
  for (let i = 0; i < 5; i++) await a.mouse.wheel(0, -100);
  await a.waitForTimeout(800);
  const p = await pt(cv, ROOM, chair.dx + chair.w / 2, chair.dy - chair.h / 2);
  await a.mouse.click(p.x, p.y);
  const card = a.locator('[data-desk-card]');
  await expect(card).toContainText('โต๊ะในห้องของฉัน');
  await expect(card.getByRole('button', { name: 'แต่งโต๊ะ', exact: true })).toBeVisible();
  await expect(card.getByRole('button', { name: 'จองเป็นโต๊ะประจำ' })).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'ปล่อยโต๊ะประจำ' })).toHaveCount(0);
  await a.waitForTimeout(400);
  expect(errors.filter((e) => !/403|WebSocket|Failed to load/.test(e))).toEqual([]);
});
