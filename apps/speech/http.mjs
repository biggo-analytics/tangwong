// Shared by the private Worker and the Node container. No speaker, house or cookie
// needs to cross this boundary. 16 kHz mono PCM16LE, 100 ms to 10 seconds.
export const MIN = 3200;
export const MAX = 320000;
const LIMIT = 8;
export const TYPE = 'application/octet-stream';

export const reply = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
export const failure = (status) => reply({ ok: false }, status);

/** Bound active bodies and jobs before reading any bytes, including chunked uploads. */
export function handler(run) {
  let active = 0;
  return async ({ method, url, headers, body }) => {
    if (active >= LIMIT) return failure(429);
    active++;
    try {
      const parsed = new URL(url, 'http://container');
      const path = parsed.pathname + parsed.search;
      if (path === '/health' && method === 'GET') return await run(null);
      if (path !== '/transcribe' || method !== 'POST') return failure(404);
      if (headers.get('content-type') !== TYPE || headers.has('content-encoding')) return failure(415);
      const length = headers.get('content-length');
      if (length !== null && Number(length) > MAX) return failure(413);
      if (!body) return failure(400);
      const bytes = new Uint8Array(MAX);
      let size = 0;
      for await (const chunk of body) {
        if (size + chunk.byteLength > MAX) return failure(413);
        bytes.set(chunk, size);
        size += chunk.byteLength;
      }
      if (size < MIN || size % 2 || (length !== null && Number(length) !== size)) return failure(400);
      return await run(bytes.subarray(0, size));
    } catch {
      return failure(503);
    } finally {
      active--;
    }
  };
}
