import { expect, type Locator, test } from '@playwright/test';
import { addArea, closePeople, openAreas, twoInHouse, walk } from './helpers';

test.afterEach(closePeople);

test('the owner adds an area, and people walk through its door and back', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors);
  const mapA = a.locator('#wc');
  const mapB = b.locator('#wc');
  const list = await addArea(a, 'สวนผัก');
  await list
    .getByRole('listitem')
    .filter({ hasText: 'สวนผัก' })
    .getByRole('button', { name: 'ไป', exact: true })
    .click();
  await expect(mapA).toHaveAttribute('data-area', '1');
  await expect(a.locator('.loc b')).toHaveText('สวนผัก');

  // the other person is not in the garden: the list counts one there, and only the owner may change it
  const theirs = await openAreas(b);
  await expect(theirs.getByRole('listitem').filter({ hasText: 'สวนผัก' })).toContainText('1 คน');
  await expect(theirs.getByRole('button', { name: /^(เพิ่ม|ลบ|แก้ชื่อ)/ })).toHaveCount(0);
  await b.keyboard.press('Escape');
  // they follow through the list of rooms
  await b.locator('.side').getByText('สวนผัก', { exact: true }).click();
  await expect(mapB).toHaveAttribute('data-area', '1');
  await expect((await openAreas(a)).getByRole('listitem').filter({ hasText: 'สวนผัก' })).toContainText('2 คน');
  await a.keyboard.press('Escape');

  // arriving, I stand just inside the garden's door: walking up goes home
  await walk(a, mapA, 'ArrowUp', () => false, 1500);
  await expect(mapA).toHaveAttribute('data-area', '0');
  // and just inside the house's door: walking down goes to the garden again
  await walk(a, mapA, 'ArrowDown', () => false, 1500);
  await expect(mapA).toHaveAttribute('data-area', '1');
  expect(errors).toEqual([]);
});

test('the 3D view goes through the gate too, and shows the people on my map only', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors);
  const webgl = await a.evaluate(() => !!document.createElement('canvas').getContext('webgl'));
  test.skip(!webgl, 'This browser has no WebGL context.');
  await addArea(a, 'ลานสวน');
  await a.keyboard.press('Escape');
  await a.getByRole('combobox', { name: 'มุมมองบ้าน' }).selectOption('office');
  const friend = a.locator('button.office-name');
  await expect(friend).toHaveText('แพรว');
  // (the picture never rests, so the signs in it are pressed without waiting for them to stand still)
  await a.locator('.office-room', { hasText: 'ไปลานสวน' }).dispatchEvent('click');
  await expect(a.locator('.loc b')).toHaveText('ลานสวน');
  await expect(friend).toHaveCount(0);
  await a.locator('.office-room', { hasText: 'กลับบ้าน' }).dispatchEvent('click');
  await expect(a.locator('.loc b')).not.toHaveText('ลานสวน');
  await expect(friend).toHaveText('แพรว');
  expect(errors).toEqual([]);
});

test('the way back stands at the start of a window also for somebody who did not just make the house', async ({
  browser,
}) => {
  const { a } = await twoInHouse(browser, []);
  // (making a house loads styles of its own)
  await a.reload();
  await (await openAreas(a)).getByRole('button', { name: 'เพิ่มพื้นที่ใหม่' }).click();
  const head = a.getByRole('dialog', { name: 'เพิ่มพื้นที่ใหม่' }).locator('.m-head');
  const left = async (l: Locator) => (await l.boundingBox())!.x;
  const back = head.getByRole('button', { name: 'ย้อนกลับ' });
  await expect(back).toBeVisible();
  expect((await left(back)) - (await left(head))).toBeLessThan(40);
  expect((await left(head.getByRole('heading'))) - (await left(back))).toBeLessThan(80);
});
