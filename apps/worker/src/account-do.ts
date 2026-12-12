import { DurableObject } from 'cloudflare:workers';
import { DEFAULT_LOOK, type Look } from '@tangwong/protocol';
import { type Grant, randomId, SESSION_TTL_S } from './auth';

/**
 * The accounts namespace holds session revocation shards and the global directory (one instance, `idFromName('accounts')`): linked sign-in identities → TangWong uid,
 * the latest profile of linked accounts (so a new device gets the same name and look), and short-lived
 * codes that connect a LINE group to a house. Identity keys are HMACs, never raw provider ids.
 */
export class AccountDO extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    if (!ctx.id.equals(env.ACCOUNTS.idFromName('accounts'))) {
      this.sql.exec(`CREATE TABLE IF NOT EXISTS revoked(owner TEXT, sid TEXT, cutoff INTEGER NOT NULL, expires INTEGER NOT NULL,
        PRIMARY KEY(owner, sid));
        CREATE INDEX IF NOT EXISTS revoked_expiry ON revoked(expires);`);
      return;
    }
    this.sql.exec(`CREATE TABLE IF NOT EXISTS identities(k TEXT PRIMARY KEY, provider TEXT NOT NULL, uid TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS identities_uid ON identities(uid);
      CREATE TABLE IF NOT EXISTS profiles(uid TEXT PRIMARY KEY, name TEXT NOT NULL, look TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS line_codes(code TEXT PRIMARY KEY, house TEXT NOT NULL, exp INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS line_codes_house ON line_codes(house);
      CREATE INDEX IF NOT EXISTS line_codes_exp ON line_codes(exp);`);
    // the name the provider shows for a sign-in, so people can tell their linked accounts apart
    const cols = this.sql.exec<{ name: string }>('PRAGMA table_info(identities)').toArray();
    if (!cols.some((c) => c.name === 'label')) this.sql.exec('ALTER TABLE identities ADD COLUMN label TEXT');
    if (!cols.some((c) => c.name === 'email')) this.sql.exec('ALTER TABLE identities ADD COLUMN email TEXT');
  }

  /** Two indexed keys on the user's shard. An empty sid revokes all grants issued through the cutoff. */
  async revoked(owner: string, grant: Grant): Promise<boolean> {
    return (
      this.sql
        .exec(
          "SELECT 1 FROM revoked WHERE owner = ? AND sid IN ('', ?) AND cutoff >= ? LIMIT 1",
          owner,
          grant.sid,
          grant.issued,
        )
        .toArray().length > 0
    );
  }

  async revoke(owner: string, grant?: Grant): Promise<void> {
    const now = Date.now();
    const expires = grant?.expires ?? now + SESSION_TTL_S * 1000;
    this.sql.exec(
      'INSERT OR REPLACE INTO revoked VALUES (?, ?, ?, ?)',
      owner,
      grant?.sid ?? '',
      grant?.issued ?? now,
      expires,
    );
    // Batch expired marker cleanup by day, including for shards that receive no further logins.
    const alarm = await this.ctx.storage.getAlarm();
    if (alarm === null || expires < alarm - 86_400_000) await this.ctx.storage.setAlarm(expires + 86_400_000);
  }

  override async alarm(): Promise<void> {
    this.sql.exec('DELETE FROM revoked WHERE expires <= ?', Date.now());
    const { next } = this.sql.exec<{ next: number | null }>('SELECT MIN(expires) AS next FROM revoked').one();
    if (next !== null) await this.ctx.storage.setAlarm(next + 86_400_000);
  }

  /**
   * Sign-in finished. A known identity returns its account. A new one is linked to the guest who is
   * signed in on this device, or becomes a new account.
   */
  async resolve(p: {
    key: string;
    provider: string;
    /** The display name the provider gave (kept to tell linked accounts apart). */
    label?: string;
    /** The sign-in's email when the provider gives it (Google); shown only to the owner. */
    email?: string;
    current: { uid: string; name: string; look: Look } | null;
    fresh: { uid: string; name: string };
  }): Promise<{ uid: string; name: string; look: Look; how: 'existing' | 'linked' | 'new' }> {
    const row = this.sql.exec<{ uid: string }>('SELECT uid FROM identities WHERE k = ?', p.key).toArray()[0];
    if (row) {
      if (p.label) this.sql.exec('UPDATE identities SET label = ? WHERE k = ?', p.label, p.key);
      if (p.email) this.sql.exec('UPDATE identities SET email = ? WHERE k = ?', p.email, p.key);
      const prof = this.profile(row.uid);
      return { uid: row.uid, name: prof?.name ?? p.fresh.name, look: prof?.look ?? DEFAULT_LOOK, how: 'existing' };
    }
    const who = p.current ?? { uid: p.fresh.uid, name: p.fresh.name, look: DEFAULT_LOOK };
    const now = Date.now();
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(
        'INSERT INTO identities(k, provider, uid, at, label, email) VALUES (?, ?, ?, ?, ?, ?)',
        p.key,
        p.provider,
        who.uid,
        now,
        p.label ?? null,
        p.email ?? null,
      );
      this.sql.exec(
        'INSERT OR REPLACE INTO profiles(uid, name, look, at) VALUES (?, ?, ?, ?)',
        who.uid,
        who.name,
        JSON.stringify(who.look),
        now,
      );
    });
    return { ...who, how: p.current ? 'linked' : 'new' };
  }

  private profile(uid: string): { name: string; look: Look } | null {
    const r = this.sql
      .exec<{ name: string; look: string }>('SELECT name, look FROM profiles WHERE uid = ?', uid)
      .toArray()[0];
    return r ? { name: r.name, look: JSON.parse(r.look) as Look } : null;
  }

  /** The saved name and look of a linked account (null when it never linked a sign-in). */
  async getProfile(uid: string): Promise<{ name: string; look: Look } | null> {
    return this.profile(uid);
  }

  /** Right to erasure: drop every sign-in linked to this uid and its saved profile. */
  async forget(uid: string): Promise<void> {
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('DELETE FROM identities WHERE uid = ?', uid);
      this.sql.exec('DELETE FROM profiles WHERE uid = ?', uid);
    });
  }

  /** Keep the profile of a linked account current. Ignored for accounts that never linked a sign-in. */
  async saveProfile(uid: string, name: string, look: Look): Promise<void> {
    this.sql.exec(
      'UPDATE profiles SET name = ?, look = ?, at = ? WHERE uid = ?',
      name,
      JSON.stringify(look),
      Date.now(),
      uid,
    );
  }

  /** The sign-ins linked to an account. `id` is a short prefix of the identity key (an HMAC, not a provider id). */
  async links(
    uid: string,
  ): Promise<{ id: string; provider: string; label: string | null; email: string | null; at: number }[]> {
    return this.sql
      .exec<{ k: string; provider: string; label: string | null; email: string | null; at: number }>(
        'SELECT k, provider, label, email, at FROM identities WHERE uid = ? ORDER BY at',
        uid,
      )
      .toArray()
      .map((r) => ({ id: r.k.slice(0, 16), provider: r.provider, label: r.label, email: r.email, at: r.at }));
  }

  /** Unlink one sign-in of this account. Returns how many remain, or -1 when there is no such link. */
  async unlink(uid: string, id: string): Promise<number> {
    const hit = this.sql
      .exec<{ k: string }>('SELECT k FROM identities WHERE uid = ? AND substr(k, 1, 16) = ?', uid, id)
      .toArray()[0];
    if (!hit) return -1;
    this.sql.exec('DELETE FROM identities WHERE k = ?', hit.k);
    return this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM identities WHERE uid = ?', uid).one().n;
  }

  async linkedProviders(uid: string): Promise<string[]> {
    return this.sql
      .exec<{ provider: string }>('SELECT DISTINCT provider FROM identities WHERE uid = ? ORDER BY provider', uid)
      .toArray()
      .map((r) => r.provider);
  }

  // ---------- LINE group link codes ----------
  async newLineCode(house: string, ttlMs = 30 * 60_000): Promise<string> {
    const now = Date.now();
    return this.ctx.storage.transactionSync(() => {
      this.sql.exec('DELETE FROM line_codes WHERE exp <= ? OR house = ?', now, house);
      // A collision must never reassign an outstanding code to a different house.
      for (let attempt = 0; attempt < 4; attempt++) {
        const code = randomId(6, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
        const insert = this.sql.exec('INSERT OR IGNORE INTO line_codes VALUES (?, ?, ?)', code, house, now + ttlMs);
        if (insert.rowsWritten) return code;
      }
      throw new Error('code_unavailable');
    });
  }

  async cancelLineCode(house: string): Promise<void> {
    this.sql.exec('DELETE FROM line_codes WHERE house = ?', house);
  }

  /** One-time: returns the house and forgets the code. */
  async useLineCode(code: string): Promise<string | null> {
    const r = this.sql
      .exec<{ house: string }>('DELETE FROM line_codes WHERE code = ? AND exp > ? RETURNING house', code, Date.now())
      .toArray()[0];
    return r?.house ?? null;
  }
}
