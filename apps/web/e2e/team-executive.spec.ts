import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

async function openTeam(page: Page) {
  await page.getByRole('button', { name: 'กิจกรรมในบ้าน', exact: true }).click();
  await page.getByRole('dialog', { name: 'กิจกรรมในบ้าน' }).getByRole('button', { name: 'พื้นที่ทีม', exact: true }).click();
  return page.getByRole('dialog', { name: 'พื้นที่ทีม' });
}

test('only the room admin can see the executive view and follow a blocker through completion on mobile', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านภาพรวม', undefined, 'v1');
  const owner = await openTeam(a);
  await owner.getByLabel('ชื่อโครงการ').fill('ทีมสาธิต');
  await owner.getByRole('checkbox', { name: 'ภาพรวมผู้บริหาร' }).check();
  await expect(owner.getByRole('checkbox', { name: 'งานของฉัน' })).toBeChecked();
  await owner.getByRole('button', { name: 'บันทึกการตั้งค่า' }).click();
  await expect(owner.getByRole('heading', { name: 'งานของฉัน' })).toBeVisible();
  await owner.getByRole('button', { name: 'ตั้งค่าห้อง' }).click();
  await owner.getByLabel('เลือกสมาชิกในบ้าน').selectOption({ label: 'แพรว' });
  await owner.getByRole('button', { name: 'เพิ่มสมาชิกเข้าทีม' }).click();
  await expect(owner.getByRole('heading', { name: 'สิทธิ์ในห้องนี้ · 2 คน' })).toBeVisible();
  await owner.getByRole('button', { name: 'ภาพรวมผู้บริหาร' }).click();
  await expect(owner.getByRole('heading', { name: 'งานส่งมอบย้อนหลัง 28 วัน' })).toBeVisible();
  await a.setViewportSize({ width: 390, height: 844 });
  await expect(owner.getByLabel('เลือกเครื่องมือทีม')).toHaveValue('executive');
  const team = await openTeam(b);
  await expect(team.getByRole('heading', { name: 'งานของฉัน' })).toBeVisible();
  await expect(team.getByRole('button', { name: 'ภาพรวมผู้บริหาร' })).toHaveCount(0);
  await expect(team.getByLabel('เลือกเครื่องมือทีม').locator('option[value="executive"]')).toHaveCount(0);
  await team.getByRole('button', { name: '+ เพิ่มงาน' }).click();
  await team.getByLabel('ชื่องาน', { exact: true }).fill('งานสาธิต');
  await team.getByRole('button', { name: 'บันทึกงาน' }).click();
  await team.getByRole('button', { name: 'รายงานผล' }).click();
  await team.getByLabel('สถานะงาน').selectOption('blocked');
  await team.getByLabel('สิ่งที่ต้องทำต่อ').fill('ตรวจผล');
  await team.getByLabel('ปัญหาที่พบ').fill('รอข้อมูลทดสอบ');
  await team.getByRole('button', { name: 'บันทึกผล' }).click();
  await expect(owner.getByRole('article')).toContainText('ติดปัญหา 1');
  await expect(owner).toContainText('ทราบเวลาเริ่ม 1 จาก 1 งาน');
  await expect(owner).not.toContainText('รอข้อมูลทดสอบ');
  await team.getByRole('button', { name: 'รายงานผล' }).click();
  await team.getByLabel('สถานะงาน').selectOption('done');
  await team.getByLabel('ผลที่ทำได้').fill('ตรวจครบ');
  await team.getByRole('button', { name: 'บันทึกผล' }).click();
  await expect(owner.getByRole('heading', { name: 'ส่งมอบ 1 งานใน 28 วัน' })).toBeVisible();
  await expect(owner.getByRole('article')).toContainText('ติดปัญหา 0');
  await expect.poll(() => owner.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect(errors).toEqual([]);
});
