import { env } from 'cloudflare:test';
import { afterEach, expect, it, vi } from 'vitest';
import { LINK_TEXT, lineBotEnabled, linePush, lineReply, verifyLineSignature, whenText } from '../src/line';

afterEach(() => vi.restoreAllMocks());

async function sign(secret: string, body: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(body)));
  return btoa(String.fromCharCode(...sig));
}

it('is enabled only with both the channel secret and the access token', () => {
  expect(lineBotEnabled({ ...env, LINE_BOT_CHANNEL_SECRET: 's', LINE_BOT_ACCESS_TOKEN: 't' } as Env)).toBe(true);
  expect(lineBotEnabled({ ...env, LINE_BOT_CHANNEL_SECRET: 's', LINE_BOT_ACCESS_TOKEN: '' } as Env)).toBe(false);
  expect(lineBotEnabled({ ...env, LINE_BOT_CHANNEL_SECRET: '', LINE_BOT_ACCESS_TOKEN: 't' } as Env)).toBe(false);
});

it('accepts only the HMAC of this exact body under this secret', async () => {
  const body = '{"events":[]}';
  const good = await sign('secret', body);
  expect(await verifyLineSignature('secret', body, good)).toBe(true);
  expect(await verifyLineSignature('secret', `${body} `, good)).toBe(false);
  expect(await verifyLineSignature('other', body, good)).toBe(false);
  expect(await verifyLineSignature('secret', body, undefined)).toBe(false);
  expect(await verifyLineSignature('secret', body, '')).toBe(false);
  // longer than any base64 SHA-256 HMAC: refused before any work
  expect(await verifyLineSignature('secret', body, 'A'.repeat(101))).toBe(false);
  // not base64 at all
  expect(await verifyLineSignature('secret', body, '%%%not-base64%%%')).toBe(false);
});

it('pushes text cut to 4900 characters with a retry key, and replies with a reply token', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{}'));
  const bot = { ...env, LINE_BOT_ACCESS_TOKEN: 'bot-token' } as Env;

  expect(await linePush(bot, 'C123', 'x'.repeat(6000))).toBe(true);
  const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
  const headers = new Headers(init.headers);
  expect(url).toBe('https://api.line.me/v2/bot/message/push');
  expect(headers.get('Authorization')).toBe('Bearer bot-token');
  expect(headers.get('X-Line-Retry-Key')).toMatch(/^[0-9a-f-]{36}$/);
  const pushed = JSON.parse(String(init.body));
  expect(pushed.to).toBe('C123');
  expect(pushed.messages[0].text).toHaveLength(4900);

  expect(await lineReply(bot, 'reply-1', 'สวัสดี')).toBe(true);
  const [replyUrl, replyInit] = fetch.mock.calls[1] as [string, RequestInit];
  expect(replyUrl).toBe('https://api.line.me/v2/bot/message/reply');
  expect(new Headers(replyInit.headers).has('X-Line-Retry-Key')).toBe(false);
  expect(JSON.parse(String(replyInit.body))).toEqual({
    replyToken: 'reply-1',
    messages: [{ type: 'text', text: 'สวัสดี' }],
  });
});

it('never cuts a surrogate pair at the LINE payload boundary', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{}'));
  const prefix = 'ก'.repeat(4899);
  await linePush(env, 'C123', `${prefix}📅เพิ่มนัด`);
  const body = JSON.parse(String(fetch.mock.calls[0]![1]?.body));
  expect(body.messages[0].text).toBe(prefix);
});

it('reports a failed LINE call as false and logs the status, not the token or the text', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('no', { status: 429 }));
  const bot = { ...env, LINE_BOT_ACCESS_TOKEN: 'bot-token' } as Env;

  expect(await linePush(bot, 'C123', 'secret plans')).toBe(false);
  expect(log).toHaveBeenCalledWith(JSON.stringify({ msg: 'line api failed', path: 'push', status: 429 }));

  fetch.mockImplementation(async () => {
    throw new TypeError('network down');
  });
  expect(await lineReply(bot, 'reply-1', 'hi')).toBe(false);
  expect(log).toHaveBeenLastCalledWith(JSON.stringify({ msg: 'line api failed', path: 'reply', status: 0 }));
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/bot-token|secret plans/);
});

it('reads a link code typed in Thai or English, and nothing else', () => {
  expect('ตั้งวง ABC234'.match(LINK_TEXT)?.[1]).toBe('ABC234');
  expect('  tangwong abc234 '.match(LINK_TEXT)?.[1]).toBe('abc234');
  expect('TangWong   XYZ789'.match(LINK_TEXT)?.[1]).toBe('XYZ789');
  // I, O, 0 and 1 are not in codes; a code is exactly six characters; nothing may follow it
  for (const text of ['ตั้งวง ABCIO1', 'ตั้งวง ABC23', 'ตั้งวง ABC2345', 'ตั้งวง ABC234 ด้วย', 'ABC234', 'ไปตั้งวง ABC234']) {
    expect(text.match(LINK_TEXT), text).toBeNull();
  }
});

it('writes times in Bangkok time, in Thai', () => {
  // 2026-01-01 12:00 UTC is 19:00 in Bangkok
  const text = whenText(Date.UTC(2026, 0, 1, 12, 0));
  expect(text).toMatch(/19:00/);
  expect(text.endsWith(' น.')).toBe(true);
});
