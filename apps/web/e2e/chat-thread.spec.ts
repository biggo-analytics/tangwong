import { expect, type Page, test } from '@playwright/test';
import { closePeople, onboard, person, twoInHouse } from './helpers';

test.afterEach(closePeople);
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

async function openChat(p: Page) {
  await p.getByRole('button', { name: /^แชท/ }).click();
  await expect(p.locator('.chat').getByLabel('ข้อความ')).toBeVisible();
}
const msg = (p: Page, text: string) => p.locator('.chat ol > li', { hasText: text });

test('reply in a thread: panel, summary under the parent, also-to-room, files, reactions, follow and the threads list', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเธรด');
  await openChat(a);
  await openChat(b);
  const chatA = a.locator('.chat');

  await chatA.getByLabel('ข้อความ').fill('ใครว่างช่วยดูสไลด์หน่อย');
  await chatA.getByLabel('ข้อความ').press('Enter');
  await expect(msg(b, 'ใครว่างช่วยดูสไลด์')).toBeVisible();

  // the menu has the thread item; the panel opens over the right of the chat panel
  await msg(b, 'ใครว่างช่วยดูสไลด์').click({ button: 'right' });
  await b.getByRole('dialog', { name: 'เมนูข้อความ' }).getByRole('button', { name: 'ตอบในเธรด' }).click();
  const panelB = b.getByRole('complementary', { name: 'เธรด' });
  await expect(panelB).toBeVisible();
  await expect(panelB).toContainText('ใครว่างช่วยดูสไลด์');
  await expect(panelB).toContainText('ยังไม่มีคำตอบ');
  await panelB.getByLabel('ตอบในเธรด').fill('ผมดูให้ครับ');
  await panelB.getByLabel('ตอบในเธรด').press('Enter');
  await expect(panelB.locator('.tlist li', { hasText: 'ผมดูให้ครับ' })).toBeVisible();
  await expect(panelB).toContainText('1 ตอบกลับ');
  await b.waitForTimeout(500);

  // the reply is not in the room list; the parent shows "1 ตอบกลับ" with the replier
  await expect(msg(a, 'ผมดูให้ครับ')).toHaveCount(0);
  const sum = msg(a, 'ใครว่างช่วยดูสไลด์').locator('.thsum');
  await expect(sum).toContainText('1 ตอบกลับ');

  // A is the author of the parent, so the thread is followed and shows unread in ภาพรวม
  await expect(chatA.getByRole('button', { name: /^เธรด/ })).toContainText('1');
  await chatA.getByRole('button', { name: /^เธรด/ }).click();
  await expect(chatA.locator('.orow')).toContainText('ใครว่างช่วยดูสไลด์');
  await expect(chatA.locator('.orow .cbadge')).toHaveText('1');
  await a.waitForTimeout(500);
  await chatA.locator('.orow').click();
  const panelA = a.getByRole('complementary', { name: 'เธรด' });
  await expect(panelA.locator('.tlist li', { hasText: 'ผมดูให้ครับ' })).toBeVisible();
  // opened: read
  await expect(chatA.getByRole('button', { name: /^เธรด/ }).locator('.cbadge')).toHaveCount(0);

  // A answers, ticking "ส่งไปที่ห้องด้วย": it shows in the thread and in the room
  await panelA.getByLabel('ส่งไปที่ห้องด้วย').check();
  await panelA.getByLabel('ตอบในเธรด').fill('ขอบคุณมาก');
  await panelA.getByLabel('ตอบในเธรด').press('Enter');
  await expect(panelA.locator('.tlist li', { hasText: 'ขอบคุณมาก' })).toBeVisible();
  await expect(msg(a, 'ขอบคุณมาก')).toBeVisible();
  await expect(msg(b, 'ขอบคุณมาก')).toBeVisible();
  await expect(panelB.locator('.tlist li', { hasText: 'ขอบคุณมาก' })).toBeVisible();

  // a picture pasted into the thread waits as a chip, then goes into the thread (not the room)
  await panelB.getByLabel('ตอบในเธรด').evaluate((el, b64) => {
    const bytes = Uint8Array.from(atob(b64 as string), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], 'รูปในเธรด.png', { type: 'image/png' }));
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, PNG.toString('base64'));
  await expect(panelB.locator('.cchip')).toHaveCount(1);
  await expect(panelB.locator('.cchip')).toContainText('ยังไม่ได้ส่ง');
  await panelB.getByRole('button', { name: 'ส่ง' }).click();
  await expect(panelB.locator('.tlist .fmsg')).toHaveCount(1);
  await expect(panelA.locator('.tlist .fmsg')).toHaveCount(1);
  await expect(chatA.locator('ol .fmsg')).toHaveCount(0);

  // reactions and the menu work on a reply (no thread item there: it is the thread)
  await panelA.locator('.tlist li', { hasText: 'ผมดูให้ครับ' }).click({ button: 'right' });
  const menu = a.getByRole('dialog', { name: 'เมนูข้อความ' });
  await expect(menu.getByRole('button', { name: 'ตอบในเธรด' })).toHaveCount(0);
  await menu.getByRole('button', { name: 'เพิ่มรีแอ็กชัน' }).click();
  await a.getByRole('dialog', { name: 'เลือกอีโมจิ' }).getByRole('button', { name: '🙏' }).first().click();
  await expect(panelB.locator('.tlist li', { hasText: 'ผมดูให้ครับ' }).locator('.rx', { hasText: '🙏' })).toBeVisible();

  // follow: B turns the bell off and on again
  const bell = panelB.getByRole('button', { name: 'เลิกรับแจ้งเตือนเธรดนี้' });
  await expect(bell).toBeVisible();
  await bell.click();
  await expect(panelB.getByRole('button', { name: 'รับแจ้งเตือนเมื่อมีคำตอบใหม่' })).toBeVisible();
  await panelB.getByRole('button', { name: 'รับแจ้งเตือนเมื่อมีคำตอบใหม่' }).click();
  await expect(panelB.getByRole('button', { name: 'เลิกรับแจ้งเตือนเธรดนี้' })).toBeVisible();

  // close, and the summary opens it again
  await panelB.getByRole('button', { name: 'ปิดเธรด' }).click();
  await expect(panelB).toHaveCount(0);
  await msg(b, 'ใครว่างช่วยดูสไลด์').locator('.thsum').click();
  await expect(b.getByRole('complementary', { name: 'เธรด' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('on a phone the thread covers the chat panel', async ({ browser }) => {
  const errors: string[] = [];
  const p = await person(await browser.newContext({ viewport: { width: 390, height: 800 }, locale: 'th-TH' }), errors);
  await p.goto('/');
  await onboard(p, 'ต้น');
  await p.getByLabel('ชื่อบ้าน').fill('บ้านเธรดมือถือ');
  await p.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await p.getByRole('button', { name: 'สร้างบ้าน' }).click();
  // The connection badge lives inside the closed mobile drawer.
  await expect(p.getByText('เชื่อมต่อแล้ว')).toBeAttached();
  await p.getByRole('button', { name: 'แชท', exact: true }).click();
  const chat = p.locator('.chat');
  await chat.getByRole('button', { name: /ห้องรวม/ }).click();
  await chat.getByLabel('ข้อความ').fill('คุยเรื่องแผนไตรมาส');
  await chat.getByLabel('ข้อความ').press('Enter');
  await expect(msg(p, 'คุยเรื่องแผนไตรมาส')).toBeVisible();
  const box = (await msg(p, 'คุยเรื่องแผนไตรมาส').boundingBox())!;
  await msg(p, 'คุยเรื่องแผนไตรมาส').dispatchEvent('pointerdown', {
    pointerType: 'touch',
    pointerId: 3,
    isPrimary: true,
    clientX: box.x + 40,
    clientY: box.y + 10,
    bubbles: true,
  });
  await p
    .getByRole('dialog', { name: 'เมนูข้อความ' })
    .getByRole('button', { name: 'ตอบในเธรด' })
    .click({ timeout: 4000 });
  const panel = p.getByRole('complementary', { name: 'เธรด' });
  await expect(panel).toBeVisible();
  const pb = (await panel.boundingBox())!;
  const cb = (await chat.boundingBox())!;
  expect(pb.width).toBeGreaterThan(cb.width - 4);
  await panel.getByLabel('ตอบในเธรด').fill('ตอบจากมือถือ');
  await panel.getByRole('button', { name: 'ส่ง' }).click();
  await expect(panel.locator('.tlist li', { hasText: 'ตอบจากมือถือ' })).toBeVisible();
  await panel.getByRole('button', { name: 'ปิดเธรด' }).click();
  await expect(panel).toHaveCount(0);
  expect(errors).toEqual([]);
});
