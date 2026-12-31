import { GAMES, gameOfTable, tableIdsOf } from '@tangwong/games';
import type { TableDO } from './table-do';

/** Every card table a house can run, across all installed games. */
export const ALL_TABLES: readonly string[] = GAMES.flatMap(tableIdsOf);

/** Games whose tables live in an older, game-specific namespace. Everything else uses TABLE. */
const LEGACY_NAMESPACE: Record<string, 'DUMMY'> = { dummy: 'DUMMY' };

/** The Durable Object for one table (named `<house>:<table>`). */
export function tableStub(env: Env, house: string, table: string) {
  const legacy = LEGACY_NAMESPACE[gameOfTable(table)?.id ?? ''];
  const ns = (legacy ? env[legacy] : env.TABLE) as unknown as DurableObjectNamespace<TableDO>;
  return ns.get(ns.idFromName(`${house}:${table}`), { locationHint: 'apac' });
}

export const directory = (env: Env) => env.DIRECTORY.get(env.DIRECTORY.idFromName('directory'));
/** The one place that knows where somebody gets mail (ADR 0055). */
export const mailOffice = (env: Env) => env.ACCOUNTS.get(env.ACCOUNTS.idFromName('mail'), { locationHint: 'apac' });

/** Tell the site-wide counter what a house holds now. A missed call is put right by the daily recount. */
export async function syncFileUsage(env: Env, house: string, hold?: string): Promise<void> {
  try {
    const bytes = await env.FILES.get(env.FILES.idFromName(house)).totalBytes();
    await directory(env).setFileUsage(house, bytes, hold);
  } catch {
    console.error('file usage');
  }
}

/** Erase one person's table chat at every table the house can run (PDPA erasure: forget-me and the operator's). */
export async function forgetAtTables(env: Env, id: string, uid: string): Promise<void> {
  await Promise.all(ALL_TABLES.map((t) => tableStub(env, id, t).forget(uid)));
}

/** Erase everything a house owns outside its SpaceDO: card tables, the chip bank and shared files. */
export async function wipeHouseParts(env: Env, id: string): Promise<void> {
  await Promise.all([
    ...ALL_TABLES.map((t) => tableStub(env, id, t).wipe()),
    env.ACCOUNTS.get(env.ACCOUNTS.idFromName('accounts')).mcpLeave(null, id, true),
    mailOffice(env).mailDrop(id),
    env.BANK.get(env.BANK.idFromName(id)).wipe(),
    env.FILES.get(env.FILES.idFromName(id)).wipe(),
    directory(env).teamBindings(id, []),
  ]);
  await syncFileUsage(env, id);
}
