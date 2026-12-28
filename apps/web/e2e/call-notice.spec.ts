import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('a call can be silenced without declining, and one that was hung up offers to call back', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors);
  await a.locator('.person-btn', { hasText: 'แพรว' }).click();
  await a.getByRole('button', { name: 'คุยกับคนนี้' }).click();
  const card = b.locator('.callcard').filter({ hasText: 'ต้น ชวนคุยส่วนตัว' });
  await expect(card).toBeVisible();
  await expect(b.locator('body')).toHaveAttribute('data-ringing', '1');
  await card.getByRole('button', { name: 'ปิดเสียงเรียก' }).click();
  await expect(b.locator('body')).not.toHaveAttribute('data-ringing', '1');
  await expect(card.getByRole('button', { name: 'รับ', exact: true })).toBeVisible();

  await a.locator('.talkbar').getByRole('button', { name: 'ยกเลิก' }).click();
  await expect(card).toHaveCount(0);
  const missed = b.locator('.missedcall');
  await expect(missed).toContainText('ต้น โทรหาคุณ เมื่อ');
  await missed.getByRole('button', { name: 'โทรกลับ' }).click();
  await expect(missed).toHaveCount(0);
  await expect(a.locator('.callcard')).toContainText('แพรว ชวนคุยส่วนตัว');
  expect(errors).toEqual([]);
});
