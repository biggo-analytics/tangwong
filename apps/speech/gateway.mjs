import { failure, handler, reply, TYPE } from './http.mjs';

const JSON_TYPE = 'application/json';
const JSON_LIMIT = 65536;
const KINDS = ['work', 'done', 'pending', 'next', 'help'];
// Mirror the bridge's independent limits per Worker isolate. The bridge enforces the global caps.
const MAX_AUDIO = 32;
const MAX_SUMMARIES = 2;

async function readJson(message) {
  const length = message.headers.get('content-length');
  if (!message.body || (length !== null && (!/^\d+$/.test(length) || Number(length) > JSON_LIMIT))) {
    await message.body?.cancel();
    throw Error('size');
  }
  const buf = new Uint8Array(JSON_LIMIT);
  let offset = 0;
  for await (const bytes of message.body) {
    if (offset + bytes.byteLength > JSON_LIMIT) throw Error('size');
    buf.set(bytes, offset);
    offset += bytes.byteLength;
  }
  // A compressed upstream response may advertise the size before automatic decoding.
  if (length !== null && !message.headers.has('content-encoding') && Number(length) !== offset) throw Error('size');
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buf.subarray(0, offset)));
}

function clipsOf(data) {
  if (!Array.isArray(data?.clips) || !data.clips.length || data.clips.length > 96) return null;
  const clips = [];
  let total = 0;
  for (const c of data.clips) {
    if (
      !c ||
      c.id !== clips.length + 1 ||
      !Number.isInteger(c.speaker) ||
      c.speaker < 1 ||
      c.speaker > 96 ||
      typeof c.text !== 'string' ||
      c.text.length > 500 ||
      !c.text.trim()
    )
      return null;
    total += c.text.length;
    if (total > 12000) return null;
    clips.push({ id: c.id, speaker: c.speaker, text: c.text });
  }
  return clips;
}

// Credentials, destination and requests originate solely in the private speech service.
export function gateway(send = fetch) {
  let audio = 0;
  let summaries = 0;
  return async function route(request, env) {
    const { pathname, search } = new URL(request.url);
    const fallback = (req) => env.SPEECH.getByName('shared').fetch(req);
    const summary = pathname === '/summarize';
    if (search) return failure(404);
    if (pathname === '/health' && request.method === 'GET') return fallback(request);
    if (!summary && pathname !== '/transcribe') return failure(404);
    const configured =
      /^https:\/\/[a-z0-9.-]+\/internal\/tangwong\/v1$/.test(env.ASR_GATEWAY_URL ?? '') &&
      typeof env.ASR_GATEWAY_TOKEN === 'string' &&
      /^[!-~]{64,}$/.test(env.ASR_GATEWAY_TOKEN);
    async function post(body, type, ms) {
      const response = await send(env.ASR_GATEWAY_URL + pathname, {
        method: 'POST',
        redirect: 'manual',
        headers: {
          'Content-Type': type,
          'User-Agent': 'TangWong-Speech/1.0',
          Authorization: `Bearer ${env.ASR_GATEWAY_TOKEN}`,
        },
        body,
        signal: AbortSignal.timeout(ms),
      });
      if (
        response.status !== 200 ||
        response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== JSON_TYPE
      ) {
        await response.body?.cancel();
        throw Error('unavailable');
      }
      return readJson(response);
    }
    if (summary) {
      if (
        request.method !== 'POST' ||
        request.headers.get('content-type') !== JSON_TYPE ||
        request.headers.has('content-encoding')
      )
        return failure(400);
      if (!configured) return failure(503);
      if (summaries >= MAX_SUMMARIES) return failure(429);
      summaries++;
      try {
        const clips = clipsOf(await readJson(request).catch(() => null));
        if (!clips) return failure(400);
        const result = await post(JSON.stringify({ clips }), JSON_TYPE, 38000);
        if (!Array.isArray(result?.points) || result.points.length > 48) return failure(503);
        // Do not pass model-generated wording or unrelated metadata back through the binding.
        const points = [];
        for (const { clip, kind, text } of result.points) {
          if (
            !Number.isInteger(clip) ||
            !KINDS.includes(kind) ||
            typeof text !== 'string' ||
            !text.trim() ||
            text.length > 180 ||
            !clips[clip - 1]?.text.includes(text)
          )
            return failure(503);
          points.push({ clip, kind, text });
        }
        return reply({ points });
      } catch {
        return failure(503);
      } finally {
        summaries--;
      }
    }
    // During a staggered rollout previous Worker versions continue using their original provider.
    // If at capacity, hand off the untouched stream to the independently bounded Paxa container.
    if (!configured || request.headers.get('X-Speech-Engine') !== 'gpu-v1' || audio >= MAX_AUDIO)
      return fallback(request);
    audio++;
    try {
      return await handler(async (pcm) => {
        try {
          const result = await post(pcm, TYPE, 6500);
          if (typeof result?.text === 'string' && result.text.length <= 500) {
            // Private binding only. The release probe must distinguish a GPU result from a successful fallback.
            const response = reply({ text: result.text });
            response.headers.set('X-Speech-Engine', 'gpu-v1');
            return response;
          }
        } catch {
          /* A busy, unavailable or malformed upstream must not interrupt the call. */
        }
        return fallback(
          new Request('https://speech.internal/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': TYPE },
            body: pcm,
          }),
        );
      })(request);
    } finally {
      audio--;
    }
  };
}
