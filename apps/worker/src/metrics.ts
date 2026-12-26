import { scratchView, wasm } from './wasm';
/** Anonymous, fixed-cardinality counters. Never accept a metric name, a timestamp or a route from a client. */
export const WINDOW = 300_000;
export const RETAIN = 7 * 86400_000;
export const monitoring = (env: Env) =>
  Boolean(
    env.MONITOR_ACCESS_TEAM &&
      /^[a-z0-9][a-z0-9-]{0,62}$/.test(env.MONITOR_ACCESS_TEAM) &&
      env.MONITOR_ACCESS_AUD?.trim(),
  );

export type Counters = import('@tangwong/protocol').MonitorLive['counts'];

/** SQL for the Asia/Bangkok midnight (UTC+7, no daylight saving) of a millisecond column. Only constant names. */
export const thaiDay = (column: 'at' | 'created' | 'joined') =>
  `(CAST((${column}+25200000)/86400000 AS INTEGER)*86400000-25200000)`;
/** Enough days for any chart on the page; older days still count in totals the page already has. */
export const HISTORY_DAYS = 1000;
type Metric = keyof Counters;

export function prepareMetrics(sql: SqlStorage) {
  sql.exec(
    `CREATE TABLE IF NOT EXISTS monitor_versions(at INTEGER NOT NULL, version TEXT NOT NULL, requests INTEGER NOT NULL, ms INTEGER NOT NULL, errors INTEGER NOT NULL, PRIMARY KEY(at,version))`,
  );
  sql.exec(
    'CREATE TABLE IF NOT EXISTS monitor_bins(at INTEGER NOT NULL, kind TEXT NOT NULL, value INTEGER NOT NULL, PRIMARY KEY(at,kind))',
  );
  sql.exec(
    'CREATE TABLE IF NOT EXISTS monitor_presence(house TEXT PRIMARY KEY, version INTEGER NOT NULL, occupied INTEGER NOT NULL)',
  );
}

export function addCounters(sql: SqlStorage, values: Counters, now: number, version?: string) {
  const at = wasm.window_start(now, WINDOW);
  if (version && values.http) {
    sql.exec(
      `INSERT INTO monitor_versions VALUES (?,?,?,?,?) ON CONFLICT(at,version) DO UPDATE SET
      requests=requests+excluded.requests, ms=ms+excluded.ms, errors=errors+excluded.errors`,
      at,
      version,
      values.http,
      values.httpMs ?? 0,
      values.http5xx ?? 0,
    );
  }
  for (const [kind, value] of Object.entries(values)) {
    if (value === undefined || !Number.isSafeInteger(value) || value <= 0) continue;
    sql.exec(
      'INSERT INTO monitor_bins VALUES (?,?,?) ON CONFLICT(at,kind) DO UPDATE SET value=value+excluded.value',
      at,
      kind,
      value,
    );
  }
}

export function readCounters(sql: SqlStorage, from: number, until: number) {
  const result: Counters = {};
  for (const row of sql.exec<{ kind: Metric; total: number }>(
    'SELECT kind,SUM(value) AS total FROM monitor_bins WHERE at>=? AND at<? GROUP BY kind',
    from,
    until,
  )) {
    result[row.kind] = row.total;
  }
  return result;
}

type Bucket = { bucket: number; kind: Metric; total: number };

/** Collect totals from the same cursor as the chart. Keep SQL as a fallback for
 * larger future ranges or values that would lose integer precision in JS. */
export function groupMetrics(rows: Iterable<Bucket>, fallback: () => Counters) {
  const groups = new Map<number, Counters>();
  const slots = new Map<Metric, number>();
  const view = scratchView();
  let size = 0;
  let overflow = false;
  for (const { bucket: at, kind, total } of rows) {
    let counts = groups.get(at);
    if (!counts) {
      counts = {};
      groups.set(at, counts);
    }
    counts[kind] = total;
    if (overflow) continue;
    const slot = slots.get(kind) ?? slots.size;
    if (slot >= 256 || size + 10 > view.byteLength) {
      overflow = true;
      continue;
    }
    if (slot === slots.size) slots.set(kind, slot);
    view.setUint16(size, slot, true);
    view.setFloat64(size + 2, total, true);
    size += 10;
  }
  const bins = Array.from(groups, ([at, counts]) => ({ at, counts }));
  if (overflow || wasm.metric_totals(size / 10, slots.size) !== slots.size) return { bins, counts: fallback() };
  const counts: Counters = {};
  for (const [kind, slot] of slots) counts[kind] = view.getFloat64(slot * 8, true);
  return { bins, counts };
}

/** Fixed ranges ending at the last complete five-minute window. Missing buckets stay missing. */
export function analytics(sql: SqlStorage, hours: number, now: number): import('@tangwong/protocol').MonitorAnalytics {
  const until = wasm.window_start(now, WINDOW);
  const from = until - hours * 3600000;
  const step = wasm.bin_width(hours, WINDOW);
  const { bins, counts } = groupMetrics(
    sql.exec<Bucket>(
      `SELECT at-((at-?)%?) AS bucket,kind,SUM(value) AS total FROM monitor_bins WHERE at>=? AND at<? GROUP BY bucket,kind ORDER BY bucket`,
      from,
      step,
      from,
      until,
    ),
    () => readCounters(sql, from, until),
  );
  const versions = sql
    .exec<{ version: string; latest: number; requests: number; ms: number; errors: number }>(
      `SELECT version,MAX(at) latest,SUM(requests) requests,SUM(ms) ms,SUM(errors) errors
    FROM monitor_versions WHERE at>=? AND at<? GROUP BY version ORDER BY latest DESC,version LIMIT 5`,
      from,
      until,
    )
    .toArray();
  const releases = versions.length
    ? sql
        .exec<{ at: number; version: string; requests: number; ms: number; errors: number }>(
          `SELECT at-((at-?)%?) AS at,version,SUM(requests) requests,SUM(ms) ms,SUM(errors) errors FROM monitor_versions
        WHERE at>=? AND at<? AND version IN (${versions.map(() => '?').join(',')}) GROUP BY 1,version ORDER BY 1,version`,
          from,
          step,
          from,
          until,
          ...versions.map((v) => v.version),
        )
        .toArray()
    : [];
  return {
    from,
    until,
    step,
    counts,
    bins,
    versions,
    releases,
  };
}
