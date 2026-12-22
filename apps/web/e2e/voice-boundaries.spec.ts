import { expect, type Page, test } from '@playwright/test';
import type { Mesh } from '../src/lib/rtc';
import { closePeople, lineUp, me, onboard, person, twoInHouse } from './helpers';

test.afterEach(closePeople);
test.use({ trace: 'off' });
test.setTimeout(120_000);

const diagnostics = "localStorage.setItem('tw-voicecheck', '1')";
const rows = (page: Page) => page.evaluate(() => (window as unknown as { __voiceCheck: Mesh['check'] }).__voiceCheck());

async function sid(page: Page) {
  const box = page.locator('.voice-check');
  await expect(box).toContainText(/sid=[1-9]\d*/);
  return Number((await box.textContent())!.match(/sid=(\d+)/)![1]);
}

async function speak(page: Page) {
  const mic = page.getByRole('toolbar', { name: 'แถบควบคุม' }).getByRole('button', { name: 'ไมค์', exact: true });
  await mic.click();
  await expect(mic).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 });
}

async function circle(page: Page, name: string) {
  await page.getByRole('button', { name: 'ตั้งค่าเสียง', exact: true }).first().click();
  await page.getByRole('button', { name, exact: true }).click();
  await page.keyboard.press('Escape');
}

/** The exact active links must be bidirectional, playing and receiving fresh RTP audio, not just marked as nearby. */
async function hears(page: Page, ...peers: number[]) {
  const previous = new Map((await rows(page)).map((row) => [row.sid, row.energy]));
  await expect
    .poll(
      async () => {
        const links = await rows(page);
        return links
          .map((row) =>
            row.state === 'connected' &&
            !row.muted &&
            !row.paused &&
            row.volume > 0 &&
            row.sending === 'live' &&
            row.bytes > 0 &&
            row.energy > (previous.get(row.sid) ?? 0)
              ? row.sid
              : -1,
          )
          .sort((a, b) => a - b);
      },
      { timeout: 30_000 },
    )
    .toEqual(peers.sort((a, b) => a - b));
}

test('three at equal distance agree on a single two-person link and restore the others on normal range', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านวงเสียงสามคน', diagnostics);
  const invite = await a.evaluate(async () => {
    const response = await fetch(`/api/houses/${location.pathname.split('/')[2]}/invite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    return ((await response.json()) as { url: string }).url;
  });
  const c = await person(await browser.newContext(), errors);
  await c.addInitScript(diagnostics);
  await c.goto(invite);
  await onboard(c, 'มะลิ');
  await expect(c.getByText('เชื่อมต่อแล้ว')).toBeVisible({ timeout: 30_000 });
  const start = await me(a.locator('#wc'));
  expect(await me(b.locator('#wc'))).toEqual(start);
  expect(await me(c.locator('#wc'))).toEqual(start);
  await Promise.all([a, b, c].map(speak));
  const [owner, first, second] = await Promise.all([sid(a), sid(b), sid(c)]);
  const all = () => Promise.all([hears(a, first, second), hears(b, owner, second), hears(c, owner, first)]);
  await all();
  await circle(a, 'สองคน');
  const [chosen, other] = first < second ? [b, c] : [c, b];
  const lower = Math.min(first, second);
  const higher = Math.max(first, second);
  // The third person and the owner must both release the old link. Silencing an audio element alone still sends speech.
  await Promise.all([hears(a, lower), hears(chosen, owner, higher), hears(other, lower)]);
  await circle(a, 'กลาง');
  await all();
  expect(errors).toEqual([]);
});

test('proximity audio returns in both directions while the listener has no animation frames', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเสียงแท็บซ่อน', diagnostics);
  await circle(a, 'เล็ก');
  await Promise.all([speak(a), speak(b)]);
  const [owner, guest] = await Promise.all([sid(a), sid(b)]);
  const both = () => Promise.all([hears(a, guest), hears(b, owner)]);
  await both();
  const walk = a.locator('#wc');
  const [x] = await me(b.locator('#wc'));
  await lineUp(a, walk, x + 85, x + 97);
  await expect(walk).toHaveAttribute('data-hearing', '');
  await expect(b.locator('#wc')).toHaveAttribute('data-hearing', '');
  await Promise.all([hears(a), hears(b)]);
  await b.evaluate(() => {
    const raf = window.requestAnimationFrame.bind(window);
    const pending: FrameRequestCallback[] = [];
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    window.requestAnimationFrame = (callback) => pending.push(callback);
    Object.assign(window, {
      wakeFrames: () => {
        Reflect.deleteProperty(document, 'hidden');
        Reflect.deleteProperty(document, 'visibilityState');
        window.requestAnimationFrame = raf;
        for (const callback of pending) raf(callback);
        document.dispatchEvent(new Event('visibilitychange'));
      },
    });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await lineUp(a, walk, x + 12, x + 25);
  await both();
  await b.evaluate(() => (window as unknown as { wakeFrames(): void }).wakeFrames());
  await both();
  expect(errors).toEqual([]);
});

if (process.env.TW_LOCAL_MONITOR === '1')
  test('reports missing audio even when the expected microphone never connects', async ({ browser }) => {
    const errors: string[] = [];
    // Keep state and movement intact but lose the RTC signalling in both directions.
    const loseOffers = `(() => {
      const send = WebSocket.prototype.send;
      WebSocket.prototype.send = function (data) {
        if (typeof data === 'string' && data.startsWith('{') && JSON.parse(data).t === 'rtc') return;
        return send.call(this, data);
      };
    })()`;
    const { a, b } = await twoInHouse(browser, errors, 'บ้านทดสอบสายที่หาย', loseOffers);
    const sampled = b.waitForResponse(
      (r) => r.url().endsWith('/api/quality') && r.request().postDataJSON().kind === 'coverage',
      { timeout: 30000 },
    );
    await speak(a);
    const result = await sampled;
    expect(result.status()).toBe(204);
    const payload = result.request().postDataJSON();
    expect(payload).toEqual({ kind: 'coverage', expected: 1, missing: 1, missingMs: expect.any(Number) });
    expect(payload.missingMs).toBeGreaterThanOrEqual(5000);
    await expect(b.getByText('ยังเชื่อมต่อเสียงกับอีก 1 คนไม่สำเร็จ')).toBeVisible({ timeout: 15000 });
    expect(errors).toEqual([]);
  });
