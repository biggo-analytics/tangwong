import { expect, test } from '@playwright/test';
import { closePeople, gamesTab, twoInHouse } from './helpers';

test.afterEach(closePeople);

// Over a head there is one kind of name tag, standing or sitting. The little face picture that used to replace it
// while people were within earshot of each other is only for a person whose camera is on.

test('people within earshot of each other wear the same name tag, not a face picture', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านป้ายชื่อ');
  for (const page of [a, b]) {
    const cv = page.locator('#wc');
    await expect(cv).toHaveAttribute('data-hearing', /\S/);
    await expect
      .poll(async () => ((await cv.getAttribute('data-name-tags')) ?? '').split(';').filter(Boolean).length)
      .toBe(2);
    const tags = ((await cv.getAttribute('data-name-tags')) ?? '').split(';');
    for (const t of tags) expect(t).toMatch(/^[^:]+:pill,/);
  }
  expect(errors).toEqual([]);
});

test('what a person plays shows as a game icon in their name tag, which opens the table', async ({ browser }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านป้ายเกม');
  const cvB = b.locator('#wc');
  await gamesTab(a);
  await a.locator('article.wong', { hasText: 'ป๊อกเด้ง' }).first().getByRole('button', { name: /^เข้า/ }).click();
  await a
    .getByRole('region', { name: 'วงป๊อกเด้ง' })
    .getByRole('button', { name: /นั่งลงเล่น/ })
    .click();
  await expect(cvB).toHaveAttribute('data-game-tags', /^pok-1:/);

  // one tag, not a tag and a green strip: the game tag is the name tag itself (same size), the friend's own tag has no game
  const game = ((await cvB.getAttribute('data-game-tags')) ?? '').split(':')[1]!.split(',').map(Number);
  const tags = ((await cvB.getAttribute('data-name-tags')) ?? '').split(';').filter(Boolean);
  const others = tags.filter((t) => !t.startsWith('me:')).map((t) => t.split(':')[1]!.split(',').slice(1).map(Number));
  expect(others).toHaveLength(1);
  expect([game[2], game[3]]).toEqual([others[0]![2], others[0]![3]]);
  expect(errors).toEqual([]);
});
