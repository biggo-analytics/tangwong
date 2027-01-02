import { expect, type Locator, test } from '@playwright/test';
import { closePeople, onboard, person } from './helpers';

test.afterEach(closePeople);

const portrait = { width: 320, height: 568 };
const landscape = { width: 568, height: 320 };

async function usableList(list: Locator) {
  await expect(list).toBeInViewport({ ratio: 0.99 });
  await expect.poll(() => list.evaluate((el) => el.clientHeight)).toBeGreaterThan(48);
}

async function longPress(line: Locator) {
  await expect(line).toBeInViewport();
  const box = (await line.boundingBox())!;
  await line.dispatchEvent('pointerdown', {
    pointerType: 'touch',
    clientX: box.x + box.width / 2,
    clientY: box.y + box.height / 2,
    bubbles: true,
  });
}

test('phone chat keeps the room, menus and thread usable through rotation and keyboard resize', async ({ browser }) => {
  const errors: string[] = [];
  const p = await person(
    await browser.newContext({ viewport: portrait, isMobile: true, hasTouch: true, locale: 'th-TH' }),
    errors,
  );
  await p.goto('/');
  await onboard(p, 'ต้น');
  await p.getByLabel('ชื่อบ้าน').fill('บ้านแชทจอเล็ก');
  await p.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await p.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(p.getByText('เชื่อมต่อแล้ว')).toBeAttached();
  await p.getByRole('button', { name: 'แชท', exact: true }).click();
  const chat = p.locator('.chat');
  await usableList(chat.locator('.chat-scroll'));
  await p.setViewportSize(landscape);
  await usableList(chat.locator('.chat-scroll'));
  await chat.getByRole('button', { name: /ห้องรวม/ }).click();
  const messages = chat.locator('ol');
  const compose = chat.getByLabel('ข้อความ', { exact: true });
  const send = chat.getByRole('button', { name: 'ส่ง', exact: true });
  await usableList(messages);
  await p.setViewportSize(portrait);
  const title = chat.locator('.chat-options .ctitle h3');
  await expect(title).toHaveText('ห้องรวม');
  await expect
    .poll(() => title.evaluate((el) => el.clientWidth > 0 && el.scrollWidth <= el.clientWidth), {
      message: 'Room title fits beside help',
    })
    .toBe(true);
  await expect(chat.getByRole('button', { name: 'คู่มือเรื่องนี้' })).toBeInViewport({ ratio: 0.99 });
  await compose.fill('ก่อนหมุนจอ\n'.repeat(8));
  await send.click();
  await compose.fill('ลองหมุนจอ');
  await expect(send).toBeInViewport({ ratio: 1 });
  await send.click();
  const line = messages.getByText('ลองหมุนจอ');
  await expect(line).toBeInViewport();
  await p.setViewportSize(landscape);

  // A long menu scrolls internally. Both it and the emoji picker stay on screen as the panel changes size.
  await longPress(line);
  const menu = p.getByRole('dialog', { name: 'เมนูข้อความ' });
  await expect(menu).toBeInViewport({ ratio: 0.99 });
  const last = menu.getByRole('button', { name: 'ลบข้อความ' });
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport({ ratio: 0.99 });
  await menu.getByRole('button', { name: 'เพิ่มรีแอ็กชัน' }).click();
  const picker = p.getByRole('dialog', { name: 'เลือกอีโมจิ' });
  await p.setViewportSize(portrait);
  await expect(picker).toBeInViewport({ ratio: 0.99 });
  await p.setViewportSize({ width: 844, height: 390 });
  await expect(picker).toBeInViewport({ ratio: 0.99 });
  await picker.getByLabel('ค้นหาอีโมจิ').fill('มะม่วง');
  await picker.getByRole('button', { name: '🥭' }).click();
  await expect(messages.locator('.rx', { hasText: '🥭' })).toBeVisible();
  // the newest line grew by the reaction and the list stays at its end
  await expect(line).toBeInViewport({ ratio: 1 });
  await longPress(line);
  await menu.getByRole('button', { name: 'ตอบในเธรด' }).click();

  const thread = p.getByRole('complementary', { name: 'เธรด' });
  const reply = thread.getByLabel('ตอบในเธรด');
  await p.setViewportSize(portrait);
  await reply.fill('ตอบจากมือถือ');
  // A visual keyboard may leave the layout viewport and its media queries unchanged.
  const keyboard = await p.addStyleTag({ content: ':root { --app-height: 246px !important; }' });
  await usableList(thread.locator('.tlist'));
  await expect(reply).toHaveValue('ตอบจากมือถือ');
  await expect(thread.getByRole('button', { name: 'ส่ง' })).toBeInViewport({ ratio: 1 });
  await thread.getByRole('button', { name: 'ส่ง' }).click();
  await longPress(thread.getByText('ตอบจากมือถือ'));
  await expect(menu).toBeInViewport({ ratio: 0.99 });
  await p.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await thread.getByRole('button', { name: 'ปิดเธรด' }).click();

  const draft = 'ข้อความหลายบรรทัด\n'.repeat(8);
  await compose.fill(draft);
  await chat.locator('input[type="file"]').setInputFiles(
    Array.from({ length: 5 }, (_, i) => ({
      name: `file-${i}.txt`,
      mimeType: 'text/plain',
      buffer: Buffer.from('test'),
    })),
  );
  await expect(chat.locator('.cchip')).toHaveCount(5);
  await usableList(messages);
  await expect(compose).toBeInViewport({ ratio: 1 });
  await expect(send).toBeInViewport({ ratio: 1 });
  await expect.poll(() => send.evaluate((el) => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(246);
  await keyboard.evaluate((el) => el.parentNode?.removeChild(el));
  await expect(compose).toHaveValue(draft);
  await chat.getByRole('button', { name: 'ปิดแชท' }).click();
  await expect(chat).toHaveCount(0);
  expect(errors).toEqual([]);
});
