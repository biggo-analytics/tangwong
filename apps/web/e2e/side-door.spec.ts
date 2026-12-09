import { expect, type Locator, type Page, test } from '@playwright/test';
import { closePeople, lineUp, twoInHouse } from './helpers';

test.afterEach(closePeople);

// Side doors (the doorways in the side walls of the compact-c plan's private rooms) are automatic doors like the north and south
// ones: shut by default, they open when someone comes right up to them and close behind, and a locked room's door stays shut and solid.
// Map v2 only (the plan is a v2 plan): `E2E_MAP=v2`.
test.skip(process.env.E2E_MAP !== 'v2', 'the compact-c plan is a map v2 plan');

const me = async (cv: Locator) => (await cv.getAttribute('data-me'))!.split(',').map(Number) as [number, number];

/** Send one message to the house over a second connection of the owner. */
async function sendOnce(page: Page, msg: object) {
  await page.evaluate(async (m) => {
    const id = location.pathname.split('/')[2];
    const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/houses/${id}/ws`);
    await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
    ws.send(JSON.stringify({ v: 1, ...m }));
    await new Promise((ok) => setTimeout(ok, 700));
    ws.close();
  }, msg);
}

/** The frame (0 shut .. 7 open) of the door of this room on this side, from the canvas hook. */
const frame = async (cv: Locator, room: number, side: string) => {
  const f = ((await cv.getAttribute('data-doorf')) ?? '').split(';').find((q) => q.startsWith(`${room}${side}:`));
  return f === undefined ? -1 : Number(f.split(':')[1]);
};

/** Hold a key until my position satisfies `done` (or a time limit), then let go. */
async function walk(page: Page, cv: Locator, key: string, done: (x: number, y: number) => boolean, ms = 25_000) {
  const t0 = Date.now();
  await page.keyboard.down(key);
  try {
    for (;;) {
      const [x, y] = await me(cv);
      if (done(x, y) || Date.now() - t0 > ms) return;
      await page.waitForTimeout(40);
    }
  } finally {
    await page.keyboard.up(key);
  }
}

/** The compact-c plan placed in a bare v2 house, and the first east-wall side door of a private room (tiles). */
async function setup(browser: Parameters<typeof twoInHouse>[0], errors: string[], name: string) {
  const { a, b } = await twoInHouse(browser, errors, name, undefined, 'v2');
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');
  await sendOnce(a, { t: 'room.plan', plan: 'compact-c' });
  await expect(cv).toHaveAttribute('data-rooms', '12');
  await expect(cvB).toHaveAttribute('data-rooms', '12');
  // everybody comes in again, now at the plan's own spawn in the walkway (they arrived at the entrance of the under-house)
  for (const p of [a, b]) {
    await p.reload();
    await expect(p.getByText('เชื่อมต่อแล้ว')).toBeVisible();
    await expect(p.locator('#wc')).toHaveAttribute('data-rooms', '12');
  }
  // data-doors lists every doorway as <side><room>:x,y,w,h; a west-column private room's door is in its east wall, at tile x 7
  const doors = ((await cv.getAttribute('data-doors')) ?? '').split(';');
  const hit = doors.map((d) => /^e(\d+):(\d+),(-?\d+),1,2$/.exec(d)).find((m) => m && m[2] === '7');
  expect(hit, `an east side door in ${doors.join(' ')}`).toBeTruthy();
  return { a, b, cv, cvB, room: Number(hit![1]), tx: Number(hit![2]), ty: Number(hit![3]) };
}

test('a side door is shut, opens when someone walks right up to it, lets them into the room and closes behind them', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { a, cv, cvB, room, tx, ty } = await setup(browser, errors, 'บ้านประตูข้าง');
  // shut by default, on both screens
  await expect.poll(() => frame(cv, room, 'e')).toBe(0);
  expect(await frame(cvB, room, 'e')).toBe(0);
  const top = ty * 16;
  // along the walkway to the hallway beside the door (tiles 8..9), then up it to the doorway's height
  await lineUp(a, cv, 134, 142);
  await a.keyboard.down('Shift');
  await a.keyboard.down('ArrowUp');
  const t0 = Date.now();
  try {
    for (;;) {
      const [, y] = await me(cv);
      if (y <= top + 24 || Date.now() - t0 > 30_000) break;
      await a.waitForTimeout(40);
    }
  } finally {
    await a.keyboard.up('ArrowUp');
    await a.keyboard.up('Shift');
  }
  // it opened by itself as A came up, and a friend far away sees it open
  await expect.poll(() => frame(cv, room, 'e'), { timeout: 8000 }).toBe(7);
  await expect.poll(() => frame(cvB, room, 'e'), { timeout: 8000 }).toBe(7);
  // A walks through it into the room (west)
  await walk(a, cv, 'ArrowLeft', (x) => x < tx * 16 - 12, 12_000);
  await expect(cv).toHaveAttribute('data-zone', `rm${room}`);
  // and on, away from the door: it closes behind her, on both screens
  await walk(a, cv, 'ArrowLeft', (x) => x < tx * 16 - 30, 12_000);
  expect((await me(cv))[0], 'A walked away from the door').toBeLessThan(tx * 16 - 16);
  await expect.poll(() => frame(cv, room, 'e'), { timeout: 8000 }).toBe(0);
  await expect.poll(() => frame(cvB, room, 'e'), { timeout: 8000 }).toBe(0);
  expect(errors).toEqual([]);
});

test('the side door of a locked room stays shut and solid for a visitor, whoever is close, and opens for its owner', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  const { a, b, cv, cvB, room, tx, ty } = await setup(browser, errors, 'บ้านประตูข้างล็อก');
  await sendOnce(a, { t: 'room.own', id: room, op: 'claim' });
  await sendOnce(a, { t: 'room.own', id: room, op: 'lock' });
  await expect(cvB).toHaveAttribute('data-plates', new RegExp(`${room}:locked:`));
  const top = ty * 16;
  // B comes up the hallway and stands against the door
  await lineUp(b, cvB, 134, 142);
  await b.keyboard.down('Shift');
  await b.keyboard.down('ArrowUp');
  const t0 = Date.now();
  try {
    for (;;) {
      const [, y] = await me(cvB);
      if (y <= top + 20 || Date.now() - t0 > 30_000) break;
      await b.waitForTimeout(40);
    }
  } finally {
    await b.keyboard.up('ArrowUp');
    await b.keyboard.up('Shift');
  }
  await b.keyboard.down('ArrowLeft');
  try {
    await expect(b.locator('[data-bump]')).toBeVisible({ timeout: 20_000 });
    await b.waitForTimeout(700);
  } finally {
    await b.keyboard.up('ArrowLeft');
  }
  // it never opened, B is held outside it and is not in the room
  expect(await frame(cvB, room, 'e')).toBe(0);
  expect(await frame(cv, room, 'e')).toBe(0);
  const [bx] = await me(cvB);
  expect(bx).toBeGreaterThan(tx * 16 + 16);
  await expect(cvB).not.toHaveAttribute('data-zone', `rm${room}`);
  await expect(b.locator('[data-bump]')).toContainText('ล็อกอยู่');
  // the owner goes through it
  await lineUp(a, cv, 134, 142);
  await a.keyboard.down('Shift');
  await a.keyboard.down('ArrowUp');
  const t1 = Date.now();
  try {
    for (;;) {
      const [, y] = await me(cv);
      if (y <= top + 24 || Date.now() - t1 > 30_000) break;
      await a.waitForTimeout(40);
    }
  } finally {
    await a.keyboard.up('ArrowUp');
    await a.keyboard.up('Shift');
  }
  await walk(a, cv, 'ArrowLeft', (x) => x < tx * 16 - 12, 12_000);
  await expect(cv).toHaveAttribute('data-zone', `rm${room}`);
  expect(errors).toEqual([]);
});
