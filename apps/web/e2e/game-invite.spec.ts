import { expect, test } from '@playwright/test';
import { closePeople, gamesTab, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** Open the XO table (the house starts with xo-1) from the games gallery and sit down. */
async function sitAtXo(p: import('@playwright/test').Page) {
  await gamesTab(p);
  await p
    .getByRole('button', { name: /^เข้าวงโอเอ็กซ์/ })
    .first()
    .click();
  const table = p.getByRole('region', { name: 'วงโอเอ็กซ์' });
  await expect(table.getByRole('heading', { name: 'วงโอเอ็กซ์' })).toBeVisible();
  await table.getByRole('button', { name: 'นั่งตรงนี้' }).first().click();
  return table;
}

test('a friend is invited to a table, sees a call-style window, accepts and is seated', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors);
  const table = await sitAtXo(a);

  await table.getByRole('button', { name: 'ชวนเพื่อน' }).click();
  const picker = a.getByRole('dialog', { name: 'ชวนเพื่อนมาเล่น' });
  await expect(picker).toBeVisible();
  await picker.getByRole('checkbox', { name: 'แพรว' }).check();
  await expect(picker.getByText(/เลือกได้อีก/)).toBeVisible();
  await picker.getByRole('button', { name: 'ชวน 1 คน' }).click();
  const waiting = a.getByRole('dialog', { name: 'กำลังชวนเพื่อน' });
  await expect(waiting).toContainText('กำลังชวน 1 คน');
  await expect(waiting.locator('li', { hasText: 'แพรว' })).toContainText('กำลังเรียก');

  const call = b.getByRole('dialog', { name: 'ต้น ชวนเล่นเกม' });
  await expect(call).toBeVisible();
  await expect(call).toContainText('วงโอเอ็กซ์');
  await call.getByRole('button', { name: 'ไปเล่น' }).click();

  // the friend is at the table in the free seat; the inviter's window is gone
  const mine = b.getByRole('region', { name: 'วงโอเอ็กซ์' });
  await expect(mine.getByRole('heading', { name: 'วงโอเอ็กซ์' })).toBeVisible();
  await expect(mine.locator('.x-seat').filter({ hasText: 'แพรว' })).toBeVisible();
  await expect(a.getByRole('dialog', { name: 'กำลังชวนเพื่อน' })).toHaveCount(0);
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

test('cancelling an invitation closes the window of the person asked; "ไม่สะดวก" tells the inviter', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors);
  const table = await sitAtXo(a);

  await table.getByRole('button', { name: 'ชวนเพื่อน' }).click();
  const first = a.getByRole('dialog', { name: 'ชวนเพื่อนมาเล่น' });
  await first.getByRole('checkbox', { name: 'แพรว' }).check();
  await first.getByRole('button', { name: 'ชวน 1 คน' }).click();
  const call = b.getByRole('dialog', { name: 'ต้น ชวนเล่นเกม' });
  await expect(call).toBeVisible();
  await a.getByRole('button', { name: 'ยกเลิกที่ยังไม่ตอบ' }).click();
  await expect(call).toHaveCount(0);

  // the gap between two asks to the same person is a few seconds; then asking again works and "ไม่สะดวก" is answered
  // Each round is short on purpose: while the gap lasts the person's box is disabled, and a plain check() would
  // wait for the whole budget. A refused ask leaves the waiting window up, so a round withdraws it first.
  await expect(async () => {
    const waiting = a.getByRole('dialog', { name: 'กำลังชวนเพื่อน' });
    if (await waiting.isVisible()) await a.getByRole('button', { name: 'ยกเลิกที่ยังไม่ตอบ' }).click({ timeout: 1000 });
    const again = a.getByRole('dialog', { name: 'ชวนเพื่อนมาเล่น' });
    if (!(await again.isVisible())) await table.getByRole('button', { name: 'ชวนเพื่อน' }).click({ timeout: 1000 });
    await again.getByRole('checkbox', { name: 'แพรว' }).check({ timeout: 1000 });
    await again.getByRole('button', { name: 'ชวน 1 คน' }).click({ timeout: 1000 });
    await expect(call).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 30_000 });
  await call.getByRole('button', { name: 'ไม่สะดวก' }).click();
  await expect(a.getByText('แพรว ยังไม่สะดวกเล่นตอนนี้')).toBeVisible();
  await expect(a.getByRole('dialog', { name: 'กำลังชวนเพื่อน' })).toHaveCount(0);
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

test('"เริ่มใหม่" asks first, clears the board and win counts, keeps the seats and tells the table who did it', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors);
  const table = await sitAtXo(a);
  const other = await sitAtXo(b);
  await table.getByRole('button', { name: 'เริ่มเล่น' }).click();
  await expect(table.locator('.x-status')).toContainText('ตาคุณ (X)');
  await table.getByRole('group', { name: 'กระดานโอเอ็กซ์' }).locator('.x-cell:not([disabled])').first().click();
  await expect(table.getByRole('button', { name: /^ช่อง \d \S/ })).toHaveCount(1);

  await table.getByRole('button', { name: 'เริ่มใหม่' }).click();
  const ask = a.getByRole('dialog', { name: 'เริ่มเกมใหม่ทั้งหมด?' });
  await ask.getByRole('button', { name: 'ไม่ใช่ตอนนี้' }).click();
  await expect(table.getByRole('button', { name: /^ช่อง \d \S/ })).toHaveCount(1);

  const board = table.getByRole('button', { name: /^ช่อง \d \S/ });
  const askAgain = async () => {
    await table.getByRole('button', { name: 'เริ่มใหม่' }).click();
    const confirm = a.getByRole('dialog', { name: 'เริ่มเกมใหม่ทั้งหมด?' });
    await expect(confirm).toContainText('ทุกคนที่นั่งอยู่ต้องตกลงก่อน');
    await confirm.getByRole('button', { name: 'เริ่มใหม่' }).click();
    await expect(a.getByRole('dialog', { name: 'รอทุกคนตกลง' })).toContainText('รอตอบ');
  };

  // the other person says no: nothing changes and the asker is told
  await askAgain();
  const vote = b.getByRole('dialog', { name: 'ต้น ขอเริ่มเกมใหม่' });
  await expect(vote).toContainText('ตกลงแล้ว 1 จาก 2 คน');
  await vote.getByRole('button', { name: 'ไม่ตกลง', exact: true }).click();
  await expect(a.getByRole('dialog')).toHaveCount(0);
  await expect(b.getByRole('dialog')).toHaveCount(0);
  await expect(a.getByText('ไม่ตกลง ยกเลิกคำขอเริ่มใหม่')).toBeVisible();
  await expect(board).toHaveCount(1);

  // the asker withdraws: the vote window of the other person closes
  await askAgain();
  await expect(vote).toBeVisible();
  await a.getByRole('dialog', { name: 'รอทุกคนตกลง' }).getByRole('button', { name: 'ยกเลิกคำขอ' }).click();
  await expect(b.getByRole('dialog')).toHaveCount(0);
  await expect(board).toHaveCount(1);

  // everybody agrees: the board and win counts are cleared, the seats stay
  await askAgain();
  await vote.getByRole('button', { name: 'ตกลง', exact: true }).click();
  await expect(board).toHaveCount(0);
  await expect(table.locator('.x-seat').filter({ hasText: 'แพรว' })).toBeVisible();
  await expect(other.locator('.x-seat').filter({ hasText: 'ต้น' })).toBeVisible();
  await expect(b.getByText('ต้น เริ่มเกมใหม่')).toBeVisible();
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});
