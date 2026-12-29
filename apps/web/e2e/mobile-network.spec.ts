import { type Browser, devices, expect, type Page, test } from '@playwright/test';
import { closePeople, onboard, person } from './helpers';

test.afterEach(closePeople);

/** Keep the office wing and the default spawn. */
async function pair(browser: Browser, errors: string[], narrow = false) {
  const webkit = browser.browserType().name() === 'webkit';
  const owner = await person(await browser.newContext(), errors, 'v2');
  const guest = await person(
    await browser.newContext({
      ...devices[webkit ? 'iPhone 15' : 'Pixel 7'],
      ...(narrow && { viewport: { width: 320, height: 568 } }),
      locale: 'th-TH',
      permissions: ['microphone', 'camera'],
    }),
    errors,
    'v2',
  );
  await owner.goto('/');
  await onboard(owner, 'ต้น');
  await owner.getByLabel('ชื่อบ้าน').fill('บ้านทดสอบมือถือ');
  await owner.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await owner.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(owner.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  const invite = await owner.evaluate(async () => {
    const id = location.pathname.split('/')[2];
    const result = await fetch(`/api/houses/${id}/invite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    return ((await result.json()) as { url: string }).url;
  });
  const join = async () => {
    await guest.goto(invite);
    await onboard(guest, 'แพรว');
    await expect(guest.locator('.onboard')).toBeHidden();
    // The phone drawer hides its connection label while closed. The owner's live roster confirms the join.
    await expect(guest.locator('.netb.live')).toHaveText('เชื่อมต่อแล้ว', { timeout: 25_000 });
    await expect(owner.locator('.side-head')).toContainText('ออนไลน์ 2 คน');
  };
  return { owner, guest, join };
}

const message = (p: Page, text: string) => p.locator('.chat ol').getByText(text, { exact: true });
const chat = (p: Page) => p.getByRole('button', { name: /^แชท/ });

async function sendFromPhone(guest: Page, text: string) {
  const form = guest.locator('.chat');
  const input = form.getByLabel('ข้อความ');
  await input.tap();
  await input.fill(text);
  const send = form.getByRole('button', { name: 'ส่ง', exact: true });
  await expect(send).toBeInViewport({ ratio: 0.95 });
  await send.tap();
  await expect(message(guest, text)).toBeInViewport();
}

test('small touch screen keeps the conversation and the draft across rotations', async ({ browser }) => {
  const errors: string[] = [];
  const { owner, guest, join } = await pair(browser, errors, true);
  await join();
  await chat(owner).click();
  await chat(guest).tap();
  await guest
    .locator('.chat')
    .getByRole('button', { name: /ห้องรวม/ })
    .tap();
  const input = guest.locator('.chat').getByLabel('ข้อความ');
  await input.fill('ร่างข้อความ');
  for (const [width, height, text] of [
    [568, 320, 'ทดสอบแนวนอน'],
    [320, 568, 'ทดสอบแนวตั้ง'],
  ] as const) {
    await guest.setViewportSize({ width, height });
    await expect(input).toHaveValue('ร่างข้อความ');
    await expect(input).toBeInViewport();
    await expect.poll(() => guest.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    await sendFromPhone(guest, text);
    await expect(message(owner, text)).toHaveCount(1);
    await input.fill('ร่างข้อความ');
  }
  await guest.getByRole('button', { name: 'กลับไปรายการแชท' }).tap();
  await guest.getByRole('button', { name: 'ปิดแชท' }).tap();
  await expect(guest.locator('.joy')).toBeInViewport();
  expect(errors).toEqual([]);
});

/** Count received audio only on the live link. A stale connected flag alone cannot pass this check. */
async function audioFlow(page: Page) {
  const received = () =>
    page.evaluate(async () => {
      const { __pcs } = window as unknown as { __pcs: RTCPeerConnection[] };
      const live = __pcs.filter((pc) => pc.connectionState === 'connected');
      if (live.length !== 1) return 0;
      const rx = live[0]!.getReceivers().find((r) => r.track.kind === 'audio');
      let bytes = 0;
      (await rx?.getStats())?.forEach((s) => {
        if (s.type === 'inbound-rtp') bytes += s.bytesReceived;
      });
      return bytes;
    });
  await expect.poll(received, { timeout: 30_000 }).toBeGreaterThan(0);
  const baseline = await received();
  await expect.poll(received, { timeout: 15_000 }).toBeGreaterThan(baseline);
}

test('delayed mobile signalling recovers chat and two-way audio after a failed reconnect', async ({ browser }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  const { owner, guest, join } = await pair(browser, errors);
  await guest.addInitScript(() => localStorage.setItem('tw-voicecheck', '1'));
  // Route only the guest house socket. WebRTC media still goes directly between the browsers.
  let down = false;
  let retries = 0;
  let drop: () => Promise<void>;
  await guest.routeWebSocket(/\/api\/houses\/[^/]+\/ws\?/, (client) => {
    if (down) {
      retries++;
      return client.close();
    }
    const server = client.connectToServer();
    let closed = false;
    client.onMessage((m) => setTimeout(() => !closed && server.send(m), 150));
    server.onMessage((m) => setTimeout(() => !closed && client.send(m), 150));
    drop = async () => {
      closed = true;
      await Promise.all([client.close(), server.close()]);
    };
  });
  const mic = (p: Page) => p.getByRole('button', { name: 'ไมค์', exact: true });
  await mic(owner).click();
  await expect(mic(owner)).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 });
  await join();
  await mic(guest).tap();
  await expect(mic(guest)).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 });
  await Promise.all([audioFlow(owner), audioFlow(guest)]);
  await expect(guest.locator('.voice-check')).toContainText('connected/');
  await expect(guest.locator('.voice-check')).toContainText(/rx=[1-9]\d*\+.*path=/);
  await chat(owner).click();
  down = true;
  await drop!();
  await expect(guest.locator('.connbar')).toContainText('กำลังเชื่อมต่อบ้าน');
  await expect(owner.locator('.side-head')).toContainText('ออนไลน์ 1 คน');
  const missed = 'ข้อความระหว่างหลุด';
  await owner.locator('.chat').getByLabel('ข้อความ').fill(missed);
  await owner.locator('.chat').getByRole('button', { name: 'ส่ง', exact: true }).click();
  await expect(message(owner, missed)).toHaveCount(1);
  await expect.poll(() => retries).toBeGreaterThan(0);
  down = false;
  await expect(guest.locator('.netb.live')).toHaveText('เชื่อมต่อแล้ว', { timeout: 25_000 });
  await expect(owner.locator('.side-head')).toContainText('ออนไลน์ 2 คน');
  await expect(owner.locator('.side .people').getByText('แพรว')).toHaveCount(1);
  await expect(mic(guest)).toHaveAttribute('aria-pressed', 'true');
  await Promise.all([audioFlow(owner), audioFlow(guest)]);
  await chat(guest).tap();
  await guest
    .locator('.chat')
    .getByRole('button', { name: /ห้องรวม/ })
    .tap();
  await expect(message(guest, missed)).toHaveCount(1);
  await sendFromPhone(guest, 'กลับมาแล้ว');
  await expect(message(owner, 'กลับมาแล้ว')).toHaveCount(1);
  expect(errors).toEqual([]);
});
