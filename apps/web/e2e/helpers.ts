import { type Browser, type BrowserContext, expect, type Page } from '@playwright/test';

// Record every RTCPeerConnection so the test can check that voice/video really connected.
const TRACK_PCS = `(() => {
  const Orig = window.RTCPeerConnection;
  window.__pcs = [];
  window.RTCPeerConnection = function (...args) { const pc = new Orig(...args); window.__pcs.push(pc); return pc; };
  window.RTCPeerConnection.prototype = Orig.prototype;
})();`;

const open = new Set<BrowserContext>();

/** Close every person's browser after a test, so idle pages (WebRTC, the map's render loop) never pile up. */
export async function closePeople() {
  await Promise.all([...open].map((c) => c.close().catch(() => {})));
  open.clear();
}

export async function person(ctx: BrowserContext, errors: string[]): Promise<Page> {
  open.add(ctx);
  await ctx.addInitScript(TRACK_PCS);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/fonts\.g|Failed to load resource/.test(m.text())) errors.push(m.text());
  });
  return page;
}

export async function onboard(page: Page, name: string) {
  await page.getByLabel('ชื่อที่เพื่อนเรียก').fill(name);
  await page.getByRole('button', { name: /^เข้าบ้าน$/ }).click();
}

/** Two people in one fresh house: A owns it, B joined through an invite link. */
export async function twoInHouse(browser: Browser, errors: string[], houseName = 'บ้านก๊วนทดสอบ') {
  const a = await person(await browser.newContext(), errors);
  const b = await person(await browser.newContext(), errors);
  await a.goto('/');
  await onboard(a, 'ต้น');
  await a.getByLabel('ชื่อบ้าน').fill(houseName);
  await a.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  const invite = await a.evaluate(async () => {
    const id = location.pathname.split('/')[2];
    const r = await fetch(`/api/houses/${id}/invite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    return ((await r.json()) as { url: string }).url;
  });
  await b.goto(invite);
  await onboard(b, 'แพรว');
  await expect(b.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  return { a, b };
}
