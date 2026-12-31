import { expect, test } from '@playwright/test';
import { closePeople, onboard, person, twoInHouse } from './helpers';

test.afterEach(closePeople);

// ตอไม้กลางป่า: a table game added as a module (packages/game-stumps + src/games/stumps). One person plays against bots.
test('one person plays a few rounds against two bots', async ({ browser }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  const a = await person(await browser.newContext(), errors);
  await a.goto('/');
  await onboard(a, 'ต้น');
  await a.getByLabel('ชื่อบ้าน').fill('บ้านตอไม้');
  await a.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await a.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();

  await a.getByRole('button', { name: 'ตั้งวง', exact: true }).click();
  const popup = a.getByRole('dialog', { name: 'เกม' });
  await popup.getByRole('button', { name: /^เล่นตอไม้กลางป่า/ }).click();
  const table = a.getByRole('region', { name: 'ตอไม้กลางป่า' });
  await expect(table.getByRole('heading', { name: 'วงตอไม้กลางป่า', exact: true })).toBeVisible();

  const howto = a.getByRole('dialog', { name: 'วิธีเล่นตอไม้กลางป่า' });
  await expect(howto).toBeVisible();
  await howto.getByRole('button', { name: 'เข้าใจแล้ว' }).click();
  await expect(howto).toBeHidden();

  await table.getByRole('button', { name: 'นั่งเล่น' }).click();
  await table
    .getByRole('button', { name: /^เติมบอท/ })
    .first()
    .click();
  await table
    .getByRole('button', { name: /^เติมบอท/ })
    .first()
    .click();
  await table.getByRole('button', { name: 'เริ่มเล่น' }).click();
  await expect(table.getByLabel('ฉากตอไม้กลางป่า')).toBeVisible();
  // the bots choose at once; the ring of the round's timer stays only round me until I choose
  await expect(table.locator('.stp-ring')).toHaveCount(1);
  // the ring is a circle: as wide as it is tall at any scale
  const ring = await table.locator('.stp-ring').boundingBox();
  expect(ring && Math.abs(ring.width - ring.height) < 1).toBe(true);

  // play rounds by the buttons under the scene until a result log shows three times (or I am resting)
  for (let round = 1; round <= 3; round++) {
    const stump = table.getByRole('button', { name: /^ตอ \d/ }).first();
    if (await stump.isVisible()) await stump.click();
    // the round's cards show who picked what while the round opens; the result box shows after them
    if (round === 1) {
      await expect(table.locator('[data-card]').first()).toBeVisible({ timeout: 30_000 });
      // only steal cards carry the mask
      await expect(table.locator('[data-card]:not([data-kind="steal"]) .stp-mask')).toHaveCount(0);
    }
    // the result box shows once the cards are gone
    await expect(table.getByText(new RegExp(`ผลรอบที่ ${round}$`))).toBeVisible({ timeout: 30_000 });
    if (round === 1) await expect(table.locator('[data-hist]')).toBeVisible();
  }
  // the private stash line is mine alone and the baskets of everyone are listed
  await expect(table.getByRole('img', { name: /^ตะกร้าของ/ })).toHaveCount(3);
  expect(errors).toEqual([]);
});

test('my faded card shows for the next round while the last one is still being revealed', async ({ browser }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านกดแล้วเห็น');
  const open = async (p: typeof a, start: string | RegExp) => {
    await p.getByRole('button', { name: 'ตั้งวง', exact: true }).click();
    await p.getByRole('dialog', { name: 'เกม' }).getByRole('button', { name: start }).click();
    await p.getByRole('dialog', { name: 'วิธีเล่นตอไม้กลางป่า' }).getByRole('button', { name: 'เข้าใจแล้ว' }).click();
    const table = p.getByRole('region', { name: 'ตอไม้กลางป่า' });
    await table.getByRole('button', { name: 'นั่งเล่น' }).click();
    return table;
  };
  const mine = await open(a, /^เล่นตอไม้กลางป่า/);
  const theirs = await open(b, /ตอไม้กลางป่า/);
  await mine
    .getByRole('button', { name: /^เติมบอท/ })
    .first()
    .click();
  await mine.getByRole('button', { name: 'เริ่มเล่น' }).click();
  for (const table of [mine, theirs])
    await table
      .getByRole('button', { name: /^ตอ \d/ })
      .first()
      .click();
  // round 1 opens; the friend has not picked for round 2, so it stays open
  await expect(mine.locator('[data-card]:not(.ghost)').first()).toBeVisible();
  await mine
    .getByRole('button', { name: /^ตอ \d/ })
    .last()
    .click();
  await expect(mine.locator('.stp-card.ghost')).toBeVisible({ timeout: 1500 });
  await expect(mine.locator('[data-card]:not(.ghost)').first()).toBeVisible();
  // it is mine alone
  await expect(theirs.locator('.stp-card.ghost')).toHaveCount(0);
  expect(errors).toEqual([]);
});
