import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

for (const size of [
  { width: 1280, height: 520 },
  { width: 390, height: 640 },
]) {
  test(`the person card stays fully inside the screen above the dock (${size.width}x${size.height})`, async ({
    browser,
  }) => {
    const errors: string[] = [];
    const { a } = await twoInHouse(browser, errors, 'บ้านการ์ด');
    await a.setViewportSize(size);
    await a.getByRole('button', { name: /เมนูบ้าน/ }).click();
    await a.locator('.person-btn', { hasText: 'แพรว' }).first().click();
    const card = a.locator('.ppop');
    await expect(card).toBeVisible();
    await expect(card.getByRole('button', { name: 'เรียก', exact: true })).toBeVisible();
    for (const viewport of [size, { width: 568, height: 320 }]) {
      await a.setViewportSize(viewport);
      await expect(card).toBeInViewport({ ratio: 0.99 });
      await expect
        .poll(() =>
          a.evaluate(
            () =>
              document.querySelector('.ppop')!.getBoundingClientRect().bottom <=
              document.querySelector('.dock')!.getBoundingClientRect().top,
          ),
        )
        .toBe(true);
    }
    await card.getByRole('button', { name: 'ปิด', exact: true }).click();
    await expect(card).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('the red "วางสาย" button in the private-talk pill has white text', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านวางสาย');
  await a.locator('.person-btn', { hasText: 'แพรว' }).click();
  await a.getByRole('button', { name: 'คุยกับคนนี้' }).click();
  await b.getByRole('button', { name: 'รับ', exact: true }).click();
  const hang = a.locator('.lpill').getByRole('button', { name: 'วางสาย' });
  await expect(hang).toBeVisible();
  expect(await hang.evaluate((el) => getComputedStyle(el).color)).toBe('rgb(255, 255, 255)');
  expect(errors).toEqual([]);
});

test('two tabs that start with the same tab id (duplicate tab): the copy is asked, the first stays', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านสองแท็บ');
  const ctx = a.context();
  const url = a.url();
  const second = await ctx.newPage();
  // "duplicate tab" copies the sessionStorage, so the copy starts with the same tab id
  const id = await a.evaluate(() => sessionStorage.getItem('tw-tab'));
  expect(id).toBeTruthy();
  await second.addInitScript((v) => sessionStorage.setItem('tw-tab', v as string), id);
  await second.goto(url);
  // the copy took a tab id of its own, so it is asked like any second tab and the first one is left alone
  await expect(second.getByRole('dialog', { name: /เปิดอยู่ในแท็บอื่น/ })).toBeVisible();
  expect(await second.evaluate(() => sessionStorage.getItem('tw-tab'))).not.toBe(id);
  await a.waitForTimeout(3500);
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await expect(a.getByRole('dialog')).toHaveCount(0);
  expect(errors.filter((e) => !/WebSocket|4009/.test(e))).toEqual([]);
});
