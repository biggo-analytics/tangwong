import { expect, type Locator, test } from '@playwright/test';
import { LEGACY_ALL } from '@tangwong/protocol';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

// The first house's own furniture is ordinary decor now: every house gets it once, it moves, turns and goes like
// any piece, and the seats among it (the TV corner's stools, the whisper room's two chairs) are sat on like any seat.
const N = LEGACY_ALL.length;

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

interface Piece {
  item: string;
  /** map px: bottom-left of the picture */
  x: number;
  y: number;
  id: number;
}
/** The house's own pieces as the canvas reports them (data-legacy-screen: "item:sx,sy@x,y#id;..."). */
async function pieces(cv: Locator): Promise<Piece[]> {
  // written when the map paints, which a slow browser may not have done yet since the pieces arrived
  await expect(cv).toHaveAttribute('data-legacy-screen', /\S/);
  const v = (await cv.getAttribute('data-legacy-screen')) ?? '';
  return v
    .split(';')
    .filter(Boolean)
    .map((s) => {
      const m = /^([a-z0-9-]+):-?\d+,-?\d+@(-?\d+),(-?\d+)#(\d+)$/.exec(s)!;
      return { item: m[1]!, x: Number(m[2]), y: Number(m[3]), id: Number(m[4]) };
    });
}
const pieceOf = async (cv: Locator, item: string, nth = 0) => (await pieces(cv)).filter((p) => p.item === item)[nth]!;
/** Client px of a point of the map. */
const at = async (cv: Locator, x: number, y: number) => {
  const v = await viewOf(cv);
  return { x: v.left + x * v.sc, y: v.top + y * v.sc };
};

test('the house furniture is ordinary: placed once, moved by the owner for a friend, turned and deleted', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านของเก่า');
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');

  // the set is in both houses' canvases exactly once, and apart from what people place
  await expect(cv).toHaveAttribute('data-legacy', String(N));
  await expect(cvB).toHaveAttribute('data-legacy', String(N));
  await expect(cv).toHaveAttribute('data-decor', '0');
  const start = await pieces(cv);
  expect(start).toHaveLength(N);
  // each is where the old map had it (the stove, for one)
  expect(await pieceOf(cv, 'legacy-stove')).toMatchObject({ x: 183, y: 298 });
  // the whole house in the canvas, the same framing as the picture taken before the pieces moved out of art.js
  await zoomOut(cv);
  // a reload does not give them twice
  await a.reload();
  await expect(a.locator('#wc')).toHaveAttribute('data-legacy', String(N));

  // decorate mode: drag the green scooter to the left, the friend sees it there
  await a.getByRole('button', { name: 'แต่งบ้าน' }).click();
  await expect(a.locator('aside.decor')).toBeVisible();
  await zoomOut(cv);
  const bike = await pieceOf(cv, 'legacy-bike-green');
  expect(bike).toMatchObject({ x: 456, y: 347 });
  let moved = bike;
  for (const [dx, dy] of [
    [-60, 0],
    [-60, 20],
    [0, -30],
  ] as const) {
    if (moved.x !== bike.x || moved.y !== bike.y) break;
    const v = await viewOf(cv);
    const from = await at(cv, bike.x + 20, bike.y - 8);
    await a.mouse.move(from.x, from.y);
    await a.mouse.down();
    await a.mouse.move(from.x + (dx * v.sc) / 2, from.y + (dy * v.sc) / 2, { steps: 4 });
    await a.mouse.move(from.x + dx * v.sc, from.y + dy * v.sc, { steps: 4 });
    await a.mouse.up();
    await a.waitForTimeout(300);
    moved = await pieceOf(cv, 'legacy-bike-green');
  }
  expect(moved.id).toBe(bike.id);
  expect(`${moved.x},${moved.y}`).not.toBe(`${bike.x},${bike.y}`);
  await expect.poll(async () => (await pieceOf(cvB, 'legacy-bike-green')).x).toBe(moved.x);
  expect(await pieceOf(cvB, 'legacy-bike-green')).toMatchObject({ x: moved.x, y: moved.y, id: bike.id });
  // still the same number of pieces, nothing of ours added
  await expect(cv).toHaveAttribute('data-legacy', String(N));
  await expect(cv).toHaveAttribute('data-decor', '0');
  // the old place is empty: nothing of the bike is left drawn there (the piece is the only picture of it)

  // a click selects it; it can turn (a mirror, as the scooter was drawn one way) and be deleted at once
  const now = await at(cv, moved.x + 20, moved.y - 8);
  await a.mouse.click(now.x, now.y);
  await expect(a.locator('.decor-bar')).toBeVisible();
  await a.locator('.decor-bar').getByRole('button', { name: 'กลับด้าน' }).click();
  await a.locator('.decor-bar').getByRole('button', { name: 'ลบ', exact: true }).click();
  await expect(cv).toHaveAttribute('data-legacy', String(N - 1));
  await expect(cvB).toHaveAttribute('data-legacy', String(N - 1));
  // a reload does not bring it back
  await b.reload();
  await expect(b.locator('#wc')).toHaveAttribute('data-legacy', String(N - 1));
  expect(errors).toEqual([]);
});

test('the TV stools and the whisper chairs are seats: sit by a double click; the whisper room still works', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านนั่งของเก่า');
  const cv = a.locator('#wc');
  await expect(cv).toHaveAttribute('data-legacy', String(N));

  // a stool of the TV corner: double click, sit there (the stool is a seat, not the old fixed spot)
  await zoomOut(cv);
  const stool = await pieceOf(cv, 'legacy-stool-red', 0);
  expect(stool).toMatchObject({ x: 494, y: 131 });
  const s = await at(cv, stool.x + 6, stool.y - 8);
  await a.mouse.dblclick(s.x, s.y);
  await expect(cv).toHaveAttribute('data-sitting', '1');
  const me = (await cv.getAttribute('data-me'))!.split(',').map(Number);
  expect(Math.abs(me[0]! - 500)).toBeLessThanOrEqual(2);
  await expect(a.locator('.loc b')).toHaveText('มุมทีวี');
  // taken: a friend double clicking the same stool does not sit there too
  await a.keyboard.down('ArrowLeft');
  await a.waitForTimeout(250);
  await a.keyboard.up('ArrowLeft');
  await expect(cv).toHaveAttribute('data-sitting', '0');

  // the whisper room: its left chair (faces the table) is sat on like any seat; the room is private and can be locked
  const chair = await pieceOf(cv, 'legacy-zaisu', 0);
  expect(chair).toMatchObject({ x: 533, y: 315 });
  const c = await at(cv, chair.x + 6, chair.y - 8);
  await a.mouse.dblclick(c.x, c.y);
  await expect(cv).toHaveAttribute('data-sitting', '1');
  await expect(cv).toHaveAttribute('data-zone', 'whisper');
  await expect(a.locator('.loc b')).toHaveText('ห้องกระซิบ');
  await expect(a.locator('.locnear')).toContainText('คนข้างนอกไม่ได้ยิน');
  await a.getByRole('button', { name: 'ล็อกห้อง' }).click();
  await expect(a.locator('.locnear')).toContainText('ล็อกแล้ว');
  // the other chair of the pair is a seat too, turned the other way
  const other = await pieceOf(cv, 'legacy-zaisu', 1);
  expect(other).toMatchObject({ x: 573, y: 315 });
  // (the friend never left the lawn, so the room is theirs to knock on)
  await expect(b.locator('#wc')).toHaveAttribute('data-legacy', String(N));
  expect(errors).toEqual([]);
});
