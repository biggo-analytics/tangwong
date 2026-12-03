import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** The chips in the top bar. */
const chips = (p: Page) => p.locator('.chip-pill b');

test('a friend lends chips: the borrower accepts, pays back in two parts after a reminder, and both see their chips move', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านยืมชิป');
  await expect(chips(a)).toHaveText('1,000');
  await expect(chips(b)).toHaveText('1,000');

  // ต้น offers แพรว 300 chips, to pay back within 3 days; nothing moves until she says yes
  await a.getByRole('button', { name: 'ลีก' }).click();
  await a.getByRole('tab', { name: 'ยืมชิป' }).click();
  const form = a.locator('.loan-form');
  await form.getByRole('combobox').selectOption({ label: 'แพรว' });
  await form.getByRole('spinbutton').fill('300');
  await form.getByRole('button', { name: '3 วัน' }).click();
  await form.getByRole('button', { name: 'เสนอให้ยืม' }).click();
  await expect(a.locator('.loan', { hasText: 'รอเขากดรับ' })).toContainText('เสนอให้ แพรว ยืม 300 ชิป');
  await expect(chips(a)).toHaveText('1,000');

  // แพรว hears about it; the league opens on the offer and she accepts
  await expect(b.getByText('ต้น เสนอให้คุณยืม 300 ชิป').first()).toBeVisible();
  await b.getByRole('button', { name: 'ลีก' }).click();
  await expect(b.getByRole('tab', { name: 'ยืมชิป' })).toHaveAttribute('aria-selected', 'true');
  await b.locator('.loan', { hasText: 'ต้น ให้ยืม 300 ชิป' }).getByRole('button', { name: 'รับยืม' }).click();
  await expect(chips(b)).toHaveText('1,300');
  await expect(chips(a)).toHaveText('700');
  const lent = a.locator('.loan', { hasText: 'แพรว ยืม 300' });
  await expect(lent).toContainText('เหลือ 300');

  // she pays back 100 first
  const owe = b.locator('.loan', { hasText: 'ยืม ต้น 300' });
  await expect(owe).toContainText('ครบกำหนด');
  await owe.getByRole('spinbutton').fill('100');
  await owe.getByRole('button', { name: 'คืน', exact: true }).click();
  await expect(chips(b)).toHaveText('1,200');
  await expect(chips(a)).toHaveText('800');
  await expect(owe).toContainText('เหลือ 200');
  await expect(lent).toContainText('เหลือ 200');
  await expect(a.getByText('แพรว คืน 100 ชิป เหลืออีก 200').first()).toBeVisible();

  // ต้น reminds her politely, once a day
  await lent.getByRole('button', { name: 'ทวง' }).click();
  await expect(lent.getByRole('button', { name: 'ทวงแล้ววันนี้' })).toBeDisabled();
  await expect(b.getByText('ต้น ฝากเตือนเรื่อง 200 ชิปที่ยืมไว้').first()).toBeVisible();

  // she pays back the rest; the loan closes for both
  await owe.getByRole('button', { name: 'คืนทั้งหมด' }).click();
  await expect(chips(b)).toHaveText('1,000');
  await expect(chips(a)).toHaveText('1,000');
  await expect(b.locator('.loansp .history')).toContainText('คืนครบแล้ว');
  await expect(a.locator('.loansp .history')).toContainText('คืนครบแล้ว');
  await expect(a.locator('.loan')).toHaveCount(0);

  // the chip history names each move
  await b.getByRole('tab', { name: 'ชิปของฉัน' }).click();
  await expect(b.locator('.bank .history')).toContainText('ยืมชิปเพื่อน');
  await expect(b.locator('.bank .history')).toContainText('คืนชิปที่ยืม');

  // on a phone the dialog fits the screen: the tabs scroll sideways instead of widening it
  await b.setViewportSize({ width: 390, height: 844 });
  await b.getByRole('tab', { name: 'ยืมชิป' }).click();
  await expect(b.locator('.loan-form')).toBeVisible();
  const overflow = await b
    .locator('.modal')
    .evaluate((m) => ({ scroll: m.scrollWidth, width: m.clientWidth, right: m.getBoundingClientRect().right }));
  expect(overflow.scroll).toBeLessThanOrEqual(overflow.width);
  expect(overflow.right).toBeLessThanOrEqual(390);

  expect(errors).toEqual([]);
});
