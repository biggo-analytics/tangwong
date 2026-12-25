import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('after more than three hours away the card lists what happened, my things first, and the bell opens it again', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านสรุปที่พลาด');
  const uid = await a.evaluate(async () => ((await (await fetch('/api/me')).json()) as { me: { uid: string } }).me.uid);
  // the second person mentions the first and leaves a note on the board while the first is "away"
  await b.evaluate(async (who) => {
    const id = location.pathname.split('/')[2];
    const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/houses/${id}/ws`);
    await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
    ws.send(JSON.stringify({ v: 1, t: 'chat', scope: 'all', ch: 0, text: `<@${who}> ดูโน้ตบนบอร์ดหน่อย` }));
    ws.send(JSON.stringify({ v: 1, t: 'note.add', text: 'ใครมีสายชาร์จ USB-C เหลือ', color: 1 }));
    await new Promise((ok) => setTimeout(ok, 800));
    ws.close();
  }, uid);

  // the first person comes back after five hours: their last-seen time on this device is set that far back on load
  await a.context().addInitScript(() => {
    if (!sessionStorage.getItem('away-test')) return;
    for (const k of Object.keys(localStorage))
      if (k.startsWith('tw-visit-')) localStorage.setItem(k, String(Date.now() - 5 * 3_600_000));
  });
  await a.evaluate(() => sessionStorage.setItem('away-test', '1'));
  await a.reload();
  const card = a.getByRole('dialog', { name: 'ระหว่างที่คุณไม่อยู่' });
  await expect(card).toBeVisible({ timeout: 20_000 });
  const rows = card.locator('.aw-row');
  await expect(rows.first()).toContainText('มีคน @ ถึงคุณ 1 ครั้ง');
  await expect(rows.nth(1)).toContainText('โน้ตใหม่บนบอร์ด 1');

  // a row goes to the thing: the note opens on the board
  await rows.nth(1).click();
  await expect(card).toHaveCount(0);
  await expect(a.getByText('ใครมีสายชาร์จ USB-C เหลือ').first()).toBeVisible();
  await a.keyboard.press('Escape');

  // the bell lists it again
  await a.getByRole('button', { name: 'แจ้งเตือน' }).click();
  await a.getByRole('button', { name: /ระหว่างที่คุณไม่อยู่/ }).click();
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'ดูทีหลัง' }).click();
  await expect(card).toHaveCount(0);

  // a quick return afterwards: nothing to show
  await a.evaluate(() => sessionStorage.removeItem('away-test'));
  await a.reload();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await a.waitForTimeout(2000);
  await expect(card).toHaveCount(0);
  expect(errors).toEqual([]);
});
