import { expect, test } from '@playwright/test';
import { closePeople, person, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('the privacy notice is one tap from sign-up and works without an account', async ({ browser }) => {
  const errors: string[] = [];
  const p = await person(await browser.newContext(), errors);
  await p.goto('/');
  await p.getByRole('link', { name: 'นโยบายความเป็นส่วนตัว' }).click();
  await expect(p).toHaveURL(/\/privacy$/);
  await expect(p.getByRole('heading', { name: 'นโยบายความเป็นส่วนตัว', level: 1 })).toBeVisible();
  for (const h of ['ใครดูแลข้อมูลของคุณ', 'เราเก็บอะไร ใช้ทำอะไร และเก็บนานแค่ไหน', 'สิทธิ์ของคุณ และวิธีใช้สิทธิ์'])
    await expect(p.getByRole('heading', { name: h })).toBeVisible();
  // no contact configured on this server: the notice points to the project page instead
  await expect(p.getByRole('link', { name: 'บน GitHub' })).toBeVisible();
  await expect(p.getByRole('row').filter({ hasText: 'สมุดประจำบ้าน' })).toContainText('สมุดไม่เก็บเนื้อหากิจกรรม');
  const transcript = p.getByRole('row').filter({ hasText: 'บทถอดเสียงประชุม ชื่อผู้พูดและเวลา' });
  await expect(transcript).toContainText('เก็บ 90 วัน ไม่เก็บไฟล์เสียง');
  await expect(transcript).toContainText('ยกเว้นคอลสองคน คอลกลุ่ม และคอลทั้งบ้าน');
  await expect(p.locator('.policy')).toContainText('ทุกคนในบ้านอ่านประวัติห้องเปิดได้ก่อนเข้าร่วม');
  // not signed in: nothing to erase
  await expect(p.getByRole('heading', { name: 'ลบข้อมูลของฉันทั้งหมด' })).toHaveCount(0);
  await p.getByRole('button', { name: 'กลับหน้าแรก' }).click();
  await expect(p.getByLabel('ชื่อที่เพื่อนเรียก')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a friend leaves and erases their messages; then erases everything else', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านลบข้อมูล');

  await b.getByRole('button', { name: 'แชท', exact: true }).click();
  await b.getByLabel('ข้อความ').fill('ข้อความที่จะลบ');
  await b.getByRole('button', { name: 'ส่ง' }).click();
  await a.getByRole('button', { name: /^แชท/ }).click();
  await expect(a.locator('.chat ol').getByText('ข้อความที่จะลบ')).toBeVisible();

  await b.keyboard.press('Escape');
  await b.getByRole('button', { name: 'อื่น ๆ', exact: true }).click();
  const erase = b.getByRole('button', { name: /ออกและลบข้อมูลของฉัน/ });
  await erase.click();
  await b.getByRole('button', { name: /กดอีกครั้งเพื่อออกและลบ/ }).click();
  await expect(b.getByRole('heading', { name: 'สร้างบ้านใหม่' })).toBeVisible();
  await expect(b.getByText('บ้านลบข้อมูล')).toHaveCount(0);

  // A's screen drops the message at once, and it does not come back after a reload
  await expect(a.locator('.chat ol').getByText('ข้อความที่จะลบ')).toHaveCount(0);
  await a.reload();
  await a.getByRole('button', { name: /^แชท/ }).click();
  await expect(a.locator('.chat')).toBeVisible();
  await expect(a.locator('.chat ol').getByText('ข้อความที่จะลบ')).toHaveCount(0);

  // the owner is told to hand over or delete the house before erasing everything
  await a.goto('/privacy');
  await expect(a.locator('.erase-all .warn')).toContainText('บ้านลบข้อมูล');
  await expect(a.getByRole('button', { name: 'ลบข้อมูลของฉันทั้งหมด' })).toHaveCount(0);

  // B erases the account and is signed out
  await b.getByRole('link', { name: 'ความเป็นส่วนตัวและการลบข้อมูล' }).click();
  await b.getByRole('button', { name: 'ลบข้อมูลของฉันทั้งหมด' }).click();
  await b.getByRole('button', { name: /กดอีกครั้งเพื่อลบ/ }).click();
  await expect(b.getByLabel('ชื่อที่เพื่อนเรียก')).toBeVisible();
  expect(await b.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('tw-')))).toEqual([]);
  expect(errors.filter((e) => !/40[34]|Failed to load resource/.test(e))).toEqual([]);
});

test('a phone with no house cache can erase its account but cannot orphan an owned house', async ({ browser }) => {
  const { a, b } = await twoInHouse(browser, [], 'บ้านจากอีกเครื่อง');
  const id = new URL(a.url()).pathname.split('/')[2]!;
  for (const original of [a, b]) {
    const phone = await browser.newContext({
      storageState: { cookies: await original.context().cookies(), origins: [] },
      viewport: { width: 320, height: 568 },
      hasTouch: true,
      isMobile: true,
    });
    try {
      const page = await phone.newPage();
      await page.goto('/privacy');
      await page.getByRole('button', { name: 'ลบข้อมูลของฉันทั้งหมด' }).tap();
      await page.getByRole('button', { name: /กดอีกครั้งเพื่อลบ/ }).tap();
      if (original === a) {
        await expect(page.locator('.erase-all .warn')).toContainText('บ้านจากอีกเครื่อง');
        await expect(page.locator('.erase-all button')).toHaveCount(0);
      } else {
        await expect(page.getByLabel('ชื่อที่เพื่อนเรียก')).toBeVisible();
        expect(await (await original.request.get('/api/me')).json()).toEqual({ me: null });
      }
    } finally {
      await phone.close();
    }
  }
  const { house } = await (await a.request.get(`/api/houses/${id}`)).json();
  expect(house.members).toHaveLength(1);
  expect(house.role).toBe('owner');
});

test('diagnostics are anonymous, deduplicated and previewed before a manual report', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const endpoint = '/api/client-errors';
  const requests: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith(endpoint)) requests.push(r.postData() ?? '');
  });
  await page.goto('/privacy?test=private');
  const details = page.locator('details').filter({ hasText: 'แจ้งว่าแอปปิดเองครั้งก่อน' });
  await details.locator('summary').click();
  expect(await details.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  expect(await details.getByRole('button').evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(
    40,
  );
  const preview = await details.locator('pre').innerText();
  expect(JSON.parse(preview)).toEqual({
    source: 'manual',
    platform: 'web',
    code: 'unexpected_exit_reported',
    build: expect.stringMatching(/^\d+$/),
  });
  expect(requests).toEqual([]);
  await page.context().addCookies([{ url: page.url(), name: 'sample', value: 'private' }]);
  const received = () => page.waitForResponse((r) => r.url().endsWith(endpoint));
  const sent = received();
  await details.getByRole('button', { name: 'ส่งข้อมูลที่แสดง' }).click();
  const manual = await sent;
  expect(manual.status()).toBe(204);
  expect(await manual.request().headerValue('cookie')).toBeNull();
  expect((await manual.request().headerValue('referer')) ?? '').not.toContain('private');
  expect(JSON.parse(requests[0]!)).toEqual(JSON.parse(preview));
  await expect(details.getByRole('status')).toHaveText('ส่งรายงานแล้ว');

  const auto = received();
  await page.evaluate(() => {
    for (let i = 0; i < 2; i++) window.dispatchEvent(new ErrorEvent('error', { message: 'private' }));
  });
  expect((await auto).status()).toBe(204);
  expect(requests).toHaveLength(2);
  expect(JSON.parse(requests[1]!)).toEqual({ ...JSON.parse(preview), source: 'web', code: 'script_error' });
});
