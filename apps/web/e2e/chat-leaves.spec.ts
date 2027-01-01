import { expect, test } from '@playwright/test';
import { closePeople, openSection, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('the chat panel goes away when another screen opens, and can be opened again', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านสลับหน้า');
  const chat = a.locator('[aria-label="แชทในบ้าน"]');
  const openChat = async () => {
    await a.getByRole('button', { name: /^แชท/ }).click();
    await expect(chat).toBeVisible();
  };

  // the house call fills the screen
  await openChat();
  await a.getByRole('button', { name: 'คอลรวมทั้งบ้าน' }).click();
  const call = a.getByRole('region', { name: 'คอลทั้งบ้าน' });
  await expect(call).toBeVisible();
  await expect(chat).toHaveCount(0);
  await call.getByRole('button', { name: 'ย่อคอล' }).click();
  await expect(chat).toHaveCount(0);

  // the menus of the bottom bar
  const dock = a.getByRole('toolbar', { name: 'แถบควบคุม' });
  for (const name of ['อื่น ๆ', 'ตั้งค่าเสียง', 'ปาของ', 'ความรู้สึก', /^สถานะ/]) {
    await openChat();
    const button = dock.getByRole('button', { name, exact: typeof name === 'string' });
    await button.click();
    await expect(chat).toHaveCount(0);
    await button.click();
  }
  // a switch on the bar is not another screen
  await openChat();
  await dock.getByRole('button', { name: 'ไมค์', exact: true }).click();
  await expect(chat).toBeVisible();
  await a.getByRole('button', { name: /^แชท/ }).click();

  // a window of the house
  await openChat();
  await openSection(a, 'สมาชิก');
  await expect(chat).toHaveCount(0);
  await a.keyboard.press('Escape');
  await expect(a.locator('.modal-wrap.full')).toBeHidden();

  // stepping into the meeting room from the side panel
  await openChat();
  await a
    .locator('#house-side [data-room="meet"]')
    .first()
    .click({ position: { x: 12, y: 12 } });
  await expect(a.getByRole('region', { name: /^ห้องประชุม/ }).first()).toBeVisible();
  await expect(chat).toHaveCount(0);
  expect(errors).toEqual([]);
});
