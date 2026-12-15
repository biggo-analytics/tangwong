import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

// The worker of the e2e server answers a playlist whose id ends in a number N with N songs (see playlistVideos).
const panel = (p: Page) => p.locator('#mu-panel');
const box = (p: Page) => panel(p).getByLabel('วางลิงก์ YouTube หรือพิมพ์ค้นหา');
const upcoming = (p: Page) => panel(p).locator('.mu-q li b');

test('a pasted playlist link adds the whole playlist, a video inside one adds only the video', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเพลย์ลิสต์');
  for (const p of [a, b]) await p.route('https://i.ytimg.com/**', (r) => r.abort());
  await a.locator('.side-foot .mu-card').click();
  await expect(panel(a)).toBeVisible();

  // a link to a playlist: the button says so, and all its songs land in the queue in order, for both people
  await box(a).fill('https://www.youtube.com/playlist?list=PLfakeList12');
  await expect(panel(a).getByRole('button', { name: '+ เพิ่มเพลย์ลิสต์' })).toBeVisible();
  await panel(a).getByRole('button', { name: '+ เพิ่มเพลย์ลิสต์' }).click();
  await expect(box(a)).toHaveValue('');
  await expect(panel(a).locator('.mu-qh')).toContainText('ต่อไป · 11 เพลง');
  await expect(upcoming(a).first()).toHaveText('เพลงในรายการ 2');
  await expect(upcoming(a).last()).toHaveText('เพลงในรายการ 12');
  await expect(panel(a).locator('.mu-now')).toContainText('เพลงในรายการ 1');
  await b.locator('.side-foot .mu-card .mu-open').click();
  await expect(panel(b).locator('.mu-qh')).toContainText('ต่อไป · 11 เพลง');
  await expect(panel(b).locator('.mu-q li').first()).toContainText('ต้น');

  // a video link that carries a playlist: only the video (what the person was looking at)
  await box(a).fill('https://www.youtube.com/watch?v=aaaaaaaaaa1&list=PLfakeList12');
  await expect(panel(a).getByRole('button', { name: '+ เพิ่มเข้าคิว' })).toBeVisible();
  await panel(a).getByRole('button', { name: '+ เพิ่มเข้าคิว' }).click();
  await expect(panel(a).locator('.mu-qh')).toContainText('ต่อไป · 12 เพลง');
  await expect(upcoming(a).last()).toHaveText('เพลงทดสอบ aaaaaaaaaa1');

  // a playlist YouTube will not show: a plain note, nothing added
  await box(a).fill('https://www.youtube.com/playlist?list=PLprivate00123');
  await panel(a).getByRole('button', { name: '+ เพิ่มเพลย์ลิสต์' }).click();
  await expect(panel(a).locator('.mu-note')).toContainText('อ่านเพลย์ลิสต์นี้ไม่ได้');
  await expect(panel(a).locator('.mu-qh')).toContainText('ต่อไป · 12 เพลง');

  // a long playlist: the queue takes 100, all in one go over several messages
  await box(a).fill('https://www.youtube.com/playlist?list=PLfakeList250');
  await panel(a).getByRole('button', { name: '+ เพิ่มเพลย์ลิสต์' }).click();
  await expect(panel(a).locator('.mu-qh')).toContainText('ต่อไป · 99 เพลง');
  expect(errors).toEqual([]);
});
