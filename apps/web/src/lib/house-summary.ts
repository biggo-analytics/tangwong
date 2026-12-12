import type { Role } from '@tangwong/protocol';

export interface KnownHouse {
  id: string;
  name: string;
  role: Role;
  at: number;
}

export const houseId = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9]{10}$/.test(id);

/** Neither a cached entry nor the server's list grants access to the house. */
export const validHouse = (h: KnownHouse) =>
  houseId(h?.id) && typeof h.name === 'string' && (h.role === 'member' || h.role === 'owner') && Number.isFinite(h.at);
