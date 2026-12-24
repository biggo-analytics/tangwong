import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** Same stand-in for the YouTube player as music.spec.ts, plus a log of everything the app asks the player to do. */
const FAKE_YT = `(() => {
  try { localStorage.setItem('tw-music-corner', '"bl"'); } catch {}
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

const ytLog = (p: Page) => p.evaluate(() => (window as unknown as { __yt: { log: string[] } }).__yt.log);
const ytState = (p: Page) =>
  p.evaluate(() => {
    const y = (window as unknown as { __yt: { live: Set<{ state: number }> } }).__yt;
    return [...y.live].map((x) => x.state);
  });
/** What is on top at the middle of the floating picture: its own class chain, as one string. */
const topAt = (p: Page, at: { x: number; y: number }) =>
  p.evaluate(({ x, y }) => {
    const out: string[] = [];
    for (let e = document.elementFromPoint(x, y); e; e = e.parentElement) out.push(`${e.tagName}.${e.className}`);
    return out.join(' ');
  }, at);

/** A narrow window (the side panel folds into a drawer) with the picture floating in the bottom-left corner. */
async function floating(browser: Parameters<typeof twoInHouse>[0], errors: string[], name: string) {
  const { a } = await twoInHouse(browser, errors, name, FAKE_YT);
  await a.route('https://i.ytimg.com/**', (r) => r.abort());
  await a.setViewportSize({ width: 760, height: 820 });
  await a.getByRole('button', { name: /เมนูบ้าน/ }).click();
  await a.locator('.side-foot .mu-card').click();
  await a.getByLabel('วางลิงก์ YouTube หรือพิมพ์ค้นหา').fill('https://youtu.be/aaaaaaaaaa1');
  await a.getByRole('button', { name: '+ เพิ่มเข้าคิว' }).click();
  await a.locator('#mu-panel').getByRole('button', { name: 'ฟังด้วย' }).click();
  await a.locator('#mu-panel').getByRole('button', { name: 'ปิดแผงเพลง' }).click();
  // the drawer closes again: only the map and the floating picture are left
  const scrim = a.locator('.side-scrim');
  if (await scrim.isVisible()) await scrim.click({ position: { x: 700, y: 400 } });
  const host = a.getByTestId('music-host');
  await expect(host).toHaveClass(/float/);
  await expect.poll(() => ytState(a)).toEqual([1]);
  return { a, host };
}
const middle = async (host: ReturnType<Page['getByTestId']>) => {
  const box = (await host.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

test('the side drawer is over the floating music picture', async ({ browser }) => {
  const errors: string[] = [];
  const { a, host } = await floating(browser, errors, 'บ้านเพลงลิ้นชัก');
  const at = await middle(host);
  // WebKit can paint the player before the closing drawer stops intercepting clicks.
  await expect.poll(() => topAt(a, at)).toContain('mu-host');
  await a.getByRole('button', { name: /เมนูบ้าน/ }).click();
  await expect(a.locator('aside.side')).toHaveClass(/open/);
  await expect.poll(() => topAt(a, at)).toContain('side');
  expect(await topAt(a, at)).not.toContain('mu-host');
  expect(await ytState(a)).toEqual([1]);
  expect(errors).toEqual([]);
});

test('a dialog is over the floating music picture', async ({ browser }) => {
  const errors: string[] = [];
  const { a, host } = await floating(browser, errors, 'บ้านเพลงหน้าต่าง');
  const at = await middle(host);
  await a.getByRole('button', { name: /^สถานะ:/ }).click();
  // a DOM click: where the picture covers the menu a real click would hit the picture (the bug), and the layer of the
  // dialog itself is what this case is about
  await a.getByRole('button', { name: /แต่งตัวละคร · เปลี่ยนชื่อ/ }).dispatchEvent('click');
  await expect(a.locator('.modal-wrap')).toBeVisible();
  expect(await topAt(a, at)).toContain('modal-wrap');
  expect(await topAt(a, at)).not.toContain('mu-host');
  expect(errors).toEqual([]);
});

test('a menu of the bottom bar hides the floating music picture, which keeps playing', async ({ browser }) => {
  const errors: string[] = [];
  const { a, host } = await floating(browser, errors, 'บ้านเพลงเมนูล่าง');
  const before = (await ytLog(a)).length;
  await expect(host).toBeVisible();

  await a.getByRole('button', { name: /^สถานะ:/ }).click();
  await expect(a.locator('.statuspop')).toBeVisible();
  await expect(host).toBeHidden();
  await a.waitForTimeout(2500);
  // the same player kept playing: not paused, loaded again, or rebuilt
  expect(await ytState(a)).toEqual([1]);
  expect((await ytLog(a)).slice(before)).toEqual([]);

  // the menu closes: the picture is back, still the same player
  await a.getByRole('button', { name: /^สถานะ:/ }).click();
  await expect(a.locator('.statuspop')).toHaveCount(0);
  await expect(host).toBeVisible();
  expect(await ytState(a)).toEqual([1]);
  expect((await ytLog(a)).slice(before)).toEqual([]);
  expect(errors).toEqual([]);
});

test('a card on a person hides the floating music picture, which keeps playing', async ({ browser }) => {
  const errors: string[] = [];
  const { a, host } = await floating(browser, errors, 'บ้านเพลงการ์ดคน');
  const before = (await ytLog(a)).length;
  await a.getByRole('button', { name: /เมนูบ้าน/ }).click();
  await a.locator('.person-btn', { hasText: 'แพรว' }).first().click();
  const card = a.locator('.ppop');
  await expect(card).toBeVisible();
  await expect(host).toBeHidden();
  expect(await ytState(a)).toEqual([1]);
  await card.getByRole('button', { name: 'ปิด', exact: true }).click();
  await expect(card).toHaveCount(0);
  await expect(host).toBeVisible();
  expect(await ytState(a)).toEqual([1]);
  expect((await ytLog(a)).slice(before)).toEqual([]);
  expect(errors).toEqual([]);
});

test('the house call hides the floating music picture, which keeps playing', async ({ browser }) => {
  const errors: string[] = [];
  const { a, host } = await floating(browser, errors, 'บ้านเพลงคอล');
  const before = (await ytLog(a)).length;
  await a.getByRole('button', { name: 'คอลรวมทั้งบ้าน' }).click();
  const call = a.getByRole('region', { name: 'คอลทั้งบ้าน' });
  await expect(call).toBeVisible();
  await expect(host).toBeHidden();
  expect(await ytState(a)).toEqual([1]);
  await call.getByRole('button', { name: 'ย่อคอล' }).click();
  await expect(call).toHaveCount(0);
  await expect(host).toBeVisible();
  expect(await ytState(a)).toEqual([1]);
  expect((await ytLog(a)).slice(before)).toEqual([]);
  expect(errors).toEqual([]);
});
