import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { analytics, prepareMetrics, readCounters, WINDOW } from '../src/metrics';
import { compare } from './compare';

// In-memory SQLite exercises the same SQL and binding counts. Timings include both
// cursor passes in the old path. Production query behavior is tested under workerd.
for (const hours of [1, 24, 168]) {
  it(`measures dashboard aggregation over ${hours} hours`, () => {
    const db = new DatabaseSync(':memory:');
    const sql = {
      exec(query, ...args) {
        const stmt = db.prepare(query);
        if (query.startsWith('CREATE')) return stmt.run(...args);
        const rows = stmt.all(...args);
        Object.defineProperty(rows, 'toArray', { value: () => rows });
        return rows;
      },
    };
    try {
      prepareMetrics(sql);
      const insert = db.prepare('INSERT INTO monitor_bins VALUES (?,?,?)');
      const until = hours * 3600000;
      for (let at = 0; at < until; at += WINDOW) {
        if (at % (WINDOW * 13) === 0) continue;
        for (const metric of ['http', 'http5xx', 'httpMs', 'voice', 'voiceExpected', 'voiceMissing', 'game.xo'])
          insert.run(at, metric, 2 + at / WINDOW);
      }
      const result = analytics(sql, hours, until);
      const old = () => {
        const groups = new Map();
        const rows = sql.exec(
          'SELECT at-((at-?)%?) AS bucket,kind,SUM(value) AS total FROM monitor_bins WHERE at>=? AND at<? GROUP BY bucket,kind ORDER BY bucket',
          0,
          result.step,
          0,
          until,
        );
        for (const { bucket: at, kind, total } of rows) {
          const counts = groups.get(at) ?? {};
          counts[kind] = total;
          groups.set(at, counts);
        }
        const versions = sql
          .exec(
            'SELECT version,MAX(at) latest,SUM(requests) requests,SUM(ms) ms,SUM(errors) errors FROM monitor_versions WHERE at>=? AND at<? GROUP BY version ORDER BY latest DESC,version LIMIT 5',
            0,
            until,
          )
          .toArray();
        return {
          from: 0,
          until,
          step: result.step,
          bins: Array.from(groups, ([at, counts]) => ({ at, counts })),
          counts: readCounters(sql, 0, until),
          versions,
          releases: [],
        };
      };
      expect(result).toEqual(old());
      compare(
        `analytics including SQLite ${hours}h`,
        hours === 168 ? 4 : 20,
        () => old().counts.http,
        () => analytics(sql, hours, until).counts.http,
      );
    } finally {
      db.close();
    }
  });
}
