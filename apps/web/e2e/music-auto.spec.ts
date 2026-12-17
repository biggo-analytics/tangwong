import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

const panel = (p: Page) => p.locator('#mu-panel');
const sw = (p: Page) => panel(p).getByRole('checkbox', { name: 'คิวหมดแล้วเพิ่มเพลงที่คล้ายกันต่อเอง' });

// What the house does when the queue runs out is tested in the worker (music-auto.test.ts); here the switch itself.
test('the switch for similar songs is shared by the house, and stays on for a person who comes back', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเพลงต่อเอง');
  for (const p of [a, b]) await p.route('https://i.ytimg.com/**', (r) => r.abort());
  await a.locator('.side-foot .mu-card').click();
  await expect(sw(a)).not.toBeChecked();

  await sw(a).check();
  await b.locator('.side-foot .mu-card').click();
  await expect(sw(b)).toBeChecked();

  await b.reload();
  await b.locator('.side-foot .mu-card').click();
  await expect(sw(b)).toBeChecked();

  await sw(b).uncheck();
  await expect(sw(a)).not.toBeChecked();
  expect(errors).toEqual([]);
});
