import { devices, expect, type Page, test } from '@playwright/test';
import { closePeople, joinMeeting, onboard, person, skipScreenShareOnLinuxWebkit, twoInHouse } from './helpers';

test.afterEach(closePeople);

const view = (p: Page) => p.getByRole('combobox', { name: 'มุมมองบ้าน' });
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const simple = (p: Page) => view(p).selectOption('simple');

async function expectVideo(p: Page, selector: string) {
  await expect
    .poll(() => p.locator(selector).evaluateAll((videos: HTMLVideoElement[]) => videos.some((v) => v.videoWidth > 0)), {
      timeout: 25_000,
    })
    .toBe(true);
}

test('phone: enter a new house in simple view, rotate, join rooms muted and return to the map', async ({ browser }) => {
  const errors: string[] = [];
  const device = browser.browserType().name() === 'webkit' ? 'iPhone 15' : 'Pixel 7';
  const ctx = await browser.newContext({ ...devices[device], locale: 'th-TH' });
  const p = await person(ctx, errors, 'v2');
  await p.goto('/');
  await expect(view(p)).toHaveValue('map');
  await simple(p);
  await onboard(p, 'ต้น');
  await p.getByLabel('ชื่อบ้าน').fill('บ้านมือถือ');
  await button(p, 'ต่อไป').click();
  await button(p, 'สร้างบ้าน').click();
  await expect(p.locator('.simple-view')).toBeVisible();
  await p.reload();
  await expect(view(p)).toHaveValue('simple');
  await expect(p.locator('#wc')).toBeHidden();
  await expect(p.locator('.simple-room[data-zone^=rm]')).toHaveCount(12);
  for (const size of [
    { width: 320, height: 568 },
    { width: 568, height: 320 },
  ]) {
    await p.setViewportSize(size);
    await expect(view(p)).toBeInViewport();
    expect((await view(p).boundingBox())!.height).toBeGreaterThanOrEqual(40);
    for (const name of ['ไมค์', 'กล้อง']) {
      const control = button(p, name);
      await expect(control).toBeInViewport({ ratio: 0.99 });
      await expect(control).toHaveAttribute('aria-pressed', 'false');
    }
    expect(await p.locator('.simple-view').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  }
  const meeting = p.locator('.simple-room', { hasText: 'ห้องประชุม' });
  await meeting.tap();
  await expect(meeting).toHaveAttribute('aria-current', 'location');
  await expect(button(p, 'ไมค์')).toHaveAttribute('aria-pressed', 'false');
  await button(p, 'ออกจากห้อง').tap();
  await expect(meeting).not.toHaveAttribute('aria-current', 'location');
  const office = p.locator('.simple-room', { hasText: 'ออฟฟิศ' });
  await office.tap();
  await expect(office).toHaveAttribute('aria-current', 'location');
  await view(p).selectOption('map');
  await expect(p.locator('#wc')).toBeVisible();
  await expect(p.locator('.loc b')).toContainText('ออฟฟิศ');
  expect(errors).toEqual([]);
});

test('two people in different rooms accept a private call, choose when to send audio and video, then hang up', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านคุยส่วนตัว', undefined, 'v1');
  await a.setViewportSize({ width: 360, height: 640 });
  await Promise.all([simple(a), simple(b)]);
  const room = a.locator('.simple-room[data-zone=whisper]');
  await room.click();
  await expect(room).toHaveAttribute('aria-current', 'location');
  await button(a, 'คนออนไลน์').click();
  await button(a, 'ชวน แพรว คุยส่วนตัว').click();
  await expect(button(a, 'ยกเลิก')).toBeVisible();
  await button(b, 'รับ').click();
  for (const p of [a, b]) {
    await expect(button(p, 'วางสาย')).toBeVisible();
    await expect(button(p, 'ไมค์')).toHaveAttribute('aria-pressed', 'false');
  }
  const mic = button(a, 'ไมค์');
  await mic.click();
  await expect(mic).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(
      () =>
        b
          .locator('.rtc-audio audio')
          .evaluateAll((players: HTMLAudioElement[]) =>
            players.some(
              (el) =>
                !el.muted &&
                el.volume > 0 &&
                el.srcObject instanceof MediaStream &&
                el.srcObject.getAudioTracks().some((track) => !track.muted),
            ),
          ),
      { timeout: 25_000 },
    )
    .toBe(true);
  await button(a, 'กล้อง').click();
  await expectVideo(b, '.simple-camera video');
  await button(a, 'กล้อง').click();
  await expect(b.locator('.simple-camera video')).toHaveCount(0);
  // The private audience and open mic survive a view change, but not a remote hangup.
  await view(a).selectOption('map');
  await expect(mic).toHaveAttribute('aria-pressed', 'true');
  await button(b, 'วางสาย').click();
  await expect(mic).toHaveAttribute('aria-pressed', 'false');
  for (const p of [a, b]) await expect(button(p, 'วางสาย')).toBeHidden();
  expect(errors).toEqual([]);
});

