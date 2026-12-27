import { expect, type Locator, type Page, test } from '@playwright/test';
import { legacySet, planById, planRoom } from '@tangwong/protocol';
import { closePeople, joinMeeting, lineUp, openSection, removeWing, twoInHouse } from './helpers';

test.afterEach(closePeople);

// The first house's map comes in versions (packages/protocol/src/map.ts). A new house has v2: the smaller under-house with an entrance in its
// back wall, every game set inside and no built-in meeting room. A house made before has v1, which is exactly the old map (the other specs
// run on v1 houses: see DEFAULT_MAP in helpers.ts).

const mine = async (cv: Locator) => {
  await expect(cv).toHaveAttribute('data-me', /,/);
  const [x, y] = (await cv.getAttribute('data-me'))!.split(',').map(Number) as [number, number];
  return { x, y };
};

/** Hold a key until my position satisfies `done` (or a time limit), then let go. */
async function walk(p: Page, key: string, done: (me: { x: number; y: number }) => boolean, ms = 20_000) {
  const cv = p.locator('#wc');
  const t0 = Date.now();
  await p.keyboard.down(key);
  try {
    while (!done(await mine(cv))) {
      if (Date.now() - t0 > ms) throw new Error(`walk ${key}: still at ${(await cv.getAttribute('data-me')) ?? '?'}`);
      await p.waitForTimeout(40);
    }
  } finally {
    await p.keyboard.up(key);
  }
  // the last step has finished
  await p.waitForTimeout(250);
}

