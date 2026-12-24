import type { MonitorChange, MonitorIncident, MonitorOperations } from '@tangwong/protocol';
import { type Counters, RETAIN, WINDOW } from './metrics';
import { baselineLookup } from './reports-rust';
import { scratchView, wasm } from './wasm';

const HOUR = 12 * WINDOW;

export function prepareActions(sql: SqlStorage) {
  sql.exec(
    'CREATE TABLE IF NOT EXISTS monitor_actions(n INTEGER PRIMARY KEY, at INTEGER NOT NULL, target INTEGER, data TEXT NOT NULL)',
  );
  sql.exec('CREATE INDEX IF NOT EXISTS monitor_actions_age ON monitor_actions(at)');
  sql.exec('CREATE INDEX IF NOT EXISTS monitor_actions_target ON monitor_actions(target,n)');
}

type States = Map<number, MonitorIncident['state']>;

function appendIncident(
  out: MonitorIncident[],
  states: States,
  at: number,
  c: Counters,
  flags: number,
  baseline?: number,
) {
  if (!(flags & (1 | 4 | 8)) && baseline === undefined && !c.full) return;
  const item: MonitorIncident = { at, state: states.get(at) ?? 'open' };
  if (flags & 1) item.failures = { n: c.http5xx!, total: c.http! };
  if (baseline !== undefined) item.slow = { ms: Math.round(c.httpMs! / c.http!), baseline: Math.round(baseline) };
  if (flags & 4) item.jitter = { n: c.jitterHigh!, total: c.voice! };
  if (flags & 8) item.disconnect = { n: c.abnormal!, total: c.leave! };
  if (c.full) item.full = c.full;
  out.push(item);
}

// Each row contains eight f64 values. Reserve the last hour of each batch
// as read-only input so a boundary never resets the latency baseline.
const ROW_BYTES = 64;
const LOOKBACK = HOUR / WINDOW;

/** Unique five-minute bins, newest first. The query includes a preceding hour. */
export function incidentHistory(bins: Map<number, Counters>, start: number, states: States) {
  const out: MonitorIncident[] = [];
  const lookup = baselineLookup(bins);
  // Keep short histories on the single-window flags + adaptive latency path.
  // For a full scratch batch or more, wait for repeated latency candidates
  // before paying the cost of packing eight counters per window.
  // A late burst with less than half a batch left stays on the short path.
  const lastBatchStart = bins.size >= 1024 ? bins.size - 512 : -1;
  let candidates = 0;
  let processed = 0;
  const entries = bins.entries();
  for (const [at, c] of entries) {
    if (at < start) break;
    const { http = 0, http5xx = 0, httpMs = 0, voice = 0, jitterHigh = 0, leave = 0, abnormal = 0 } = c;
    const flags = wasm.incident_flags(http, http5xx, httpMs, voice, jitterHigh, leave, abnormal);
    if (flags & 2 && ++candidates > 8 && processed <= lastBatchStart) {
      return batchedIncidents([[at, c], ...entries], start, states, out);
    }
    if (flags || c.full) appendIncident(out, states, at, c, flags, flags & 2 ? lookup(at, httpMs / http) : undefined);
    processed++;
  }
  return out;
}

function batchedIncidents(rows: [number, Counters][], start: number, states: States, out: MonitorIncident[]) {
  const capacity = scratchView().byteLength / ROW_BYTES;
  for (let base = 0; base < rows.length; base += capacity - LOOKBACK) {
    if (rows[base]![0] < start) break;
    const count = Math.min(capacity, rows.length - base);
    const report = Math.min(count, capacity - LOOKBACK);
    const view = scratchView();
    for (let i = 0; i < count; i++) {
      const [at, c] = rows[base + i]!;
      const offset = i * ROW_BYTES;
      view.setFloat64(offset, at, true);
      view.setFloat64(offset + 8, c.http ?? 0, true);
      view.setFloat64(offset + 16, c.httpMs ?? 0, true);
      view.setFloat64(offset + 24, c.http5xx ?? 0, true);
      view.setFloat64(offset + 32, c.voice ?? 0, true);
      view.setFloat64(offset + 40, c.jitterHigh ?? 0, true);
      view.setFloat64(offset + 48, c.leave ?? 0, true);
      view.setFloat64(offset + 56, c.abnormal ?? 0, true);
    }
    if (wasm.incident_windows(count, report, WINDOW) !== report) throw new RangeError('Invalid incident windows');
    const result = scratchView();
    for (let i = 0; i < report; i++) {
      const [at, c] = rows[base + i]!;
      if (at < start) break;
      const flags = result.getUint8(i * ROW_BYTES);
      if (flags || c.full)
        appendIncident(out, states, at, c, flags, flags & 2 ? result.getFloat64(i * ROW_BYTES + 8, true) : undefined);
    }
  }
  return out;
}

/** Bound the history and include an extra hour for each window's baseline. Only the last 24 hours accept a change. */
function incidents(sql: SqlStorage, now: number, hours = 24) {
  const until = wasm.window_start(now, WINDOW);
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
  return incidentHistory(bins, start, states);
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
