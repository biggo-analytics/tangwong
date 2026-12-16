import type { MonitorChange, MonitorIncident, MonitorOperations } from '@tangwong/protocol';
import { type Counters, RETAIN, WINDOW } from './metrics';

const HOUR = 12 * WINDOW;

export function prepareActions(sql: SqlStorage) {
  sql.exec(
    'CREATE TABLE IF NOT EXISTS monitor_actions(n INTEGER PRIMARY KEY, at INTEGER NOT NULL, target INTEGER, data TEXT NOT NULL)',
  );
  sql.exec('CREATE INDEX IF NOT EXISTS monitor_actions_age ON monitor_actions(at)');
  sql.exec('CREATE INDEX IF NOT EXISTS monitor_actions_target ON monitor_actions(target,n)');
}

/** Distinct five-minute windows. A new window cannot be silenced by closing an older one. */
function detect(at: number, c: Counters, previous: Map<number, Counters>): MonitorIncident | undefined {
  const item: MonitorIncident = { at, state: 'open' };
  if (c.http && c.http >= 20) {
    if (c.http5xx && c.http5xx / c.http > 0.01) item.failures = { n: c.http5xx, total: c.http };
    const mean = (c.httpMs ?? 0) / c.http;
    if (mean >= 500) {
      let n = 0,
        ms = 0;
      for (let t = at - HOUR; t < at; t += WINDOW) {
        n += previous.get(t)?.http ?? 0;
        ms += previous.get(t)?.httpMs ?? 0;
      }
      if (n >= 50 && mean > (2 * ms) / n) item.slow = { ms: Math.round(mean), baseline: Math.round(ms / n) };
    }
  }
  if (c.voice && c.voice >= 10 && c.jitterHigh && c.jitterHigh / c.voice > 0.2)
    item.jitter = { n: c.jitterHigh, total: c.voice };
  if (c.leave && c.leave >= 10 && c.abnormal && c.abnormal / c.leave > 0.2)
    item.disconnect = { n: c.abnormal, total: c.leave };
  if (c.full) item.full = c.full;
  if (item.slow || item.failures || item.jitter || item.disconnect || item.full) return item;
}

/** Bound the history and include an extra hour for each window's baseline. Only the last 24 hours accept a change. */
function incidents(sql: SqlStorage, now: number, hours = 24) {
  const until = Math.floor(now / WINDOW) * WINDOW;
  const start = until - hours * HOUR;
  const bins = new Map<number, Counters>();
  for (const r of sql.exec<{ at: number; kind: keyof Counters; value: number }>(
    `SELECT at,kind,value FROM monitor_bins WHERE at>=? AND at<? AND kind IN
   ('http','httpMs','http5xx','voice','jitterHigh','leave','abnormal','full') ORDER BY at DESC`,
    start - HOUR,
    until,
  )) {
    const c = bins.get(r.at) ?? {};
    c[r.kind] = r.value;
    bins.set(r.at, c);
  }
  const states = new Map<number, MonitorIncident['state']>();
  for (const row of sql.exec<{ target: number; data: string }>(
    'SELECT target,data FROM monitor_actions WHERE n IN (SELECT MAX(n) FROM monitor_actions WHERE target>=? GROUP BY target)',
    start,
  )) {
    const change = JSON.parse(row.data) as MonitorChange;
    if (change.kind === 'incident') states.set(row.target, change.state);
  }
  const result: MonitorIncident[] = [];
  // newest first: the counters were read in descending order
  for (const [at, c] of bins) {
    if (at < start) continue;
    const item = detect(at, c, bins);
    if (item) result.push({ ...item, state: states.get(at) ?? 'open' });
  }
  return result;
}

export function operations(sql: SqlStorage, now: number): MonitorOperations {
  const changes = sql
    .exec<{ at: number; data: string }>(
      'SELECT at,data FROM monitor_actions WHERE at>? ORDER BY n DESC LIMIT 10',
      now - RETAIN,
    )
    .toArray()
    .map(({ at, data }) => ({ at, change: JSON.parse(data) as MonitorChange }));
  return { incidents: incidents(sql, now), changes };
}

/** Everything the seven days of counters and actions still hold, for the history views. */
export function history(sql: SqlStorage, now: number): Pick<MonitorOperations, 'incidents' | 'changes'> {
  const changes = sql
    .exec<{ at: number; data: string }>(
      'SELECT at,data FROM monitor_actions WHERE at>? ORDER BY n DESC LIMIT 200',
      now - RETAIN,
    )
    .toArray()
    .map(({ at, data }) => ({ at, change: JSON.parse(data) as MonitorChange }));
  return { incidents: incidents(sql, now, RETAIN / HOUR), changes };
}

/** Called inside a single synchronous transaction after Access and payload validation. */
export function applyChange(sql: SqlStorage, change: MonitorChange, now: number) {
  if (change.kind === 'feature') {
    const enabled = !sql.exec('SELECT 1 FROM disabled WHERE name=?', change.name).toArray().length;
    if (enabled !== change.expected || enabled === change.enabled) return false;
    sql.exec(change.enabled ? 'DELETE FROM disabled WHERE name=?' : 'INSERT INTO disabled VALUES (?)', change.name);
  } else {
    const item = incidents(sql, now).find((i) => i.at === change.at);
    if (!item || item.state !== change.expected || item.state === change.state) return false;
  }
  sql.exec(
    'INSERT INTO monitor_actions(at,target,data) VALUES (?,?,?)',
    now,
    change.kind === 'incident' ? change.at : null,
    JSON.stringify(change),
  );
  return true;
}
