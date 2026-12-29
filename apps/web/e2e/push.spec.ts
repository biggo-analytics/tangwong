import { createDecipheriv, createECDH, createHmac, createPublicKey, randomBytes, verify } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { closePeople, onboard, person, twoInHouse } from './helpers';

test.afterEach(closePeople);

// a 1x1 picture made in code, so no image file is committed
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/*
 * Web Push (ADR 0019). A browser's push service cannot run in a test, so the page gets a stand-in: its subscription
 * points at the test server's fake push box (/api/e2e/push/:box, only with E2E_FAKE_PUSH) and carries keys this test
 * made. The house really encrypts and signs each push; the test decrypts it with its private key and checks the VAPID
 * signature, as a push service and the browser would. Permission and the subscription survive a reload, like a browser.
 */
const FAKE_PUSH = `(() => {
  const saved = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const keep = (k, v) => v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v));
  class FakeNotification {
    static get permission() { return saved('e2e-perm') || 'default'; }
    static async requestPermission() { keep('e2e-perm', 'granted'); return 'granted'; }
  }
  window.Notification = FakeNotification;
  window.PushManager = window.PushManager || function PushManager() {};
  const b64 = (u8) => btoa(String.fromCharCode(...u8)).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
  const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const asSub = (s) => s && {
    endpoint: s.endpoint,
    options: { applicationServerKey: unb64(s.key).buffer },
    toJSON: () => ({ endpoint: s.endpoint, expirationTime: null, keys: { p256dh: s.p256dh, auth: s.auth } }),
    unsubscribe: async () => { keep('e2e-sub', null); return true; },
  };
  const pushManager = {
    getSubscription: async () => asSub(saved('e2e-sub')),
    subscribe: async (opts) => {
      const p = saved('e2e-push');
      if (!p) throw new DOMException('no push service', 'AbortError');
      const s = { ...p, endpoint: location.origin + '/api/e2e/push/' + p.box, key: b64(new Uint8Array(opts.applicationServerKey)) };
      keep('e2e-sub', s);
      return asSub(s);
    },
  };
  const reg = { pushManager };
  if ('serviceWorker' in navigator)
    Object.defineProperty(navigator.serviceWorker, 'ready', { get: () => Promise.resolve(reg) });
  else Object.defineProperty(Navigator.prototype, 'serviceWorker', { get: () => ({ ready: Promise.resolve(reg), register: async () => reg }) });
})();`;

const b64url = (b: Buffer) => b.toString('base64url');

/** A browser's side of a subscription: its ECDH key pair and auth secret (RFC 8291). */
function browserKeys(box: string) {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const auth = randomBytes(16);
  return { box, ecdh, auth, json: { box, p256dh: b64url(ecdh.getPublicKey()), auth: b64url(auth) } };
}
type Keys = ReturnType<typeof browserKeys>;

const hmac = (key: Buffer, ...data: Buffer[]) => createHmac('sha256', key).update(Buffer.concat(data)).digest();

/** Undo RFC 8291 aes128gcm the way the browser does. */
function decrypt(body: Buffer, k: Keys) {
  const salt = body.subarray(0, 16);
  const idlen = body[20]!;
  const asPublic = body.subarray(21, 21 + idlen);
  const secret = k.ecdh.computeSecret(asPublic);
  const info = Buffer.concat([Buffer.from('WebPush: info\0'), k.ecdh.getPublicKey(), asPublic, Buffer.of(1)]);
  const ikm = hmac(hmac(k.auth, secret), info);
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0'), Buffer.of(1)).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0'), Buffer.of(1)).subarray(0, 12);
  const sealed = body.subarray(21 + idlen);
  const d = createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(sealed.subarray(-16));
  const plain = Buffer.concat([d.update(sealed.subarray(0, -16)), d.final()]);
  return JSON.parse(plain.subarray(0, plain.lastIndexOf(2)).toString('utf8'));
}

interface Pushed {
  headers: Record<string, string>;
  body: string;
}
const pushesTo = async (page: Page, box: string): Promise<Pushed[]> =>
  ((await (await page.request.get(`/api/e2e/push/${box}`)).json()) as { pushes: Pushed[] }).pushes;

