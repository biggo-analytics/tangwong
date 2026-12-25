import { type Browser, expect, test } from '@playwright/test';
import type { StandupPreview, StandupReviewRequest } from '@tangwong/protocol';
import { closePeople, onboard, person, pickRoomItem } from './helpers';

test.afterEach(closePeople);

async function speechHouse(browser: Browser, review = false) {
  const errors: string[] = [];
  const page = await person(await browser.newContext({ serviceWorkers: 'block' }), errors, 'v1');
  // Emulate the speech capability, inference result and optional Slack link. The room and WebSocket remain real.
  let sid = 0;
  let emit: () => void;
  await page.routeWebSocket(/\/api\/houses\/[^/]+\/ws\?/, (client) => {
    const server = client.connectToServer();
    server.onMessage((data) => {
      if (typeof data === 'string' && data.startsWith('{')) {
        const m = JSON.parse(data);
        if (review && (m.t === 'welcome' || m.t === 'mt')) {
          m.meet.slackDaily = true;
          m.meet.slackReview = true;
          if (m.meet.history[0]) m.meet.history[0].slackReview = true;
          if (m.t === 'mt') return client.send(JSON.stringify(m));
        }
        if (m.t === 'welcome') {
          sid = m.sid;
          return client.send(JSON.stringify({ ...m, speech: true }));
        }
      }
      client.send(data);
    });
    emit = () =>
      client.send(
        JSON.stringify({
          v: 1,
          t: 'mt.speech',
          msg: { id: 1, uid: 'fixture', name: 'ทดสอบ', at: Date.now(), text: 'ตกลงส่งงานพรุ่งนี้' },
        }),
      );
  });
  const clips: { size: number; sid: number; room?: string; type?: string }[] = [];
  await page.route('**/meeting-speech', async (route) => {
    const req = route.request();
    const h = req.headers();
    clips.push({
      size: req.postDataBuffer()?.length ?? 0,
      sid: Number(h['x-meeting-session']),
      room: h['x-meeting-room'],
      type: h['content-type'],
    });
    await route.fulfill({ json: { ok: true } });
    emit();
  });
  await page.goto('/');
  await onboard(page, 'ทดสอบ');
  await page.getByLabel('ชื่อบ้าน').fill('บ้านทดสอบไมค์');
  await page.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(page.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  return { page, clips, errors, sid };
}

test('the Daily starter reviews the room summary and confirms only the edited text for Slack', async ({ browser }) => {
  const { page, errors, sid } = await speechHouse(browser, true);
  const draft: StandupPreview = {
    header: 'สรุปสแตนด์อัปรอบเย็น · 2 ม.ค. 2027 · 16:29–16:47 น. (เวลาไทย)',
    text: 'ทีมหนึ่ง\nจากเสียง 16:30 น. · แก้หน้าจอแล้ว\n\nทีมสอง\nจากเสียง 16:35 น. · รอตรวจข้อมูลภายใน',
    revision: 'a'.repeat(43),
    speakers: 2,
    clips: 2,
    partial: false,
  };
  const calls: StandupReviewRequest[] = [];
  await page.route('**/standup-review', async (route) => {
    const body = route.request().postDataJSON() as StandupReviewRequest;
    calls.push(body);
    await route.fulfill({ json: body.action === 'preview' ? draft : { ok: true } });
  });
  await page.getByRole('button', { name: 'ประชุม', exact: true }).click();
  const room = page.getByRole('region', { name: 'ห้องประชุม', exact: true });
  await room.getByRole('button', { name: /เริ่ม Daily standup/ }).click();
  await room.getByRole('button', { name: 'จบสแตนด์อัป' }).click();
  const review = room.locator('.su-sum').first().getByRole('button', { name: 'ตรวจสรุปก่อนส่ง Slack' });
  await expect(review).toBeVisible();
  expect(calls).toEqual([]);
  await review.click();
  const dialog = page.getByRole('dialog', { name: 'ตรวจสรุปก่อนส่ง Slack' });
  const editor = dialog.getByLabel('ข้อความที่จะส่งไป Slack');
  await expect(dialog).toContainText(draft.header);
  await expect(editor).toHaveValue(draft.text);
  expect(calls).toEqual([
    { action: 'preview', sid, room: 'meet', id: expect.any(Number), startedAt: expect.any(Number) },
  ]);
  const text = 'ทีมหนึ่งแก้หน้าจอแล้ว\nทีมสองจะทดสอบพรุ่งนี้';
  await editor.fill(text);
  const send = dialog.getByRole('button', { name: 'ส่งไป Slack', exact: true });
  await expect(send).toBeInViewport();
  await send.click();
  const confirm = dialog.getByRole('button', { name: 'ยืนยันส่งไป Slack', exact: true });
  await expect(confirm).toBeVisible();
  await expect(dialog.locator('pre')).toHaveText(text);
  await expect(dialog).not.toContainText('รอตรวจข้อมูลภายใน');
  expect(calls).toHaveLength(1);
  const response = page.waitForResponse('**/standup-review');
  await confirm.click();
  await response;
  expect(calls).toEqual([calls[0], { ...calls[0], action: 'send', revision: draft.revision, text }]);
  expect(errors).toEqual([]);
});

test('automatic cloud capture preserves mute and feeds the meeting tools from Chrome audio', async ({
  browser,
}, info) => {
  test.skip(info.project.name !== 'chrome', 'Chrome supplies a tone, the WebKit test microphone is silent.');
  const { page, clips, errors, sid } = await speechHouse(browser);
  await page.getByRole('button', { name: 'ประชุม', exact: true }).click();
  const room = page.getByRole('region', { name: 'ห้องประชุม', exact: true });
  const mic = room.getByRole('button', { name: 'ไมค์', exact: true });
  await expect(page.locator('.meet-capture')).toContainText('ปิดไมค์อยู่');
  await expect(mic).toHaveAttribute('aria-pressed', 'false');
  expect(clips).toHaveLength(0);
  const audio = /\/assets\/audio-[\w-]+\.wasm$/;
  expect(await page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name))).not.toContainEqual(
    expect.stringMatching(audio),
  );
  // Observe the real constructor after cloning succeeds. The first turn may start on the
  // reference filter. A second turn with a warm cache must actually receive the Wasm module.
  await page.evaluate(() => {
    window.AudioWorkletNode = class extends AudioWorkletNode {
      constructor(context: BaseAudioContext, name: string, options?: AudioWorkletNodeOptions) {
        super(context, name, options);
        if (name === 'standup-mic' && options?.processorOptions?.module instanceof WebAssembly.Module)
          performance.mark('speech-with-wasm');
      }
    };
  });
  const loaded = page.waitForResponse(audio);
  await mic.click();
  await expect(page.locator('.meet-capture')).toHaveAttribute('data-live', 'true');
  expect((await loaded).ok()).toBe(true);
  await expect.poll(() => clips.length, { timeout: 30000 }).toBeGreaterThan(0);
  await mic.click();
  await expect(page.locator('.meet-capture')).toContainText('ปิดไมค์อยู่');
  expect(sid).toBeGreaterThan(0);
  expect(clips[0]).toMatchObject({ sid, room: 'meet', type: 'application/octet-stream' });
  expect(clips[0]!.size).toBeGreaterThanOrEqual(3200);
  expect(clips[0]!.size).toBeLessThanOrEqual(320000);
  const starts = () => page.evaluate(() => performance.getEntriesByName('speech-with-wasm').length);
  const previous = await starts();
  const submitted = clips.length;
  await mic.click();
  await expect.poll(starts).toBeGreaterThan(previous);
  await expect.poll(() => clips.length, { timeout: 30000 }).toBeGreaterThan(submitted);
  await mic.click();
  await expect(page.locator('.meet-capture')).toContainText('ปิดไมค์อยู่');
  await room.getByRole('button', { name: /เครื่องมือประชุม/ }).click();
  await room.getByText(/บทถอดเสียงตามเวลา/).click();
  await expect(room.locator('.mt-transcript')).toContainText('ตกลงส่งงานพรุ่งนี้');
  expect(errors).toEqual([]);
});

