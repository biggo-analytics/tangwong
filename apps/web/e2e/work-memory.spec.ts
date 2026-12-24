import { expect, type Page, test } from '@playwright/test';
import { closePeople, pickRoomItem, twoInHouse } from './helpers';

test.afterEach(closePeople);

async function enterTracker(page: Page) {
  await pickRoomItem(page.locator('.meetcard'), 'นั่งในห้อง');
  const room = page.getByRole('region', { name: 'ห้องประชุม (ในห้อง)' });
  await room.getByRole('button', { name: 'ติดตามงาน', exact: true }).click();
  const tracker = room.getByRole('region', { name: 'ติดตามงานรายวัน', exact: true });
  await expect(tracker).toBeVisible();
  return tracker;
}

test('incident reports retain both owners’ findings after a handover and the solution is searchable', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านรับช่วงแก้ปัญหา', undefined, 'v1');
  const first = await enterTracker(a);
  const second = await enterTracker(b);
  const title = 'เข้าใช้งานบน iOS ไม่ได้';
  const initial = first.getByRole('article').filter({ hasText: title });
  const successor = second.getByRole('article').filter({ hasText: title });
  const report = 'บันทึกความคืบหน้า';
  const findings = 'สิ่งที่ลองและผลที่ตรวจพบ';

  await first.getByRole('button', { name: 'เปิดห้องเหตุขัดข้อง' }).click();
  await first.getByLabel('ชื่อเหตุขัดข้อง').fill(title);
  await first.getByLabel('อาการและผลกระทบ').fill('กลุ่มทดสอบเปิดแอปไม่ได้');
  await first.getByRole('button', { name: 'เปิดเหตุ', exact: true }).click();
  await expect(successor).toContainText('ต้น');
  await initial.getByRole('button', { name: report }).click();
  await initial.getByLabel(findings).fill('ตรวจพบสิทธิ์หมดอายุ');
  await initial.getByLabel('ขั้นตอนถัดไป').fill('ขอสิทธิ์ทดสอบใหม่');
  await initial.getByRole('button', { name: 'บันทึกผล' }).click();
  await expect(successor).toContainText('ตรวจพบสิทธิ์หมดอายุ');
  await expect(initial).toContainText('ตรวจพบสิทธิ์หมดอายุ');

  await initial.getByRole('button', { name: 'ส่งต่องานก่อนลา' }).click();
  await initial.getByLabel('ผู้รับช่วงต่อ').selectOption({ label: 'แพรว' });
  await initial.getByLabel('ขั้นตอนต่อไปและลิงก์เอกสาร').fill('ทดสอบซ้ำหลังได้รับสิทธิ์');
  await initial.getByRole('button', { name: 'ส่งให้รับช่วง' }).click();
  await expect(successor).toContainText('ทดสอบซ้ำหลังได้รับสิทธิ์');
  // A request alone must not transfer editing rights.
  await expect(successor.getByRole('button', { name: report })).toHaveCount(0);
  await expect(initial.getByRole('button', { name: report })).toBeVisible();
  await successor.getByRole('button', { name: 'รับช่วงต่อ', exact: true }).click();
  await expect(successor.getByRole('button', { name: report })).toBeEnabled();
  await expect(initial).toContainText('แพรว');
  await expect(initial.getByRole('button', { name: report })).toHaveCount(0);

  const solution = 'ต่ออายุสิทธิ์แล้วทดสอบผ่าน';
  await successor.getByRole('button', { name: report }).click();
  await successor.getByLabel('สถานะงาน').selectOption('done');
  await successor.getByLabel(findings).fill(solution);
  await successor.getByRole('button', { name: 'บันทึกผล' }).click();
  await expect(initial).toContainText(solution);
  await successor.getByRole('button', { name: /ดูประวัติ/ }).click();
  await successor.getByRole('button', { name: 'สร้างร่างรายงาน' }).click();
  const draft = successor.getByLabel('ร่างรายงานเหตุขัดข้อง');
  await expect(draft).toHaveValue(/ตรวจพบสิทธิ์หมดอายุ/);
  await expect(draft).toHaveValue(/ต่ออายุสิทธิ์แล้วทดสอบผ่าน/);

  // Verify the previous owner's search results, not the matching card that is already on screen.
  await first.getByRole('button', { name: 'ค้นความจำออฟฟิศ' }).click();
  await first.getByLabel('คำถามหรือคำค้น').fill('เคยเจอปัญหา iOS ไหม ใครแก้');
  await first.getByRole('button', { name: 'ค้นหา', exact: true }).click();
  const source = a.getByRole('button', { name: 'ดูที่มาและวิธีที่ลอง' });
  const answers = first.getByRole('article').filter({ has: source });
  await expect(answers).toContainText(title);
  await expect(answers).toContainText(solution);
  await expect(answers).toContainText('แพรว');
  await source.click();
  await expect(answers).toContainText('ตรวจพบสิทธิ์หมดอายุ');
  expect(errors).toEqual([]);
});
