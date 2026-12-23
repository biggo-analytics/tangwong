import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

// The worker of the e2e server answers a playlist whose id ends in a number N with N songs (see playlistVideos).
const panel = (p: Page) => p.locator('#mu-panel');
const upcoming = (p: Page) => panel(p).locator('.mu-q li b');

test('dragging a song to the bottom or top edge of a long queue scrolls it, so the song can cross many places', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านลากเพลง');
  for (const p of [a, b]) await p.route('https://i.ytimg.com/**', (r) => r.abort());
  await a.locator('.side-foot .mu-card').click();
  await expect(panel(a)).toBeVisible();
  await panel(a).getByLabel('วางลิงก์ YouTube หรือพิมพ์ค้นหา').fill('https://www.youtube.com/playlist?list=PLfakeList250');
  await panel(a).getByRole('button', { name: '+ เพิ่มเข้าคิว' }).click();
  await expect(panel(a).locator('.mu-qh')).toContainText('ต่อไป · 99 เพลง');

  const scroller = panel(a).locator('.mu-qs');
  const top = () => scroller.evaluate((el) => el.scrollTop);
  const max = () => scroller.evaluate((el) => el.scrollHeight - el.clientHeight);
  expect(await max()).toBeGreaterThan(1000);
  const first = (await upcoming(a).first().textContent()) ?? '';

  // grab the first song and hold the pointer still at the bottom edge: the list scrolls under it to the very end
  const grip = panel(a).locator('.mu-q li').first().locator('.mu-grip');
  const g = (await grip.boundingBox())!;
  const box = (await scroller.boundingBox())!;
  await a.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await a.mouse.down();
  await a.mouse.move(g.x + g.width / 2, box.y + box.height - 6, { steps: 8 });
  await expect.poll(async () => (await max()) - (await top()), { timeout: 20_000 }).toBeLessThanOrEqual(1);
  await a.mouse.up();
  await expect(panel(a).locator('.mu-q li.drag')).toHaveCount(0);
  // it landed at the end of the queue, for both people
  await expect(upcoming(a).last()).toHaveText(first);
  await expect(panel(a).locator('.mu-qh')).toContainText('ต่อไป · 99 เพลง');
  await b.locator('.side-foot .mu-card .mu-open').click();
  await expect(upcoming(b).last()).toHaveText(first);
  // and it stays there for A: the order is the house's, not a picture left over from the drag
  await expect(upcoming(a).last()).toHaveText(first);

  // and back up the same way: grab the last song, hold at the top edge, drop it at the head
  await expect.poll(top).toBeGreaterThan(1000);
  const grip2 = panel(a).locator('.mu-q li').last().locator('.mu-grip');
  const g2 = (await grip2.boundingBox())!;
  await a.mouse.move(g2.x + g2.width / 2, g2.y + g2.height / 2);
  await a.mouse.down();
  await a.mouse.move(g2.x + g2.width / 2, box.y + 6, { steps: 8 });
  await expect.poll(top, { timeout: 20_000 }).toBeLessThanOrEqual(1);
  await a.mouse.up();
  await expect(panel(a).locator('.mu-q li.drag')).toHaveCount(0);
  await expect(upcoming(a).first()).toHaveText(first);
  await expect(panel(a).locator('.mu-qh')).toContainText('ต่อไป · 99 เพลง');
  expect(errors).toEqual([]);
});
