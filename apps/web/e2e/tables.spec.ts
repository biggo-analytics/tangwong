import { devices, expect, test } from '@playwright/test';
import { closePeople, gamesTab, houseTool, onboard, person, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('the owner opens a second table with its own stakes, changes it while a friend watches, then closes it', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านจัดวง');

  // only the owner (and moderators) see the table manager
  await expect(b.getByRole('button', { name: 'จัดวง' })).toHaveCount(0);
  await houseTool(a, 'จัดวง');
  const manager = a.getByRole('dialog', { name: 'จัดวงในบ้าน' });
  await expect(manager.locator('.tlist li')).toHaveCount(3); // pok deng, dummy and the XO lawn's table
  await manager.getByRole('button', { name: 'เพิ่มวงป๊อกเด้ง' }).click();
  const editor = a.getByRole('dialog', { name: 'เปิดวงป๊อกเด้งใหม่' });
  await editor.getByLabel('ชื่อวง').fill('วงเซียน');
  await editor.getByRole('button', { name: /^เล็ก/ }).click();
  await editor.getByRole('button', { name: 'เพิ่มที่นั่ง' }).click();
  await expect(editor.getByRole('group', { name: 'ที่นั่ง' })).toContainText('7 ที่');
  // a limit that cannot work is explained and cannot be saved
  await editor.getByRole('button', { name: /^กำหนดเอง/ }).click();
  await editor.getByLabel('ลงสูงสุดต่อตา').fill('900');
  await expect(editor.getByRole('alert')).toHaveText('ลงสูงสุดต้องไม่เกินชิปที่ใช้นั่ง');
  await expect(editor.getByRole('button', { name: 'เปิดวง' })).toBeDisabled();
  await editor.getByLabel('ลงสูงสุดต่อตา').fill('100');
  await editor.getByRole('button', { name: 'เปิดวง' }).click();
  await expect(manager.locator('.tlist li')).toHaveCount(4);
  await expect(manager.locator('.tlist li', { hasText: 'วงเซียน' })).toContainText('ลง 5–100 · นั่ง 500 ชิป');
  await a.keyboard.press('Escape');

  // the friend sees the new table at once, and picks it at the mat
  const gallery = await gamesTab(b);
  const card = gallery.locator('article.wong', { hasText: 'วงเซียน' });
  await expect(card).toContainText('ลง 5–100 · นั่ง 500 ชิป');
  await expect(card).toContainText('0/7');
  await b.keyboard.press('Escape');
  await expect(gallery).toBeHidden();
  await b.getByRole('button', { name: 'ตั้งวง', exact: true }).click();
  await b
    .getByRole('dialog', { name: 'เกม' })
    .getByRole('button', { name: /^เล่นป๊อกเด้ง/ })
    .click();
  const picker = b.getByRole('dialog', { name: 'เลือกวงป๊อกเด้ง' });
  await picker.getByRole('button', { name: 'เข้าวงเซียน' }).click();
  const table = b.getByRole('region', { name: 'วงป๊อกเด้ง' });
  await expect(table.getByRole('heading', { name: 'วงเซียน' })).toBeVisible();
  await expect(table.locator('.t-title p')).toContainText('ลง 5–100');
  await table.getByRole('button', { name: /นั่งลงเล่น \(ใช้ 500 ชิป\)/ }).click();
  // members read the rules but cannot change them
  await table.getByRole('button', { name: 'กติกาวง' }).click();
  const sheet = b.getByRole('dialog', { name: 'กติกาวงนี้' });
  await expect(sheet.locator('dl')).toContainText('5–100 ชิป');
  await expect(sheet.getByRole('button', { name: 'บันทึก' })).toHaveCount(0);
  await b.keyboard.press('Escape');

  // the owner raises the stakes; the friend at the table is told and the new limits show
  await houseTool(a, 'จัดวง');
  await manager.getByRole('button', { name: 'แก้กติกา วงเซียน' }).click();
  const edit = a.getByRole('dialog', { name: 'แก้วงเซียน' });
  await edit.getByRole('button', { name: /^กลาง/ }).click();
  await edit.getByRole('button', { name: 'บันทึก' }).click();
  await expect(manager.locator('.tlist li', { hasText: 'วงเซียน' })).toContainText('ลง 10–500');
  await expect(b.getByText(/กติกาวงเปลี่ยนแล้ว: ลงต่อตา 10–500 ชิป/)).toBeVisible();
  await expect(table.locator('.t-title p')).toContainText('ลง 10–500');

  // closing the table sends the friend back to the house with their chips
  await manager.locator('.tlist li', { hasText: 'วงเซียน' }).getByRole('button', { name: 'ปิดวง' }).click();
  await manager.getByRole('button', { name: 'ยืนยัน (คืนชิป)' }).click();
  await expect(manager.locator('.tlist li')).toHaveCount(3);
  await expect(b.getByText('ปิดวงแล้ว คืนชิปบนโต๊ะเข้ากระเป๋าแล้ว')).toBeVisible();
  await expect(table).toHaveCount(0);
  await expect(b.locator('.chip-pill')).toContainText('1,000');
  await gamesTab(b);
  await expect(card).toHaveCount(0);
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

test('the table editor fits a phone screen', async ({ browser }) => {
  const errors: string[] = [];
  const ctx = await browser.newContext({
    ...devices[browser.browserType().name() === 'webkit' ? 'iPhone 15' : 'Pixel 7'],
    locale: 'th-TH',
  });
  const p = await person(ctx, errors);
  await p.goto('/');
  await onboard(p, 'ต้น');
  await p.getByLabel('ชื่อบ้าน').fill('บ้านจัดวงมือถือ');
  await p.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await p.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(p.getByText('เชื่อมต่อแล้ว')).toBeAttached();
  await p.getByRole('button', { name: /เมนูบ้าน/ }).click();
  await houseTool(p, 'จัดวง');
  await p.getByRole('button', { name: 'เพิ่มวงดัมมี่' }).click();
  const editor = p.getByRole('dialog', { name: 'เปิดวงดัมมี่ใหม่' });
  await editor.getByRole('button', { name: '1,000 แต้ม' }).click();
  await editor.getByText('โบนัสและค่าปรับ (แต้ม)').click();
  const fits = await editor.evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
  expect(fits).toBe(true);
  await editor.getByRole('button', { name: 'เปิดวง' }).click();
  await expect(p.getByRole('dialog', { name: 'จัดวงในบ้าน' }).locator('.tlist li')).toHaveCount(4);
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});
