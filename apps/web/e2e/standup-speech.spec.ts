import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { closePeople, pickRoomItem, twoInHouse } from './helpers';

// Keep the model and worker intercepts independent of the shell service worker.
test.use({ serviceWorkers: 'block' });
test.afterEach(closePeople);

// With TW_ASR_FIXTURE_DIR, use the real package worker + checked weights and loop a synthetic Thai WAV.
// CI needs neither the 57 MB model nor network access. Only the recognizer worker is simulated there.
const fixtures = process.env.TW_ASR_FIXTURE_DIR;
const setup = (wav: string) => {
  // Feed the Thai recording into the local meter in its own context. A virtual
  // MediaStreamDestination in a second AudioContext can be auto-muted by WebKit.
  const local = new WeakMap<MediaStream, AudioBuffer>();
  const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (options) => {
    const stream = await capture(options);
    if (options?.audio) {
      const bytes = Uint8Array.from(atob(wav), (c) => c.charCodeAt(0));
      local.set(stream, await new OfflineAudioContext(1, 1, 16000).decodeAudioData(bytes.buffer));
    }
    return stream;
  };
  const original = AudioContext.prototype.createMediaStreamSource;
  AudioContext.prototype.createMediaStreamSource = function (stream) {
    const buffer = local.get(stream);
    if (!buffer) return original.call(this, stream);
    const speech = this.createBufferSource();
    speech.buffer = buffer;
    speech.loop = true;
    speech.start();
    return speech as unknown as MediaStreamAudioSourceNode;
  };
};

