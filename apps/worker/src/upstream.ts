/** Optional providers return small JSON documents or a delivery status. Never forward credentials to a redirect. */
const TIMEOUT_MS = 5_000;
const MAX_JSON_BYTES = 128 * 1024;

const request = (url: string, init: RequestInit) =>
  fetch(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });

/** Do not retain an unread response while waiting to send the next notification. */
export async function providerStatus(url: string, init: RequestInit): Promise<number> {
  const res = await request(url, init);
  await res.body?.cancel().catch(() => undefined);
  return res.status;
}

export type Send = typeof providerJson;
/** Limit bytes as read, including responses with no length header or with compression. */
export async function providerJson(url: string, init: RequestInit = {}, max = MAX_JSON_BYTES) {
  const res = await request(url, init);
  const { status, ok, body } = res;
  if (!ok || !body || Number(res.headers.get('Content-Length')) > max) {
    await body?.cancel().catch(() => undefined);
    return { status, ok, data: null };
  }

  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false });
  let bytes = 0;
  let text = '';
  for await (const chunk of body) {
    bytes += chunk.byteLength;
    // Breaking out of the stream iterator cancels the unread remainder.
    if (bytes > max) return { status, ok, data: null };
    text += decoder.decode(chunk, { stream: true });
  }
  const data: unknown = JSON.parse(text + decoder.decode());
  return { status, ok, data };
}
