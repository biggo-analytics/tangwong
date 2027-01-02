import { expect, test } from '@playwright/test';
import { closePeople, gamesTab, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('the games dialog shows live table details without replacing rooms or reopening on reload', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านแท็บข้าง');
  const rail = a.getByRole('navigation', { name: 'เมนูบ้าน', exact: true });
  const roomsBtn = rail.getByRole('button', { name: 'ห้อง', exact: true });
  const gamesBtn = rail.getByRole('button', { name: /^เล่น/ });

  await expect(roomsBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(gamesBtn).toHaveAttribute('aria-haspopup', 'dialog');
  await expect(gamesBtn).toHaveAttribute('aria-expanded', 'false');
  await expect(a.locator('.side-scroll').getByRole('heading', { name: 'ห้อง', exact: true })).toBeVisible();
  await expect(a.locator('.side-scroll article.wong')).toHaveCount(0);
  await expect(a.getByRole('button', { name: 'เข้าวง', exact: true })).toHaveCount(0);

  const gallery = await gamesTab(a);
  await expect(gamesBtn).toHaveAttribute('aria-expanded', 'true');
  const pok = gallery.locator('[data-room="pok"] article.wong, article.wong[data-room="pok"]');
  await expect(pok).toContainText('วงป๊อกเด้ง');
  await expect(pok.locator('.seats')).toContainText('0/10');
  const create = gallery.getByRole('button', { name: 'ตั้งวงใหม่' });
  await expect(create).toBeVisible();
  // nobody sits yet: no count on the button
  await expect(gamesBtn).toHaveAccessibleName('เล่น');

  // a friend sits at the table: the count shows 1 and the table lists who sits
  const other = await gamesTab(b);
  await expect(other.getByRole('button', { name: 'ตั้งวงใหม่' })).toHaveCount(0);
  const spy = other.locator('article[data-game="spy"]');
  await expect(spy.getByRole('button', { name: /เปิดวง/ })).toHaveCount(0);
  await spy.getByRole('button', { name: 'วิธีเล่น', exact: true }).click();
  const howTo = b.getByRole('dialog', { name: 'วิธีเล่นหาสายลับ' });
  await expect(howTo).toContainText('สายลับ');
  await howTo.getByRole('button', { name: 'ปิด', exact: true }).click();
  await other.locator('article[data-game="pokdeng"]').click({ position: { x: 42, y: 36 } });
  await expect(other).toBeHidden();
  await b.getByRole('button', { name: /นั่งลงเล่น/ }).click();
  await expect(gamesBtn).toHaveAccessibleName('เล่น 1 วงมีคนเล่น');
  await expect(gamesBtn.locator('.nbadge')).toHaveText('1');
  await expect(pok).toContainText('แพรว');
  await expect(pok.locator('.seats')).toContainText('1/10');
  await gallery.getByRole('button', { name: 'มีคนเล่น', exact: true }).click();
  await expect(gallery.locator('.gallery-card')).toHaveCount(1);
  await expect(pok.locator('.gallery-live')).toBeVisible();

  // the new-table button opens the games window in the mode where a card opens another table
  await create.click();
  await expect(gallery).toBeHidden();
  await expect(a.getByRole('dialog', { name: 'ตั้งวงใหม่', exact: true })).toBeVisible();
  await a.keyboard.press('Escape');

  // A saved preference from the former tab layout cannot reopen a dialog on reload.
  await gamesTab(a);
  await a.evaluate(() => localStorage.setItem('tw-sidetab', JSON.stringify('วงเกม')));
  await a.reload();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await expect(gallery).toBeHidden();
  await expect(gamesBtn).toHaveAttribute('aria-expanded', 'false');
  await expect(roomsBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(a.locator('.side-scroll article.wong')).toHaveCount(0);
  expect(errors).toEqual([]);
});
