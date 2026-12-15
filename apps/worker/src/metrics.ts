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
type Metric = keyof Counters;

export function prepareMetrics(sql: SqlStorage) {
  sql.exec(
    'CREATE TABLE IF NOT EXISTS monitor_bins(at INTEGER NOT NULL, kind TEXT NOT NULL, value INTEGER NOT NULL, PRIMARY KEY(at,kind))',
  );
  sql.exec(
    'CREATE TABLE IF NOT EXISTS monitor_presence(house TEXT PRIMARY KEY, version INTEGER NOT NULL, occupied INTEGER NOT NULL)',
  );
}

export function addCounters(sql: SqlStorage, values: Counters, now: number) {
  const at = Math.floor(now / WINDOW) * WINDOW;
  for (const [kind, value] of Object.entries(values)) {
    if (!Number.isSafeInteger(value) || value <= 0) continue;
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
