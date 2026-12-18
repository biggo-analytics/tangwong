import type { Context } from 'hono';
import * as v from 'valibot';
import { member, space } from './access';
import { type App, body, fail } from './http';

export const SPEECH_TTL = 24 * 60 * 60 * 1000;
const metadata = v.object({
  sid: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(65535)),
  room: v.pipe(v.string(), v.regex(/^(meet|rm[1-9]\d{0,14})$/)),
  clip: v.pipe(v.string(), v.uuid()),
  age: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(90000)),
});
export type ClipHeader = v.InferOutput<typeof metadata>;

// A local Wrangler placeholder binding must never silently enable capture.
export const speechAvailable = (env: Env) => Boolean(env.SPEECH && env.CF_VERSION_METADATA?.tag);

export async function meetingSpeech(c: Context<App>) {
  const { s, id } = await member(c);
  const parsed = v.safeParse(metadata, {
    sid: Number(c.req.header('X-Meeting-Session')),
    room: c.req.header('X-Meeting-Room'),
    clip: c.req.header('X-Meeting-Clip'),
    age: Number(c.req.header('X-Meeting-Age')),
  });
  if (!parsed.success) throw fail(400, 'invalid');
  const payload =
    c.req.header('Content-Type') === 'application/octet-stream'
      ? await c.req.arrayBuffer()
      : (await body(c, v.object({ text: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(500)) }))).text;
  if (
    typeof payload !== 'string' &&
    (payload.byteLength < 3200 || payload.byteLength > 320000 || payload.byteLength % 2)
  )
    throw fail(400, 'invalid');
  const status = await space(c, id).meetingSpeech(s.uid, parsed.output, payload);
  if (status === 403) throw fail(403, 'not_allowed');
  if (status === 429) throw fail(429, 'speech_busy');
  if (status !== 200) throw fail(503, 'speech_unavailable');
  return c.json({ ok: true });
}

export async function transcribeClip(service: Fetcher, pcm: ArrayBuffer): Promise<string | null> {
  try {
    const res = await service.fetch('https://speech.internal/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: pcm,
      signal: AbortSignal.timeout(45000),
    });
    if (!res.ok) return null;
    const decoded = v.safeParse(v.object({ text: v.string() }), await res.json());
    return decoded.success ? decoded.output.text : null;
  } catch {
    return null;
  }
}
