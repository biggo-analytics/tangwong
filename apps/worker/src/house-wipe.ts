import { TABLE_IDS } from '@tangwong/protocol';

/** Every card table a house can run (TableDO and DummyDO instances are named `<house>:<table>`). */
export const POK_TABLES = TABLE_IDS.pokdeng;
export const DUMMY_TABLES = TABLE_IDS.dummy;

export const directory = (env: Env) => env.DIRECTORY.get(env.DIRECTORY.idFromName('directory'));

/** Erase everything a house owns outside its SpaceDO: card tables, the chip bank and shared files. */
export async function wipeHouseParts(env: Env, id: string): Promise<void> {
  await Promise.all([
    ...POK_TABLES.map((t) => env.TABLE.get(env.TABLE.idFromName(`${id}:${t}`)).wipe()),
    ...DUMMY_TABLES.map((t) => env.DUMMY.get(env.DUMMY.idFromName(`${id}:${t}`)).wipe()),
    env.BANK.get(env.BANK.idFromName(id)).wipe(),
    env.FILES.get(env.FILES.idFromName(id)).wipe(),
  ]);
}
