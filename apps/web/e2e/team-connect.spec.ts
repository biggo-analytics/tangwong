import { expect, type Page, test } from '@playwright/test';
import { closePeople, openActivity, twoInHouse } from './helpers';

test.afterEach(closePeople);
const hub = (page: Page) => page.getByRole('dialog', { name: 'พื้นที่ทีม' });

test('a room admin connects GitHub and Trello, then disconnects', async ({ browser }) => {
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
  expect(errors).toEqual([]);
});
