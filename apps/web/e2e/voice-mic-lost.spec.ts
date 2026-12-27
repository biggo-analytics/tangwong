import { expect, type Page, test } from '@playwright/test';
import { closePeople, gamesTab, joinMeeting, twoInHouse } from './helpers';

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

test('browsing the game gallery keeps two-way voice on the same microphone tracks', async ({ browser }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเลือกเกม', RECORD_MICS);
  await Promise.all([micOn(a), micOn(b)]);
  const bothHear = () => Promise.all([hearsMore(a), hearsMore(b)]);
  await bothHear();
  const captures = () => Promise.all([mics(a), mics(b)]);
  const before = await captures();
  const gallery = await gamesTab(a);
  await gallery.getByRole('button', { name: 'วงว่าง', exact: true }).click();
  await bothHear();
  await a.keyboard.press('Escape');
  await expect(gallery).toBeHidden();
  await bothHear();
  expect(await captures()).toEqual(before);
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

test('activating games with Space never keys the microphone, including after closing the dialog', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านกดพูด', `${RECORD_MICS}localStorage.setItem('tw-ptt', 'true');`);
  await micOn(a);
  const enabled = () => a.evaluate(() => (window as unknown as W).__mics.at(-1)?.enabled);
  await expect.poll(enabled).toBe(false);
  const launcher = a.getByRole('button', { name: 'เล่น', exact: true });
  const gallery = a.getByRole('dialog', { name: 'วงเกม', exact: true });
  await launcher.focus();
  for (let i = 0; i < 2; i++) {
    await a.keyboard.down('Space');
    expect(await enabled()).toBe(false);
    await a.keyboard.up('Space');
    await expect(gallery).toBeVisible();
    await a.keyboard.press('Escape');
    await expect(launcher).toBeFocused();
  }
  expect(errors).toEqual([]);
});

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

test('a busy mic on foreground return resumes sending meeting audio without another click', async ({ browser }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านไมค์กลับมา', RECORD_MICS);
  await Promise.all([a, b].map((p) => joinMeeting(p)));
  await hearsMore(b);
  const before = await mics(a);
  await a.evaluate(() => {
    const proto = MediaDevices.prototype;
    const original = proto.getUserMedia;
    proto.getUserMedia = async function (constraints) {
      if (!constraints?.audio) return original.call(this, constraints);
      proto.getUserMedia = original;
      throw new DOMException('Device temporarily busy', 'NotReadableError');
    };
    (window as unknown as W).__mics.at(-1)!.stop();
    window.dispatchEvent(new Event('focus'));
  });
  await expect.poll(() => mics(a), { timeout: 30_000 }).toBeGreaterThan(before);
  await hearsMore(b);
  expect(errors).toEqual([]);
});

test('online meeting restores listening for Focus, keeps explicit speaker mute, and transmits only while held', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านฟังประชุม', RECORD_MICS);
  await a.getByRole('button', { name: /^สถานะ:/ }).click();
  await a.getByRole('button', { name: /โฟกัส/ }).first().click();
  await b.getByRole('button', { name: 'อื่น ๆ', exact: true }).click();
  await b.getByRole('switch', { name: /ปิดเสียงคนอื่นทั้งหมด/ }).click();
  await b.getByRole('button', { name: 'ตั้งค่าเสียง', exact: true }).last().click();
  await b.getByRole('checkbox', { name: 'กด Space ค้างเพื่อพูด' }).check();
  await b.getByRole('dialog', { name: 'ตั้งค่าเสียงและกล้อง' }).getByRole('button', { name: 'ปิด', exact: true }).click();
  const room = (p: Page) => p.getByRole('region', { name: 'ห้องประชุม', exact: true });
  const mic = (p: Page) => room(p).getByRole('button', { name: 'ไมค์', exact: true });
  await Promise.all([a, b].map((p) => joinMeeting(p)));
  await expect(mic(a)).toHaveAttribute('aria-pressed', 'false');
  await expect(mic(b)).toHaveAttribute('aria-pressed', 'false');
  await mic(a).click();
  const muted = (p: Page) => p.locator('.rtc-audio audio').first();
  await expect(muted(a)).toHaveJSProperty('muted', false, { timeout: 30_000 });
  await expect(muted(b)).toHaveJSProperty('muted', true, { timeout: 30_000 });
  await room(b).getByRole('button', { name: 'เปิดเสียงคนอื่น' }).click();
  await expect(muted(b)).toHaveJSProperty('muted', false);
  await mic(b).click();
  const hold = room(b).getByRole('button', { name: 'กดค้างเพื่อพูด', exact: true });
  const enabled = () => b.evaluate(() => (window as unknown as W).__mics.at(-1)?.enabled);
  await expect(hold).toBeVisible({ timeout: 30_000 });
  expect(await enabled()).toBe(false);
  await hold.hover();
  await b.mouse.down();
  await expect(hold).toHaveAttribute('aria-pressed', 'true');
  await hearsMore(a);
  await b.mouse.up();
  await expect(hold).toHaveAttribute('aria-pressed', 'false');
  expect(await enabled()).toBe(false);
  await b.keyboard.down('Space');
  await expect(hold).toHaveAttribute('aria-pressed', 'true');
  await hearsMore(a);
  await b.keyboard.up('Space');
  await expect(hold).toHaveAttribute('aria-pressed', 'false');
  expect(await enabled()).toBe(false);
  await room(a).getByRole('button', { name: 'ในห้อง', exact: true }).click();
  await expect(muted(a)).toHaveJSProperty('muted', true);
  expect(errors).toEqual([]);
});

