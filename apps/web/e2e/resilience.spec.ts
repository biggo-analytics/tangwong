import { expect, type Page, test } from '@playwright/test';
import { closePeople, onboard, person, twoInHouse } from './helpers';

test.afterEach(closePeople);

// Keep counters in Playwright so the probe itself cannot retain detached documents or sockets.
function watchHouse(page: Page) {
  const sockets = { opened: 0, live: 0 };
  page.on('websocket', (socket) => {
    if (!/^\/api\/houses\/[^/]+\/ws$/.test(new URL(socket.url()).pathname)) return;
    sockets.opened++;
    sockets.live++;
    socket.once('close', () => sockets.live--);
  });
  return sockets;
}

async function send(page: Page, text: string) {
  const chat = page.locator('.chat');
  await chat.getByLabel('ข้อความ').fill(text);
  await chat.getByRole('button', { name: 'ส่ง' }).click();
  await expect(chat.locator('ol').getByText(text, { exact: true })).toHaveCount(1);
}

test('an offline member catches up exactly once and can send again over one replacement socket', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านสัญญาณหลุด');
  const replacements = watchHouse(b);
  for (const p of [a, b]) await p.getByRole('button', { name: /^แชท/ }).click();
  const inbox = b.locator('.chat ol');
  await send(a, 'ก่อนสัญญาณหลุด');
  await expect(inbox.getByText('ก่อนสัญญาณหลุด')).toHaveCount(1);

  await b.context().setOffline(true);
  try {
    await expect(b.getByText('กำลังเชื่อมต่อ…', { exact: true })).toBeVisible();
    await send(a, 'ระหว่างสัญญาณหลุด');
    await expect(inbox.getByText('ระหว่างสัญญาณหลุด')).toHaveCount(0);
    expect(replacements.opened).toBe(0);
  } finally {
    await b.context().setOffline(false);
  }
  await expect(b.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await expect(inbox.getByText('ระหว่างสัญญาณหลุด')).toHaveCount(1);
  await send(b, 'กลับมาแล้ว');
  await expect(a.locator('.chat ol').getByText('กลับมาแล้ว')).toHaveCount(1);
  await expect(inbox.getByText('ก่อนสัญญาณหลุด')).toHaveCount(1);
  expect(replacements).toEqual({ opened: 1, live: 1 });
  expect(errors).toEqual([]);
});

test('repeated visits release the house socket, map and chat without retaining large DOM trees', async ({
  browser,
  browserName,
}) => {
  const errors: string[] = [];
  const page = await person(await browser.newContext(), errors);
  const sockets = watchHouse(page);
  await page.goto('/');
  await onboard(page, 'ต้น');
  const name = 'บ้านทดสอบหน่วยความจำ';
  await page.getByLabel('ชื่อบ้าน').fill(name);
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await page.getByRole('button', { name: 'สร้างบ้าน' }).click();

  const home = page.getByRole('button', { name });
  const leave = async () => {
    await expect(page.getByText('เชื่อมต่อแล้ว')).toBeVisible();
    await expect(page.locator('#wc')).toHaveAttribute('data-me', /,/);
    expect(sockets.live).toBe(1);
    await page.getByRole('button', { name: /^แชท/ }).click();
    await page.getByRole('button', { name: 'ปิดแชท' }).click();
    await page.getByRole('button', { name: 'กลับหน้าแรก' }).click();
    await page.getByRole('dialog', { name: 'ออกจากบ้านนี้?' }).getByRole('button', { name: 'ออกจากบ้าน' }).click();
    await expect(home).toBeVisible();
    await expect(page.locator('#wc, .chat')).toHaveCount(0);
    await expect.poll(() => sockets.live).toBe(0);
  };

  // Measure only on the home screen after first-use caches have warmed up.
  await leave();
  const cdp = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;
  const measure = async () => {
    if (!cdp) return null;
    await cdp.send('HeapProfiler.collectGarbage');
    return cdp.send('Memory.getDOMCounters');
  };
  const baseline = await measure();
  for (let i = 0; i < 3; i++) {
    await home.click();
    await leave();
  }
  const after = await measure();
  if (baseline && after) {
    // Allow small framework caches, but not another mounted house and its listeners.
    expect(after.nodes).toBeLessThan(baseline.nodes + 200);
    expect(after.jsEventListeners).toBeLessThan(baseline.jsEventListeners + 50);
  }
  expect(sockets.opened).toBe(4);
  expect(errors).toEqual([]);
});
