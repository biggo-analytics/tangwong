import { expect, type Page, test } from '@playwright/test';
import { fakeSfu } from './fake-sfu';
import { closePeople, onboard, person } from './helpers';

const call = (p: Page) => p.getByRole('region', { name: 'คอลทั้งบ้าน' });
type Counters = { sid: number; bytes: number; energy: number };
type Row = Counters & { state: string; paused: boolean; muted: boolean; volume: number };
const sample = (p: Page) =>
  p.evaluate(async () => {
    const rows = await (window as unknown as { __voiceCheck(): Promise<Row[]> }).__voiceCheck();
    return rows.map(({ sid, bytes, energy }) => ({ sid, bytes, energy }));
  });

const sounds = (p: Page, baseline: Counters[] = []) =>
  p.evaluate(async (before) => {
    const { __voiceCheck, __pcs } = window as unknown as {
      __voiceCheck(): Promise<Row[]>;
      __pcs: RTCPeerConnection[];
    };
    const rows = await __voiceCheck();
    const open = __pcs.filter((pc) => pc.connectionState !== 'closed');
    const playing = rows.filter((r) => {
      const previous = before.find((b) => b.sid === r.sid);
      return (
        r.bytes > (previous?.bytes ?? 0) && r.energy > (previous?.energy ?? 0) && !r.paused && !r.muted && r.volume > 0
      );
    });
    return {
      receiving: rows.filter((r) => r.bytes > 0).length,
      audible: rows.filter((r) => r.energy > 0).length,
      playing: rows.filter((r) => !r.paused).length,
      forwarded: playing.filter((r) => r.state === 'SFU connected').length,
      direct: playing.filter((r) => r.state === 'connected').length,
      pcs: open.length,
      mics: open.flatMap((pc) => pc.getSenders()).filter((s) => s.track?.kind === 'audio').length,
    };
  }, baseline);

// A hung diagnostics call must not consume the remaining test time and hide the original assertion.
async function bounded<T>(phase: string, task: Promise<T>, ms: number) {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`sfu-local stuck at ${phase}`)), ms);
  });
  try {
    return await Promise.race([task, limit]);
  } finally {
    clearTimeout(timer);
  }
}

// The trace would store nine simultaneous screenshots and raw session descriptions from the service.
test.use({ trace: 'off' });

