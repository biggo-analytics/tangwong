// A temporary remote binding avoids a public health route or real microphones.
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

// The baseline release gate works even when the optional GPU gateway is disabled.
const verifyGPU = process.env.SPEECH_PROBE_GPU === '1';
const expected = [
  { kind: 'done', text: 'วันนี้ทำระบบประชุมเสร็จแล้ว', topic: 'ประชุม' },
  { kind: 'next', text: 'พรุ่งนี้จะทดสอบอีกครั้ง', topic: 'ทดสอบ' },
  { kind: 'help', text: 'ต้องการคนช่วยตรวจเอกสาร', topic: 'เอกสาร' },
];

async function recognize(speech, gpu) {
  const headers = { 'Content-Type': 'application/octet-stream' };
  if (gpu) headers['X-Speech-Engine'] = 'gpu-v1';
  const res = await speech.fetch('https://speech.internal/transcribe', { method: 'POST', headers, body });
  const engine = res.headers.get('X-Speech-Engine');
  return res.ok && engine === (gpu ? 'gpu-v1' : null) && typeof (await res.json()).text === 'string';
}

async function summarize(speech) {
  const text = expected.map((p) => p.text).join('');
  const res = await speech.fetch('https://speech.internal/summarize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ format: 'recap', clips: [{ id: 1, speaker: 1, text }] }),
  });
  if (!res.ok) return false;
  const { recap: points, partial } = await res.json();
  return (
    !partial &&
    Array.isArray(points) &&
    points.length === expected.length &&
    expected.every((e) =>
      points.some((p) => p.clips.length === 1 && p.clips[0] === 1 && p.kind === e.kind && p.text.includes(e.topic)),
    )
  );
}

let stage;
async function probe() {
  stage = 'binding';
  const proxy = await getPlatformProxy({ configPath, persist: false });
  try {
    stage = 'Paxa';
    if (!(await recognize(proxy.env.SPEECH, false))) return false;
    if (!verifyGPU) return true;
    stage = 'GPU';
    if (!(await recognize(proxy.env.SPEECH, true))) return false;
    stage = 'Thai summary';
    return await summarize(proxy.env.SPEECH);
  } finally {
    await proxy.dispose();
  }
}

// A new deployment can take time to propagate. Never log response bodies, proxy credentials or audio.
for (let i = 1; ; i++) {
  if (await probe().catch(() => false)) {
    console.log(verifyGPU ? 'Private Paxa, GPU and Thai summary probes passed.' : 'Private Paxa probe passed.');
    break;
  }
  if (i >= 10) throw new Error(`Private speech probe failed (${stage})`);
  console.log(`Waiting for the private speech service (${stage}).`);
  await wait(8000);
}
