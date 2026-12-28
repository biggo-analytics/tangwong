import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('do not disturb: B turns it on, A sees it and cannot ring B, B turns it off and A can', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านห้ามรบกวน');
  await expect(b.locator('.dndbar')).toHaveCount(0);

  // B picks it in the status menu
  await b.getByRole('button', { name: /^สถานะ:/ }).click();
  await b.locator('.statuspop').getByRole('switch', { name: 'ห้ามรบกวน' }).click();
  await expect(b.locator('.dndbar')).toContainText('ห้ามรบกวน · เหลือ');

  // A's card for B says so and the ring and talk buttons are off; a ring is refused if it is sent anyway
  await a.locator('.person-btn', { hasText: 'แพรว' }).click();
  await expect(a.locator('.pp-dnd')).toContainText('ห้ามรบกวนอยู่ ถึง');
  await expect(a.getByRole('button', { name: 'เรียก', exact: true })).toBeDisabled();
  await expect(a.getByRole('button', { name: 'คุยกับคนนี้' }).first()).toBeDisabled();
  await expect(b.locator('.pokebar')).toHaveCount(0);

  // B turns it off from the bar: A's card goes back to normal
  await b.locator('.dndbar').getByRole('button', { name: 'ปิด' }).click();
  await expect(b.locator('.dndbar')).toHaveCount(0);
  await expect(a.locator('.pp-dnd')).toHaveCount(0);
  await a.getByRole('button', { name: 'เรียก', exact: true }).click();
  await expect(b.locator('.pokebar')).toContainText('ต้น เรียกคุณ');
  expect(errors).toEqual([]);
});
