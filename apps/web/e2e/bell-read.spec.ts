import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

async function openChat(p: Page) {
  await p.getByRole('button', { name: /^แชท/ }).click();
  await expect(p.locator('.chat').getByLabel('ข้อความ')).toBeVisible();
}

test('the bell keeps its filters whole with a long list, and opening it clears the count', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านกระดิ่ง');
  await openChat(a);
  await a.locator('.chat').getByLabel('ข้อความ').fill('@แพรว ดูหน่อย');
  await a.locator('.chat').getByRole('button', { name: 'ส่ง' }).click();
  const badge = b.locator('.bell').locator('xpath=..').locator('.nbadge');
  await expect(badge).toHaveText('1');
  // lines from one room are merged, so a long list is put into this device's storage
  await b.evaluate(() => {
    const key = Object.keys(localStorage).find(
      (k) => k.includes('notice') && localStorage.getItem(k)?.startsWith('['),
    )!;
    const at = Date.now();
    const list = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, text: `รายการที่ ${i + 1}`, at, kind: 'info' }));
    localStorage.setItem(key, JSON.stringify(list));
  });
  await b.reload();
  await expect(badge).toHaveText('12');
  await b.setViewportSize({ width: 1130, height: 560 });
  const bell = b.getByRole('button', { name: 'แจ้งเตือน', exact: true });
  await bell.click();
  const pop = b.locator('.bellpop');
  await expect(pop.locator('.bp-dot')).toHaveCount(12);
  // each chip is drawn whole: its row is as tall as the text inside
  const cut = await pop.locator('.bp-filt').evaluate((row) => {
    const box = row.getBoundingClientRect();
    return [...row.querySelectorAll('button')].filter(
      (c) => c.getBoundingClientRect().bottom > box.bottom + 0.5 || c.scrollHeight > c.clientHeight,
    ).length;
  });
  expect(cut).toBe(0);
  await expect(badge).toHaveCount(0);
  await bell.click();
  await bell.click();
  await expect(pop.locator('.bp-item')).toHaveCount(12);
  await expect(pop.locator('.bp-dot')).toHaveCount(0);
  expect(errors).toEqual([]);
});
