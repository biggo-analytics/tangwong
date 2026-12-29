import { expect, test } from '@playwright/test';
import { closePeople, openActivity, twoInHouse } from './helpers';

test.afterEach(closePeople);
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test('a choice vote with a picture is created, shows as a chat card and is voted from the card', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านโหวต');
  const modal = await openActivity(a, 'โหวต');
  const pane = modal.locator('.social-pane');
  await pane.getByRole('button', { name: '＋ สร้างใหม่' }).click();
  await pane.getByRole('button', { name: 'ตัวเลือก' }).click();
  await pane.getByLabel('หัวข้อ', { exact: true }).fill('กินข้าวเย็นที่ไหนดี');
  await pane.getByLabel('ชื่อตัวเลือกที่ 1').fill('ส้มตำป้าแดง');
  await pane.getByLabel('ลิงก์ตัวเลือกที่ 1').fill('https://example.com/somtam');
  const picture = pane.getByLabel('รูปตัวเลือกที่ 1');
  // Safari can skip file inputs when full keyboard access is disabled.
  if (browser.browserType().name() === 'webkit') await picture.focus();
  else await a.keyboard.press('Tab');
  await expect(picture).toBeFocused();
  await expect(pane.locator('.vote-file').first()).toHaveCSS('outline-style', 'solid');
  await picture.setInputFiles({ name: 'ร้าน.png', mimeType: 'image/png', buffer: PNG });
  await pane.getByLabel('ชื่อตัวเลือกที่ 2').fill('ชาบู');
  await pane.getByRole('button', { name: 'สร้างโหวต' }).click();
  await expect(pane.getByText('กินข้าวเย็นที่ไหนดี')).toBeVisible();
  await modal.getByRole('button', { name: 'ปิด', exact: true }).click();

  await b.getByRole('button', { name: /^แชท/ }).click();
  const card = b.locator('.chat .vote-card');
  await expect(card.getByText('กินข้าวเย็นที่ไหนดี')).toBeVisible();
  await expect(card.locator('img')).toHaveCount(1);
  await expect(card.getByRole('link', { name: /example\.com/ })).toHaveAttribute('rel', /noopener/);
  await card.getByRole('button', { name: /ชาบู/ }).click();
  await expect(card.getByRole('button', { name: /ชาบู/ })).toHaveAttribute('aria-pressed', 'true');
  // the creator's own card follows live
  await a.getByRole('button', { name: /^แชท/ }).click();
  await expect(a.locator('.chat .vote-card').getByText('1 คนโหวตแล้ว')).toBeVisible();
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

test('a vote switched on for the map shows as a card to everybody, who vote from it; it is folded and leaves when switched off', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านโหวตบนแผนที่');
  const modal = await openActivity(a, 'โหวต');
  const pane = modal.locator('.social-pane');
  await pane.getByRole('button', { name: '＋ สร้างใหม่' }).click();
  await pane.getByRole('button', { name: 'ตัวเลือก' }).click();
  // the picture button is one row: the icon stands beside the word, not on top of it
  await expect
    .poll(async () => (await pane.locator('.vote-file').first().boundingBox())?.height ?? 99)
    .toBeLessThanOrEqual(46);
  await pane.getByLabel('หัวข้อ', { exact: true }).fill('ไปทะเลไหม');
  await pane.getByLabel('ชื่อตัวเลือกที่ 1').fill('ไป');
  await pane.getByLabel('ชื่อตัวเลือกที่ 2').fill('ไม่ไป');
  await pane.getByRole('button', { name: 'สร้างโหวต' }).click();
  await pane.getByRole('button', { name: /ไปทะเลไหม/ }).click();
  await pane.getByRole('switch', { name: 'แสดงบนแผนที่' }).check();
  await modal.getByRole('button', { name: 'ปิด', exact: true }).click();

  // the other person sees the card on the map without opening anything, and votes from it
  const card = b.locator('[data-pmap="card"]');
  await expect(card).toContainText('ไปทะเลไหม');
  await expect(card).toContainText('คุณยังไม่โหวต');
  await card.getByRole('button', { name: /^ไป\s*0$/ }).click();
  await expect(card.getByRole('button', { name: /^✓\s*ไป\s*1$/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(card).not.toContainText('คุณยังไม่โหวต');
  await expect(a.locator('[data-pmap="card"]')).toContainText('1 คนโหวต');

  // folded, it is a pill; opening a popover takes it away so it cannot catch a click, closing brings it back
  await b.getByRole('button', { name: 'ย่อการ์ดโหวต' }).click();
  await expect(b.locator('[data-pmap="mini"]')).toBeVisible();
  await b.getByRole('button', { name: 'แจ้งเตือน', exact: true }).click();
  await expect(b.locator('[data-pmap]')).toHaveCount(0);
  await b.getByRole('button', { name: 'แจ้งเตือน', exact: true }).click();
  await expect(b.locator('[data-pmap="mini"]')).toBeVisible();

  // A map overlay must leave the room and audio controls accessible in simple view.
  const view = b.getByRole('combobox', { name: 'มุมมองบ้าน' });
  await view.selectOption('simple');
  await expect(b.locator('.simple-view')).toBeVisible();
  await expect(b.locator('[data-pmap]')).toHaveCount(0);
  await view.selectOption('map');
  await expect(b.locator('[data-pmap="mini"]')).toBeVisible();

  // switching it off takes the card off everybody's map
  const again = await openActivity(a, 'โหวต');
  await again.getByRole('button', { name: /ไปทะเลไหม/ }).click();
  await again.getByRole('switch', { name: 'แสดงบนแผนที่' }).uncheck();
  await expect(b.locator('[data-pmap]')).toHaveCount(0);
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

test('a vote others may add to: a friend adds an option from the map card, the maker sees and votes for it', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเพิ่มตัวเลือก');
  const modal = await openActivity(a, 'โหวต');
  const pane = modal.locator('.social-pane');
  await pane.getByRole('button', { name: '＋ สร้างใหม่' }).click();
  await pane.getByRole('button', { name: 'ตัวเลือก' }).click();
  await pane.getByLabel('หัวข้อ', { exact: true }).fill('กินอะไรเที่ยงนี้');
  await pane.getByLabel('ชื่อตัวเลือกที่ 1').fill('ข้าวมันไก่');
  // with the switch on, one option is enough
  await pane.getByLabel('ให้คนอื่นเพิ่มตัวเลือกได้').check();
  await pane.getByRole('button', { name: 'ลบตัวเลือกที่ 2' }).click();
  await pane.getByRole('button', { name: 'สร้างโหวต' }).click();
  await pane.getByRole('button', { name: /กินอะไรเที่ยงนี้/ }).click();
  await expect(pane).toContainText('ใครก็เพิ่มตัวเลือกได้');
  await pane.getByRole('switch', { name: 'แสดงบนแผนที่' }).check();
  await modal.getByRole('button', { name: 'ปิด', exact: true }).click();

  // B adds an option from the map card; a repeat is not accepted
  const card = b.locator('[data-pmap="card"]');
  await expect(card).toContainText('กินอะไรเที่ยงนี้');
  const add = card.getByLabel('เพิ่มตัวเลือก', { exact: true });
  await add.fill('  ข้าวมันไก่ ');
  await expect(card).toContainText('มีตัวเลือกนี้แล้ว');
  await expect(card.getByRole('button', { name: 'เพิ่ม', exact: true })).toBeDisabled();
  await add.fill('ก๋วยเตี๋ยวเรือ');
  await card.getByRole('button', { name: 'เพิ่ม', exact: true }).click();
  await expect(card.getByRole('button', { name: /^ก๋วยเตี๋ยวเรือ/ })).toBeVisible();
  await expect(card.getByRole('button', { name: 'ลบตัวเลือก ก๋วยเตี๋ยวเรือ' })).toBeVisible();

  // A sees it, who added it, and votes for it
  const mine = a.locator('[data-pmap="card"]');
  const row = mine.locator('.pmap-opt', { hasText: 'ก๋วยเตี๋ยวเรือ' });
  await expect(row).toBeVisible();
  await expect(mine).toContainText('เพิ่มโดย แพรว');
  await expect(mine).toContainText('ใหม่');
  await row.click();
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  // once somebody voted for it, its adder cannot drop it any more, but the maker still can
  await expect(card.getByRole('button', { name: 'ลบตัวเลือก ก๋วยเตี๋ยวเรือ' })).toHaveCount(0);
  await mine.getByRole('button', { name: 'ลบตัวเลือก ก๋วยเตี๋ยวเรือ' }).click();
  await expect(b.locator('[data-pmap="card"]').getByRole('button', { name: /^ก๋วยเตี๋ยวเรือ/ })).toHaveCount(0);
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});
