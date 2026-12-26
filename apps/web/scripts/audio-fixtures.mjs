import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { transformWithOxc } from 'vite';

const dataUrl = (source) => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const source = readFileSync(new URL('../src/lib/capture-audio.ts', import.meta.url), 'utf8');
const dist = dirname(createRequire(import.meta.url).resolve('@paxalabs/poopeyasr'));
export const fixtures = {
  adapter: dataUrl((await transformWithOxc(source, 'capture-audio.ts')).code),
  reference: dataUrl(readFileSync(join(dist, 'microphone.js'))),
  binary: readFileSync(new URL('../src/lib/generated/audio.wasm', import.meta.url)).toString('base64'),
};
