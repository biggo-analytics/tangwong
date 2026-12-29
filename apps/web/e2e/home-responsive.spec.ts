import { expect, type Locator, test } from '@playwright/test';
import { DEFAULT_LOOK } from '@tangwong/protocol';
import { onboard, reserveSignup } from './helpers';

// Keep the simulated external account and privacy contact under Playwright routing on reload.
test.use({ isMobile: true, hasTouch: true, locale: 'th-TH', serviceWorkers: 'block' });

test('the nickname stays reachable when a phone keyboard shrinks the entire WebView', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 719 });
  await page.goto('/');
  await page.getByRole('button', { name: 'เริ่มใช้งานฟรี' }).tap();
  const field = page.locator('.welcome-join input[autocomplete=nickname]');
  await expect(field).toBeFocused();
  await expect(field).toBeInViewport({ ratio: 1 });
  // WebKit can retain this pre-resize position throughout its keyboard animation.
  await expect.poll(() => field.evaluate((el) => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(350);
  await field.pressSequentially('draft');
  await page.setViewportSize({ width: 390, height: 350 });
  await expect(field).toBeInViewport({ ratio: 1 });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('draft');
  await expect
    .poll(() =>
      field.evaluate((el) => {
        const box = el.getBoundingClientRect();
        return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === el;
      }),
    )
    .toBe(true);
  await page.setViewportSize({ width: 390, height: 719 });
  await expect(field).toHaveValue('draft');
});

// Each page and the profile dialog scroll independently of the document.
async function fitsPhone(panel: Locator) {
  await expect(panel).toBeVisible();
  expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  const small = await panel
    .locator('button:visible, input:visible, a.btn:visible, summary:visible')
    .evaluateAll((items) =>
      items
        .filter((item) => {
          const { width, height } = item.getBoundingClientRect();
          return width < 40 || height < 40;
        })
        .map((item) => item.getAttribute('aria-label') ?? item.textContent),
    );
  expect(small).toEqual([]);
}

