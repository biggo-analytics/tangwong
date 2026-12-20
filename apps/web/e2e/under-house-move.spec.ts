import { expect, type Page, test } from '@playwright/test';
import { FUSED_RECT, fuseFits, LEGACY_BY, TILE, underSeedMoves, underValid } from '@tangwong/protocol';
import { closePeople, lineUp, me, twoInHouse } from './helpers';

test.afterEach(closePeople);

// An existing map v2 house (made before the under-house shrank) gets the smaller under-house too: a server migration moves its
// furniture. The e2e server can make a house what such a house was (E2E_OLD_MAP) and run the migration on request. Map v2 only.

type P = { id: number; item: string; x: number; y: number; by: string };

/** One request over a second connection of the person: what the house answers (the welcome's decor, or the decor row of an add). */
async function viaSocket<T>(page: Page, msg: object | null, want: 'welcome' | 'decor' | 'none'): Promise<T> {
  return page.evaluate(
    async ([m, w]) => {
      const id = location.pathname.split('/')[2];
      const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/houses/${id}/ws`);
      const seen: { t: string; [k: string]: unknown }[] = [];
      // (the house sends binary frames to a connection that stays open, such as where people walk: not JSON)
      ws.addEventListener('message', (e) => {
        if (typeof e.data === 'string') seen.push(JSON.parse(e.data));
      });
      await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
      const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
      for (let i = 0; i < 100 && !seen.some((q) => q.t === 'welcome'); i++) await pause(50);
      const welcome = seen.find((q) => q.t === 'welcome') as unknown as { decor: unknown[] };
      let out: unknown = null;
      if (m) ws.send(JSON.stringify({ v: 1, ...m }));
      if (w === 'welcome') out = welcome.decor;
      if (w === 'decor') {
        for (let i = 0; i < 60 && !seen.some((q) => q.t === 'decor'); i++) await pause(50);
        out = (seen.find((q) => q.t === 'decor') as unknown as { decor: { id: number } }).decor.id;
      }
      if (w === 'none') await pause(500);
      ws.close();
      return out as never;
    },
    [msg, want] as const,
  );
}
const add = (page: Page, x: number, y: number) =>
  viaSocket<number>(page, { t: 'decor.add', item: 'plant-office', x, y }, 'decor');
const decorNow = (page: Page) => viaSocket<P[]>(page, null, 'welcome');
const post = (page: Page, path: string) =>
  page.evaluate(
    async (p) =>
      (await fetch(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status,
    path,
  );

test('an existing v2 house: after the migration the house pieces stand at the new places, and pieces people moved onto the old right part are brought back to the floor', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านเก่าใต้ถุนใหญ่', undefined, 'v2');
  const cv = a.locator('#wc');
  const houseId = await a.evaluate(() => location.pathname.split('/')[2]!);
  // make it an old house: its own pieces at their old places
  expect(await post(a, `/api/e2e/under/${houseId}/old`)).toBe(204);
  const seeds = underSeedMoves();
  const old = await decorNow(a);
  const mineOld = old.filter((p) => p.by === LEGACY_BY);
  expect(mineOld.map((p) => [p.item, p.x, p.y])).toEqual(seeds.map((s) => [s.item, s.from.x, s.from.y]));
  // people place and move things on the old floor: one on the right part (grass now), one where the whisper room moves to, one that
  // stays, and the owner drags the cooler of the house onto the right part
  const right = await add(a, 500, 200);
  const whisper = await add(a, 420, 120);
  const fine = await add(a, 150, 200);
  const cooler = (await decorNow(a)).find((p) => p.item === 'legacy-cooler')!.id;
  await viaSocket(a, { t: 'decor.move', id: cooler, x: 510, y: 120 }, 'none');
  const ids = { right, whisper, fine, cooler };
  // the migration runs (as it does once for the house after a deploy)
  expect(await post(a, `/api/e2e/under/${houseId}/run`)).toBe(204);
  await a.waitForTimeout(800);
  const after = new Map((await decorNow(a)).map((p) => [p.id, p]));
  for (const [i, s] of seeds.entries()) {
    const p = mineOld[i]!;
    if (p.item === 'legacy-cooler') continue;
    expect(after.get(p.id), `${s.item}`).toMatchObject({ x: s.to.x, y: s.to.y });
  }
  for (const id of [ids.right, ids.whisper, ids.cooler]) {
    const p = after.get(id)!;
    expect(underValid(p.x, p.y), `${p.item} at ${p.x},${p.y}`).toBe(true);
  }
  expect(after.get(ids.fine)).toMatchObject({ x: 150, y: 200 });
  // the page shows them all (nothing lost), and does not fail
  await expect(cv).toHaveAttribute('data-legacy', /^\d+$/);
  expect(errors).toEqual([]);
});

test('the compact office has a misty blue backdrop by day and indigo after night lighting', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านสีฟ้า', undefined, 'v2');
  const cv = a.locator('#wc');
  await viaSocket(a, { t: 'room.plan', plan: 'compact-c' }, 'none');
  await expect(cv).toHaveAttribute('data-rooms', '12');
  // At minimum zoom the left edge is outside the building and away from all light sources.
  for (let i = 0; i < 5; i++) await a.getByRole('button', { name: 'ซูมออก' }).click();
  const pixel = () =>
    cv.evaluate((c: HTMLCanvasElement) => Array.from(c.getContext('2d')!.getImageData(4, c.height >> 1, 1, 1).data));
  const toggle = a.getByRole('button', { name: 'สลับกลางวันกลางคืน' });
  if ((await a.locator('html').getAttribute('data-mode')) !== 'day') await toggle.click();
  await expect.poll(pixel).toEqual([158, 187, 207, 255]); // #9EBBCF
  await toggle.click();
  // Compositing a translucent canvas may round a channel by one across browsers.
  await expect.poll(async () => (await pixel()).every((v, i) => Math.abs(v - [43, 48, 80, 255][i]!) <= 1)).toBe(true); // #2B3050
  await toggle.click();
  await expect.poll(pixel).toEqual([158, 187, 207, 255]);
  expect(errors).toEqual([]);
});

test('placing the compact-c plan fuses the house: what stood on the yard, the stairs and the lawn moves onto the floor, and a person left outside is put back inside', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านรวมเป็นก้อนเดียว', undefined, 'v2');
  const cv = a.locator('#wc');
  // furniture on what the plan takes away: the yard, the stairs, the lawn on the left
  const yard = await add(a, 300, 380);
  const stairs = await add(a, 500, 200);
  const lawn = await add(a, 40, 150);
  const fine = await add(a, 150, 200);
  // A walks up through the entrance (x 336..384) into the strip above the back wall (still the whole map: the block will stand there).
  // Left of the block's south door (x 368..400), so the plan puts a wall of its face over her: at the door she would be inside the office.
  // Keep the player's collision radius clear of both jambs, even when the canvas rounds the position.
  await lineUp(a, cv, 350, 358);
  await lineUp(a, cv, 0, 14, 'y');
  await viaSocket(a, { t: 'room.plan', plan: 'compact-c' }, 'none');
  await expect(cv).toHaveAttribute('data-rooms', '12');
  await expect(b.locator('#wc')).toHaveAttribute('data-rooms', '12');
  await a.waitForTimeout(800);
  const after = new Map((await decorNow(a)).map((p) => [p.id, p]));
  for (const id of [yard, stairs, lawn]) {
    const p = after.get(id)!;
    expect(fuseFits({ item: p.item, x: p.x, y: p.y }), `${p.item} at ${p.x},${p.y}`).toBe(true);
  }
  expect(after.get(fine)).toMatchObject({ x: 150, y: 200 });
  // A, who stood in the strip that the block takes (now its south face, a wall), is put on free ground: the engine moves her to the nearest
  // free spot on the floor, in the office, or in the two-tile doorway connecting them.
  await expect
    .poll(async () => {
      const [x, y] = await me(cv);
      const inBuilding =
        x >= FUSED_RECT.x * TILE &&
        x < (FUSED_RECT.x + FUSED_RECT.w) * TILE &&
        y >= FUSED_RECT.y * TILE &&
        y < (FUSED_RECT.y + FUSED_RECT.h) * TILE;
      const zone = (await cv.getAttribute('data-zone')) ?? '';
      const doorway = zone === 'under' && x >= 368 + 5 && x <= 400 - 5 && y >= -TILE && y < FUSED_RECT.y * TILE;
      return inBuilding || doorway || /^rm\d+$/.test(zone);
    })
    .toBe(true);
  // Prove she can actually leave the doorway or office and walk back to the under-house floor.
  await lineUp(a, cv, 378, 386);
  await lineUp(a, cv, 86, 104, 'y');
  await expect(cv).toHaveAttribute('data-zone', 'under');
  expect(errors).toEqual([]);
});
