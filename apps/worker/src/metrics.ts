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
  const at = Math.floor(now / WINDOW) * WINDOW;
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

/** Fixed ranges ending at the last complete five-minute window. Missing buckets stay missing. */
export function analytics(sql: SqlStorage, hours: number, now: number): import('@tangwong/protocol').MonitorAnalytics {
  const until = Math.floor(now / WINDOW) * WINDOW;
  const from = until - hours * 3600000;
  const step = hours === 1 ? WINDOW : hours === 24 ? 3600000 : 21600000;
  const groups = new Map<number, Counters>();
  for (const { bucket: at, kind, total } of sql.exec<{ bucket: number; kind: Metric; total: number }>(
    `SELECT at-((at-?)%?) AS bucket,kind,SUM(value) AS total FROM monitor_bins WHERE at>=? AND at<? GROUP BY bucket,kind ORDER BY bucket`,
    from,
    step,
    from,
    until,
  )) {
    const counts = groups.get(at) ?? {};
    counts[kind] = total;
    groups.set(at, counts);
  }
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
    counts: readCounters(sql, from, until),
    bins: Array.from(groups, ([at, counts]) => ({ at, counts })),
    versions,
    releases,
  };
}
