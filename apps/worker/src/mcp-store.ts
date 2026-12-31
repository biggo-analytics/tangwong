import { b64url, randomId } from './auth';

/** Limits of the read-only MCP connection (ADR 0036). */
export const MCP = {
  codeMs: 60_000,
  accessMs: 3_600_000,
  refreshMs: 30 * 86_400_000,
  perMinute: 60,
  perDay: 2000,
  clientIdleMs: 30 * 86_400_000,
  auditKeepMs: 90 * 86_400_000,
  maxClients: 5000,
  /** Apps one person keeps connected. Each holds one of the places above, which everybody shares. */
  maxGrants: 10,
  maxHouses: 20,
} as const;

export const MCP_SCHEMA = `
  CREATE TABLE IF NOT EXISTS mcp_clients(id TEXT PRIMARY KEY, name TEXT NOT NULL, redirects TEXT NOT NULL, at INTEGER NOT NULL, used INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS mcp_codes(hash TEXT PRIMARY KEY, client TEXT NOT NULL, uid TEXT NOT NULL, houses TEXT NOT NULL, challenge TEXT NOT NULL, redirect TEXT NOT NULL, exp INTEGER NOT NULL, issued INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS mcp_cutoff(uid TEXT PRIMARY KEY, at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS mcp_grants(id TEXT PRIMARY KEY, uid TEXT NOT NULL, client TEXT NOT NULL, houses TEXT NOT NULL, at INTEGER NOT NULL, last INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS mcp_grants_uid ON mcp_grants(uid);
  CREATE TABLE IF NOT EXISTS mcp_tokens(hash TEXT PRIMARY KEY, grant_id TEXT NOT NULL, kind TEXT NOT NULL, exp INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS mcp_tokens_grant ON mcp_tokens(grant_id);
  CREATE TABLE IF NOT EXISTS mcp_audit(id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, uid TEXT NOT NULL, grant_id TEXT NOT NULL, client TEXT NOT NULL, house TEXT NOT NULL, tool TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS mcp_audit_grant ON mcp_audit(grant_id, at);
  CREATE INDEX IF NOT EXISTS mcp_audit_uid ON mcp_audit(uid, at);
  CREATE INDEX IF NOT EXISTS mcp_audit_house ON mcp_audit(house, at);`;

/** Only the hash of a secret is stored. */
export async function sha256(text: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));
}

