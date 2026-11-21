/**
 * Erase a SQLite-backed Durable Object when its house is deleted: tell and disconnect every socket,
 * cancel the alarm, delete all storage, then recreate the empty schema so the live instance keeps working.
 */
export async function wipeStorage(ctx: DurableObjectState, recreate: () => void): Promise<void> {
  for (const ws of ctx.getWebSockets()) {
    try {
      ws.send(JSON.stringify({ v: 1, t: 'deleted' }));
      ws.close(4004, 'house deleted');
    } catch {
      // already closing
    }
  }
  await ctx.storage.deleteAlarm();
  await ctx.storage.deleteAll();
  recreate();
}
