import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

async function openChat(p: Page) {
  await p.getByRole('button', { name: /^แชท/ }).click();
  await expect(p.locator('.chat').getByLabel('ข้อความ')).toBeVisible();
}
const msg = (p: Page, text: string) => p.locator('.chat ol > li', { hasText: text });

test('a person asks to be reminded of a message, sees it in the bell and follows it back', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเตือนความจำ');
  await openChat(a);
  await openChat(b);
  await a.locator('.chat').getByLabel('ข้อความ').fill('ช่วยดูสไลด์ลูกค้าก่อนบ่ายสาม');
  await a.locator('.chat').getByRole('button', { name: 'ส่ง' }).click();
  const line = msg(b, 'ช่วยดูสไลด์');
  await expect(line).toBeVisible();

  const remind = async () => {
    await line.click({ button: 'right' });
    await b.getByRole('dialog', { name: 'เมนูข้อความ' }).getByRole('button', { name: 'เตือนฉันทีหลัง' }).click();
    return b.getByRole('dialog', { name: 'เตือนฉันทีหลัง' });
  };
  const bell = b.getByRole('button', { name: /^แจ้งเตือน/ });
  const panel = b.locator('.bellpop');

  // one is set and cancelled from the list
  await (await remind()).getByRole('button', { name: /พรุ่งนี้ 09:00/ }).click();
  await bell.click();
  await panel.getByRole('button', { name: 'เตือนไว้' }).click();
  await expect(panel).toContainText('ช่วยดูสไลด์ลูกค้า');
  await panel.getByRole('button', { name: 'ยกเลิก' }).click();
  await expect(panel).toContainText('ยังไม่ได้ตั้งเตือน');
  await bell.click();

  // the page's clock is set back so that "in 20 minutes" is a few seconds from now for the house
  await b.clock.setFixedTime(Date.now() - 20 * 60_000 + 4000);
  const dialog = await remind();
  await dialog.getByRole('button', { name: /อีก 20 นาที/ }).click();
  await b.clock.setFixedTime(Date.now());
  await expect(b.getByText('เตือน: ข้อความจาก', { exact: false }).first()).toBeVisible({ timeout: 20_000 });
  await bell.click();
  await panel.getByRole('button', { name: /เตือน: ข้อความจาก/ }).click();
  await expect(line).toHaveClass(/flash/);
  expect(errors).toEqual([]);
});
