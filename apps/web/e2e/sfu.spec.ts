import { expect, test } from '@playwright/test';
import type { SfuRequest } from '@tangwong/protocol';
import { closePeople, onboard, person } from './helpers';

test.afterEach(closePeople);

/**
 * Only the SFU signalling service is emulated. Chrome exchanges real SDP and RTP with two loopback peers.
 * This test needs neither Cloudflare credentials nor an upstream SFU, and never sends an offer off the machine.
 */
test('large call sends one mic and receives eight audio streams, then closes both connections', async ({
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'chrome', 'Requires Chrome fake microphone and autoplay');
  const errors: string[] = [];
  const page = await person(await browser.newContext(), errors);
  await page.addInitScript(() => {
    localStorage.setItem('tw-voicecheck', '1');
    const NativePC = window.RTCPeerConnection;
    const peers: RTCPeerConnection[] = [];
    window.RTCPeerConnection = class extends NativePC {
      constructor() {
        super({ iceServers: [], bundlePolicy: 'max-bundle' });
        peers.push(this);
      }
    };
    Object.assign(window, { loopback: peers });
    const answer = async (pc: RTCPeerConnection) => {
      await pc.setLocalDescription();
      if (pc.iceGatheringState !== 'complete')
        await new Promise<void>((done) => {
          pc.onicegatheringstatechange = () => {
            if (pc.iceGatheringState === 'complete') done();
          };
        });
      return pc.localDescription!.sdp;
    };
    let active = false;
    let publisher: RTCPeerConnection;
    let receiver: RTCPeerConnection;
    const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function (data) {
      if (typeof data !== 'string' || !data.startsWith('{')) return send.call(this, data);
      const m = JSON.parse(data);
      const deliver = (msg: object) =>
        this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ v: 1, ...msg }) }));
      if (m.t === 'state' && m.call && m.mic && !active) {
        active = true;
        const members = Array.from({ length: 8 }, (_, n) => ({ sid: 100 + n, rev: 2, kinds: ['mic'] }));
        queueMicrotask(() => deliver({ t: 'sfu.room', room: { scope: 'call', epoch: 7, members } }));
      }
      if (m.t !== 'sfu') return send.call(this, data);
      const request = m as SfuRequest;
      const action = request.action;
      const reply = (obj: object = {}) => deliver({ t: 'sfu.result', req: request.req, ok: true, ...obj });
      void (async () => {
        if (action.op === 'publish') {
          publisher = new NativePC({ iceServers: [] });
          await publisher.setRemoteDescription({ type: 'offer', sdp: action.sdp });
          return reply({ sdp: await answer(publisher) });
        }
        if (action.op === 'pull') {
          receiver = new NativePC({ iceServers: [], bundlePolicy: 'max-bundle' });
          const mic = publisher.getReceivers()[0]!.track;
          const txs = action.tracks.map(() => receiver.addTransceiver(mic.clone(), { direction: 'sendonly' }));
          const sdp = await answer(receiver);
          return reply({ sdp, mids: txs.map((t) => t.mid) });
        }
        if (action.op === 'answer') await receiver.setRemoteDescription({ type: 'answer', sdp: action.sdp });
        return reply();
      })();
    };
  });
  await page.goto('/');
  await onboard(page, 'ทดสอบ');
  await page.getByLabel('ชื่อบ้าน').fill('บ้านคอล');
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await page.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(page.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await page.getByRole('button', { name: 'คอลรวมทั้งบ้าน' }).click();
  const call = page.getByRole('region', { name: 'คอลทั้งบ้าน' });
  await expect(call.getByText(/คอลกลุ่มใหญ่ \(SFU\)/)).toBeVisible({ timeout: 20000 });
  type Probe = Window & {
    loopback: RTCPeerConnection[];
    __voiceCheck: () => Promise<{ bytes: number; energy: number }[]>;
  };
  await expect
    .poll(
      async () =>
        page.evaluate(async () => {
          const rows = await (window as unknown as Probe).__voiceCheck();
          return rows.filter((r) => r.bytes > 0 && r.energy > 0).length;
        }),
      { timeout: 15000 },
    )
    .toBe(8);
  expect(
    await page.evaluate(() =>
      (window as unknown as Probe).loopback.map((pc) => pc.getSenders().filter((s) => s.track).length),
    ),
  ).toEqual([1, 0]);
  await call.getByRole('button', { name: 'ออกจากคอล' }).click();
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as Probe).loopback.every((pc) => pc.connectionState === 'closed')),
    )
    .toBe(true);
  await expect(page.locator('.rtc-audio audio')).toHaveCount(0);
  expect(errors).toEqual([]);
});
