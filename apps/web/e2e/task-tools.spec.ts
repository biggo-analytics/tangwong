import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';
import { addCards, column, newBoard, openTasks, titles } from './task-helpers';

/* The windows behind a board's menu: rules, settings, labels, fields, people, projects, and a board as a file. */

test.afterEach(closePeople);

/** Opens a window from the board's menu. */
async function tool(p: Page, item: string, title = item) {
  await p.getByRole('button', { name: 'เมนูบอร์ด', exact: true }).click();
  await p.getByRole('menuitem', { name: item, exact: true }).click();
  const win = p.getByRole('dialog', { name: title, exact: true });
  await expect(win).toBeVisible();
  return win;
}

test('a rule made in three steps does the work, and stops when it is switched off', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านอัตโนมัติ');
  await openTasks(a);
  await newBoard(a, 'บอร์ดทำเอง', 'แพรว');
  const todo = column(a, 'รอทำ');
  const doing = column(a, 'กำลังทำ');

  const rules = await tool(a, 'คำสั่งอัตโนมัติ');
  await rules.getByRole('button', { name: 'สร้างคำสั่ง' }).click();
  const edit = a.getByRole('dialog', { name: 'สร้างคำสั่ง' });
  await edit.getByLabel('เกิดอะไรขึ้น').selectOption('add');
  await edit.getByLabel('คอลัมน์', { exact: true }).selectOption({ label: 'รอทำ' });
  await edit.getByLabel('ย้ายไปคอลัมน์', { exact: true }).selectOption({ label: 'กำลังทำ' });
  await edit.getByRole('button', { name: 'แล้วทำอีกอย่าง' }).click();
  await edit.getByLabel('สิ่งที่ทำ ข้อ 2').selectOption('who+');
  // what it will do is read out before it is saved
  await expect(edit).toContainText('เมื่อมีการ์ดใหม่ใน รอทำ → ย้ายไปบนสุดของ กำลังทำ แล้วมอบหมายให้คนที่สร้าง');
  await edit.getByRole('button', { name: 'สร้าง', exact: true }).click();
  const mine = rules.getByRole('switch', { name: /^เปิดใช้: เมื่อมีการ์ดใหม่ใน รอทำ/ });
  await expect(mine).toHaveAttribute('aria-checked', 'true');
  // a ready-made one takes one press, and is not offered twice
  const idea = rules.getByRole('button', { name: /^เพิ่ม: เมื่อติ๊กเช็กลิสต์ครบทุกข้อ/ });
  await idea.click();
  await expect(rules.getByRole('switch', { name: /^เปิดใช้: เมื่อติ๊กเช็กลิสต์ครบทุกข้อ/ })).toBeVisible();
  await expect(idea).toHaveCount(0);
  await rules.getByRole('button', { name: 'เสร็จ', exact: true }).click();

  const add = async (title: string) => {
    await todo.getByRole('button', { name: '+ เพิ่มการ์ด' }).click();
    await todo.getByLabel('ชื่อการ์ด', { exact: true }).fill(title);
    await todo.getByLabel('ชื่อการ์ด', { exact: true }).press('Enter');
  };
  await add('ซื้อของ');
  await expect(titles(doing)).toHaveText(['ซื้อของ']);
  await expect(doing.locator('.tk-kc .tk-av')).toHaveCount(1);
  await expect(titles(todo)).toHaveCount(0);
  await todo.getByLabel('ชื่อการ์ด', { exact: true }).press('Escape');

  // others on the board read the same sentences; only its admins change them
  await openTasks(b);
  await b.locator('.tk-bcard', { hasText: 'บอร์ดทำเอง' }).click();
  await expect(titles(column(b, 'กำลังทำ'))).toHaveText(['ซื้อของ']);
  const read = await tool(b, 'คำสั่งอัตโนมัติ');
  await expect(read).toContainText('เมื่อมีการ์ดใหม่ใน รอทำ');
  await expect(read.getByRole('switch')).toHaveCount(0);
  await expect(read.getByRole('button', { name: 'สร้างคำสั่ง' })).toHaveCount(0);

  await tool(a, 'คำสั่งอัตโนมัติ');
  await mine.click();
  await expect(mine).toHaveAttribute('aria-checked', 'false');
  await a.keyboard.press('Escape');
  await expect(rules).toHaveCount(0);
  await add('อยู่ที่เดิม');
  await expect(titles(todo)).toHaveText(['อยู่ที่เดิม']);
  expect(errors).toEqual([]);
});

