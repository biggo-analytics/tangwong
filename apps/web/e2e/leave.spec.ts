import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** A weekday far enough ahead for the advance rule, as yyyy-mm-dd. */
function monday(weeks = 2) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + weeks * 7);
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

async function openLeave(p: Page) {
  await p.getByRole('button', { name: 'อื่น ๆ' }).first().click();
  await p.getByRole('button', { name: /ฟอร์มและคำขอ/ }).click();
  await expect(p.locator('.lv')).toBeVisible();
}

test('the owner turns the leave form on, a member asks, the owner approves and the member sees it', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านลา');
  await openLeave(a);
  await a.getByRole('tab', { name: 'กฎวันลา' }).click();
  await a.getByRole('checkbox', { name: 'เปิดใช้ฟอร์มลาในบ้านนี้' }).check();
  await a.getByRole('button', { name: 'บันทึกกฎวันลา' }).click();
  await a.getByRole('tab', { name: 'ขอลา' }).click();
  await expect(a.getByText('วันลาที่เหลือปี')).toBeVisible();
  await a.keyboard.press('Escape');

  // the member now has the row; the form is for ordinary days
  await openLeave(b);
  const day = monday();
  await b.locator('.lvin[type=date]').first().fill(day);
  await b.getByLabel('เหตุผล').fill('ไปงานแต่ง');
  await expect(b.getByText(/นับเป็น 1 วัน/)).toBeVisible();
  await b.getByRole('button', { name: 'ส่งคำขอ' }).click();
  await expect(b.locator('.lvcard', { hasText: 'รออนุมัติ' })).toBeVisible();

  // nobody leads a team, so the owner decides; the reason is there for them
  await a.getByRole('button', { name: 'อื่น ๆ' }).first().click();
  await a.getByRole('button', { name: /ฟอร์มและคำขอ/ }).click();
  await a.getByRole('tab', { name: /รออนุมัติ/ }).click();
  await expect(a.locator('.lvcard', { hasText: 'ไปงานแต่ง' })).toBeVisible();
  await a.getByRole('button', { name: 'อนุมัติ', exact: true }).click();
  await expect(b.locator('.lvcard.ok')).toBeVisible();
  expect(errors).toEqual([]);
});
