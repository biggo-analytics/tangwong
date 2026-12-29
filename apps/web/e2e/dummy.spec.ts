import { expect, test } from '@playwright/test';
import { closePeople, gamesTab, onboard, person } from './helpers';

test.afterEach(closePeople);

test('play Dummy against a bot: deal, draw, discard, bot turn', async ({ browser }) => {
  const errors: string[] = [];
  const a = await person(await browser.newContext(), errors);
  await a.goto('/');
  await onboard(a, 'ต้น');
  await a.getByLabel('ชื่อบ้าน').fill('บ้านดัมมี่');
  await a.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await a.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();

  await gamesTab(a);
  await a.locator('article.wong', { hasText: 'ดัมมี่' }).getByRole('button', { name: 'เข้าวง' }).click();
  const t = a.getByRole('region', { name: 'วงดัมมี่' });
  await expect(t.getByRole('heading', { name: 'วงดัมมี่' })).toBeVisible();
  await t.getByRole('button', { name: 'นั่งที่นี่' }).first().click();
  await t.getByRole('button', { name: 'เติมบอท' }).first().click();
  await t.getByRole('button', { name: 'บอทเซียน' }).click();
  await expect(t.locator('.d-plate', { hasText: 'ป้าแจ่ม' })).toBeVisible();
  await t.getByRole('button', { name: 'เริ่มเกม', exact: true }).click();

  // two players → 11 cards each, a head card on the discard pile
  const hand = t.getByRole('group', { name: 'ไพ่ในมือ' }).getByRole('button');
  await expect(hand).toHaveCount(11);
  await expect(t.locator('.d-pc.head')).toHaveCount(1);
  await expect(t.getByText('กองจั่ว 29 ใบ')).toBeVisible();
  await expect(t.locator('.lockchip')).toContainText('ล็อกสำรับ');

  // sort once by rank (high to low), then drag one card: the mode becomes custom and nothing re-sorts later
  const order = () => hand.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.c ?? ''));
  const rankOf = (c: string) => {
    const r = c.slice(0, -1);
    return r === 'A' ? 14 : r === 'T' || r === '10' ? 10 : r === 'J' ? 11 : r === 'Q' ? 12 : r === 'K' ? 13 : Number(r);
  };
  await t.getByRole('button', { name: 'สูง→ต่ำ' }).click();
  await expect(t.getByRole('button', { name: 'สูง→ต่ำ' })).toHaveAttribute('aria-pressed', 'true');
  const sorted = await order();
  expect(sorted.map(rankOf)).toEqual([...sorted.map(rankOf)].sort((a, b) => b - a));
  // cards slide into their new places after a sort: measure only once they have settled
  await expect
    .poll(() =>
      a.evaluate(
        () =>
          document
            .getAnimations()
            .filter((x) => !(x instanceof CSSAnimation) && !(x instanceof CSSTransition) && x.playState === 'running')
            .length,
      ),
    )
    .toBe(0);
  const from = (await hand.first().boundingBox())!;
  const to = (await hand.last().boundingBox())!;
  await a.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await a.mouse.down();
  await a.mouse.move(from.x + from.width / 2 + 20, from.y + from.height / 2, { steps: 4 });
  await a.mouse.move(to.x + to.width + 24, to.y + to.height / 2, { steps: 12 });
  await a.mouse.up();
  await expect(t.getByRole('button', { name: 'จัดเอง' })).toHaveAttribute('aria-pressed', 'true');
  // the hand re-renders a moment after the last pointer move, so wait for the dragged card to land last
  await expect.poll(async () => (await order()).at(-1)).toBe(sorted[0]);
  const dragged = await order();
  expect(dragged).not.toEqual(sorted);

  // my turn: draw; the new card goes on the right end and the dragged order stays as it was
  await t.getByRole('button', { name: 'จั่ว', exact: true }).click();
  await expect(hand).toHaveCount(12);
  const afterDraw = await order();
  expect(afterDraw.slice(0, 11)).toEqual(dragged);
  await a.reload();
  await gamesTab(a);
  await a.locator('article.wong', { hasText: 'ดัมมี่' }).getByRole('button', { name: 'เข้าวง' }).click();
  await expect(hand).toHaveCount(12);
  expect(await order()).toEqual(afterDraw);

  // a single selected card can also be moved a step with the arrow buttons
  await hand.nth(3).click();
  const before = await order();
  await t.getByRole('button', { name: 'ย้ายไพ่ไปทางซ้าย' }).click();
  expect((await order())[2]).toBe(before[3]);
  await hand.nth(2).click();
  await hand.first().click();
  await t.getByRole('button', { name: /^ทิ้ง / }).click();
  await expect(hand).toHaveCount(11);
  await expect(t.locator('.d-log')).toContainText('คุณ ทิ้ง');
  // the bot takes its turn by itself and hands it back
  await expect(t.locator('.d-log')).toContainText(/ป้าแจ่ม (จั่ว|เก็บ)/, { timeout: 15_000 });
  await expect(t.locator('.d-plate.me.turn')).toBeVisible({ timeout: 15_000 });

  expect(errors).toEqual([]);
});
