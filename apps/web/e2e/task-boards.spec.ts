import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';
import { addCards, carry, column, newBoard, openTasks, titles } from './task-helpers';

test.afterEach(closePeople);

test('a new board is ready for sprints, and cards move by mouse for everyone', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านสปรินต์');
  await openTasks(a);
  // nothing here yet: one press makes the board, with nothing to choose
  await a.getByRole('button', { name: 'สร้างบอร์ด Agile Sprint' }).click();
  await expect(a.locator('section.tk-col h4')).toHaveText(['Backlog', 'Sprint นี้', 'กำลังทำ', 'รอตรวจ', /เสร็จแล้ว/]);
  const bar = a.getByRole('region', { name: 'Sprint', exact: true });
  await expect(bar).toContainText('Sprint 1');
  await expect(bar.getByRole('button', { name: 'วางแผน Sprint' })).toBeVisible();
  // it comes with a card that explains it, labels and the buttons of the card
  await column(a, 'Backlog').getByRole('button', { name: 'เริ่มใช้บอร์ด Sprint นี้' }).click();
  await expect(a.locator('.tk-card').getByRole('button', { name: 'รับงานนี้' })).toBeVisible();
  await a.keyboard.press('Escape');
  await expect(a.locator('.tk-card')).toHaveCount(0);

  // everybody in the house sees it, and joins it to work on it
  await openTasks(b);
  await b.locator('.tk-bcard', { hasText: 'งานของทีม' }).click();
  await b.getByRole('button', { name: 'เข้าร่วมบอร์ด' }).click();
  await expect(column(b, 'Backlog').getByRole('button', { name: '+ เพิ่มการ์ด' })).toBeVisible();

  await addCards(column(a, 'Backlog'), 'หน้าชำระเงิน', 'หน้าค้นหา');
  await expect(titles(column(b, 'Backlog'))).toHaveCount(3);
  await carry(a, column(a, 'Backlog').locator('.tk-kc', { hasText: 'หน้าชำระเงิน' }), column(a, 'Sprint นี้'));
  await expect(titles(column(a, 'Sprint นี้'))).toHaveText(['หน้าชำระเงิน']);
  await expect(titles(column(b, 'Sprint นี้'))).toHaveText(['หน้าชำระเงิน']);
  // the drop is not a click on the card
  await expect(a.locator('.tk-card')).toHaveCount(0);
  // to the top of a column that has cards, and to its end
  await carry(
    a,
    column(a, 'Backlog').locator('.tk-kc', { hasText: 'หน้าค้นหา' }),
    column(a, 'Sprint นี้').locator('.tk-kc'),
  );
  await expect(titles(column(a, 'Sprint นี้'))).toHaveText(['หน้าค้นหา', 'หน้าชำระเงิน']);
  await carry(
    a,
    column(a, 'Sprint นี้').locator('.tk-kc', { hasText: 'หน้าค้นหา' }),
    column(a, 'Sprint นี้').locator('.tk-kc').last(),
    'bottom',
  );
  await expect(titles(column(b, 'Sprint นี้'))).toHaveText(['หน้าชำระเงิน', 'หน้าค้นหา']);
  // the last column finishes a card
  await carry(a, column(a, 'Sprint นี้').locator('.tk-kc', { hasText: 'หน้าค้นหา' }), column(a, 'เสร็จแล้ว'));
  await expect(column(b, 'เสร็จแล้ว').locator('.tk-kc.isdone')).toHaveText(/หน้าค้นหา/);
  // a column is carried by its name
  await carry(a, column(a, 'รอตรวจ').locator('h4'), column(a, 'Sprint นี้').locator('h4'));
  await expect(b.locator('section.tk-col h4')).toHaveText(['Backlog', 'รอตรวจ', 'Sprint นี้', 'กำลังทำ', /เสร็จแล้ว/]);
  expect(errors).toEqual([]);
});

test('a link to a card opens it on a fresh page, every time', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านลิงก์การ์ด');
  await openTasks(a);
  await newBoard(a, 'งานด่วน', 'แพรว');
  await addCards(column(a, 'รอทำ'), 'โทรหาลูกค้า');
  await titles(column(a, 'รอทำ')).first().click();
  await a.evaluate(() => {
    navigator.clipboard.writeText = async (text) => void document.body.setAttribute('data-copied', text);
  });
  await a.locator('.tk-card').getByRole('button', { name: 'เมนูการ์ด' }).click();
  await a.getByRole('menuitem', { name: 'แชร์ลิงก์' }).click();
  await expect(a.locator('body')).toHaveAttribute('data-copied', /\?task=\d+\.\d+$/);
  const link = (await a.locator('body').getAttribute('data-copied'))!;
  // the first page still has to fetch the boards' code; on the next ones the boards are there before the house answers
  for (let i = 0; i < 3; i++) {
    await b.goto(link);
    await expect(b.locator('.tk-card h3')).toHaveText('โทรหาลูกค้า');
  }
  await b.keyboard.press('Escape');
  await expect(titles(column(b, 'รอทำ'))).toHaveText(['โทรหาลูกค้า']);
  expect(errors).toEqual([]);
});

