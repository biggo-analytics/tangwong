import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { MAX, MIN } from './http.mjs';
import { samples } from './pcm.mjs';
import { reference } from './reference.mjs';

test('the private converter has no host imports and enforces the HTTP size limits itself', () => {
  const module = new WebAssembly.Module(readFileSync(new URL('./dist/pcm.wasm', import.meta.url)));
  assert.deepEqual(WebAssembly.Module.imports(module), []);
  const { exports: pcm } = new WebAssembly.Instance(module);
  assert.equal(pcm.capacity(), MAX);
  for (const size of [0, MIN - 2, MIN + 1, MAX - 1, MAX + 2, 0xffffffff]) assert.equal(pcm.pcm16le(size), 0);
  for (const size of [MIN, MIN + 2, MAX - 2, MAX]) assert.equal(pcm.pcm16le(size), size / 2);
  for (const size of [0, MIN - 2, MIN + 1, MAX - 1, MAX + 2])
    assert.throws(() => samples(Buffer.alloc(size)), RangeError);
});

test('every 16-bit pattern matches the old decoder at an odd byte offset', () => {
  const backing = Buffer.alloc(2 * 65536 + 2, 0xaa);
  const input = backing.subarray(1, -1);
  for (let i = 0; i < 65536; i++) input.writeUInt16LE(i, 2 * i);
  const original = Buffer.from(backing);
  assert.deepEqual(samples(input), reference(input));
  assert.deepEqual(backing, original);
});

test('a short clip cannot see or change a previous long clip and vice versa', () => {
  const long = new Uint8Array(MAX).fill(0x80);
  const first = samples(long);
  const second = samples(new Uint8Array(MIN));
  assert.equal(first.buffer.byteLength, MAX * 2);
  assert.equal(second.buffer.byteLength, MIN * 2);
  assert.notEqual(first.buffer, second.buffer);
  assert.deepEqual(first, reference(long));
  assert.deepEqual(second, new Float32Array(MIN / 2));
  second.fill(1);
  assert.deepEqual(samples(new Uint8Array(MAX)), new Float32Array(MAX / 2));
  assert.deepEqual(first, reference(long));
});
