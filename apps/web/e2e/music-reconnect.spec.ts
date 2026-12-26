import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** Same stand-in for the YouTube player as music.spec.ts, plus a log of everything the app asks the player to do. */
const FAKE_YT = `(() => {
  const live = new Set();
  window.__yt = { created: 0, live, log: [] };
  class Player {
    constructor(el, opts) {
      this.opts = opts; this.state = -1; this.t = 0; this.since = 0;
      this.box = document.createElement('div');
      this.box.setAttribute('data-testid', 'yt-fake');
      this.box.style.cssText = 'width:100%;height:100%;background:#335';
      el.replaceWith(this.box);
      window.__yt.created++; live.add(this);
      setTimeout(() => opts.events.onReady({ target: this }), 0);
    }
    set(state) { this.state = state; this.since = Date.now(); this.opts.events.onStateChange({ data: state }); }
    load(a, state) { window.__yt.log.push('load ' + a.videoId); this.vid = a.videoId; this.t = a.startSeconds; this.box.dataset.vid = a.videoId; setTimeout(() => this.set(state), 0); }
    loadVideoById(a) { this.load(a, 1); }
    cueVideoById(a) { this.load(a, 5); }
    playVideo() { window.__yt.log.push('play'); if (this.state !== 1) { this.t = this.getCurrentTime(); this.set(1); } }
    pauseVideo() { window.__yt.log.push('pause'); if (this.state === 1) { this.t = this.getCurrentTime(); this.set(2); } }
    seekTo(s) { window.__yt.log.push('seek ' + s); this.t = s; this.since = Date.now(); }
    getCurrentTime() { return this.t + (this.state === 1 ? (Date.now() - this.since) / 1000 : 0); }
    getDuration() { return 200; }
    getPlayerState() { return this.state; }
    getVideoData() { return { video_id: this.vid }; }
    setVolume() {}
    destroy() { window.__yt.log.push('destroy'); live.delete(this); this.box.remove(); }
  }
  window.YT = { Player };
})();`;

const ytLog = (p: Page) => p.evaluate(() => (window as unknown as { __yt: { log: string[] } }).__yt.log);
const ytState = (p: Page) =>
  p.evaluate(() => {
    const y = (window as unknown as { __yt: { live: Set<{ state: number }> } }).__yt;
    return [...y.live].map((x) => x.state);
  });

test('changing my character does not stop or reload my own music', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านเพลงแต่งตัว', FAKE_YT);
  await a.route('https://i.ytimg.com/**', (r) => r.abort());
  await a.locator('.side-foot .mu-card').click();
  await a.getByLabel('วางลิงก์ YouTube หรือพิมพ์ค้นหา').fill('https://youtu.be/aaaaaaaaaa1');
  await a.getByRole('button', { name: '+ เพิ่มเข้าคิว' }).click();
  await a.locator('#mu-panel').getByRole('button', { name: 'ฟังด้วย' }).click();
  await expect.poll(() => ytState(a)).toEqual([1]);
  await a.locator('#mu-panel').getByRole('button', { name: 'ปิดแผงเพลง' }).click();
  const before = (await ytLog(a)).length;

  // open the character editor and save a changed look
  await a.getByRole('button', { name: /^สถานะ:/ }).click();
  await a.getByRole('button', { name: /แต่งตัวละคร · เปลี่ยนชื่อ/ }).click();
  await a.getByRole('button', { name: 'บันทึก' }).click();
  await expect(a.getByText('ทุกคนในบ้านเห็นตัวละครใหม่แล้ว')).toBeVisible();
  await a.waitForTimeout(3000);

  expect((await ytLog(a)).slice(before)).toEqual([]);
  expect(await ytState(a)).toEqual([1]);
  expect(errors).toEqual([]);
});