test('a simple view guest must knock and wait for a locked meeting, then joins muted', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเคาะประตู', undefined, 'v1');
  await joinMeeting(a);
  const meeting = a.getByRole('region', { name: 'ห้องประชุม', exact: true });
  await meeting.getByRole('button', { name: 'ล็อกห้อง' }).click();
  await simple(b);
  const room = b.locator('.simple-room[data-zone=meet]');
  await expect(room).toContainText('ล็อกแล้ว');
  await room.click();
  await b.locator('[data-bump=meet]').getByRole('button', { name: 'เคาะประตู' }).click();
  await expect(b.locator('[data-knocked=wait]')).toBeVisible();
  await expect(room).not.toHaveAttribute('aria-current', 'location');
  await a.locator('[data-meet-knock]').getByRole('button', { name: 'ให้เข้า' }).click();
  await b.locator('[data-knocked=allow]').getByRole('button', { name: 'เข้าห้อง' }).click();
  await expect(room).toHaveAttribute('aria-current', 'location');
  await expect(meeting).toContainText('2 คนในห้อง');
  await expect(button(b, 'ไมค์')).toHaveAttribute('aria-pressed', 'false');
  expect(errors).toEqual([]);
});

test('simple view shows a shared screen to the other person until sharing stops', async ({ browser }) => {
  skipScreenShareOnLinuxWebkit();
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านแชร์จอ', undefined, 'v2', true);
  await Promise.all([simple(a), simple(b)]);
  const share = button(a, 'แชร์จอ');
  await share.click();
  await expect(share).toHaveAttribute('aria-pressed', 'true');
  await expectVideo(b, '.simple-screen video');
  await share.click();
  await expect(share).toHaveAttribute('aria-pressed', 'false');
  await expect(b.locator('.simple-screen video')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a simple group member cannot answer another private call into the group', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านคุยกลุ่ม');
  const c = await person(await browser.newContext(), errors);
  const invite = await a.evaluate(async () => {
    const id = location.pathname.split('/')[2];
    const res = await fetch(`/api/houses/${id}/invite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    return ((await res.json()) as { url: string }).url;
  });
  await c.goto(invite);
  await onboard(c, 'มะลิ');
  await simple(b);
  await a.locator('.person-btn', { hasText: 'แพรว' }).click();
  await button(a, 'ชวนคุยกลุ่ม').click();
  await a.getByRole('dialog', { name: 'คุยกลุ่ม' }).getByRole('button', { name: 'ชวน', exact: true }).click();
  await button(b, 'เข้าร่วม').click();
  await expect(button(b, 'ออกจากกลุ่ม')).toBeVisible();
  await c.locator('.person-btn', { hasText: 'แพรว' }).click();
  await button(c, 'คุยกับคนนี้').click();
  await expect(c.getByText(/แพรว ยังไม่สะดวกคุยตอนนี้/)).toBeVisible();
  await expect(button(b, 'รับ')).toHaveCount(0);
  await expect(button(b, 'ไมค์')).toHaveAttribute('aria-pressed', 'false');
  // Leaving a group on a different screen must not open the room mic for the remaining member.
  await button(b, 'ไมค์').click();
  await expect(button(b, 'ไมค์')).toHaveAttribute('aria-pressed', 'true');
  await view(b).selectOption('map');
  await expect(b.locator('.grpbar')).toBeVisible();
  await simple(a);
  await button(a, 'ออกจากกลุ่ม').click();
  await expect(b.locator('.grpbar')).toHaveCount(0);
  for (const p of [a, b]) await expect(button(p, 'ไมค์')).toHaveAttribute('aria-pressed', 'false');
  expect(errors).toEqual([]);
});
