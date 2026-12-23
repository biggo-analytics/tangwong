import type { MonitorCloud } from '@tangwong/protocol';
import { wasm } from './wasm';

/**
 * Cloudflare's own account usage of Realtime TURN and SFU through the GraphQL Analytics API (ADR 0028). Needs the
 * account id and a token with "Account Analytics: Read"; without them the monitor says it is not set up. The numbers
 * are Cloudflare's analytics, not the invoice. Cached per isolate so a page left open does not query each minute.
 */
const ENDPOINT = 'https://api.cloudflare.com/client/v4/graphql';
const CACHE_MS = 10 * 60_000;
const DAY = 86_400_000;
let cached: { until: number; value: MonitorCloud } | undefined;

type Part = NonNullable<MonitorCloud['turn']>;
type Row = { dimensions?: { datetimeHour?: string }; sum?: { egressBytes?: number; ingressBytes?: number } };

const query = (dataset: string) => `query($account: String!, $month: Date!, $from: Date!, $to: Date!) {
  viewer { accounts(filter: { accountTag: $account }) {
    month: ${dataset}(filter: { date_geq: $month, date_leq: $to }, limit: 1) { sum { egressBytes ingressBytes } }
    hours: ${dataset}(filter: { date_geq: $from, date_leq: $to }, limit: 2000, orderBy: [datetimeHour_ASC]) {
      dimensions { datetimeHour } sum { egressBytes ingressBytes }
    }
  } }
}`;

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

async function read(env: Env, dataset: string, now: number): Promise<Part | null> {
  const today = wasm.window_start(now, DAY);
  const start = new Date(today);
  start.setUTCDate(1);
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.CF_ANALYTICS_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: query(dataset),
        variables: {
          account: env.CF_ACCOUNT_ID,
          month: iso(start.getTime()),
          from: iso(today - 29 * DAY),
          to: iso(today),
        },
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as {
      data?: { viewer?: { accounts?: { month?: Row[]; hours?: Row[] }[] } };
      errors?: unknown[];
    };
    const account = body.data?.viewer?.accounts?.[0];
    if (body.errors?.length || !account) return null;
    const total = account.month?.[0]?.sum;
    const days = new Map<number, { egress: number; ingress: number }>();
    for (const row of account.hours ?? []) {
      const at = Date.parse(row.dimensions?.datetimeHour ?? '');
      if (!Number.isFinite(at)) continue;
      const day = wasm.window_start(at, DAY);
      const d = days.get(day) ?? { egress: 0, ingress: 0 };
      d.egress += row.sum?.egressBytes ?? 0;
      d.ingress += row.sum?.ingressBytes ?? 0;
      days.set(day, d);
    }
    return {
      month: { egress: total?.egressBytes ?? 0, ingress: total?.ingressBytes ?? 0 },
      days: [...days].sort(([a], [b]) => a - b).map(([day, d]) => ({ day, ...d })),
    };
  } catch {
    return null;
  }
}

export async function cloudUsage(env: Env, now = Date.now()): Promise<MonitorCloud> {
  if (!env.CF_ACCOUNT_ID || !env.CF_ANALYTICS_TOKEN) return { at: now, configured: false, turn: null, sfu: null };
  if (cached && cached.until > now) return cached.value;
  const [turn, sfu] = await Promise.all([
    read(env, 'callsTurnUsageAdaptiveGroups', now),
    read(env, 'callsUsageAdaptiveGroups', now),
  ]);
  const value = { at: now, configured: true, turn, sfu };
  // a failed reading is tried again on the next request instead of being kept
  if (turn || sfu) cached = { until: now + CACHE_MS, value };
  return value;
}

/** Tests only. */
export function resetCloudCache() {
  cached = undefined;
}
