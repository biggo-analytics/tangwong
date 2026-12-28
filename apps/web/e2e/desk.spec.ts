import { expect, type Locator, type Page, test } from '@playwright/test';
import { isDeskItem, prefabById } from '@tangwong/protocol';
import { closePeople, houseTool, lineUp, settledView, twoInHouse, walk } from './helpers';

test.afterEach(closePeople);

// pictures of the screens (look at them after changing the desk card, the name tag or the notices)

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
/** Tap the table of desk i instead (a person sitting on the chair would take the tap): its right end, by the chair. */
const clickDesk = async (page: Page, i: number) => {
  const cv = page.locator('#wc');
  const p = await chairPt(cv, i);
  const v = await viewOf(cv);
  // (low enough on the table to stay clear of the bar over the top of the map)
  await page.mouse.click(p.x + 14 * v.sc, p.y - 16 * v.sc);
};
const clickChair = async (page: Page, i: number) => {
  const cv = page.locator('#wc');
  const p = await chairPt(cv, i);
  await page.mouse.click(p.x, p.y);
};

test('desks: sit and work, a desk of my own with a name tag, an online owner keeps it, an offline owner can be replaced and takes it back', async ({
  browser,
}) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านโต๊ะประจำ');
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');
  await addLand(a, 59, 0, 64, 30);
  await expect(cv).toHaveAttribute('data-land', '1');

  // A builds the 8-seat office from the ready-made rooms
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
  await expect(cv).toHaveAttribute('data-rooms', '1');
  await expect(cvB).toHaveAttribute('data-rooms', '1');
  await panel.getByRole('button', { name: 'เสร็จ' }).click();

  // both walk into the office
  await goToOffice(a);
  await goToOffice(b);
  await expect(cv).toHaveAttribute('data-zone', 'rm1');

  // A taps a chair: a card with "นั่งทำงาน" and "จองเป็นโต๊ะประจำ" for a vacant desk
  await clickChair(a, 1);
  const card = a.locator('[data-desk-card]');
  await expect(card).toContainText('โต๊ะที่ 2');
  await expect(card).toContainText('ว่าง');
  await expect(card.getByRole('button', { name: 'นั่งทำงาน' })).toBeEnabled();
  await a.waitForTimeout(300);
  // claim it (a confirm first): the name tag appears for both, and the card says it is mine
  await card.getByRole('button', { name: 'จองเป็นโต๊ะประจำ' }).click();
  await card.getByRole('button', { name: 'ยืนยันจอง' }).click();
  await expect(cv).toHaveAttribute('data-desks', /^\d+:ต้น:$/);
  await expect(cvB).toHaveAttribute('data-desks', /^\d+:ต้น:$/);
  await expect(cvB).toHaveAttribute('data-desk-tags', /^\d+:ต้น$/);
  await clickChair(a, 1);
  await expect(card).toContainText('โต๊ะประจำของฉัน');

  // sit and work: A sits, the status reads "กำลังทำงาน" for A and in B's list, the tag gets a green dot
  await card.getByRole('button', { name: 'นั่งทำงาน' }).click();
  await expect(cv).toHaveAttribute('data-sitting', '1');
  await expect(a.getByRole('button', { name: /^สถานะ: กำลังทำงาน/ })).toBeVisible();
  await expect(b.locator('.person-btn', { hasText: 'ต้น' })).toContainText('กำลังทำงาน');
  // while seated any status can be picked: "ว่าง" shows for A and for B, and "กำลังทำงาน" can be picked back from the menu
  await a.getByRole('button', { name: /^สถานะ:/ }).click();
  await a.locator('.statuspop .sp-cur').click();
  await a.locator('.statuspop').getByRole('button', { name: 'ว่าง', exact: true }).click();
  await expect(a.getByRole('button', { name: /^สถานะ: ว่าง/ })).toBeVisible();
  await expect(cv).toHaveAttribute('data-sitting', '1');
  await expect(b.locator('.person-btn', { hasText: 'ต้น' })).not.toContainText('กำลังทำงาน');
  await a.getByRole('button', { name: /^สถานะ:/ }).click();
  await a.locator('.statuspop .sp-cur').click();
  await a.locator('.statuspop').getByRole('button', { name: 'กำลังทำงาน' }).click();
  await expect(a.getByRole('button', { name: /^สถานะ: กำลังทำงาน/ })).toBeVisible();
  await expect(b.locator('.person-btn', { hasText: 'ต้น' })).toContainText('กำลังทำงาน');
  await expect(cvB).toHaveAttribute('data-desks', /^\d+:ต้น:ต้น$/);
  // the owner sits there: her own name pill shows, the desk tag under the chair is hidden
  await expect(cv).toHaveAttribute('data-desk-tags', '');
  await expect(cvB).toHaveAttribute('data-desk-tags', '');
  await a.waitForTimeout(500);

  // B walks into a free chair (the gap between the two chairs of the lower row): she sits there, the small seated
  // character with a name tag, no big tile over the desk, and the status reads "กำลังทำงาน"
  // first she brushes past the chair's side, walking along the row: that must not sit her down
  // (lined up by small steps: running down overshoots into the doorway, where walking left meets its jamb)
  await lineUp(b, cvB, 210, 218, 'y');
  await walk(b, cvB, 'ArrowLeft', () => false, 1200);
  await b.waitForTimeout(500);
  await expect(cvB).toHaveAttribute('data-sitting', '0');
  // then she goes round to the open front of the chair and walks up into it
  await lineUp(b, cvB, 226, 234, 'y');
  await lineUp(b, cvB, 1064, 1072);
  // (she keeps the key down: being sat down must not stand her up again while it is held)
  await walk(b, cvB, 'ArrowUp', () => false, 1800);
  if ((await cvB.getAttribute('data-sitting')) !== '1') {
    // (lined up a few pixels off the chair: go back down, line up again and push once more)
    await lineUp(b, cvB, 226, 234, 'y');
    await lineUp(b, cvB, 1064, 1072);
    await walk(b, cvB, 'ArrowUp', () => false, 1800);
  }
  await expect(cvB).toHaveAttribute('data-sitting', '1');
  await expect(cvB).toHaveAttribute('data-desks', /^\d+:ต้น:ต้น;\d+::แพรว$|^\d+::แพรว;\d+:ต้น:ต้น$/);
  await expect(b.getByRole('button', { name: /^สถานะ: กำลังทำงาน/ })).toBeVisible();
  await a.waitForTimeout(500);
  // she stands up again by walking off
  await walk(b, cvB, 'ArrowRight', () => false, 700);
  await expect(cvB).toHaveAttribute('data-sitting', '0');
  await expect(cvB).toHaveAttribute('data-desks', /^\d+:ต้น:ต้น$/);

  // B taps the same chair: the owner is in the house, so she cannot sit
  await clickDesk(b, 1);
  const cardB = b.locator('[data-desk-card]');
  await expect(cardB).toContainText('โต๊ะประจำของต้น');
  await expect(cardB).toContainText('ต้นอยู่ในบ้านตอนนี้ นั่งไม่ได้');
  await expect(cardB.getByRole('button', { name: 'นั่งทำงาน' })).toBeDisabled();
  await b.waitForTimeout(300);
  await b.keyboard.press('Escape');

  // standing up (walking away) ends it: status back to ว่าง
  await walk(a, cv, 'ArrowDown', () => false, 600);
  await expect(cv).toHaveAttribute('data-sitting', '0');
  await expect(a.getByRole('button', { name: /^สถานะ: ว่าง/ })).toBeVisible();
  await expect(cvB).toHaveAttribute('data-desk-tags', /^\d+:ต้น$/);
  await expect(b.locator('.person-btn', { hasText: 'ต้น' })).not.toContainText('กำลังทำงาน');

  // A sits again, then closes the tab: while the owner is away anyone may sit there
  await clickChair(a, 1);
  await card.getByRole('button', { name: 'นั่งทำงาน' }).click();
  await expect(cv).toHaveAttribute('data-sitting', '1');
  const ctxA = a.context();
  const url = a.url();
  await a.close();
  await expect(b.locator('.person-btn', { hasText: 'ต้น' })).toHaveCount(0);
  await clickDesk(b, 1);
  await expect(cardB).toContainText('ต้นไม่อยู่ นั่งแทนได้');
  await b.waitForTimeout(300);
  await cardB.getByRole('button', { name: 'นั่งทำงาน' }).click();
  await expect(cvB).toHaveAttribute('data-sitting', '1');
  await expect(cvB).toHaveAttribute('data-desks', /^\d+:ต้น:แพรว$/);
  // someone else sits at the offline owner's desk: the owner's name stays on the desk
  await expect(cvB).toHaveAttribute('data-desk-tags', /^\d+:ต้น$/);
  await b.waitForTimeout(500);

  // the owner comes back and presses sit: B gets a notice and is stood up, A sits
  const a2 = await ctxA.newPage();
  a2.on('pageerror', (e) => errors.push(e.message));
  await a2.goto(url);
  await expect(a2.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await goToOffice(a2);
  const cv2 = a2.locator('#wc');
  await clickDesk(a2, 1);
  await a2.locator('[data-desk-card]').getByRole('button', { name: 'นั่งทำงาน' }).click({ timeout: 15_000 });
  await expect(b.getByText(/ต้นกลับมานั่งโต๊ะประจำแล้ว/)).toBeVisible();
  await b.waitForTimeout(600);
  await expect(cvB).toHaveAttribute('data-sitting', '0');
  await expect(cv2).toHaveAttribute('data-sitting', '1');
  await expect(cvB).toHaveAttribute('data-desks', /^\d+:ต้น:ต้น$/);
  await expect(cvB).toHaveAttribute('data-desk-tags', '');
  expect(errors).toEqual([]);
});
