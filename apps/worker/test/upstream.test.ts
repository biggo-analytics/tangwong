import { afterEach, expect, it, vi } from 'vitest';
import { providerJson, providerStatus } from '../src/upstream';

afterEach(() => vi.restoreAllMocks());

const endpoint = 'https://provider.invalid';
const max = 128 * 1024;

it('applies a deadline, refuses to follow redirects and cancels unneeded response bodies', async () => {
  const cancel = vi.fn();
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(
      async () => new Response(new ReadableStream({ cancel }), { status: 307, headers: { Location: '/elsewhere' } }),
    );
  expect(await providerStatus(endpoint, { method: 'POST' })).toBe(307);
  expect(await providerJson(endpoint)).toEqual({ ok: false, status: 307, data: null });
  expect(cancel).toHaveBeenCalledTimes(2);
  expect(fetch).toHaveBeenCalledTimes(2);
  for (const [, init] of fetch.mock.calls) {
    expect(init?.redirect).toBe('manual');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  }
});

it('rejects large advertised sizes and cancels a stream which exceeds the limit without a length header', async () => {
  const cancel = vi.fn();
  const big = new ReadableStream({
    start(c) {
      c.enqueue(new Uint8Array(max).fill(32));
      c.enqueue(new Uint8Array([32]));
    },
    cancel,
  });
  vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response(big))
    .mockResolvedValueOnce(
      new Response(new ReadableStream({ cancel }), { headers: { 'Content-Length': String(max + 1) } }),
    );
  expect((await providerJson(endpoint)).data).toBeNull();
  expect((await providerJson(endpoint)).data).toBeNull();
  expect(cancel).toHaveBeenCalledTimes(2);
});

it('accepts JSON exactly at the limit, with a Thai character split across chunks', async () => {
  const value = new TextEncoder().encode('{"title":"ไทย"}');
  const stream = new ReadableStream({
    start(c) {
      c.enqueue(value.slice(0, 11));
      c.enqueue(value.slice(11));
      c.enqueue(new Uint8Array(max - value.length).fill(32));
      c.close();
    },
  });
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(stream));
  expect((await providerJson(endpoint)).data).toEqual({ title: 'ไทย' });
});
