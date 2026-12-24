import { expect, type Locator, type Page, test } from '@playwright/test';
import { closePeople, gamesTab, onboard, openRoomMenu, person, pickRoomItem, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** Pixels drawn on the meeting whiteboard (the canvas is transparent until someone draws). */
const inked = (p: Page) =>
  p.locator('.meet-board canvas').evaluate((cv: HTMLCanvasElement) => {
    const d = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i]! > 0) n++;
    return n;
  });

/** Hold a key until a locator shows up (or a time limit passes), then let go. */
async function walkUntil(page: Page, key: string, until: Locator, ms = 20_000) {
  await page.keyboard.down(key);
  try {
    await expect(until).toBeVisible({ timeout: ms });
  } finally {
    await page.keyboard.up(key);
  }
}

/** The owner builds land and places the meeting template over a second connection (drawing is covered by prefab.spec). */
async function placeMeetingRoom(a: Page) {
  await a.evaluate(async () => {
    const id = location.pathname.split('/')[2];
    const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/houses/${id}/ws`);
    await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
    const send = (m: object) => ws.send(JSON.stringify({ v: 1, ...m }));
    send({ t: 'land.add', x: 59, y: 0, w: 32, h: 32 });
    await new Promise((ok) => setTimeout(ok, 500));
    send({ t: 'room.prefab', prefab: 'meeting', x: 61, y: 2 });
    await new Promise((ok) => setTimeout(ok, 800));
    ws.close();
  });
}

test('a meeting room placed from the ready-made room works like the built-in one: card, hearing, chat, board, stand-up, lock and knock', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านห้องประชุมสร้างเอง');
  const c = await person(await browser.newContext(), errors);
  const invite = await a.evaluate(async () => {
    const id = location.pathname.split('/')[2];
    const r = await fetch(`/api/houses/${id}/invite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    return ((await r.json()) as { url: string }).url;
  });
  await c.goto(invite);
  await onboard(c, 'มะลิ');
  await expect(c.getByText('เชื่อมต่อแล้ว')).toBeVisible();

  await placeMeetingRoom(a);
  const cv = [a, b, c].map((p) => p.locator('#wc'));
  for (const v of cv) await expect(v).toHaveAttribute('data-rooms', '1');

  // every member gets a card for the room in the side panel, beside the built-in room's own
  const zone = (await a.locator('[data-meet-card^="rm"]').getAttribute('data-meet-card'))!;
  expect(zone).toMatch(/^rm\d+$/);
  const card = (p: Page) => p.locator(`[data-meet-card="${zone}"]`);
  await expect(card(b)).toContainText('ว่าง');
  await expect(card(c)).toContainText('0/8');
  await expect(a.locator('[data-meet-card="meet"]')).toBeVisible();
  // like the other rooms, the card carries no buttons but its ⋯ menu; ใต้ถุน is a card of the group too, the yard has no row
  await expect(card(a).getByRole('button')).toHaveCount(1);
  await expect(a.locator('[data-place="under"]')).toBeVisible();
  await expect(a.locator('[data-room="yard"]')).toHaveCount(0);

  // A and B sit in the room (on its own chairs): the map stays, the panel floats beside it
  await pickRoomItem(card(a), 'นั่งในห้อง');
  // A is in before B sets off: the stand-up runs in arrival order, so who walks faster must not decide it
  await expect(cv[0]!).toHaveAttribute('data-zone', zone);
  await pickRoomItem(card(b), 'นั่งในห้อง');
  const hudA = a.getByRole('region', { name: 'ห้องประชุม (ในห้อง)' });
  const hudB = b.getByRole('region', { name: 'ห้องประชุม (ในห้อง)' });
  await expect(hudA).toBeVisible();
  await expect(hudB).toContainText('2 คน');
  await expect(cv[0]!).toHaveAttribute('data-zone', zone);
  await expect(cv[1]!).toHaveAttribute('data-zone', zone);
  await expect(card(c)).toContainText('2/8');
  await expect(card(c)).toContainText('มีคนประชุม');
  // the built-in meeting room is still empty
  await expect(c.locator('[data-meet-card="meet"]')).toContainText('0/8');

  // they hear only each other; the one outside hears neither
  await expect(a.locator('.locnear')).toHaveText('ได้ยินกัน: แพรว');
  await expect(b.locator('.locnear')).toHaveText('ได้ยินกัน: ต้น');
  await expect(c.locator('.locnear')).not.toContainText('ต้น');
  await expect(c.locator('.locnear')).not.toContainText('แพรว');

  // the room's chat: B writes, A reads it; the built-in room's chat does not have it
  await hudB.getByRole('tab', { name: /แชท/ }).click();
  await hudB.getByLabel('ข้อความถึงทุกคนในห้อง').fill('ห้องใหม่ใช้ได้');
  await hudB.getByRole('button', { name: 'ส่ง', exact: true }).click();
  await hudA.getByRole('tab', { name: /แชท/ }).click();
  await expect(hudA.locator('.mchat-list')).toContainText('ห้องใหม่ใช้ได้');

  // the room's whiteboard: A draws, B sees it
  await hudA.getByRole('button', { name: 'ไวท์บอร์ด' }).click();
  const boardA = a.getByRole('region', { name: 'ไวท์บอร์ดห้องประชุม' });
  const gallery = await gamesTab(a);
  await a.keyboard.press('Escape');
  await expect(gallery).toBeHidden();
  await expect(boardA).toBeVisible();
  const box = (await boardA.locator('canvas').boundingBox())!;
  await a.mouse.move(box.x + 40, box.y + 40);
  await a.mouse.down();
  for (let i = 1; i <= 12; i++) await a.mouse.move(box.x + 40 + i * 15, box.y + 40 + i * 8);
  await a.mouse.up();
  await expect.poll(() => inked(a)).toBeGreaterThan(50);
  await hudB.getByRole('button', { name: 'ไวท์บอร์ด' }).click();
  await expect.poll(() => inked(b)).toBeGreaterThan(50);
  await boardA.getByRole('button', { name: 'ปิดไวท์บอร์ด' }).click();
  await b.getByRole('region', { name: 'ไวท์บอร์ดห้องประชุม' }).getByRole('button', { name: 'ปิดไวท์บอร์ด' }).click();

  // a raised hand and the stand-up are the room's own
  await hudB.getByRole('button', { name: 'ยกมือ' }).click();
  await expect(hudA.locator('.hud-hands')).toHaveText('1');
  await hudA.getByRole('tab', { name: 'สแตนด์อัป' }).click();
  await hudB.getByRole('tab', { name: 'สแตนด์อัป' }).click();
  await hudA.getByLabel('สุ่มลำดับ').uncheck();
  await hudA.getByRole('button', { name: /เริ่ม Daily standup \(2 คน\)/ }).click();
  await expect(hudB.locator('.su-now')).toContainText('ต้น');
  await expect(card(c)).toContainText('กำลังสแตนด์อัป');
  await expect(c.locator('[data-meet-card="meet"]')).not.toContainText('กำลังสแตนด์อัป');

  // B locks the room: C sees the lock on the card and on the map, and the built-in room stays open
  await hudB.getByRole('button', { name: 'ล็อกห้อง' }).click();
  await expect(card(c).locator('.mc-lock')).toContainText('ล็อกอยู่');
  await expect(cv[2]!).toHaveAttribute('data-meetlocks', zone);
  await expect(cv[2]!).toHaveAttribute('data-meetlock', '0');
  await expect(c.locator('[data-meet-card="meet"] .mc-lock')).toHaveCount(0);
  await openRoomMenu(card(c));
  await expect(card(c).getByRole('menuitem', { name: 'นั่งในห้อง' })).toHaveCount(0);

  // C knocks from the card: both people inside get a knock card for this room, and C waits
  await pickRoomItem(card(c), 'เคาะประตู');
  await expect(c.locator(`[data-knocked="wait"][data-door="${zone}"]`)).toContainText('รอคนในห้องประชุมตอบ');
  const knockA = a.locator(`[data-meet-knock][data-meet-zone="${zone}"]`);
  const knockB = b.locator(`[data-meet-knock][data-meet-zone="${zone}"]`);
  await expect(knockA).toContainText('มะลิเคาะประตูห้องประชุม');
  await expect(knockB).toContainText('มะลิเคาะประตูห้องประชุม');
  await expect(a.locator('body')).toHaveAttribute('data-last-sfx', 'knock');

  // A lets her in; she walks in with one tap and sits in the room
  await knockA.getByRole('button', { name: 'ให้เข้า' }).click();
  await expect(knockB).toHaveCount(0);
  const allowed = c.locator(`[data-knocked="allow"][data-door="${zone}"]`);
  await expect(allowed).toContainText('ต้นเปิดให้แล้ว');
  await allowed.getByRole('button', { name: 'เข้าห้อง' }).click();
  // (she came in by the button, so she has the full-screen meeting, as in the built-in room)
  const roomC = c.getByRole('region', { name: 'ห้องประชุม', exact: true });
  await expect(roomC).toContainText('3 คนในห้อง');
  await expect(cv[2]!).toHaveAttribute('data-zone', zone);
  await expect(roomC.getByRole('button', { name: 'ล็อกห้อง' })).toHaveAttribute('aria-pressed', 'true');

  // she leaves through the door: the door is shut to her again, and walking into it brings the knock card
  await roomC.getByRole('button', { name: 'ออกจากห้อง' }).click();
  await expect(roomC).toHaveCount(0);
  await expect(cv[2]!).not.toHaveAttribute('data-zone', zone);
  await expect(card(c).locator('.mc-lock')).toContainText('เคาะประตู');
  await walkUntil(c, 'ArrowUp', c.locator(`[data-bump="${zone}"]`));
  await expect(cv[2]!).not.toHaveAttribute('data-zone', zone);

  // everyone inside leaves: the lock opens by itself
  await hudA.getByRole('button', { name: 'ออก' }).click();
  await hudB.getByRole('button', { name: 'ออก' }).click();
  await expect(cv[2]!).toHaveAttribute('data-meetlocks', '');
  await expect(card(c).locator('.mc-lock')).toHaveCount(0);
  expect(errors).toEqual([]);
});
