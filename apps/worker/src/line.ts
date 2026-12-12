import { fromB64url } from './auth';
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

export const linePush = (env: Env, to: string, text: string) =>
  call(env, 'push', { to, messages: [{ type: 'text', text: text.slice(0, 4900) }] }, crypto.randomUUID());

export const lineReply = (env: Env, replyToken: string, text: string) =>
  call(env, 'reply', { replyToken, messages: [{ type: 'text', text }] });

/** "ตั้งวง ABC234" or "tangwong ABC234" typed in the group. */
export const LINK_TEXT = /^\s*(?:ตั้งวง|tangwong)\s+([A-HJ-NP-Z2-9]{6})\s*$/i;

export interface LineEvent {
  type: string;
  replyToken?: string;
  source?: { type: string; groupId?: string; roomId?: string };
  message?: { type: string; text?: string };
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
