import { expect, type Locator, type Page, test } from '@playwright/test';
import { POSES } from '@tangwong/protocol';
import { closePeople, DEFAULT_MAP, houseTool, lineUp, settledView, twoInHouse } from './helpers';

test.afterEach(closePeople);

// pictures of every pose in the game (look at them after changing the poses)

/** Give a person the layered look and reload (the house shows it to everyone). */
async function layered(page: Page) {
  await page.evaluate(async () => {
    const me = (await (await fetch('/api/me')).json()) as { me: { name: string; look: object } };
    await fetch('/api/me', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: me.me.name,
        look: { ...me.me.look, lz: { body: 6, eyes: 1, outfit: 20, hair: 30, acc: -1 } },
      }),
    });
  });
  await page.reload();
  await expect(page.getByText('เชื่อมต่อแล้ว')).toBeVisible();
}

async function viewOf(cv: Locator) {
  const view = await settledView(cv);
  const [left, top, sc] = view.split(',').map(Number) as [number, number, number];
  return { left, top, sc };
}
/** Where I stand (map px). The map writes it on its first frame, which a slow browser may not have drawn yet. */
async function me(cv: Locator) {
  let at = await cv.getAttribute('data-me');
  if (at === null) {
    await expect(cv).toHaveAttribute('data-me', /,/);
    at = await cv.getAttribute('data-me');
  }
  return at!.split(',').map(Number) as [number, number];
}

async function walk(page: Page, key: string, until: (x: number, y: number) => boolean, ms = 20_000) {
  const cv = page.locator('#wc');
  await page.keyboard.down(key);
  const t0 = Date.now();
  try {
    while (Date.now() - t0 < ms) {
      const [x, y] = await me(cv);
      if (until(x, y)) return;
      await page.waitForTimeout(60);
    }
  } finally {
    await page.keyboard.up(key);
  }
}