test('ending a call on the map restores meeting mute even when mic permission arrives late', async ({
  browser,
}, info) => {
  test.skip(info.project.name !== 'chrome', 'Uses the Chrome fake microphone.');
  const { page, clips, errors } = await speechHouse(browser);
  await pickRoomItem(page.locator('.meetcard'), 'นั่งในห้อง');
  const badge = page.locator('.meet-capture');
  const dock = page.getByRole('toolbar', { name: 'แถบควบคุม' });
  const mic = dock.getByRole('button', { name: 'ไมค์', exact: true });
  const join = dock.getByRole('button', { name: 'คอลรวมทั้งบ้าน' });
  const call = page.getByRole('region', { name: 'คอลทั้งบ้าน' });
  const leave = call.getByRole('button', { name: 'ออกจากคอล' });
  await expect(badge).toContainText('ปิดไมค์อยู่');

  // Hold the first real track until after hangup. Its enabled state proves the late result was handled.
  type Held = Window & { allowMic?: () => void; track?: MediaStreamTrack };
  await page.evaluate(() => {
    const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await capture(constraints);
      navigator.mediaDevices.getUserMedia = capture;
      const state = window as Held;
      state.track = stream.getAudioTracks()[0];
      await new Promise<void>((resolve) => {
        state.allowMic = resolve;
      });
      return stream;
    };
  });
  await join.click();
  await expect(badge).toContainText('พักระหว่างคอล');
  await page.waitForFunction(() => !!(window as Held).allowMic);
  await leave.click();
  await page.evaluate(() => (window as Held).allowMic!());
  await page.waitForFunction(() => (window as Held).track?.enabled === false);
  await expect(badge).toContainText('ปิดไมค์อยู่');

  // A call that borrowed the mic must mute it, but an already-live meeting mic stays live.
  for (const wasLive of [false, true]) {
    if (wasLive) await mic.click();
    await expect(badge).toHaveAttribute('data-live', String(wasLive));
    await join.click();
    await expect(call.getByRole('button', { name: 'ไมค์', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(badge).toContainText('พักระหว่างคอล');
    await leave.click();
    await expect(mic).toHaveAttribute('aria-pressed', String(wasLive));
    await expect(badge).toHaveAttribute('data-live', String(wasLive));
    if (!wasLive) expect(clips).toHaveLength(0);
  }
  expect(errors).toEqual([]);
});
