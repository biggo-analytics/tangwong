import { env, runInDurableObject } from 'cloudflare:test';
import { expect, it } from 'vitest';
import type { AccountDO } from '../src/account-do';
import {
  MCP,
  mcpApps,
  mcpAuth,
  mcpClient,
  mcpCode,
  mcpExchange,
  mcpRefresh,
  mcpRegister,
  sha256,
} from '../src/mcp-store';

const REDIRECT = 'http://127.0.0.1:7777/callback';
const DAY = 86_400_000;
const accounts = () => env.ACCOUNTS.get(env.ACCOUNTS.idFromName('accounts'));
const store = <T>(use: (sql: SqlStorage) => Promise<T>) =>
  runInDurableObject(accounts(), (_o: AccountDO, state) => use(state.storage.sql));

/** Register an app and let this person connect it, all at one moment. */
async function connect(sql: SqlStorage, uid: string, now: number) {
  const client = mcpRegister(sql, 'Test assistant', [REDIRECT], now)!;
  const verifier = `verifier-${client}`;
  const code = await mcpCode(
    sql,
    { uid, client, houses: ['abcdefghij'], challenge: await sha256(verifier), redirect: REDIRECT, issued: now },
    now,
  );
  const tokens = await mcpExchange(sql, { code: code!, client, redirect: REDIRECT, verifier }, now);
  return { client, access: tokens!.access_token, refresh: tokens!.refresh_token };
}

it('gives back the place of a connection that ran out, and of its app', () =>
  store(async (sql) => {
    const start = Date.UTC(2030, 0, 1);
    const idle = await connect(sql, 'u-idle', start);
    const used = await connect(sql, 'u-used', start);
    const renewed = await mcpRefresh(sql, { refresh: used.refresh, client: used.client }, start + 20 * DAY);
    expect(renewed).not.toBeNull();
    // any later connection cleans up: the one whose refresh token ran out goes with its app, the renewed one stays
    await connect(sql, 'u-other', start + 31 * DAY);
    expect(mcpApps(sql, 'u-idle')).toEqual([]);
    expect(mcpClient(sql, idle.client)).toBeNull();
    expect(mcpApps(sql, 'u-used')).toHaveLength(1);
    expect(await mcpRefresh(sql, { refresh: renewed!.refresh_token, client: used.client }, start + 32 * DAY)).toEqual(
      expect.objectContaining({ token_type: 'Bearer' }),
    );
  }));

it('keeps a limited number of apps for one person: the least used one makes room for a new one', () =>
  store(async (sql) => {
    const start = Date.UTC(2031, 0, 1);
    const apps: Awaited<ReturnType<typeof connect>>[] = [];
    for (let i = 0; i < MCP.maxGrants; i++) apps.push(await connect(sql, 'u-many', start + i));
    const friend = await connect(sql, 'u-friend', start);
    const works = async (access: string, now: number, tool?: string) =>
      (await mcpAuth(sql, access, now, tool ? { house: 'abcdefghij', tool } : undefined)).ok;
    // the first one connected is in use, so the second is now the one that was idle the longest
    expect(await works(apps[0]!.access, start + 1000, 'list_houses')).toBe(true);
    apps.push(await connect(sql, 'u-many', start + 2000));
    expect(mcpApps(sql, 'u-many')).toHaveLength(MCP.maxGrants);
    const left = await Promise.all(apps.map((x) => works(x.access, start + 3000)));
    expect(left).toEqual(apps.map((_, i) => i !== 1));
    // nobody else's connection is touched
    expect(await works(friend.access, start + 3000)).toBe(true);
  }));
