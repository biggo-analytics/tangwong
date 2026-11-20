/** ICE servers for WebRTC. STUN always; Cloudflare TURN relays only when the account configured a TURN key. */
export type IceServer = { urls: string | string[]; username?: string; credential?: string };

const STUN: IceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }];
const TTL_S = 12 * 3600;
let cached: { at: number; servers: IceServer[] } | null = null;

export async function iceServers(env: Env, now = Date.now()): Promise<IceServer[]> {
  if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return STUN;
  // Credentials are short-lived; reuse them within an isolate for half their lifetime.
  if (cached && now - cached.at < (TTL_S / 2) * 1000) return cached.servers;
  try {
    const res = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(env.TURN_KEY_ID)}/credentials/generate-ice-servers`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttl: TTL_S }),
      },
    );
    if (!res.ok) throw new Error(`TURN ${res.status}`);
    const data = (await res.json()) as { iceServers?: IceServer | IceServer[] };
    const list = Array.isArray(data.iceServers) ? data.iceServers : data.iceServers ? [data.iceServers] : [];
    cached = { at: now, servers: [...STUN, ...list] };
    return cached.servers;
  } catch (e) {
    console.error(JSON.stringify({ msg: 'turn credentials failed', error: String(e) }));
    return STUN;
  }
}
