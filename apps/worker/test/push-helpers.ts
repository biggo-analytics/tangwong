import type { PushPayload } from '@tangwong/protocol';
import { vi } from 'vitest';
import { b64url, fromB64url } from '../src/auth';
import { ecdhWith } from '../src/push';

const enc = new TextEncoder();

/** A browser's side of a subscription: its ECDH key pair and auth secret, as PushSubscription.toJSON() gives them. */
export async function subscriberKeys(endpoint = `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`) {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const p256dh = b64url(new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer));
  const auth = b64url(crypto.getRandomValues(new Uint8Array(16)));
  return { endpoint, p256dh, auth, privateKey: pair.privateKey, json: { endpoint, keys: { p256dh, auth } } };
}
export type Subscriber = Awaited<ReturnType<typeof subscriberKeys>>;

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}

/** What a browser does with an aes128gcm push body (RFC 8291 / RFC 8188), written apart from the sender's code. */
export async function decryptPush(
  body: Uint8Array,
  uaPrivate: CryptoKey,
  p256dh: string,
  auth: string,
): Promise<string> {
  const salt = body.slice(0, 16);
  const idlen = body[20]!;
  const asPublic = body.slice(21, 21 + idlen);
  const uaPublic = fromB64url(p256dh);
  const as = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits(ecdhWith(as), uaPrivate, 256));
  const info = new Uint8Array([...enc.encode('WebPush: info\0'), ...uaPublic, ...asPublic]);
  const ikm = await hkdf(fromB64url(auth), ecdh, info, 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, body.slice(21 + idlen)),
  );
  // strip the padding: zeros after the last-record delimiter 0x02
  let end = plain.length - 1;
  while (end >= 0 && plain[end] === 0) end--;
  if (plain[end] !== 2) throw new Error('no last-record delimiter');
  return new TextDecoder().decode(plain.slice(0, end));
}

export interface PushCall {
  endpoint: string;
  headers: Record<string, string>;
  body: Uint8Array;
}

/**
 * Stand in for the push services: record each request to an allowed push host and answer `status(endpoint)`
 * (201 by default). Other requests (LINE) get an empty 200.
 */
export function fakePushService(status: (endpoint: string) => number = () => 201) {
  const calls: PushCall[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!/googleapis\.com|mozilla\.com|apple\.com|windows\.com/.test(new URL(url).hostname))
      return new Response('{}', { status: 200 });
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => {
      headers[k] = v;
    });
    const raw = init?.body;
    const body = raw instanceof Uint8Array ? raw : new Uint8Array(raw as ArrayBuffer);
    calls.push({ endpoint: url, headers, body });
    return new Response(null, { status: status(url) });
  });
  return calls;
}

/** Decrypt a recorded push for this subscriber. */
export async function readPush(call: PushCall, sub: Subscriber): Promise<PushPayload> {
  return JSON.parse(await decryptPush(call.body, sub.privateKey, sub.p256dh, sub.auth)) as PushPayload;
}