// Runs separately because it uses an alternate wrangler entry and two loopback ports. No provider account required.
if (process.env.TW_LOCAL_SFU === '1')
  test('nine independent browsers forward eight voices each, toggle camera and sharing, and return to mesh at eight', async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(180000);
    const service = await fakeSfu(browser, Number(new URL(baseURL!).port) + 1, process.env.TW_SFU_TEST_TOKEN!);
    const errors: string[] = [];
    // Only command names and outcomes, never SDP, session identifiers or raw messages.
    const signals: string[][] = [];
    // The test timeout aborts the body without running `catch`, so a hang left no counters and no step. This deadline
    // fires first, names the step that never finished, and lets the diagnostics and the cleanup below run.
    let failure: { cause: unknown } | undefined;
    let step = 'start';
    let stop: NodeJS.Timeout | undefined;
    const deadline = new Promise<never>((_, reject) => {
      stop = setTimeout(() => reject(new Error(`sfu-local stuck at step "${step}" after 150s`)), 150_000);
    });
    deadline.catch(() => undefined);
    try {
      await Promise.race([
        (async () => {
          const join = async (name: string, invite?: string) => {
            const p = await person(
              await browser.newContext({ viewport: { width: 960, height: 600 }, deviceScaleFactor: 1 }),
              errors,
            );
            const history: string[] = [];
            signals.push(history);
            p.on('websocket', (socket) => {
              const pending = new Map<number, string>();
              socket.on('framesent', ({ payload }) => {
                if (typeof payload !== 'string' || !payload.startsWith('{')) return;
                const m = JSON.parse(payload);
                if (m.t === 'sfu') pending.set(m.req, m.action.op);
              });
              socket.on('framereceived', ({ payload }) => {
                if (typeof payload !== 'string' || !payload.startsWith('{')) return;
                const m = JSON.parse(payload);
                if (m.t === 'error') history.push(m.code);
                if (m.t === 'sfu.room' && !m.room) history.push('mesh');
                if (m.t === 'sfu.result') {
                  history.push(
                    (pending.get(m.req) ?? '?') +
                      (m.ok ? '' : m.stale ? '-stale' : m.retryReceiver ? '-retry' : '-failed'),
                  );
                  pending.delete(m.req);
                }
                if (history.length > 24) history.shift();
              });
              socket.on('close', () => history.push('closed'));
            });
            await p.addInitScript(() => {
              localStorage.setItem('tw-voicecheck', '1');
              const PC = window.RTCPeerConnection;
              window.RTCPeerConnection = class extends PC {
                constructor(options?: RTCConfiguration) {
                  super({ ...options, iceServers: [] });
                }
              };
            });
            await p.goto(invite ?? '/');
            await onboard(p, name);
            if (!invite) {
              await p.getByLabel('ชื่อบ้าน').fill('บ้านทดสอบคอล');
              await p.getByRole('button', { name: 'ต่อไป', exact: true }).click();
              await p.getByRole('button', { name: 'สร้างบ้าน' }).click();
            }
            // The ninth person arrives while eight pages already decode seven voices each. Give a cold page room.
            await expect(p.getByText('เชื่อมต่อแล้ว')).toBeVisible({ timeout: 30000 });
            return p;
          };
          step = 'joining the owner';
          const owner = await join('ต้น');
          const invitation = await owner.evaluate(async () => {
            const res = await fetch(`/api/houses/${location.pathname.split('/')[2]}/invite`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: '{}',
            });
            return ((await res.json()) as { url: string }).url;
          });
          step = 'joining eight friends';
          const pages = [owner];
          for (const name of ['แพรว', 'มิ้น', 'ใบเตย', 'ดาว', 'อิง', 'ก้อง', 'แก้ว', 'ฟ้า'])
            pages.push(await join(name, invitation));
          step = 'all nine in the house call';
          await Promise.all(pages.map((p) => p.getByRole('button', { name: 'คอลรวมทั้งบ้าน' }).click()));
          const full = async (baseline: Counters[][] = []) => {
            await expect
              .poll(async () => Promise.all(pages.map((page, i) => sounds(page, baseline[i]))), { timeout: 45000 })
              .toEqual(
                pages.map(() => ({ receiving: 8, audible: 8, playing: 8, forwarded: 8, direct: 0, pcs: 2, mics: 1 })),
              );
          };
          await full();
          const { audioAllocations } = await service.inventory();
          const continuity = async (video: boolean) => {
            // One publication and eight subscriptions per live source. Wait for all clients, not just the first tile.
            await expect
              .poll(service.inventory, { timeout: 30000 })
              .toEqual({ audio: 81, video: video ? 9 : 0, audioAllocations });
            // Cumulative energy can still be positive long after the last audible packet.
            await full(await Promise.all(pages.map(sample)));
          };
          const other = pages[1]!;
          step = 'camera on';
          const camera = call(owner).getByRole('button', { name: 'กล้อง' });
          await camera.click();
          await expect
            .poll(
              () =>
                call(other)
                  .locator('.vgrid video')
                  .evaluateAll((els) => els.some((v) => (v as HTMLVideoElement).videoWidth > 0)),
              { timeout: 30000 },
            )
            .toBe(true);
          await continuity(true);
          step = 'camera off';
          await camera.click();
          await expect(call(other).locator('.vgrid video')).toHaveCount(0);
          await continuity(false);
          step = 'screen share on';
          const share = call(owner).getByRole('button', { name: 'แชร์จอ', exact: true });
          await expect(share).toHaveAttribute('aria-pressed', 'false');
          await share.click();
          await expect
            .poll(
              () =>
                call(other)
                  .locator('.stage video')
                  .evaluateAll((els) => els.some((v) => (v as HTMLVideoElement).videoWidth > 0)),
              { timeout: 30000 },
            )
            .toBe(true);
          await continuity(true);
          await expect(share).toHaveAttribute('aria-pressed', 'true');
          await expect(share).toContainText('หยุดแชร์');
          step = 'screen share off';
          await share.click();
          await expect(share).toHaveAttribute('aria-pressed', 'false');
          await expect(call(other).locator('.stage video')).toHaveCount(0);
          await continuity(false);
          expect(service.errors).toEqual([]);
          step = 'back to mesh at eight';
          await pages.pop()!.context().close();
          await expect(call(owner).getByText(/คอลกลุ่มใหญ่ \(SFU\)/)).toHaveCount(0);
          await expect
            .poll(() => Promise.all(pages.map((p) => sounds(p))), { timeout: 30000 })
            .toEqual(
              pages.map(() => ({ receiving: 7, audible: 7, playing: 7, forwarded: 0, direct: 7, pcs: 7, mics: 7 })),
            );
          step = 'release all SFU links before rejoining';
          // The Worker retries each revocation once, and every provider call may take 8s. On a slow shared runner the
          // 16 closes after the ninth person leaves queue behind the fixture page, so 6.5s was shorter than the product's
          // own bound. CI failures showed zero tracks left a moment after this wait gave up.
          await expect.poll(service.remaining, { timeout: 25000 }).toBe(0);
          // Cross the threshold again with working direct links. A cold start alone cannot exercise this handoff.
          step = 'crossing the threshold again';
          const returning = await join('ลม', invitation);
          pages.push(returning);
          await returning.getByRole('button', { name: 'คอลรวมทั้งบ้าน' }).click();
          await full();
          await full(await Promise.all(pages.map(sample)));
          expect(service.errors).toEqual([]);
          expect(errors).toEqual([]);
        })(),
        deadline,
      ]);
    } catch (err) {
      failure = { cause: err };
      console.log('sfu-local step', step);
      for (const seq of signals) console.log('SFU commands', seq.join(' '));
      const counters = await bounded('diagnostics', service.stats(), 2000).catch(() => 'unavailable');
      console.log('Local SFU counters', counters, service.errors);
    } finally {
      clearTimeout(stop);
      try {
        try {
          await bounded('closing participants', closePeople(), 10000);
          await expect.poll(service.remaining, { timeout: 25000, message: 'release every SFU link' }).toBe(0);
        } finally {
          await bounded('closing provider', service.close(), 5000);
        }
      } catch (cleanupError) {
        if (failure) console.log('SFU cleanup also failed after', step);
        failure ??= { cause: cleanupError };
      }
    }
    if (failure) throw failure.cause;
  });
