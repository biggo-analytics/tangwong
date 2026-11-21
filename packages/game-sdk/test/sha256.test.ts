import fc from 'fast-check';
import { expect, it } from 'vitest';
import { sha256Hex } from '../src/sha256';

const webSha = async (s: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');

it('matches published test vectors', () => {
  expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  expect(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe(
    '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
  );
});

it('matches WebCrypto for arbitrary strings, including Thai text and multi-block input', async () => {
  await fc.assert(
    fc.asyncProperty(fc.string({ unit: 'binary', maxLength: 300 }), async (s) => {
      expect(sha256Hex(s)).toBe(await webSha(s));
    }),
    { numRuns: 250 },
  );
  const long = 'ตั้งวงใต้ถุน'.repeat(200);
  expect(sha256Hex(long)).toBe(await webSha(long));
});
