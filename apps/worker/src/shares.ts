/*
 * Today's shares of what the whole site has in common: room for files, new houses, the report box, playlists read with
 * the site's YouTube key, places for connected apps and codes sent by e-mail. A guest account is free, so a limit per
 * person stops nobody who makes another one: the network they come from has a share of its own. DirectoryDO counts per
 * UTC day. It is given keyed hashes, never an account id or an address, and drops them when the day is over.
 */

export const SHARES = {
  houses: { person: 25, network: 200 },
  /** Bytes sent, whether or not the file is kept in the end. */
  upload: { person: 500_000_000, network: 1_000_000_000 },
  /** A person's own limit is in `DirectoryDO.report`. */
  reports: { network: 30 },
  /** A person's own limit is in `DirectoryDO.musicPlaylist`. */
  playlists: { network: 240 },
  /** An assistant's own servers register for all of its users, so this one is generous. */
  apps: { network: 300 },
  /** Codes to confirm an address. What one person and one address may have is in mail-office.ts. */
  mail: { network: 40 },
} as const satisfies Record<string, { person?: number; network: number }>;
export type Share = keyof typeof SHARES;

/** Whose share it is, as keyed hashes. Without a network (a local server) only the person is counted. */
export type Sharer = { person?: string; network?: string };

export function prepareShares(sql: SqlStorage) {
  sql.exec(
    'CREATE TABLE IF NOT EXISTS day_shares(day TEXT NOT NULL, k TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY(day, k)) WITHOUT ROWID',
  );
}

const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);

/** Forget the days that are over. True while something is still counted for today. */
export function pruneShares(sql: SqlStorage, now: number): boolean {
  const day = dayOf(now);
  // both sides of today by the key: `<>` would read every row of the day at every count
  sql.exec('DELETE FROM day_shares WHERE day < ? OR day > ?', day, day);
  return sql.exec('SELECT 1 FROM day_shares LIMIT 1').toArray().length > 0;
}

/** Count `n` for this person and this network, or say no (false) when it does not fit in both. A refusal is not counted. */
export function takeShare(sql: SqlStorage, share: Share, who: Sharer, n: number, now: number): boolean {
  pruneShares(sql, now);
  const day = dayOf(now);
  const limits: { person?: number; network: number } = SHARES[share];
  const keys = (['person', 'network'] as const).flatMap((by) => {
    const most = limits[by];
    return who[by] && most !== undefined ? [{ k: `${share}:${by}:${who[by]}`, most }] : [];
  });
  const used = (k: string) =>
    sql.exec<{ n: number }>('SELECT n FROM day_shares WHERE day = ? AND k = ?', day, k).toArray()[0]?.n ?? 0;
  if (keys.some(({ k, most }) => used(k) + n > most)) return false;
  for (const { k } of keys)
    sql.exec(
      'INSERT INTO day_shares(day, k, n) VALUES (?, ?, ?) ON CONFLICT(day, k) DO UPDATE SET n = n + excluded.n',
      day,
      k,
      n,
    );
  return true;
}
