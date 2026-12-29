import { expect, type Page, test } from '@playwright/test';
import { closePeople, onboard, person, twoInHouse } from './helpers';

test.afterEach(closePeople);

async function openChat(p: Page) {
  await p.getByRole('button', { name: /^แชท/ }).click();
  await expect(p.locator('.chat').getByLabel('ข้อความ')).toBeVisible();
}
const msg = (p: Page, text: string) => p.locator('.chat ol > li', { hasText: text });

test('react, pin, save, forward, mark unread and delete with two people', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเมนูข้อความ');
  await openChat(a);
  await openChat(b);
  const chatA = a.locator('.chat');
  const chatB = b.locator('.chat');

  await chatA.getByLabel('ข้อความ').fill('ประชุมพรุ่งนี้ 9 โมง');
  await chatA.getByRole('button', { name: 'ส่ง' }).click();
  await expect(msg(b, 'ประชุมพรุ่งนี้')).toBeVisible();

  // right-click opens the menu; only items that exist are listed
  await msg(b, 'ประชุมพรุ่งนี้').click({ button: 'right' });
  const menu = b.getByRole('dialog', { name: 'เมนูข้อความ' });
  await expect(menu).toBeVisible();
  for (const t of [
    'เพิ่มรีแอ็กชัน',
    'ส่งต่อข้อความ',
    'ทำเครื่องหมายว่ายังไม่ได้อ่าน',
    'บันทึกไว้',
    'ปักหมุดไว้ในห้อง',
    'เตือนฉันทีหลัง',
    'คัดลอกลิงก์',
    'คัดลอกข้อความ',
  ])
    await expect(menu.getByRole('button', { name: t })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'ลบข้อความ' })).toHaveCount(0); // not B's message
  await expect(menu.getByText(/เตือนความจำ|งานที่ต้องทำ/)).toHaveCount(0);

  // reaction through the full picker, searched by a Thai word
  await menu.getByRole('button', { name: 'เพิ่มรีแอ็กชัน' }).click();
  const picker = b.getByRole('dialog', { name: 'เลือกอีโมจิ' });
  await expect(picker).toBeVisible();
  // the picker stays inside the chat panel
  const pb = (await picker.boundingBox())!;
  const cb = (await chatB.boundingBox())!;
  expect(pb.x + pb.width).toBeLessThanOrEqual(cb.x + cb.width);
  expect(pb.x).toBeGreaterThanOrEqual(cb.x);
  await picker.getByLabel('ค้นหาอีโมจิ').fill('มะม่วง');
  await expect(picker.getByRole('button', { name: '🥭' })).toBeVisible();
  await picker.getByLabel('ค้นหาอีโมจิ').fill('ขอบคุณ');
  await picker.getByRole('button', { name: '🙏' }).first().click();
  await expect(picker).toHaveCount(0);

  // A sees it live, with who reacted; A's click on the chip adds a second person
  const rxA = msg(a, 'ประชุมพรุ่งนี้').locator('.rx', { hasText: '🙏' });
  await expect(rxA).toContainText('1');
  await expect(rxA).toHaveAttribute('title', /แพรว/);
  await rxA.click();
  await expect(rxA).toContainText('2');
  await expect(msg(b, 'ประชุมพรุ่งนี้').locator('.rx', { hasText: '🙏' })).toContainText('2');
  // a reaction chip is also a toggle
  await rxA.click();
  await expect(rxA).toContainText('1');
  await rxA.click();
  // the picker remembers recents per person
  await msg(b, 'ประชุมพรุ่งนี้').hover();
  await msg(b, 'ประชุมพรุ่งนี้').getByRole('button', { name: 'เพิ่มรีแอ็กชัน' }).first().click();
  await expect(b.getByRole('dialog', { name: 'เลือกอีโมจิ' }).getByRole('tab', { name: 'ใช้ล่าสุด' })).toBeVisible();
  await b.keyboard.press('Escape');

  // pin (A is staff, B plain member): both see the bar; B may not unpin A's pin
  await msg(a, 'ประชุมพรุ่งนี้').click({ button: 'right' });
  await a.getByRole('button', { name: 'ปักหมุดไว้ในห้อง' }).click();
  await expect(chatA.locator('.pinbar')).toContainText('ประชุมพรุ่งนี้');
  await expect(chatB.locator('.pinbar')).toContainText('ประชุมพรุ่งนี้');
  await expect(chatB.locator('.pinbar')).toContainText('ปักหมุด 1 รายการ');
  await msg(b, 'ประชุมพรุ่งนี้').click({ button: 'right' });
  await expect(menu).toBeVisible();
  await expect(b.getByRole('button', { name: 'ปักหมุดไว้ในห้อง' })).toHaveCount(0);
  await expect(b.getByRole('button', { name: 'เลิกปักหมุด' })).toHaveCount(0);
  await b.keyboard.press('Escape');
  await expect(menu).toBeHidden();

  // save (B only) and see it in the บันทึกไว้ row, then jump back
  await msg(b, 'ประชุมพรุ่งนี้').click({ button: 'right' });
  await b.getByRole('button', { name: 'บันทึกไว้', exact: true }).click();
  await chatB.getByRole('button', { name: /^บันทึกไว้/ }).click();
  await expect(chatB.locator('.csaved')).toContainText('ประชุมพรุ่งนี้');
  await expect(chatA.getByRole('button', { name: /^บันทึกไว้/ })).toContainText('ข้อความที่คุณเก็บไว้ดูทีหลัง');
  await chatB.locator('.csaved .stxt').click();
  await expect(msg(b, 'ประชุมพรุ่งนี้')).toHaveClass(/flash/);

  // forward to another room (A makes it and lets B in)
  await chatA.getByRole('button', { name: 'สร้างห้องแชท' }).click();
  await chatA.getByLabel('ชื่อห้อง').fill('ทีมส่งต่อ');
  await chatA.getByRole('checkbox', { name: /แพรว/ }).check();
  await chatA.getByRole('button', { name: 'สร้างห้อง', exact: true }).click();
  await expect(chatB.getByRole('button', { name: /ทีมส่งต่อ/ })).toBeVisible();
  await msg(a, 'ประชุมพรุ่งนี้').click({ button: 'right' });
  await a.getByRole('button', { name: 'ส่งต่อข้อความ' }).click();
  const dlg = a.getByRole('dialog', { name: 'ส่งต่อข้อความ' });
  await expect(dlg).toBeVisible();
  await expect(dlg.getByRole('textbox', { name: 'ค้นหาห้องหรือชื่อ' })).toBeFocused();
  await dlg.getByRole('button', { name: /ทีมส่งต่อ/ }).click();
  await chatB.getByRole('button', { name: /ทีมส่งต่อ/ }).click();
  const fwd = msg(b, 'ส่งต่อจาก ต้น');
  await expect(fwd).toContainText('ประชุมพรุ่งนี้');
  // the quoted copy has a link back that opens the original in place
  await fwd.getByRole('link').click();
  await expect(chatB.getByPlaceholder('ข้อความถึง # ห้องรวม')).toBeVisible();
  await expect(msg(b, 'ประชุมพรุ่งนี้').first()).toHaveClass(/flash/);

  // mark unread: red line and a badge on the room once B looks elsewhere
  await msg(b, 'ประชุมพรุ่งนี้').first().click({ button: 'right' });
  await b.getByRole('button', { name: 'ทำเครื่องหมายว่ายังไม่ได้อ่าน' }).click();
  await expect(chatB.locator('li.newline')).toBeVisible();
  await expect(chatB.getByRole('button', { name: /ห้องรวม/ }).locator('.cbadge')).toBeVisible();
  await chatB.getByRole('button', { name: /ทีมส่งต่อ/ }).click();
  await chatB.getByRole('button', { name: /ห้องรวม/ }).click();
  await expect(chatB.locator('li.newline')).toBeVisible(); // still drawn when it is opened
  await expect(chatB.getByRole('button', { name: /ห้องรวม/ }).locator('.cbadge')).toHaveCount(0);

  // delete: only the author sees the item; the message disappears for B
  await msg(b, 'ประชุมพรุ่งนี้').first().click({ button: 'right' });
  await expect(b.getByRole('button', { name: 'ลบข้อความ' })).toHaveCount(0);
  await b.keyboard.press('Escape');
  await msg(a, 'ประชุมพรุ่งนี้').first().click({ button: 'right' });
  await a.getByRole('button', { name: 'ลบข้อความ' }).click();
  await a.getByRole('button', { name: 'ลบเลย?' }).click();
  await expect(msg(b, 'ประชุมพรุ่งนี้').first()).toHaveCount(0);
  await expect(chatB.locator('.pinbar')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('private messages: reactions and pins work between the two people', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านแชทส่วนตัวเมนู');
  await openChat(a);
  const chatA = a.locator('.chat');
  await chatA.getByRole('button', { name: 'คุยส่วนตัวกับคนใหม่' }).click();
  await chatA.getByRole('button', { name: /แพรว/ }).click();
  await chatA.getByLabel('ข้อความ').fill('เรื่องลับ');
  await chatA.getByRole('button', { name: 'ส่ง' }).click();
  await openChat(b);
  const chatB = b.locator('.chat');
  await chatB.getByRole('button', { name: /ต้น/ }).click();
  await msg(b, 'เรื่องลับ').click({ button: 'right' });
  await b.getByRole('dialog', { name: 'เมนูข้อความ' }).getByRole('button', { name: 'เพิ่มรีแอ็กชัน' }).click();
  await b.getByRole('dialog', { name: 'เลือกอีโมจิ' }).getByRole('button', { name: '❤️' }).first().click();
  await expect(msg(a, 'เรื่องลับ').locator('.rx', { hasText: '❤️' })).toBeVisible();
  await msg(b, 'เรื่องลับ').click({ button: 'right' });
  await b.getByRole('button', { name: 'ปักหมุดไว้ในแชทนี้' }).click();
  await expect(chatA.locator('.pinbar')).toContainText('เรื่องลับ');
  // the other person may unpin in a private chat
  await a.locator('.chat .pinall').click();
  await chatA.getByRole('button', { name: 'เลิกปักหมุด' }).click();
  await expect(chatB.locator('.pinbar')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('on a phone a long press opens the message menu', async ({ browser }) => {
  const errors: string[] = [];
  const p = await person(
    await browser.newContext({ viewport: { width: 390, height: 800 }, locale: 'th-TH', hasTouch: true }),
    errors,
  );
  await p.goto('/');
  await onboard(p, 'ต้น');
  await p.getByLabel('ชื่อบ้าน').fill('บ้านกดค้าง');
  await p.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await p.getByRole('button', { name: 'สร้างบ้าน' }).click();
  // The connection badge lives inside the closed mobile drawer.
  await expect(p.getByText('เชื่อมต่อแล้ว')).toBeAttached();
  await p.getByRole('button', { name: 'แชท', exact: true }).click();
  const chat = p.locator('.chat');
  await chat.getByRole('button', { name: /ห้องรวม/ }).click();
  await chat.getByLabel('ข้อความ').fill('กดค้างที่ฉัน');
  await chat.getByRole('button', { name: 'ส่ง' }).click();
  const li = msg(p, 'กดค้างที่ฉัน');
  await expect(li).toBeVisible();
  const box = (await li.boundingBox())!;
  await li.dispatchEvent('pointerdown', {
    pointerType: 'touch',
    pointerId: 7,
    isPrimary: true,
    clientX: box.x + 60,
    clientY: box.y + 10,
    bubbles: true,
  });
  await expect(p.getByRole('dialog', { name: 'เมนูข้อความ' })).toBeVisible({ timeout: 3000 });
  await p.getByRole('dialog', { name: 'เมนูข้อความ' }).getByRole('button', { name: 'ลบข้อความ' }).click();
  await p.getByRole('button', { name: 'ลบเลย?' }).click();
  await expect(li).toHaveCount(0);
  expect(errors).toEqual([]);
});
