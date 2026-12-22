import { expect, type Page, test } from '@playwright/test';
import { closePeople, gamesTab, onboard, person } from './helpers';

test.afterEach(closePeople);

test('two friends meet in a house: invite, presence, chat, board, schedule, voice, a round of pok deng, league and moderation', async ({
  browser,
}) => {
  const errors: string[] = [];
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const a = await person(ctxA, errors);
  const b = await person(ctxB, errors);

  // A signs up and creates a house
  await a.goto('/');
  await onboard(a, 'ต้น');
  await expect(a.getByRole('heading', { name: 'สร้างบ้านใหม่' })).toBeVisible();
  await a.getByLabel('ชื่อบ้าน').fill('บ้านก๊วนทดสอบ');
  await a.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(a).toHaveURL(/\/h\/[a-z0-9]{10}$/);
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await expect(a.getByText('เจ้าของบ้าน', { exact: true })).toBeVisible();

  // A creates an invite link; B opens it, picks a name and lands in the house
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
  await expect(b.getByText('มีคนชวนคุณเข้าบ้าน')).toBeVisible();
  await onboard(b, 'แพรว');
  await expect(b.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await expect(b).toHaveURL(/\/h\/[a-z0-9]{10}$/); // the invite token is removed from the address bar

  // presence both ways
  await expect(a.locator('.side .people').getByText('แพรว')).toBeVisible();
  await expect(b.locator('.side .people').getByText('ต้น')).toBeVisible();

  // chat
  await b.getByRole('button', { name: 'แชท' }).click();
  await b.getByLabel('ข้อความ').fill('ตั้งวงกันคืนนี้');
  await b.getByRole('button', { name: 'ส่ง' }).click();
  await a.getByRole('button', { name: /แชท/ }).click();
  await expect(a.locator('.chat ol').getByText('ตั้งวงกันคืนนี้')).toBeVisible();
  await a.getByRole('button', { name: 'ปิดแชท' }).click();
  await b.getByRole('button', { name: 'ปิดแชท' }).click();

  // bulletin board
  await a.getByRole('button', { name: 'บอร์ด' }).click();
  await a.getByPlaceholder('เขียนโน้ตแปะบอร์ด').fill('ใครยืมพัดลมไป');
  await a.getByRole('button', { name: 'แปะโน้ต' }).click();
  await a.keyboard.press('Escape');
  await b.getByRole('button', { name: 'บอร์ด' }).click();
  await expect(b.locator('.note').getByText('ใครยืมพัดลมไป')).toBeVisible();
  await b.keyboard.press('Escape');

  // schedule: A creates, B sees it in the sidebar and RSVPs
  await a.getByRole('button', { name: 'นัดวง' }).click();
  await a.getByPlaceholder('เช่น ใครแพ้ล้างจาน').fill('คืนวันศุกร์');
  await a.getByRole('button', { name: 'สร้างนัด' }).click();
  await a.keyboard.press('Escape');
  await expect(b.locator('.nextev')).toContainText('นัดป๊อกเด้ง');
  await b.locator('.nextev').click();
  await b.getByRole('button', { name: /^มา \d/ }).click();
  await expect(b.locator('.who-comes')).toContainText('ต้น');
  await b.keyboard.press('Escape');

  // voice: both open the microphone while standing next to each other → a WebRTC connection is established
  await a.getByRole('button', { name: 'ไมค์', exact: true }).click();
  await b.getByRole('button', { name: 'ไมค์', exact: true }).click();
  const connected = (p: Page) =>
    p.waitForFunction(
      () =>
        (window as unknown as { __pcs: RTCPeerConnection[] }).__pcs.some((pc) => pc.connectionState === 'connected'),
      null,
      {
        timeout: 20_000,
      },
    );
  await Promise.all([connected(a), connected(b)]);
  const audio = await b.evaluate(() =>
    (window as unknown as { __pcs: RTCPeerConnection[] }).__pcs.some((pc) =>
      pc.getReceivers().some((r) => r.track.kind === 'audio'),
    ),
  );
  expect(audio).toBe(true);
  // Chrome's fake microphone plays a tone (WebKit's is silent), so B sees A talking: a green ring and "กำลังพูด"
  if (test.info().project.name === 'chrome')
    await expect(b.locator('.person.talking', { hasText: 'ต้น' })).toContainText('กำลังพูด', { timeout: 20_000 });

  // a round of pok deng: B sits as dealer with a bot, plays to the end
  await b.getByRole('button', { name: 'ตั้งวง', exact: true }).click();
  await b
    .getByRole('dialog', { name: 'เกม' })
    .getByRole('button', { name: /^เล่นป๊อกเด้ง/ })
    .click();
  await b.getByRole('button', { name: /นั่งลงเล่น/ }).click();
  // Until the server confirms the seat, the same add-bot button only explains how to sit down.
  await expect(b.locator('.seat.me')).toBeVisible();
  await b.getByRole('button', { name: 'เติมบอท' }).first().click();
  await b.getByRole('button', { name: 'เซียน' }).click();
  await expect(b.locator('.seat .role.bot')).toBeVisible();
  await b.getByRole('button', { name: 'เริ่มแจกไพ่' }).click();
  const next = b.getByRole('button', { name: 'แจกตาต่อไป' });
  for (let i = 0; i < 40 && !(await next.isVisible()); i++) {
    const stand = b.getByRole('button', { name: 'ไม่จั่ว' });
    if (await stand.isVisible()) await stand.click();
    await b.waitForTimeout(500);
  }
  await expect(next).toBeVisible();
  await expect(b.locator('#tlog li').first()).toBeVisible();
  // the deck proof verifies in the browser
  await b.getByRole('button', { name: 'ตรวจความยุติธรรมของสำรับ' }).click();
  await expect(b.getByText('✓ ลำดับไพ่ตรงกับค่าล็อก')).toBeVisible();
  await b.keyboard.press('Escape');
  // A sees the table summary in the house
  const gallery = await gamesTab(a);
  await expect(gallery.locator('article.wong', { hasText: 'วงป๊อกเด้ง' })).toContainText('แพรว');
  await a.keyboard.press('Escape');
  await expect(gallery).toBeHidden();
  await b.getByRole('button', { name: 'ลุกจากวง' }).click();

  // league and the daily salary
  await b.getByRole('button', { name: 'ลีก' }).click();
  await expect(b.locator('.ltable')).toContainText('ต้น');
  await b.getByRole('tab', { name: 'ชิปของฉัน' }).click();
  await b.getByRole('button', { name: 'รับเงินเดือนวันนี้ 200 ชิป' }).click();
  await expect(b.getByRole('button', { name: 'รับเงินเดือนวันนี้แล้ว' })).toBeVisible();
  await b.keyboard.press('Escape');

  // moderation: the owner removes B, who is disconnected right away
  await a.getByRole('button', { name: 'สมาชิก', exact: true }).click();
  const row = a.locator('.members li', { hasText: 'แพรว' });
  await row.getByRole('button', { name: 'จัดการสมาชิก แพรว' }).click();
  await expect(row.getByText(/รวมถึงเวลาที่อนุมัติแล้ว/)).toBeVisible();
  await row.getByRole('button', { name: 'เชิญออก' }).click();
  await row.getByRole('button', { name: 'ยืนยัน' }).click();
  await expect(b.getByText('คุณถูกเชิญออกจากบ้านนี้แล้ว')).toBeVisible();

  expect(errors).toEqual([]);
  await ctxA.close();
  await ctxB.close();
});

test('the app is installable and secure by default', async ({ page, request }) => {
  const res = await request.get('/');
  expect(res.headers()['content-security-policy']).toContain("script-src 'self'");
  expect(res.headers()['x-frame-options']).toBe('DENY');
  await page.goto('/');
  const manifest = await page.evaluate(async () => {
    const href = document.querySelector('link[rel=manifest]')?.getAttribute('href');
    return href ? ((await (await fetch(href)).json()) as { display: string }) : null;
  });
  expect(manifest?.display).toBe('standalone');
  await expect
    .poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())), { timeout: 15_000 })
    .toBe(true);
  // the API refuses cross-site writes
  const evil = await request.post('/api/me', {
    headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
    data: { name: 'x' },
  });
  expect(evil.status()).toBe(403);
});
