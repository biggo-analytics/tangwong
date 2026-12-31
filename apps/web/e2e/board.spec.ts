import { expect, test } from '@playwright/test';
import { closePeople, gamesTab, openSection, twoInHouse } from './helpers';

test.afterEach(closePeople);

// 1×1 transparent PNG
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

test('share files in chat and on the board', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านแชร์ไฟล์');

  // A attaches a picture and a document from the chat
  await a.getByRole('button', { name: /แชท/ }).click();
  await a.locator('.chat input[type=file]').setInputFiles([
    { name: 'รูปวง.png', mimeType: 'image/png', buffer: PNG },
    { name: 'กติกา.txt', mimeType: 'text/plain', buffer: Buffer.from('ห้ามโกง') },
  ]);
  // the files wait as chips until Send
  await expect(a.locator('.chat .cchip')).toHaveCount(2);
  await a.locator('.chat').getByRole('button', { name: 'ส่ง' }).click();
  await b.getByRole('button', { name: /แชท/ }).click();
  const img = b.locator('.chat img[alt="รูปวง.png"]');
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1);
  const doc = b.locator('.chat a.fmsg', { hasText: 'กติกา.txt' });
  await expect(doc).toHaveAttribute('download', 'กติกา.txt');
  const [download] = await Promise.all([b.waitForEvent('download'), doc.click()]);
  expect(download.suggestedFilename()).toBe('กติกา.txt');
  await b.getByRole('button', { name: 'ปิดแชท' }).click();

  // the board lists both; B cannot delete A's file, A can
  await openSection(b, 'งาน', 'บอร์ด');
  await b.getByRole('tab', { name: 'ไฟล์' }).click();
  await expect(b.locator('.flist li')).toHaveCount(2);
  await expect(b.locator('.flist').getByRole('button', { name: 'ลบ' })).toHaveCount(0);
  await a.getByRole('button', { name: 'ปิดแชท' }).click();
  await openSection(a, 'งาน', 'บอร์ด');
  await a.getByRole('tab', { name: 'ไฟล์' }).click();
  const row = a.locator('.flist li', { hasText: 'กติกา.txt' });
  await row.getByRole('button', { name: 'ลบ' }).click();
  await row.getByRole('button', { name: 'ลบเลย?' }).click();
  await expect(a.locator('.flist li')).toHaveCount(1);
  // B's chat drops the deleted file live
  await b.keyboard.press('Escape');
  await b.getByRole('button', { name: /แชท/ }).click();
  await expect(b.locator('.chat a.fmsg', { hasText: 'กติกา.txt' })).toHaveCount(0);
  await expect(b.locator('.chat img[alt="รูปวง.png"]')).toBeVisible();

  expect(errors).toEqual([]);
});

test('play a round of draw & guess', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านวาดทายคำ');
  // the game opens straight into the circle: no board, no tab, no join button
  for (const p of [a, b]) {
    const gallery = await gamesTab(p);
    await gallery.locator('article[data-game="drawguess"]').getByRole('button', { name: 'เล่นวาดทายคำ' }).click();
    await expect(p.getByRole('dialog', { name: 'วาดทายคำ' })).toBeVisible();
    await expect(p.getByRole('tab')).toHaveCount(0);
  }
  await expect(a.locator('.dgscore')).toContainText('แพรว');
  await a.getByRole('dialog').getByRole('button', { name: 'เริ่มเกม' }).click();

  // only the drawer sees the word; the guesser sees blanks
  const word = (await a.locator('.dgword').textContent())?.trim() ?? '';
  expect(word.length).toBeGreaterThan(0);
  await expect(b.locator('.dg-top')).toContainText('ต้น กำลังวาด');
  await expect(b.locator('.dgword')).toHaveCount(0);

  // A draws; B's canvas receives the stroke
  const cv = a.locator('.dg canvas');
  const box = (await cv.boundingBox())!;
  await a.mouse.move(box.x + 40, box.y + 40);
  await a.mouse.down();
  for (let i = 1; i <= 10; i++) await a.mouse.move(box.x + 40 + i * 20, box.y + 40 + i * 8);
  await a.mouse.up();
  await expect
    .poll(() =>
      b.locator('.dg canvas').evaluate((el: HTMLCanvasElement) => {
        const d = el.getContext('2d')!.getImageData(0, 0, el.width, el.height).data;
        for (let i = 3; i < d.length; i += 4) if (d[i]! > 0) return true;
        return false;
      }),
    )
    .toBe(true);

  // a wrong guess shows up for everyone, the right one ends the turn
  await b.getByLabel('คำที่ทาย').fill('ไม่ใช่แน่นอน');
  await b.getByRole('button', { name: 'ทาย', exact: true }).click();
  await expect(a.locator('#dgLog')).toContainText('ไม่ใช่แน่นอน');
  await b.getByLabel('คำที่ทาย').fill(word);
  await b.getByRole('button', { name: 'ทาย', exact: true }).click();
  await expect(a.locator('#dgLog')).toContainText('ทายถูก!');
  await expect(b.locator('.dg-top')).toContainText(`เฉลย: ${word}`);
  // next turn: B draws
  await expect(b.locator('.dg-top')).toContainText('คำของคุณ', { timeout: 15_000 });
  await expect(a.locator('.dgscore')).toContainText('ตาที่ 2/2');
  await a.getByRole('dialog').getByRole('button', { name: 'จบเกม' }).click();
  // The confirm step disarms after 3.5 s. WebKit on CI renders so slowly that a normal click (which waits for
  // the button to be stable across animation frames) can land after that, so confirm with a direct click event.
  await a.getByRole('dialog').getByRole('button', { name: 'จบเลย?' }).dispatchEvent('click');
  await expect(b.locator('.dg-top')).toContainText('จบเกมแล้ว');

  // Leaving mid-game keeps the score on the board. Only people still here count in the gallery.
  await a.getByRole('dialog').getByRole('button', { name: 'เริ่มเกม' }).click();
  await expect(b.locator('.dg-top')).toContainText('ต้น กำลังวาด');
  const answer = (await a.locator('.dgword').textContent())!.trim();
  await b.getByLabel('คำที่ทาย').fill(answer);
  await b.getByRole('button', { name: 'ทาย', exact: true }).click();
  await expect(b.locator('.dg-top')).toContainText('คำของคุณ', { timeout: 15_000 });
  await b.getByRole('dialog').getByRole('button', { name: 'ออกจากวง' }).click();
  await expect(a.locator('.dgscore .muted', { hasText: 'แพรว' })).toBeVisible();
  await a.keyboard.press('Escape');
  const gallery = await gamesTab(a);
  const draw = gallery.locator('article[data-game="drawguess"]');
  await expect(draw).toContainText('ต้น');
  await expect(draw).not.toContainText('แพรว');
  await expect(draw.locator('.seats')).toContainText('1 คน');

  expect(errors).toEqual([]);
});
