import { expect, test } from '@playwright/test';
import { closePeople, houseTool, settledView, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('decorating: place, drag, flip, light a lamp, let a friend decorate, delete', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านแต่ง');

  // only people who may decorate see the button
  await expect(b.getByRole('button', { name: 'แต่งบ้าน' })).toHaveCount(0);
  await houseTool(a, 'แต่งบ้าน');
  await expect(a.locator('aside.decor')).toBeVisible();

  const search = a.getByLabel('ค้นหาของแต่งบ้าน');
  await search.fill('lamp');
  await expect(a.locator('.decor-tile').first()).toBeVisible();
  await search.fill('โคมไฟ');
  await expect(a.locator('.decor-tile').first()).toBeVisible();

  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');
  await expect(cv).toHaveAttribute('data-decor', '0');
  await expect(cv).toHaveAttribute('data-placing', '0');
  await a.locator('.decor-tile').first().click();
  await expect(a.locator('.decor-hint')).toContainText('คลิกเพื่อวาง · คลิกขวาเพื่อหมุน');
  await expect(cv).toHaveAttribute('data-placing', '1');

  // right-click turns the piece being placed: still placing, nothing placed
  await settledView(cv);
  const box = (await cv.boundingBox())!;
  await a.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.5, { button: 'right' });
  await expect(cv).toHaveAttribute('data-placing', '1');
  await expect(cv).toHaveAttribute('data-decor', '0');
  // turned back, so the piece goes down unturned
  await a.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.5, { button: 'right' });

  // Visit distinct spots rather than cycling through the same ten. A slow paint can lag
  // both the pointer and the camera. Click once the preview is valid, then wait for the acknowledgement.
  let at: [number, number] | null = null;
  for (let i = 0; i < 60 && !at; i++) {
    const x = box.x + box.width * (0.25 + (0.5 * ((i * 7) % 10)) / 10);
    const y = box.y + box.height * (0.3 + (0.4 * ((i * 3 + Math.floor(i / 10)) % 10)) / 10);
    if (!(await cv.evaluate((el, point) => document.elementFromPoint(point.x, point.y) === el, { x, y }))) continue;
    await a.mouse.move(x, y);
    await settledView(cv);
    if ((await cv.getAttribute('data-decor-ghost')) !== 'ok') continue;
    await a.mouse.click(x, y);
    await expect(cv).toHaveAttribute('data-decor', '1');
    at = [x, y];
  }
  expect(at).not.toBeNull();
  await expect(cvB).toHaveAttribute('data-decor', '1');
  // Esc stops placing
  await a.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await a.keyboard.press('Escape');
  await expect(cv).toHaveAttribute('data-placing', '0');

  // drag it to another spot: same count, the friend sees it move
  const first = (await cv.getAttribute('data-decor-first'))!;
  let moved = first;
  let home: [number, number] = at!;
  for (const [dx, dy] of [
    [70, 0],
    [-70, 0],
    [0, 50],
    [0, -50],
    [110, 40],
  ] as const) {
    if (moved !== first) break;
    await a.mouse.move(at![0], at![1]);
    await a.mouse.down();
    await a.mouse.move(at![0] + dx / 2, at![1] + dy / 2, { steps: 4 });
    await a.mouse.move(at![0] + dx, at![1] + dy, { steps: 4 });
    await a.mouse.up();
    await a.waitForTimeout(250);
    moved = (await cv.getAttribute('data-decor-first'))!;
    home = [at![0] + dx, at![1] + dy];
  }
  expect(moved).not.toBe(first);
  await expect(cvB).toHaveAttribute('data-decor-first', moved);
  await expect(cv).toHaveAttribute('data-decor', '1');
  await expect(cvB).toHaveAttribute('data-decor', '1');
  const [mx, my] = [Number(moved.split(',')[0]), Number(moved.split(',')[1])];
  expect([mx, my]).not.toEqual(first.split(',').map(Number));

  // a click selects it: the toolbar floats over it; flip it
  await a.mouse.click(home[0], home[1]);
  await expect(a.locator('.decor-bar')).toBeVisible();
  // a piece drawn facing one way only mirrors, so it has กลับด้าน but no หมุน
  await expect(a.locator('.decor-bar').getByRole('button', { name: 'หมุน' })).toHaveCount(0);
  await expect(cv).toHaveAttribute('data-decor-flips', '0');
  await a.locator('.decor-bar').getByRole('button', { name: 'กลับด้าน' }).click();
  await expect(cv).toHaveAttribute('data-decor-flips', '1');
  await expect(cvB).toHaveAttribute('data-decor-flips', '1');

  // finish decorating; anyone can switch the lamp on and the friend sees its glow
  await a.getByRole('button', { name: 'เสร็จ' }).click();
  await expect(a.locator('aside.decor')).toHaveCount(0);
  await expect(cv).toHaveAttribute('data-lamps-on', '0');
  // the camera glides back to the player after decorating: click where the lamp is now, once it has settled
  const lampAt = async () => {
    const m = /:(-?\d+),(-?\d+)/.exec((await cv.getAttribute('data-decor-screen')) ?? '');
    return m ? `${m[1]},${m[2]}` : '';
  };
  const settled = async () => {
    let spot = '';
    for (let i = 0; i < 20; i++) {
      const now = await lampAt();
      if (now && now === spot) break;
      spot = now;
      await a.waitForTimeout(150);
    }
    return spot.split(',').map(Number) as [number, number];
  };
  const [lx, ly] = await settled();
  await a.mouse.click(lx!, ly!);
  await expect(cvB).toHaveAttribute('data-lamps-on', '1');
  await expect(cv).toHaveAttribute('data-lamps-on', '1');

  // the owner lets the friend decorate, then takes it back
  await a.locator('.person-btn', { hasText: 'แพรว' }).click();
  await a.getByRole('button', { name: 'บทบาท', exact: true }).click();
  await a.getByRole('button', { name: 'เพิ่มบทบาทให้ แพรว' }).click();
  await a.getByRole('menuitem', { name: 'ช่างตกแต่ง' }).click();
  // a decorating role brings แต่งบ้าน (only that tool, so no จัดการ menu)
  await houseTool(b, 'แต่งบ้าน');
  await expect(b.locator('aside.decor')).toBeVisible();
  await a.getByRole('button', { name: 'ถอดบทบาท ช่างตกแต่ง' }).click();
  await expect(b.locator('aside.decor')).toHaveCount(0);
  await expect(b.getByRole('button', { name: 'จัดการ ▾' })).toHaveCount(0);
  await expect(b.getByRole('button', { name: 'แต่งบ้าน' })).toHaveCount(0);

  // the owner deletes the piece at once
  await a.getByRole('button', { name: 'ปิด', exact: true }).click();
  await houseTool(a, 'แต่งบ้าน');
  await expect(a.locator('aside.decor')).toBeVisible();
  const [px, py] = await settled();
  await a.mouse.click(px, py);
  await expect(a.locator('.decor-bar')).toBeVisible();
  await a.locator('.decor-bar').getByRole('button', { name: 'ลบ', exact: true }).click();
  // no confirm step: it goes at once and an undo bar follows
  await expect(a.getByRole('button', { name: 'เลิกทำ' })).toBeVisible();
  await expect(cvB).toHaveAttribute('data-decor', '0');
  await expect(cv).toHaveAttribute('data-decor', '0');

  await a.getByRole('button', { name: 'เสร็จ' }).click();
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

