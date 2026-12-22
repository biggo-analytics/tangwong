import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

/**
 * A stand-in for YouTube's IFrame Player API, defined before the app loads (the app then loads no script and needs no
 * network). It keeps its video id in the page (data-vid), and `__yt.end()` / `__yt.fail(code)` play the part of the
 * video ending or being refused. The worker answers lookups with fixed text when E2E_FAKE_YOUTUBE is set.
 */
const FAKE_YT = `(() => {
  const live = new Set();
  window.__yt = {
    created: 0,
    live,
    end() { for (const p of live) { p.state = 0; p.opts.events.onStateChange({ data: 0 }); } },
    fail(code) { for (const p of live) p.opts.events.onError({ data: code }); },
    // a click on a suggested video inside the player: it starts showing another video
    pick(vid) { for (const p of live) { p.vid = vid; p.box.dataset.vid = vid; p.box.textContent = 'fake ' + vid; } },
  };
  class Player {
    constructor(el, opts) {
      this.opts = opts; this.state = -1; this.t = 0; this.since = 0; this.vol = 100;
      this.box = document.createElement('div');
      this.box.setAttribute('data-testid', 'yt-fake');
      this.box.style.cssText = 'width:100%;height:100%;background:#335;color:#fff;font-size:12px';
      el.replaceWith(this.box);
      window.__yt.created++; live.add(this);
      setTimeout(() => opts.events.onReady({ target: this }), 0);
    }
    set(state) { this.state = state; this.since = Date.now(); this.opts.events.onStateChange({ data: state }); }
    load(a, state) { this.vid = a.videoId; this.t = a.startSeconds; this.box.dataset.vid = a.videoId; this.box.textContent = 'fake ' + a.videoId; setTimeout(() => this.set(state), 0); }
    loadVideoById(a) { this.load(a, 1); }
    cueVideoById(a) { this.load(a, 5); }
    playVideo() { if (this.state !== 1) { this.t = this.getCurrentTime(); this.set(1); } }
    pauseVideo() { if (this.state === 1) { this.t = this.getCurrentTime(); this.set(2); } }
    seekTo(s) { this.t = s; this.since = Date.now(); }
    getCurrentTime() { return this.t + (this.state === 1 ? (Date.now() - this.since) / 1000 : 0); }
    getDuration() { return 200; }
    getPlayerState() { return this.state; }
    getVideoData() { return { video_id: this.vid }; }
    setVolume(v) { this.vol = v; this.box.dataset.vol = String(v); }
    destroy() { live.delete(this); this.box.remove(); }
  }
  window.YT = { Player };
})();`;

const VIDS = ['aaaaaaaaaa1', 'aaaaaaaaaa2', 'aaaaaaaaaa3', 'aaaaaaaaaa4', 'aaaaaaaaaa5'];
const title = (vid: string) => `เพลงทดสอบ ${vid}`;
const card = (p: Page) => p.locator('.side-foot .mu-card');
const panel = (p: Page) => p.locator('#mu-panel');
const host = (p: Page) => p.getByTestId('music-host');
const fakeVid = (p: Page) => host(p).getByTestId('yt-fake');
const upcoming = (p: Page) => panel(p).locator('.mu-q li b');

async function addLink(p: Page, vid: string) {
  await panel(p).getByLabel('วางลิงก์ YouTube หรือพิมพ์ค้นหา').fill(`https://youtu.be/${vid}`);
  await panel(p).getByRole('button', { name: '+ เพิ่มเข้าคิว' }).click();
  await expect(panel(p).getByLabel('วางลิงก์ YouTube หรือพิมพ์ค้นหา')).toHaveValue('');
}

