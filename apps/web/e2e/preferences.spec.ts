import { expect, test } from '@playwright/test';
import { reserveSignup } from './helpers';

test('language and system theme change without losing the nickname or resetting after reload', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.goto('/');
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-mode', 'night');
  await page.getByLabel('ชื่อที่เพื่อนเรียก').fill('Som');
  await page.getByRole('combobox', { name: /Language/ }).selectOption('en');
  await expect(page.getByLabel('Nickname')).toHaveValue('Som');
  await expect(root).toHaveAttribute('lang', 'en');
  await page.getByRole('button', { name: 'Customize' }).click();
  await page.getByRole('tab', { name: 'Hair' }).press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Outfit' })).toBeFocused();
  await expect(page.getByRole('tabpanel', { name: 'Outfit' })).toBeVisible();
  expect(await page.getByRole('main').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
  const selector = page.getByRole('combobox', { name: 'Theme' });
  await selector.selectOption('day');
  await expect(root).toHaveAttribute('data-mode', 'day');
  await page.reload();
  await expect(selector).toHaveValue('day');
  await expect(root).toHaveAttribute('data-mode', 'day');
  await selector.selectOption('system');
  await expect(root).toHaveAttribute('data-mode', 'night');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(root).toHaveAttribute('data-mode', 'day');
});

// Only the linked-account fixture intercepts OAuth data. Let the Worker handle sign-up and sign-out.
const accountTest = test.extend({ serviceWorkers: 'block' });
accountTest(
  'install help traps keyboard focus and signing out every device requires confirmation',
  async ({ page }) => {
    await page.route('**/api/auth/providers', (r) => r.fulfill({ json: { google: true } }));
    await page.route('**/api/me/links', (r) =>
      r.fulfill({ json: { links: [{ id: '1', provider: 'google', label: 'Som', email: null, at: 1 }] } }),
    );
    await page.goto('/');
    await page.getByLabel('ชื่อที่เพื่อนเรียก').fill('Som');
    await reserveSignup();
    await page.getByRole('button', { name: 'เข้าบ้าน' }).click();
    const signOut = page.getByRole('button', { name: 'ลงชื่อออกทุกอุปกรณ์', exact: true });
    await expect(signOut).toBeVisible();
    const header = page.locator('.home-head');
    const install = page.locator('#downloads').getByRole('button', { name: 'ติดตั้งเป็นแอป' });
    await expect(header.getByRole('button', { name: 'ติดตั้งเป็นแอป', includeHidden: true })).toHaveCount(0);
    await expect(install).toBeVisible();
    await page.setViewportSize({ width: 320, height: 640 });
    await header.getByRole('button', { name: 'ตั้งค่า' }).click();
    await expect(header.getByRole('combobox', { name: 'ธีม' })).toBeVisible();
    await expect(header.getByRole('button', { name: 'ติดตั้งเป็นแอป' })).toHaveCount(0);
    expect(await header.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await header.getByRole('button', { name: 'ตั้งค่า' }).click();
    await page.setViewportSize({ width: 1280, height: 800 });
    // Simulate a browser without a native install event, even if Chrome makes an offer.
    await install.evaluate(() => {
      const event = new Event('beforeinstallprompt', { cancelable: true });
      Object.assign(event, {
        prompt: async () => {
          throw new Error('unavailable');
        },
      });
      dispatchEvent(event);
    });
    await install.press('Enter');
    const modal = page.getByRole('dialog');
    await expect(modal.getByText(/Safari/)).toBeVisible();
    await expect(modal).toContainText('เปิดเป็นเว็บแอป');
    await expect(modal).toContainText('ไฟล์ → เพิ่มไปยัง Dock');
    await expect(modal).toContainText('ผูกบัญชีก่อนติดตั้ง');
    await page.keyboard.press('Tab');
    const close = modal.getByRole('button', { name: 'ปิด' });
    await expect(close).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(close).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(install).toBeFocused();
    let requests = 0;
    page.on('request', (r) => {
      if (new URL(r.url()).pathname === '/api/logout/all') requests++;
    });
    await signOut.click();
    expect(requests).toBe(0);
    await page.getByRole('button', { name: 'ยืนยันลงชื่อออกทุกอุปกรณ์' }).click();
    await expect(page.getByLabel('ชื่อที่เพื่อนเรียก')).toBeVisible();
    expect(requests).toBe(1);
    expect((await (await page.request.get('/api/me')).json()).me).toBeNull();
  },
);

test('signing out closes the other tab and a different profile does not inherit the house list', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await page.getByLabel('ชื่อที่เพื่อนเรียก').fill('แป้ง');
  await reserveSignup();
  await page.getByRole('button', { name: 'เข้าบ้าน', exact: true }).click();
  await page.getByLabel('ชื่อบ้าน').fill('บ้านบัญชีแรก');
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await page.getByRole('button', { name: 'สร้างบ้าน', exact: true }).click();
  await expect(page.locator('#wc')).toBeVisible();
  const other = await context.newPage();
  await other.goto('/');
  await expect(other.getByText('บ้านบัญชีแรก')).toBeVisible();
  await other.getByRole('button', { name: 'ออกจากระบบ', exact: true }).click();
  await expect(other.getByLabel('ชื่อที่เพื่อนเรียก')).toBeVisible();
  await expect(page.locator('#wc')).toHaveCount(0);
  await expect(page.getByLabel('ชื่อที่เพื่อนเรียก')).toBeVisible();
  await other.getByLabel('ชื่อที่เพื่อนเรียก').fill('ใหม่');
  await reserveSignup();
  await other.getByRole('button', { name: 'เข้าบ้าน', exact: true }).click();
  await expect(other.getByRole('heading', { name: 'สร้างบ้านใหม่' })).toBeVisible();
  await expect(other.getByText('บ้านบัญชีแรก')).toHaveCount(0);
});

test('Apple install instructions fit a small phone even after rotating and changing language', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  await page.getByRole('combobox', { name: /Language/ }).selectOption('en');
  const install = page.getByRole('button', { name: 'Install app' });
  await install.evaluate(() => dispatchEvent(new Event('beforeinstallprompt', { cancelable: true })));
  await install.click();
  const modal = page.getByRole('dialog', { name: 'Install app' });
  await expect(modal).toContainText('Open as Web App');
  await expect(modal).toContainText('iOS 16.4');
  await expect(modal).toContainText('File → Add to Dock');
  for (const size of [
    { width: 320, height: 568 },
    { width: 568, height: 320 },
  ]) {
    await page.setViewportSize(size);
    expect(await modal.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  }
  await modal.getByRole('button', { name: 'Close' }).click();
  await expect(modal).toBeHidden();
});

test('the Apple client omits browser installation but keeps language and theme controls', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: `${navigator.userAgent} TangWongApple/1` });
  });
  await page.goto('/');
  await expect(page.getByLabel('ชื่อที่เพื่อนเรียก')).toBeVisible();
  await expect(page.getByRole('button', { name: 'ติดตั้งเป็นแอป' })).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: /Language/ })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'ธีม' })).toBeVisible();
});
