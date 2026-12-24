import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

async function openChat(p: Page) {
  await p.getByRole('button', { name: /^แชท/ }).click();
  await expect(p.locator('.chat').getByLabel('ข้อความ')).toBeVisible();
}

test('the chat opens full page with three columns, a remembered message size, and Esc goes back', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านแชทเต็ม');
  await a.setViewportSize({ width: 1280, height: 800 });
  await openChat(a);
  await openChat(b);
  const chatA = a.locator('.chat');
  await chatA.getByLabel('ข้อความ').fill('สรุปประชุมเมื่อวาน');
  await chatA.getByLabel('ข้อความ').press('Enter');
  await expect(b.locator('.chat ol > li', { hasText: 'สรุปประชุมเมื่อวาน' })).toBeVisible();

  // the side panel is narrower than the window; the full page fills it
  const panel = await chatA.boundingBox();
  await chatA.getByRole('button', { name: 'ขยายเต็มหน้า' }).click();
  await expect(a.locator('.chat.full')).toBeVisible();
  const full = await a.locator('.chat.full').boundingBox();
  expect(full!.width).toBeGreaterThan(panel!.width + 100);
  // it fills the map area (all but the 14px margins), not just the old panel width
  const world = await a.locator('.world').first().boundingBox();
  expect(full!.width).toBeGreaterThan(world!.width - 40);
  // the list is on the left, with the house chat, and the conversation beside it
  await expect(a.locator('.chat.full .chat-list')).toBeVisible();
  await expect(a.locator('.chat.full .chat-conv ol.msgs, .chat.full .chat-conv ol').first()).toBeVisible();

  // a thread opens as the right column, beside the messages, and can be closed
  await a.locator('.chat ol > li', { hasText: 'สรุปประชุมเมื่อวาน' }).click({ button: 'right' });
  await a.getByRole('dialog', { name: 'เมนูข้อความ' }).getByRole('button', { name: 'ตอบในเธรด' }).click();
  const thread = a.getByRole('complementary', { name: 'เธรด' });
  await expect(thread).toBeVisible();
  const list = await a.locator('.chat.full .chat-conv > ol').first().boundingBox();
  const tb = await thread.boundingBox();
  expect(list!.x + list!.width).toBeLessThanOrEqual(tb!.x + 1);
  await thread.getByRole('button', { name: /ปิด/ }).first().click();
  await expect(thread).toHaveCount(0);

  // message size: four choices, applied at once and kept on this device
  const text = a.locator('.chat ol > li > div', { hasText: 'สรุปประชุมเมื่อวาน' });
  await expect(text).toHaveCSS('font-size', '13px');
  await a.locator('.chat.full').getByRole('button', { name: 'ขนาดตัวอักษร' }).click();
  await a.locator('.chat.full .fsz').getByRole('button', { name: 'ตัวอักษรขนาด 4 จาก 4' }).click();
  await expect(text).toHaveCSS('font-size', '19px');
  expect(await a.evaluate(() => localStorage.getItem('tw.chat.fs'))).toBe('3');

  // Esc goes back to the side panel over the map, and the size stays in the normal chat
  await a.keyboard.press('Escape');
  await expect(a.locator('.chat.full')).toHaveCount(0);
  await expect(a.locator('.chat')).toBeVisible();
  await expect(text).toHaveCSS('font-size', '19px');
  // the minimise button does the same
  await a.locator('.chat').getByRole('button', { name: 'ขยายเต็มหน้า' }).click();
  await a.locator('.chat').getByRole('button', { name: 'ย่อแชทกลับ' }).click();
  await expect(a.locator('.chat.full')).toHaveCount(0);

  // a reload still has the size
  await a.reload();
  await openChat(a);
  await expect(a.locator('.chat ol > li > div', { hasText: 'สรุปประชุมเมื่อวาน' })).toHaveCSS('font-size', '19px');
  expect(errors).toEqual([]);
});

test('on a phone the chat has the message size but no full page button', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านแชทมือถือ');
  await a.setViewportSize({ width: 390, height: 800 });
  await a.getByRole('button', { name: 'แชท', exact: true }).click();
  const chat = a.locator('.chat');
  await chat.getByRole('button', { name: /ห้องรวม/ }).click();
  await chat.getByRole('button', { name: 'ขนาดตัวอักษร' }).click();
  await expect(chat.getByRole('button', { name: 'ตัวอักษรขนาด 3 จาก 4' })).toBeVisible();
  await expect(chat.getByRole('button', { name: 'ขยายเต็มหน้า' })).toHaveCount(0);
  expect(errors).toEqual([]);
});
