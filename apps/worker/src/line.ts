import * as v from 'valibot';
import { fromB64url, sign } from './auth';
import { linePayload } from './events-rust';
import { providerStatus } from './upstream';

/**
 * LINE Messaging API: a LINE Official Account bot that a house links to its friends' LINE group.
 * Enabled only when LINE_BOT_CHANNEL_SECRET and LINE_BOT_ACCESS_TOKEN are set. The bot reads only
 * messages that look like a link code; nothing else from the group is stored or logged.
 */
export const lineBotEnabled = (env: Env) => !!(env.LINE_BOT_CHANNEL_SECRET && env.LINE_BOT_ACCESS_TOKEN);

const enc = new TextEncoder();

/** `x-line-signature` is base64(HMAC-SHA256(channel secret, raw body)). */
export async function verifyLineSignature(
  secret: string,
  body: string,
  signature: string | undefined,
): Promise<boolean> {
  if (!signature || signature.length > 100) return false;
  try {
    const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
      'verify',
    ]);
    const sig = fromB64url(signature.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, ''));
    return await crypto.subtle.verify('HMAC', key, sig, enc.encode(body));
  } catch {
    return false;
  }
}

async function call(env: Env, path: string, payload: unknown, retryKey?: string): Promise<boolean> {
  const status = await providerStatus(`https://api.line.me/v2/bot/message/${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.LINE_BOT_ACCESS_TOKEN}`,
      'Content-Type': 'application/json',
      ...(retryKey ? { 'X-Line-Retry-Key': retryKey } : {}),
    },
    body: JSON.stringify(payload),
  }).catch(() => 0);
  const ok = status >= 200 && status < 300;
  if (!ok) console.error(JSON.stringify({ msg: 'line api failed', path, status }));
  return ok;
}

export function linePush(env: Env, to: string, text: string) {
  const body = linePayload(text, false);
  if (body === null) return Promise.resolve(false);
  return call(env, 'push', { to, messages: [{ type: 'text', text: body }] }, crypto.randomUUID());
}

export const lineReply = (env: Env, replyToken: string, text: string) =>
  call(env, 'reply', { replyToken, messages: [{ type: 'text', text }] });

/** "ตั้งวง ABC234" or "tangwong ABC234" typed in the group. */
export const LINK_TEXT = /^\s*(?:ตั้งวง|tangwong)\s+([A-HJ-NP-Z2-9]{6})\s*$/i;

const id = v.pipe(v.string(), v.minLength(1), v.maxLength(256));
const linkMessage = v.object({
  type: v.literal('message'),
  replyToken: id,
  source: v.object({ groupId: v.optional(id), roomId: v.optional(id) }),
  message: v.object({ type: v.literal('text'), text: v.string() }),
});

/** Ignore unrelated or malformed events within a valid signed delivery. */
export function lineLink(event: unknown) {
  const parsed = v.safeParse(linkMessage, event);
  if (!parsed.success) return null;
  const { source, message, replyToken } = parsed.output;
  const group = source.groupId ?? source.roomId;
  const code = LINK_TEXT.exec(message.text)?.[1];
  return group && code ? { group, replyToken, code: code.toUpperCase() } : null;
}

/** Ignore excess requests without triggering webhook redelivery or exposing group IDs to the limiter. */
export async function allowLineLink(env: Env, group: string) {
  const key = await sign(env.SESSION_SECRET, `line-link|${group}`);
  return (await env.LIMITER.limit({ key: `line-link:${key}` })).success;
}

const bangkok = new Intl.DateTimeFormat('th-TH', {
  timeZone: 'Asia/Bangkok',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
export const whenText = (at: number) => `${bangkok.format(at)} น.`;
