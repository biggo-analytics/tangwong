import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);
const modal = (page: Page) => page.getByRole('dialog', { name: 'กิจกรรมในบ้าน' });
const pane = (page: Page) => modal(page).locator('.activity-pane');
async function open(page: Page, label: string) {
  await page.getByRole('button', { name: 'กิจกรรมในบ้าน', exact: true }).click();
  await modal(page).getByRole('button', { name: label, exact: true }).click();
}

test('office booking, attendance, help signs and a shared Pomodoro work across browser contexts', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านทำงานด้วยกัน', undefined, 'v2', true);
  await open(a, 'จองห้อง');
  await pane(a).getByLabel('หัวข้อประชุม').fill('ซ้อมนำเสนอ');
  await pane(a).getByRole('button', { name: 'ยืนยันการจอง' }).click();
  await expect(pane(a).getByRole('button', { name: 'ยืนยันการจอง' })).toBeDisabled();
  await expect(pane(a).getByText('ซ้อมนำเสนอ', { exact: true })).toBeVisible();
  await open(b, 'จองห้อง');
  await pane(b).getByRole('button', { name: 'ลงชื่อเข้าร่วม' }).click();
  await expect(pane(a)).toContainText('เข้าร่วม 2 คน');
  await modal(b).getByRole('button', { name: 'งานของฉัน' }).click();
  await expect(pane(b)).toContainText('ซ้อมนำเสนอ');
  await pane(b).getByText('เพิ่มลง Google Calendar').click();
  await expect(pane(b).getByRole('link', { name: 'เปิดแบบฟอร์ม Google Calendar' })).toHaveAttribute(
    'href',
    /^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE/,
  );
  await modal(a).getByRole('button', { name: 'ขอความช่วยเหลือ' }).click();
  await pane(a).getByLabel('ข้อความบนป้าย').fill('ช่วยดูงานนำเสนอ');
  await pane(a).getByRole('button', { name: 'ติดป้าย' }).click();
  await modal(b).getByRole('button', { name: 'ขอความช่วยเหลือ' }).click();
  await expect(pane(b)).toContainText('ช่วยดูงานนำเสนอ');
  await expect(pane(b).getByRole('button', { name: 'เข้าไปช่วย' })).toBeEnabled();
  await pane(a).getByRole('button', { name: 'เก็บป้าย' }).click();
  await expect(pane(b)).not.toContainText('ช่วยดูงานนำเสนอ');
  await modal(a).getByRole('button', { name: 'ทำงานด้วยกัน' }).click();
  await pane(a).getByRole('button', { name: 'เริ่มจับเวลา' }).click();
  await modal(b).getByRole('button', { name: 'ทำงานด้วยกัน' }).click();
  await pane(b).getByRole('button', { name: 'เข้าร่วมรอบ' }).click();
  await expect(pane(a)).toContainText('ร่วมรอบ 2 คน');
  await expect(pane(b)).toContainText('ช่วงทำงาน');
  await modal(b).getByRole('button', { name: 'ปิด', exact: true }).click();
  await expect(b.locator('.oa-clock')).toContainText('ทำงาน');
  await pane(a).getByRole('button', { name: 'หยุดจับเวลาทุกคน' }).click();
  await pane(a).getByRole('button', { name: 'ยืนยันหยุดจับเวลา' }).click();
  await expect(b.locator('.oa-clock')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a presenter answers questions on stage and the viewer finds assigned work on the dashboard', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านห้องสัมมนา', undefined, 'v1');
  const room = (page: Page) => page.getByRole('region', { name: 'ห้องประชุม', exact: true });
  for (const p of [a, b]) {
    await p.getByRole('button', { name: 'ประชุม', exact: true }).click();
    await room(p).getByRole('tab', { name: 'เวที' }).click();
  }
  await room(a).getByLabel('หัวข้อสัมมนา').fill('คุยเรื่องงาน');
  await room(a).getByRole('button', { name: 'เปิดเวที' }).click();
  await expect(room(b).getByRole('button', { name: 'ไมค์', exact: true })).toBeDisabled();
  await room(b).getByLabel('คำถามถึงผู้บรรยาย').fill('ส่งงานวันไหน');
  await room(b).getByRole('button', { name: 'ส่งคำถาม' }).click();
  await room(a).getByLabel('ตอบ ส่งงานวันไหน').fill('วันศุกร์');
  await room(a).getByRole('button', { name: 'ส่งคำตอบ' }).click();
  await expect(room(b).locator('blockquote')).toHaveText('วันศุกร์');
  await room(a).getByRole('button', { name: 'ปิดเวที' }).click();
  await room(a).getByRole('button', { name: 'ยืนยันปิดเวที' }).click();
  await expect(room(b).getByRole('button', { name: 'ไมค์', exact: true })).toBeEnabled();
  await room(a).getByRole('tab', { name: 'งาน', exact: true }).click();
  await room(a).getByPlaceholder('งานที่ต้องทำ', { exact: false }).fill('เตรียมสไลด์');
  await room(a).getByLabel('ใครทำ').fill('แพรว');
  await room(a).getByRole('button', { name: 'เพิ่ม', exact: true }).click();
  await expect(room(a)).toContainText('เตรียมสไลด์');
  await room(b).getByRole('button', { name: 'ออกจากห้อง' }).click();
  await open(b, 'งานของฉัน');
  await pane(b).getByRole('checkbox', { name: 'เตรียมสไลด์' }).click();
  await expect(room(a).getByRole('checkbox', { name: 'เตรียมสไลด์' })).toBeChecked();
  expect(errors).toEqual([]);
});
