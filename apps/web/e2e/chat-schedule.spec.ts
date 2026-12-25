import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

async function openChat(p: Page) {
  await p.getByRole('button', { name: /^แชท/ }).click();
  await expect(p.locator('.chat').getByLabel('ข้อความ')).toBeVisible();
}

test('send later: pick a time from the ▾ menu, see the yellow bar, edit it, cancel it; nobody else sees it', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านตั้งเวลา');
  await openChat(a);
  await openChat(b);
  const box = a.locator('.chat').getByLabel('ข้อความ', { exact: true });
  // nothing to schedule while the box is empty
  await expect(a.getByRole('button', { name: 'ตั้งเวลาโพสต์' })).toBeDisabled();
  await box.fill('เจอกันพรุ่งนี้นะ');
  await a.getByRole('button', { name: 'ตั้งเวลาโพสต์' }).click();
  const pop = a.getByRole('dialog', { name: 'ตั้งเวลาโพสต์' });
  await expect(pop.getByRole('button', { name: 'ส่งตอนนี้' })).toBeVisible();
  await expect(pop.getByRole('button', { name: 'จันทร์ 09:00' })).toBeVisible();
  await pop.getByRole('button', { name: 'พรุ่งนี้ 09:00' }).click();
  // the text left the box and waits in a yellow bar
  await expect(box).toHaveValue('');
  const bar = a.locator('.schedbar');
  await expect(bar).toContainText('รอส่ง พรุ่งนี้ 09:00');
  await expect(bar).toContainText('เจอกันพรุ่งนี้นะ');
  // B sees neither the message nor the bar
  await expect(b.locator('.chat ol > li', { hasText: 'เจอกันพรุ่งนี้นะ' })).toHaveCount(0);
  await expect(b.locator('.schedbar')).toHaveCount(0);
  // edit the words
  await bar.getByRole('button', { name: 'แก้' }).click();
  await a.getByLabel('แก้ข้อความที่ตั้งเวลาไว้').fill('เจอกันวันมะรืนนะ');
  await a.locator('.schedbar').getByRole('button', { name: 'บันทึก' }).click();
  await expect(a.locator('.schedbar')).toContainText('เจอกันวันมะรืนนะ');
  // a reload keeps it (the server holds it), cancel removes it
  await a.reload();
  await openChat(a);
  await expect(a.locator('.schedbar')).toContainText('เจอกันวันมะรืนนะ');
  await a.locator('.schedbar').getByRole('button', { name: 'ยกเลิก' }).click();
  await expect(a.locator('.schedbar')).toHaveCount(0);
  // "send now" from the menu still posts at once
  await a.locator('.chat').getByLabel('ข้อความ', { exact: true }).fill('ส่งเลย');
  await a.getByRole('button', { name: 'ตั้งเวลาโพสต์' }).click();
  await a.getByRole('dialog', { name: 'ตั้งเวลาโพสต์' }).getByRole('button', { name: 'ส่งตอนนี้' }).click();
  await expect(b.locator('.chat ol > li', { hasText: 'ส่งเลย' })).toBeVisible();
  expect(errors).toEqual([]);
});
