import { ApiError, api } from './api';
import { houseId } from './house-summary';
import { clearLegacyHouses, knownHouses, me } from './store';
import { storeGet, storeSet } from './util';

/** Older clients kept up to twenty recent houses locally. Send only ids, never trust names or roles from that list. */
export async function syncLegacyHouses(uid: string, signal?: AbortSignal) {
  const key = `tw-house-sync-${uid}`;
  const active = () => !signal?.aborted && me.peek()?.uid === uid;
  if (!active()) throw new ApiError(0, 'cancelled');
  if (storeGet(key, false)) return;
  // Even a browser-wide legacy list can be shared by different people. Only the Worker can recover memberships.
  const old = storeGet<{ id: string }[]>('tw-houses', []);
  const ids = [
    ...new Set(
      [...knownHouses.peek(), ...(Array.isArray(old) ? old.slice(0, 20) : [])].map((h) => h?.id).filter(houseId),
    ),
  ].slice(0, 20);
  if (ids.length) {
    const result = await api.rememberLegacy(ids, signal);
    if (!active()) throw new ApiError(0, 'cancelled');
    if (result.ok !== true) throw new ApiError(200, 'invalid_response');
    if (result.uid !== uid) throw new ApiError(401, 'no_session');
  }
  if (old?.length) clearLegacyHouses();
  storeSet(key, true);
}
