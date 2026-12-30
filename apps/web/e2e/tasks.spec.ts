import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';
import { addCards, newBoard, openTasks } from './task-helpers';

test.afterEach(closePeople);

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
  await addCards(todoA, 'ทาสีกล่อง');
  await expect(b.getByRole('region', { name: 'รอทำ' }).getByText('ทาสีกล่อง')).toBeVisible();

  // assigning the other person tells them in the bell
  await todoA.getByRole('button', { name: 'ทาสีกล่อง' }).click();
  await a.getByRole('button', { name: 'คนรับผิดชอบ', exact: true }).click();
  await a.getByRole('option', { name: /แพรว/ }).click();
  await a.keyboard.press('Escape');
  await expect(b.getByRole('region', { name: 'รอทำ' }).locator('.tk-av')).toHaveCount(1);
  const badge = b.locator('.bell').locator('xpath=..').locator('.nbadge');
  await expect(badge).toHaveText('1');
  await b.keyboard.press('Escape');
  await b.getByRole('button', { name: 'แจ้งเตือน', exact: true }).click();
  await expect(b.locator('.bellpop')).toContainText('มอบหมายงานให้คุณ');
  await b.keyboard.press('Escape');
  await openTasks(b);

  // moving it to another list shows there too
  await a.getByRole('button', { name: 'ย้าย / ลำดับ' }).click();
  await a.getByRole('button', { name: 'คอลัมน์', exact: true }).click();
  await a.getByRole('option', { name: 'กำลังทำ' }).click();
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
  await addCards(todo, 'ใบสั่งงาน');
  await todo.getByRole('button', { name: 'ใบสั่งงาน' }).click();
  const card = a.locator('.tk-card');

  // a text file as an attachment
  await card
    .locator('.tk-atts')
    .getByTestId('tk-upload')
    .setInputFiles({ name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(card.locator('.tk-fitem', { hasText: 'note.txt' })).toBeVisible();

  // rename keeps the extension; Esc cancels
  await card.getByRole('button', { name: 'เมนูไฟล์ note.txt' }).click();
  await a.getByRole('menuitem', { name: 'เปลี่ยนชื่อ' }).click();
  await a.getByLabel('ชื่อไฟล์ใหม่').fill('บันทึก');
  await a.getByLabel('ชื่อไฟล์ใหม่').press('Enter');
  await expect(card.locator('.tk-fitem', { hasText: 'บันทึก.txt' })).toBeVisible();

  // a picture as the cover: it is kept as an attachment too and drawn on the card face
  await card.getByRole('button', { name: 'ปก', exact: true }).click();
  const win = a.getByRole('dialog', { name: 'ปกการ์ด' });
  await win.getByTestId('tk-upload').setInputFiles({ name: 'red.png', mimeType: 'image/png', buffer: PNG });
  await win.getByRole('button', { name: 'ใช้ red.png เป็นปก' }).click();
  await win.getByRole('button', { name: 'ใช้ปกนี้' }).click();
  await expect(card.locator('.tk-fitem', { hasText: 'red.png' })).toBeVisible();
  await a.getByRole('button', { name: 'ปิดการ์ด' }).click();
  await expect(todo.locator('img.tk-cov')).toBeVisible();
  await todo.getByRole('button', { name: 'ใบสั่งงาน' }).click();

  // a picture in a comment
  await card
    .locator('.tk-card-r')
    .getByTestId('tk-rich-image')
    .setInputFiles({ name: 'c.png', mimeType: 'image/png', buffer: PNG });
  await a.getByRole('textbox', { name: 'ความคิดเห็นใหม่' }).fill('ดูรูปนี้');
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
  await addCards(todo, 'ข้าว', 'กุ้ง');

  // sort the list by title: กุ้ง comes before ข้าว
  await a.getByRole('button', { name: 'เมนูคอลัมน์ รอทำ' }).click();
  await a.getByRole('menuitem', { name: 'เรียงการ์ด' }).click();
  await a.getByRole('menuitem', { name: /เรียงตามชื่อ ก → ฮ/ }).click();
  await expect(todo.locator('.tk-open').first()).toHaveText('กุ้ง');

  // copy the list with its cards
  await a.getByRole('button', { name: 'เมนูคอลัมน์ รอทำ' }).click();
  await a.getByRole('menuitem', { name: /คัดลอกคอลัมน์/ }).click();
  await expect(a.locator('section.tk-col')).toHaveCount(5);

  // a checklist item given to me shows as the next item on the card, and in my items
  await todo.getByRole('button', { name: 'กุ้ง' }).click();
  const card = a.locator('.tk-card');
  await card.getByLabel('รายการเช็กลิสต์ใหม่').fill('ปอกเปลือก');
  await card.getByLabel('รายการเช็กลิสต์ใหม่').press('Enter');
  await card.getByRole('button', { name: 'คนรับผิดชอบ ปอกเปลือก' }).click();
  await a.locator('.tk-pmenu').getByRole('option').nth(1).click();
  await expect(card.getByRole('button', { name: 'คนรับผิดชอบ ปอกเปลือก' }).locator('.tk-av')).toBeVisible();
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
  await a.getByRole('button', { name: 'บอร์ดปลายทาง' }).click();
  await a.getByRole('option', { name: 'บอร์ดสอง' }).click();
  await a.getByRole('button', { name: 'คอลัมน์', exact: true }).click();
  await a.getByRole('option', { name: 'กำลังทำ' }).click();
  await a.getByRole('button', { name: 'ย้าย', exact: true }).click();
  await expect(a.locator('.tk-card')).toHaveCount(0);

  // search with operators across boards (the server does it): the moved card is in the second board's list
  await a.getByRole('button', { name: '‹ บอร์ดทั้งหมด' }).click();
  await a.getByLabel('ค้นทุกการ์ดทุกบอร์ด').fill('board:สอง list:กำลัง');
  // that board is closed here: the answer brings the name of the column along
  await expect(a.locator('.tk-gres .tk-gitem', { hasText: 'กุ้ง' })).toContainText('บอร์ดสอง · กำลังทำ');
  await a.getByLabel('ค้นทุกการ์ดทุกบอร์ด').fill('board:หนึ่ง is:done');
  await expect(a.locator('.tk-gres')).toContainText('ไม่พบการ์ด');
  expect(errors).toEqual([]);
});

