import { expect, test } from '@playwright/test';
import { closePeople, openSection, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('a weekly LINE event opens the selected occurrence, promotes a waiting friend and leads to the selected table', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านนัดวง', undefined, 'v1');
  await openSection(a, 'นัด', 'นัดวง');
  const form = a.locator('.sched-form');
  await form.locator('select').first().selectOption('dummy');
  await form.getByLabel('โต๊ะเกม').selectOption('dum-1');
  await form.getByLabel('นัดซ้ำ').selectOption('2');
  await form.getByRole('spinbutton').fill('1');
  await form.getByRole('button', { name: 'สร้างนัด' }).click();
  const events = a.locator('.sched article.ev');
  await expect(events).toHaveCount(2);
  const second = events.nth(1);
  const href = await second.getByRole('link', { name: 'แชร์นัดลง LINE' }).getAttribute('href');
  const share = new URL(href!);
  expect(share.origin + share.pathname).toBe('https://social-plugins.line.me/lineit/share');
  expect(share.searchParams.get('url')).toBe('');
  expect(share.search).not.toContain('+');
  const text = share.searchParams.get('text')!;
  expect(text).not.toContain('invite=');
  const destination = text.split(' ').at(-1)!;
  expect(destination).toMatch(/\/h\/[a-z0-9]{10}\?event=\d+$/);
  await b.goto(destination);
  const picked = b.locator('.sched article.ev').first();
  await expect(picked).toContainText('นัดจากลิงก์');
  await expect(picked).toContainText('ครั้งที่ 2/2');
  await picked.getByRole('button', { name: 'เข้าคิว' }).click();
  await expect(picked).toContainText('คิวที่ 1');
  const join = picked.getByRole('button', { name: /^ไปที่โต๊ะ/ });
  await expect(join).toBeDisabled();
  await second.getByRole('button', { name: /^ไม่มา/ }).click();
  await expect(picked.locator('.who-comes')).toHaveText('คุณ');
  await join.click();
  await expect(b.getByRole('region', { name: 'วงดัมมี่' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('direct meeting and table links ask before entry, and missing destinations fail closed', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านทดสอบลิงก์', undefined, 'v1');
  // A warm module cache can outrun the furniture catalogue on a second navigation.
  // Delay delivery from fetch even if the service worker has already cached the file.
  await b.addInitScript(() => {
    const request = window.fetch.bind(window);
    window.fetch = async (...args) => {
      const response = await request(...args);
      if (/\/assets\/decor-[^/]+\.json$/.test(response.url)) await new Promise((resolve) => setTimeout(resolve, 450));
      return response;
    };
  });
  const url = a.url();
  await b.goto(`${url}?meet=meet`);
  await expect(b.getByRole('button', { name: /^เข้าห้อง · ห้องประชุม/ })).toBeVisible();
  await b.getByRole('button', { name: 'อยู่ที่บ้าน' }).click();
  await b.goto(`${url}?table=dum-999`);
  await expect(b.getByText('ไม่พบห้องหรือโต๊ะนี้แล้ว ตรวจสอบลิงก์กับผู้ชวน')).toBeVisible();
  await b.goto(`${url}?table=dum-1`);
  await b.getByRole('button', { name: /^ไปที่โต๊ะ · วงดัมมี่/ }).click();
  await expect(b.getByRole('region', { name: 'วงดัมมี่' })).toBeVisible();
  expect(errors).toEqual([]);
});
