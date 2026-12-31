import { expect, type Page, test } from '@playwright/test';
import { closePeople, pickRoomItem, twoInHouse } from './helpers';

test.afterEach(closePeople);

async function settings(page: Page) {
  await page.getByRole('button', { name: 'อื่น ๆ', exact: true }).click();
  await page.getByRole('button', { name: 'ป้องกันลืมปิด ไมค์ กล้อง แชร์จอ', exact: true }).click();
  return page.getByRole('dialog', { name: 'ป้องกันลืมปิดไมค์และกล้อง' });
}

test('general is the default and changes persist on this device only', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านความเป็นส่วนตัว');
  const options = await settings(a);
  await expect(options.getByRole('radio', { name: 'ทั่วไป' })).toBeChecked();
  await options.getByRole('radio', { name: 'ความเป็นส่วนตัวสูง' }).click();
  await options.getByRole('button', { name: 'ปิด', exact: true }).click();
  await a.reload();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await expect((await settings(a)).getByRole('radio', { name: 'ความเป็นส่วนตัวสูง' })).toBeChecked();
  await expect((await settings(b)).getByRole('radio', { name: 'ทั่วไป' })).toBeChecked();
  expect(errors).toEqual([]);
});

/** Keep the actual tracks, since a disabled microphone can still hold the capture open. */
function watchCaptures() {
  const tracks: MediaStreamTrack[] = [];
  Object.assign(window, { __captures: tracks });
  const proto = MediaDevices.prototype;
  const user = proto.getUserMedia;
  proto.getUserMedia = async function (this: MediaDevices, constraints?: MediaStreamConstraints) {
    const stream = await user.call(this, constraints);
    tracks.push(...stream.getTracks());
    return stream;
  };
  const screen = proto.getDisplayMedia;
  if (typeof screen !== 'function') return;
  proto.getDisplayMedia = async function (this: MediaDevices, constraints?: DisplayMediaStreamOptions) {
    const stream = await screen.call(this, constraints);
    tracks.push(...stream.getVideoTracks());
    return stream;
  };
}

const live = (p: Page) =>
  p.evaluate(() =>
    (window as unknown as { __captures: MediaStreamTrack[] }).__captures
      .filter((track) => track.readyState === 'live')
      .map((track) => track.kind)
      .sort(),
  );

test('one click releases every active device and the controls work again afterwards', async ({ browser }, info) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านปิดพร้อมกัน');
  await a.evaluate(watchCaptures);
  const dock = a.getByRole('toolbar', { name: 'แถบควบคุม' });
  const bar = a.getByRole('region', { name: 'อุปกรณ์ที่เปิดอยู่' });
  await expect(bar).toHaveCount(0);
  // Linux WebKit cannot capture the screen. Still verify that it releases both camera and mic.
  const canShare = info.project.name !== 'webkit' || process.platform !== 'linux';
  const controls = ['ไมค์', 'กล้อง', ...(canShare ? ['แชร์จอ'] : [])].map((name) =>
    dock.getByRole('button', { name, exact: true }),
  );
  for (const control of controls) {
    await control.click();
    await expect(control).toHaveAttribute('aria-pressed', 'true', { timeout: 25_000 });
  }
  await expect.poll(() => live(a)).toEqual(canShare ? ['audio', 'video', 'video'] : ['audio', 'video']);
  await bar.getByRole('button', { name: 'ปิดทั้งหมด', exact: true }).click();
  await expect.poll(() => live(a)).toEqual([]);
  await expect(bar).toHaveCount(0);
  for (const control of controls) await expect(control).toHaveAttribute('aria-pressed', 'false');
  await dock.getByRole('button', { name: 'ไมค์', exact: true }).click();
  await expect.poll(() => live(a), { timeout: 25_000 }).toEqual(['audio']);
  // the mic chip only mutes, like the mic button, so turning it on again does not reopen the device
  await bar.getByRole('button', { name: 'ปิดไมค์', exact: true }).click();
  await expect(controls[0]!).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => live(a)).toEqual(['audio']);
  await controls[0]!.click();
  await expect(controls[0]!).toHaveAttribute('aria-pressed', 'true');
  // the bar goes away with the last open device, so a muted microphone is let go from the settings
  await controls[0]!.click();
  await expect(bar).toHaveCount(0);
  const stop = (await settings(a)).getByRole('button', { name: 'ปิดทั้งหมด', exact: true });
  await expect.poll(() => live(a)).toEqual(['audio']);
  await stop.click();
  await expect.poll(() => live(a)).toEqual([]);
  await expect(stop).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the meeting waits for a choice before moving a manually enabled mic and camera into the house', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านออกจากห้องประชุม');
  await a.evaluate(watchCaptures);
  await pickRoomItem(a.locator('.meetcard'), 'นั่งในห้อง');
  const hud = a.getByRole('region', { name: 'ห้องประชุม (ในห้อง)' });
  await hud.getByRole('button', { name: 'ออนไลน์', exact: true }).click();
  const room = a.getByRole('region', { name: 'ห้องประชุม', exact: true });
  for (const name of ['ไมค์', 'กล้อง']) {
    const control = room.getByRole('button', { name, exact: true });
    await control.click();
    await expect(control).toHaveAttribute('aria-pressed', 'true', { timeout: 25_000 });
  }
  await room.getByRole('button', { name: 'ออกจากห้อง' }).click();
  const stop = a.getByRole('dialog').getByRole('button', { name: 'ปิดทั้งหมดแล้วออก', exact: true });
  await expect(stop).toBeVisible();
  await expect(room).toBeVisible();
  await expect(a.locator('.loc b')).toHaveText('ห้องประชุม');
  await expect.poll(() => live(a)).toEqual(['audio', 'video']);
  await stop.click();
  await expect.poll(() => live(a)).toEqual([]);
  await expect(room).toHaveCount(0);
  await expect(a.locator('.loc b')).not.toHaveText('ห้องประชุม');
  expect(errors).toEqual([]);
});

