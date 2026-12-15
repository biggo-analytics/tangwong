import { expect, test } from '@playwright/test';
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
      // a click on the picture starts it, as the player's own play button does
      this.box.onclick = () => this.playVideo();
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

test('the floating music picture stays under dialogs and does not cover them', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านเพลงชั้นหน้าต่าง', FAKE_YT);
  await a.route('https://i.ytimg.com/**', (r) => r.abort());
  await a.locator('.side-foot .mu-card').click();
  await a.getByLabel('วางลิงก์ YouTube หรือพิมพ์ค้นหา').fill('https://youtu.be/aaaaaaaaaa1');
  await a.getByRole('button', { name: '+ เพิ่มเข้าคิว' }).click();
  await a.locator('#mu-panel').getByRole('button', { name: 'ฟังด้วย' }).click();
  await a.locator('#mu-panel').getByRole('button', { name: 'ปิดแผงเพลง' }).click();
  // a narrow window: the side panel folds away and the picture floats in its corner
  await a.setViewportSize({ width: 760, height: 820 });
  const host = a.getByTestId('music-host');
  await expect(host).toHaveClass(/float/);
  const box = (await host.boundingBox())!;
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

  // while nothing is open the picture is on top there
  expect(await a.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('.mu-host'), at)).toBe(true);

  // a dialog (the character editor) opens: what is under the picture's corner is the dialog's backdrop, not the picture
  await a.getByRole('button', { name: /^สถานะ:/ }).click();
  await a.getByRole('button', { name: /แต่งตัวละคร · เปลี่ยนชื่อ/ }).click();
  await expect(a.locator('.modal-wrap')).toBeVisible();
  expect(await a.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('.modal-wrap'), at)).toBe(true);
  expect(errors).toEqual([]);
});
