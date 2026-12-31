import { expect, test } from '@playwright/test';
import { closePeople, gamesTab, houseTool, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('private live tables protect spectators and invited members can resume a correspondence game', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเกมข้ามวัน');
  await houseTool(a, 'จัดวง');
  const manager = a.getByRole('dialog', { name: 'จัดวงในบ้าน' });
  await manager.getByRole('button', { name: 'เพิ่มวงโอเอ็กซ์' }).click();
  const editor = a.getByRole('dialog', { name: 'เปิดวงโอเอ็กซ์ใหม่' });
  await editor.getByLabel('ชื่อวง').fill('วงหลังบ้าน');
  await editor.locator('summary', { hasText: 'สิทธิ์เข้าวง' }).click();
  await editor.getByRole('checkbox', { name: 'วงส่วนตัว', exact: true }).check();
  await editor.getByRole('button', { name: 'เปิดวง', exact: true }).click();
  await expect(manager.locator('.tlist li', { hasText: 'วงหลังบ้าน' })).toContainText('ส่วนตัว');
  const galleryB = await gamesTab(b);
  const locked = galleryB.locator('article.wong', { hasText: 'วงหลังบ้าน' });
  await expect(locked.getByRole('button', { name: 'เข้าวงหลังบ้าน' })).toBeDisabled();
  await manager.getByRole('button', { name: 'แก้กติกา วงหลังบ้าน' }).click();
  const change = a.getByRole('dialog', { name: 'แก้วงหลังบ้าน' });
  await change.locator('summary', { hasText: 'สิทธิ์เข้าวง' }).click();
  await change.getByRole('checkbox', { name: 'แพรว', exact: true }).check();
  await change.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(manager).toBeVisible();
  await expect(locked.getByRole('button', { name: 'เข้าวงหลังบ้าน' })).toBeEnabled();
  await a.keyboard.press('Escape');
  const galleryA = await gamesTab(a);
  for (const gallery of [galleryA, galleryB]) await gallery.getByRole('button', { name: /เล่นข้ามวัน/ }).click();
  const first = a.getByRole('dialog', { name: 'เกมข้ามวัน', exact: true });
  const second = b.getByRole('dialog', { name: 'เกมข้ามวัน', exact: true });
  await first.getByRole('button', { name: 'ชวนเล่น', exact: true }).click();
  await first.getByRole('checkbox', { name: 'แพรว', exact: true }).check();
  await first.getByRole('button', { name: 'ส่งคำชวน' }).click();
  await expect(first.locator('.club-box')).toContainText('ตอบรับแล้ว 1/2');
  await second.getByRole('button', { name: 'ตอบรับ', exact: true }).click();
  await expect(first.locator('.club-play')).toContainText('ถึงตาคุณ');
  await first.getByRole('button', { name: 'ช่อง 5 ว่าง' }).click();
  await expect(second.locator('.club-play')).toContainText('ถึงตาคุณ');
  await b.keyboard.press('Escape');
  await (await gamesTab(b)).getByRole('button', { name: /เล่นข้ามวัน/ }).click();
  await expect(second.getByRole('button', { name: 'ช่อง 5 X' })).toBeDisabled();
  await second.getByRole('button', { name: 'ช่อง 1 ว่าง' }).click();
  await expect(first.getByRole('button', { name: 'ช่อง 1 O' })).toHaveText('O');
  expect(errors).toEqual([]);
});
