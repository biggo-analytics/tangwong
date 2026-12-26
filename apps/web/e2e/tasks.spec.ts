import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

async function openTasks(p: Page) {
  await p.locator('.rail-btn', { hasText: 'งาน' }).first().click();
  await expect(p.locator('.tk')).toBeVisible();
}

async function newBoard(p: Page, name: string, member?: string) {
  await p.getByRole('button', { name: '+ สร้างบอร์ดใหม่' }).click();
  await p.getByLabel('ชื่อบอร์ด').fill(name);
  if (member) await p.locator('.tk-sheet .tk-pitem', { hasText: member }).first().locator('.tk-pmain').click();
  await p.getByRole('button', { name: 'สร้าง', exact: true }).click();
  await expect(p.locator('.tk-ttl', { hasText: name })).toBeVisible();
}

test('two people share a board: add, assign, move, and a members-only board stays hidden', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านงาน');
  await openTasks(a);
  await newBoard(a, 'บอร์ดทดสอบ', 'แพรว');
  // the board starts with four lists
  await expect(a.locator('section.tk-col')).toHaveCount(4);

  // the other person sees the board in the list and opens it
  await openTasks(b);
  await b.locator('.tk-bcard', { hasText: 'บอร์ดทดสอบ' }).click();
  await expect(b.locator('section.tk-col')).toHaveCount(4);

  // a card added by one shows up for the other
  const todoA = a.getByRole('region', { name: 'รอทำ' });
  await todoA.getByRole('button', { name: '+ เพิ่มการ์ด' }).click();
  await todoA.getByLabel('ชื่อการ์ด').fill('ทาสีกล่อง');
  await todoA.getByLabel('ชื่อการ์ด').press('Enter');
  await expect(b.getByRole('region', { name: 'รอทำ' }).getByText('ทาสีกล่อง')).toBeVisible();

  // assigning the other person tells them in the bell
  await todoA.getByRole('button', { name: 'ทาสีกล่อง' }).click();
  await a.getByRole('button', { name: 'คนรับผิดชอบ', exact: true }).click();
  await a.locator('.tk-pop .tk-pitem', { hasText: 'แพรว' }).locator('.tk-pmain').click();
  await expect(b.getByRole('region', { name: 'รอทำ' }).locator('.tk-av')).toHaveCount(1);
  const badge = b.locator('.bell').locator('xpath=..').locator('.nbadge');
  await expect(badge).toHaveText('1');
  await b.keyboard.press('Escape');
  await b.getByRole('button', { name: 'แจ้งเตือน', exact: true }).click();
  await expect(b.locator('.bellpop')).toContainText('มอบหมายงานให้คุณ');
  await b.keyboard.press('Escape');
  await openTasks(b);

  // moving it to another list shows there too
  await a.keyboard.press('Escape');
  await a.getByRole('button', { name: 'ย้าย / ลำดับ' }).click();
  await a.locator('.tk-sheet label.tk-field', { hasText: 'คอลัมน์' }).locator('select').selectOption({ label: 'กำลังทำ' });
  await a.getByRole('button', { name: 'ย้าย', exact: true }).click();
  await expect(b.getByRole('region', { name: 'กำลังทำ' }).getByText('ทาสีกล่อง')).toBeVisible();
  await expect(b.getByRole('region', { name: 'รอทำ' }).getByText('ทาสีกล่อง')).toHaveCount(0);

  // a members-only board is not in the other person's list
  await a.getByRole('button', { name: 'ปิดการ์ด' }).click();
  await a.getByRole('button', { name: '‹ บอร์ดทั้งหมด' }).click();
  await newBoard(a, 'บอร์ดลับ');
  await b.getByRole('button', { name: '‹ บอร์ดทั้งหมด' }).click();
  await expect(b.locator('.tk-bcard', { hasText: 'บอร์ดทดสอบ' })).toBeVisible();
  await expect(b.locator('.tk-bcard', { hasText: 'บอร์ดลับ' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

// a tiny generated picture (not game art): a 2x2 red PNG
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR4nGP8z8Dwn4EIwDiqEAB4EAIAm0VyIwAAAABJRU5ErkJggg==',
  'base64',
);

test('a card takes a file, a picture cover and a picture in a comment', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านไฟล์');
  await openTasks(a);
  await newBoard(a, 'บอร์ดไฟล์');
  const todo = a.getByRole('region', { name: 'รอทำ' });
  await todo.getByRole('button', { name: '+ เพิ่มการ์ด' }).click();
  await todo.getByLabel('ชื่อการ์ด').fill('ใบสั่งงาน');
  await todo.getByLabel('ชื่อการ์ด').press('Enter');
  await todo.getByRole('button', { name: 'ใบสั่งงาน' }).click();
  const card = a.locator('.tk-card');

  // a text file as an attachment
  await card.getByRole('button', { name: 'แนบ', exact: true }).click();
  await a
    .getByTestId('tk-upload')
    .first()
    .setInputFiles({ name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(card.locator('.tk-att', { hasText: 'note.txt' })).toBeVisible();

  // a picture as the cover: it is kept as an attachment too and drawn on the card face
  await card.getByRole('button', { name: 'ปก', exact: true }).click();
  await a.getByTestId('tk-upload').first().setInputFiles({ name: 'red.png', mimeType: 'image/png', buffer: PNG });
  await expect(card.locator('.tk-att', { hasText: 'red.png' })).toBeVisible();
  await a.getByRole('button', { name: 'ปิดการ์ด' }).click();
  await expect(todo.locator('img.tk-cov')).toBeVisible();
  await todo.getByRole('button', { name: 'ใบสั่งงาน' }).click();

  // a picture in a comment
  await a.getByTestId('tk-upload').last().setInputFiles({ name: 'c.png', mimeType: 'image/png', buffer: PNG });
  await a.getByLabel('ความคิดเห็นใหม่').fill('ดูรูปนี้');
  await expect(card.getByText('c.png')).toBeVisible();
  await card.getByRole('button', { name: 'ส่ง', exact: true }).click();
  await expect(card.locator('.tk-act img.tk-attimg')).toBeVisible();
  expect(errors).toEqual([]);
});

test('lists sort and copy, my checklist items, a card moves to another board, and operators search every board', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านจัดการ');
  await openTasks(a);
  await newBoard(a, 'บอร์ดหนึ่ง');
  const todo = a.getByRole('region', { name: 'รอทำ', exact: true });
  for (const t of ['ข้าว', 'กุ้ง']) {
    await todo.getByRole('button', { name: '+ เพิ่มการ์ด' }).click();
    await todo.getByLabel('ชื่อการ์ด').fill(t);
    await todo.getByLabel('ชื่อการ์ด').press('Enter');
    await expect(todo.getByText(t, { exact: true })).toBeVisible();
  }

  // sort the list by title: กุ้ง comes before ข้าว
  await a.getByRole('button', { name: 'เมนูคอลัมน์ รอทำ' }).click();
  await a.getByRole('button', { name: /เรียงตามชื่อ ก → ฮ/ }).click();
  await expect(todo.locator('.tk-open').first()).toHaveText('กุ้ง');

  // copy the list with its cards
  await a.getByRole('button', { name: 'เมนูคอลัมน์ รอทำ' }).click();
  await a.getByRole('button', { name: /คัดลอกคอลัมน์/ }).click();
  await expect(a.locator('section.tk-col')).toHaveCount(5);

  // a checklist item given to me shows as the next item on the card, and in my items
  await todo.getByRole('button', { name: 'กุ้ง' }).click();
  const card = a.locator('.tk-card');
  await card.getByLabel('รายการเช็กลิสต์ใหม่').fill('ปอกเปลือก');
  await card.getByRole('button', { name: '+ เพิ่มรายการ' }).click();
  await card.getByLabel('คนรับผิดชอบ ปอกเปลือก').selectOption({ index: 1 });
  await expect(card.getByLabel('คนรับผิดชอบ ปอกเปลือก')).not.toHaveValue('');
  await a.getByRole('button', { name: 'ปิดการ์ด' }).click();
  await expect(todo.getByText('ถัดไป: ปอกเปลือก')).toBeVisible();

  // a second board, then move the card there from the card detail
  await a.getByRole('button', { name: '‹ บอร์ดทั้งหมด' }).click();
  await a.getByRole('button', { name: 'รายการเช็กลิสต์ของฉัน' }).click();
  await expect(a.locator('.tk-my').getByText('ปอกเปลือก')).toBeVisible();
  await newBoard(a, 'บอร์ดสอง');
  await expect(a.locator('section.tk-col')).toHaveCount(4);
  await a.getByRole('button', { name: '‹ บอร์ดทั้งหมด' }).click();
  await a.locator('.tk-bcard', { hasText: 'บอร์ดหนึ่ง' }).click();
  await todo.getByRole('button', { name: 'กุ้ง' }).first().click();
  await a.getByRole('button', { name: 'ย้าย / ลำดับ' }).click();
  await a.getByLabel('บอร์ดปลายทาง').selectOption({ label: 'บอร์ดสอง' });
  await a.locator('.tk-sheet label.tk-field', { hasText: 'คอลัมน์' }).locator('select').selectOption({ label: 'กำลังทำ' });
  await a.getByRole('button', { name: 'ย้าย', exact: true }).click();
  await expect(a.locator('.tk-card')).toHaveCount(0);

  // search with operators across boards (the server does it): the moved card is in the second board's list
  await a.getByRole('button', { name: '‹ บอร์ดทั้งหมด' }).click();
  await a.getByLabel('ค้นทุกการ์ดทุกบอร์ด').fill('board:สอง list:กำลัง');
  await expect(a.locator('.tk-gres .tk-gitem', { hasText: 'กุ้ง' })).toBeVisible();
  await a.getByLabel('ค้นทุกการ์ดทุกบอร์ด').fill('board:หนึ่ง is:done');
  await expect(a.locator('.tk-gres')).toContainText('ไม่พบการ์ด');
  expect(errors).toEqual([]);
});

test('typing in a card keeps the focus and the text, and saves when the box is left', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านพิมพ์');
  await openTasks(a);
  await newBoard(a, 'บอร์ดพิมพ์');
  const todo = a.getByRole('region', { name: 'รอทำ' });
  await todo.getByRole('button', { name: '+ เพิ่มการ์ด' }).click();
  await todo.getByLabel('ชื่อการ์ด').fill('ทาสีกล่อง');
  await todo.getByLabel('ชื่อการ์ด').press('Enter');
  // an add-card box left open behind the card must not take the focus back when the board redraws
  await a.getByRole('region', { name: 'กำลังทำ' }).getByRole('button', { name: '+ เพิ่มการ์ด' }).click();
  await todo.getByRole('button', { name: 'ทาสีกล่อง' }).click();
  const desc = a.getByRole('textbox', { name: 'รายละเอียด', exact: true });
  await desc.click();
  await desc.pressSequentially('ซื้อสี 2 กระป๋อง', { delay: 80 });
  await expect(desc).toBeFocused();
  await expect(desc).toHaveValue('ซื้อสี 2 กระป๋อง');
  await a.getByRole('button', { name: 'ปิดการ์ด' }).click();
  await todo.getByRole('button', { name: 'ทาสีกล่อง' }).click();
  await expect(desc).toHaveValue('ซื้อสี 2 กระป๋อง');
  expect(errors).toEqual([]);
});
