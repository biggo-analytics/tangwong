import { expect, type Page, test } from '@playwright/test';
import { closePeople, openActivity, openCalendar, twoInHouse } from './helpers';

test.afterEach(closePeople);
const hub = (page: Page) => page.getByRole('dialog', { name: 'พื้นที่ทีม' });

test('a room admin connects GitHub and Trello, sees the cards in the calendar, then disconnects', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านเชื่อมเครื่องมือ', undefined, 'v1');
  await openActivity(a, 'พื้นที่ทีม');
  const owner = hub(a);
  await owner.getByRole('checkbox', { name: 'GitHub' }).check();
  await owner.getByRole('checkbox', { name: 'บอร์ด Trello' }).check();
  await owner.getByRole('button', { name: 'บันทึกการตั้งค่า' }).click();
  await owner.getByRole('button', { name: 'ตั้งค่าห้อง' }).click();

  for (const [name, choose, label] of [
    ['GitHub', 'เลือก repository', 'sample-org/sample-repo'],
    ['Trello', 'เลือกบอร์ด', 'บอร์ดตัวอย่าง'],
  ] as const) {
    const card = owner.getByRole('region', { name: `เชื่อม ${name}` });
    await card.getByRole('button', { name: `เชื่อม ${name}` }).click();
    const tab = a.context().waitForEvent('page');
    await card.getByRole('link', { name: `เปิด ${name} เพื่ออนุญาต` }).click();
    const provider = await tab;
    if (name === 'GitHub') {
      // the page GitHub comes back to closes its own tab
      if (!provider.isClosed()) await provider.waitForEvent('close');
    } else {
      await expect(provider.locator('body')).toContainText(`ยืนยันกับ ${name} แล้ว`);
      // The token must not stay in the address bar.
      expect(provider.url()).not.toContain('token=');
      await provider.close();
    }
    await card.getByRole('button', { name: choose }).click();
    await card.getByLabel(`เลือก ${name}`).selectOption({ label });
    await card.getByRole('button', { name: 'ใช้รายการนี้' }).click();
    await expect(card.getByText(label, { exact: true })).toBeVisible();
    await expect(card).toContainText('เชื่อมแล้ว');
  }
  await a.screenshot({ path: test.info().outputPath('connected.png') });

  const github = owner.getByRole('region', { name: 'เชื่อม GitHub' });
  await github.getByRole('button', { name: 'ตัดการเชื่อม GitHub' }).click();
  await github.getByRole('button', { name: 'ยืนยันตัดการเชื่อมและลบข้อมูลที่นำเข้า' }).click();
  await expect(github).toContainText('ยังไม่ได้เชื่อม');

  // a card that is due stands in the calendar of the house, and leads to Trello and back to the room
  await owner.getByRole('button', { name: 'ปิด', exact: true }).first().click();
  await expect(owner).toHaveCount(0);
  const cal = await openCalendar(a);
  await cal.getByRole('tab', { name: 'รายการ' }).click();
  await cal.locator('.cal-row[data-l="trello"]', { hasText: 'ส่งแบบร่างให้ลูกค้า' }).click();
  const detail = a.locator('.cal-detail');
  await expect(detail).toContainText('การ์ด Trello · บอร์ดตัวอย่าง · กำลังทำ');
  await expect(detail).toContainText('ก่อน 17:00 น.');
  await expect(detail.getByRole('link', { name: 'เปิดใน Trello' })).toHaveAttribute(
    'href',
    'https://trello.com/c/cArD0001',
  );
  await detail.getByRole('button', { name: 'เปิดพื้นที่ทีม' }).click();
  await expect(hub(a)).toContainText('ส่งแบบร่างให้ลูกค้า');
  expect(errors).toEqual([]);
});
