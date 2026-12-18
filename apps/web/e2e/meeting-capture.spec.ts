import { expect, test } from '@playwright/test';
import { closePeople, onboard, person } from './helpers';

test.afterEach(closePeople);

test('automatic cloud capture preserves mute and feeds the meeting tools from Chrome audio', async ({
  browser,
}, info) => {
  test.skip(info.project.name !== 'chrome', 'Chrome supplies a tone, the WebKit test microphone is silent.');
  const errors: string[] = [];
  const page = await person(await browser.newContext({ serviceWorkers: 'block' }), errors, 'v1');
  // Emulate only the speech capability and inference result. The mic, worklet, room and WebSocket remain real.
  let sid = 0;
  let emit: () => void;
  await page.routeWebSocket(/\/api\/houses\/[^/]+\/ws\?/, (client) => {
    const server = client.connectToServer();
    server.onMessage((data) => {
      if (typeof data === 'string' && data.startsWith('{')) {
        const m = JSON.parse(data);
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
  await page.getByRole('button', { name: 'ประชุม', exact: true }).click();
  const room = page.getByRole('region', { name: 'ห้องประชุม', exact: true });
  const mic = room.getByRole('button', { name: 'ไมค์', exact: true });
  await expect(page.locator('.meet-capture')).toContainText('ปิดไมค์อยู่');
  await expect(mic).toHaveAttribute('aria-pressed', 'false');
  expect(clips).toHaveLength(0);
  await mic.click();
  await expect(page.locator('.meet-capture')).toHaveAttribute('data-live', 'true');
  await expect.poll(() => clips.length, { timeout: 30000 }).toBeGreaterThan(0);
  await mic.click();
  await expect(page.locator('.meet-capture')).toContainText('ปิดไมค์อยู่');
  expect(sid).toBeGreaterThan(0);
  expect(clips[0]).toMatchObject({ sid, room: 'meet', type: 'application/octet-stream' });
  expect(clips[0]!.size).toBeGreaterThanOrEqual(3200);
  expect(clips[0]!.size).toBeLessThanOrEqual(320000);
  await room.getByRole('button', { name: /เครื่องมือประชุม/ }).click();
  await room.getByText(/บทถอดเสียงตามเวลา/).click();
  await expect(room.locator('.mt-transcript')).toContainText('ตกลงส่งงานพรุ่งนี้');
  expect(errors).toEqual([]);
});
