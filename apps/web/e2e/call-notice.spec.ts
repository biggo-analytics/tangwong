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

test('calling someone who is away rings them when they open the house, and a cancelled one waits as missed', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors);
  const house = b.url();
  await b.goto('about:blank');
  await expect(a.locator('.person-btn', { hasText: 'แพรว' })).toHaveCount(0);

  const callFromMembers = async () => {
    await a.locator('.rail-btn', { hasText: 'สมาชิก' }).first().click();
    await a.getByRole('button', { name: 'โทรหา แพรว' }).click();
  };
  await callFromMembers();
  const calling = a.locator('.callercard');
  await expect(calling).toContainText('กำลังเรียก แพรว');
  await b.goto(house);
  await expect(b.locator('.callcard')).toContainText('ต้น ชวนคุยส่วนตัว');
  await b.getByRole('button', { name: 'ไม่สะดวก' }).click();
  await expect(calling).toContainText('แพรว ยังไม่สะดวกคุยตอนนี้');
  await calling.getByRole('button', { name: 'ปิด', exact: true }).click();

  await b.goto('about:blank');
  await expect(a.locator('.person-btn', { hasText: 'แพรว' })).toHaveCount(0);
  await callFromMembers();
  await calling.getByRole('button', { name: 'ยกเลิก' }).click();
  await expect(calling).toHaveCount(0);
  await b.goto(house);
  await expect(b.locator('.missedcall')).toContainText('ต้น โทรหาคุณ เมื่อ');
  expect(errors).toEqual([]);
});