/** Check the VAPID header (RFC 8292) against the server key and the push service's origin. */
function checkVapid(p: Pushed, serverKey: string, origin: string) {
  const m = /^vapid t=([^,]+), k=(.+)$/.exec(p.headers.authorization!);
  expect(m).not.toBeNull();
  const [, jwt, k] = m!;
  expect(k).toBe(serverKey);
  const [head, claims, sig] = jwt!.split('.') as [string, string, string];
  expect(JSON.parse(Buffer.from(head, 'base64url').toString())).toEqual({ typ: 'JWT', alg: 'ES256' });
  const c = JSON.parse(Buffer.from(claims, 'base64url').toString());
  expect(c.aud).toBe(origin);
  expect(c.exp * 1000).toBeGreaterThan(Date.now());
  expect(c.exp * 1000).toBeLessThanOrEqual(Date.now() + 24 * 3600_000);
  const raw = Buffer.from(k!, 'base64url');
  const key = createPublicKey({
    key: { kty: 'EC', crv: 'P-256', x: b64url(raw.subarray(1, 33)), y: b64url(raw.subarray(33)) },
    format: 'jwk',
  });
  expect(
    verify(
      'sha256',
      Buffer.from(`${head}.${claims}`),
      { key, dsaEncoding: 'ieee-p1363' },
      Buffer.from(sig, 'base64url'),
    ),
  ).toBe(true);
  expect(p.headers['content-encoding']).toBe('aes128gcm');
}

async function openPushSettings(page: Page) {
  await page.getByRole('button', { name: 'แจ้งเตือน', exact: true }).click();
  const pop = page.locator('.bellpop');
  await expect(pop.getByRole('button', { name: 'อ่านทั้งหมด' })).toBeVisible();
  await pop.getByRole('button', { name: 'ตั้งค่าแจ้งเตือน', exact: true }).click();
  await expect(pop.getByRole('button', { name: 'กลับไปรายการแจ้งเตือน' })).toBeVisible();
  return pop;
}

