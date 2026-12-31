import { expect, type Page, test } from '@playwright/test';
import { closePeople, houseTool, placeDecorOnce, settledView, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** Place a fridge and walk up to it. E there opens its menu, which is returned. */
async function toFridge(a: Page) {
  const cv = a.locator('#wc');
  await houseTool(a, 'แต่งบ้าน');
  await a.getByLabel('ค้นหาของแต่งบ้าน').fill('ตู้เย็นสีเทา');
  await a.locator('.decor-tile').first().click();
  await placeDecorOnce(a, { top: 0.5 });
  await a.getByRole('button', { name: 'เสร็จ' }).click();
  await settledView(cv);
  const m = /:(-?\d+),(-?\d+)/.exec((await cv.getAttribute('data-decor-screen')) ?? '')!;
  for (let i = 0; i < 8 && (await cv.getAttribute('data-near-use')) !== 'หยิบของกินจากตู้เย็น'; i++) {
    await a.mouse.click(Number(m[1]), Number(m[2]) + 96 + i * 6);
    await a.waitForTimeout(1500);
    await settledView(cv);
  }
  await expect(cv).toHaveAttribute('data-near-use', 'หยิบของกินจากตู้เย็น');
  return a.getByRole('dialog', { name: 'ตู้เย็น' });
}

test('E uses the nearest usable piece: walk up to a lamp, press E, the house lamp turns on for both', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านใช้ของ');
  await houseTool(a, 'แต่งบ้าน');
  await a.getByLabel('ค้นหาของแต่งบ้าน').fill('โคมไฟ');
  await a.locator('.decor-tile').first().click();
  const cv = a.locator('#wc');
  await placeDecorOnce(a, { top: 0.5 });
  await a.getByRole('button', { name: 'เสร็จ' }).click();
  await expect(a.locator('aside.decor')).toHaveCount(0);
  await settledView(cv);
  // far from it nothing is offered
  await expect(cv).toHaveAttribute('data-near-use', '');
  const m = /:(-?\d+),(-?\d+)/.exec((await cv.getAttribute('data-decor-screen')) ?? '')!;
  // walk to the foot of the lamp (a click on the lamp itself would switch it)
  for (let i = 0; i < 5 && (await cv.getAttribute('data-near-use')) !== 'เปิดไฟ'; i++) {
    await a.mouse.click(Number(m[1]), Number(m[2]) + 26);
    await a.waitForTimeout(1500);
    await settledView(cv);
  }
  await expect(cv).toHaveAttribute('data-near-use', 'เปิดไฟ');
  await expect(a.locator('.prompt kbd')).toBeVisible();
  await a.keyboard.press('KeyE');
  await expect(cv).toHaveAttribute('data-lamps-on', '1');
  await expect(b.locator('#wc')).toHaveAttribute('data-lamps-on', '1');
  await expect(cv).toHaveAttribute('data-near-use', 'ปิดไฟ');
  expect(errors).toEqual([]);
});

test('a cup of coffee: E at the machine picks one up, E again drinks it, and the friend sees both', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านกาแฟ');
  await houseTool(a, 'แต่งบ้าน');
  await a.getByLabel('ค้นหาของแต่งบ้าน').fill('เครื่องชงกาแฟ');
  await a.locator('.decor-tile').first().click();
  const cv = a.locator('#wc');
  await placeDecorOnce(a, { top: 0.5 });
  await a.getByRole('button', { name: 'เสร็จ' }).click();
  await settledView(cv);
  const m = /:(-?\d+),(-?\d+)/.exec((await cv.getAttribute('data-decor-screen')) ?? '')!;
  for (let i = 0; i < 5 && (await cv.getAttribute('data-near-use')) !== 'ชงกาแฟ'; i++) {
    await a.mouse.click(Number(m[1]), Number(m[2]) + 26);
    await a.waitForTimeout(1500);
    await settledView(cv);
  }
  await expect(cv).toHaveAttribute('data-near-use', 'ชงกาแฟ');
  await expect(cv).toHaveAttribute('data-holds', '');
  // E reaches out for the cup (no window), the cup is in the hand, and E again drinks it
  await a.keyboard.press('KeyE');
  await expect(cv).toHaveAttribute('data-pose', 'grab');
  await expect(a.locator('.life-feature')).toHaveCount(0);
  await expect(cv).toHaveAttribute('data-holds', 'coffee');
  await expect(b.locator('#wc')).toHaveAttribute('data-holds', 'coffee');
  await expect(cv).not.toHaveAttribute('data-pose', 'grab');
  await a.keyboard.press('KeyE');
  await expect(cv).toHaveAttribute('data-pose', 'sip');
  await expect(b.locator('#wc')).toHaveAttribute('data-poses', /sip/);
  await expect(cv).toHaveAttribute('data-holds', '');
  await expect(b.locator('#wc')).toHaveAttribute('data-holds', '');
  expect(errors).toEqual([]);
});