test('only my own turn can produce a private draft, shared only after review and save', async ({ browser }) => {
  const errors: string[] = [];
  const wav = fixtures ? readFileSync(join(fixtures, 'thai.wav')).toString('base64') : '';
  const { a, b } = await twoInHouse(
    browser,
    errors,
    'บ้านทดสอบถอดเสียง',
    wav ? `(${setup.toString()})(${JSON.stringify(wav)})` : undefined,
  );
  const requests: string[] = [];
  const weights = 'https://weights.paxalabs.com/paxa-poopeyasr-50m/';
  await a.context().route(`${weights}**`, (route) => {
    const req = route.request();
    const file = req.url().slice(weights.length);
    requests.push(`${req.method()} ${file}`);
    if (!fixtures || !['config.json', 'model.int8.safetensors'].includes(file)) return route.abort();
    return route.fulfill({ path: join(fixtures, file), headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  if (!fixtures) {
    await a.evaluate(async (base) => {
      const cache = await caches.open('paxa-poopeyasr');
      await cache.put(`${base}config.json`, new Response('{}'));
      await cache.put(`${base}model.int8.safetensors`, new Response('test'));
    }, weights);
    await a.context().route('**/assets/worker-*.js', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        body: `onmessage = ({data}) => {
        if (data.type === 'load') postMessage({ type:'ready', device:'cpu' });
        if (data.type === 'feed' || data.type === 'finish') {
          const sound = data.type === 'feed' && data.wav.some(v => Math.abs(v) > 0.01);
          postMessage({ type:'result', id:data.id, transcript: sound ? {text:'วันนี้จะทำระบบ'} : undefined });
        }
      };`,
      }),
    );
  }
  // Join from the map first so the initial state is deterministic. Entering directly in
  // online mode would open the device asynchronously while the test is toggling it.
  await pickRoomItem(a.locator('.meetcard'), 'นั่งในห้อง');
  await a.getByRole('region', { name: 'ห้องประชุม (ในห้อง)' }).getByRole('button', { name: 'ออนไลน์' }).click();
  const room = a.getByRole('region', { name: 'ห้องประชุม', exact: true });
  // Two tabs competing for the same capture device can mute the first one in WebKit.
  // Let the second participant advance the meeting from the map with their mic off.
  await pickRoomItem(b.locator('.meetcard'), 'นั่งในห้อง');
  const other = b.getByRole('region', { name: 'ห้องประชุม (ในห้อง)' });
  await expect(room).toContainText('2 คนในห้อง');
  expect(requests).toEqual([]);
  await room.getByRole('button', { name: 'เตรียมถอดเสียง' }).click();
  const start = room.getByRole('button', { name: 'เริ่มถอดเสียง' });
  await expect(start).toBeDisabled({ timeout: 30000 });
  expect(requests).toEqual(fixtures ? ['GET config.json', 'GET model.int8.safetensors'] : []);
  await room.getByLabel('วันนี้จะทำอะไร').fill('งานเช้า');
  await room.locator('.su-order').getByRole('button', { name: 'ต้น', exact: true }).click();
  await room.getByRole('button', { name: /เริ่ม Daily standup/ }).click();
  await expect(room.locator('.su-now')).toContainText('ต้น (คุณ)');
  const mic = room.getByRole('button', { name: 'ไมค์', exact: true });
  await a.bringToFront();
  await expect(mic).toHaveAttribute('aria-pressed', 'false');
  await expect(start).toBeDisabled();
  await mic.click();
  await expect(start).toBeEnabled();
  await start.click();
  const draft = room.getByLabel(/ร่างส่วนตัว/);
  await expect(draft).toHaveValue(/ระบบ/, { timeout: 25000 });
  await expect(draft).not.toBeEditable();
  await mic.click();
  await expect(draft).toBeEditable();
  await expect(start).toBeDisabled();
  await mic.click();
  await expect(start).toBeEnabled();
  await start.click();
  await expect(draft).not.toBeEditable();
  await other.getByRole('button', { name: 'คนถัดไป' }).click();
  await expect(start).toBeDisabled();
  await expect(draft).toBeEditable();
  await expect(mic).toHaveAttribute('aria-pressed', 'true');
  // Nothing is silently cut at the existing field limit. Only the selected excerpt is moved.
  await draft.fill('งาน'.repeat(110));
  await room.getByRole('button', { name: 'เพิ่มในอัปเดต' }).click();
  await expect(room.getByText(/ข้อความรวมเกิน 300/)).toBeVisible();
  await draft.fill('รอตรวจ ทดสอบระบบช่วงเย็น');
  await draft.evaluate((area: HTMLTextAreaElement) => area.setSelectionRange(0, 'รอตรวจ '.length));
  await room.getByRole('button', { name: 'เพิ่มในอัปเดต' }).click();
  await expect(room.getByLabel('ทำอะไรไปแล้ว')).toHaveValue('รอตรวจ');
  await other.getByRole('button', { name: 'จบสแตนด์อัป' }).click();
  await expect(draft).toHaveValue('ทดสอบระบบช่วงเย็น');
  await room.getByLabel('เพิ่มร่างในช่อง').selectOption('1');
  await room.getByRole('button', { name: 'เพิ่มในอัปเดต' }).click();
  await expect(room.getByLabel('วันนี้จะทำอะไร')).toHaveValue('งานเช้า\nทดสอบระบบช่วงเย็น');
  await expect(other).not.toContainText('ทดสอบระบบช่วงเย็น');
  await room.getByRole('button', { name: 'บันทึกอัปเดต' }).click();
  await expect(other.locator('.su-card')).toContainText('ทดสอบระบบช่วงเย็น');
  expect(requests).toEqual(fixtures ? ['GET config.json', 'GET model.int8.safetensors'] : []);
  // Remounting the panel only reloads the cached model, and starts with an empty private buffer.
  await room.getByRole('tab', { name: 'วาระ' }).click();
  await room.getByRole('tab', { name: 'สแตนด์อัป' }).click();
  await room.getByRole('button', { name: 'เตรียมถอดเสียง' }).click();
  await expect(start).toBeDisabled({ timeout: 30000 });
  await expect(draft).toHaveCount(0);
  expect(requests).toEqual(fixtures ? ['GET config.json', 'GET model.int8.safetensors'] : []);
  expect(errors).toEqual([]);
});
