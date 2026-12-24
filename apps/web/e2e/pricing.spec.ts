import { expect, test } from '@playwright/test';
import { DEFAULT_LOOK } from '@tangwong/protocol';
import { closePeople, reserveSignup } from './helpers';

test.afterEach(closePeople);
test.use({ locale: 'th-TH', serviceWorkers: 'block' });

test('guests can compare bundles and annual prices in either language on a narrow screen', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'แพ็กเกจและราคา' }).click();
  await expect(page).toHaveURL(/\/pricing\/?$/);
  const pricing = page.locator('.pricing');
  const checkWidth = async () =>
    expect(await pricing.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await expect(pricing.getByRole('heading', { level: 1 })).toHaveText('แพ็กเกจและราคา');
  await expect(pricing.locator('.price-members')).toHaveText([8, 25, 50, 100].map((n) => `สมาชิกสูงสุด ${n} คน`));
  await checkWidth();
  await page.setViewportSize({ width: 320, height: 568 });
  await checkWidth();
  await page.getByRole('button', { name: 'ลองคำนวณราคา' }).click();
  const members = page.getByRole('spinbutton', { name: 'สมาชิกทั้งหมด' });
  await expect(members).toBeFocused();
  await members.fill('50');
  const estimate = page.locator('.price-result');
  await expect(estimate.getByRole('heading')).toHaveText('Lite + People');
  await expect(estimate).toContainText('348 บาท');
  await page.getByRole('button', { name: 'หลายเครื่องมือ' }).click();
  await expect(estimate.getByRole('heading')).toHaveText('Team');
  const promo = page.getByRole('checkbox', { name: 'จำลองโปรเปิดตัว Lite' });
  await promo.check();
  await expect(estimate).toContainText('745 บาท');
  await expect(estimate).toContainText('หลังหมดโปร Team');
  await page.getByRole('button', { name: 'รายปี' }).last().click();
  await expect(promo).toBeDisabled();
  await expect(estimate).toContainText('7,900 บาท');
  await page.getByLabel('ธีม', { exact: true }).selectOption('night');
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'night');
  await page.getByLabel('ภาษา / Language').selectOption('en');
  await expect(pricing.getByRole('heading', { level: 1 })).toHaveText('Plans and pricing');
  await expect(estimate).toContainText('฿7,900');
  await checkWidth();
  await page.getByRole('button', { name: 'Prepare a quote request' }).click();
  await expect(page.getByRole('textbox', { name: 'Quote request' })).toHaveValue(/101 members/);
  await checkWidth();
});

test('signed-in users can prepare an enterprise request from home without creating a subscription', async ({
  page,
}) => {
  await reserveSignup();
  await expect(
    await page.request.post('/api/me', {
      data: { name: 'ผู้ทดสอบ', look: { ...DEFAULT_LOOK, lz: { body: 1, eyes: 1, outfit: 1, hair: 1, acc: -1 } } },
    }),
  ).toBeOK();
  await page.goto('/');
  await expect(page.getByLabel('ชื่อบ้าน')).toBeVisible();
  const changes: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('/api/') && req.method() !== 'GET') changes.push(req.method());
  });
  await page.getByRole('link', { name: 'แพ็กเกจและราคา' }).click();
  await page.getByRole('button', { name: 'เตรียมคำขอใบเสนอราคา' }).click();
  const text = page.getByRole('textbox', { name: 'ข้อความขอใบเสนอราคา' });
  await expect(text).toHaveValue(/101 คน/);
  await expect(text).not.toBeEditable();
  await page.getByRole('spinbutton', { name: 'สมาชิกทั้งหมด' }).fill('145');
  await expect(text).toHaveValue(/145 คน/);
  await expect(page.locator('.price-result')).not.toContainText('บาท');
  await page.goto('/pricing/#enterprise');
  await expect(text).toHaveValue(/101 คน/);
  expect(changes).toEqual([]);
});
