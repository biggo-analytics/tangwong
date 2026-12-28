import { expect, type Page, test } from '@playwright/test';
import { closePeople, joinMeeting, twoInHouse } from './helpers';

test.afterEach(closePeople);

async function addTask(p: Page, text: string, who = '') {
  await p.getByRole('textbox', { name: /^งานที่ต้องทำ/ }).fill(text);
  await p.getByRole('combobox', { name: 'ใครทำ' }).fill(who);
  await p.getByRole('button', { name: 'เพิ่ม', exact: true }).click();
  await expect(p.getByRole('list', { name: 'งาน', exact: true }).getByText(text)).toBeVisible();
}

test('action items go from the meeting to a board and open there', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านส่งงาน');

  await a.locator('.rail-btn', { hasText: 'งาน' }).first().click();
  await a.getByRole('button', { name: '+ สร้างบอร์ดใหม่' }).click();
  await a.getByLabel('ชื่อบอร์ด').fill('บอร์ดประชุม');
  await a.getByRole('button', { name: 'สร้าง', exact: true }).click();
  await expect(a.locator('.tk-ttl', { hasText: 'บอร์ดประชุม' })).toBeVisible();
  await a.keyboard.press('Escape');

  for (const p of [a, b]) {
    await joinMeeting(p);
    await p.getByRole('tab', { name: /^งาน/ }).click();
  }

  // one item with a wanted-by date picked from the app's calendar
  await a.getByRole('button', { name: 'วันครบกำหนด' }).click();
  await a.getByRole('dialog', { name: 'เลือกวันครบกำหนด' }).getByRole('button', { name: 'เดือนถัดไป' }).click();
  await a.getByRole('dialog', { name: 'เลือกวันครบกำหนด' }).locator('.lvgridc button', { hasText: /^5$/ }).click();
  await addTask(a, 'ส่งรายงาน', 'ต้น');
  await addTask(a, 'นัดลูกค้า', 'คุณเมย์');
  await expect(a.getByRole('list', { name: 'งาน', exact: true })).toContainText('ส่ง 5 ');
  await expect(a.getByRole('heading', { name: /^วันนี้ · / })).toBeVisible();

  // someone on no board is told so
  await b.getByRole('button', { name: 'ส่งทั้งหมดของวันนี้' }).click();
  await expect(b.getByRole('dialog', { name: 'ส่งไปบอร์ด' })).toContainText('คุณยังไม่ได้เป็นสมาชิกบอร์ดไหน');
  await b.keyboard.press('Escape');

  await a.getByRole('button', { name: 'ส่งทั้งหมดของวันนี้' }).click();
  const dialog = a.getByRole('dialog', { name: 'ส่งไปบอร์ด' });
  await expect(dialog).toContainText('คุณเมย์ · ใส่ในรายละเอียด');
  await dialog.getByRole('button', { name: 'คอลัมน์' }).click();
  await dialog.getByRole('option', { name: 'กำลังทำ' }).click();
  await dialog.getByRole('checkbox', { name: 'ส่ง นัดลูกค้า' }).uncheck();
  await expect(dialog.getByRole('button', { name: 'สร้าง 1 การ์ด' })).toBeVisible();
  await dialog.getByRole('checkbox', { name: 'ส่ง นัดลูกค้า' }).check();
  await dialog.getByRole('button', { name: 'สร้าง 2 การ์ด' }).click();

  const links = a.getByRole('button', { name: 'อยู่ในบอร์ด บอร์ดประชุม · กำลังทำ' });
  await expect(links).toHaveCount(2);
  await expect(a.getByRole('button', { name: 'ส่งทั้งหมดของวันนี้' })).toHaveCount(0);
  // the other person is not on the board: sent, but not where
  await expect(b.getByText('ส่งไปบอร์ดแล้ว')).toHaveCount(2);
  await expect(b.getByText('บอร์ดประชุม')).toHaveCount(0);

  // removing a sent item leaves its card
  await a.getByRole('button', { name: 'ลบ นัดลูกค้า' }).click();
  await expect(a.getByText('ลบจากห้องประชุมแล้ว การ์ดในบอร์ดยังอยู่')).toBeVisible();

  await links.first().click();
  await expect(a.locator('.tk')).toContainText('จากห้องประชุม');
  await expect(a.getByRole('region', { name: 'กำลังทำ' }).getByText('นัดลูกค้า')).toBeVisible();
  expect(errors).toEqual([]);
});