/** The owner builds land beside the house and places the meeting template over a second connection. */
async function placeMeetingRoom(a: Page, landX: number) {
  await a.evaluate(async (lx) => {
    const id = location.pathname.split('/')[2];
    const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/houses/${id}/ws`);
    await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
    const send = (m: object) => ws.send(JSON.stringify({ v: 1, ...m }));
    send({ t: 'land.add', x: lx, y: 0, w: 32, h: 32 });
    await new Promise((ok) => setTimeout(ok, 500));
    send({ t: 'room.prefab', prefab: 'meeting', x: lx + 2, y: 2 });
    await new Promise((ok) => setTimeout(ok, 800));
    ws.close();
  }, landX);
}

/** นัด has a ประชุม tab only when the house has a meeting room. */
async function expectMeetTab(p: Page, there: boolean) {
  await openSection(p, 'นัด');
  await expect(p.locator('.p-bar').getByRole('tab', { name: 'ประชุม', exact: true })).toHaveCount(there ? 1 : 0);
  await p.keyboard.press('Escape');
}

test('a new house has the smaller under-house: no built-in meeting room, every game set inside, and people walk in and out through the entrance in its back wall', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านใหม่ใต้ถุนเล็ก', undefined, 'v2', true);
  const cv = a.locator('#wc');

  // the house starts with the whole office wing, placed at creation: its rooms (the meeting prefab among them) and its
  // furniture are there, and people arrive at the wing's junction
  const wing = planById('office-wing', 'v2')!;
  await expect(cv).toHaveAttribute('data-rooms', String(wing.rooms.length));
  await expect(cv).toHaveAttribute('data-corridors', String(wing.corridors.length));
  await expect(cv).toHaveAttribute(
    'data-decor',
    String(wing.rooms.reduce((n, r) => n + planRoom(r)!.pieces.length, 0)),
  );
  expect(await mine(cv)).toEqual({ x: 336, y: -24 });
  await expectMeetTab(b, true);
  // take it back to see the bare under-house the rest of this spec is about
  await removeWing(a, b);
  await a.reload();
  await expect(cv).toHaveAttribute('data-rooms', '0');

  // the map is the small one: 37 tiles across, nothing of the old meeting room's side
  await expect(cv).toHaveAttribute('data-bounds', '0,0,592,448');
  // no built-in meeting room anywhere: no card, no rail button, no door
  await expect(a.locator('[data-meet-card="meet"]')).toHaveCount(0);
  await expect(a.locator('[data-room="meet"]')).toHaveCount(0);
  await expectMeetTab(a, false);
  await expectMeetTab(b, false);

  // every game set is there, once, inside the floor (x 80..464, y 64..304)
  const set = legacySet('v2');
  await expect(cv).toHaveAttribute('data-legacy', String(set.all.length));
  await expect(cv).toHaveAttribute('data-legacy-screen', /\S/);
  const shown = ((await cv.getAttribute('data-legacy-screen')) ?? '').split(';').filter(Boolean);
  for (const p of set.all.filter((q) => q.game)) {
    const hit = shown.find((s) => s.startsWith(`${p.item}:`));
    expect(hit, `${p.item} is on the map`).toBeTruthy();
    expect(p.x).toBeGreaterThanOrEqual(80);
    expect(p.y).toBeLessThanOrEqual(304);
  }
  expect(new Set(set.all.filter((q) => q.game).map((q) => q.game)).size).toBe(7);

  // I arrive inside, just under the entrance
  const start = await mine(cv);
  expect(start.x).toBe(360);
  expect(start.y).toBe(100);
  await expect(cv).toHaveAttribute('data-zone', 'under');

  // the back wall is solid either side of the entrance: from x 300 walking up stops under it
  await lineUp(a, cv, 296, 308);
  await a.keyboard.down('ArrowUp');
  await a.waitForTimeout(1500);
  await a.keyboard.up('ArrowUp');
  expect((await mine(cv)).y).toBeGreaterThanOrEqual(66);

  // ... and the entrance (x 336..384) is open: walk through it to the yard behind the house, and back in
  await lineUp(a, cv, 346, 370);
  await walk(a, 'ArrowUp', (m) => m.y <= 30);
  await expect(cv).toHaveAttribute('data-zone', 'yard');
  expect((await mine(cv)).x).toBeGreaterThanOrEqual(336);
  await walk(a, 'ArrowDown', (m) => m.y >= 100);
  await expect(cv).toHaveAttribute('data-zone', 'under');
  expect(errors).toEqual([]);
});

test('a new house reaches its prefab meeting room from the rail: the button is there with the wing meeting room, hidden once it is gone, then goes to the first one placed', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านใหม่ห้องประชุมสำเร็จรูป', undefined, 'v2', true);
  // the wing's meeting prefab is there from the start, so the tab is too
  await expectMeetTab(a, true);
  await removeWing(a, b);
  await expectMeetTab(a, false);

  // land starts where the old meeting room stood: tile 37 touches the smaller house
  await placeMeetingRoom(a, 37);
  await expect(a.locator('#wc')).toHaveAttribute('data-rooms', '1');
  const zone = (await a.locator('[data-meet-card^="rm"]').getAttribute('data-meet-card'))!;
  expect(zone).toMatch(/^rm\d+$/);
  // the card is the room's own, there is no built-in one beside it
  await expect(a.locator('[data-meet-card="meet"]')).toHaveCount(0);
  await expectMeetTab(b, true);

  // the panel lists the prefab meeting room (joining sits down at the table)
  await joinMeeting(b);
  await expect(b.locator('#wc')).toHaveAttribute('data-zone', zone, { timeout: 30_000 });
  await expect(a.locator(`[data-meet-card="${zone}"]`)).toContainText('1/8');
  expect(errors).toEqual([]);
});

test('an old house (map v1) still has its meeting room, its card, its rail button and its spawn', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  // a house made before map versions: the e2e server makes one on request (E2E_OLD_MAP), which the helpers ask for by default
  const { a } = await twoInHouse(browser, errors, 'บ้านเก่ามีห้องประชุม', undefined, 'v1');
  const cv = a.locator('#wc');
  await expect(cv).toHaveAttribute('data-bounds', '0,0,944,448');
  await expect(a.locator('[data-meet-card="meet"]')).toBeVisible();
  await expectMeetTab(a, true);
  const start = await mine(cv);
  expect(start).toEqual({ x: 344, y: 386 });
  // the old furniture, none of the new sets (no spy set, no chess board)
  await expect(cv).toHaveAttribute('data-legacy', String(legacySet('v1').all.length));
  expect(await cv.getAttribute('data-legacy-screen')).not.toMatch(/spy-set|board-chess/);
  // the panel lists the built-in room
  await joinMeeting(a);
  await expect(cv).toHaveAttribute('data-zone', 'meet', { timeout: 30_000 });
  expect(errors).toEqual([]);
});
