import { DurableObject } from 'cloudflare:workers';
import { DEFAULT_LOOK, type Look } from '@tangwong/protocol';
import type { MailChoice } from '@tangwong/protocol/mail';
import { type Grant, randomId, SESSION_TTL_S } from './auth';
import type { MailDraft } from './mail';
import { MailOffice } from './mail-office';
import * as mcp from './mcp-store';
import { HISTORY_DAYS, thaiDay } from './metrics';

/**
 * The accounts namespace holds separate session revocation and house index shards, plus the global directory (one instance, `idFromName('accounts')`): linked sign-in identities → TangWong uid,
 * the latest profile of linked accounts (so a new device gets the same name and look), and short-lived
 * codes that connect a LINE group to a house. Identity keys are HMACs, never raw provider ids.
 * One more instance, `idFromName('mail')`, is the mail office (ADR 0055).
 */
export class AccountDO extends DurableObject<Env> {
  private sql: SqlStorage;
  private office: MailOffice | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    if (ctx.id.equals(env.ACCOUNTS.idFromName('mail'))) {
      this.office = new MailOffice(ctx, env);
      return;
    }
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
      CREATE INDEX IF NOT EXISTS line_codes_exp ON line_codes(exp);
      CREATE TABLE IF NOT EXISTS apple_login(id TEXT PRIMARY KEY, sealed TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS apple_login_exp ON apple_login(expires);`);
    this.sql.exec(mcp.MCP_SCHEMA);
    // the name the provider shows for a sign-in, so people can tell their linked accounts apart
    const cols = this.sql.exec<{ name: string }>('PRAGMA table_info(identities)').toArray();
    if (!cols.some((c) => c.name === 'label')) this.sql.exec('ALTER TABLE identities ADD COLUMN label TEXT');
    if (!cols.some((c) => c.name === 'email')) this.sql.exec('ALTER TABLE identities ADD COLUMN email TEXT');
  }

  /** Opaque request and return tickets, bounded even during a provider outage. */
  async saveAppleTicket(id: string, sealed: string) {
    const now = Date.now();
    const expires = now + 90_000;
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(expires);
    this.sql.exec('DELETE FROM apple_login WHERE expires <= ?', now);
    if (this.sql.exec<{ n: number }>('SELECT COUNT(*) n FROM apple_login').one().n >= 4096) return false;
    this.sql.exec('INSERT INTO apple_login VALUES (?, ?, ?)', id, sealed, expires);
    return true;
  }

  async takeAppleTicket(id: string) {
    const result = this.sql
      .exec<{ sealed: string }>('DELETE FROM apple_login WHERE id = ? AND expires > ? RETURNING sealed', id, Date.now())
      .toArray();
    return result[0]?.sealed ?? null;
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
    if (this.office) return this.office.alarm();
    if (this.ctx.id.equals(this.env.ACCOUNTS.idFromName('accounts'))) {
      this.sql.exec('DELETE FROM apple_login WHERE expires <= ?', Date.now());
      const { next } = this.sql.exec<{ next: number | null }>('SELECT MIN(expires) AS next FROM apple_login').one();
      if (next !== null) await this.ctx.storage.setAlarm(next + 30_000);
      return;
    }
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
      mcp.mcpForget(this.sql, uid);
    });
  }

  // ---------- read-only MCP connections (ADR 0036) ----------
  async mcpRegister(name: string, redirects: string[]) {
    return mcp.mcpRegister(this.sql, name, redirects, Date.now());
  }
  async mcpClient(id: string) {
    return mcp.mcpClient(this.sql, id);
  }
  async mcpCode(a: Parameters<typeof mcp.mcpCode>[1]) {
    return mcp.mcpCode(this.sql, a, Date.now());
  }
  async mcpExchange(a: Parameters<typeof mcp.mcpExchange>[1]) {
    return mcp.mcpExchange(this.sql, a, Date.now());
  }
  async mcpRefresh(a: Parameters<typeof mcp.mcpRefresh>[1]) {
    return mcp.mcpRefresh(this.sql, a, Date.now());
  }
  async mcpAuth(access: string, use?: { house: string; tool: string }) {
    return mcp.mcpAuth(this.sql, access, Date.now(), use);
  }
  async mcpApps(uid: string) {
    return mcp.mcpApps(this.sql, uid);
  }
  async mcpDisconnect(uid: string, id: string) {
    const mine = mcp.mcpApps(this.sql, uid).some((a) => a.id === id);
    if (mine) mcp.mcpRevoke(this.sql, id);
    return mine;
  }
  /** Signing out everywhere also cuts every AI connection of the person. */
  async mcpRevokeAll(uid: string) {
    mcp.mcpRevokeUser(this.sql, uid, Date.now());
  }
  async mcpLeave(uid: string | null, house: string, erase = false) {
    this.ctx.storage.transactionSync(() => mcp.mcpLeave(this.sql, uid, house, erase));
  }
  async mcpAudit(by: { uid: string } | { house: string }, limit: number) {
    return mcp.mcpAudit(this.sql, by, limit);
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

  /** Count an account once across providers. Unlinked guest sessions have no global directory. */
  async linkedAccountCount() {
    return this.sql.exec<{ n: number }>('SELECT COUNT(DISTINCT uid) AS n FROM identities').one().n;
  }

  /**
   * Accounts by the Thai day of their oldest kept link, and links by provider and day, newest first. Counts only: an
   * account, a key or a label never leaves.
   */
  async linkHistory() {
    const days = this.sql
      .exec<{ day: number; count: number }>(
        `SELECT day,COUNT(*) count FROM (SELECT ${thaiDay('at')} day FROM (SELECT MIN(at) at FROM identities GROUP BY uid))
         GROUP BY day ORDER BY day DESC LIMIT ?`,
        HISTORY_DAYS,
      )
      .toArray();
    const providers = this.sql
      .exec<{ day: number; provider: string; count: number }>(
        `SELECT ${thaiDay('at')} day,provider,COUNT(*) count FROM identities GROUP BY 1,provider ORDER BY 1 DESC LIMIT ?`,
        HISTORY_DAYS * 8,
      )
      .toArray();
    return { days, providers };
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

  // ---------- cross-device house index ----------
  // These methods run only on homes: shards. Keep their storage out of the hot session path.
  private homesReady = false;
  private homeIndex() {
    if (!this.homesReady) {
      this.sql.exec(`CREATE TABLE IF NOT EXISTS homes(
        seq INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, id TEXT NOT NULL, UNIQUE(owner,id));
        CREATE INDEX IF NOT EXISTS homes_pages ON homes(owner,seq);
        CREATE TABLE IF NOT EXISTS erased_homes(owner TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS pending_homes(
          owner TEXT NOT NULL, ticket TEXT NOT NULL, id TEXT NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY(owner,ticket));`);
      this.homesReady = true;
    }
    return this.sql;
  }

  /** Never update the sequence on repeat visits. Device imports and operator backfills are idempotent. */
  private insertHome(owner: string, id: string) {
    if (!this.sql.exec('SELECT 1 FROM homes WHERE owner = ? AND id = ?', owner, id).toArray().length)
      this.sql.exec('INSERT INTO homes(owner,id) VALUES (?,?)', owner, id);
  }

  private sealed(owner: string) {
    return this.homeIndex().exec('SELECT 1 FROM erased_homes WHERE owner = ?', owner).toArray().length > 0;
  }

  async addHomes(owner: string, ids: string[]) {
    if (!this.sealed(owner)) for (const id of ids) this.insertHome(owner, id);
  }

  /** A crash after SpaceDO commits must not hide the house from an eventual erasure.
   * Preserve uncertain references privately. Reads still require live membership. */
  private recoverHomeChanges(owner: string) {
    const expired = this.sql
      .exec<{ id: string }>(
        'DELETE FROM pending_homes WHERE owner = ? AND expires <= ? RETURNING id',
        owner,
        Date.now(),
      )
      .toArray();
    for (const { id } of expired) this.insertHome(owner, id);
  }

  /** Reserve before changing membership in another DO. Only a server-generated id or a verified invite qualifies. */
  async beginHomeChange(owner: string, id: string) {
    if (this.sealed(owner)) return null;
    this.recoverHomeChanges(owner);
    const ticket = randomId(20);
    this.sql.exec('INSERT INTO pending_homes VALUES (?,?,?,?)', owner, ticket, id, Date.now() + 600_000);
    return ticket;
  }

  async finishHomeChange(owner: string, ticket: string, joined: boolean) {
    const sql = this.homeIndex();
    this.ctx.storage.transactionSync(() => {
      const pending = sql
        .exec<{ id: string }>('DELETE FROM pending_homes WHERE owner = ? AND ticket = ? RETURNING id', owner, ticket)
        .toArray()[0];
      if (joined && pending) this.insertHome(owner, pending.id);
    });
  }

  /** The cursor still works if the last entry from the previous page has since been erased. */
  async homePage(owner: string, before: number, limit: number) {
    const rows = this.homeIndex()
      .exec<{ id: string; seq: number }>(
        'SELECT id,seq FROM homes WHERE owner = ? AND seq < ? ORDER BY seq DESC LIMIT ?',
        owner,
        before,
        limit + 1,
      )
      .toArray();
    return {
      ids: rows.slice(0, limit).map((r) => r.id),
      next: rows.length > limit ? String(rows[limit - 1]!.seq) : null,
    };
  }

  /** Keep references after leaving or a kick until erasure has actually removed the member's data. */
  async removeHomes(owner: string, ids: string[]) {
    const sql = this.homeIndex();
    for (const id of ids) sql.exec('DELETE FROM homes WHERE owner = ? AND id = ?', owner, id);
  }

  /** Atomically seal an empty index. A delayed write or a later migration must never recreate it. */
  async sealHomes(owner: string) {
    const sql = this.homeIndex();
    return this.ctx.storage.transactionSync(() => {
      this.recoverHomeChanges(owner);
      if (sql.exec('SELECT 1 FROM pending_homes WHERE owner = ? LIMIT 1', owner).toArray().length) return false;
      if (sql.exec('SELECT 1 FROM homes WHERE owner = ? LIMIT 1', owner).toArray().length) return false;
      sql.exec('INSERT OR IGNORE INTO erased_homes VALUES (?)', owner);
      return true;
    });
  }

  // ---------- the mail office (ADR 0055), on its own instance ----------
  private get mail(): MailOffice {
    if (!this.office) throw new Error('not_the_mail_office');
    return this.office;
  }
  async mailSettings(uid: string) {
    return this.mail.settings(uid);
  }
  async mailAsk(uid: string, address: string) {
    return this.mail.ask(uid, address);
  }
  async mailConfirm(uid: string, code: string) {
    return this.mail.confirm(uid, code);
  }
  async mailChoose(uid: string, choice: MailChoice) {
    return this.mail.choose(uid, choice);
  }
  async mailTest(uid: string) {
    return this.mail.test(uid);
  }
  async mailStop(ref: string, topic: string) {
    return this.mail.stop(ref, topic);
  }
  async mailForget(uid: string) {
    this.mail.forget(uid);
  }
  async mailFarewell(uid: string) {
    await this.mail.farewell(uid);
  }
  async mailPost(house: string | null, notices: { uid: string; draft: MailDraft }[]) {
    await this.mail.post(house, notices);
  }
  async mailReport(sender: string, draft: MailDraft) {
    await this.mail.answer(sender, draft);
  }
  async mailDrop(house: string, uid: string | null = null) {
    this.mail.drop(house, uid);
  }
  async mailState() {
    return this.mail.state();
  }
  async mailFake(address: string) {
    return this.mail.fake(address);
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
