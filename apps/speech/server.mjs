import { createServer } from 'node:http';
import { failure, handler, reply } from './http.mjs';

function samples(bytes) {
  const pcm = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const audio = new Float32Array(bytes.byteLength / 2);
  for (let i = 0; i < audio.length; i++) audio[i] = pcm.getInt16(i * 2, true) / 32768;
  return audio;
}

export function recognizer(engine) {
  // Serialize inference on the single CPU backend. A failed job does not poison the tail.
  let tail = Promise.resolve();
  return handler(async (bytes) => {
    if (!bytes) return reply({ ok: true });
    const until = Date.now() + 8000;
    const result = tail.then(async () => {
      if (Date.now() >= until) return failure(429);
      const { text } = await engine.transcribe(samples(bytes));
      return typeof text === 'string' ? reply({ text }) : failure(503);
    });
    tail = result.then(
      () => {},
      () => {},
    );
    return result;
  });
}

export function server(engine) {
  const handle = recognizer(engine);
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
