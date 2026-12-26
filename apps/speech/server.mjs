import { createServer } from 'node:http';
import { failure, handler, reply } from './http.mjs';
import { samples } from './pcm.mjs';

// Only the offline benchmark supplies a monotonic clock and a duration counter.
// Start queue time once the entire body is validated, not at connection arrival.
export function recognizer(engine, decode = samples, timing) {
  // Serialize inference on the single CPU backend. A failed job does not poison the tail.
  let tail = Promise.resolve();
  return handler(async (bytes) => {
    if (!bytes) return reply({ ok: true });
    const until = Date.now() + 8000;
    const queued = timing?.now();
    const result = tail.then(async () => {
      if (Date.now() >= until) return failure(429);
      const start = timing?.now();
      const audio = decode(bytes);
      const decoded = timing?.now();
      const { text } = await engine.transcribe(audio);
      if (typeof text !== 'string') return failure(503);
      timing?.record(start - queued, decoded - start, timing.now() - decoded);
      return reply({ text });
    });
    tail = result.then(
      () => {},
      () => {},
    );
    return result;
  });
}

export function server(engine, decode, timing) {
  const handle = recognizer(engine, decode, timing);
  const http = createServer(
    { requestTimeout: 10000, headersTimeout: 5000, keepAliveTimeout: 2000 },
    async (req, res) => {
      try {
        const result = await handle({
          method: req.method,
          url: req.url,
          headers: new Headers(req.headers),
          body: req.iterator({ destroyOnReturn: false }),
        });
        res.writeHead(result.status, Object.fromEntries(result.headers));
        res.end(Buffer.from(await result.arrayBuffer()));
      } catch {
        res.destroy();
      } finally {
        req.resume();
      }
    },
  );
  http.maxConnections = 16;
  return http;
}