/** A small board as Trello writes it. All of it is invented. */
const TRELLO = {
  name: 'ร้านใหม่',
  lists: [
    { id: 'l1', name: 'To Do', pos: 1, closed: false },
    { id: 'l2', name: 'Done', pos: 2, closed: false },
  ],
  labels: [{ id: 'g', name: 'ด่วน', color: 'red' }],
  members: [
    { id: 'm1', fullName: 'แพรว ใจดี', username: 'praew' },
    { id: 'm2', fullName: 'คนที่ไม่อยู่', username: 'gone' },
  ],
  cards: [
    { id: 'c1', name: 'หาทำเล', desc: 'ใกล้รถไฟฟ้า', idList: 'l1', pos: 1, idLabels: ['g'], idMembers: ['m1', 'm2'] },
    { id: 'c2', name: 'ทาสี', idList: 'l1', pos: 2 },
    { id: 'c3', name: 'เซ็นสัญญา', idList: 'l2', pos: 1 },
    { id: 'c4', name: 'เก็บไปแล้ว', idList: 'l1', pos: 3, closed: true },
  ],
  checklists: [{ idCard: 'c1', name: 'ดู', pos: 1, checkItems: [{ name: 'ค่าเช่า', pos: 1, state: 'complete' }] }],
  actions: [
    {
      type: 'commentCard',
      date: '2026-12-01T03:00:00.000Z',
      memberCreator: { fullName: 'แพรว ใจดี' },
      data: { text: 'ห้องหัวมุมว่าง', card: { id: 'c1' } },
    },
  ],
};

test('a Trello file becomes a board of the house, and the board goes out as a table', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านย้ายมา');
  await openTasks(a);
  await a.getByRole('button', { name: 'นำเข้า', exact: true }).click();
  const file = (name: string, data: unknown) =>
    a
      .getByRole('dialog', { name: 'นำเข้าบอร์ด' })
      .locator('input[type="file"]')
      .setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });
  await file('notes.json', { hello: 'world' });
  await expect(a.getByRole('alert')).toContainText('อ่าน “notes.json” ไม่ได้');
  await file('board.json', TRELLO);

  // nothing is made before it has been seen: what comes along, who is who, and what stays behind
  const see = a.getByRole('dialog', { name: 'ดูก่อนนำเข้า' });
  await expect(see.getByLabel('ชื่อบอร์ด')).toHaveValue('ร้านใหม่');
  await expect(see.getByLabel('แพรว ใจดี คือใครในบ้าน').locator('option:checked')).toHaveText('แพรว');
  await expect(see).toContainText('การ์ดของ 1 คนที่ไม่ได้เลือกจะไม่มีคนรับผิดชอบ');
  await see.getByRole('button', { name: 'สร้างบอร์ด 3 การ์ด' }).click();
  await expect(a.locator('.tk-ttl', { hasText: 'ร้านใหม่' })).toBeVisible();
  await expect(titles(column(a, 'To Do'))).toHaveText(['หาทำเล', 'ทาสี']);
  // the last column is for finished work, so what lies there is finished
  await expect(column(a, 'Done').locator('.tk-kc.isdone')).toHaveText(/เซ็นสัญญา/);
  await titles(column(a, 'To Do')).first().click();
  const card = a.locator('.tk-card');
  await expect(card).toContainText('ใกล้รถไฟฟ้า');
  await expect(card).toContainText('ค่าเช่า');
  await expect(card).toContainText('ห้องหัวมุมว่าง');
  await a.getByRole('button', { name: 'ปิดการ์ด' }).click();

  // the person picked for a name is on the board, with their card
  await openTasks(b);
  await b.locator('.tk-bcard', { hasText: 'ร้านใหม่' }).click();
  await expect(column(b, 'To Do').locator('.tk-kc', { hasText: 'หาทำเล' }).locator('.tk-av')).toHaveCount(1);

  const io = await tool(a, 'นำเข้า ส่งออก และพิมพ์');
  const table = await a.request.get((await io.getByRole('link', { name: 'ดาวน์โหลด CSV' }).getAttribute('href'))!);
  expect(table.headers()['content-disposition']).toContain('attachment');
  const [head, ...rows] = (await table.text()).trimEnd().split('\r\n');
  expect(head).toContain('คอลัมน์,การ์ด,รายละเอียด');
  // the card that was archived in Trello stayed there
  expect(rows).toHaveLength(3);
  expect(rows[0]).toContain('To Do,หาทำเล,ใกล้รถไฟฟ้า,ด่วน,แพรว');
  expect(errors).toEqual([]);
});

