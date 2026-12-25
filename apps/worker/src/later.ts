/**
 * Things a person set to happen later (a message to post, a reminder to show) each live in their own table with a
 * due time in ms. The house has one alarm, so every such table is listed here and `nextLaterDue` gives the earliest
 * due time among all of them. `scheduleAlarm` asks it; each feature runs its own "fire what is due" step in `alarm()`.
 * To add one: append `{ table, col }` to LATER_TABLES (names are constants, never user input).
 */
export const LATER_TABLES: readonly { table: string; col: string }[] = [
  { table: 'chat_sched', col: 'at' },
  { table: 'chat_remind', col: 'at' },
];

/** The earliest due time (ms) across all LATER_TABLES, or null when nothing waits. */
export function nextLaterDue(sql: SqlStorage): number | null {
  let next: number | null = null;
  for (const { table, col } of LATER_TABLES) {
    const at = sql.exec<{ at: number | null }>(`SELECT MIN(${col}) AS at FROM ${table}`).one().at;
    if (at !== null && (next === null || at < next)) next = at;
  }
  return next;
}