test('the default leaves an idle microphone live until the user stops it', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านเตือนอย่างเดียว');
  await a.evaluate(watchCaptures);
  await a.getByRole('button', { name: 'ไมค์', exact: true }).click();
  await expect.poll(() => live(a)).toEqual(['audio']);
  const start = await a.evaluate(() => Date.now());
  const notice = a.getByRole('complementary', { name: 'เตือนอุปกรณ์ที่เปิดอยู่' });
  await a.clock.setFixedTime(new Date(start + 901_000));
  await expect(notice).toContainText('15 นาที');
  await expect(notice).not.toContainText('หากไม่ตอบ');
  await a.clock.setFixedTime(new Date(start + 1_200_000));
  await expect(notice.locator('time')).toHaveText(/20:0[0-9]/);
  await expect.poll(() => live(a)).toEqual(['audio']);
  await notice.getByRole('button', { name: 'ปิดทั้งหมด' }).click();
  await expect.poll(() => live(a)).toEqual([]);
  expect(errors).toEqual([]);
});

test('in recommended mode an alone warning can be snoozed, then unanswered countdown ends the actual microphone', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเตือนลืมปิด');
  const options = await settings(a);
  await options.getByRole('radio', { name: 'แนะนำ' }).check();
  await options.getByRole('button', { name: 'ปิด', exact: true }).click();
  await a.evaluate(watchCaptures);
  const bar = a.getByRole('region', { name: 'อุปกรณ์ที่เปิดอยู่' });
  await a.getByRole('button', { name: 'ไมค์', exact: true }).click();
  await expect(bar).toContainText('ในระยะ 1 คน');
  await b.getByRole('button', { name: 'กลับหน้าแรก', exact: true }).click();
  await b.getByRole('dialog', { name: 'ออกจากบ้านนี้?' }).getByRole('button', { name: 'ออกจากบ้าน' }).click();
  await expect(bar).toContainText('ในระยะ 0 คน');
  const start = await a.evaluate(() => Date.now());
  const jump = (seconds: number) => a.clock.setFixedTime(new Date(start + seconds * 1000));
  const notice = a.getByRole('complementary', { name: 'เตือนอุปกรณ์ที่เปิดอยู่' });
  await jump(61);
  await expect(notice).toContainText('ไม่มีคนอื่น');
  await notice.getByRole('button', { name: 'เตือนอีก 5 นาที' }).click();
  await jump(320);
  await expect(bar.locator('time')).toHaveText(/05:2[0-9]/);
  await expect(notice).toHaveCount(0);
  await jump(362);
  await expect(notice).toContainText('60 วินาที');
  await expect.poll(() => live(a)).toEqual(['audio']);
  await jump(423);
  await expect.poll(() => live(a)).toEqual([]);
  await expect(bar).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('dismissing the system permission prompt leaves reminders off and a lunch break ends the camera', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านพักกลางวัน');
  await a.evaluate(() => {
    Object.defineProperty(window, 'Notification', {
      configurable: true,
      value: { permission: 'default', requestPermission: async () => 'default' },
    });
  });
  const dialog = await settings(a);
  await dialog.getByRole('radio', { name: 'แนะนำ' }).check();
  const toggle = dialog.getByRole('checkbox', { name: 'แจ้งเตือนบนเครื่องเมื่อไปใช้แอปอื่น' });
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(toggle).toBeEnabled();
  await dialog.getByRole('button', { name: 'ปิด', exact: true }).click();
  await a.evaluate(watchCaptures);
  await a.getByRole('button', { name: 'กล้อง', exact: true }).click();
  await expect.poll(() => live(a), { timeout: 25_000 }).toEqual(['video']);
  await a.getByRole('button', { name: /^สถานะ:/ }).click();
  await a.locator('.statuspop .sp-cur').click();
  await a.locator('.statuspop').getByRole('button', { name: 'พักกินข้าว', exact: true }).click();
  await expect.poll(() => live(a)).toEqual([]);
  await expect(a.getByRole('region', { name: 'อุปกรณ์ที่เปิดอยู่' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a room shortcut cannot take an open device out of a meeting without confirmation', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านเปลี่ยนห้อง');
  await a.evaluate(watchCaptures);
  await pickRoomItem(a.locator('.meetcard'), 'นั่งในห้อง');
  await expect(a.locator('.loc b')).toHaveText('ห้องประชุม');
  await a.getByRole('toolbar', { name: 'แถบควบคุม' }).getByRole('button', { name: 'ไมค์', exact: true }).click();
  await expect.poll(() => live(a), { timeout: 25_000 }).toEqual(['audio']);
  await a.getByRole('button', { name: 'ห้องกระซิบ' }).click();
  await expect(a.locator('.loc b')).toHaveText('ห้องกระซิบ');
  await expect.poll(() => live(a)).toEqual([]);
  expect(errors).toEqual([]);
});
