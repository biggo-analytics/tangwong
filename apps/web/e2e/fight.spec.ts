import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

async function statusRow(p: Page, name: string) {
  await p.getByRole('button', { name: /^สถานะ:/ }).click();
  await p.locator('.statuspop').getByRole('switch', { name }).click();
  await p.keyboard.press('Escape');
}

test('fight mode: both switch on, A hits B with F, do not disturb pauses it and the owner turns it off', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านต่อสู้');
  const punch = (p: Page) => p.locator('.fight-hit');
  await expect(punch(a)).toHaveCount(0);

  // only A has it on: a button for A, nobody to hit
  await statusRow(a, 'เปิดโหมดต่อสู้');
  await expect(punch(a)).toBeVisible();
  // a full bar stays down until a blow is given or taken
  await expect(a.locator('#wc')).toHaveAttribute('data-fight', '');
  await expect(punch(b)).toHaveCount(0);

  // B too: both arrived on the same spot, so B is within reach
  await statusRow(b, 'เปิดโหมดต่อสู้');
  await expect(a.locator('#wc')).toHaveAttribute('data-fight', '');
  await a.keyboard.press('f');
  await expect(b.locator('#wc')).toHaveAttribute('data-fight', /me:95,up/);
  await expect(a.locator('#wc')).toHaveAttribute('data-fight', /\d+:95,up/);

  // on a phone-sized screen B hits back with the floating button
  await b.setViewportSize({ width: 390, height: 780 });
  await punch(b).click();
  await expect(a.locator('#wc')).toHaveAttribute('data-fight', /me:95,up/);

  // do not disturb pauses it both ways: B's button goes, and A's swing lands on nobody
  await b.setViewportSize({ width: 1280, height: 720 });
  await statusRow(b, 'ห้ามรบกวน');
  await expect(punch(b)).toHaveCount(0);
  await a.waitForTimeout(600);
  await a.keyboard.press('f');
  await a.waitForTimeout(600);
  await expect(b.locator('#wc')).toHaveAttribute('data-fight', /me:95,up/);

  await b.keyboard.press('b');
  await expect(b.locator('.fshop')).toBeVisible();
  // the owner turns fighting off for the house: the button and the bars go for everyone
  await a.getByRole('button', { name: 'สมาชิก' }).click();
  await a.getByRole('tab', { name: 'ตั้งค่าบ้าน' }).click();
  await a.getByRole('switch', { name: 'ให้ตีกันเล่นในบ้านนี้' }).click();
  await expect(a.getByRole('switch', { name: 'ห้องประชุม' })).toBeDisabled();
  await expect(punch(a)).toHaveCount(0);
  await expect(a.locator('#wc')).toHaveAttribute('data-fight', '');
  await expect(b.locator('#wc')).toHaveAttribute('data-fight', '');
  await expect(b.locator('.fshop')).toHaveCount(0);
  await b.keyboard.press('b');
  await expect(b.locator('.fshop')).toHaveCount(0);
  expect(errors).toEqual([]);
});