test('turning on notifications: a test push, then a private message only while away, then off', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านแจ้งเตือน', FAKE_PUSH);
  const house = new URL(b.url()).pathname.split('/')[2]!;
  const origin = new URL(b.url()).origin;
  const keys = browserKeys(`b${Date.now().toString(36)}`);
  await b.evaluate((k) => localStorage.setItem('e2e-push', JSON.stringify(k)), keys.json);
  const info = (await (await b.request.get(`/api/houses/${house}/push`)).json()) as { on: boolean; key: string };
  expect(info.on).toBe(true);

  // B turns it on from the bell
  const pop = await openPushSettings(b);
  await expect(pop.getByText('เด้งขึ้นแม้ไม่ได้เปิดบ้าน · บ้านนี้เท่านั้น')).toBeVisible();
  await pop.getByLabel('แจ้งเตือนบนเครื่องนี้').check();
  await expect(b.getByText('เปิดแจ้งเตือนในเครื่องนี้แล้ว')).toBeVisible();
  // the browser subscribed with the server's key
  const sub = await b.evaluate(() => JSON.parse(localStorage.getItem('e2e-sub') ?? 'null'));
  expect(sub.key).toBe(info.key);

  // "ส่งทดสอบ": the house sends an encrypted, signed push to this browser's push service
  await pop.getByRole('button', { name: 'ส่งทดสอบ' }).click();
  await expect(b.getByText('ส่งแล้ว ดูแจ้งเตือนของเครื่องนี้')).toBeVisible();
  let pushes = await pushesTo(b, keys.box);
  expect(pushes).toHaveLength(1);
  checkVapid(pushes[0]!, info.key, origin);
  expect(decrypt(Buffer.from(pushes[0]!.body, 'base64'), keys)).toMatchObject({
    v: 1,
    title: 'บ้านแจ้งเตือน',
    tag: `${house}:test`,
    url: `/h/${house}`,
  });

  // A writes to B while B is in the house: B sees it there, no push
  await a.getByRole('button', { name: /^แชท/ }).click();
  const chatA = a.locator('.chat');
  await chatA.getByRole('button', { name: 'คุยส่วนตัวกับคนใหม่' }).click();
  await chatA.getByLabel('ค้นหาชื่อเพื่อน').fill('แพรว');
  await chatA.getByRole('button', { name: /แพรว/ }).click();
  await chatA.getByLabel('ข้อความ').fill('อยู่ไหม');
  await chatA.getByRole('button', { name: 'ส่ง' }).click();
  await expect(chatA.locator('ol').getByText('อยู่ไหม')).toBeVisible();

  // B closes the house; A writes again: now it is pushed, with a short preview
  await b.goto('/');
  await expect(a.getByText('ออนไลน์ 1 คน')).toBeVisible();
  await chatA.getByLabel('ข้อความ').fill('ประชุมเลื่อนเป็นบ่ายสองนะ');
  await chatA.getByRole('button', { name: 'ส่ง' }).click();
  await expect.poll(async () => (await pushesTo(a, keys.box)).length).toBe(2);
  pushes = await pushesTo(a, keys.box);
  checkVapid(pushes[1]!, info.key, origin);
  const dm = decrypt(Buffer.from(pushes[1]!.body, 'base64'), keys);
  expect(dm).toMatchObject({ title: 'บ้านแจ้งเตือน', body: 'ต้น ส่งข้อความส่วนตัว: ประชุมเลื่อนเป็นบ่ายสองนะ', url: `/h/${house}` });
  expect(dm.tag).toMatch(new RegExp(`^${house}:d:`));
  expect(pushes[1]!.headers.topic).toMatch(/^[A-Za-z0-9_-]{32}$/);
  // a second message within a few minutes is counted, not pushed again
  await chatA.getByLabel('ข้อความ').fill('อย่าลืมนะ');
  await chatA.getByRole('button', { name: 'ส่ง' }).click();
  await expect(chatA.locator('ol').getByText('อย่าลืมนะ')).toBeVisible();
  await a.waitForTimeout(800);
  expect(await pushesTo(a, keys.box)).toHaveLength(2);

  // B comes back and turns it off; away again, nothing more arrives
  await b.goto(`/h/${house}`);
  await expect(b.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await openPushSettings(b);
  await expect(pop.getByLabel('แจ้งเตือนบนเครื่องนี้')).toBeChecked();
  await pop.getByLabel('แจ้งเตือนบนเครื่องนี้').uncheck();
  await expect(b.getByText('ปิดแจ้งเตือนในเครื่องนี้แล้ว')).toBeVisible();
  await expect(pop.getByRole('button', { name: 'ส่งทดสอบ' })).toHaveCount(0);
  await b.goto('/');
  await expect(a.getByText('ออนไลน์ 1 คน')).toBeVisible();
  await chatA.getByLabel('ข้อความ').fill('ยังได้รับไหม');
  await chatA.getByRole('button', { name: 'ส่ง' }).click();
  await expect(chatA.locator('ol').getByText('ยังได้รับไหม')).toBeVisible();
  await a.waitForTimeout(800);
  expect(await pushesTo(a, keys.box)).toHaveLength(2);
  expect(errors).toEqual([]);
});

test('a house left open behind another tab shows a system notification for a private message', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านแจ้งเตือน', FAKE_PUSH);
  const house = new URL(b.url()).pathname.split('/')[2]!;
  // B has notifications on for this house; its page goes behind another one while the socket stays open
  await b.evaluate(async (id) => {
    localStorage.setItem('tw-push', JSON.stringify([id]));
    localStorage.setItem('e2e-perm', JSON.stringify('granted'));
    const shown: unknown[] = [];
    // the stand-in registration of FAKE_PUSH
    Object.assign(await navigator.serviceWorker.ready, {
      showNotification: async (title: string, options: unknown) => void shown.push({ title, options }),
    });
    Object.assign(window, { __shown: shown });
    Object.defineProperty(document, 'visibilityState', { get: () => 'hidden' });
  }, house);

  await a.getByRole('button', { name: /^แชท/ }).click();
  const chatA = a.locator('.chat');
  await chatA.getByRole('button', { name: 'คุยส่วนตัวกับคนใหม่' }).click();
  await chatA.getByLabel('ค้นหาชื่อเพื่อน').fill('แพรว');
  await chatA.getByRole('button', { name: /แพรว/ }).click();
  await chatA.getByLabel('ข้อความ').fill('อยู่ไหม');
  await chatA.getByRole('button', { name: 'ส่ง' }).click();

  await expect
    .poll(() => b.evaluate(() => (window as unknown as { __shown: unknown[] }).__shown))
    .toMatchObject([
      {
        title: 'บ้านแจ้งเตือน',
        options: { body: 'ต้น ส่งข้อความส่วนตัว: อยู่ไหม', data: { url: `/h/${house}` } },
      },
    ]);
  expect(errors).toEqual([]);
});

