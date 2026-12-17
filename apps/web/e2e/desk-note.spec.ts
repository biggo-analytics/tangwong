import { expect, type Page, test } from '@playwright/test';
import { isDeskItem, planById, prefabById } from '@tangwong/protocol';
import { closePeople, pickRoomItem, settledView, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** Use the room directory to enter the furnished office, then tap the same chair on both maps. */
async function openDesk(page: Page) {
  const view = page.getByRole('combobox', { name: 'มุมมองบ้าน' });
  await view.selectOption('simple');
  const room = page.locator('.simple-room', { hasText: 'ออฟฟิศ' });
  await room.click();
  await expect(room).toHaveAttribute('aria-current', 'location');
  await view.selectOption('map');
  await expect(page.locator('#wc')).toBeVisible();
  await expect(page.locator('.loc b')).toContainText('ออฟฟิศ');
  const office = planById('office-wing', 'v2')!.rooms.find((r) => r.prefab === 'office-8')!;
  const chair = prefabById('office-8')!.pieces.filter((p) => isDeskItem(p.item))[5]!;
  const camera = await settledView(page.locator('#wc'));
  const [left, top, scale] = camera.split(',').map(Number) as [number, number, number];
  await page.mouse.click(
    left + (office.x * 16 + chair.dx + chair.w / 2) * scale,
    top + (office.y * 16 + chair.dy - chair.h / 2) * scale,
  );
  return page.locator('[data-desk-card]');
}

test('a desk note sent offline opens the private conversation and its linked standup task on return', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านฝากงานที่โต๊ะ', undefined, 'v2', true);
  const desk = await openDesk(a);
  await desk.getByRole('button', { name: 'จองเป็นโต๊ะประจำ' }).click();
  await desk.getByRole('button', { name: 'ยืนยันจอง' }).click();
  await expect(b.locator('#wc')).toHaveAttribute('data-desks', /^\d+:ต้น:$/);
  const ctx = a.context();
  const url = a.url();
  await a.close();
  await expect(b.locator('.person-btn', { hasText: 'ต้น' })).toHaveCount(0);

  const title = 'ตรวจสิทธิ์เข้าใช้งาน';
  const blocker = 'บัญชีทดสอบหมดอายุ';
  const body = 'กลับมาแล้วช่วยตรวจงานนี้ด้วยนะ';
  await pickRoomItem(b.locator('.meetcard').first(), 'นั่งในห้อง');
  const room = b.getByRole('region', { name: 'ห้องประชุม (ในห้อง)' });
  await room.getByRole('button', { name: 'ติดตามงาน', exact: true }).click();
  const tracker = room.getByRole('region', { name: 'ติดตามงานรายวัน' });
  await tracker.getByRole('button', { name: /เพิ่มแผนเช้า/ }).click();
  await tracker.getByLabel('งานที่รับผิดชอบ').fill(title);
  await tracker.getByLabel('อุปสรรคตอนเริ่ม').fill(blocker);
  await tracker.getByRole('button', { name: 'ยืนยันแผนเช้า' }).click();
  await expect(tracker.getByRole('article').filter({ hasText: title })).toContainText(blocker);
  await room.getByRole('button', { name: 'ออก', exact: true }).click();
  await expect(room).toHaveCount(0);

  const offline = await openDesk(b);
  await expect(offline).toContainText('ต้นไม่อยู่ นั่งแทนได้');
  await offline.getByRole('button', { name: 'ฝากข้อความที่โต๊ะ' }).click();
  const note = b.getByRole('dialog', { name: 'ฝากข้อความถึงต้น' });
  await note.getByLabel('ข้อความฝากที่โต๊ะ').fill(body);
  await note.getByRole('button', { name: 'แนบงานจากสแตนด์อัป' }).click();
  await note.getByLabel('งานที่เกี่ยวข้อง').selectOption({ label: `แพรว · ${title}` });
  await note.getByRole('button', { name: 'ส่งข้อความส่วนตัว' }).click();
  await note.getByRole('button', { name: 'ยืนยันส่งถึงต้น' }).click();
  await expect(note).toHaveCount(0);

  const returned = await ctx.newPage();
  returned.on('pageerror', (e) => errors.push(e.message));
  await returned.goto(url);
  const badge = returned.getByRole('button', { name: 'ข้อความฝากที่โต๊ะจาก 1 คน' });
  await expect(badge).toBeVisible();
  await badge.click();
  const chat = returned.locator('.chat');
  await expect(chat.getByPlaceholder('ข้อความถึง แพรว')).toBeVisible();
  const messages = chat.locator('ol');
  await expect(messages).toContainText(body);
  await expect(messages).toContainText(title);
  await expect(badge).toHaveCount(0);
  // The blocker comes from the linked task. Only its title travels in the message.
  await expect(messages).not.toContainText(blocker);
  await messages.getByRole('button', { name: 'ดูสถานะงาน' }).click();
  await expect(messages).toContainText(blocker);
  await chat.getByRole('button', { name: /ห้องรวม/ }).click();
  await expect(chat.getByPlaceholder('ข้อความถึง # ห้องรวม')).toBeVisible();
  await expect(messages).not.toContainText(body);
  expect(errors).toEqual([]);
});
