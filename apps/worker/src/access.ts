import type { Context } from 'hono';
import { type App, fail, me } from './http';
import type { HouseAccess } from './space-do';

export const HOUSE_ID = /^[a-z0-9]{10}$/;
const HINT = { locationHint: 'apac' } as const;

export const space = (c: Context<App>, id: string) => c.env.SPACE.get(c.env.SPACE.idFromName(id), HINT);
export const bank = (c: Context<App>, id: string) => c.env.BANK.get(c.env.BANK.idFromName(id), HINT);
export const accounts = (c: Context<App>) => c.env.ACCOUNTS.get(c.env.ACCOUNTS.idFromName('accounts'), HINT);
export const files = (c: Context<App>, id: string) => c.env.FILES.get(c.env.FILES.idFromName(id), HINT);

export function houseId(c: Context<App>): string {
  const id = c.req.param('id') ?? '';
  if (!HOUSE_ID.test(id)) throw fail(404, 'no_house');
  return id;
}

export async function member(c: Context<App>, options?: HouseAccess) {
  const s = me(c);
  const id = houseId(c);
  const r = await space(c, id).access(s.uid, options);
  if (!r.ok) throw fail(r.code === 'no_house' ? 404 : 403, r.code);
  return { s, id, role: r.role, rooms: r.rooms, staff: r.staff, quota: r.quota, links: r.links };
}

/** What only the owner does and no permission covers (the LINE group link). */
export async function ownerOnly(c: Context<App>) {
  const m = await member(c);
  if (m.role !== 'owner') throw fail(403, 'owner_only');
  return m;
}
