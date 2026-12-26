import { expect, type Locator, type Page, test } from '@playwright/test';
import { dayKey } from '@tangwong/meeting';
import { closePeople, openActivity, pickRoomItem, twoInHouse } from './helpers';

test.afterEach(closePeople);

const tracker = (parent: Locator) => parent.getByRole('region', { name: 'ติดตามงานรายวัน', exact: true });

async function enterStandup(page: Page) {
  await pickRoomItem(page.locator('.meetcard'), 'นั่งในห้อง');
  const room = page.getByRole('region', { name: 'ห้องประชุม (ในห้อง)' });
  await room.getByRole('button', { name: 'ติดตามงาน', exact: true }).click();
  await expect(tracker(room)).toBeVisible();
  return tracker(room);
}

test('a morning plan keeps its evening report and helper across carry-over, reload and completion from My work', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านตามงานรายวัน', undefined, 'v1');
  const morning = await enterStandup(a);
  const teammate = await enterStandup(b);
  const title = 'ทดสอบเข้าสู่ระบบบนมือถือ';
  const due = dayKey(Date.now() + 2 * 86_400_000);
  const task = (panel: Locator) => panel.getByRole('article').filter({ hasText: title });
  const owner = task(morning);
  const peer = task(teammate);

  await morning.getByRole('button', { name: /เพิ่มแผนเช้า/ }).click();
  await morning.getByLabel('งานที่รับผิดชอบ').fill(title);
  await morning.getByLabel('กำหนดส่ง').fill(due);
  await morning.getByLabel('เวลาส่ง (เวลาไทย)').fill('16:30');
  await morning.getByLabel('อุปสรรคตอนเริ่ม').fill('รอเครื่องทดสอบ');
  await expect(teammate).not.toContainText(title);
  await morning.getByRole('button', { name: 'ยืนยันแผนเช้า' }).click();
  await expect(peer).toContainText('ต้น');
  await expect(peer).toContainText('16:30 น.');
  await teammate.getByLabel('แสดงงาน').selectOption({ label: 'รอผลรอบเย็น' });
  await expect(peer).toContainText(title);
  await teammate.getByLabel('แสดงงาน').selectOption({ label: 'ทั้งทีม' });
  await expect(peer.getByRole('button', { name: /อัปเดตรอบเย็น|ขอคนช่วย|ทำต่อพรุ่งนี้/ })).toHaveCount(0);

  await owner.getByRole('button', { name: 'อัปเดตรอบเย็น' }).click();
  await expect(owner.getByLabel('กำหนดส่ง')).toHaveValue(due);
  await owner.getByLabel('สถานะงาน').selectOption('blocked');
  await owner.getByLabel('ทำไปแล้ว').fill('Android ผ่านแล้ว');
  await owner.getByLabel('ยังเหลือ').fill('ตรวจผลบน iOS');
  await owner.getByLabel('ติดปัญหาอะไร').fill('สิทธิ์ทดสอบหมดอายุ');
  await owner.getByRole('button', { name: 'บันทึกผล' }).click();
  await expect(peer).toContainText('Android ผ่านแล้ว');
  await expect(peer).toContainText('ตรวจผลบน iOS');
  await expect(peer).toContainText('สิทธิ์ทดสอบหมดอายุ');

  // Each client refreshes the revision independently. Opening the form snapshots the owner's revision.
  await expect(owner).toHaveAttribute('data-status', 'blocked');
  await owner.getByRole('button', { name: 'ขอคนช่วย', exact: true }).click();
  await owner.getByLabel('เรื่องที่ต้องการให้ช่วย').fill('ต่อสิทธิ์ให้เครื่องทดสอบ');
  await owner.getByLabel('อยากให้ใครช่วย').selectOption({ label: 'แพรว' });
  await owner.getByRole('button', { name: 'ส่งคำขอช่วย' }).click();
  await expect(owner.getByText('รอ แพรว รับช่วย', { exact: true })).toBeVisible();
  await expect(peer).toContainText('ต่อสิทธิ์ให้เครื่องทดสอบ');
  await peer.getByRole('button', { name: 'รับช่วย', exact: true }).click();
  await expect(owner.getByText(/^แพรว\s*รับช่วย$/)).toBeVisible();
  await expect(peer.getByRole('button', { name: 'อัปเดตรอบเย็น' })).toHaveCount(0);
  await owner.getByRole('button', { name: 'ทำต่อพรุ่งนี้', exact: true }).click();
  // Wait for the other browser to observe the carry before disconnecting the owner.
  await expect(peer).toContainText('ทำต่อพรุ่งนี้');

  await a.reload();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  const activities = await openActivity(a, 'งานของฉัน');
  const saved = task(tracker(activities));
  await expect(saved).toHaveCount(1);
  await expect(saved.getByText(/^แพรว\s*รับช่วย$/)).toBeVisible();
  await expect(saved).toContainText('ตรวจผลบน iOS');
  await saved.getByRole('button', { name: /ดูประวัติ/ }).click();
  await expect(saved).toContainText('แผนเช้า');
  await expect(saved).toContainText('รอเครื่องทดสอบ');
  await expect(saved).toContainText('อัปเดตรอบเย็น');
  await expect(saved).toContainText('รับช่วย');
  await expect(saved).toContainText('ทำต่อพรุ่งนี้');

  // Finishing after a carry closes the same item and its request. The deadline never moved.
  await saved.getByRole('button', { name: 'อัปเดตรอบเย็น' }).click();
  await expect(saved.getByLabel('กำหนดส่ง')).toHaveValue(due);
  await expect(saved.getByLabel('เวลาส่ง (เวลาไทย)')).toHaveValue('16:30');
  await saved.getByLabel('สถานะงาน').selectOption('done');
  await saved.getByLabel('ทำไปแล้ว').fill('ผ่านทั้งสองระบบแล้ว');
  await saved.getByRole('button', { name: 'บันทึกผล' }).click();
  await expect(peer).toContainText('ผ่านทั้งสองระบบแล้ว');
  await expect(peer).toContainText('ปิดงาน');
  await expect(peer).not.toContainText('ต่อสิทธิ์ให้เครื่องทดสอบ');
  await expect(peer).toHaveCount(1);
  expect(errors).toEqual([]);
});
