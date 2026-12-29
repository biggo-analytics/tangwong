import { expect, type Page, test } from '@playwright/test';
import { closePeople, onboard, person, twoInHouse } from './helpers';

test.afterEach(closePeople);

// a 1x1 PNG
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** Paste a picture into the message box the way the browser does when you press Ctrl+V. */
async function pastePng(page: Page, name = 'shot.png') {
  await page.getByLabel('ข้อความ').evaluate(
    (el, [b64, fileName]) => {
      const bin = atob(b64 as string);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([bytes], fileName as string, { type: 'image/png' }));
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    },
    [PNG, name],
  );
}

test('a pasted picture waits as a chip until Send; the other person then gets file and text', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านแนบไฟล์');
  await a.getByRole('button', { name: /^แชท/ }).click();
  await b.getByRole('button', { name: /^แชท/ }).click();
  const chatA = a.locator('.chat');
  const chatB = b.locator('.chat');

  let uploads = 0;
  a.on('request', (r) => {
    if (r.method() === 'POST' && /\/files\?/.test(r.url())) uploads++;
  });

  await pastePng(a);
  await expect(chatA.locator('.cchip')).toHaveCount(1);
  await expect(chatA.locator('.cchip img')).toBeVisible();
  await expect(chatA.locator('.cchip')).toContainText('ยังไม่ได้ส่ง');
  await a.waitForTimeout(600);
  expect(uploads).toBe(0);
  await expect(chatB.locator('ol .fmsg')).toHaveCount(0);

  // × removes it
  await chatA.getByRole('button', { name: /เอา shot.png ออก/ }).click();
  await expect(chatA.locator('.cchip')).toHaveCount(0);

  // paste again, add words, Send
  await pastePng(a);
  await expect(chatA.locator('.cchip')).toHaveCount(1);
  await chatA.getByLabel('ข้อความ').fill('ดูรูปนี้หน่อย');
  await chatA.getByRole('button', { name: 'ส่ง' }).click();
  await expect(chatA.locator('.cchip')).toHaveCount(0);
  await expect(chatB.locator('ol .fmsg')).toHaveCount(1);
  await expect(chatB.locator('ol').getByText('ดูรูปนี้หน่อย')).toBeVisible();
  expect(uploads).toBe(1);
  await expect(chatA.locator('ol .fmsg')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('sidebar sections fold and stay folded; the panel can be dragged wider and remembers it', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านแผงกว้าง');
  await a.getByRole('button', { name: /^แชท/ }).click();
  const chat = a.locator('.chat');
  await expect(chat.getByText('ภาพรวม', { exact: true })).toBeVisible();
  await expect(chat.getByRole('button', { name: /ไฟล์และลิงก์/ })).toBeVisible();

  await chat.getByRole('button', { name: 'ห้องแชท', exact: true }).click();
  await expect(chat.getByRole('button', { name: /ห้องรวม/ })).toHaveCount(0);
  await chat.getByRole('button', { name: 'ภาพรวม', exact: true }).click();
  await expect(chat.getByRole('button', { name: /ไฟล์และลิงก์/ })).toHaveCount(0);

  await a.reload();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await a.getByRole('button', { name: /^แชท/ }).click();
  await expect(chat.getByRole('button', { name: 'ห้องแชท', exact: true })).toHaveAttribute('aria-expanded', 'false');
  await expect(chat.getByRole('button', { name: /ห้องรวม/ })).toHaveCount(0);
  await chat.getByRole('button', { name: 'ห้องแชท', exact: true }).click();
  await chat.getByRole('button', { name: 'ภาพรวม', exact: true }).click();

  // widen
  const w0 = (await chat.boundingBox())!.width;
  expect(Math.round(w0)).toBe(640);
  const grip = chat.locator('.chat-grip');
  const g = (await grip.boundingBox())!;
  await a.mouse.move(g.x + 3, g.y + g.height / 2);
  await a.mouse.down();
  await a.mouse.move(g.x - 120, g.y + g.height / 2, { steps: 6 });
  await a.mouse.up();
  const w1 = (await chat.boundingBox())!.width;
  expect(w1).toBeGreaterThan(w0 + 100);

  await a.reload();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await a.getByRole('button', { name: /^แชท/ }).click();
  expect(Math.abs((await chat.boundingBox())!.width - w1)).toBeLessThan(2);

  // double-click resets
  await chat.locator('.chat-grip').dblclick();
  await expect.poll(async () => Math.round((await chat.boundingBox())!.width)).toBe(640);
  expect(errors).toEqual([]);
});

test('on a phone there is no drag handle and the list still opens full width; files row opens the file list', async ({
  browser,
}) => {
  const errors: string[] = [];
  const p = await person(await browser.newContext({ viewport: { width: 390, height: 800 }, locale: 'th-TH' }), errors);
  await p.goto('/');
  await onboard(p, 'ต้น');
  await p.getByLabel('ชื่อบ้าน').fill('บ้านแชทมือถือแนบ');
  await p.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await p.getByRole('button', { name: 'สร้างบ้าน' }).click();
  // The connection badge lives inside the closed mobile drawer.
  await expect(p.getByText('เชื่อมต่อแล้ว')).toBeAttached();
  await p.getByRole('button', { name: 'แชท', exact: true }).click();
  const chat = p.locator('.chat');
  await expect(chat.locator('.chat-grip')).toBeHidden();
  expect((await chat.boundingBox())!.width).toBeGreaterThan(330);
  await chat.getByRole('button', { name: /ไฟล์และลิงก์/ }).click();
  await expect(chat.getByText('ยังไม่มีไฟล์หรือลิงก์')).toBeVisible();
  expect(errors).toEqual([]);
});
