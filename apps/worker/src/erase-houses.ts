import type { Context } from 'hono';
import * as v from 'valibot';
import { accounts, bank, files, space } from './access';
import { forgetAtTables, mailOffice, syncFileUsage } from './house-wipe';
import { type App, body, fail, limit, me } from './http';
import { forgetHouses, indexedHouses, rememberHouses } from './my-houses';

/** Finish all stores before removing the reference. A failed step may be retried after membership is gone. */
export async function eraseHouseData(c: Context<App>, id: string, uid: string) {
  const removed = await files(c, id).removeBy(uid);
  await Promise.all([
    space(c, id).filesRemoved(removed.ids, removed.private),
    accounts(c).mcpLeave(uid, id, true),
    mailOffice(c.env).mailDrop(id, uid),
    bank(c, id).forget(uid),
    forgetAtTables(c.env, id, uid),
    // the house already dropped this person's task attachments: finish removing their bytes before answering
    space(c, id).drainTaskFiles(),
  ]);
  await syncFileUsage(c.env, id);
  await forgetHouses(c.env, uid, [id]);
  // A concurrent rejoin might already have re-indexed this id while files were being removed.
  if (await space(c, id).houseSummary(uid)) await rememberHouses(c.env, uid, [id]);
  return removed.ids.length;
}

/** An erased house can still have a private reference. Drop it for both self-service and operator requests. */
export async function eraseMembership(c: Context<App>, id: string, uid: string) {
  const result = await space(c, id).adminForget(uid);
  if (result.ok) return { files: await eraseHouseData(c, id, uid) };
  if (result.code !== 'no_house') throw fail(409, result.code);
  await accounts(c).mcpLeave(uid, id, true);
  await forgetHouses(c.env, uid, [id]);
  return { files: 0, houseMissing: true };
}

/**
 * One house per call bounds table fan-out. The authenticated account determines both keys,
 * including for a ban or a house the person left. No house identifiers are disclosed.
 */
export async function eraseNextHouse(c: Context<App>) {
  const { uid } = me(c);
  await limit(c, 'erase-houses');
  const expected = await body(c, v.strictObject({ uid: v.string() }));
  if (uid !== expected.uid) throw fail(409, 'account_changed');
  const { ids, next } = await indexedHouses(c.env, uid, undefined, 1);
  const id = ids[0];
  if (id) await eraseMembership(c, id, uid);
  return c.json({ ok: true, more: next !== null });
}
