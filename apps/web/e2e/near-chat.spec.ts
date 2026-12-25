import { expect, test } from '@playwright/test';
import { closePeople, lineUp, me, twoInHouse, upThroughEntrance } from './helpers';

test.afterEach(closePeople);

test('chat to the people nearby: own list, who it reaches, empty state, nothing kept', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านแชทใกล้ๆ');
  const cvA = a.locator('#wc');
  const cvB = b.locator('#wc');

  await a.getByRole('button', { name: /^แชท/ }).click();
  await b.getByRole('button', { name: /^แชท/ }).click();
  const chatA = a.locator('.chat');
  const chatB = b.locator('.chat');

  // a house message first: it stays out of the nearby list
  await chatA.getByLabel('ข้อความ').fill('ถึงทั้งบ้าน');
  await chatA.getByRole('button', { name: 'ส่ง' }).click();
  await expect(chatB.locator('ol').getByText('ถึงทั้งบ้าน')).toBeVisible();

  // both stand at the start: the toggle counts one person and the line names them
  const nearBtn = chatA.getByRole('button', { name: /^คนใกล้ ๆ/ });
  await expect(nearBtn).toHaveText(/คนใกล้ ๆ · 1/);
  await nearBtn.click();
  await expect(chatA.getByText('ข้อความคนใกล้ ๆ ไม่ถูกเก็บ')).toBeVisible();
  await expect(chatA.locator('ol').getByText('ถึงทั้งบ้าน')).toHaveCount(0);
  await expect(chatA.locator('.near-to')).toContainText('ส่งถึง:');
  await expect(chatA.locator('.near-to')).toContainText('แพรว');
  await expect(chatA.locator('.near-to')).toContainText('(1 คน)');
  await expect(cvA).toHaveAttribute('data-near-ring', '160');

  await chatA.getByLabel('ข้อความ').fill('กระซิบข้างๆ');
  await chatA.getByRole('button', { name: 'ส่ง' }).click();
  const mine = chatA.locator('ol li', { hasText: 'กระซิบข้างๆ' });
  await expect(mine).toContainText('ถึง 1 คน');
  await mine.getByRole('button', { name: 'ถึง 1 คน' }).click();
  await expect(mine).toContainText('ส่งถึง: แพรว');

  // B gets it in its own list, not in the house list
  await expect(chatB.locator('ol').getByText('กระซิบข้างๆ')).toHaveCount(0);
  await chatB.getByRole('button', { name: /^คนใกล้ ๆ/ }).click();
  await expect(chatB.locator('ol').getByText('กระซิบข้างๆ')).toBeVisible();

  // Close the composer's focus target before moving B. Wait for a measured separation
  // beyond A's 160px circle, even when WebKit draws only a few frames.
  await chatB.getByRole('button', { name: 'ปิดแชท', exact: true }).click();
  await expect(chatB).toBeHidden();
  const [ax] = await me(cvA);
  await upThroughEntrance(b, cvB);
  await lineUp(b, cvB, ax + 200, ax + 300);
  await expect(nearBtn).toHaveText(/คนใกล้ ๆ · 0/);
  await expect(chatA.locator('.near-to.none')).toHaveText('ไม่มีใครอยู่ใกล้คุณ ข้อความจะไม่ถึงใคร');
  await expect(chatA.getByRole('button', { name: 'ส่ง' })).toBeDisabled();

  // nothing was kept: a reload shows an empty nearby list and the house list without it
  await a.reload();
  await a.getByRole('button', { name: /^แชท/ }).click();
  await expect(a.locator('.chat ol').getByText('กระซิบข้างๆ')).toHaveCount(0);
  await a
    .locator('.chat')
    .getByRole('button', { name: /^คนใกล้ ๆ/ })
    .click();
  await expect(a.locator('.chat ol').getByText('กระซิบข้างๆ')).toHaveCount(0);
  expect(errors).toEqual([]);
});
