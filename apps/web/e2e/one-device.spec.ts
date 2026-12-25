import { expect, test } from '@playwright/test';
import { closePeople, person, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('one account in a house from two devices: asked first, then the first device is let go and can move back', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านเครื่องเดียว');
  const houseUrl = a.url();
  // the same sign-in on a second device: the cookies are shared, but its localStorage (the device id) is its own
  const cookies = (await a.context().storageState()).cookies;
  const ctx2 = await browser.newContext({ storageState: { cookies, origins: [] } });
  const second = await person(ctx2, errors);

  await second.goto(houseUrl);
  const ask = second.getByRole('dialog', { name: /บัญชีนี้ใช้อยู่ที่อีกเครื่อง/ });
  await expect(ask).toBeVisible({ timeout: 30000 });
  // the first device is untouched while the question is open
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await expect(a.getByRole('dialog')).toHaveCount(0);

  // yes: the second device is in, the first is let go and says so
  await ask.getByRole('button', { name: 'ใช้เครื่องนี้แทน' }).click();
  await expect(second.getByText('เชื่อมต่อแล้ว')).toBeVisible({ timeout: 30000 });
  const gone = a.getByRole('dialog', { name: /ใช้งานอยู่ที่เครื่องอื่น/ });
  await expect(gone).toBeVisible({ timeout: 30000 });

  // and back: the first device takes the account again, the second is let go
  await gone.getByRole('button', { name: 'ใช้เครื่องนี้แทน' }).click();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible({ timeout: 30000 });
  await expect(second.getByRole('dialog', { name: /ใช้งานอยู่ที่เครื่องอื่น/ })).toBeVisible({ timeout: 30000 });

  // a refresh on the device that is in is not asked
  await a.reload();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible({ timeout: 30000 });
  await expect(a.getByRole('dialog')).toHaveCount(0);
  expect(errors.filter((e) => !/WebSocket|4009|4010/.test(e))).toEqual([]);
});

test('saying no keeps the second device out of the house', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านไม่ย้าย');
  const cookies = (await a.context().storageState()).cookies;
  const ctx2 = await browser.newContext({ storageState: { cookies, origins: [] } });
  const second = await person(ctx2, errors);
  await second.goto(a.url());
  const ask = second.getByRole('dialog', { name: /บัญชีนี้ใช้อยู่ที่อีกเครื่อง/ });
  await expect(ask).toBeVisible({ timeout: 30000 });
  await ask.getByRole('button', { name: 'ไม่ใช้' }).click();
  await expect(second.getByRole('dialog')).toHaveCount(0);
  await expect(second).not.toHaveURL(/\/h\//);
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
});

test('a second tab of the same device asks first, then the old tab can take it back', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านแท็บเดียว');
  const second = await a.context().newPage();
  second.on('pageerror', (e) => errors.push(e.message));
  await second.goto(a.url());
  const ask = second.getByRole('dialog', { name: /เปิดอยู่ในแท็บอื่น/ });
  await expect(ask).toBeVisible({ timeout: 30000 });
  await expect(ask.getByRole('button', { name: 'ปิดแท็บนี้' })).toBeVisible();
  // the first tab is untouched while the question is open
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await expect(a.getByRole('dialog')).toHaveCount(0);

  await ask.getByRole('button', { name: 'ใช้ที่แท็บนี้แทน' }).click();
  await expect(second.getByText('เชื่อมต่อแล้ว')).toBeVisible({ timeout: 30000 });
  const gone = a.getByRole('dialog', { name: /ย้ายไปใช้อีกแท็บแล้ว/ });
  await expect(gone).toBeVisible({ timeout: 30000 });
  // the other person counts them once
  await expect(b.getByText('ออนไลน์ 2 คน')).toBeVisible();

  await gone.getByRole('button', { name: 'ใช้ที่นี่' }).click();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible({ timeout: 30000 });
  await expect(second.getByRole('dialog', { name: /ย้ายไปใช้อีกแท็บแล้ว/ })).toBeVisible({ timeout: 30000 });
  await expect(a.getByRole('dialog')).toHaveCount(0);
  expect(errors.filter((e) => !/WebSocket|4009|4010/.test(e))).toEqual([]);
});
