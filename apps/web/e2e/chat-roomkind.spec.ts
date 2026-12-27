import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('the room kind radios are small and sit on one line with their text', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านชนิดห้อง');
  await a.getByRole('button', { name: /^แชท/ }).click();
  const chat = a.locator('.chat');
  await chat.getByRole('button', { name: 'สร้างห้องแชท' }).click();

  const kind = chat.locator('fieldset.roomkind');
  await expect(kind).toBeVisible();
  const radios = kind.getByRole('radio');
  await expect(radios).toHaveCount(2);
  for (const label of await kind.locator('label').all()) {
    const radio = label.getByRole('radio');
    const box = await radio.boundingBox();
    const row = await label.boundingBox();
    if (!box || !row) throw new Error('radio or label has no box');
    // a normal radio, not stretched across the dialog
    expect(box.width).toBeLessThan(30);
    expect(box.height).toBeLessThan(30);
    // the text shares the line: the whole label is barely taller than the radio
    expect(row.height).toBeLessThan(box.height + 24);
  }
  await radios.nth(1).check();
  await expect(radios.nth(1)).toBeChecked();
  expect(errors).toEqual([]);
});
