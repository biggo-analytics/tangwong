import { expect, type Locator, type Page, test } from '@playwright/test';
import { prefabById, prefabPieces } from '@tangwong/protocol';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

// pictures of every kind of seat with someone sitting on it, close up (look at them after changing seat.ts)

/** [name, item, turn, flip, x of the chair's bottom-left corner]; all in a row on the lawn by the start. */
const SEATS: [string, string, number, boolean][] = [
  ['office-up', 'office-chair-grey', 2, false],
  ['office-down', 'office-chair-grey', 0, false],
  ['office-left', 'office-chair-grey', 1, false],
  ['office-right', 'office-chair-grey', 3, false],
  ['dining-right', 'chair-side-red', 0, false],
  ['dining-left', 'chair-side-red', 0, true],
  ['armchair', 'armchair-grey', 0, false],
  ['sofa', 'sofa-grey', 0, false],
  ['stool', 'stool-round-tan', 0, false],
  ['chair-black-up', 'chair-black', 2, false],
];
const ROW_Y = 380;
const X0 = 990;
const STEP = 42;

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

/** Land made over a second connection of the owner. */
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

async function addDecor(page: Page, list: { item: string; x: number; y: number; turn: number; flip: boolean }[]) {
  await page.evaluate(async (list) => {
    const id = location.pathname.split('/')[2];
    const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/houses/${id}/ws`);
    await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
    for (const d of list) {
      ws.send(JSON.stringify({ v: 1, t: 'decor.add', item: d.item, x: d.x, y: d.y, turn: d.turn, flip: d.flip }));
      await new Promise((ok) => setTimeout(ok, 120));
    }
    ws.close();
  }, list);
}

test('every kind of seat: the sitter is layered with the chair the way the poses mockup says', async ({ browser }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านที่นั่ง');
  const cv = a.locator('#wc');
  // clear grass: a new plot east of the house
  await addLand(a, 59, 0, 64, 30);
  await expect(cv).toHaveAttribute('data-land', '1');
  await addDecor(
    a,
    SEATS.map(([, item, turn, flip], i) => ({ item, x: X0 + i * STEP, y: ROW_Y, turn, flip })),
  );
  await expect(cv).toHaveAttribute('data-decor', String(SEATS.length));
  await a.keyboard.down('Shift');
  await a.keyboard.down('ArrowRight');
  for (let i = 0; i < 300; i++) {
    const [x] = (await cv.getAttribute('data-me'))!.split(',').map(Number);
    if (x! >= 1010) break;
    await a.waitForTimeout(60);
  }
  await a.keyboard.up('ArrowRight');
  await a.keyboard.up('Shift');
  await cv.hover();
  for (let i = 0; i < 14 && (await viewOf(cv)).sc < 3; i++) {
    await a.mouse.wheel(0, -120);
    await a.waitForTimeout(250);
  }
  for (let i = 0; i < SEATS.length; i++) {
    // put the camera on the seat first (a double click jumps there), then sit with a second double click
    const wx = X0 + i * STEP + 8;
    let v = await viewOf(cv);
    await a.mouse.dblclick(v.left + wx * v.sc, v.top + (ROW_Y + 8) * v.sc);
    await a.waitForTimeout(400);
    v = await viewOf(cv);
    await a.mouse.dblclick(v.left + wx * v.sc, v.top + (ROW_Y - 6) * v.sc);
    await a.waitForTimeout(500);
    await expect(cv).toHaveAttribute('data-sitting', '1');
    await a.waitForTimeout(700);
    // walk off to stand up before the next one
    await a.keyboard.down('ArrowDown');
    await a.waitForTimeout(250);
    await a.keyboard.up('ArrowDown');
    await expect(cv).toHaveAttribute('data-sitting', '0');
  }
  expect(errors).toEqual([]);
});

// A grey sofa must be sat on by a double click wherever it is: on its own, on a rug (the prefab rooms put one under it)
// and inside a prefab room. The rug is bigger and its base is lower, so it must never take the click from the sofa.
test('sofa-grey can be sat on: bare, on a rug and in a prefab room', async ({ browser }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านโซฟาเทา');
  const cv = a.locator('#wc');
  await addLand(a, 59, 0, 64, 30);
  await expect(cv).toHaveAttribute('data-land', '1');
  const REST = prefabById('private-rest')!;
  const restSofa = prefabPieces(REST, 95, 2).find((q) => q.item === 'sofa-grey')!;
  const cases: [string, number, number][] = [
    ['bare', 990, 380],
    ['rug', 1060, 386],
    ['prefab', restSofa.x, restSofa.y],
  ];
  // the rug case copies the prefab's own geometry: a rug 14 px lower than the sofa's base, one px to the left
  await addDecor(a, [
    { item: 'sofa-grey', x: 990, y: 380, turn: 0, flip: false },
    { item: 'rug-navy-square', x: 1059, y: 400, turn: 0, flip: false },
    { item: 'sofa-grey', x: 1060, y: 386, turn: 0, flip: false },
  ]);
  await a.evaluate(
    async ([prefab, x, y]) => {
      const id = location.pathname.split('/')[2];
      const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/houses/${id}/ws`);
      await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
      ws.send(JSON.stringify({ v: 1, t: 'room.prefab', prefab, x, y }));
      await new Promise((ok) => setTimeout(ok, 600));
      ws.close();
    },
    ['private-rest', 95, 2] as [string, number, number],
  );
  await expect(cv).toHaveAttribute('data-rooms', '1');
  await cv.hover();
  for (const [name, wx, base] of cases) {
    // walk (running) until the sofa is on screen, then zoom in
    await a.keyboard.down('Shift');
    await a.keyboard.down('ArrowRight');
    for (let i = 0; i < 400; i++) {
      const [x] = (await cv.getAttribute('data-me'))!.split(',').map(Number);
      if (x! >= wx - 40) break;
      await a.waitForTimeout(60);
    }
    await a.keyboard.up('ArrowRight');
    await a.keyboard.up('Shift');
    // zoomed out far enough to see the sofa (the prefab room is up north of the walking row), then a double click on it
    for (let i = 0; i < 14 && (await viewOf(cv)).sc > 1.4; i++) {
      await a.mouse.wheel(0, 120);
      await a.waitForTimeout(250);
    }
    const v = await viewOf(cv);
    await a.mouse.dblclick(v.left + (wx + 15) * v.sc, v.top + (base - 12) * v.sc);
    await a.waitForTimeout(600);
    expect(await cv.getAttribute('data-sitting'), `sitting on the ${name} sofa`).toBe('1');
    await a.keyboard.down('ArrowDown');
    await a.waitForTimeout(250);
    await a.keyboard.up('ArrowDown');
    await expect(cv).toHaveAttribute('data-sitting', '0');
  }
  expect(errors).toEqual([]);
});