const secret = () => randomId(43, 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789');

export interface McpGrant {
  id: string;
  uid: string;
  client: string;
  houses: string[];
}

type GrantRow = { id: string; uid: string; client: string; houses: string };
const toGrant = (r: GrantRow): McpGrant => ({ id: r.id, uid: r.uid, client: r.client, houses: JSON.parse(r.houses) });

export function mcpPurge(sql: SqlStorage, now: number) {
  sql.exec('DELETE FROM mcp_codes WHERE exp <= ?', now);
  sql.exec('DELETE FROM mcp_tokens WHERE exp <= ?', now);
  sql.exec('DELETE FROM mcp_audit WHERE at < ?', now - MCP.auditKeepMs);
  // Sessions last a year, so a cutoff older than that can no longer match any session.
  sql.exec('DELETE FROM mcp_cutoff WHERE at < ?', now - 366 * 86_400_000);
  // A connection whose last token ran out can never be used again, and would hold its app's place for ever. (One made
  // this very moment has no token yet.)
  sql.exec('DELETE FROM mcp_grants WHERE at < ? AND id NOT IN (SELECT grant_id FROM mcp_tokens)', now - MCP.accessMs);
  // An app that never asked anyone for consent goes after an hour; one that did, after 30 idle days.
  sql.exec(
    'DELETE FROM mcp_clients WHERE ((used = 0 AND at < ?) OR (used > 0 AND used < ?)) AND id NOT IN (SELECT client FROM mcp_grants)',
    now - 3_600_000,
    now - MCP.clientIdleMs,
  );
}

export function mcpRevoke(sql: SqlStorage, grantId: string) {
  sql.exec('DELETE FROM mcp_tokens WHERE grant_id = ?', grantId);
  sql.exec('DELETE FROM mcp_grants WHERE id = ?', grantId);
}

/** A fresh pair for a grant. Any older access token of the grant stops working. */
async function issue(sql: SqlStorage, grantId: string, now: number) {
  const access = `twa_${secret()}`;
  const refresh = `twr_${secret()}`;
  sql.exec("DELETE FROM mcp_tokens WHERE grant_id = ? AND kind = 'a'", grantId);
  sql.exec(
    'INSERT INTO mcp_tokens(hash, grant_id, kind, exp) VALUES (?, ?, ?, ?)',
    await sha256(access),
    grantId,
    'a',
    now + MCP.accessMs,
  );
  sql.exec(
    'INSERT INTO mcp_tokens(hash, grant_id, kind, exp) VALUES (?, ?, ?, ?)',
    await sha256(refresh),
    grantId,
    'r',
    now + MCP.refreshMs,
  );
  return {
    access_token: access,
    refresh_token: refresh,
    token_type: 'Bearer',
    expires_in: MCP.accessMs / 1000,
    scope: 'read',
  };
}

export function mcpRegister(sql: SqlStorage, name: string, redirects: string[], now: number): string | null {
  mcpPurge(sql, now);
  const count = () => sql.exec<{ n: number }>('SELECT COUNT(*) n FROM mcp_clients').one().n;
  // When full, make room by dropping the oldest apps nobody ever authorized.
  if (count() >= MCP.maxClients)
    sql.exec('DELETE FROM mcp_clients WHERE id IN (SELECT id FROM mcp_clients WHERE used = 0 ORDER BY at LIMIT 500)');
  if (count() >= MCP.maxClients) return null;
  const id = `mc_${randomId(24)}`;
  sql.exec('INSERT INTO mcp_clients VALUES (?, ?, ?, ?, 0)', id, name, JSON.stringify(redirects), now);
  return id;
}

export function mcpClient(sql: SqlStorage, id: string) {
  const r = sql
    .exec<{ id: string; name: string; redirects: string }>(
      'SELECT id, name, redirects FROM mcp_clients WHERE id = ?',
      id,
    )
    .toArray()[0];
  return r ? { id: r.id, name: r.name, redirects: JSON.parse(r.redirects) as string[] } : null;
}

/** Was this person's sign-in issued at or before the moment they signed out everywhere? */
function signedOutSince(sql: SqlStorage, uid: string, issued: number): boolean {
  const c = sql.exec<{ at: number }>('SELECT at FROM mcp_cutoff WHERE uid = ?', uid).toArray()[0];
  return !!c && issued <= c.at;
}

export async function mcpCode(
  sql: SqlStorage,
  a: { uid: string; client: string; houses: string[]; challenge: string; redirect: string; issued: number },
  now: number,
): Promise<string | null> {
  const c = mcpClient(sql, a.client);
  if (!c?.redirects.includes(a.redirect) || !a.houses.length || a.houses.length > MCP.maxHouses) return null;
  const code = `twc_${secret()}`;
  const hash = await sha256(code);
  // No await from here to the insert: a sign-out everywhere cannot slip in between.
  if (signedOutSince(sql, a.uid, a.issued)) return null;
  sql.exec(
    'INSERT INTO mcp_codes VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    hash,
    a.client,
    a.uid,
    JSON.stringify([...new Set(a.houses)]),
    a.challenge,
    a.redirect,
    now + MCP.codeMs,
    a.issued,
  );
  sql.exec('UPDATE mcp_clients SET used = ? WHERE id = ?', now, a.client);
  return code;
}

export async function mcpExchange(
  sql: SqlStorage,
  a: { code: string; client: string; redirect: string; verifier: string },
  now: number,
) {
  mcpPurge(sql, now);
  const row = sql
    .exec<{
      client: string;
      uid: string;
      houses: string;
      challenge: string;
      redirect: string;
      exp: number;
      issued: number;
    }>(
      'DELETE FROM mcp_codes WHERE hash = ? RETURNING client, uid, houses, challenge, redirect, exp, issued',
      await sha256(a.code),
    )
    .toArray()[0];
  if (!row || row.exp <= now || row.client !== a.client || row.redirect !== a.redirect) return null;
  if ((await sha256(a.verifier)) !== row.challenge) return null;
  if (signedOutSince(sql, row.uid, row.issued)) return null;
  // One grant per person and app: connecting again replaces the earlier choice.
  const old = sql
    .exec<{ id: string }>('SELECT id FROM mcp_grants WHERE uid = ? AND client = ?', row.uid, row.client)
    .toArray();
  for (const g of old) mcpRevoke(sql, g.id);
  const id = `mg_${randomId(20)}`;
  sql.exec(
    'INSERT INTO mcp_grants(id, uid, client, houses, at) VALUES (?, ?, ?, ?, ?)',
    id,
    row.uid,
    row.client,
    row.houses,
    now,
  );
  // One app too many: the connection this person has used least recently makes room for the new one.
  for (const g of sql
    .exec<{ id: string }>(
      'SELECT id FROM mcp_grants WHERE uid = ? AND id <> ? ORDER BY MAX(last, at) DESC LIMIT -1 OFFSET ?',
      row.uid,
      id,
      MCP.maxGrants - 1,
    )
    .toArray())
    mcpRevoke(sql, g.id);
  return issue(sql, id, now);
}

export async function mcpRefresh(sql: SqlStorage, a: { refresh: string; client: string }, now: number) {
  const hash = await sha256(a.refresh);
  const t = sql
    .exec<{ grant_id: string; exp: number; used: number }>(
      "SELECT grant_id, exp, used FROM mcp_tokens WHERE hash = ? AND kind = 'r'",
      hash,
    )
    .toArray()[0];
  if (!t) return null;
  const g = sql.exec<GrantRow>('SELECT id, uid, client, houses FROM mcp_grants WHERE id = ?', t.grant_id).toArray()[0];
  if (!g || g.client !== a.client || t.exp <= now) return null;
  // An old refresh token shown again means it leaked: the whole grant goes.
  if (t.used) {
    mcpRevoke(sql, g.id);
    return null;
  }
  sql.exec('UPDATE mcp_tokens SET used = 1 WHERE hash = ?', hash);
  return issue(sql, g.id, now);
}

/** Who holds this access token? With `tool`, the call also counts against the limits and is logged (no content). */
export async function mcpAuth(sql: SqlStorage, access: string, now: number, use?: { house: string; tool: string }) {
  const r = sql
    .exec<GrantRow & { exp: number }>(
      "SELECT g.id, g.uid, g.client, g.houses, t.exp FROM mcp_tokens t JOIN mcp_grants g ON g.id = t.grant_id WHERE t.hash = ? AND t.kind = 'a'",
      await sha256(access),
    )
    .toArray()[0];
  if (!r || r.exp <= now) return { ok: false, code: 'invalid_token' } as const;
  const grant = toGrant(r);
  if (use) {
    // A house outside the grant is logged under '*', never under the house it named.
    const granted = use.house === '*' || grant.houses.includes(use.house);
    const house = granted ? use.house : '*';
    const n = (since: number) =>
      sql.exec<{ n: number }>('SELECT COUNT(*) n FROM mcp_audit WHERE grant_id = ? AND at > ?', grant.id, since).one()
        .n;
    if (n(now - 60_000) >= MCP.perMinute || n(now - 86_400_000) >= MCP.perDay)
      return { ok: false, code: 'rate_limited' } as const;
    const id = sql
      .exec<{ id: number }>(
        'INSERT INTO mcp_audit(at, uid, grant_id, client, house, tool) VALUES (?, ?, ?, ?, ?, ?) RETURNING id',
        now,
        grant.uid,
        grant.id,
        grant.client,
        house,
        use.tool,
      )
      .one().id;
    sql.exec('UPDATE mcp_grants SET last = ? WHERE id = ?', now, grant.id);
    if (id % 100 === 0) mcpPurge(sql, now);
    if (!granted) return { ok: false, code: 'house_not_connected' } as const;
  }
  return { ok: true, grant } as const;
}

export function mcpApps(sql: SqlStorage, uid: string) {
  return sql
    .exec<{ id: string; name: string; houses: string; at: number; last: number }>(
      'SELECT g.id, c.name, g.houses, g.at, g.last FROM mcp_grants g JOIN mcp_clients c ON c.id = g.client WHERE g.uid = ? ORDER BY g.at DESC',
      uid,
    )
    .toArray()
    .map((r) => ({ id: r.id, name: r.name, houses: JSON.parse(r.houses) as string[], at: r.at, last: r.last }));
}

/** Cut every connection of a person (sign out everywhere). The audit rows stay: the house owner still sees them. */
export function mcpRevokeUser(sql: SqlStorage, uid: string, now?: number) {
  // Remember the moment, so that a request already under way with the old sign-in cannot create a new grant.
  if (now !== undefined) sql.exec('INSERT OR REPLACE INTO mcp_cutoff(uid, at) VALUES (?, ?)', uid, now);
  for (const g of sql.exec<{ id: string }>('SELECT id FROM mcp_grants WHERE uid = ?', uid).toArray())
    mcpRevoke(sql, g.id);
  sql.exec('DELETE FROM mcp_codes WHERE uid = ?', uid);
}

/** Erasing the account removes the audit rows as well. */
export function mcpForget(sql: SqlStorage, uid: string) {
  mcpRevokeUser(sql, uid);
  sql.exec('DELETE FROM mcp_cutoff WHERE uid = ?', uid);
  sql.exec('DELETE FROM mcp_audit WHERE uid = ?', uid);
}

/** The person left the house or the house was turned off: it no longer appears in their grants. */
export function mcpLeave(sql: SqlStorage, uid: string | null, house: string, erase: boolean) {
  // Null uid means that the owner disabled the whole house. Consent must be renewed after rejoining or re-enabling.
  // Pending codes keep their original scope, so invalidate any that could recreate a removed grant.
  const where = 'WHERE (? IS NULL OR uid = ?) AND ? IN (SELECT value FROM json_each(houses))';
  sql.exec(`DELETE FROM mcp_codes ${where}`, uid, uid, house);
  sql.exec(
    `UPDATE mcp_grants SET houses = (SELECT json_group_array(value) FROM json_each(houses) WHERE value != ?) ${where}`,
    house,
    uid,
    uid,
    house,
  );
  if (erase) sql.exec('DELETE FROM mcp_audit WHERE house = ? AND (? IS NULL OR uid = ?)', house, uid, uid);
}

export function mcpAudit(sql: SqlStorage, by: { uid: string } | { house: string }, limit: number) {
  const [col, value] = 'uid' in by ? ['uid', by.uid] : ['house', by.house];
  return sql
    .exec<{ at: number; uid: string; name: string | null; house: string; tool: string }>(
      `SELECT a.at, a.uid, c.name, a.house, a.tool FROM mcp_audit a LEFT JOIN mcp_clients c ON c.id = a.client WHERE a.${col} = ? ORDER BY a.id DESC LIMIT ?`,
      value,
      limit,
    )
    .toArray();
}