test('a card changes from the quick menu and the keyboard, and what was archived comes back', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านปุ่มลัด');
  await openTasks(a);
  await newBoard(a, 'บอร์ดเร็ว');
  const todo = column(a, 'รอทำ');
  const doing = column(a, 'กำลังทำ');
  // several lines are several cards
  await todo.getByRole('button', { name: '+ เพิ่มการ์ด' }).click();
  await todo.getByLabel('ชื่อการ์ด', { exact: true }).fill('ซื้อของ\nล้างจาน\nรดน้ำ');
  await todo.getByLabel('ชื่อการ์ด', { exact: true }).press('Enter');
  await expect(titles(todo)).toHaveText(['ซื้อของ', 'ล้างจาน', 'รดน้ำ']);
  await todo.getByLabel('ชื่อการ์ด', { exact: true }).press('Escape');

  // the menu of a card, with the mouse's other button
  const card = (t: string) => a.locator('.tk-kc', { hasText: t });
  await card('ล้างจาน').click({ button: 'right' });
  await a
    .locator('.tk-quickbox')
    .getByRole('button', { name: 'แต้มงาน' })
    .or(a.locator('.tk-quickbox').getByRole('menuitem', { name: 'แต้มงาน' }))
    .click();
  await a.locator('.tk-quickbox').getByRole('button', { name: '5', exact: true }).click();
  await expect(card('ล้างจาน').locator('.tk-pts')).toHaveText('5');

  // the keyboard, on the card under the mouse
  await card('ซื้อของ').hover();
  await a.keyboard.press('Space');
  await expect(card('ซื้อของ').locator('.tk-av')).toHaveCount(1);
  await a.keyboard.press('Period');
  await expect(titles(doing)).toHaveText(['ซื้อของ']);
  // Z takes that back, to the place it had, and Shift + Z does it again
  await a.keyboard.press('KeyZ');
  await expect(titles(todo)).toHaveText(['ซื้อของ', 'ล้างจาน', 'รดน้ำ']);
  await expect(a.locator('.tk-toast')).toContainText('เลิกทำแล้ว: ย้ายการ์ด “ซื้อของ”');
  await a.keyboard.press('Shift+KeyZ');
  await expect(titles(doing)).toHaveText(['ซื้อของ']);
  // a tick sends the card to the last column: without the tick it comes back from there
  await card('ล้างจาน').hover();
  await a.keyboard.press('KeyX');
  await expect(column(a, 'เสร็จแล้ว').locator('.tk-kc.isdone')).toHaveText(/ล้างจาน/);
  await a.keyboard.press('KeyZ');
  await expect(titles(todo)).toHaveText(['ล้างจาน', 'รดน้ำ']);
  await expect(a.locator('.tk-kc.isdone')).toHaveCount(0);
  await card('รดน้ำ').hover();
  await a.keyboard.press('KeyT');
  await a.locator('.tk-quickbox').getByRole('textbox').fill('รดน้ำต้นไม้');
  await a.locator('.tk-quickbox').getByRole('textbox').press('Enter');
  await expect(titles(todo)).toHaveText(['ล้างจาน', 'รดน้ำต้นไม้']);
  // Escape closes the menu and leaves the board
  await a.keyboard.press('KeyL');
  await expect(a.locator('.tk-quickbox')).toBeVisible();
  await a.keyboard.press('Escape');
  await expect(a.locator('.tk-quickbox')).toHaveCount(0);
  await expect(a.locator('.tk-board')).toBeVisible();

  await card('รดน้ำต้นไม้').hover();
  await a.keyboard.press('KeyC');
  await expect(titles(todo)).toHaveText(['ล้างจาน']);
  await a.locator('.tk-toast').getByRole('button', { name: 'เลิกทำ' }).click();
  await expect(titles(todo)).toHaveText(['ล้างจาน', 'รดน้ำต้นไม้']);

  // only my cards, and all of them again
  await a.locator('.tk-ttl').hover();
  await a.keyboard.press('KeyQ');
  await expect(a.locator('.tk-kc')).toHaveCount(1);
  await a.keyboard.press('Shift+KeyX');
  await expect(a.locator('.tk-kc')).toHaveCount(3);

  // the box to search in moves to a page of its own while it is typed in, and the typing goes on there
  await a.keyboard.press('Slash');
  const find = a.getByLabel('ค้นทุกการ์ดทุกบอร์ด');
  await expect(find).toBeFocused();
  await a.keyboard.type('ต้นไม้', { delay: 30 });
  await expect(find).toHaveValue('ต้นไม้');
  await expect(a.locator('.tk-gitem')).toHaveCount(1);
  // and back at the board, its name is changed where it is written
  await a.keyboard.press('Escape');
  await a.locator('.tk-ttl button').click();
  await a.keyboard.type('บอร์ดใหม่');
  await a.keyboard.press('Enter');
  await expect(a.locator('.tk-ttl')).toHaveText('บอร์ดใหม่');
  expect(errors).toEqual([]);
});

