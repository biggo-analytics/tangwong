import { expect, type Locator, type Page, test } from '@playwright/test';
import { dgPool } from '@tangwong/games';
import { closePeople, gamesTab, twoInHouse } from './helpers';

test.afterEach(closePeople);

async function openGame(p: Page) {
  const gallery = await gamesTab(p);
  await gallery.locator('article[data-game="drawguess"]').getByRole('button', { name: 'เล่นวาดทายคำ' }).click();
  const game = p.getByRole('dialog', { name: 'วาดทายคำ', exact: true });
  await expect(game).toBeVisible();
  // Joining the circle follows opening the dialog and is acknowledged over the socket.
  await expect(game.getByRole('button', { name: 'ออกจากวง' })).toBeVisible();
  return game;
}

async function openPair(a: Page, b: Page) {
  const ga = await openGame(a);
  const gb = await openGame(b);
  // Both sockets must see the join before the host can start the round.
  await expect(ga.locator('.dgscore')).toContainText('แพรว');
  return { ga, gb };
}

// Check the actual pixels. An opaque point identifies the selected colour, while
// even a faint trace of alpha means the board has not been fully erased.
const ink = (cv: Locator) =>
  cv.evaluate((el: HTMLCanvasElement) => {
    const d = el.getContext('2d')!.getImageData(0, 0, el.width, el.height).data;
    let mark = false;
    for (let i = 3; i < d.length; i += 4) {
      if (d[i] === 255) return Array.from(d.slice(i - 3, i));
      if (d[i]! > 0) mark = true;
    }
    return mark ? 'partial' : null;
  });

async function scribble(p: Page, cv: Locator, y: number) {
  await cv.hover({ position: { x: 30, y } });
  const box = (await cv.boundingBox())!;
  await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(box.x + 30 + i * 16, box.y + y + i * 3);
  await p.mouse.up();
}

test('after the eraser or "ลบทั้งหมด" the pen draws again at once; the palette and sizes are there', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านวาดปากกา');
  const { ga, gb } = await openPair(a, b);
  await ga.getByRole('button', { name: 'เริ่มเกม' }).click();
  await expect(ga.locator('.dgword')).toBeVisible();
  await expect(gb.getByLabel('คำที่ทาย')).toBeEnabled();
  // a palette of 24 and four sizes, all real buttons
  await expect(ga.getByRole('button', { name: /^สีที่ \d+$/ })).toHaveCount(24);
  await expect(ga.getByRole('button', { name: /^เส้นขนาด \d$/ })).toHaveCount(4);
  const mine = ga.locator('canvas');
  const theirs = gb.locator('canvas');
  const both = async (rgb: number[] | null) => {
    await expect.poll(() => ink(mine), { message: 'drawer canvas' }).toEqual(rgb);
    await expect.poll(() => ink(theirs), { message: 'guesser canvas' }).toEqual(rgb);
  };
  const select = async (name: string) => {
    const button = ga.getByRole('button', { name, exact: true });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
  };
  const mint = [127, 214, 194];
  await select('สีที่ 20');
  await scribble(a, mine, 40);
  await both(mint);

  // Clearing while erasing puts the pen back in the hand.
  await select('ยางลบ');
  await ga.getByRole('button', { name: 'ลบทั้งหมด' }).click();
  await expect(ga.getByRole('button', { name: 'ปากกา' })).toHaveAttribute('aria-pressed', 'true');
  await both(null);
  await scribble(a, mine, 60);
  await both(mint);

  // Choosing another colour while erasing must draw on the very next drag.
  await select('ยางลบ');
  await scribble(a, mine, 60);
  await both(null);
  await select('สีที่ 2');
  await scribble(a, mine, 90);
  await both([229, 72, 77]);
  expect(errors).toEqual([]);
});

test('on a phone the picture fills the width and stays in view above the guess box with the keyboard up', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านวาดมือถือ');
  const { ga, gb } = await openPair(a, b);
  await b.setViewportSize({ width: 390, height: 780 });
  await ga.getByRole('button', { name: 'เริ่มเกม' }).click();
  await expect(gb.locator('.dg-top')).toContainText('กำลังวาด');
  const cv = gb.locator('canvas');
  const pic = (await cv.boundingBox())!;
  // as wide as the screen, at 16:9
  expect(pic.width).toBeGreaterThan(380);
  expect(Math.abs(pic.width / pic.height - 16 / 9)).toBeLessThan(0.02);
  // the on-screen keyboard takes most of the height (the app follows the visible area with --app-height)
  await b.evaluate(() => {
    document.documentElement.style.setProperty('--app-height', '400px');
  });
  const input = gb.getByLabel('คำที่ทาย');
  await input.focus();
  const after = (await cv.boundingBox())!;
  const field = (await input.boundingBox())!;
  expect(after.y).toBeGreaterThanOrEqual(0);
  expect(after.y + after.height).toBeLessThanOrEqual(field.y);
  expect(field.y + field.height).toBeLessThanOrEqual(400 + 1);
  await expect(cv).toBeInViewport({ ratio: 0.99 });
  await expect(input).toBeInViewport({ ratio: 0.99 });
  expect(errors).toEqual([]);
});

