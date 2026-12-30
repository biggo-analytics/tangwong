import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';
import { addCards, column, newBoard, openTasks, titles } from './task-helpers';

test.afterEach(closePeople);

const toBoard = async (p: Page, name: string) => {
  await p.locator('.tk-bcard', { hasText: name }).first().click();
  await expect(p.locator('.tk-ttl', { hasText: name })).toBeVisible();
};

test('one card shows on two boards, changes on both, and stays closed to who may not see it', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านการ์ดเงา');
  await openTasks(a);
  await newBoard(a, 'ภาพรวม', 'แพรว');
  await a.getByRole('button', { name: '‹ บอร์ดทั้งหมด' }).click();
  await newBoard(a, 'ทีมเว็บ');
  await addCards(column(a, 'รอทำ'), 'หน้าชำระเงิน');

  // from the card's menu to the other board, and there with one press
  await titles(column(a, 'รอทำ')).first().click();
  const card = a.locator('.tk-card');
  await card.getByRole('button', { name: 'เมนูการ์ด' }).click();
  await a.getByRole('menuitem', { name: 'ทำการ์ดเงาในอีกที่' }).click();
  const make = a.getByRole('dialog', { name: 'ทำการ์ดเงา' });
  await expect(make.getByRole('button', { name: /บอร์ดที่จะแสดง/ })).toContainText('ภาพรวม');
  await make.getByRole('button', { name: 'แสดงการ์ด' }).click();
  await a.locator('.tk-toast').getByRole('button', { name: 'ไปดู' }).click();
  await expect(a.locator('.tk-ttl', { hasText: 'ภาพรวม' })).toBeVisible();
  const todo = column(a, 'รอทำ');
  const mirror = todo.locator('.tk-kc.mirror');
  await expect(titles(todo)).toHaveText(['หน้าชำระเงิน']);
  await expect(mirror.locator('.tk-from')).toContainText('ทีมเว็บ · รอทำ');

  // it says nothing to somebody who is on this board and not on the other one
  await openTasks(b);
  await toBoard(b, 'ภาพรวม');
  const closed = column(b, 'รอทำ').locator('.tk-kc.locked');
  await expect(closed).toHaveText('การ์ดของบอร์ดที่คุณยังไม่ได้เข้า');
  await closed.locator('.tk-open').click();
  await expect(b.locator('.tk-quickbox')).toContainText('ให้คนในบอร์ดนั้นเชิญคุณก่อน');
  await b.keyboard.press('Escape');
  await expect(b.locator('.tk')).not.toContainText('หน้าชำระเงิน');

  // its window is the window of the card, and what is done there is done to the card
  await titles(todo).first().click();
  await expect(card.locator('.tk-via')).toContainText('การ์ดนี้อยู่ที่บอร์ด ทีมเว็บ');
  await a.evaluate(() => {
    navigator.clipboard.writeText = async (text) => void document.body.setAttribute('data-copied', text);
  });
  await card.getByRole('button', { name: 'เมนูการ์ด' }).click();
  await a.getByRole('menuitem', { name: 'แชร์ลิงก์' }).click();
  await expect(a.locator('body')).toHaveAttribute('data-copied', /\?task=\d+\.\d+$/);
  const link = (await a.locator('body').getAttribute('data-copied'))!;
  await a.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await mirror.hover();
  await a.keyboard.press('KeyX');
  await expect(todo.locator('.tk-kc.mirror.isdone .tk-from')).toContainText('ทีมเว็บ · เสร็จแล้ว');
  await a.keyboard.press('KeyZ');
  await expect(mirror.locator('.tk-from')).toContainText('ทีมเว็บ · รอทำ');
  await expect(a.locator('.tk-kc.isdone')).toHaveCount(0);

  // the link of a card, given as the name of a new one, shows that card
  const doing = column(a, 'กำลังทำ');
  await doing.getByRole('button', { name: '+ เพิ่มการ์ด' }).click();
  const box = doing.getByLabel('ชื่อการ์ด', { exact: true });
  await box.fill(link);
  await doing.getByRole('button', { name: 'เพิ่มการ์ดเงา' }).click();
  await expect(titles(doing)).toHaveText(['หน้าชำระเงิน']);
  await box.press('Escape');

  // taken off this board and put back; the card has not moved
  await doing.locator('.tk-kc.mirror').hover();
  await a.keyboard.press('KeyC');
  await expect(titles(doing)).toHaveCount(0);
  await a.locator('.tk-toast').getByRole('button', { name: 'เลิกทำ' }).click();
  await expect(titles(doing)).toHaveText(['หน้าชำระเงิน']);
  await a.getByRole('button', { name: '‹ บอร์ดทั้งหมด' }).click();
  await toBoard(a, 'ทีมเว็บ');
  await expect(titles(column(a, 'รอทำ'))).toHaveText(['หน้าชำระเงิน']);
  await expect(a.locator('.tk-kc')).toHaveCount(1);
  expect(errors).toEqual([]);
});
