import { expect, test } from '@playwright/test';
import { closePeople, openActivity, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('my work opens its assigned project, respects project membership and previews a document only after a click', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านรวมงาน', undefined, 'v1');
  const team = a.getByRole('dialog', { name: 'พื้นที่ทีม' });
  const click = (name: string) => team.getByRole('button', { name, exact: true }).click();
  await openActivity(a, 'พื้นที่ทีม');
  await team.getByLabel('ชื่อโครงการ').fill('โครงการเอกสาร');
  await click('เลือกชุดงานประจำวัน');
  await click('บันทึกการตั้งค่า');
  await click('+ เพิ่มงาน');
  await team.getByLabel('ชื่องาน', { exact: true }).fill('อ่านร่างฉบับใหม่');
  await click('บันทึกงาน');
  await expect(team.getByRole('heading', { name: 'อ่านร่างฉบับใหม่' })).toBeVisible();
  const previews: string[] = [];
  await a.route('https://docs.google.com/**', async (route) => {
    previews.push(route.request().url());
    await route.fulfill({ status: 200, contentType: 'text/html', body: '<p>Room preview</p>' });
  });
  await click('ห้องโครงการ');
  await team.getByLabel('ชื่อลิงก์').fill('ร่างเอกสาร');
  await team.getByLabel('ลิงก์ HTTPS').fill('https://docs.google.com/document/d/abcdefghijkl/edit?usp=sharing');
  await click('เพิ่มลิงก์');
  await expect(team.getByRole('button', { name: 'เปิดในห้อง' })).toBeVisible();
  expect(previews).toEqual([]);
  await click('เปิดในห้อง');
  await expect(team.frameLocator('iframe[title="ร่างเอกสาร"]').getByText('Room preview')).toBeVisible();
  expect(previews).toEqual(['https://docs.google.com/document/d/abcdefghijkl/preview']);
  await click('ปิดเอกสาร');
  await a.keyboard.press('Escape');
  await expect(team).toHaveCount(0);
  const mine = await openActivity(a, 'งานของฉัน');
  await mine.getByRole('button', { name: /อ่านร่างฉบับใหม่/ }).click();
  await expect(team.getByRole('heading', { name: 'อ่านร่างฉบับใหม่' })).toBeVisible();
  await expect(team.getByRole('button', { name: 'ดูงานอื่นในโครงการ' })).toBeVisible();
  const other = await openActivity(b, 'งานของฉัน');
  const list = other.getByRole('region', { name: 'รวมงานที่ยังเปิด' });
  await expect(list).toContainText('ไม่พบงานที่ตรงกับตัวกรอง');
  await expect(list).not.toContainText('โครงการเอกสาร');
  const stats = await b.evaluate(async () => {
    const id = location.pathname.split('/')[2];
    return (await fetch(`/api/houses/${id}/team-overview`)).json();
  });
  expect(stats).toEqual([]);
  expect(errors).toEqual([]);
});