test('a picture sent while the chat is open on a page nobody is looking at is announced in words, and alerts again', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านแจ้งรูป', FAKE_PUSH);
  const house = new URL(b.url()).pathname.split('/')[2]!;
  await b.evaluate(async (id) => {
    localStorage.setItem('tw-push', JSON.stringify([id]));
    localStorage.setItem('e2e-perm', JSON.stringify('granted'));
    const shown: unknown[] = [];
    Object.assign(await navigator.serviceWorker.ready, {
      showNotification: async (title: string, options: unknown) => void shown.push({ title, options }),
    });
    Object.assign(window, { __shown: shown });
    // another window has the keyboard: the page is still "visible", but not looked at
    document.hasFocus = () => false;
  }, house);
  // B has the house chat open on the whole-house room
  await b.getByRole('button', { name: /^แชท/ }).click();
  await a.getByRole('button', { name: /^แชท/ }).click();
  const chatA = a.locator('.chat');
  // a picture with no words
  await chatA.locator('input[type=file]').setInputFiles([{ name: 'ภาพลับ.png', mimeType: 'image/png', buffer: PNG }]);
  await chatA.getByRole('button', { name: 'ส่ง' }).click();
  const shown = () => b.evaluate(() => (window as unknown as { __shown: { options: { body: string } }[] }).__shown);
  await expect.poll(shown).toHaveLength(1);
  expect((await shown())[0]!.options).toMatchObject({ body: 'ห้อง ทั้งบ้าน · ต้น: ส่งรูป', renotify: true });
  // the file name is not in the notice
  expect(JSON.stringify(await shown())).not.toContain('ภาพลับ');
  expect(errors).toEqual([]);
});

test('says in Thai why a browser cannot be notified', async ({ browser }) => {
  const errors: string[] = [];
  const open = async (init: string, houseName: string) => {
    const ctx = await browser.newContext();
    await ctx.addInitScript(init);
    const p = await person(ctx, errors);
    await p.goto('/');
    await onboard(p, 'ต้น');
    await p.getByLabel('ชื่อบ้าน').fill(houseName);
    await p.getByRole('button', { name: 'ต่อไป', exact: true }).click();
    await p.getByRole('button', { name: 'สร้างบ้าน' }).click();
    await expect(p.getByText('เชื่อมต่อแล้ว')).toBeVisible();
    return openPushSettings(p);
  };
  // an iPad in Safari (iPadOS says it is a Mac with a touch screen), not opened from the home screen
  const ipad = await open(
    `Object.defineProperty(Navigator.prototype, 'platform', { get: () => 'MacIntel' });
     Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => 5 });`,
    'บ้านไอแพด',
  );
  await expect(ipad.getByText(/ต้องเพิ่มตั้งวงลงหน้าจอโฮมก่อน/)).toBeVisible();
  await expect(ipad.getByLabel('แจ้งเตือนบนเครื่องนี้')).toHaveCount(0);
  // the groups are still all there, switched off, so nobody wonders where they went
  for (const group of ['ข้อความถึงฉัน', 'ห้องแชทและบอร์ด', 'นัดและกิจกรรม']) await expect(ipad.getByText(group)).toBeVisible();
  await expect(ipad.getByLabel('ข้อความส่วนตัว', { exact: true })).toBeDisabled();
  // a browser without a push service (Firefox in a private window)
  const none = await open('delete window.PushManager;', 'บ้านส่วนตัว');
  await expect(none.getByText(/เบราว์เซอร์นี้รับแจ้งเตือนไม่ได้/)).toBeVisible();
  expect(errors).toEqual([]);
});