test('a house shares one music queue: add, reorder, remove, listen, next, ended and an unplayable song', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเพลง', FAKE_YT);
  // no picture or network for thumbnails in the test
  for (const p of [a, b]) await p.route('https://i.ytimg.com/**', (r) => r.abort());

  // empty house: the card invites; opening it shows the panel, and search is off (no key here, no words to search)
  await expect(card(a)).toContainText('เปิดเพลงให้บ้าน');
  await card(a).click();
  await expect(panel(a)).toBeVisible();
  await expect(panel(a).getByLabel('วางลิงก์ YouTube หรือพิมพ์ค้นหา')).toHaveAttribute('placeholder', /วางลิงก์ YouTube/);

  // A pastes four links; B sees the songs with A's name
  for (const v of VIDS.slice(0, 4)) await addLink(a, v);
  await expect(card(b)).toContainText(title(VIDS[0]!));
  await card(b).locator('.mu-open').click();
  await expect(panel(b)).toBeVisible();
  await expect(panel(b).locator('.mu-qh')).toContainText('ต่อไป · 3 เพลง');
  await expect(upcoming(b)).toHaveText([title(VIDS[1]!), title(VIDS[2]!), title(VIDS[3]!)]);
  await expect(panel(b).locator('.mu-q li').first()).toContainText('ต้น');
  await expect(panel(b).locator('.mu-now')).toContainText('เพิ่มโดย ต้น');

  // B moves the third song up with the keyboard, then removes the second: both screens agree
  await panel(b)
    .getByRole('button', { name: new RegExp(`ย้ายเพลง ${title(VIDS[3]!)}`) })
    .press('ArrowUp');
  await expect(upcoming(a)).toHaveText([title(VIDS[1]!), title(VIDS[3]!), title(VIDS[2]!)]);
  // the buttons send a song to the end of the queue and back to the top
  await panel(b)
    .getByRole('button', { name: `ย้าย ${title(VIDS[1]!)} ไปท้ายคิว` })
    .click();
  await expect(upcoming(a)).toHaveText([title(VIDS[3]!), title(VIDS[2]!), title(VIDS[1]!)]);
  await expect(panel(b).getByRole('button', { name: `ย้าย ${title(VIDS[1]!)} ไปท้ายคิว` })).toBeDisabled();
  await panel(b)
    .getByRole('button', { name: `ให้ ${title(VIDS[1]!)} เป็นเพลงถัดไป` })
    .click();
  await expect(upcoming(a)).toHaveText([title(VIDS[1]!), title(VIDS[3]!), title(VIDS[2]!)]);
  await panel(b)
    .getByRole('button', { name: `เอา ${title(VIDS[1]!)} ออกจากคิว` })
    .click();
  await expect(upcoming(a)).toHaveText([title(VIDS[3]!), title(VIDS[2]!)]);
  await expect(upcoming(b)).toHaveText([title(VIDS[3]!), title(VIDS[2]!)]);

  // nobody listens yet: no player anywhere
  for (const p of [a, b]) {
    await expect(host(p)).toHaveCount(0);
    expect(await p.evaluate(() => (window as unknown as { __yt: { created: number } }).__yt.created)).toBe(0);
  }

  // A listens: the player appears for A only, at least 200 x 200, playing the first song
  await panel(a).getByRole('button', { name: 'ฟังด้วย' }).click();
  await expect(fakeVid(a)).toHaveAttribute('data-vid', VIDS[0]!);
  const size = await host(a).boundingBox();
  expect(size!.width).toBeGreaterThanOrEqual(200);
  expect(size!.height).toBeGreaterThanOrEqual(200);
  await expect(host(b)).toHaveCount(0);
  await expect(card(b)).toContainText('1 คนฟัง');

  // closing the panel moves the same player (not rebuilt) into the music card of the side panel, which grows for it
  await panel(a).getByRole('button', { name: 'ปิดแผงเพลง' }).click();
  await expect(panel(a)).toHaveCount(0);
  await expect(host(a)).toHaveClass(/incard/);
  const slot = await card(a).locator('#mu-card-slot').boundingBox();
  const box = await fakeVid(a).boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(200);
  expect(box!.height).toBeGreaterThanOrEqual(200);
  expect(Math.abs(box!.x - slot!.x)).toBeLessThan(2);
  expect(Math.abs(box!.y - slot!.y)).toBeLessThan(2);
  await expect(fakeVid(a)).toHaveAttribute('data-vid', VIDS[0]!);
  expect(await a.evaluate(() => (window as unknown as { __yt: { created: number } }).__yt.created)).toBe(1);

  // on a narrow window the side panel folds away, so the player floats in a corner with the way back and out
  await a.setViewportSize({ width: 760, height: 820 });
  await expect(host(a)).toHaveClass(/float/);
  await expect(host(a).getByRole('button', { name: 'ขยาย' })).toBeVisible();
  await expect(host(a).getByRole('button', { name: 'เลิกฟัง' })).toBeVisible();
  await a.setViewportSize({ width: 1360, height: 820 });
  await expect(host(a)).toHaveClass(/incard/);
  expect(await a.evaluate(() => (window as unknown as { __yt: { created: number } }).__yt.created)).toBe(1);

  // the card's add button opens the panel with the add box ready to type in
  await card(a).getByRole('button', { name: 'เพิ่มเพลงเข้าคิว' }).click();
  await expect(panel(a).getByLabel('วางลิงก์ YouTube หรือพิมพ์ค้นหา')).toBeFocused();
  // and with the panel already open it puts the focus back in the add box
  await panel(a).getByLabel('วางลิงก์ YouTube หรือพิมพ์ค้นหา').blur();
  await card(a).getByRole('button', { name: 'เพิ่มเพลงเข้าคิว' }).click();
  await expect(panel(a).getByLabel('วางลิงก์ YouTube หรือพิมพ์ค้นหา')).toBeFocused();
  await panel(a).getByRole('button', { name: 'ปิดแผงเพลง' }).click();
  await expect(host(a)).toHaveClass(/incard/);

  // A presses next on the card: the house moves to the song that is now first in the queue, for both
  await card(a).getByRole('button', { name: 'เพลงถัดไป' }).click();
  await expect(fakeVid(a)).toHaveAttribute('data-vid', VIDS[3]!);
  await expect(card(b)).toContainText(title(VIDS[3]!));
  await expect(panel(b).locator('.mu-now b')).toHaveText(title(VIDS[3]!));
  expect(await a.evaluate(() => (window as unknown as { __yt: { created: number } }).__yt.created)).toBe(1);

  // B listens from the card (its panel is still open): the same song, from the same point on
  await panel(b).getByRole('button', { name: 'ฟังด้วย' }).click();
  await expect(fakeVid(b)).toHaveAttribute('data-vid', VIDS[3]!);
  await expect(card(a)).toContainText('ฟังอยู่ 2 คน');

  // both players report the end of the song: the house moves on once, to the last song, and stays there
  await a.waitForTimeout(3500);
  await a.evaluate(() => (window as unknown as { __yt: { end(): void } }).__yt.end());
  await b.evaluate(() => (window as unknown as { __yt: { end(): void } }).__yt.end());
  await expect(fakeVid(a)).toHaveAttribute('data-vid', VIDS[2]!);
  await expect(fakeVid(b)).toHaveAttribute('data-vid', VIDS[2]!);
  await expect(panel(b).locator('.mu-qh')).toContainText('ต่อไป · 0 เพลง');
  await b.waitForTimeout(600);
  await expect(panel(b).locator('.mu-now b')).toHaveText(title(VIDS[2]!));

  // a song YouTube will not play outside its own site is skipped with a note, and leaves the queue
  await addLink(b, VIDS[4]!);
  await expect(panel(b).locator('.mu-qh')).toContainText('ต่อไป · 1 เพลง');
  await a.evaluate(() => (window as unknown as { __yt: { fail(c: number): void } }).__yt.fail(101));
  await expect(a.getByText('เพลงนี้เล่นนอก YouTube ไม่ได้ ข้ามไปเพลงถัดไป')).toBeVisible();
  await expect(fakeVid(a)).toHaveAttribute('data-vid', VIDS[4]!);
  await expect(panel(b).locator('.mu-now b')).toHaveText(title(VIDS[4]!));

  // listening is per person: B stops, A keeps hearing it
  await panel(b).getByRole('button', { name: 'ฟังอยู่ · กดเพื่อเลิกฟัง' }).click();
  await expect(host(b)).toHaveCount(0);
  await expect(fakeVid(a)).toHaveAttribute('data-vid', VIDS[4]!);
  await expect(card(a)).toContainText('ฟังอยู่ 1 คน');
  // and A leaves from the card
  await card(a).getByRole('button', { name: 'เลิกฟัง' }).click();
  await expect(host(a)).toHaveCount(0);
  await expect(card(a)).toContainText('ยังไม่มีคนฟัง');
  expect(errors).toEqual([]);
});