test('new catalog pieces: search by synonym, sit on a new chair, sleep on a new bed', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านของใหม่');
  await houseTool(a, 'แต่งบ้าน');
  const search = a.getByLabel('ค้นหาของแต่งบ้าน');
  const cv = a.locator('#wc');

  // the catalog is long, so the grid draws a page of tiles and more as it scrolls
  await expect(a.locator('.decor-tile').first()).toBeVisible();
  const total = Number(await a.locator('.decor-grid').getAttribute('data-total'));
  expect(total).toBeGreaterThan(1000);
  expect(await a.locator('.decor-tile').count()).toBeLessThan(total);
  // a synonym finds the bed (ที่นอน is a search word, not in the name)
  await search.fill('ที่นอน');
  await expect(a.getByRole('button', { name: 'เตียงนอนผ้าห่มเขียว', exact: true })).toBeVisible();
  // categories scroll sideways and filter
  await search.fill('');
  await a.locator('.decor-cats').getByRole('button', { name: 'ห้องนอน' }).click();
  await expect(a.locator('.decor-tile').first()).toBeVisible();
  await a.locator('.decor-cats').getByRole('button', { name: 'ทั้งหมด' }).click();

  const box = (await cv.boundingBox())!;
  /** Pick a piece by its id (search matches ids too) and try floor spots until one is accepted. */
  const place = async (id: string, before: number) => {
    await search.fill(id);
    await a.locator('.decor-tile').first().click();
    await expect(cv).toHaveAttribute('data-placing', '1');
    for (let i = 0; i < 80 && (await cv.getAttribute('data-decor')) !== String(before + 1); i++) {
      const x = box.x + box.width * (0.2 + (0.6 * ((i * 7) % 10)) / 10);
      const y = box.y + box.height * (0.25 + (0.5 * ((i * 3 + Math.floor(i / 10)) % 10)) / 10);
      // keep clear of the house's own furniture and other pieces: a taller one in front would take the later double click
      const others = `${(await cv.getAttribute('data-legacy-screen')) ?? ''};${(await cv.getAttribute('data-decor-screen')) ?? ''}`;
      const near = [...others.matchAll(/:(-?\d+),(-?\d+)/g)].some((m) => Math.hypot(+m[1]! - x, +m[2]! - y) < 90);
      if (near) continue;
      await a.mouse.move(x, y);
      await a.mouse.click(x, y);
      await a.waitForTimeout(120);
    }
    await expect(cv).toHaveAttribute('data-decor', String(before + 1));
    await a.keyboard.press('Escape');
    await expect(cv).toHaveAttribute('data-placing', '0');
  };
  await place('chair-side-red', 0);
  await place('bed-green', 1);
  await a.getByRole('button', { name: 'เสร็จ' }).click();
  await expect(a.locator('aside.decor')).toHaveCount(0);

  // where each piece is on screen, once the camera has settled. The camera glides a share per frame, so a slow painter (WebKit
  // on CI) can show the same spot for a while and then move on: wait for the engine's own "arrived" flag, not for two equal reads.
  const spot = async (item: string) => {
    // two frames first: the flag is written by the frame that moves the camera, which comes after the one that showed the sit
    await a.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await expect(cv).toHaveAttribute('data-cam-settled', '1');
    const m = new RegExp(`${item}:(-?\\d+),(-?\\d+)`).exec((await cv.getAttribute('data-decor-screen')) ?? '');
    expect(m, `${item} on screen`).not.toBeNull();
    return [Number(m![1]), Number(m![2])] as [number, number];
  };
  await expect(cv).toHaveAttribute('data-sitting', '0');
  const [cx, cy] = await spot('chair-side-red');
  await a.mouse.dblclick(cx, cy);
  await expect(cv).toHaveAttribute('data-sitting', '1');
  const [bx, by] = await spot('bed-green');
  await a.mouse.dblclick(bx, by);
  await expect(a.getByText('งีบหลับ')).toBeVisible();
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});
