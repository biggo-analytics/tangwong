import { describe, expect, it } from 'vitest';
import { b64url, fromB64url } from '../src/auth';
import { encryptPayload, MAX_PLAINTEXT, vapid, vapidAuthorization } from '../src/push';
import { decryptPush, subscriberKeys } from './push-helpers';

/** RFC 8291 section 5 ("Push Message Encryption Example"). */
const RFC = {
  plaintext: 'When I grow up, I want to be a watermelon',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  authSecret: 'BTBZMqHH6r4Tts7J_aSIgg',
  body: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

/** An ECDH key pair from the RFC's raw private scalar and uncompressed public point. */
async function keyPair(priv: string, pub: string): Promise<CryptoKeyPair> {
  const p = fromB64url(pub);
  const jwk = { kty: 'EC', crv: 'P-256', d: priv, x: b64url(p.slice(1, 33)), y: b64url(p.slice(33, 65)) };
  const alg = { name: 'ECDH', namedCurve: 'P-256' };
  return {
    privateKey: await crypto.subtle.importKey('jwk', jwk, alg, false, ['deriveBits']),
    publicKey: await crypto.subtle.importKey('raw', p, alg, true, []),
  };
}

describe('Web Push encryption (RFC 8291)', () => {
  it('matches the example in RFC 8291 section 5 byte for byte', async () => {
    const body = await encryptPayload(new TextEncoder().encode(RFC.plaintext), RFC.uaPublic, RFC.authSecret, {
      salt: fromB64url(RFC.salt),
      keys: await keyPair(RFC.asPrivate, RFC.asPublic),
    });
    expect(b64url(body)).toBe(RFC.body);
  });

  it('the RFC example decrypts with the browser key', async () => {
    const ua = await keyPair(RFC.uaPrivate, RFC.uaPublic);
    const text = await decryptPush(fromB64url(RFC.body), ua.privateKey, RFC.uaPublic, RFC.authSecret);
    expect(text).toBe(RFC.plaintext);
  });

  it('uses a fresh server key and salt every time, and the browser can read each message', async () => {
    const sub = await subscriberKeys();
    const plain = new TextEncoder().encode('{"title":"บ้านริมคลอง"}');
    const one = await encryptPayload(plain, sub.p256dh, sub.auth);
    const two = await encryptPayload(plain, sub.p256dh, sub.auth);
    expect(b64url(one.slice(0, 16))).not.toBe(b64url(two.slice(0, 16)));
    expect(b64url(one.slice(21, 86))).not.toBe(b64url(two.slice(21, 86)));
    // header: record size 4096 and a 65-byte key id
    expect(new DataView(one.buffer).getUint32(16)).toBe(4096);
    expect(one[20]).toBe(65);
    expect(one.length).toBe(86 + plain.length + 1 + 16);
    for (const b of [one, two])
      expect(await decryptPush(b, sub.privateKey, sub.p256dh, sub.auth)).toBe('{"title":"บ้านริมคลอง"}');
  });

  it('refuses bad keys and messages over the 4096-byte body limit', async () => {
    const sub = await subscriberKeys();
    await expect(encryptPayload(new Uint8Array(1), sub.p256dh.slice(0, 40), sub.auth)).rejects.toThrow();
    await expect(encryptPayload(new Uint8Array(1), sub.p256dh, 'AAAA')).rejects.toThrow();
    const max = await encryptPayload(new Uint8Array(MAX_PLAINTEXT), sub.p256dh, sub.auth);
    expect(max.length).toBe(4096);
    await expect(encryptPayload(new Uint8Array(MAX_PLAINTEXT + 1), sub.p256dh, sub.auth)).rejects.toThrow(/too large/);
  });
});

describe('VAPID (RFC 8292)', () => {
  it('reads the PKCS #8 secret, derives the public key, and signs an ES256 token the public key verifies', async () => {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
      'sign',
      'verify',
    ])) as CryptoKeyPair;
    const der = new Uint8Array((await crypto.subtle.exportKey('pkcs8', pair.privateKey)) as ArrayBuffer);
    const raw = new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer);
    const keys = await vapid({ VAPID_PRIVATE_KEY: b64url(der) } as Env);
    expect(keys?.pub).toBe(b64url(raw));
    // standard base64 with padding works too (what openssl prints)
    const std = btoa(String.fromCharCode(...der));
    expect((await vapid({ VAPID_PRIVATE_KEY: std } as Env))?.pub).toBe(b64url(raw));

    const now = Date.UTC(2026, 11, 3, 9, 0, 0);
    const header = await vapidAuthorization(
      keys!,
      'https://fcm.googleapis.com/fcm/send/abc',
      'https://tangwong.test',
      now,
    );
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=([A-Za-z0-9_-]+)$/.exec(header);
    expect(m).not.toBeNull();
    const [, h, p, s, k] = m!;
    expect(k).toBe(b64url(raw));
    expect(JSON.parse(new TextDecoder().decode(fromB64url(h!)))).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(JSON.parse(new TextDecoder().decode(fromB64url(p!)))).toEqual({
      aud: 'https://fcm.googleapis.com',
      exp: now / 1000 + 12 * 3600,
      sub: 'https://tangwong.test',
    });
    const ok = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      pair.publicKey,
      fromB64url(s!),
      new TextEncoder().encode(`${h}.${p}`),
    );
    expect(ok).toBe(true);
  });

  it('is off without a key, and with a key that is not a P-256 PKCS #8 key', async () => {
    expect(await vapid({} as Env)).toBeNull();
    expect(await vapid({ VAPID_PRIVATE_KEY: '  ' } as Env)).toBeNull();
    expect(await vapid({ VAPID_PRIVATE_KEY: 'not-a-key' } as Env)).toBeNull();
    const rsa = (await crypto.subtle.generateKey(
      { name: 'RSASSA-PKCS1-v1_5', modulusLength: 1024, publicExponent: Uint8Array.of(1, 0, 1), hash: 'SHA-256' },
      true,
      ['sign', 'verify'],
    )) as CryptoKeyPair;
    const der = new Uint8Array((await crypto.subtle.exportKey('pkcs8', rsa.privateKey)) as ArrayBuffer);
    expect(await vapid({ VAPID_PRIVATE_KEY: b64url(der) } as Env)).toBeNull();
  });
});
