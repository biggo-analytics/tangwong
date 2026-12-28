import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('the status popover: one status row opens the list, do not disturb is a switch with its own length, focus joins a meeting', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านสถานะยุบ');
  const pop = a.locator('.statuspop');
  const open = async () => {
    await a.getByRole('button', { name: /^สถานะ:/ }).click();
    await expect(pop).toBeVisible();
  };

  // one row with the current status; the list opens on a press and ticks the current one
  await open();
  await expect(pop.locator('.sp-cur')).toContainText('ว่าง');
  await expect(pop.locator('.sp-opt')).toHaveCount(0);
  await pop.locator('.sp-cur').click();
  await expect(pop.locator('.sp-opt')).toHaveCount(6);
  await expect(pop.getByRole('button', { name: 'ว่าง', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await pop.getByRole('button', { name: 'พักกินข้าว' }).click();
  await expect(pop).toHaveCount(0);
  await expect(a.getByRole('button', { name: /^สถานะ: พักกินข้าว/ })).toBeVisible();
  await expect(b.locator('.person-btn', { hasText: 'ต้น' })).toContainText('พักกินข้าว');

  // do not disturb: the switch starts one hour at once and shows how long is left
  await open();
  const sw = pop.getByRole('switch', { name: 'ห้ามรบกวน' });
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await expect(pop.getByText('นานแค่ไหน')).toHaveCount(0);
  await sw.click();
  await expect(a.locator('.dndbar')).toContainText('ห้ามรบกวน · เหลือ');
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await expect(pop).toContainText('เหลือ');

  // change how long: the one chosen is ticked the next time
  await pop.getByRole('button', { name: /นานแค่ไหน/ }).click();
  await expect(pop.locator('.sp-menu').getByRole('button', { name: '1 ชั่วโมง', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await pop.locator('.sp-menu').getByRole('button', { name: '30 นาที', exact: true }).click();
  await expect(a.locator('.dndbar')).toContainText(/เหลือ (30|31) นาที/);
  await open();
  await pop.getByRole('button', { name: /นานแค่ไหน/ }).click();
  await expect(pop.locator('.sp-menu').getByRole('button', { name: '30 นาที', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(pop.locator('.sp-menu').getByRole('button', { name: '1 ชั่วโมง', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );

  // the row closes the list again, then off from the switch
  await pop.getByRole('button', { name: /นานแค่ไหน/ }).click();
  await expect(pop.locator('.sp-menu')).toHaveCount(0);
  await pop.getByRole('switch', { name: 'ห้ามรบกวน' }).click();
  await expect(a.locator('.dndbar')).toHaveCount(0);

  // a meeting outside the house: the focus switch shows only then
  await open();
  await expect(pop.getByRole('switch', { name: /โฟกัสด้วย/ })).toHaveCount(0);
  await pop.locator('.sp-cur').click();
  await pop.getByRole('button', { name: 'ติดประชุม' }).click();
  await open();
  const focus = pop.getByRole('switch', { name: /โฟกัสด้วย/ });
  await expect(focus).toHaveAttribute('aria-checked', 'false');
  await focus.click();
  await expect(focus).toHaveAttribute('aria-checked', 'true');
  await focus.click();
  await expect(focus).toHaveAttribute('aria-checked', 'false');

  // the label field and the two links
  await pop.getByLabel('กำลังทำอะไรอยู่').fill('ทำรายงาน');
  await pop.getByRole('button', { name: 'ตั้ง', exact: true }).click();
  await expect(pop).toHaveCount(0);
  await open();
  await expect(pop.getByLabel('กำลังทำอะไรอยู่')).toHaveValue('ทำรายงาน');
  await pop.getByRole('button', { name: /แต่งตัวละคร/ }).click();
  await expect(pop).toHaveCount(0);
  expect(errors).toEqual([]);
});