test('typing in a description keeps the focus and the text, and keeps it when the card closes', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านพิมพ์');
  await openTasks(a);
  await newBoard(a, 'บอร์ดพิมพ์');
  const todo = a.getByRole('region', { name: 'รอทำ' });
  await addCards(todo, 'ทาสีกล่อง');
  // an add-card box left open behind the card must not take the focus back when the board redraws
  await a.getByRole('region', { name: 'กำลังทำ' }).getByRole('button', { name: '+ เพิ่มการ์ด' }).click();
  await todo.getByRole('button', { name: 'ทาสีกล่อง' }).click();
  await a.getByRole('button', { name: 'แก้รายละเอียด' }).click();
  const desc = a.getByRole('textbox', { name: 'รายละเอียด', exact: true });
  await desc.pressSequentially('ซื้อสี 2 กระป๋อง', { delay: 80 });
  await expect(desc).toBeFocused();
  await expect(desc).toHaveValue('ซื้อสี 2 กระป๋อง');
  await a.getByRole('button', { name: 'ปิดการ์ด' }).click();
  await todo.getByRole('button', { name: 'ทาสีกล่อง' }).click();
  await expect(a.locator('.tk-rich', { hasText: 'ซื้อสี 2 กระป๋อง' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a pasted picture becomes a file of the card, and a copy takes the files and the dates along', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านคัดลอก');
  await openTasks(a);
  await newBoard(a, 'บอร์ดคัดลอก');
  const todo = a.getByRole('region', { name: 'รอทำ' });
  await addCards(todo, 'ต้นฉบับ');
  await todo.getByRole('button', { name: 'ต้นฉบับ' }).click();
  const card = a.locator('.tk-card');

  // a date from the date popover
  await card.getByRole('button', { name: 'วันที่', exact: true }).click();
  await a.locator('.tk-pmenu input[type="date"]').last().fill('2027-02-03');
  await a.getByRole('button', { name: 'ตกลง' }).click();
  await expect(card.locator('.tk-frow')).toContainText('3 ก.พ.');

  // paste a picture into the description
  await a.getByRole('button', { name: 'แก้รายละเอียด' }).click();
  const box = a.getByRole('textbox', { name: 'รายละเอียด', exact: true });
  await box.fill('ดูรูป');
  await box.evaluate((el, b64) => {
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], 'paste.png', { type: 'image/png' }));
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, PNG.toString('base64'));
  await expect(box).toHaveValue(/!\[paste\.png\]\(tkfile:t[a-z0-9]{20}\)/);
  await a.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(card.locator('.tk-rich img')).toBeVisible();
  await expect(card.locator('.tk-fitem', { hasText: 'paste.png' })).toBeVisible();

  // copy it with its files and dates
  await card.getByRole('button', { name: 'เมนูการ์ด' }).click();
  await a.getByRole('menuitem', { name: 'คัดลอก' }).click();
  const win = a.getByRole('dialog', { name: 'คัดลอกการ์ด' });
  await expect(win.getByRole('textbox')).toHaveValue('ต้นฉบับ');
  await win.getByRole('textbox').fill('สำเนา');
  await win.getByRole('switch', { name: 'วันที่' }).click();
  await win.getByRole('button', { name: 'คัดลอก', exact: true }).click();
  await a.getByRole('button', { name: 'ปิดการ์ด' }).click();
  await todo.getByRole('button', { name: 'สำเนา' }).click();
  await expect(card.locator('.tk-frow')).toContainText('3 ก.พ.');
  await expect(card.locator('.tk-fitem', { hasText: 'paste.png' })).toBeVisible();
  await expect(card.locator('.tk-rich img')).toBeVisible();
  // the copy's bytes arrive a moment after its row
  await expect
    .poll(() => card.locator('.tk-rich img').evaluate((i: HTMLImageElement) => i.naturalWidth))
    .toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('a long column scrolls instead of flattening its cards, and moves whole to another one', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านคอลัมน์ยาว');
  await openTasks(a);
  await newBoard(a, 'บอร์ดยาว', 'แพรว');
  const todo = a.getByRole('region', { name: 'รอทำ' });
  await addCards(todo, ...Array.from({ length: 12 }, (_, i) => `งานที่ ${i + 1}`));
  await a.setViewportSize({ width: 1360, height: 480 });
  // each card is as tall as what is in it
  const pressed = () =>
    todo.locator('.tk-kc').evaluateAll((all) => all.filter((k) => k.scrollHeight - k.clientHeight > 1).length);
  await expect.poll(pressed).toBe(0);
  expect(await todo.locator('.tk-cbody').evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);

  // the column's own menu moves every card at once, for everyone
  await openTasks(b);
  await b.locator('.tk-bcard', { hasText: 'บอร์ดยาว' }).click();
  await a.getByRole('button', { name: 'เมนูคอลัมน์ รอทำ' }).click();
  await a.getByRole('menuitem', { name: 'ย้ายการ์ดทั้งหมดไป…' }).click();
  await a.getByRole('menuitem', { name: 'กำลังทำ' }).click();
  await expect(b.getByRole('region', { name: 'กำลังทำ' }).locator('.tk-kc')).toHaveCount(12);
  await expect(b.getByRole('region', { name: 'รอทำ' }).locator('.tk-kc')).toHaveCount(0);
  expect(errors).toEqual([]);
});