test('settings change the board for everyone: name, labels, fields, people, a project, closed and open again', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านตั้งค่า');
  await openTasks(a);
  await newBoard(a, 'บอร์ดแรก');
  await addCards(column(a, 'รอทำ'), 'ใบเดียว');

  let win = await tool(a, 'ตั้งค่าบอร์ด');
  await win.getByLabel('ชื่อบอร์ด').fill('บอร์ดครัว');
  await win.getByLabel('ชื่อบอร์ด').press('Enter');
  await expect(a.locator('.tk-ttl')).toHaveText('บอร์ดครัว');

  // from the settings to the people and back
  await win.getByRole('button', { name: /^คนในบอร์ด/ }).click();
  win = a.getByRole('dialog', { name: 'คนในบอร์ด' });
  await win.getByRole('button', { name: 'เพิ่ม แพรว เข้าบอร์ด' }).click();
  await win.getByRole('button', { name: 'สิทธิ์ของ แพรว' }).click();
  await a.getByRole('menuitemradio', { name: 'ผู้ดูแลบอร์ด' }).click();
  await expect(win.getByRole('button', { name: 'สิทธิ์ของ แพรว' })).toHaveText('ผู้ดูแลบอร์ด');
  await win.getByRole('button', { name: 'ย้อนกลับ' }).click();
  await expect(a.getByRole('dialog', { name: 'ตั้งค่าบอร์ด' })).toBeVisible();
  await a.keyboard.press('Escape');

  win = await tool(a, 'ป้าย');
  await win.getByLabel('ชื่อป้ายใหม่').fill('ของสด');
  await win.getByLabel('ชื่อป้ายใหม่').press('Enter');
  await expect(win.getByLabel('ชื่อป้าย ของสด')).toBeVisible();
  await win.getByRole('button', { name: 'ลบป้าย ทั่วไป' }).click();
  await win.getByRole('alertdialog').getByRole('button', { name: 'ลบป้าย' }).click();
  await expect(win.getByLabel('ชื่อป้าย ทั่วไป')).toHaveCount(0);
  await a.keyboard.press('Escape');

  win = await tool(a, 'ฟิลด์ของการ์ด', 'ฟิลด์ของบอร์ด');
  await win.getByLabel('ชื่อฟิลด์ใหม่').fill('ร้าน');
  await win.getByLabel('ชนิดของฟิลด์ใหม่').selectOption('drop');
  await win.getByRole('button', { name: 'เพิ่ม', exact: true }).click();
  for (const shop of ['ตลาด', 'ห้าง']) {
    await win.getByLabel('เพิ่มตัวเลือกของ ร้าน').fill(shop);
    await win.getByLabel('เพิ่มตัวเลือกของ ร้าน').press('Enter');
    await expect(win.getByRole('button', { name: `เอา ${shop} ออก` })).toBeVisible();
  }
  await a.keyboard.press('Escape');

  // a project of its own, with this board in it
  await a.getByRole('button', { name: '‹ บอร์ดทั้งหมด' }).click();
  await a.getByRole('button', { name: 'สร้างโปรเจกต์' }).click();
  win = a.getByRole('dialog', { name: 'สร้างโปรเจกต์' });
  await win.getByLabel('ชื่อโปรเจกต์').fill('เปิดร้าน');
  await win.getByLabel('บอร์ดครัว').check();
  await win.getByRole('button', { name: 'สร้าง', exact: true }).click();
  await expect(a.getByRole('region', { name: 'โปรเจกต์ เปิดร้าน' }).locator('.tk-bcard')).toHaveText(/บอร์ดครัว/);

  // the other admin closes it: it leaves everybody's list until somebody opens it again
  await openTasks(b);
  await b.locator('.tk-bcard', { hasText: 'บอร์ดครัว' }).click();
  win = await tool(b, 'ตั้งค่าบอร์ด');
  await win.getByRole('button', { name: 'ปิดบอร์ด' }).click();
  await win.getByRole('alertdialog').getByRole('button', { name: 'ปิดบอร์ด' }).click();
  await expect(a.locator('.tk-bcard', { hasText: 'บอร์ดครัว' })).toHaveCount(0);
  win = b.getByRole('dialog', { name: 'บอร์ดนี้ปิดอยู่' });
  await win.getByRole('button', { name: 'เปิดบอร์ดอีกครั้ง' }).click();
  await expect(b.getByRole('dialog', { name: 'ตั้งค่าบอร์ด' })).toBeVisible();
  await expect(a.locator('.tk-bcard', { hasText: 'บอร์ดครัว' })).toBeVisible();
  expect(errors).toEqual([]);
});
