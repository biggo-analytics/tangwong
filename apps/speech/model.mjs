import { readFile } from 'node:fs/promises';
import { Engine } from '@paxalabs/poopeyasr/engine';

export async function load() {
  const config = JSON.parse(await readFile('config.json', 'utf8'));
  const file = await readFile('model.int8.safetensors');
  return Engine.create(config, file.buffer.slice(file.byteOffset, file.byteOffset + file.length), 'cpu');
}
