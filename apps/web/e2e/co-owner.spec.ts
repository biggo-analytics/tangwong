import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('only the primary owner can appoint and revoke a co-owner while both are in the house', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านริมบึง');
  const owner = a.getByRole('dialog', { name: 'สมาชิกในบ้าน' });
  const member = b.getByRole('dialog', { name: 'สมาชิกในบ้าน' });
  const row = owner.locator('.members li', { hasText: 'แพรว' });
  const badge = row.locator('.rchip.static').filter({ hasText: 'เจ้าของร่วม' });
  const appointment = a.getByRole('dialog', { name: 'ตั้งเจ้าของร่วม' });
  await b.getByRole('button', { name: 'สมาชิก' }).click();
  await expect(member).toBeVisible();
  await expect(member.getByRole('tab')).toHaveCount(0);
  await a.bringToFront();
  await a.setViewportSize({ width: 375, height: 720 });
  await a.goto(new URL('?manage=members', a.url()).href);
  await expect(owner).toBeVisible();
  await expect(a).not.toHaveURL(/manage=/);
  const manage = row.getByRole('button', { name: 'จัดการสมาชิก แพรว' });
  await expect(manage).toHaveAttribute('aria-expanded', 'false');
  await expect(manage.locator('svg')).toBeVisible();
  await manage.click();
  await expect(row.getByRole('button', { name: 'ตั้งเจ้าของร่วม' })).toBeEnabled();
  // Both sheets grow after opening when the live list or the confirmation chunk arrives.
  const fits = (el: Element) => el.getBoundingClientRect().bottom <= window.innerHeight + 1;
  await expect.poll(() => owner.evaluate(fits)).toBe(true);
  await row.getByRole('button', { name: 'ตั้งเจ้าของร่วม' }).click();
  const confirm = appointment.getByRole('button', { name: 'ยืนยันแต่งตั้ง' });
  await expect(confirm).toBeDisabled();
  await expect(appointment).toContainText('แพรว');
  await expect.poll(() => appointment.evaluate(fits)).toBe(true);
  await expect.poll(() => appointment.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await appointment.getByRole('checkbox', { name: 'ตรวจสอบสมาชิกและขอบเขตสิทธิ์แล้ว' }).check();
  await confirm.click();
  await expect(appointment).toHaveCount(0);
  await expect(badge).toBeVisible();
  await expect(owner.locator('.members li', { has: a.getByText('ต้น', { exact: true }) })).toContainText('เจ้าของบ้าน');
  await b.bringToFront();
  await expect(member.getByRole('tab', { name: 'ตั้งค่าบ้าน' })).toBeVisible();
  await expect(member.getByRole('button', { name: /ให้เป็นเจ้าของ|ตั้งเจ้าของร่วม|ถอดเจ้าของร่วม/ })).toHaveCount(0);
  await expect(member.getByRole('tab', { name: 'บทบาท' })).toHaveCount(0);
  await member.getByRole('tab', { name: 'ตั้งค่าบ้าน' }).click();
  await expect(member.getByRole('button', { name: 'ลบบ้านถาวร' })).toHaveCount(0);
  await member.getByRole('radio', { name: 'ริมทะเล' }).check();
  await member.getByRole('button', { name: 'ใช้ธีมนี้กับทั้งบ้าน' }).click();
  await expect(a.locator('#app')).toHaveAttribute('data-house-theme', 'coast');
  await b.reload();
  await expect(b.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await b.getByRole('button', { name: 'อื่น ๆ', exact: true }).click();
  await b.getByRole('button', { name: /^เทศกาลของบ้าน/ }).click();
  const panel = b.getByRole('dialog', { name: 'เทศกาลของบ้าน' });
  const auto = panel.getByRole('button', { name: 'เปิดตามปฏิทิน' });
  await auto.click();
  await expect(panel).toContainText('ทั้งบ้าน · ตามปฏิทิน');
  await panel.getByRole('button', { name: 'ปฏิทิน', exact: true }).click();
  await expect(auto).toBeDisabled();
  await a.bringToFront();
  await row.getByRole('button', { name: 'ถอดเจ้าของร่วม' }).click();
  await a.getByRole('dialog', { name: 'ถอดเจ้าของร่วม' }).getByRole('button', { name: 'ยืนยันถอดสิทธิ์' }).click();
  await expect(badge).toHaveCount(0);
  await b.bringToFront();
  await expect(auto).toHaveCount(0);
  await expect(panel).toContainText('ทั้งบ้าน · ตามปฏิทิน');
  await b.reload();
  await expect(b.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await b.getByRole('button', { name: 'สมาชิก' }).click();
  await expect(member).toBeVisible();
  await expect(member.getByRole('tab')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the roster follows appearance and presence and is usable with a keyboard on a narrow screen', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors);
  await a.bringToFront();
  await a.emulateMedia({ colorScheme: 'dark' });
  await a.getByRole('button', { name: 'สมาชิก', exact: true }).click();
  const panel = a.getByRole('dialog', { name: 'สมาชิกในบ้าน' });
  await expect(panel.locator('.m-scene')).toHaveAttribute('src', '/icons/welcome-night.png');
  await a.emulateMedia({ colorScheme: 'light' });
  await expect(panel.locator('.m-scene')).toHaveAttribute('src', '/icons/welcome-garden.png');
  const members = panel.getByRole('tab', { name: 'สมาชิก', exact: true });
  await members.press('End');
  await expect(panel.getByRole('tab', { name: 'ตั้งค่าบ้าน' })).toBeFocused();
  await a.keyboard.press('ArrowRight');
  await expect(members).toHaveAttribute('aria-selected', 'true');
  await a.setViewportSize({ width: 320, height: 568 });
  const field = panel.getByRole('searchbox');
  await field.fill('แพรว');
  // Leave room for results even when the software keyboard covers half the screen.
  await a.evaluate(() => {
    const view = window.visualViewport!;
    Object.defineProperty(view, 'height', { configurable: true, value: 260 });
    view.dispatchEvent(new Event('resize'));
  });
  await expect.poll(() => panel.evaluate((el) => el.clientHeight)).toBeLessThan(260);
  await expect.poll(() => panel.locator('.roster').evaluate((el) => el.clientHeight)).toBeGreaterThan(100);
  await a.evaluate(() => {
    const view = window.visualViewport!;
    Reflect.deleteProperty(view, 'height');
    view.dispatchEvent(new Event('resize'));
  });
  await expect(panel.locator('.mrow')).toHaveCount(1);
  await panel.getByRole('button', { name: 'เฉพาะคนออนไลน์' }).click();
  await expect(panel.locator('.mrow')).toContainText('แพรว');
  await b.close();
  await expect(panel.getByText('ไม่พบสมาชิกที่ตรงกัน')).toBeVisible();
  await panel.getByRole('button', { name: 'แสดงทั้งหมด' }).click();
  await expect(field).toBeFocused();
  await expect(panel.locator('.mrow')).toHaveCount(2);
  await panel.getByRole('button', { name: 'จัดการสมาชิก แพรว' }).click();
  await expect(panel.getByRole('button', { name: 'เชิญออก' })).toBeVisible();
  for (const size of [
    { width: 320, height: 568 },
    { width: 568, height: 320 },
  ]) {
    await a.setViewportSize(size);
    for (const box of [panel, panel.locator('.roster')]) {
      await expect.poll(() => box.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    }
  }
  await a.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  expect(errors).toEqual([]);
});
