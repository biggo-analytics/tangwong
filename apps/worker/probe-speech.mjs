// Run inside the release workflow only. A temporary remote binding avoids a public health route or real microphones.
import { mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { getPlatformProxy } from 'wrangler';

const configPath = '.wrangler/speech-probe.json';
mkdirSync('.wrangler', { recursive: true });
writeFileSync(
  configPath,
  JSON.stringify({
    name: 'tangwong-speech-probe',
    compatibility_date: '2026-08-01',
    services: [{ binding: 'SPEECH', service: 'tangwong-speech', remote: true }],
  }),
);
const body = new Uint8Array(32000);
const samples = new DataView(body.buffer);
for (let i = 0; i < 16000; i++) samples.setInt16(2 * i, 1000 * Math.sin(i / 16), true);

async function probe() {
  const proxy = await getPlatformProxy({ configPath, persist: false });
  try {
    const res = await proxy.env.SPEECH.fetch('https://speech.internal/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body,
    });
    return res.ok && typeof (await res.json()).text === 'string';
  } finally {
    await proxy.dispose();
  }
}

// A new deployment can take time to propagate. Never log response bodies, proxy credentials or audio.
for (let i = 1; ; i++) {
  if (await probe().catch(() => false)) {
    console.log('Private speech service recognized a synthetic request.');
    break;
  }
  if (i >= 10) throw new Error('Private speech probe failed');
  console.log('Waiting for the speech service to become ready.');
  await wait(8000);
}
