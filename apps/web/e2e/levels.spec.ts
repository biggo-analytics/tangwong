import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
async function open(p: Page, label: string) {
  await button(p, 'กิจกรรมในบ้าน').click();
  await p.getByRole('navigation', { name: 'เลือกกิจกรรม' }).getByRole('button', { name: label, exact: true }).click();
}
test('both friends visit separate levels, use the lift, stairs and backyard garden, then return home', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านต่างชั้น', undefined, 'v2', true);
  await open(a, 'ลิฟต์และบันได');
  await a.locator('.activity-pane').getByRole('button', { name: /ชั้น 2/ }).click();
  const cv = a.locator('#wc');
  await expect(cv).toHaveAttribute('data-zone', 'upstairs');
  await expect(cv).toHaveAttribute('data-private', '1');
  await button(a, 'ขึ้นดาดฟ้า').click();
  await expect(cv).toHaveAttribute('data-zone', 'rooftop');
  await b.setViewportSize({ width: 390, height: 800 });
  await open(b, 'ลิฟต์และบันได');
  await b
    .locator('.activity-pane')
    .getByRole('button', { name: /ดาดฟ้า.*1 คน/ })
    .click();
  await expect(b.locator('#wc')).toHaveAttribute('data-zone', 'rooftop');
  await button(a, 'ลงชั้น 2').click();
  await button(a, 'ลิฟต์').click();
  await a
    .locator('.activity-pane')
    .getByRole('button', { name: /สวนหลังบ้าน/ })
    .click();
  await expect(cv).toHaveAttribute('data-zone', 'backyard');
  await button(a, 'ดูแลสวน').click();
  await expect(a.locator('.life-pane')).toBeVisible();
  await a.keyboard.press('Escape');
  await button(a, 'กลับชั้น 1').click();
  await expect(cv).not.toHaveAttribute('data-zone', 'backyard');
  await expect(cv).toHaveAttribute('data-private', '0');
  expect(errors).toEqual([]);
});

test('a member claims a room and changes its finishes without house builder permission', async ({ browser }) => {
  const errors: string[] = [];
  const { b } = await twoInHouse(browser, errors, 'บ้านห้องของฉัน', undefined, 'v2', true);
  await open(b, 'แต่งห้องของฉัน');
  const pane = b.locator('.activity-pane');
  await pane.getByRole('button', { name: /รับห้อง/ }).first().click();
  const swatch = pane.locator('.build-sw button[aria-pressed=false]').first();
  const label = await swatch.getAttribute('aria-label');
  await swatch.click();
  const save = button(b, 'บันทึกพื้นและผนัง');
  await save.click();
  await expect(save).toBeDisabled();
  await b.reload();
  await open(b, 'แต่งห้องของฉัน');
  await expect(button(b, label!)).toHaveAttribute('aria-pressed', 'true');
  await button(b, 'จัดเฟอร์นิเจอร์ในห้อง').click();
  await expect(b.locator('#wc')).toHaveAttribute('data-zone', /^rm\d+$/);
  expect(errors).toEqual([]);
});