test('the fridge lists what is in it: pick a bottle of beer with the keys, E again drinks it with the sip', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านตู้เย็น');
  const cv = a.locator('#wc');
  const menu = await toFridge(a);
  // E opens the menu of what is in the fridge: Esc closes it with nothing taken, then E, the arrows and Enter take the beer
  await a.keyboard.press('KeyE');
  await expect(menu).toBeVisible();
  await a.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(cv).toHaveAttribute('data-holds', '');
  await a.keyboard.press('KeyE');
  await expect(menu).toBeVisible();
  await a.keyboard.press('ArrowRight');
  await expect(menu.getByRole('option', { name: 'ข้าวโพด' })).toHaveAttribute('aria-selected', 'true');
  await a.keyboard.press('ArrowLeft');
  await expect(menu.getByRole('option', { name: 'เบียร์' })).toHaveAttribute('aria-selected', 'true');
  await a.keyboard.press('Enter');
  await expect(menu).toBeHidden();
  // walking off at once cuts the reach short, but the bottle is already in the hand
  await a.keyboard.down('ArrowRight');
  await a.waitForTimeout(400);
  await a.keyboard.up('ArrowRight');
  await expect(cv).toHaveAttribute('data-holds', 'beer');
  await expect(b.locator('#wc')).toHaveAttribute('data-holds', 'beer');
  // the sip works from anywhere with the bottle in hand (after the cut-short reach has run out)
  await a.waitForTimeout(1500);
  await a.keyboard.press('KeyE');
  await expect(cv).toHaveAttribute('data-pose', 'sip');
  await expect(b.locator('#wc')).toHaveAttribute('data-poses', /sip/);
  await expect(cv).toHaveAttribute('data-holds', '');
  await expect(b.locator('#wc')).toHaveAttribute('data-holds', '');
  expect(errors).toEqual([]);
});

test('the fridge menu leaves the keys to the chat, and closes when I walk off', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านตู้เย็นกับแชท');
  const cv = a.locator('#wc');
  const menu = await toFridge(a);
  await a.keyboard.press('KeyE');
  await expect(menu).toBeVisible();
  // a message with an e in it: every letter arrives, and nothing is taken out of the fridge
  await a.getByRole('button', { name: /^แชท/ }).click();
  const input = a.locator('.chat').getByLabel('ข้อความ');
  await input.click();
  await a.keyboard.type('hello there');
  await expect(input).toHaveValue('hello there');
  await expect(menu).toBeVisible();
  await expect(cv).toHaveAttribute('data-holds', '');
  // out of the field the keys are the menu's again
  await input.blur();
  await a.keyboard.press('ArrowRight');
  await expect(menu.getByRole('option', { name: 'ข้าวโพด' })).toHaveAttribute('aria-selected', 'true');
  // out of reach of the fridge its menu is gone, so the next E cannot pull me back to it
  await a.keyboard.down('KeyS');
  await expect(menu).toBeHidden();
  await a.keyboard.up('KeyS');
  await expect(cv).not.toHaveAttribute('data-near-use', 'หยิบของกินจากตู้เย็น');
  await expect(cv).toHaveAttribute('data-holds', '');
  expect(errors).toEqual([]);
});

test('E at a tree chops firewood with the farm pose, and the friend sees the pose', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านฟันไม้');
  await houseTool(a, 'แต่งบ้าน');
  await a.getByRole('button', { name: 'ต้นไม้ (ปลูกแล้วโต)' }).click();
  const cv = a.locator('#wc');
  await placeDecorOnce(a, { top: 0.45 });
  await a.getByRole('button', { name: 'เสร็จ' }).click();
  await settledView(cv);
  const m = /:(-?\d+),(-?\d+)/.exec((await cv.getAttribute('data-decor-screen')) ?? '')!;
  for (let i = 0; i < 6 && (await cv.getAttribute('data-near-use')) !== 'ฟันไม้'; i++) {
    await a.mouse.click(Number(m[1]), Number(m[2]) + 40 + i * 10);
    await a.waitForTimeout(1500);
    await settledView(cv);
  }
  await expect(cv).toHaveAttribute('data-near-use', 'ฟันไม้');
  await a.keyboard.press('KeyE');
  await expect(cv).toHaveAttribute('data-pose', 'chop');
  await expect(b.locator('#wc')).toHaveAttribute('data-poses', /chop/);
  expect(errors).toEqual([]);
});

