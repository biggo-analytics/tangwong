import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** Post `n` house messages over a socket (paced under the server's rate limit); returns their ids. */
async function post(page: Page, n: number, text: (i: number) => string): Promise<number[]> {
  return page.evaluate(
    (texts) =>
      new Promise<number[]>((resolve, reject) => {
        const id = location.pathname.split('/')[2];
        const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/houses/${id}/ws`);
        const ids: number[] = [];
        let sent = 0;
        let timer: number | undefined;
        const sendBatch = () => {
          // Leave headroom below 20 frames/second. A stalled WebKit tab must never catch up in a burst.
          const end = Math.min(sent + 9, texts.length);
          while (sent < end) ws.send(JSON.stringify({ v: 1, t: 'chat', text: texts[sent++], scope: 'all' }));
        };
        ws.onmessage = (e) => {
          if (typeof e.data !== 'string') return;
          const m = JSON.parse(e.data);
          if (m.t === 'welcome') sendBatch();
          if (m.t === 'error') {
            reject(new Error(`History setup rejected after ${ids.length} messages: ${m.code}`));
            ws.close();
          }
          if (m.t !== 'chat' || m.msg.text !== texts[ids.length]) return;
          ids.push(m.msg.id);
          if (ids.length === texts.length) {
            resolve(ids);
            ws.close();
          } else if (ids.length === sent) {
            // Schedule only after the previous batch has been echoed by the real Worker.
            timer = window.setTimeout(sendBatch, 550);
          }
        };
        ws.onclose = () => {
          clearTimeout(timer);
          if (ids.length !== texts.length) reject(new Error(`History socket closed at ${ids.length}/${texts.length}`));
        };
        ws.onerror = () => reject(new Error('History socket failed'));
      }),
    Array.from({ length: n }, (_, i) => text(i + 1)),
  );
}

test('scrolling up loads older messages, keeps the place, and a link opens an old message', async ({ browser }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านประวัติยาว');
  const ids = await post(a, 130, (i) => `ข้อความที่ ${i}`);
  expect(ids).toHaveLength(130);

  // B arrives after the talk, so only the latest page is sent to it
  await b.reload();
  await expect(b.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await b.getByRole('button', { name: /^แชท/ }).click();
  const chat = b.locator('.chat');
  const list = chat.locator('ol');
  // Wait for the initial scroll to the latest message before asking for the previous page.
  await expect(list.getByText('ข้อความที่ 130', { exact: true })).toBeInViewport();
  // only the latest page is loaded
  await expect(list.getByText('ข้อความที่ 70', { exact: true })).toHaveCount(0);
  const firstId = await list.locator('li[data-mid]').first().getAttribute('data-mid');

  await list.evaluate((el) => {
    el.scrollTop = 0;
  });
  await expect(list.getByText('ข้อความที่ 40', { exact: true })).toHaveCount(1, { timeout: 8000 });
  // the message that was at the top is still at the top of the view (not thrown to the end of the new page)
  const same = list.locator(`li[data-mid="${firstId}"]`);
  // WebKit may expose the inserted rows before it applies the restored scroll offset.
  await expect
    .poll(() =>
      same.evaluate((el) => Math.abs(el.getBoundingClientRect().top - el.closest('ol')!.getBoundingClientRect().top)),
    )
    .toBeLessThan(130);
  // keep going to the very first message
  for (let i = 0; i < 4; i++) {
    await list.evaluate((el) => {
      el.scrollTop = 0;
    });
    await b.waitForTimeout(400);
  }
  await expect(list.getByText('ข้อความที่ 1', { exact: true })).toHaveCount(1);

  // a link to an old message loads the page around it
  const url = new URL(b.url());
  await b.goto(`${url.origin}${url.pathname}?m=c0-${ids[4]}`);
  await expect(b.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  const old = b.locator('.chat ol li[data-mid]', { hasText: 'ข้อความที่ 5' }).first();
  await expect(old).toBeVisible({ timeout: 10_000 });
  await expect(b.locator('.chat').getByText('กลับไปข้อความล่าสุด')).toBeVisible();
  // scrolling down loads newer pages until the latest message is there again, and the "back to latest" bar goes
  for (let i = 0; i < 6; i++) {
    await b.locator('.chat ol').evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await b.waitForTimeout(400);
  }
  await expect(b.locator('.chat ol').getByText('ข้อความที่ 130', { exact: true })).toBeVisible();
  await expect(b.locator('.chat').getByText('กลับไปข้อความล่าสุด')).toHaveCount(0);
  expect(errors).toEqual([]);
});
