import { expect, type Page, test } from '@playwright/test';
import { closePeople, pickRoomItem, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** Both sit in the room, the first person starts a standup (no shuffle, so ต้น speaks first) and folds the panel. */
async function foldedStandup(browser: Parameters<typeof twoInHouse>[0], errors: string[]) {
  const { a, b } = await twoInHouse(browser, errors, 'บ้านแถบคิวพูด');
  await pickRoomItem(a.locator('.meetcard'), 'นั่งในห้อง');
  await pickRoomItem(b.locator('.meetcard'), 'นั่งในห้อง');
  const hudA = a.getByRole('region', { name: 'ห้องประชุม (ในห้อง)' });
  const hudB = b.getByRole('region', { name: 'ห้องประชุม (ในห้อง)' });
  await expect(hudA).toContainText('2 คน');
  await hudA.getByLabel('สุ่มลำดับ').uncheck();
  await hudA.getByRole('button', { name: /เริ่ม Daily standup \(2 คน\)/ }).click();
  await expect(hudB.locator('.su-now')).toContainText('ต้น');
  await hudA.getByRole('button', { name: 'พับแผงห้องประชุม' }).click();
  return { a, b, hudA, hudB, strip: hudA.locator('.hud-turn') };
}

const heightOf = (page: Page) =>
  page.locator('.meet-hud').evaluate((el) => Math.round(el.getBoundingClientRect().height));

test('the folded panel keeps the speaker strip, and the next person is one tap away', async ({ browser }) => {
  const errors: string[] = [];
  const { a, hudA, hudB, strip } = await foldedStandup(browser, errors);
  await a.setViewportSize({ width: 390, height: 844 });

  await expect(strip).toContainText('คิวพูดที่ 1/2');
  await expect(strip).toContainText('ต้น (คุณ)');
  await expect(strip.locator('.ht-clock')).toContainText('/1:30');
  await expect(strip.locator('.ht-prog')).toBeAttached();
  await expect(strip).not.toHaveClass(/over/);
  // the strip stays small: it is about 44px, so the folded panel stays well under 170px
  expect(await heightOf(a)).toBeLessThan(170);
  const box = await strip.boundingBox();
  expect(box!.height).toBeLessThan(52);

  // a tap on the strip opens the panel again; folding brings the strip back
  await strip.locator('.ht-main').click();
  await expect(hudA.getByRole('button', { name: 'พับแผงห้องประชุม' })).toBeVisible();
  await expect(strip).toHaveCount(0);
  await hudA.getByRole('button', { name: 'พับแผงห้องประชุม' }).click();
  await expect(strip).toBeVisible();

  // the next-person button does not open the panel; the turn moves on for everyone, and the last speaker gets "จบสแตนด์อัป"
  await strip.getByRole('button', { name: 'คนถัดไป' }).click();
  await expect(hudB.locator('.su-now')).toContainText('แพรว');
  await expect(strip).toContainText('คิวพูดที่ 2/2');
  await expect(strip).toContainText('แพรว');
  await expect(hudA.getByRole('button', { name: 'กางแผงห้องประชุม' })).toBeVisible();
  await expect(strip.getByRole('button', { name: 'จบสแตนด์อัป' })).toBeVisible();

  // the last turn has no “end” in the menu
  await strip.getByRole('button', { name: 'ตัวเลือกเพิ่ม' }).click();
  await expect(hudA.getByRole('menuitem', { name: 'ข้ามแพรวไปก่อน' })).toBeVisible();
  await expect(hudA.getByRole('button', { name: /จบสแตนด์อัปเลย/ })).toHaveCount(0);
  await a.keyboard.press('Escape');
  await expect(hudA.getByRole('menu')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the ⋯ menu skips the speaker, ends the round after a second press, and closes by Escape or a press outside', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b, hudA, hudB, strip } = await foldedStandup(browser, errors);
  const menu = hudA.getByRole('menu');

  // Escape closes only the menu: the panel stays, focus returns to the ⋯ button
  await strip.getByRole('button', { name: 'ตัวเลือกเพิ่ม' }).click();
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'ข้ามต้นไปก่อน' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'จบสแตนด์อัปเลย' })).toBeVisible();
  await a.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(hudA).toBeVisible();
  await expect(strip.getByRole('button', { name: 'ตัวเลือกเพิ่ม' })).toBeFocused();

  // a press outside closes it too
  await strip.getByRole('button', { name: 'ตัวเลือกเพิ่ม' }).click();
  await expect(menu).toBeVisible();
  await hudA.locator('.hud-head .ttl').click();
  await expect(menu).toHaveCount(0);

  // skip the speaker: it moves on to the next person
  await strip.getByRole('button', { name: 'ตัวเลือกเพิ่ม' }).click();
  await menu.getByRole('menuitem', { name: 'ข้ามต้นไปก่อน' }).click();
  await expect(menu).toHaveCount(0);
  await expect(hudB.locator('.su-now')).toContainText('แพรว');
  await expect(strip).toContainText('คิวพูดที่ 2/2');
  expect(errors).toEqual([]);
  void b;
});

test('ending the round from the ⋯ menu needs a second press', async ({ browser }) => {
  const errors: string[] = [];
  const { hudA, hudB, strip } = await foldedStandup(browser, errors);
  await strip.getByRole('button', { name: 'ตัวเลือกเพิ่ม' }).click();
  await hudA.getByRole('button', { name: 'จบสแตนด์อัปเลย' }).click();
  await expect(strip).toBeVisible();
  await hudA.getByRole('button', { name: 'กดอีกครั้งเพื่อจบ' }).click();
  await expect(strip).toHaveCount(0);
  await expect(hudB.locator('.su-now')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('past the turn length the strip turns red', async ({ browser }) => {
  const errors: string[] = [];
  const { a, strip } = await foldedStandup(browser, errors);
  await expect(strip).not.toHaveClass(/over/);
  // jump the clock forward on this page only; the tick runs every second
  await a.evaluate(() => {
    const real = Date.now.bind(Date);
    Date.now = () => real() + 200_000;
  });
  await expect(strip).toHaveClass(/over/);
  expect(await strip.locator('.ht-clock').evaluate((el) => getComputedStyle(el).color)).not.toBe(
    await strip.locator('.ht-who b').evaluate((el) => getComputedStyle(el).color),
  );
  expect(errors).toEqual([]);
});