test('words are searched (the e2e server fakes the answer), and a late joiner finds the queue already there', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเพลงสอง', FAKE_YT);
  for (const p of [a, b]) await p.route('https://i.ytimg.com/**', (r) => r.abort());
  await card(a).click();
  await panel(a).getByLabel('วางลิงก์ YouTube หรือพิมพ์ค้นหา').fill('ต่าย อรทัย');
  await panel(a).getByRole('button', { name: 'ค้นหา' }).click();
  await expect(panel(a).locator('.mu-res li')).toHaveCount(3);
  await expect(panel(a).locator('.mu-res li').first()).toContainText('ต่าย อรทัย เพลงที่ 1');
  await panel(a).locator('.mu-res li').first().getByRole('button', { name: '+ คิว' }).click();
  await expect(card(a)).toContainText('ต่าย อรทัย เพลงที่ 1');
  await expect(card(b)).toContainText('ต่าย อรทัย เพลงที่ 1');
  // B reloads the page (a late joiner): the song is there, and nobody is made to listen
  await b.reload();
  await expect(card(b)).toContainText('ต่าย อรทัย เพลงที่ 1');
  await expect(host(b)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a suggested video clicked inside the player goes to the add box, and the house song keeps playing', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านเพลงแนะนำ', FAKE_YT);
  await a.route('https://i.ytimg.com/**', (r) => r.abort());
  await card(a).click();
  await addLink(a, VIDS[0]!);
  await panel(a).getByRole('button', { name: 'ฟังด้วย' }).click();
  await expect(fakeVid(a)).toHaveAttribute('data-vid', VIDS[0]!);
  await panel(a).getByRole('button', { name: 'ปิดแผงเพลง' }).click();
  await expect(panel(a)).toHaveCount(0);
  await a.evaluate(() => (window as unknown as { __yt: { pick(v: string): void } }).__yt.pick('bbbbbbbbbb1'));
  // the panel opens with the picked video's link ready to add, and the player is back on the house song
  await expect(panel(a).getByLabel('วางลิงก์ YouTube หรือพิมพ์ค้นหา')).toHaveValue('https://youtu.be/bbbbbbbbbb1');
  await expect(fakeVid(a)).toHaveAttribute('data-vid', VIDS[0]!);
  await panel(a).getByRole('button', { name: '+ เพิ่มเข้าคิว' }).click();
  await expect(upcoming(a)).toHaveText([title('bbbbbbbbbb1')]);

  // the time bar moves the song for the whole house; the player follows
  const seek = panel(a).getByLabel('เลื่อนเวลาในเพลง (ทั้งบ้าน)');
  await expect(seek).toBeEnabled();
  await seek.fill('120');
  await expect
    .poll(() =>
      a.evaluate(() => {
        const live = (window as unknown as { __yt: { live: Set<{ getCurrentTime(): number }> } }).__yt.live;
        return Math.round([...live][0]!.getCurrentTime());
      }),
    )
    .toBeGreaterThanOrEqual(120);
  await expect(panel(a).locator('.mu-time span').first()).toContainText('2:');
  expect(errors).toEqual([]);
});
