import { type Browser, expect, test } from '@playwright/test';
import type { StandupPreview, StandupReviewRequest } from '@tangwong/protocol';
import { closePeople, joinMeeting, onboard, person, pickRoomItem } from './helpers';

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
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await page.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(page.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  return { page, clips, errors, sid };
}

test('the Daily starter reviews the room summary and confirms only the edited text for Slack', async ({ browser }) => {
  const { page, errors, sid } = await speechHouse(browser, true);
  const draft: StandupPreview = {
    header: 'สรุปสแตนด์อัปรอบเย็น · 2 ม.ค. 2027 · 16:29–16:47 น. (เวลาไทย)',
    text: 'ทีมหนึ่ง\n🎙️ จากเสียง\n• 16:30 น. · แก้หน้าจอแล้ว\n\nทีมสอง\n🎙️ จากเสียง\n• 16:35 น. · รอตรวจข้อมูลภายใน',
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
  await joinMeeting(page);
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
  const text = 'ทีมหนึ่ง\n✅ ทำแล้ว\n• หน้าจอ — แก้แล้ว\n  รอทดสอบบนมือถือ\n\nทีมสองจะทดสอบพรุ่งนี้';
  await editor.fill(text);
  const send = dialog.getByRole('button', { name: 'ส่งไป Slack', exact: true });
  await expect(send).toBeInViewport();
  await send.click();
  const confirm = dialog.getByRole('button', { name: 'ยืนยันส่งไป Slack', exact: true });
  await expect(confirm).toBeVisible();
  const view = dialog.locator('.su-view');
  await expect(view.locator('.su-view-title')).toHaveText('สรุปสแตนด์อัปรอบเย็น · 2 ม.ค. 2027');
  await expect(view.locator('.head')).toHaveText('ทีมหนึ่ง');
  await expect(view.locator('.mark')).toHaveText('✅ทำแล้ว');
  await expect(view.locator('li b')).toHaveText('หน้าจอ');
  await expect(view.locator('li li')).toHaveText('รอทดสอบบนมือถือ');
  await expect(view).toContainText('ทีมสองจะทดสอบพรุ่งนี้');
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
  await joinMeeting(page);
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

test('a room member selects an interval, requests AI explicitly and reviews evidence before Slack', async ({
  browser,
}) => {
  const { page, errors, sid } = await speechHouse(browser, true);
  const calls: StandupReviewRequest[] = [];
  const draft: StandupPreview = {
    header: 'ช่วงเช้า · ห้องประชุม',
    text: 'ตรวจแก้หน้าจอ',
    revision: 'a'.repeat(43),
    speakers: 1,
    clips: 3,
    partial: false,
    canSend: true,
  };
  const assisted: StandupPreview = {
    ...draft,
    text: 'AI สรุปจากคำพูดในที่ประชุม\n\nผู้รายงาน\n✅ ทำแล้ว\n• ตรวจแก้หน้าจอ\n➡️ ทำต่อ\n• ทดสอบการประชุม',
    unresolvedSpeakers: ['ผู้ร่วมประชุม'],
    coverage: { total: 8, eligible: 7, processed: 6 },
    partial: true,
    evidence: [
      {
        name: 'ผู้รายงาน',
        label: 'ทำแล้ว',
        text: 'ตรวจแก้หน้าจอ',
        sources: [
          { at: Date.parse('2027-01-02T01:40:25Z'), text: 'แก้หน้า จอ แล้วครับ', corrections: ['หน้า จอ → หน้าจอ'] },
          { at: Date.parse('2027-01-02T01:40:32Z'), text: 'เช็กผ่านครบแล้ว' },
        ],
      },
      {
        name: 'ผู้รายงาน',
        label: 'ทำต่อ',
        text: 'ทดสอบการประชุม',
        sources: [{ at: Date.parse('2027-01-02T01:41:09Z'), text: 'ถัดไปทดสอบการประชุมครับ' }],
      },
    ],
    ai: 'ready',
    revision: 'b'.repeat(43),
  };
  await page.route('**/standup-review', async (route) => {
    const body = route.request().postDataJSON() as StandupReviewRequest;
    calls.push(body);
    await route.fulfill({
      json: body.action === 'meeting-preview' ? (body.ai ? assisted : draft) : { ok: true, sent: true },
    });
  });
  await joinMeeting(page);
  const room = page.getByRole('region', { name: 'ห้องประชุม', exact: true });
  await room.getByRole('button', { name: 'เครื่องมือประชุม', exact: true }).click();
  await room.getByRole('button', { name: 'เปิดร่างสรุปประชุม' }).click();
  const dialog = page.getByRole('dialog', { name: 'ตรวจสรุปประชุม' });
  const editor = dialog.getByLabel('ข้อความที่จะส่งไป Slack');
  await expect(editor).toHaveValue(draft.text);
  expect(calls).toEqual([
    { action: 'meeting-preview', room: 'meet', sid, startedAt: expect.any(Number), endedAt: expect.any(Number) },
  ]);
  await dialog.getByRole('button', { name: 'ให้ AI ช่วยร่าง' }).click();
  await expect(editor).toHaveValue(assisted.text);
  await expect(dialog).toContainText('ร่างจาก AI');
  await expect(dialog).toContainText('ยังสรุปคำพูดของ ผู้ร่วมประชุม ไม่ได้');
  expect(calls[1]).toEqual({ ...calls[0], ai: true });
  await expect(dialog).toContainText('AI ประมวลผลได้ 6 จาก 7 ช่วงที่มีเนื้อหา');
  await expect(dialog).toContainText('ยังขาด 1 ช่วง');
  await dialog.getByText('ตรวจคำพูดต้นฉบับ · 2 ข้อ').click();
  const evidence = dialog.locator('.su-evidence');
  await expect(evidence.getByText('เช็กผ่านครบแล้ว')).toBeHidden();
  await evidence.getByText('ผู้รายงาน · ทำแล้ว').click();
  await expect(evidence.getByText('08:40:25 น.')).toBeVisible();
  await expect(evidence.getByText('แก้หน้า จอ แล้วครับ')).toBeVisible();
  await expect(evidence.getByText('คำที่ปรับก่อนสรุป · หน้า จอ → หน้าจอ')).toBeVisible();
  await expect(evidence.getByText('เช็กผ่านครบแล้ว')).toBeVisible();
  await expect(evidence.getByText('ถัดไปทดสอบการประชุมครับ')).toBeHidden();
  const edit = 'ตรวจแก้หน้าจอเสร็จแล้ว (#14)';
  await editor.fill(edit);
  await expect(evidence.getByText(/อ้างอิงร่างเดิมจาก AI เท่านั้น/)).toBeVisible();
  await dialog.getByRole('button', { name: 'ส่งไป Slack', exact: true }).click();
  await expect(dialog.locator('.su-view .text')).toHaveText(edit);
  await expect(dialog).not.toContainText('ผู้ร่วมประชุม');
  await expect(dialog).not.toContainText('หน้า จอ');
  await expect(evidence).toHaveCount(0);
  expect(calls).toHaveLength(2);
  await dialog.getByRole('button', { name: 'ยืนยันส่งไป Slack' }).click();
  await expect(dialog).toBeHidden();
  expect(calls[2]).toEqual({ ...calls[1], action: 'meeting-send', revision: assisted.revision, text: edit });
  expect(errors).toEqual([]);
});