test('a card has links and votes, and boards have stars and projects', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านโปรเจกต์');
  await openTasks(a);
  await newBoard(a, 'เว็บใหม่');
  await addCards(column(a, 'รอทำ'), 'ร่างหน้าแรก');
  await column(a, 'รอทำ').getByRole('button', { name: 'ร่างหน้าแรก' }).click();
  const card = a.locator('.tk-card');
  await card.getByRole('button', { name: 'แนบลิงก์' }).click();
  await card.getByLabel('ที่อยู่ลิงก์').fill('example.com/draft');
  await card.getByLabel('ชื่อที่แสดง').fill('แบบร่าง');
  await card.getByRole('button', { name: 'เพิ่ม', exact: true }).click();
  await expect(card.getByRole('link', { name: 'แบบร่าง' })).toHaveAttribute('href', 'https://example.com/draft');
  await card.getByRole('button', { name: 'โหวต', exact: true }).click();
  await expect(card.getByRole('button', { name: 'โหวตแล้ว' })).toBeVisible();
  // its place is changed where it is written
  await card.getByRole('button', { name: 'ย้ายไปคอลัมน์' }).click();
  await a.getByRole('option', { name: 'รอตรวจ' }).click();
  await a.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect(titles(column(a, 'รอตรวจ'))).toHaveText(['ร่างหน้าแรก']);

  await a.getByRole('button', { name: 'ติดดาวบอร์ดนี้' }).click();
  await expect(a.getByRole('button', { name: 'เอาดาวออก' })).toBeVisible();
  await a.getByRole('button', { name: '‹ บอร์ดทั้งหมด' }).click();
  await expect(a.locator('.tk-tile', { hasText: 'เว็บใหม่' }).getByRole('button', { name: 'เอาดาวออก' })).toBeVisible();
  expect(errors).toEqual([]);
});

test.describe('on a phone', () => {
  test('a finger swipes the board, and holds a card to carry it', async ({ browser, browserName }) => {
    test.skip(browserName !== 'chromium', 'fingers are driven through the Chrome DevTools protocol');
    const errors: string[] = [];
    const { a } = await twoInHouse(browser, errors, 'บ้านมือถือ');
    await openTasks(a);
    await newBoard(a, 'บอร์ดพกพา');
    await addCards(column(a, 'รอทำ'), 'ชิมชา');
    await a.setViewportSize({ width: 390, height: 780 });
    // the board of a phone has a row to jump between columns: the card is at its place once that is there
    await expect(a.locator('.tk-jump')).toBeVisible();
    const cdp = await a.context().newCDPSession(a);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const box = await a.locator('.tk-kc', { hasText: 'ชิมชา' }).boundingBox();
    if (!box) throw new Error('no card');
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    // a swipe lifts nothing
    await touch('touchStart', x, y);
    for (let i = 1; i <= 5; i++) await touch('touchMove', x - i * 24, y);
    await expect(a.locator('.tk-ghost')).toHaveCount(0);
    await touch('touchEnd');
    // it rolls on to a column by itself, and a press on a name brings that one back
    const left = () => a.locator('.tk-cols').evaluate((el) => el.scrollLeft);
    await expect.poll(left).toBeGreaterThan(100);
    await a.locator('.tk-jump').getByRole('button', { name: /^รอทำ/ }).click();
    await expect.poll(left).toBeLessThan(20);
    // held still for a moment it comes along; the board scrolls under it at the edge
    await touch('touchStart', x, y);
    await expect(a.locator('.tk-ghost')).toHaveCount(1);
    await touch('touchMove', 380, y);
    await expect(column(a, 'กำลังทำ').locator('.tk-gap')).toBeVisible();
    await touch('touchEnd');
    await expect(a.locator('.tk-ghost')).toHaveCount(0);
    await expect(titles(column(a, 'รอทำ'))).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('starting a sprint shows the column its cards went to', async ({ browser }) => {
    const errors: string[] = [];
    const { a } = await twoInHouse(browser, errors, 'บ้านสปรินต์พกพา');
    await openTasks(a);
    await a.getByRole('button', { name: 'สร้างบอร์ด Agile Sprint' }).click();
    await addCards(column(a, 'Backlog'), 'หน้าสมัคร');
    await a.setViewportSize({ width: 390, height: 780 });
    await expect(a.locator('.tk-jump')).toBeVisible();
    await a.getByRole('button', { name: 'วางแผน Sprint' }).click();
    const plan = a.getByRole('dialog', { name: 'วางแผน Sprint 1' });
    await plan.getByRole('checkbox', { name: /หน้าสมัคร/ }).check();
    await plan.getByRole('button', { name: 'เริ่ม Sprint' }).click();
    // the backlog filled the screen; now the card stands in it, one column on
    await expect(titles(column(a, 'Sprint นี้'))).toHaveText(['หน้าสมัคร']);
    await expect(column(a, 'Sprint นี้').locator('.tk-kc')).toBeInViewport({ ratio: 0.9 });
    expect(errors).toEqual([]);
  });
});