// Keep real fake-device audio flowing between peers and simulate only the route metadata.
// No phone, actual headset or real microphone is used by this hosted-browser check.
const ROUTES =
  RECORD_MICS +
  `(() => {
  const p = MediaDevices.prototype;
  const open = p.getUserMedia;
  window.headsetConnected = true;
  localStorage.setItem('tw-mic', JSON.stringify('wireless'));
  p.enumerateDevices = async function() {
    return (window.headsetConnected ? ['handset','wireless'] : ['handset'])
      .map(deviceId=>({kind:'audioinput',groupId:deviceId,label:deviceId,deviceId}));
  };
  p.getUserMedia = async function(constraints) {
    if (!constraints?.audio) return open.call(this,constraints);
    const id = constraints.audio.deviceId?.exact;
    if (id==='wireless' && !window.headsetConnected) throw new DOMException('disconnected','OverconstrainedError');
    const actual = await open.call(this,{...constraints,audio:{...constraints.audio,deviceId:undefined}});
    for (const track of actual.getAudioTracks()) {
      const settings=track.getSettings.bind(track);
      track.getSettings=()=>({...settings(),deviceId:id||'handset'});
    }
    return actual;
  };
})();`;

test('a simulated headset disappearing during a meeting switches to the handset without duplicating capture', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านทดสอบหูฟัง', ROUTES);
  await Promise.all([a, b].map((p) => joinMeeting(p)));
  await Promise.all([hearsMore(a), hearsMore(b)]);
  const captures = () =>
    a.evaluate(() =>
      (window as unknown as W).__mics.filter((t) => t.readyState === 'live').map((t) => t.getSettings().deviceId),
    );
  await expect.poll(captures).toEqual(['wireless']);
  const initial = await mics(a);
  await a.evaluate(() => {
    Object.assign(window, { headsetConnected: false });
    for (let i = 0; i < 3; i++) navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
    window.dispatchEvent(new Event('tw:active'));
    window.dispatchEvent(new Event('focus'));
  });
  await expect.poll(captures, { timeout: 25000 }).toEqual(['handset']);
  await Promise.all([hearsMore(a), hearsMore(b)]);
  expect(await mics(a)).toBe(initial + 1);
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

test('a muted user stays muted through simulated headset loss, reconnection and foreground events', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านทดสอบปิดไมค์', ROUTES);
  await Promise.all([micOn(a), micOn(b)]);
  await Promise.all([hearsMore(a), hearsMore(b)]);
  const mic = a.getByRole('button', { name: 'ไมค์', exact: true });
  await mic.click();
  await expect(mic).toHaveAttribute('aria-pressed', 'false');
  const before = await mics(a);
  for (const connected of [false, true]) {
    await a.evaluate((connected) => {
      Object.assign(window, { headsetConnected: connected });
      navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
      window.dispatchEvent(new Event('tw:active'));
      window.dispatchEvent(new Event('focus'));
    }, connected);
    await hearsMore(a);
    expect(await mics(a)).toBe(before);
    expect(
      await a.evaluate(() => (window as unknown as W).__mics.some((t) => t.readyState === 'live' && t.enabled)),
    ).toBe(false);
    await expect(mic).toHaveAttribute('aria-pressed', 'false');
  }
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});
