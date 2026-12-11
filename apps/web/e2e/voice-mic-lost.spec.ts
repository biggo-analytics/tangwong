import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

type W = { __pcs: RTCPeerConnection[]; __mics: MediaStreamTrack[] };

/**
 * Remember every microphone track the page opens, so the test can take one away like another app would. It runs
 * before the app loads (an init script), and it wraps the prototype: WebKit may drop the navigator.mediaDevices object
 * and make a fresh one, which would lose a method set on the object itself (the app then calls the real one and the
 * test sees no capture).
 */
const RECORD_MICS = `(() => {
  window.__mics = [];
  if (typeof MediaDevices === 'undefined') return;
  const proto = MediaDevices.prototype;
  const orig = proto.getUserMedia;
  proto.getUserMedia = async function (c) {
    const s = await orig.call(this, c);
    for (const t of s.getAudioTracks()) window.__mics.push(t);
    return s;
  };
})();`;

const mics = (p: Page) => p.evaluate(() => (window as unknown as W).__mics.length);

/** Total sound that arrived on this page's open connections so far (it only grows while someone's voice comes in). */
const heard = (p: Page) =>
  p.evaluate(async () => {
    let sum = 0;
    for (const pc of (window as unknown as W).__pcs.filter((x) => x.connectionState !== 'closed'))
      for (const r of pc.getReceivers())
        if (r.track.kind === 'audio')
          (await r.getStats()).forEach((s) => {
            if (s.type === 'inbound-rtp' && typeof s.totalAudioEnergy === 'number') sum += s.totalAudioEnergy;
          });
    return sum;
  });

/** Wait until more sound has arrived than at the moment of the call. */
async function hearsMore(p: Page) {
  const before = await heard(p);
  await expect.poll(() => heard(p), { timeout: 20_000 }).toBeGreaterThan(before + 0.0005);
}

/** Switch the mic on and wait until the page holds it (WebKit's fake capture can take well over 10 s on a busy CI machine). */
async function micOn(p: Page) {
  const btn = p.getByRole('button', { name: 'ไมค์', exact: true });
  await expect(async () => {
    if ((await btn.getAttribute('aria-pressed')) !== 'true') await btn.click();
    await expect(btn).toHaveAttribute('aria-pressed', 'true', { timeout: 5_000 });
  }).toPass({ timeout: 30_000 });
}

/** What another app does when it takes the device: the capture ends and the page is told. */
const takeMicAway = (p: Page) =>
  p.evaluate(() => {
    const t = (window as unknown as W).__mics.at(-1)!;
    t.stop();
    t.dispatchEvent(new Event('ended'));
  });

test('a mic taken away by another app is opened again, and the friend hears me again', async ({ browser }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านไมค์หลุด', RECORD_MICS);
  await micOn(a);
  await micOn(b);
  await expect.poll(() => mics(a), { timeout: 30_000 }).toBeGreaterThan(0);
  const opened = await mics(a);
  await hearsMore(b);

  await takeMicAway(a);
  // the page opens the mic again by itself and sends the new track on the same connection
  await expect.poll(() => mics(a), { timeout: 30_000 }).toBeGreaterThan(opened);
  await expect(a.getByRole('button', { name: 'ไมค์', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const sending = await a.evaluate(() => {
    const w = window as unknown as W;
    const id = w.__mics.at(-1)!.id;
    return w.__pcs.some((pc) => pc.connectionState !== 'closed' && pc.getSenders().some((s) => s.track?.id === id));
  });
  expect(sending).toBe(true);
  await hearsMore(b);
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

test("the same while the friend's tab is hidden, and the voice check readout shows only where it is switched on", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านแท็บซ่อนไมค์หลุด', RECORD_MICS);
  await a.evaluate(() => localStorage.setItem('tw-voicecheck', '1'));
  await a.reload();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await micOn(a);
  await micOn(b);
  await expect.poll(() => mics(a), { timeout: 30_000 }).toBeGreaterThan(0);
  const opened = await mics(a);
  await hearsMore(b);
  await expect(a.locator('.voice-check')).toContainText('voice check');
  await expect(a.locator('.voice-check')).toContainText('connected');
  await expect(b.locator('.voice-check')).toHaveCount(0);

  await b.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    window.requestAnimationFrame = () => 0;
  });
  await takeMicAway(a);
  await expect.poll(() => mics(a), { timeout: 30_000 }).toBeGreaterThan(opened);
  await hearsMore(b);
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});
