import { devices, expect, test } from '@playwright/test';
import { closePeople, houseTool, onboard, person, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('the owner makes a role, gives it to a friend who can then decorate live, and takes it back', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านบทบาท');
  const dialogA = a.getByRole('dialog', { name: 'สมาชิกในบ้าน' });
  const dialogB = b.getByRole('dialog', { name: 'สมาชิกในบ้าน' });

  // a member without the assign permission sees no roles tab and no way to give a role
  await b.getByRole('button', { name: 'สมาชิก' }).click();
  await expect(dialogB.getByRole('tab')).toHaveCount(0);
  await expect(dialogB.getByRole('button', { name: /^เพิ่มบทบาทให้/ })).toHaveCount(0);
  await b.keyboard.press('Escape');
  await expect(b.getByRole('button', { name: 'แต่งบ้าน' })).toHaveCount(0);

  // the owner makes a role that only decorates
  await a.getByRole('button', { name: 'สมาชิก' }).click();
  await dialogA.getByRole('tab', { name: 'บทบาท' }).click();
  await dialogA.getByRole('button', { name: '+ บทบาทใหม่' }).click();
  await dialogA.getByLabel('ชื่อบทบาท').fill('เจ้ามือ');
  await dialogA.getByRole('checkbox', { name: 'แต่งบ้าน' }).check();
  await expect(dialogA.getByText('เปิด 1 จาก 13')).toBeVisible();
  await dialogA.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(dialogA.getByRole('button', { name: 'เจ้ามือ', exact: true })).toBeVisible();

  // the table view shows the same data, and a column heading goes to that role
  await dialogA.getByRole('tab', { name: 'ตารางรวม' }).click();
  await expect(dialogA.getByRole('checkbox', { name: 'เจ้ามือ: แต่งบ้าน' })).toBeChecked();
  await expect(dialogA.getByRole('checkbox', { name: 'เจ้ามือ: จัดวงเกม' })).not.toBeChecked();
  await dialogA.getByRole('button', { name: 'เจ้ามือ', exact: true }).click();
  await expect(dialogA.getByLabel('ชื่อบทบาท')).toHaveValue('เจ้ามือ');

  // give it to the friend: they can decorate at once, without reloading
  await dialogA.getByRole('tab', { name: 'สมาชิก' }).click();
  await dialogA.getByRole('button', { name: 'เพิ่มบทบาทให้ แพรว' }).click();
  await dialogA.getByRole('menuitem', { name: 'เจ้ามือ' }).click();
  await expect(dialogA.locator('.members li', { hasText: 'แพรว' })).toContainText('เจ้ามือ');
  await houseTool(b, 'แต่งบ้าน');
  await expect(b.locator('aside.decor')).toBeVisible();

  // the friend sees their role chip but still no way to give roles
  await b.getByRole('button', { name: 'สมาชิก' }).click();
  await expect(dialogB.locator('.members li', { hasText: 'แพรว' })).toContainText('เจ้ามือ');
  await expect(dialogB.getByRole('button', { name: /^เพิ่มบทบาทให้/ })).toHaveCount(0);
  await expect(dialogB.getByRole('button', { name: /^ถอดบทบาท/ })).toHaveCount(0);
  await b.keyboard.press('Escape');

  // taking it off takes the permission away at once
  await dialogA.getByRole('button', { name: 'ถอดบทบาท เจ้ามือ' }).click();
  await expect(b.locator('aside.decor')).toHaveCount(0);
  await expect(b.getByRole('button', { name: 'แต่งบ้าน' })).toHaveCount(0);

  // deleting a role from the roles tab
  await dialogA.getByRole('tab', { name: 'บทบาท' }).click();
  await dialogA.getByRole('tab', { name: 'ทีละบทบาท' }).click();
  await dialogA.getByRole('button', { name: 'เจ้ามือ', exact: true }).click();
  await dialogA.getByRole('button', { name: 'ลบบทบาทนี้' }).click();
  await dialogA.getByRole('button', { name: 'ยืนยันลบ' }).click();
  await expect(dialogA.getByRole('button', { name: 'เจ้ามือ', exact: true })).toHaveCount(0);
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

test('the roles tab fits a phone: a sheet from the bottom, the editor scrolls and its footer stays', async ({
  browser,
}) => {
  const errors: string[] = [];
  const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: 'th-TH' });
  const p = await person(ctx, errors);
  await p.goto('/');
  await onboard(p, 'ต้น');
  await p.getByLabel('ชื่อบ้าน').fill('บ้านบทบาทมือถือ');
  await p.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await p.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await p.getByRole('button', { name: /เมนูบ้าน/ }).click();
  await expect(p.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await p.locator('nav[aria-label="เมนูบ้าน (มือถือ)"]').getByRole('button', { name: 'สมาชิก' }).click();
  const dialog = p.getByRole('dialog', { name: 'สมาชิกในบ้าน' });
  await dialog.getByRole('tab', { name: 'บทบาท' }).click();
  await dialog.getByRole('button', { name: '+ บทบาทใหม่' }).click();
  await dialog.getByLabel('ชื่อบทบาท').fill('ช่วยงาน');
  const vp = p.viewportSize()!;
  const box = (await dialog.boundingBox())!;
  expect(box.width).toBeLessThanOrEqual(vp.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height + 1);
  // sheet: sits on the bottom edge
  expect(box.y + box.height).toBeGreaterThan(vp.height - 4);
  const save = dialog.getByRole('button', { name: 'บันทึก', exact: true });
  await expect(save).toBeVisible();
  const sb = (await save.boundingBox())!;
  expect(sb.x + sb.width).toBeLessThanOrEqual(vp.width + 1);
  await dialog.getByRole('checkbox', { name: 'เห็นห้องแชทลับทุกห้อง' }).scrollIntoViewIfNeeded();
  await expect(save).toBeVisible();
  await dialog.getByRole('tab', { name: 'ตารางรวม' }).click();
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});
