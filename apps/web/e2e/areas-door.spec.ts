import { expect, type Page, test } from '@playwright/test';
import { closePeople, houseTool, onboard, person, settledView, walk } from './helpers';

test.afterEach(closePeople);

const KEY = { s: 'ArrowDown', w: 'ArrowLeft', e: 'ArrowRight', n: 'ArrowUp' } as const;
const BACK = { s: 'ArrowUp', w: 'ArrowRight', e: 'ArrowLeft' } as const;

async function areas(page: Page) {
  await page.getByRole('button', { name: /^พื้นที่ของบ้าน/ }).click();
  return page.getByRole('dialog', { name: 'พื้นที่ของบ้าน' });
}

// a real new house (map v3, a ready-made plan on bare land): rooms stand along the edges a door wants
for (const plan of ['compact-c', 'farmhouse'])
  test(`the area door can be walked through both ways on every side of the ${plan} house`, async ({ browser }) => {
    const errors: string[] = [];
    const a = await person(await browser.newContext(), errors, 'v2', true);
    await a.goto('/');
    await onboard(a, 'ต้น');
    await a.getByLabel('ชื่อบ้าน').fill('บ้านประตู');
    await a.getByRole('button', { name: 'ต่อไป', exact: true }).click();
    await a.locator(`[data-starter="${plan}"]`).click();
    await a.getByRole('button', { name: 'สร้างบ้าน', exact: true }).click();
    await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
    const map = a.locator('#wc');

    for (const [side, label] of [
      ['s', 'ด้านล่าง'],
      ['w', 'ด้านซ้าย'],
      ['e', 'ด้านขวา'],
    ] as const) {
      const list = await areas(a);
      await list.getByRole('button', { name: 'เพิ่มพื้นที่ใหม่' }).click();
      const form = a.getByRole('dialog', { name: 'เพิ่มพื้นที่ใหม่' });
      await form.getByRole('button', { name: 'ประตูอยู่ด้านไหนของบ้าน' }).click();
      await form.getByRole('menuitemradio', { name: label }).click();
      await form.getByRole('button', { name: 'สร้างพื้นที่' }).click();
      await list.getByRole('button', { name: 'ไป', exact: true }).click();
      await expect(map).toHaveAttribute('data-area', /[1-9]/);
      // one arrives just inside the area's door: back through it, then through the house's door again
      await walk(a, map, BACK[side], () => false, 1500);
      await expect(map).toHaveAttribute('data-area', '0');
      await walk(a, map, KEY[side], () => false, 1500);
      await expect(map).toHaveAttribute('data-area', /[1-9]/);

      await (await areas(a)).getByRole('button', { name: 'ลบสวนผัก' }).click();
      await a.getByRole('button', { name: 'ลบสวนผัก', exact: true }).last().click();
      await expect(map).toHaveAttribute('data-area', '0');
      await a.keyboard.press('Escape');
    }
    expect(errors).toEqual([]);
  });

test('the owner furnishes an area with the same decorate panel as the house', async ({ browser }) => {
  const errors: string[] = [];
  const a = await person(await browser.newContext(), errors);
  await a.goto('/');
  await onboard(a, 'ต้น');
  await a.getByLabel('ชื่อบ้าน').fill('บ้านแต่งสวน');
  await a.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await a.getByRole('button', { name: 'สร้างบ้าน', exact: true }).click();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  const map = a.locator('#wc');
  const list = await areas(a);
  await list.getByRole('button', { name: 'เพิ่มพื้นที่ใหม่' }).click();
  await a.getByRole('button', { name: 'สร้างพื้นที่' }).click();
  await list.getByRole('button', { name: 'ไป', exact: true }).click();
  await expect(map).toHaveAttribute('data-area', '1');
  // the vegetable garden arrives planted
  await expect.poll(async () => Number(await map.getAttribute('data-decor'))).toBeGreaterThan(60);
  const before = Number(await map.getAttribute('data-decor'));

  await houseTool(a, 'แต่งบ้าน');
  await expect(a.locator('aside.decor')).toBeVisible();
  await a.getByLabel('ค้นหาของแต่งบ้าน').fill('โคมไฟ');
  await a.locator('.decor-tile').first().click();
  await expect(map).toHaveAttribute('data-placing', '1');
  await settledView(map);
  const box = (await map.boundingBox())!;
  await a.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.6);
  await expect(map).toHaveAttribute('data-decor', String(before + 1));
  expect(errors).toEqual([]);
});

test('the vegetable garden has soil that is planted, watered and picked', async ({ browser }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const a = await person(await browser.newContext(), errors);
  await a.goto('/');
  await onboard(a, 'ต้น');
  await a.getByLabel('ชื่อบ้าน').fill('บ้านปลูกผัก');
  await a.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await a.getByRole('button', { name: 'สร้างบ้าน', exact: true }).click();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  const map = a.locator('#wc');
  const list = await areas(a);
  await list.getByRole('button', { name: 'เพิ่มพื้นที่ใหม่' }).click();
  await a.getByRole('button', { name: 'สร้างพื้นที่' }).click();
  await list.getByRole('button', { name: 'ไป', exact: true }).click();
  await expect(map).toHaveAttribute('data-area', '1');
  await expect.poll(async () => Number(await map.getAttribute('data-decor'))).toBeGreaterThan(60);

  // from the door at the top: west to the bare bed, then down to it
  await walk(a, map, 'ArrowLeft', (x) => x < 150);
  await walk(a, map, 'ArrowDown', (_x, y) => y > 176, 8000);
  const near = () => map.getAttribute('data-near-use');
  await expect.poll(near).toBe('ขุดดินและปลูกผัก');
  // let the walk end: a step taken while digging stops the digging
  await a.waitForTimeout(500);
  await a.keyboard.press('KeyE');
  await expect.poll(near, { timeout: 15_000 }).toBe('รดน้ำ');
  await a.screenshot({ path: '/private/tmp/claude-502/s/647840719139/scratchpad/shots/p1.png' });
  await a.keyboard.press('KeyE');
  await expect.poll(near, { timeout: 15_000 }).toMatch(/^ผักกำลังโต/);
  await expect.poll(near, { timeout: 60_000 }).toBe('รดน้ำ');
  await a.screenshot({ path: '/private/tmp/claude-502/s/647840719139/scratchpad/shots/p2.png' });
  await a.keyboard.press('KeyE');
  await expect.poll(near, { timeout: 15_000 }).toMatch(/^ผักกำลังโต/);
  await expect.poll(near, { timeout: 60_000 }).toBe('เก็บผัก');
  await a.screenshot({ path: '/private/tmp/claude-502/s/647840719139/scratchpad/shots/p3.png' });
  await a.keyboard.press('KeyE');
  await expect.poll(near, { timeout: 15_000 }).toBe('ขุดดินและปลูกผัก');
  expect(errors).toEqual([]);
});
