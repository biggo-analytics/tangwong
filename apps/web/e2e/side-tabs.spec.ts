import { expect, test } from '@playwright/test';
import { closePeople, gamesTab, roomsTab, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('the side panel has two tabs in the rail: rooms first, game tables with their room and a count, remembered per device', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านแท็บข้าง');
  const rail = a.getByRole('navigation', { name: 'เมนูบ้าน', exact: true });
  const roomsBtn = rail.getByRole('button', { name: 'ห้อง', exact: true });
  const gamesBtn = rail.getByRole('button', { name: /^วงเกม/ });

  // the first visit opens the rooms tab: rooms and people, no game tables
  await expect(roomsBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(gamesBtn).toHaveAttribute('aria-pressed', 'false');
  await expect(a.locator('.side-scroll article.wong')).toHaveCount(0);
  await expect(a.getByRole('button', { name: 'เข้าวง', exact: true })).toHaveCount(0);

  // the games tab lists the house's tables, each with the room it is in, and the way to open a new one
  await gamesBtn.click();
  await expect(gamesBtn).toHaveAttribute('aria-pressed', 'true');
  const pok = a.locator('.side-scroll article.wong', { hasText: 'ป๊อกเด้ง' });
  await expect(pok).toContainText('วงป๊อกเด้ง');
  await expect(pok).toContainText(' · ');
  await expect(a.locator('.side-scroll').getByRole('button', { name: 'ตั้งวงใหม่' })).toBeVisible();
  // nobody sits yet: no count on the button
  await expect(gamesBtn).toHaveAccessibleName('วงเกม');

  // a friend sits at the table: the count shows 1 and the table lists who sits
  await gamesTab(b);
  await b.locator('article.wong', { hasText: 'ป๊อกเด้ง' }).getByRole('button', { name: 'เข้าวง' }).click();
  await b.getByRole('button', { name: /นั่งลงเล่น/ }).click();
  await expect(gamesBtn).toHaveAccessibleName('วงเกม 1 วงมีคนเล่น');
  await expect(gamesBtn.locator('.nbadge')).toHaveText('1');
  await expect(pok).toContainText('แพรว');

  // the new-table button opens the same window as the dock's ตั้งวง
  await a.locator('.side-scroll').getByRole('button', { name: 'ตั้งวงใหม่' }).click();
  await expect(a.getByRole('dialog', { name: 'เกม' })).toBeVisible();
  await a.keyboard.press('Escape');

  // the choice is kept: a reload opens the games tab again; back to rooms is kept too
  await a.reload();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await expect(gamesBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(a.locator('.side-scroll article.wong', { hasText: 'ป๊อกเด้ง' })).toBeVisible();
  await roomsBtn.click();
  await a.reload();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await expect(roomsBtn).toHaveAttribute('aria-pressed', 'true');
  await roomsTab(a);
  await expect(a.locator('.side-scroll article.wong')).toHaveCount(0);
  expect(errors).toEqual([]);
});
