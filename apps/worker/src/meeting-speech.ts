import { MEETING_GPU_CAPABILITY, MEETING_SPEECH_TTL_MS, UNDO_MS } from '@tangwong/protocol';
import type { Context } from 'hono';
import * as v from 'valibot';
import { member, space } from './access';
import { type App, body, fail } from './http';
import { wasm } from './wasm';

export const SPEECH_TTL = MEETING_SPEECH_TTL_MS;

/** A room can still be restored at exactly UNDO_MS. Deleted rooms need no further builder activity to expire. */
export function speechDeadline(sql: SqlStorage): number | null {
  const oldest = sql.exec<{ at: number | null }>('SELECT MIN(at) AS at FROM meeting_speech').one().at;
  if (oldest === null) return null;
  const deleted = sql
    .exec<{ at: number | null }>(
      `SELECT MIN(deleted_at) AS at FROM rooms r WHERE deleted_at IS NOT NULL
       AND EXISTS (SELECT 1 FROM meeting_speech s WHERE s.room='rm'||r.id)`,
    )
    .one().at;
  return wasm.retention_deadline(oldest, SPEECH_TTL, deleted ?? Infinity, UNDO_MS);
}

export function expireSpeech(sql: SqlStorage, now: number) {
  sql.exec('DELETE FROM meeting_speech WHERE at <= ?', now - SPEECH_TTL);
  sql.exec("DELETE FROM meeting_speech WHERE room IN (SELECT 'rm'||id FROM rooms WHERE deleted_at < ?)", now - UNDO_MS);
}

export type SpeechBudget = { since: number; clips: number; bytes: number };
/** What a character of text costs in that budget: 4,000 of them are the 80 seconds of sound a minute may hold. */
export const TEXT_AS_BYTES = 640;

/** Charge even rejected clips, including text-only requests and retries while busy. */
export function chargeSpeech(budget: SpeechBudget, now: number, size: number): boolean {
  const flags = wasm.speech_budget(now - budget.since, budget.clips, budget.bytes, size);
  if (flags & 1) {
    budget.since = now;
    budget.clips = 0;
    budget.bytes = 0;
  }
  budget.clips++;
  budget.bytes += size;
  return !!(flags & 2);
}

const metadata = v.object({
  sid: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(65535)),
  room: v.pipe(v.string(), v.regex(/^(meet|rm[1-9]\d{0,14})$/)),
  clip: v.pipe(v.string(), v.uuid()),
  age: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(90000)),
  gpu: v.optional(v.boolean()),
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
    // Older open tabs disclose only Paxa. Unknown capabilities must stay on that path too.
    gpu: c.req.header('X-Meeting-ASR') === MEETING_GPU_CAPABILITY,
  });
  if (!parsed.success) throw fail(400, 'invalid');
  const payload =
    c.req.header('Content-Type') === 'application/octet-stream'
      ? await c.req.arrayBuffer()
      : (await body(c, v.object({ text: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(500)) }))).text;
  if (typeof payload !== 'string' && !wasm.speech_pcm(payload.byteLength)) throw fail(400, 'invalid');
  const status = await space(c, id).meetingSpeech(s.uid, parsed.output, payload);
  if (status === 403) throw fail(403, 'not_allowed');
  if (status === 409) throw fail(409, 'speech_quota');
  if (status === 429) throw fail(429, 'speech_busy');
  if (status !== 200) throw fail(503, 'speech_unavailable');
  return c.json({ ok: true });
}

export async function transcribeClip(service: Fetcher, pcm: ArrayBuffer, gpu = false): Promise<string | null> {
  try {
    const res = await service.fetch('https://speech.internal/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', ...(gpu ? { 'X-Speech-Engine': 'gpu-v1' } : {}) },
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