for (const viewport of [
  { width: 320, height: 568 },
  { width: 568, height: 320 },
]) {
  test(`sign-up, the compact and expanded avatar editor, account and privacy fit ${viewport.width}×${viewport.height}`, async ({
    page,
    request,
  }) => {
    await page.setViewportSize(viewport);
    // Exercise long unbroken names and a linked account without an external sign-in.
    const house = 'W'.repeat(40);
    const contact = `https://example.com/${'privacy'.repeat(12)}`;
    // Give the phone a real non-owner membership. The request fixture has its own cookie jar.
    await reserveSignup();
    await expect(
      await request.post('/api/me', {
        data: { name: 'เจ้าของ', look: { ...DEFAULT_LOOK, lz: { body: 1, eyes: 1, outfit: 1, hair: 1, acc: -1 } } },
      }),
    ).toBeOK();
    const created = await request.post('/api/houses', { data: { name: house } });
    await expect(created).toBeOK();
    const { id } = (await created.json()).house;
    const invitation = await request.post(`/api/houses/${id}/invite`, { data: {} });
    await expect(invitation).toBeOK();
    const { invite } = await invitation.json();
    await page.route('**/api/auth/providers', (r) => r.fulfill({ json: { google: true, microsoft: true } }));
    await page.route('**/api/me/links', (r) =>
      r.fulfill({
        json: {
          links: [
            { id: '1', provider: 'google', label: 'A'.repeat(36), email: `${'a'.repeat(50)}@example.com`, at: 1 },
          ],
        },
      }),
    );
    await page.route('**/api/about', (r) => r.fulfill({ json: { app: 'ตั้งวง', contact } }));

    await page.goto('/');
    const main = page.getByRole('main');
    const nickname = page.getByLabel('ชื่อที่เพื่อนเรียก');
    await nickname.fill('W'.repeat(24));
    await expect(page.getByRole('link', { name: /Microsoft/ })).toBeVisible();
    await fitsPhone(main);
    await page.getByRole('button', { name: 'หมุนขวา' }).tap();
    const customize = page.getByRole('button', { name: 'แต่งเอง', exact: true });
    await expect(customize).toHaveAttribute('aria-expanded', 'false');
    await customize.tap();
    await expect(customize).toHaveAttribute('aria-expanded', 'true');
    await page.getByRole('tab', { name: 'ชุด', exact: true }).tap();
    await fitsPhone(main);
    await page.getByRole('tab', { name: 'ผิว', exact: true }).tap();
    await page.getByRole('button', { name: 'ผิว 2', exact: true }).tap();
    await fitsPhone(main);
    await page.getByRole('button', { name: 'เข้าบ้าน' }).tap();

    await expect(page.getByLabel('ชื่อบ้าน')).toBeVisible();
    await expect(await page.request.post(`/api/houses/${id}/join`, { data: { invite } })).toBeOK();
    await page.reload();
    await expect(main.getByText(house)).toBeVisible();
    await expect(main.getByRole('button', { name: /W.*เข้าบ้าน/ })).toBeVisible();
    const settings = page.getByRole('button', { name: 'ตั้งค่า', exact: true });
    await expect(page.getByRole('combobox', { name: 'ธีม' })).toBeHidden();
    await settings.tap();
    await page.getByRole('combobox', { name: 'ธีม' }).selectOption('night');
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'night');
    await fitsPhone(main);
    await settings.tap();
    const dialog = page.getByRole('dialog');
    await page.getByRole('button', { name: 'เข้าด้วยลิงก์ชวน' }).tap();
    await expect(dialog.getByLabel('ลิงก์ชวน')).toBeFocused();
    await fitsPhone(dialog);
    await dialog.getByRole('button', { name: 'ปิด' }).tap();
    const account = page.getByRole('button', { name: /เมนูบัญชี/ });
    await account.tap();
    const menu = page.getByRole('menu');
    await fitsPhone(menu);
    await menu.getByRole('menuitem', { name: /บัญชีของฉัน/ }).tap();
    await fitsPhone(dialog);
    await dialog.getByRole('button', { name: 'ยกเลิกผูก' }).tap();
    await expect(dialog.getByRole('button', { name: /ยืนยัน/ })).toBeVisible();
    await fitsPhone(dialog);
    await dialog.getByRole('button', { name: /แก้ชื่อและหน้าตา/ }).tap();
    await fitsPhone(dialog);
    await nickname.fill('ต้น');
    await dialog.getByRole('button', { name: 'บันทึก' }).tap();
    await expect(page.getByRole('button', { name: /ต้น · เมนูบัญชี/ })).toBeVisible();

    await page.getByRole('link', { name: 'ความเป็นส่วนตัวและการลบข้อมูล' }).tap();
    await expect(page.getByRole('link', { name: contact })).toBeVisible();
    await page.getByRole('button', { name: 'ลบข้อมูลของฉันทั้งหมด' }).scrollIntoViewIfNeeded();
    await fitsPhone(main);
    const back = page.getByRole('button', { name: 'กลับหน้าแรก' });
    await expect(back).toBeInViewport();
    await back.tap();
    await page.getByRole('button', { name: 'สร้างบ้านใหม่', exact: true }).tap();
    await expect(dialog.getByLabel('ชื่อบ้าน')).toBeFocused();
    await fitsPhone(dialog);
  });
}

// The bell and the chips wrap onto a second row on a narrow map, so the activity button may not share it.
for (const width of [320, 360, 390]) {
  test(`the activity button clears the top bar on a ${width}px map`, async ({ page }) => {
    await page.setViewportSize({ width, height: 640 });
    await page.goto('/');
    await onboard(page, 'ต้น');
    await page.getByLabel('ชื่อบ้าน').fill('บ้านจอแคบ');
    await page.getByRole('button', { name: 'ต่อไป', exact: true }).tap();
    await page.getByRole('button', { name: 'สร้างบ้าน' }).tap();
    const activity = page.getByRole('button', { name: 'กิจกรรมในบ้าน', exact: true });
    // The house itself loads lazily, which can be slow on a busy runner.
    await expect(activity).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.chip-pill b')).toHaveText(/\d/);
    // The widest balance the pill can show: it then reaches furthest to the left.
    await page.locator('.chip-pill b').evaluate((el) => {
      el.textContent = '999,999,999';
    });
    const a = (await activity.boundingBox())!;
    for (const selector of ['.menu-btn', '.loc', '.bellwrap', '.chip-pill', '.mapctl']) {
      const b = (await page.locator(selector).boundingBox())!;
      const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
      expect(apart, `${selector} overlaps the activity button`).toBe(true);
    }
  });
}
