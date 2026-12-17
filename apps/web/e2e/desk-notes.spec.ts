import { expect, type Locator, type Page, test } from '@playwright/test';
import { isDeskItem, prefabById } from '@tangwong/protocol';
import { closePeople, houseTool, lineUp, settledView, twoInHouse, walk } from './helpers';

test.afterEach(closePeople);

/** Client coordinates of the middle of a map tile; waits until the camera has stopped gliding. */
async function viewOf(cv: Locator) {
  const view = await settledView(cv);
  const [left, top, sc] = view.split(',').map(Number) as [number, number, number];
  return { left, top, sc };
}
async function tilePt(cv: Locator, tx: number, ty: number) {
  const v = await viewOf(cv);
  return { x: v.left + (tx + 0.5) * 16 * v.sc, y: v.top + (ty + 0.5) * 16 * v.sc, sc: v.sc, left: v.left, top: v.top };
}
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

const OFFICE = { x: 61, y: 2 };
const office = prefabById('office-8')!;
const chairs = office.pieces.filter((p) => isDeskItem(p.item));
/** Where chair i is on screen (client px): the middle of its picture. */
async function chairPt(cv: Locator, i: number) {
  const c = chairs[i]!;
  const v = await viewOf(cv);
  const wx = OFFICE.x * 16 + c.dx + c.w / 2;
  const wy = OFFICE.y * 16 + c.dy - c.h / 2;
  return { x: v.left + wx * v.sc, y: v.top + wy * v.sc };
}
/** From the yard into the office through its door (2 tiles in the bottom wall, at x 68..69). */
async function goToOffice(page: Page) {
  const cv = page.locator('#wc');
  await lineUp(page, cv, 1099, 1109);
  await walk(page, cv, 'ArrowUp', (_x, y) => y <= 205);
  await expect(cv).toHaveAttribute('data-zone', 'rm1');
  // close up, so the pictures show the desks and their tags
  await cv.hover();
  for (let i = 0; i < 5; i++) await page.mouse.wheel(0, -100);
  await page.waitForTimeout(800);
}
const clickChair = async (page: Page, i: number) => {
  const cv = page.locator('#wc');
  const p = await chairPt(cv, i);
  await page.mouse.click(p.x, p.y);
};

test('desk notes: a public note on a desk is seen by a housemate, a private one only by its writer, and can be deleted', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านโน้ตโต๊ะ');
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');
  await addLand(a, 59, 0, 64, 30);
  await expect(cv).toHaveAttribute('data-land', '1');
  await houseTool(a, 'สร้างห้อง');
  const panel = a.locator('aside.build');
  await panel.getByRole('button', { name: 'ห้องพร้อมใช้', exact: true }).click();
  await cv.hover();
  for (let i = 0; i < 6; i++) await a.mouse.wheel(0, 200);
  await panel.locator('[data-prefab="office-8"]').click();
  await panTo(a, cv, OFFICE.x + 9, OFFICE.y + 7);
  const spot = await tilePt(cv, OFFICE.x + 9, OFFICE.y + 7);
  await a.mouse.move(spot.x, spot.y);
  await expect(cv).toHaveAttribute('data-ghost', `prefab:${OFFICE.x},${OFFICE.y},19,14:ok:0`);
  await a.mouse.click(spot.x, spot.y);
  await panel.getByRole('button', { name: 'ยืนยัน', exact: true }).click();
  await expect(cvB).toHaveAttribute('data-rooms', '1');
  await panel.getByRole('button', { name: 'เสร็จ' }).click();
  await goToOffice(a);
  await goToOffice(b);

  // A claims desk 2
  await clickChair(a, 1);
  const card = a.locator('[data-desk-card]');
  await a.waitForTimeout(300);
  await card.getByRole('button', { name: 'จองเป็นโต๊ะประจำ' }).click();
  await card.getByRole('button', { name: 'ยืนยันจอง' }).click();
  await expect(cvB).toHaveAttribute('data-desks', /^\d+:ต้น:$/);

  // B opens it: the yellow button counts 0, then B sticks a public note
  await clickChair(b, 1);
  const cardB = b.locator('[data-desk-card]');
  await expect(cardB.getByRole('button', { name: 'โน้ตบนโต๊ะ (0)' })).toBeVisible();
  await cardB.getByRole('button', { name: /^โน้ตบนโต๊ะ/ }).click();
  await cardB.getByPlaceholder('เขียนโน้ตแปะโต๊ะนี้…').fill('ขอยืมที่ชาร์จนะ');
  await cardB.getByRole('button', { name: 'แปะโน้ต' }).click();
  await expect(cardB.locator('.dn-note.pub')).toContainText('ขอยืมที่ชาร์จนะ');
  // the map counts it for B (public + B's private ones) and for A (public only)
  await expect(cvB).toHaveAttribute('data-desk-notes', /^\d+:1$/);
  await expect(cv).toHaveAttribute('data-desk-notes', /^\d+:1$/);
  // a private one, seen by B only
  await cardB.getByRole('button', { name: /^ส่วนตัว/ }).click();
  await cardB.getByPlaceholder('เขียนโน้ตส่วนตัวไว้ที่โต๊ะนี้…').fill('เรื่องลับ');
  await cardB.getByRole('button', { name: 'แปะโน้ต' }).click();
  await expect(cardB.locator('.dn-note.pri')).toContainText('เรื่องลับ');
  await expect(cvB).toHaveAttribute('data-desk-notes', /^\d+:2$/);

  // A (the owner) sees the public note only, and may delete it
  await a.keyboard.press('Escape');
  await clickChair(a, 1);
  await expect(card.getByRole('button', { name: 'โน้ตบนโต๊ะ (1)' })).toBeVisible();
  await card.getByRole('button', { name: /^โน้ตบนโต๊ะ/ }).click();
  await expect(card.locator('.dn-note.pub')).toContainText('ขอยืมที่ชาร์จนะ');
  // the owner pins it: its text shows on the map for both of them (a private note has no such switch)
  await card.locator('.dn-note.pub').getByRole('switch', { name: 'แสดงบนแผนที่' }).check();
  await expect(cv).toHaveAttribute('data-desk-pins', /^\d+:ขอยืมที่ชาร์จนะ$/);
  await expect(cvB).toHaveAttribute('data-desk-pins', /^\d+:ขอยืมที่ชาร์จนะ$/);
  await card.getByRole('button', { name: /^ส่วนตัว/ }).click();
  await expect(card.locator('.dn-note')).toHaveCount(0);
  await card.getByRole('button', { name: /^ทุกคนเห็น/ }).click();
  await card.locator('.dn-note.pub').getByRole('button', { name: 'ลบ' }).click();
  await expect(cv).toHaveAttribute('data-desk-pins', '');
  await expect(card.locator('.dn-note')).toHaveCount(0);
  // gone for B too (only the private one is left)
  await expect(cardB.locator('.dn-tab').first()).toContainText('0/10');
  await expect(cv).toHaveAttribute('data-desk-notes', '');
  await expect(cvB).toHaveAttribute('data-desk-notes', /^\d+:1$/);

  // pressing outside closes the card
  await a.mouse.click(5, 5);
  await expect(card).toHaveCount(0);
  expect(errors).toEqual([]);
});
