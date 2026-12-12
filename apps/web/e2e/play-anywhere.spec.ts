import { expect, test } from '@playwright/test';
import { closePeople, gamesTab, lineUp, twoInHouse } from './helpers';

test.afterEach(closePeople);

// A table is played from wherever you stand: "เข้าวง" opens the game at once, the character neither walks nor sits, and
// a tag over the player's head tells the house what they play; a friend presses the tag to open that table.

test('เข้าวง from the spawn point opens the game without moving; a friend sees the tag and opens the table from it', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเล่นที่ไหนก็ได้');
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');
  await expect(cv).toHaveAttribute('data-me', /,/);
  const before = await cv.getAttribute('data-me');

  await gamesTab(a); // the tables are listed in the วงเกม tab of the side panel (#39)
  await a.locator('article.wong', { hasText: 'ป๊อกเด้ง' }).first().getByRole('button', { name: /^เข้า/ }).click();
  const table = a.getByRole('region', { name: 'วงป๊อกเด้ง' });
  await expect(table).toBeVisible();
  // the game's top bar has the mic: on and off without leaving the game
  await table.getByRole('button', { name: 'ไมค์ปิด' }).click();
  await expect(table.getByRole('button', { name: 'ไมค์เปิด' })).toHaveAttribute('aria-pressed', 'true');
  await table.getByRole('button', { name: 'ไมค์เปิด' }).click();
  await expect(table.getByRole('button', { name: 'ไมค์ปิด' })).toHaveAttribute('aria-pressed', 'false');
  await a.waitForTimeout(800);
  await expect(cv).toHaveAttribute('data-sitting', '0');
  expect(await cv.getAttribute('data-me')).toBe(before);
  // nobody tags a person who only looks at the table
  await expect(cvB).toHaveAttribute('data-playing', '');

  await table.getByRole('button', { name: /นั่งลงเล่น/ }).click();
  // the friend sees who plays what: one tag, on the map, for table pok-1
  await expect(cvB).toHaveAttribute('data-playing', /:pok-1$/);
  await expect(cvB).toHaveAttribute('data-game-tags', /^pok-1:/);
  expect(await cv.getAttribute('data-me')).toBe(before);

  // pressing the tag opens that table for the friend
  const box = (await cvB.getAttribute('data-game-tags'))!.split(':')[1]!.split(',').map(Number) as [
    number,
    number,
    number,
    number,
  ];
  await b.mouse.click(box[0] + box[2] / 2, box[1] + box[3] / 2);
  const tableB = b.getByRole('region', { name: 'วงป๊อกเด้ง' });
  await expect(tableB).toBeVisible();
  await tableB.getByRole('button', { name: 'กลับเข้าบ้าน' }).click();
  await expect(tableB).toHaveCount(0);

  // the friend walks out of earshot (side by side at the spawn point they heard each other)
  await expect(cvB).not.toHaveAttribute('data-hearing', '');
  await lineUp(b, cvB, 560, 620);
  await expect(cvB).toHaveAttribute('data-hearing', '');
  const away = await cvB.getAttribute('data-me');
  // seated at the same table, the two hear each other from across the house
  await gamesTab(b);
  await b.locator('article.wong', { hasText: 'ป๊อกเด้ง' }).first().getByRole('button', { name: /^เข้า/ }).click();
  await expect(tableB).toBeVisible();
  await tableB.getByRole('button', { name: /นั่งลงเล่น/ }).click();
  await expect(cvB).not.toHaveAttribute('data-hearing', '');
  await expect(cv).not.toHaveAttribute('data-hearing', '');
  expect(await cvB.getAttribute('data-me')).toBe(away);
  await tableB.getByRole('button', { name: 'ลุกจากวง' }).click();
  await expect(cvB).toHaveAttribute('data-hearing', '');

  // leaving the game leaves the character where it is
  await table.getByRole('button', { name: 'ลุกจากวง' }).click();
  await expect(table).toHaveCount(0);
  expect(await cv.getAttribute('data-me')).toBe(before);
  await expect(cvB).toHaveAttribute('data-playing', '');

  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});
