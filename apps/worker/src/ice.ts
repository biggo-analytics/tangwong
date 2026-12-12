import * as v from 'valibot';
import { providerJson } from './upstream';

/** ICE servers for WebRTC. STUN always; Cloudflare TURN relays only when the account configured a TURN key. */
export type IceServer = { urls: string | string[]; username?: string; credential?: string };

const STUN: IceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }];
const TTL_S = 12 * 3600;
const REFRESH_MS = (TTL_S / 2) * 1000;
// A client reloads ICE every two hours. Never give it credentials with less time than that left.
const REUSE_MS = (TTL_S - 2 * 3600) * 1000;
const RETRY_MS = 30_000;
let cached: { key: string; token: string; at: number; refreshAt: number; servers: IceServer[] } | null = null;

// A malformed entry can make the browser reject the entire list, including the built-in STUN server.
const url = v.pipe(v.string(), v.maxLength(512), v.regex(/^(?:stun|turns?):[^\s/?#]+(?:\?transport=(?:tcp|udp))?$/));
const secret = v.pipe(v.string(), v.minLength(1), v.maxLength(1024));
const relay = v.object({
  urls: v.union([url, v.pipe(v.array(url), v.minLength(1), v.maxLength(16))]),
  username: secret,
  credential: secret,
});

function relays(data: unknown): IceServer[] {
  const value = (data as { iceServers?: unknown } | null)?.iceServers;
  const servers: IceServer[] = [];
  for (const entry of Array.isArray(value) ? value.slice(0, 16) : [value]) {
    const parsed = v.safeParse(relay, entry);
    if (parsed.success) servers.push(parsed.output);
  }
  return servers;
}

export async function iceServers(env: Env, now = Date.now()): Promise<IceServer[]> {
  const { TURN_KEY_ID: key, TURN_KEY_API_TOKEN: token } = env;
  if (!key || !token) return STUN;
  const valid =
    cached && cached.key === key && cached.token === token && now >= cached.at && now - cached.at < REUSE_MS
      ? cached
      : null;
  if (valid) {
    if (now < valid.refreshAt) return valid.servers;
    // Parallel arrivals can keep using the old credentials while one caller refreshes.
    valid.refreshAt = now + RETRY_MS;
  }
  try {
    const res = await providerJson(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(key)}/credentials/generate-ice-servers`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttl: TTL_S }),
      },
    );
    const list = relays(res.data);
    if (list.length) {
      cached = { key, token, at: now, refreshAt: now + REFRESH_MS, servers: [...STUN, ...list] };
      return cached.servers;
    }
    console.error(
      JSON.stringify({ msg: 'turn credentials failed', error: res.ok ? 'invalid response' : `TURN ${res.status}` }),
    );
    if (res.status === 401 || res.status === 403 || res.status === 404) {
      if (cached === valid) cached = null;
      return STUN;
    }
  } catch {
    // Never log provider response bodies or fetch errors containing credentials.
    console.error(JSON.stringify({ msg: 'turn credentials failed', error: 'network down or invalid response' }));
  }
  return valid?.servers ?? STUN;
}
