import { expect, test } from '@playwright/test';
import { closePeople, houseTool, placeDecorOnce, twoInHouse } from './helpers';

test.afterEach(closePeople);

// The pieces of the Modern Farm pack are not in the client's bundle: their lists load when the decorate panel opens, and for
// someone who only looks at the house when a placed piece asks for them.
test('a farm piece and a crop that grows: found by search, placed, and drawn for the other person too', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านฟาร์ม');
  await houseTool(a, 'แต่งบ้าน');
  await a.getByLabel('ค้นหาของแต่งบ้าน').fill('scarecrow');
  const tile = a.getByRole('button', { name: 'หุ่นไล่กา' });
  await expect(tile).toBeVisible();
  await tile.click();
  await placeDecorOnce(a, { top: 0.45 });
  const sizes = await a.locator('#wc').getAttribute('data-decor-sizes');
  expect(sizes).toMatch(/^fm-scarecrow:\d+x\d+$/);
  // the other person has not opened the panel: the piece itself brings its list
  await expect(b.locator('#wc')).toHaveAttribute('data-decor-sizes', sizes!);

  await a.getByLabel('ค้นหาของแต่งบ้าน').fill('wheat');
  await a
    .getByRole('button', { name: /ปลูกแล้วโต/ })
    .first()
    .click();
  await placeDecorOnce(a, { before: 1, top: 0.6 });
  await expect(a.locator('#wc')).toHaveAttribute('data-decor-sizes', /tree-crop-[a-z-]+:\d+x\d+/);
  await expect(b.locator('#wc')).toHaveAttribute('data-decor-sizes', /tree-crop-[a-z-]+:\d+x\d+/);

  // an animal: four ways round, so "หมุน" turns it (the sheet holds each view)
  await a.getByLabel('ค้นหาของแต่งบ้าน').fill('sheep white');
  await a
    .getByRole('button', { name: /แกะ ขาว/ })
    .first()
    .click();
  await placeDecorOnce(a, { before: 2, top: 0.3 });
  await expect(a.locator('#wc')).toHaveAttribute('data-decor-sizes', /an-sheep-white:\d+x\d+/);
  await expect(b.locator('#wc')).toHaveAttribute('data-decor-sizes', /an-sheep-white:\d+x\d+/);

  // a piece of a Modern Exteriors theme (a phone box from the city props), and a vehicle
  await a.getByLabel('ค้นหาของแต่งบ้าน').fill('phone booth');
  await a
    .getByRole('button', { name: /โทรศัพท์ บูธ 1/ })
    .first()
    .click();
  await placeDecorOnce(a, { before: 3, top: 0.2 });
  await expect(a.locator('#wc')).toHaveAttribute('data-decor-sizes', /cp-[a-z0-9-]+:\d+x\d+/);
  await expect(b.locator('#wc')).toHaveAttribute('data-decor-sizes', /cp-[a-z0-9-]+:\d+x\d+/);
  expect(errors).toEqual([]);
});
