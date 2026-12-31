import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

type Mail = { subject: string; html: string; headers: Record<string, string> };

/** What the test server kept instead of sending it (E2E_FAKE_MAIL). */
async function mailTo(page: Page, address: string, subject: RegExp): Promise<Mail> {
  let found: Mail | undefined;
  await expect
    .poll(
      async () => {
        const res = await page.request.get(`/api/e2e/mail?to=${encodeURIComponent(address)}`);
        found = ((await res.json()) as { mails: Mail[] }).mails.find((mail) => subject.test(mail.subject));
        return !!found;
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  return found!;
}

test('a member confirms an address, gets news of the house by mail and stops it from there', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านส่งอีเมล');
  const address = `mail-${Date.now()}@example.test`;

  await b
    .getByRole('button', { name: /แจ้งเตือน/ })
    .first()
    .click();
  await b.getByRole('button', { name: 'ตั้งค่าแจ้งเตือน' }).click();
  const group = b.locator('.nsgrp', { hasText: 'แจ้งเตือนทางอีเมล' });
  await group.getByLabel('อีเมลที่จะรับแจ้งเตือน').fill(address);
  await group.getByRole('button', { name: 'ส่งรหัส' }).click();
  const code = /\d{6}/.exec((await mailTo(b, address, /รหัส/)).subject)![0];
  await group.getByLabel('ใส่รหัสจากอีเมล').fill(code);
  await group.getByRole('button', { name: 'ยืนยัน', exact: true }).click();
  await expect(group.getByText('ยืนยันแล้ว เห็นได้แค่คุณ')).toBeVisible();
  await expect(group.getByRole('checkbox', { name: 'บ้านและสิทธิ์' })).toBeChecked();
  await expect(group.getByRole('checkbox', { name: 'รับอีเมลจากบ้านนี้' })).toBeChecked();

  // the owner hands the house over, and the new owner reads about it in a mail
  const to = await b.evaluate(async () => {
    const res = await fetch('/api/me');
    return ((await res.json()) as { me: { uid: string } }).me.uid;
  });
  const handed = await a.evaluate(async (uid) => {
    const res = await fetch(`/api/houses/${location.pathname.split('/')[2]}/transfer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: uid }),
    });
    return res.status;
  }, to);
  expect(handed).toBe(200);
  const mail = await mailTo(b, address, /คุณเป็นเจ้าของบ้าน/);
  expect(mail.html).toContain('ต้น โอนบ้านให้คุณ');

  // the link at the end asks first, and stops this one topic
  const stop = new URL(mail.headers['List-Unsubscribe']!.slice(1, -1));
  await b.goto(stop.pathname + stop.search);
  await expect(b.getByRole('heading')).toHaveText('หยุดส่งอีเมลเรื่อง “บ้านและสิทธิ์” ไหม');
  await b.getByRole('button', { name: 'หยุดส่งเรื่องนี้' }).click();
  await expect(b.getByRole('heading')).toHaveText('หยุดส่งเรื่อง “บ้านและสิทธิ์” แล้ว');
  await b.getByRole('link', { name: 'เปิดบัญชีของฉัน' }).click();
  const account = b.getByRole('dialog');
  await expect(account.getByRole('checkbox', { name: 'บ้านและสิทธิ์' })).not.toBeChecked();
  await expect(account.getByRole('checkbox', { name: 'เรื่องที่แจ้งทีมงาน' })).toBeChecked();
  expect(new URL(b.url()).search).toBe('');

  await account.getByRole('button', { name: 'เอาอีเมลออก' }).click();
  await account.getByRole('button', { name: 'ยืนยันเอาออก' }).click();
  await expect(account.getByLabel('อีเมลที่จะรับแจ้งเตือน')).toBeVisible();
  await expect(account.getByText(address)).toHaveCount(0);
  expect(errors).toEqual([]);
});