test('the host chooses the word categories and the level before the round, and the word comes from them', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านหมวดคำ');
  const { ga } = await openPair(a, b);
  await expect(ga.getByRole('button', { name: 'หมวดคำ: ทุกหมวด · ผสม' })).toBeVisible();
  await ga.getByRole('button', { name: /^หมวดคำ:/ }).click();
  const sheet = a.getByRole('dialog', { name: 'เลือกหมวดคำ' });
  await expect(sheet.getByRole('switch')).toHaveCount(21); // 20 categories and the lightning round
  await sheet.getByRole('switch', { name: 'ร่างกาย' }).check();
  await sheet.getByRole('button', { name: 'ง่าย', exact: true }).click();
  await expect(sheet.getByRole('button', { name: 'ง่าย', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await sheet.getByRole('button', { name: 'เสร็จ' }).click();
  await expect(sheet).toBeHidden();
  await expect(ga.getByRole('button', { name: 'หมวดคำ: ร่างกาย · ง่าย' })).toBeVisible();
  await ga.getByRole('button', { name: 'เริ่มเกม' }).click();
  const word = ((await ga.locator('.dgword').textContent()) ?? '').trim();
  expect(dgPool(['body'], 'easy')).toContain(word);
  expect(errors).toEqual([]);
});

test('a lightning round runs on 40 seconds, and a guess one letter off is told to the guesser alone', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านสายฟ้า');
  const { ga, gb } = await openPair(a, b);
  await ga.getByRole('button', { name: /^หมวดคำ:/ }).click();
  const sheet = a.getByRole('dialog', { name: 'เลือกหมวดคำ' });
  // Short words never give a private hint. Check the entire fixture pool before
  // the server draws a random word so a new short entry fails deterministically.
  const jobs = dgPool(['jobs'], 'hard');
  const letters = new Intl.Segmenter('th', { granularity: 'grapheme' });
  expect(jobs.filter((w) => [...letters.segment(w)].length < 3)).toEqual([]);
  await sheet.getByRole('switch', { name: 'อาชีพ', exact: true }).check();
  await sheet.getByRole('button', { name: 'ยาก', exact: true }).click();
  await sheet.getByRole('switch', { name: /^รอบสายฟ้า/ }).check();
  await sheet.getByRole('button', { name: 'เสร็จ' }).click();
  await expect(ga.getByRole('button', { name: /สายฟ้า$/ })).toBeVisible();
  await ga.getByRole('button', { name: 'เริ่มเกม' }).click();
  const word = ((await ga.locator('.dgword').textContent()) ?? '').trim();
  expect(jobs).toContain(word);
  await expect(gb.getByLabel('คำที่ทาย')).toBeEnabled();
  await expect(gb.locator('.dgtime')).toBeVisible();
  const secs = Number(await gb.locator('.dgtime').textContent());
  expect(secs).toBeLessThanOrEqual(40);
  expect(secs).toBeGreaterThan(30);
  await expect(gb.locator('.dgscore')).toContainText('รอบสายฟ้า');

  // one letter short: only the guesser is told, the drawer's log stays empty
  const near = [...letters.segment(word)].map((g) => g.segment).slice(0, -1);
  await gb.getByLabel('คำที่ทาย').fill(near.join(''));
  await gb.getByRole('button', { name: 'ทาย', exact: true }).click();
  await expect(gb.locator('#dgLog li.close')).toContainText(near.join('') + ' · ใกล้แล้ว');
  await gb.getByLabel('คำที่ทาย').fill('ผิดแน่นอนเลย');
  await gb.getByRole('button', { name: 'ทาย', exact: true }).click();
  // The public guess follows the private one on the same socket. Check the
  // complete lists after delivery, including who can see the private guess.
  await expect(ga.locator('#dgLog li')).toHaveText(['แพรวผิดแน่นอนเลย']);
  await expect(gb.locator('#dgLog li')).toHaveText(['คุณ' + near.join('') + ' · ใกล้แล้ว', 'คุณผิดแน่นอนเลย']);

  // With only one guesser, a correct guess ends the turn.
  await gb.getByLabel('คำที่ทาย').fill(word);
  await gb.getByRole('button', { name: 'ทาย', exact: true }).click();
  await expect(ga.locator('#dgLog')).toContainText('ทายถูก!');
  expect(errors).toEqual([]);
});

test('วาดทายคำ in the ตั้งวง window opens the game, not the house board', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านวาดจากตั้งวง');
  await a.getByRole('button', { name: 'ตั้งวง', exact: true }).click();
  await a
    .getByRole('dialog', { name: 'เกม' })
    .getByRole('button', { name: /^เล่นวาดทายคำ/ })
    .click();
  const game = a.getByRole('dialog', { name: 'วาดทายคำ', exact: true });
  await expect(game.getByRole('button', { name: 'ออกจากวง' })).toBeVisible();
  await expect(a.getByRole('dialog', { name: 'บอร์ดของบ้าน' })).toHaveCount(0);
});
