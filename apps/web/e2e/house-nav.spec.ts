import { type BrowserContext, expect, test } from '@playwright/test';
import { closePeople, onboard, openSection, person, pickSection } from './helpers';

test.use({ viewport: { width: 1280, height: 800 } });
test.afterEach(closePeople);

async function newOwner(context: BrowserContext, errors: string[]) {
  const page = await person(context, errors);
  await page.goto('/');
  await onboard(page, 'ต้น');
  await page.getByLabel('ชื่อบ้าน').fill('บ้านรวมเกม');
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await page.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(page.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  return page;
}

test('five nav buttons open full screens with a switch between their sections, on desktop and phone', async ({
  context,
}) => {
  const errors: string[] = [];
  const page = await newOwner(context, errors);
  const rail = page.getByRole('navigation', { name: 'เมนูบ้าน', exact: true });
  await expect(rail.locator('.rail-btn small')).toHaveText(['ห้อง', 'เล่น', 'นัด', 'งาน', 'สมาชิก']);

  await openSection(page, 'เล่น');
  const bar = page.locator('.modal-wrap.full .p-bar');
  await expect(bar.getByRole('tab')).toHaveText(['วงเกม', 'ลีก', 'กิจกรรม']);
  for (const name of ['ลีก', 'กิจกรรม', 'วงเกม']) {
    await pickSection(page, name);
    await expect(bar.getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(bar.getByRole('tab', { name, exact: true })).toBeFocused();
  }
  // the arrow keys move along the switch like any tab list
  await page.keyboard.press('ArrowRight');
  await expect(bar.getByRole('tab', { name: 'ลีก', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(bar).toBeHidden();

  // นัด opens on ปฏิทิน, with ประชุม and นัดวง after it
  await openSection(page, 'นัด');
  await expect(bar.getByRole('tab')).toHaveText(['ปฏิทิน', 'ประชุม', 'นัดวง']);
  await expect(bar.getByRole('tab', { name: 'ปฏิทิน', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: /เมนูบ้าน/ }).click();
  await openSection(page, 'งาน', 'บอร์ด');
  await expect(page.getByRole('dialog', { name: 'บอร์ดของบ้าน' })).toBeVisible();
  const trigger = bar.locator('.p-pop > button');
  await expect(trigger).toContainText('บอร์ด');
  // Escape closes the popover first and leaves the panel open
  const height = () => bar.evaluate((el) => el.clientHeight);
  const before = await height();
  await trigger.click();
  // the menu floats over the section instead of growing the bar
  await expect(bar.getByRole('menu')).toBeVisible();
  expect(await height()).toBe(before);
  await page.keyboard.press('Escape');
  await expect(bar.getByRole('menu')).toBeHidden();
  await expect(bar).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /เมนูบ้าน/ }).click();
  await openSection(page, 'นัด');
  await expect(trigger).toContainText('ปฏิทิน');
  await trigger.click();
  await expect(bar.getByRole('menuitemradio')).toHaveText(['ปฏิทิน', 'ประชุม', 'นัดวง']);
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});
