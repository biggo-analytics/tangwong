import { expect, type Locator, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

// The first house's game spots (the XO lawn, the pok deng mat, the dummy cot) are pieces of furniture now, bound to the
// lawn's tables: their chairs and cushions are seats, and sitting on one takes that table's seat of the same number.

/** The camera once it has stopped gliding: client px of the map's origin and the zoom. */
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
/** Zoom out until the whole first house is in the canvas (the zoom stops at 1). */
async function zoomOut(cv: Locator) {
  await cv.hover();
  for (let i = 0; i < 12 && (await viewOf(cv)).sc > 1.05; i++) {
    await cv.page().mouse.wheel(0, 240);
    await cv.page().waitForTimeout(250);
  }
  await cv.page().waitForTimeout(500);
}
/** Client px of a point of the map. */
const at = async (cv: Locator, x: number, y: number) => {
  const v = await viewOf(cv);
  return { x: v.left + x * v.sc, y: v.top + y * v.sc };
};
/** The house's own pieces as the canvas reports them (data-legacy-screen: "item:sx,sy@x,y#id;..."). */
async function pieceAt(cv: Locator, item: string, nth = 0) {
  const v = (await cv.getAttribute('data-legacy-screen')) ?? '';
  const hit = v
    .split(';')
    .filter((s) => s.startsWith(`${item}:`))
    .map((s) => /@(-?\d+),(-?\d+)#(\d+)$/.exec(s)!)[nth]!;
  return { x: Number(hit[1]), y: Number(hit[2]), id: Number(hit[3]) };
}
const me = async (cv: Locator) => (await cv.getAttribute('data-me'))!.split(',').map(Number) as [number, number];
const near = (p: [number, number], x: number, y: number) => Math.abs(p[0] - x) <= 2 && Math.abs(p[1] - y) <= 2;

test('the XO lawn: its easel and chairs are one piece; a double click on a chair sits there and takes the seat of the XO table', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านลานโอเอ็กซ์');
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');

  // the easel with its chairs is a piece of the house, where the old map drew it
  await expect(cv).toHaveAttribute('data-legacy', '28');
  await zoomOut(cv);
  const set = await pieceAt(cv, 'legacy-xo-set');
  expect(set).toMatchObject({ x: 299, y: 304 });

  // the friend first: a click on the lawn's right chair shows its card, a double click sits there = the table's seat 1
  await zoomOut(cvB);
  const right = await at(cvB, 367, 280);
  await b.mouse.click(right.x, right.y);
  const card = b.locator('[data-board-card]');
  await expect(card).toBeVisible();
  await expect(card).toContainText('ลานโอเอ็กซ์');
  await expect(card).toContainText('ยังไม่มีใครนั่ง');
  await card.getByRole('button', { name: 'ปิด' }).click();
  await b.mouse.dblclick(right.x, right.y);
  const tableB = b.getByRole('region', { name: 'วงโอเอ็กซ์' });
  await expect(tableB).toBeVisible();
  await expect(cvB).toHaveAttribute('data-sitting', '1');
  await expect(tableB.locator('.x-seat').filter({ hasText: 'แพรว' })).toHaveCount(1);
  expect(near(await me(cvB), 366, 284)).toBe(true);
  await tableB.getByRole('button', { name: 'ลุกจากวง' }).click();
  await expect(tableB).toHaveCount(0);
  await expect(cvB).toHaveAttribute('data-sitting', '0');

  // double click the left chair (its box is x 300..312, y 268..289): sit there, the XO table's screen opens, seat 0 is ours
  const left = await at(cv, 306, 280);
  await a.mouse.dblclick(left.x, left.y);
  const table = a.getByRole('region', { name: 'วงโอเอ็กซ์' });
  await expect(table.getByRole('heading', { name: 'วงโอเอ็กซ์' })).toBeVisible();
  await expect(cv).toHaveAttribute('data-sitting', '1');
  await expect(table.locator('.x-seat').filter({ hasText: 'ต้น' })).toHaveCount(1);
  // we sit on the left chair's spot, facing the easel
  expect(near(await me(cv), 307, 284)).toBe(true);
  // the picture of the sitter: hide the table screen for a moment (leaving it stands the person up)
  const tableEl = (await table.elementHandle())!;
  const hide = (v: string) =>
    tableEl.evaluate((el, vis) => {
      let n: HTMLElement | null = el as HTMLElement;
      while (n && getComputedStyle(n).position !== 'fixed') n = n.parentElement;
      (n ?? (el as HTMLElement)).style.visibility = vis;
    }, v);
  await hide('hidden');
  await hide('');
  // the friend sees the lawn with one player waiting
  await b.mouse.click(right.x, right.y);
  await expect(b.locator('[data-board-card]')).toContainText('ต้น');
  await expect(b.locator('[data-board-card]')).toContainText('(1/2)');
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

test('the pok deng mat: the cushions are seats of the pok deng table, the bare mat is only floor', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านวงป๊อก');
  const cv = a.locator('#wc');
  await expect(cv).toHaveAttribute('data-legacy', '28');
  await zoomOut(cv);
  const mat = await pieceAt(cv, 'legacy-pok-set');
  expect(mat).toMatchObject({ x: 127, y: 195 });

  // a click on the bare mat only walks there: no card
  const bare = await at(cv, 145, 125);
  await a.mouse.click(bare.x, bare.y);
  await a.waitForTimeout(1500);
  await expect(a.locator('[data-board-card]')).toHaveCount(0);
  await expect(cv).toHaveAttribute('data-sitting', '0');

  // the bottom cushion is seat 0: a double click sits there and joins the pok deng table
  const cushion = await at(cv, 184, 174);
  await a.mouse.dblclick(cushion.x, cushion.y);
  const table = a.getByRole('region', { name: 'วงป๊อกเด้ง' });
  await expect(table).toBeVisible();
  await expect(cv).toHaveAttribute('data-sitting', '1');
  // sitting on the cushion took the table seat 0 for us
  await expect(table).toContainText('ต้น');
  expect(near(await me(cv), 184, 177)).toBe(true);
  // (a seated player leaves with "ลุกจากวง", which gives the seat back)
  await table.getByRole('button', { name: /กลับเข้าบ้าน|ลุกจากวง/ }).click({ timeout: 10_000 });
  await expect(table).toHaveCount(0);
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

test('the dummy cot: a click opens its card, the places along its front are seats, the fans are where they were', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านวงดัมมี่');
  const cv = a.locator('#wc');
  await expect(cv).toHaveAttribute('data-legacy', '28');
  await zoomOut(cv);
  expect(await pieceAt(cv, 'legacy-dummy-set')).toMatchObject({ x: 303, y: 156 });
  expect(await pieceAt(cv, 'legacy-fan', 0)).toMatchObject({ x: 237, y: 133 });
  expect(await pieceAt(cv, 'legacy-fan', 1)).toMatchObject({ x: 565, y: 105 });

  const cot = await at(cv, 350, 130);
  await a.mouse.click(cot.x, cot.y);
  const card = a.locator('[data-board-card]');
  await expect(card).toBeVisible();
  await expect(card).toContainText('วงดัมมี่');
  await card.getByRole('button', { name: 'นั่งเล่น' }).click();
  const table = a.getByRole('region', { name: 'วงดัมมี่' });
  await expect(table).toBeVisible();
  await expect(cv).toHaveAttribute('data-sitting', '1');
  // the first place along the cot's front (x 303 + 17, y 158)
  expect(near(await me(cv), 320, 158)).toBe(true);
  await table.getByRole('button', { name: 'ลุกจากวง' }).click();
  await expect(table).toHaveCount(0);

  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});
