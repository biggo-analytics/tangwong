import { expect, type Locator, type Page, test } from '@playwright/test';
import { closePeople, pickRoomItem, skipScreenShareOnLinuxWebkit, twoInHouse } from './helpers';

test.afterEach(closePeople);

async function enter(page: Page, online: boolean) {
  await pickRoomItem(page.locator('.meetcard'), 'นั่งในห้อง');
  const hud = page.getByRole('region', { name: 'ห้องประชุม (ในห้อง)' });
  if (!online) return hud;
  await hud.getByRole('button', { name: 'ออนไลน์', exact: true }).click();
  return page.getByRole('region', { name: 'ห้องประชุม', exact: true });
}

async function tools(room: Locator) {
  await room.getByRole('button', { name: 'เครื่องมือประชุม', exact: true }).click();
  return room.getByRole('region', { name: 'เครื่องมือประชุม', exact: true });
}

test('a reviewed flow appears on the other whiteboard and recent room chat is grouped by source', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านลองแผนผัง', undefined, 'v1');
  const roomA = await enter(a, false);
  const roomB = await enter(b, true);
  await expect(roomA).toContainText('2 คน');
  await roomB.getByRole('tab', { name: 'ไวท์บอร์ด' }).click();
  const review = await tools(roomB);
  await expect(review).toContainText('ยังไม่มีข้อความในช่วงนี้');
  const editor = await tools(roomA);
  await editor.getByRole('button', { name: 'แผนผัง', exact: true }).click();
  const text = editor.getByLabel(/ขั้นตอนแผนผัง/);
  await text.fill('ขอสิทธิ์ จากนั้นทดสอบ แล้วค่อยเปิดใช้');
  await editor.getByRole('button', { name: 'แยกคำเชื่อม' }).click();
  await expect(text).toHaveValue('ขอสิทธิ์\nทดสอบ\nเปิดใช้');
  await text.fill('ขอสิทธิ์\nทดสอบ iOS\nเปิดใช้');
  const flow = 'ขอสิทธิ์ → ทดสอบ iOS → เปิดใช้';
  const board = roomB.getByRole('img', { name: flow, exact: true });
  await expect(editor.getByRole('img', { name: flow })).toBeVisible();
  await expect(board).toHaveCount(0);
  await editor.getByRole('button', { name: 'แชร์แผนผังในแชทห้อง' }).click();
  await expect(board).toBeVisible();
  await expect(editor.getByRole('button', { name: 'แชร์ในแชทแล้ว' })).toBeDisabled();
  await roomB.locator('summary').filter({ hasText: 'แผนผังจากแชท' }).click();
  await expect(board).toBeHidden();
  await expect(roomB.locator('.meet-board canvas')).toBeVisible();
  await expect(review).toContainText(flow);

  await roomA.getByRole('tab', { name: /แชท/ }).click();
  const chat = roomA.getByLabel('ข้อความถึงทุกคนในห้อง');
  for (const line of ['ตกลงใช้วันไหน', 'มติเปิดใช้วันศุกร์']) {
    await chat.fill(line);
    await chat.press('Enter');
    await expect(review).toContainText(line);
  }
  await review.getByLabel('ย้อนดูแชทห้องนี้').selectOption('30');
  await expect(review.locator('details').filter({ hasText: 'คำถาม' })).toContainText('ตกลงใช้วันไหน');
  await expect(review.locator('details').filter({ hasText: 'ข้อสรุป' })).toContainText('มติเปิดใช้วันศุกร์');
  expect(errors).toEqual([]);
});

test('screen share markers and private edits survive stopping the share and produce numbered instructions', async ({
  browser,
}) => {
  skipScreenShareOnLinuxWebkit();
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านสอนงาน', undefined, 'v1');
  const roomA = await enter(a, true);
  const roomB = await enter(b, false);
  await roomB.getByRole('tab', { name: /แชท/ }).click();
  const chat = roomB.getByRole('list', { name: 'ข้อความในห้องประชุม' });
  const editor = await tools(roomA);
  await editor.getByRole('button', { name: 'คู่มือ', exact: true }).click();
  const stamp = editor.getByRole('button', { name: 'ปักเวลาขณะสาธิต' });
  await expect(stamp).toHaveCount(0);
  const share = roomA.getByRole('button', { name: 'แชร์จอ', exact: true });
  await share.click();
  await stamp.click();
  const text = editor.getByLabel(/ขั้นตอนคู่มือ/);
  const send = editor.getByRole('button', { name: 'แชร์คู่มือในแชทห้อง' });
  await expect(text).toHaveValue(/^\[\d{2}:\d{2}\]$/);
  await expect(send).toBeDisabled();
  const mark = await text.inputValue();
  await text.fill(`${mark} เปิดหน้าเว็บ\nกดบันทึก`);
  await share.click();
  await expect(stamp).toHaveCount(0);
  await expect(chat).not.toContainText('เปิดหน้าเว็บ');
  await send.click();
  await expect(chat).toContainText(`[คู่มือ] 1) ${mark} เปิดหน้าเว็บ · 2) กดบันทึก`);
  expect(errors).toEqual([]);
});