async function addDecor(page: Page, list: { item: string; x: number; y: number; turn?: number; flip?: boolean }[]) {
  await page.evaluate(async (list) => {
    const id = location.pathname.split('/')[2];
    const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/houses/${id}/ws`);
    await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
    for (const d of list) {
      ws.send(JSON.stringify({ v: 1, t: 'decor.add', turn: 0, flip: false, ...d }));
      await new Promise((ok) => setTimeout(ok, 150));
    }
    ws.close();
  }, list);
}

async function openPoses(page: Page) {
  await page.getByRole('button', { name: 'ความรู้สึก' }).click();
  await expect(page.locator('.pose-row button')).toHaveCount(POSES.length);
}

test('poses: pick one in the emotion menu, everyone sees it, a late joiner too, walking puts it away', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านท่าทาง');
  await layered(a);
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');
  // B steps aside so she does not stand on A in the pictures
  await walk(b, 'ArrowRight', (x) => x >= 420, 6000);
  await expect(cv).toHaveAttribute('data-pose', '');

  // the "ท่าทาง" row has the six poses, named in Thai
  await openPoses(a);
  await expect(a.locator('.pose-row button').first()).toHaveAttribute('aria-label', 'เล่นมือถือ');
  await a.keyboard.press('Escape');
  await a.mouse.click(10, 10);

  for (const pose of POSES) {
    await openPoses(a);
    await a.locator(`.pose-row [data-pose="${pose}"]`).click();
    await expect(cv).toHaveAttribute('data-pose', pose);
    await expect(cvB).toHaveAttribute('data-poses', `ต้น:${pose}`);
    // wait for the full sheet and the props, then take the picture
    await a.waitForTimeout(1500);
    // walking puts it away, for me and for the other
    await a.keyboard.down('ArrowLeft');
    await a.waitForTimeout(250);
    await a.keyboard.up('ArrowLeft');
    await expect(cv).toHaveAttribute('data-pose', '');
    await expect(cvB).toHaveAttribute('data-poses', '');
  }

  // choosing the same pose twice puts it away; a late joiner sees a pose that is held
  await openPoses(a);
  await a.locator('.pose-row [data-pose="phone"]').click();
  await expect(cv).toHaveAttribute('data-pose', 'phone');
  await openPoses(a);
  await a.locator('.pose-row [data-pose="phone"]').click();
  await expect(cv).toHaveAttribute('data-pose', '');
  await openPoses(a);
  await a.locator('.pose-row [data-pose="read"]').click();
  await b.reload();
  await expect(b.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await expect(cvB).toHaveAttribute('data-poses', 'ต้น:read');
  expect(errors).toEqual([]);
});

test('poses: lying in a bed shows the sleep picture, with the head on the pillow', async ({ browser }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเตียง');
  await layered(a);
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');
  // into the house (the entrance now has the XO lawn in front of it, a movable set: step aside to bare floor first),
  // then a bed and a sideways bed right beside me
  await walk(a, 'ArrowLeft', (x) => x <= 250);
  await walk(a, 'ArrowUp', (_x, y) => y <= 290);
  const [px, py] = await me(cv);
  await addDecor(a, [
    { item: 'bed-tall-grey', x: px + 10, y: py + 6 },
    { item: 'bed-grey-blue', x: px - 60, y: py + 6 },
  ]);
  await expect(cv).toHaveAttribute('data-decor', '2');
  // double click the bed: I lie down in it (where it is on screen once the camera, which follows my walk, stands still)
  const v = await viewOf(cv);
  await a.mouse.dblclick(v.left + (px + 18) * v.sc, v.top + (py - 10) * v.sc);
  await expect(cv).toHaveAttribute('data-pose', 'sleep', { timeout: 10_000 });
  await expect(cvB).toHaveAttribute('data-poses', 'ต้น:sleep');
  await a.waitForTimeout(1500);
  // walking out of bed puts it away
  await a.keyboard.down('ArrowDown');
  await a.waitForTimeout(300);
  await a.keyboard.up('ArrowDown');
  await expect(cv).toHaveAttribute('data-pose', '');
  expect(errors).toEqual([]);
});

test('poses: at a desk the phone comes out now and then (shortened here), for everyone, and not while I talk', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านโต๊ะมือถือ');
  await layered(a);
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');
  // a desk and an office chair facing it, on a plot of land east of the house
  await a.evaluate(async () => {
    const id = location.pathname.split('/')[2];
    const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/houses/${id}/ws`);
    await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
    ws.send(JSON.stringify({ v: 1, t: 'land.add', x: 59, y: 0, w: 64, h: 30 }));
    await new Promise((ok) => setTimeout(ok, 400));
    ws.close();
  });
  await expect(cv).toHaveAttribute('data-land', '1');
  const X0 = 1000;
  const Y0 = 380;
  await addDecor(a, [
    { item: 'desk-wide-beige', x: X0 - 12, y: Y0 - 17 },
    { item: 'pc-setup-1', x: X0 - 9, y: Y0 - 26 },
    { item: 'office-chair-grey', x: X0, y: Y0, turn: 2 },
  ]);
  await expect(cv).toHaveAttribute('data-decor', '3');
  await a.keyboard.down('Shift');
  await walk(a, 'ArrowRight', (x) => x >= X0 - 20);
  await a.keyboard.up('Shift');
  await walk(a, 'ArrowDown', (_x, y) => y >= Y0 + 18, 6000).catch(() => {});
  // the break comes every 0.5 - 0.8 s here; set before sitting
  await a.evaluate(() => {
    (window as unknown as { __deskPhoneMs: [number, number] }).__deskPhoneMs = [1500, 2000];
  });
  const v = await viewOf(cv);
  await a.mouse.click(v.left + (X0 + 8) * v.sc, v.top + (Y0 - 8) * v.sc);
  const card = a.locator('[data-desk-card]');
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'นั่งทำงาน' }).click();
  await expect(cv).toHaveAttribute('data-sitting', '1');
  // the phone comes out by itself, everyone sees it, and it goes away again
  await expect(cv).toHaveAttribute('data-pose', 'phone', { timeout: 15_000 });
  await expect(cvB).toHaveAttribute('data-poses', 'ต้น:phone');
  await a.waitForTimeout(2000);
  await expect(cv).toHaveAttribute('data-pose', '', { timeout: 15_000 });
  await expect(cvB).toHaveAttribute('data-poses', '');
  // talking (the microphone is on): it does not come out
  await a.getByRole('button', { name: 'ไมค์', exact: true }).click();
  await a.waitForTimeout(5000);
  await expect(cv).toHaveAttribute('data-pose', '');
  expect(errors).toEqual([]);
});

