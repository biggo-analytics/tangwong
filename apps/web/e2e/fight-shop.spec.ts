import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

async function statusRow(p: Page, name: string) {
  await p.getByRole('button', { name: /^สถานะ:/ }).click();
  await p.locator('.statuspop').getByRole('switch', { name }).click();
  await p.keyboard.press('Escape');
}

test('fight shop: buy with B, switch slots, hit with the bat, guard cuts the loss', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านร้านค้า');
  await statusRow(a, 'เปิดโหมดต่อสู้');
  await statusRow(b, 'เปิดโหมดต่อสู้');
  const slots = a.locator('.fight-slots');
  await expect(slots).toBeVisible();

  // B (the key) opens the shop at the button's price; the bat goes in a slot and is held at once
  await a.keyboard.press('b');
  await expect(a.locator('.fshop')).toBeVisible();
  await expect(a.getByText('ร้านค้าในบ้านลด 20%')).toBeVisible();
  await a.getByRole('button', { name: /^ซื้อ 300 ชิป/ }).click();
  await expect(slots.getByRole('button', { name: /ไม้เบสบอล เหลือ 25/ })).toBeVisible();
  await expect(a.getByRole('button', { name: 'เต็มแล้ว', exact: true })).toBeDisabled();
  await a.keyboard.press('Escape');
  await expect(a.locator('.fshop')).toHaveCount(0);

  // 1 is bare hands, 2 is the bat: the hit button follows what is held
  await a.keyboard.press('1');
  await expect(a.locator('.fight-hit')).toContainText('ต่อย');
  await a.keyboard.press('2');
  await expect(a.locator('.fight-hit')).toContainText('หวด');

  // both stand on one spot, so B is in reach: a bat takes 15
  await a.keyboard.press('f');
  await expect(b.locator('#wc')).toHaveAttribute('data-fight', /me:85,up/);
  await expect(slots.getByRole('button', { name: /ไม้เบสบอล เหลือ 24/ })).toBeVisible();

  // B guards: the next hit takes only 20% of the bat's blow (3 of 15), and A cannot hit while guarding
  await b.keyboard.down('g');
  await expect(b.locator('.fight-guard')).toHaveAttribute('aria-pressed', 'true');
  await a.waitForTimeout(900);
  await a.keyboard.press('f');
  await expect(b.locator('#wc')).toHaveAttribute('data-fight', /me:82,up/);
  await b.keyboard.up('g');
  await expect(b.locator('.fight-guard')).toHaveAttribute('aria-pressed', 'false');

  // the shop button in the corner opens the same shop
  await a.getByRole('button', { name: 'ร้านค้า' }).first().click();
  await expect(a.locator('.fshop')).toBeVisible();
  await a.keyboard.press('Escape');
  expect(errors).toEqual([]);
});
