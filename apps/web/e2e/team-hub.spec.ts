import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);
const hub = (page: Page) => page.getByRole('dialog', { name: 'พื้นที่ทีม' });
async function open(page: Page) {
  await page.getByRole('button', { name: 'กิจกรรมในบ้าน', exact: true }).click();
  await page.getByRole('dialog', { name: 'กิจกรรมในบ้าน' }).getByRole('button', { name: 'พื้นที่ทีม', exact: true }).click();
  return hub(page);
}

test('a room admin enables tools, a member reports work and the admin sees the result without reloading', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านทีมงาน', undefined, 'v1');
  if ((await b.locator('html').getAttribute('data-mode')) !== 'night')
    await b.getByRole('button', { name: 'สลับกลางวันกลางคืน' }).click();
  const owner = await open(a);
  const click = (name: string) => owner.getByRole('button', { name, exact: true }).click();
  await owner.getByLabel('ชื่อโครงการ').fill('โครงการสาธิต');
  await click('เลือกชุดงานประจำวัน');
  await click('บันทึกการตั้งค่า');
  await expect(owner.getByRole('heading', { name: 'งานของฉัน' })).toBeVisible();
  await click('ตั้งค่าห้อง');
  await owner.getByLabel('เลือกสมาชิกในบ้าน').selectOption({ label: 'แพรว' });
  await click('เพิ่มสมาชิกเข้าทีม');
  await expect(owner.getByRole('heading', { name: 'สิทธิ์ในห้องนี้ · 2 คน' })).toBeVisible();

  const member = await open(b);
  await expect(b.locator('html')).toHaveAttribute('data-mode', 'night');
  await expect(member.getByText('โครงการสาธิต', { exact: true })).toBeVisible();
  await expect(member.getByRole('button', { name: 'ตั้งค่าห้อง' })).toHaveCount(0);
  await expect(member.getByRole('button', { name: 'บอร์ด Trello' })).toHaveCount(0);
  await click('งานของฉัน');
  await click('ทั้งทีม');
  await member.getByRole('button', { name: '+ เพิ่มงาน' }).click();
  await member.getByLabel('ชื่องาน', { exact: true }).fill('ทดสอบการส่งมอบ');
  await member.getByRole('button', { name: 'บันทึกงาน' }).click();
  await expect(owner.getByRole('heading', { name: 'ทดสอบการส่งมอบ' })).toBeVisible();
  await member.getByRole('button', { name: 'รายงานผล' }).click();
  await member.getByLabel('สถานะงาน').selectOption('done');
  await member.getByLabel('ผลที่ทำได้').fill('ตรวจครบแล้ว');
  await member.getByRole('button', { name: 'บันทึกผล' }).click();
  await expect(owner.getByRole('article')).toContainText('ตรวจครบแล้ว');

  await b.setViewportSize({ width: 390, height: 844 });
  await member.getByLabel('เลือกเครื่องมือทีม').selectOption('evening');
  await expect(member.getByLabel('ตรวจข้อความก่อนแชร์')).toHaveValue(/ตรวจครบแล้ว/);
  await expect.poll(() => member.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await click('ตั้งค่าห้อง');
  await owner.getByRole('checkbox', { name: 'สรุปเย็น' }).uncheck();
  await click('บันทึกการตั้งค่า');
  await expect(member.getByLabel('ตรวจข้อความก่อนแชร์')).toHaveCount(0);
  await expect(member.getByLabel('เลือกเครื่องมือทีม')).toHaveValue('work');
  await b.keyboard.press('Escape');
  await expect(member).toHaveCount(0);
  expect(errors).toEqual([]);
});