test('poses: decorate mode, E picks up the piece beside me, I walk with it, E puts it down on its ghost', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านยกของ');
  await layered(a);
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');
  // The XO lawn stops the v1 walk at y=306. Line up on the clear floor in front of it.
  if (DEFAULT_MAP === 'v1') await lineUp(a, cv, 306, 322, 'y');
  const [px, py] = await me(cv);
  await addDecor(a, [{ item: 'plant-small', x: px + 10, y: py + 2 }]);
  await expect(cv).toHaveAttribute('data-decor', '1');
  const first = (await cv.getAttribute('data-decor-first'))!;
  await houseTool(a, 'แต่งบ้าน');
  // The panel can paint before the effect that enables the E key. Its first tile appears after that effect.
  await expect(a.locator('aside.decor .decor-tile').first()).toBeVisible();
  await expect(cv).toHaveAttribute('data-carry', '');
  // (the panel turns the decorate keys on in an effect, a frame after it shows: an E pressed before that does nothing)
  await expect(cv).toHaveAttribute('data-decor-mode', '1');

  // E: the lift frames, then I carry it; the other person sees me carrying it
  await a.keyboard.press('KeyE');
  await expect(cv).toHaveAttribute('data-carry', /^plant-small:(pick|hold)$/);
  await a.waitForTimeout(250);
  await expect(cv).toHaveAttribute('data-carry', 'plant-small:hold', { timeout: 5000 });
  await expect(cvB).toHaveAttribute('data-poses', 'ต้น:carry+plant-small');
  // the keys walk me now (not the camera): try the four ways until one is free (furniture may stand in some)
  const [x0, y0] = await me(cv);
  let walked = false;
  for (const key of ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp']) {
    await a.keyboard.down(key);
    await a.waitForTimeout(600);
    await a.keyboard.up(key);
    const [x1, y1] = await me(cv);
    if (Math.hypot(x1 - x0, y1 - y0) > 5) {
      walked = true;
      break;
    }
  }
  expect(walked).toBe(true);
  await expect(cv).toHaveAttribute('data-carry-ghost', /^-?\d+,-?\d+:(ok|no)$/);
  await a.waitForTimeout(300);
  // what the housemate sees: the piece over my head, with the tile and name above it
  // R turns the ghost, still allowed here
  await a.keyboard.press('KeyR');
  let ghost = (await cv.getAttribute('data-carry-ghost'))!;
  // a red ghost (something stands there) says why; step on until it is green
  for (const key of ['ArrowDown', 'ArrowLeft', 'ArrowUp', 'ArrowRight']) {
    if (ghost.endsWith(':ok')) break;
    await a.keyboard.down(key);
    await a.waitForTimeout(350);
    await a.keyboard.up(key);
    await a.waitForTimeout(150);
    ghost = (await cv.getAttribute('data-carry-ghost'))!;
  }
  expect(ghost).toMatch(/^-?\d+,-?\d+:ok$/);
  // E puts it down: it moves there for both of us
  await a.keyboard.press('KeyE');
  await expect(cv).toHaveAttribute('data-carry', '', { timeout: 5000 });
  const [gx, gy] = ghost.split(':')[0]!.split(',');
  await expect(cv).toHaveAttribute('data-decor-first', `${gx},${gy}`);
  await expect(cvB).toHaveAttribute('data-decor-first', `${gx},${gy}`);
  expect(`${gx},${gy}`).not.toBe(first);
  await expect(cvB).toHaveAttribute('data-poses', '');
  expect(errors).toEqual([]);
});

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

