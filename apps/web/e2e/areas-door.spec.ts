import { type Browser, type BrowserContextOptions, expect, test } from '@playwright/test';
import {
  addArea,
  closePeople,
  houseTool,
  onboard,
  openAreas,
  person,
  placeDecorOnce,
  settledView,
  walk,
} from './helpers';

test.afterEach(closePeople);

const KEY = { s: 'ArrowDown', w: 'ArrowLeft', e: 'ArrowRight' } as const;
const BACK = { s: 'ArrowUp', w: 'ArrowRight', e: 'ArrowLeft' } as const;

/** One person in a new house; `plan` = a real new house (map v3, a ready-made plan on bare land). */
async function alone(browser: Browser, errors: string[], name: string, plan?: string, options?: BrowserContextOptions) {
  const a = await (plan
    ? person(await browser.newContext(options), errors, 'v2', true)
    : person(await browser.newContext(options), errors));
  await a.goto('/');
  await onboard(a, 'ต้น');
  await a.getByLabel('ชื่อบ้าน').fill(name);
  await a.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  if (plan) await a.locator(`[data-starter="${plan}"]`).click();
  await a.getByRole('button', { name: 'สร้างบ้าน', exact: true }).click();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  return { a, map: a.locator('#wc') };
}

// rooms stand along the edges a door wants
for (const plan of ['compact-c', 'farmhouse'])
  test(`the area door can be walked through both ways on every side of the ${plan} house`, async ({ browser }) => {
    const errors: string[] = [];
    const { a, map } = await alone(browser, errors, 'บ้านประตู', plan);
    for (const [side, label] of [
      ['s', 'ด้านล่าง'],
      ['w', 'ด้านซ้าย'],
      ['e', 'ด้านขวา'],
    ] as const) {
      const list = await addArea(a, 'สวนผัก', label);
      await list.getByRole('button', { name: 'ไป', exact: true }).click();
      await expect(map).toHaveAttribute('data-area', /[1-9]/);
      // one arrives just inside the area's door: back through it, then through the house's door again
      await walk(a, map, BACK[side], () => false, 1500);
      await expect(map).toHaveAttribute('data-area', '0');
      await walk(a, map, KEY[side], () => false, 1500);
      await expect(map).toHaveAttribute('data-area', /[1-9]/);

      // deleting it while I am there brings me home
      await (await openAreas(a)).getByRole('button', { name: 'ลบสวนผัก' }).click();
      await a.getByRole('dialog', { name: 'ลบสวนผักไหม' }).getByRole('button', { name: 'ลบสวนผัก' }).click();
      await expect(map).toHaveAttribute('data-area', '0');
      await a.keyboard.press('Escape');
    }
    expect(errors).toEqual([]);
  });

test('the owner furnishes an area with the same decorate panel as the house', async ({ browser }) => {
  const errors: string[] = [];
  const { a, map } = await alone(browser, errors, 'บ้านแต่งสวน');
  const pieces = async () => Number(await map.getAttribute('data-decor'));
  const home = await pieces();
  const list = await addArea(a, 'ลานเล่น');
  await list.getByRole('button', { name: 'ไป', exact: true }).click();
  await expect(map).toHaveAttribute('data-area', '1');
  // two benches and two parasols stand there from the start
  await expect(map).toHaveAttribute('data-decor', '4');

  await houseTool(a, 'แต่งพื้นที่นี้');
  await expect(a.locator('aside.decor')).toBeVisible();
  await a.getByLabel('ค้นหาของแต่งบ้าน').fill('โคมไฟ');
  await a.locator('.decor-tile').first().click();
  const [x, y] = await placeDecorOnce(a, { before: 4 });
  // away at once with the Del key, and back with the bar that follows
  await a.keyboard.press('Escape');
  await expect(map).toHaveAttribute('data-placing', '0');
  await settledView(map);
  await a.mouse.click(x, y);
  await expect(a.locator('.decor-bar')).toBeVisible();
  await a.keyboard.press('Delete');
  await expect(map).toHaveAttribute('data-decor', '4');
  await a.locator('[data-decor-undo]').getByRole('button', { name: 'เลิกทำ' }).click();
  await expect(map).toHaveAttribute('data-decor', '5');
  await a.getByRole('button', { name: 'เสร็จ' }).click();

  // the furniture of the house is another list
  await (await openAreas(a)).getByRole('button', { name: 'กลับบ้าน' }).click();
  await expect(map).toHaveAttribute('data-area', '0');
  await expect(map).toHaveAttribute('data-decor', String(home));
  expect(errors).toEqual([]);
});

test('the vegetable garden has soil that is planted, watered and picked', async ({ browser }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { a, map } = await alone(browser, errors, 'บ้านปลูกผัก');
  const list = await addArea(a, 'สวนผัก');
  await list.getByRole('button', { name: 'ไป', exact: true }).click();
  await expect(map).toHaveAttribute('data-area', '1');
  // it arrives planted
  await expect.poll(async () => Number(await map.getAttribute('data-decor'))).toBeGreaterThan(60);

  // from the door at the top: west to the bare bed, then down to it
  await walk(a, map, 'ArrowLeft', (x) => x < 150);
  await walk(a, map, 'ArrowDown', (_x, y) => y > 176, 8000);
  const near = () => map.getAttribute('data-near-use');
  const work = async (pose: string) => {
    await a.keyboard.press('KeyE');
    await expect(map).toHaveAttribute('data-pose', pose);
  };
  await expect.poll(near).toBe('ขุดดินและปลูกผัก');
  // a step taken while digging stops the digging: let the walk end first
  await settledView(map);
  await work('dig');
  await expect.poll(near, { timeout: 15_000 }).toBe('รดน้ำ');
  await work('water');
  await expect.poll(near, { timeout: 15_000 }).toMatch(/^ผักกำลังโต/);
  await expect.poll(near, { timeout: 60_000 }).toBe('รดน้ำ');
  await work('water');
  await expect.poll(near, { timeout: 15_000 }).toMatch(/^ผักกำลังโต/);
  await expect.poll(near, { timeout: 60_000 }).toBe('เก็บผัก');
  await work('harvest');
  await expect.poll(near, { timeout: 15_000 }).toBe('ขุดดินและปลูกผัก');
  expect(errors).toEqual([]);
});

test('on a slow line the picture of an area shows its ground first, and its pieces when they come', async ({
  browser,
}) => {
  // (WebKit cannot hold back a request that goes through the service worker)
  const { a } = await alone(browser, [], 'บ้านเน็ตช้า', undefined, { serviceWorkers: 'block' });
  let come = () => {};
  const line = new Promise<void>((ok) => {
    come = ok;
  });
  await a.route(/\/assets\/farm-props-[\w-]+\.png/, async (r) => {
    await line;
    await r.continue();
  });
  await (await openAreas(a)).getByRole('button', { name: 'เพิ่มพื้นที่ใหม่' }).click();
  const picture = a.getByRole('dialog', { name: 'เพิ่มพื้นที่ใหม่' }).locator('.ar-pic canvas').first();
  await expect(picture).toHaveClass('on');
  const look = () => picture.evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const bare = await look();
  come();
  await expect.poll(look).not.toBe(bare);
});
