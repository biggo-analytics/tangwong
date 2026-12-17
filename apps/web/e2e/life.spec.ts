import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

const pane = (p: Page) => p.locator('.activity-pane');
const button = (p: Page, name: string) => pane(p).getByRole('button', { name, exact: true });
async function show(page: Page, name: string) {
  const nav = page.getByRole('navigation', { name: 'เลือกกิจกรรม' });
  if (!(await nav.isVisible())) await page.getByRole('button', { name: 'กิจกรรมในบ้าน', exact: true }).first().click();
  await nav.getByRole('button', { name, exact: true }).click();
  await expect(pane(page).locator('.life-pane')).toBeVisible();
}

test('pet care, a shared plot and owner-set weather and festivals reach a second player', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors);
  await show(a, 'สัตว์เลี้ยง');
  await show(b, 'สัตว์เลี้ยง');
  await button(a, 'ชวนเดินเล่น 10 นาที').click();
  await expect(pane(b)).toContainText('เดินกับต้น');
  await button(b, 'ให้อาหาร').click();
  await expect(pane(a)).toContainText('ความอิ่ม 100%');
  await button(a, 'โยนบอลเล่น').click();
  await expect(pane(b)).toContainText('ความสุข 100%');
  await button(a, 'พากลับบ้าน').click();
  await expect(button(b, 'ชวนเดินเล่น 10 นาที')).toBeEnabled();
  await show(a, 'สวน');
  await show(b, 'สวน');
  await button(b, 'ข้าวโพด').click();
  await button(b, 'ปลูกข้าวโพด แปลง 1').click();
  await button(a, 'รดน้ำ แปลง 1').click();
  await expect(pane(b)).toContainText('รดน้ำแล้ว 1/2');
  await show(a, 'อากาศ');
  await show(b, 'อากาศ');
  await expect(button(b, 'ฝนตก')).toHaveCount(0);
  await button(a, 'ฝนตก').click();
  await expect(b.locator('.world > .life-scene')).toHaveAttribute('data-weather', 'rain');
  await show(a, 'เทศกาล');
  await show(b, 'เทศกาล');
  await button(a, 'ลอยกระทง').click();
  await expect(b.locator('.world > .life-scene')).toHaveAttribute('data-festival', 'krathong');
  await button(b, 'ปล่อยกระทง').click();
  await expect(pane(a)).toContainText('ทั้งบ้านเล่นไปแล้ว 1 ครั้ง');
  expect(errors).toEqual([]);
});

test('the kitchen opens from the house menu and a wardrobe stays private across a reload', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors);
  await show(a, 'ของใช้');
  await button(a, 'เปิดตู้เย็น').click();
  await expect(button(a, 'หยิบแครอตกิน')).toBeDisabled();
  await button(a, 'เครื่องชงกาแฟ').click();
  await button(a, 'ชงกาแฟ').click();
  await expect(button(a, 'ยกแก้วพักดื่มกาแฟ')).toBeEnabled();
  await show(a, 'ตู้เสื้อผ้า');
  await show(b, 'ตู้เสื้อผ้า');
  await button(a, 'บันทึกชุดประชุม').click();
  await expect(button(a, 'สวมชุดประชุม')).toBeVisible();
  await expect(button(b, 'สวมชุดประชุม')).toHaveCount(0);
  await a.reload();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await show(a, 'ตู้เสื้อผ้า');
  await button(a, 'ลบชุดประชุม').click();
  await expect(button(a, 'สวมชุดประชุม')).toHaveCount(0);
  expect(errors).toEqual([]);
});
