import { failure, handler, reply, TYPE } from './http.mjs';

export const IDLE_MS = 120000;

export function backend(container, wait) {
  let ready;
  async function start() {
    if (!container.running) {
      container.start({
        image: container.images.base,
        instance: { vcpu: 1, memoryMib: 2048, diskMb: 4000 },
        enableInternet: false,
      });
      await container.setInactivityTimeout(IDLE_MS);
    }
    const port = container.getTcpPort(8080);
    const deadline = Date.now() + 8000;
    do {
      try {
        const response = await port.fetch('http://container/health', { signal: AbortSignal.timeout(750) });
        await response.body?.cancel();
        if (response.ok) return port;
      } catch {
        // The container may have started before the model and HTTP listener are ready.
      }
      await wait(200);
    } while (Date.now() < deadline && container.running);
    throw new Error('Speech unavailable');
  }

  return handler(async (pcm) => {
    // Share only the cold start. No audio or response is shared between requests.
    ready ??= start().finally(() => {
      ready = undefined;
    });
    const port = await ready;
    if (!pcm) return reply({ ok: true });
    const response = await port.fetch('http://container/transcribe', {
      method: 'POST',
      headers: { 'content-type': TYPE },
      body: pcm,
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return failure(response.status === 429 ? 429 : 503);
    }
    const { text } = await response.json();
    return typeof text === 'string' ? reply({ text }) : failure(503);
  });
}