// sitting facing the camera on any seat shows the whole front frame (legs and shoes down to the seat's front edge,
// nothing of the seat over them); sideways the legs are out
const SIT_SPOTS: [string, string, number, boolean][] = [
  ['game-sit-sofa-front', 'sofa-grey', 0, false],
  ['game-sit-armchair-front', 'armchair-grey', 0, false],
  ['game-sit-side-legs-out', 'chair-side-red', 0, false],
  ['game-chair-office-grey', 'office-chair-grey', 0, false],
  ['game-chair-office', 'office-chair', 0, false],
  ['game-chair-wood', 'chair-wood', 0, false],
  ['game-chair-red', 'chair-red-turn', 0, false],
  ['game-chair-student', 'student-chair', 0, false],
  ['game-chair-stool', 'stool-round-tan', 0, false],
  ['game-chair-pouf', 'pouf-orange', 0, false],
];
test('poses: sitting on every kind of seat (pictures)', async ({ browser }) => {
  test.setTimeout(600_000);
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านนั่งโซฟา');
  await layered(a);
  const cv = a.locator('#wc');
  const ROW_Y = 380;
  const X0 = 990;
  const STEP = 44;
  await addLand(a, 59, 0, 64, 30);
  await expect(cv).toHaveAttribute('data-land', '1');
  await addDecor(
    a,
    SIT_SPOTS.map(([, item, turn, flip], i) => ({ item, x: X0 + i * STEP, y: ROW_Y, turn, flip })),
  );
  await expect(cv).toHaveAttribute('data-decor', String(SIT_SPOTS.length));
  await a.keyboard.down('Shift');
  await a.keyboard.down('ArrowRight');
  for (let i = 0; i < 300; i++) {
    const [x] = await me(cv);
    if (x >= 1010) break;
    await a.waitForTimeout(60);
  }
  await a.keyboard.up('ArrowRight');
  await a.keyboard.up('Shift');
  await cv.hover();
  for (let i = 0; i < 14 && (await viewOf(cv)).sc < 3; i++) {
    await a.mouse.wheel(0, -120);
    await a.waitForTimeout(250);
  }
  for (let i = 0; i < SIT_SPOTS.length; i++) {
    const wx = X0 + i * STEP + 8;
    let v = await viewOf(cv);
    await a.mouse.dblclick(v.left + wx * v.sc, v.top + (ROW_Y + 8) * v.sc);
    await a.waitForTimeout(400);
    v = await viewOf(cv);
    await a.mouse.dblclick(v.left + wx * v.sc, v.top + (ROW_Y - 6) * v.sc);
    await a.waitForTimeout(500);
    await expect(cv).toHaveAttribute('data-sitting', '1');
    await a.waitForTimeout(1500);
    for (const pose of ['phone', 'read'] as const) {
      await openPoses(a);
      await a.locator(`.pose-row [data-pose="${pose}"]`).click();
      await expect(cv).toHaveAttribute('data-pose', pose);
      await a.waitForTimeout(2200);
      await openPoses(a);
      await a.locator(`.pose-row [data-pose="${pose}"]`).click();
      await expect(cv).toHaveAttribute('data-pose', '');
      await a.waitForTimeout(500);
    }
    await a.keyboard.down('ArrowDown');
    await a.waitForTimeout(250);
    await a.keyboard.up('ArrowDown');
    await expect(cv).toHaveAttribute('data-sitting', '0');
  }
  expect(errors).toEqual([]);
});

test('poses: at a desk facing the camera the table still covers the legs (pictures)', async ({ browser }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านโต๊ะหน้า');
  await layered(a);
  const cv = a.locator('#wc');
  await addLand(a, 59, 0, 64, 30);
  await expect(cv).toHaveAttribute('data-land', '1');
  const X0 = 1000;
  const Y0 = 380;
  // the chair faces the camera, the desk stands in front of it (its base is lower, so it is drawn over the sitter)
  // (a plain chair: an office chair would open the desk card; the table is put in front after sitting down)
  await addDecor(a, [{ item: 'chair-black', x: X0, y: Y0, turn: 0 }]);
  await expect(cv).toHaveAttribute('data-decor', '1');
  await a.keyboard.down('Shift');
  await walk(a, 'ArrowRight', (x) => x >= X0 - 20);
  await a.keyboard.up('Shift');
  await cv.hover();
  for (let i = 0; i < 14 && (await viewOf(cv)).sc < 3; i++) {
    await a.mouse.wheel(0, -120);
    await a.waitForTimeout(250);
  }
  const wx = X0 + 8;
  let v = await viewOf(cv);
  await a.mouse.dblclick(v.left + wx * v.sc, v.top + (Y0 + 8) * v.sc);
  await a.waitForTimeout(400);
  v = await viewOf(cv);
  await a.mouse.dblclick(v.left + wx * v.sc, v.top + (Y0 - 6) * v.sc);
  await a.waitForTimeout(500);
  await expect(cv).toHaveAttribute('data-sitting', '1');
  await addDecor(a, [
    { item: 'desk-wide-beige', x: X0 - 12, y: Y0 + 16 },
    { item: 'pc-setup-1', x: X0 - 9, y: Y0 + 14 },
  ]);
  await expect(cv).toHaveAttribute('data-decor', '3');
  await a.waitForTimeout(1500);
  for (const pose of ['phone', 'read'] as const) {
    await openPoses(a);
    await a.locator(`.pose-row [data-pose="${pose}"]`).click();
    await expect(cv).toHaveAttribute('data-pose', pose);
    await a.waitForTimeout(2200);
    await openPoses(a);
    await a.locator(`.pose-row [data-pose="${pose}"]`).click();
    await expect(cv).toHaveAttribute('data-pose', '');
  }
  expect(errors).toEqual([]);
});