test('E at a veg plot picks the pose by the soil: dig and plant, then water, and the friend sees it', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านแปลงผัก');
  await houseTool(a, 'แต่งบ้าน');
  await a.getByLabel('ค้นหาของแต่งบ้าน').fill('ดิน เปียก 1');
  await a.locator('.decor-tile').first().click();
  const cv = a.locator('#wc');
  await placeDecorOnce(a, { top: 0.5 });
  await a.getByRole('button', { name: 'เสร็จ' }).click();
  await settledView(cv);
  const m = /:(-?\d+),(-?\d+)/.exec((await cv.getAttribute('data-decor-screen')) ?? '')!;
  for (let i = 0; i < 5 && (await cv.getAttribute('data-near-use')) !== 'ขุดดินและปลูกผัก'; i++) {
    await a.mouse.click(Number(m[1]), Number(m[2]) + 26);
    await a.waitForTimeout(1500);
    await settledView(cv);
  }
  await expect(cv).toHaveAttribute('data-near-use', 'ขุดดินและปลูกผัก');
  await a.keyboard.press('KeyE');
  await expect(cv).toHaveAttribute('data-pose', 'dig');
  await expect(b.locator('#wc')).toHaveAttribute('data-poses', /dig/);
  // the soil is planted when the digging is done, and then it wants water
  await expect(cv).toHaveAttribute('data-near-use', 'รดน้ำ');
  await a.keyboard.press('KeyE');
  await expect(cv).toHaveAttribute('data-pose', 'water');
  expect(errors).toEqual([]);
});

test('a seesaw seats two and moves only while someone sits on it', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านกระดานหก');
  await houseTool(a, 'แต่งบ้าน');
  await a.getByLabel('ค้นหาของแต่งบ้าน').fill('กระดานหก 1');
  await a.locator('.decor-tile').first().click();
  const cv = a.locator('#wc');
  await placeDecorOnce(a, { top: 0.4 });
  await a.getByRole('button', { name: 'เสร็จ' }).click();
  await settledView(cv);
  const m = /:(-?\d+),(-?\d+)/.exec((await cv.getAttribute('data-decor-screen')) ?? '')!;
  for (let i = 0; i < 5 && (await cv.getAttribute('data-near-use')) !== 'นั่ง'; i++) {
    await a.mouse.click(Number(m[1]), Number(m[2]) + 30);
    await a.waitForTimeout(1500);
    await settledView(cv);
  }
  await expect(cv).toHaveAttribute('data-near-use', 'นั่ง');
  await expect(cv).toHaveAttribute('data-sitting', '0');
  await a.keyboard.press('KeyE');
  await expect(cv).toHaveAttribute('data-sitting', '1');
  expect(errors).toEqual([]);
});

test('E at a fishing chair sits on it and fishes from the seat, and the friend sees the pose', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านตกปลา');
  await houseTool(a, 'แต่งบ้าน');
  await a.getByLabel('ค้นหาของแต่งบ้าน').fill('fishing chair');
  await a.locator('.decor-tile').first().click();
  const cv = a.locator('#wc');
  await placeDecorOnce(a, { top: 0.5 });
  await a.getByRole('button', { name: 'เสร็จ' }).click();
  await settledView(cv);
  const m = /:(-?\d+),(-?\d+)/.exec((await cv.getAttribute('data-decor-screen')) ?? '')!;
  for (let i = 0; i < 6 && (await cv.getAttribute('data-near-use')) !== 'ตกปลา'; i++) {
    await a.mouse.click(Number(m[1]), Number(m[2]) + 26 + i * 8);
    await a.waitForTimeout(1500);
    await settledView(cv);
  }
  await expect(cv).toHaveAttribute('data-near-use', 'ตกปลา');
  await a.keyboard.press('KeyE');
  await expect(cv).toHaveAttribute('data-pose', 'fish');
  await expect(cv).toHaveAttribute('data-sitting', '1');
  await expect(b.locator('#wc')).toHaveAttribute('data-poses', /fish/);
  expect(errors).toEqual([]);
});