test('in Brave, with Google push messaging off, says how to switch it on once and keeps tab notices working', async ({
  browser,
}) => {
  const errors: string[] = [];
  const ctx = await browser.newContext();
  // Brave: the push service is off, so subscribing fails (FAKE_PUSH has no box, which makes it throw)
  await ctx.addInitScript(
    `${FAKE_PUSH}; Object.defineProperty(navigator, 'brave', { value: { isBrave: async () => true } });`,
  );
  const p = await person(ctx, errors);
  await p.goto('/');
  await onboard(p, 'ต้น');
  await p.getByLabel('ชื่อบ้าน').fill('บ้านเบรฟ');
  await p.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await p.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(p.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  const pop = await openPushSettings(p);
  // the way out is written before anything is tried
  await expect(pop.getByText(/Use Google services for push messaging/)).toBeVisible();
  for (const group of ['ข้อความถึงฉัน', 'ห้องแชทและบอร์ด', 'นัดและกิจกรรม']) await expect(pop.getByText(group)).toBeVisible();
  await pop.getByLabel('แจ้งเตือนบนเครื่องนี้').check();
  // one toast, not a pile
  await expect(p.locator('#toasts').getByText(/Brave ปิดบริการแจ้งเตือนไว้/)).toHaveCount(1);
  // the page's own notices are on, and the choices can be changed
  await expect(pop.getByLabel('แจ้งเตือนบนเครื่องนี้')).toBeChecked();
  await expect(pop.getByLabel('ข้อความส่วนตัว', { exact: true })).toBeEnabled();
  expect(errors).toEqual([]);
});

test('a push reaches the built service worker, which shows it with its tag', async ({ browser }) => {
  test.skip(
    test.info().project.name !== 'chrome',
    'pushes are delivered to the service worker through Chrome DevTools',
  );
  const errors: string[] = [];
  const ctx = await browser.newContext();
  const p = await person(ctx, errors);
  await p.goto('/');
  const origin = new URL(p.url()).origin;
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
  // headless Chrome has no notification centre to ask, so the worker's showNotification is recorded instead
  await sw.evaluate(() => {
    const s = self as unknown as {
      shown: object[];
      registration: { showNotification: (title: string, o: NotificationOptions) => Promise<void> };
    };
    s.shown = [];
    s.registration.showNotification = async (title, o) => {
      s.shown.push({ title, body: o.body, tag: o.tag, url: (o.data as { url: string }).url });
    };
  });
  const cdp = await ctx.newCDPSession(p);
  const registration = new Promise<string>((resolve) =>
    cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => {
      const r = e.registrations.find((x) => !x.isDeleted && x.scopeURL.startsWith(origin));
      if (r) resolve(r.registrationId);
    }),
  );
  await cdp.send('ServiceWorker.enable');
  const registrationId = await registration;
  const push = (msg: object) =>
    cdp.send('ServiceWorker.deliverPushMessage', { origin, registrationId, data: JSON.stringify(msg) });
  const shown = () => sw.evaluate(() => (self as unknown as { shown: object[] }).shown);
  const one = { v: 1, title: 'บ้านแจ้งเตือน', body: 'ต้น ส่งข้อความส่วนตัว: หนึ่ง', tag: 'h1:d:u1', url: '/h/abcdefghij' };
  await push(one);
  await expect.poll(shown).toEqual([{ title: one.title, body: one.body, tag: one.tag, url: one.url }]);
  // a link that would leave the site opens the front page instead
  await push({ ...one, body: 'สอง', url: '/\\evil.example' });
  await expect.poll(async () => (await shown()).length).toBe(2);
  expect((await shown())[1]).toEqual({ title: one.title, body: 'สอง', tag: one.tag, url: '/' });
  expect(errors).toEqual([]);
});
