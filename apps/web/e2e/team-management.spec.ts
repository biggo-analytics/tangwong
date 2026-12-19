import { expect, test } from '@playwright/test';
import { TEAM_FEATURES, teamLabels } from '@tangwong/protocol/team';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('management tools start disabled and share opted-in work without external accounts', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านวางแผน', undefined, 'v1');
  await a.getByRole('button', { name: 'กิจกรรมในบ้าน', exact: true }).click();
  await a.getByRole('dialog', { name: 'กิจกรรมในบ้าน' }).getByRole('button', { name: 'พื้นที่ทีม', exact: true }).click();
  const hub = a.getByRole('dialog', { name: 'พื้นที่ทีม' });
  const tools = ['manager', 'search', 'workload', 'timesheet', 'executive', 'automation'] as const;
  const click = (name: string) => hub.getByRole('button', { name, exact: true }).click();
  const flags = hub.locator('form').filter({ has: a.getByLabel('ชื่อโครงการ') });
  await expect(flags.getByRole('checkbox')).toHaveCount(TEAM_FEATURES.length);
  await expect(flags.getByRole('checkbox', { checked: true })).toHaveCount(0);
  await expect(hub.getByRole('navigation', { name: 'เครื่องมือทีม' }).getByRole('button')).toHaveCount(1);
  await hub.getByLabel('ชื่อโครงการ').fill('งานทดลอง');
  for (const tool of tools) await flags.getByRole('checkbox', { name: teamLabels[tool], exact: true }).check();
  await expect(flags.getByRole('checkbox', { name: teamLabels.work })).toBeChecked();
  await expect(flags.getByRole('checkbox', { checked: true })).toHaveCount(tools.length + 1);
  await click('บันทึกการตั้งค่า');
  await expect(hub.getByRole('heading', { name: teamLabels.work, exact: true })).toBeVisible();

  const title = 'ทดสอบแผนสำรอง';
  await click('+ เพิ่มงาน');
  await hub.getByLabel('ชื่องาน', { exact: true }).fill(title);
  await click('บันทึกงาน');
  await expect(hub.getByRole('heading', { name: title })).toBeVisible();

  await click(teamLabels.manager);
  await expect(hub).toContainText('งานทั้งหมด');
  await expect(hub).toContainText('ใกล้กำหนด');
  await expect(hub).toContainText('ข้อมูลยังไม่พอ');
  await expect(hub.getByRole('heading', { name: 'ส่งมอบแล้ว 0 จาก 1 งาน' })).toBeVisible();
  await expect(hub.getByRole('article').filter({ hasText: title })).toContainText('ยังไม่กำหนดวันส่ง');
  await click(teamLabels.search);
  const search = hub.getByRole('searchbox', { name: 'ค้นหาในโครงการ' });
  const result = hub.locator('details > summary').filter({ hasText: title });
  await search.fill(title);
  await expect(result).toBeVisible();
  await search.fill('unmatched987654');
  await expect(hub).toContainText('ไม่พบข้อมูลที่ตรงกัน');
  await expect(result).toHaveCount(0);

  await click(teamLabels.workload);
  const allocation = hub.getByRole('article').filter({ hasText: title });
  await expect(allocation).toContainText('ยังไม่ประเมิน 1 งาน');
  const estimate = allocation.locator('details').filter({ hasText: 'ประมาณเวลาและเลือกสัปดาห์' });
  await estimate.locator('summary').click();
  await estimate.getByLabel('เวลาที่ต้องใช้ (นาที)').fill('90');
  await estimate.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(allocation).toContainText('1 ชม. 30 นาที');

  await click(teamLabels.timesheet);
  const log = hub.locator('form').filter({ has: a.getByRole('heading', { name: 'บันทึกเวลาของฉัน' }) });
  await log.getByRole('combobox').selectOption({ index: 1 });
  await log.getByLabel('เวลารวม (นาที)').fill('35');
  await click('ส่งเวลาให้ตรวจ');
  const entry = hub.getByRole('article').filter({ hasText: title });
  await expect(entry).toContainText('35 นาที');
  await expect(entry).toContainText('รออนุมัติ');
  await expect(entry.getByRole('button', { name: 'อนุมัติ', exact: true })).toHaveCount(0);

  await click(teamLabels.executive);
  await expect(hub.getByRole('article')).toContainText('เปิดอยู่ 1');
  await click(teamLabels.automation);
  await expect(hub.getByRole('heading', { name: 'กฎในห้อง · 0/12' })).toBeVisible();
  await expect(hub).toContainText('เปิด Trello หรือ GitHub');
  await expect(hub).toContainText('ยังไม่มีเหตุการณ์ที่ตรงกับกฎ');

  await click('ตั้งค่าห้อง');
  await flags.getByRole('checkbox', { name: teamLabels.work }).uncheck();
  for (const tool of ['manager', 'workload', 'timesheet', 'executive'] as const)
    await expect(flags.getByRole('checkbox', { name: teamLabels[tool] })).not.toBeChecked();
  await click('บันทึกการตั้งค่า');
  await expect(hub.getByRole('button', { name: teamLabels.manager })).toHaveCount(0);
  await click(teamLabels.search);
  await expect(hub).toContainText('ยังไม่มีข้อมูลที่ค้นหาได้');
  await expect(result).toHaveCount(0);
  expect(errors).toEqual([]);
});
