/** Isolated local Access simulator. This entry is never imported by the deployed Worker. */
import { sign } from 'hono/jwt';
import app from '../src/index';

export * from '../src/index';

const team = 'tangwong-local-test';
const iss = `https://${team}.cloudflareaccess.com`;
const aud = 'local-monitor';
const key = { kid: 'local', alg: 'RS256' };
let pair: CryptoKeyPair | undefined;
const originalFetch = globalThis.fetch;
globalThis.fetch = ((input, init) => {
  if (input !== `${iss}/cdn-cgi/access/certs`) return originalFetch(input, init);
  if (!pair) throw new Error('missing fixture');
  return crypto.subtle.exportKey('jwk', pair.publicKey).then((jwk) => Response.json({ keys: [{ ...jwk, ...key }] }));
}) as typeof fetch;

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(req.url);
    if (url.hostname !== '127.0.0.1' || !env.SESSION_SECRET.startsWith('e2e-only-'))
      return new Response(null, { status: 404 });
    if (!url.pathname.startsWith('/api/monitor/')) return app.fetch(req, env, ctx);
    pair ??= (await crypto.subtle.generateKey(
      { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, hash: 'SHA-256', publicExponent: new Uint8Array([1, 0, 1]) },
      true,
      ['sign', 'verify'],
    )) as CryptoKeyPair;
    const secret = { ...((await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey), ...key };
    const headers = new Headers(req.headers);
    // Distinct loopback browser projects should not consume one another's rate limit.
    headers.set('CF-Connecting-IP', headers.get('User-Agent')?.includes('Chrome') ? '192.0.2.1' : '192.0.2.2');
    headers.set(
      'Cf-Access-Jwt-Assertion',
      await sign({ iss, aud: [aud], exp: Date.now() / 1000 + 60, sub: 'local', type: 'app' }, secret),
    );
    return app.fetch(
      new Request(req, { headers }),
      { ...env, MONITOR_ACCESS_TEAM: team, MONITOR_ACCESS_AUD: aud, MONITOR_OPERATOR_SUBS: 'local' },
      ctx,
    );
  },
};
