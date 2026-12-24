import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

/**
 * A test seam (the page's own code is untouched): everything that reaches an AudioContext's speakers also feeds one
 * AnalyserNode, so the page can say how loud its Web Audio output really was.
 */
const TAP = `(() => {
  const taps = new Map();
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (target, ...rest) {
    const ctx = this.context;
    if (target === ctx.destination) {
      if (!taps.has(ctx)) {
        const an = ctx.createAnalyser();
        an.fftSize = 2048;
        taps.set(ctx, an);
      }
      connect.call(this, taps.get(ctx));
    }
    return connect.call(this, target, ...rest);
  };
  window.__peak = async (ms) => {
    const end = performance.now() + ms;
    let peak = 0;
    const buf = new Float32Array(2048);
    while (performance.now() < end) {
      for (const an of taps.values()) {
        an.getFloatTimeDomainData(buf);
        for (const v of buf) peak = Math.max(peak, Math.abs(v));
      }
      await new Promise((r) => setTimeout(r, 40));
    }
    return { peak, contexts: taps.size };
  };
})();`;

const peak = (p: Page, ms = 2500) =>
  p.evaluate(
    (t) => (window as unknown as { __peak(ms: number): Promise<{ peak: number; contexts: number }> }).__peak(t),
    ms,
  );

async function menu(page: Page, name: RegExp | string) {
  await page.getByRole('button', { name: 'อื่น ๆ', exact: true }).click();
  await page.getByRole('button', { name }).or(page.getByRole('switch', { name })).click();
}

test('a friend pushed past the usual level is still heard (and deafen silences it)', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเสียงดัง', TAP);
  await a.getByRole('button', { name: 'ไมค์', exact: true }).click();
  await b.getByRole('button', { name: 'ไมค์', exact: true }).click();
  await expect(b.locator('#wc')).toHaveAttribute('data-hearing', /^\d+$/);
  await expect
    .poll(() => b.evaluate(() => [...document.querySelectorAll<HTMLAudioElement>('.rtc-audio audio')].length))
    .toBe(1);

  // 100% on the slider = twice the usual level, which an audio element cannot do: the voice goes through Web Audio
  await menu(b, /^ปรับความดังเสียง/);
  const dialog = b.getByRole('dialog', { name: 'ปรับความดังเสียง' });
  await dialog.getByRole('slider', { name: 'เสียงเพื่อน' }).fill('100');
  await dialog.getByRole('button', { name: 'เสร็จแล้ว' }).click();
  await expect
    .poll(async () => (await peak(b, 800)).contexts, { message: 'the voice is wired into a Web Audio context' })
    .toBeGreaterThan(0);

  // the signal really arrives (the fake microphone beeps), so the friend did not go silent
  await expect.poll(async () => (await peak(b)).peak, { timeout: 30_000 }).toBeGreaterThan(0.001);

  // the same slider at 0% is silent
  await menu(b, /^ปรับความดังเสียง/);
  await b.getByRole('dialog', { name: 'ปรับความดังเสียง' }).getByRole('slider', { name: 'เสียงเพื่อน' }).fill('0');
  await b.getByRole('dialog', { name: 'ปรับความดังเสียง' }).getByRole('button', { name: 'เสร็จแล้ว' }).click();
  await expect.poll(async () => (await peak(b, 1500)).peak, { timeout: 15_000 }).toBeLessThan(0.0005);

  // back to loud, then deafen: nothing is heard even though the voice goes through Web Audio
  await menu(b, /^ปรับความดังเสียง/);
  await b.getByRole('dialog', { name: 'ปรับความดังเสียง' }).getByRole('slider', { name: 'เสียงเพื่อน' }).fill('100');
  await b.getByRole('dialog', { name: 'ปรับความดังเสียง' }).getByRole('button', { name: 'เสร็จแล้ว' }).click();
  await expect.poll(async () => (await peak(b)).peak, { timeout: 30_000 }).toBeGreaterThan(0.001);
  await menu(b, /^ปิดเสียงคนอื่นทั้งหมด/);
  await expect.poll(async () => (await peak(b, 1500)).peak, { timeout: 15_000 }).toBeLessThan(0.0005);
  expect(errors).toEqual([]);
});
