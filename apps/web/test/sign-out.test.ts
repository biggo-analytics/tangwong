import { DEFAULT_LOOK } from '@tangwong/protocol';
import { afterEach, expect, it, vi } from 'vitest';
import * as push from '../src/lib/push';
import { finishSignOut, watchSignOut } from '../src/lib/sign-out';
import { knownHouses, me, rememberHouse, toast, toasts } from '../src/lib/store';

const first = { uid: 'alice', name: 'first', look: DEFAULT_LOOK };
const house = { id: 'abcdefghij', name: 'team', role: 'owner' as const, at: 1 };

afterEach(() => {
  me.value = null;
  localStorage.clear();
  vi.restoreAllMocks();
});
it('hides the browser-wide list and separates recent houses on a shared device', () => {
  localStorage.setItem('tw-houses', JSON.stringify([house]));
  me.value = first;
  expect(knownHouses.value).toEqual([]);
  rememberHouse(house);
  finishSignOut();
  expect(knownHouses.value).toEqual([]);
  me.value = { ...first, uid: 'bob' };
  expect(knownHouses.value).toEqual([]);
  rememberHouse({ ...house, name: 'other' });
  me.value = first;
  expect(knownHouses.value).toEqual([house]);
});
it('ends device push, clears the label and never recreates erased data', () => {
  const stopPush = vi.spyOn(push, 'endPush').mockResolvedValue();
  me.value = first;
  localStorage.setItem('tw-push', JSON.stringify([house.id]));
  localStorage.setItem('tw-label', '"private"');
  toast('private');
  finishSignOut();
  expect(push.pushHouses()).toEqual([]);
  expect(stopPush).toHaveBeenCalledOnce();
  expect(localStorage.getItem('tw-label')).toBe('null');
  expect(toasts.value).toEqual([]);
  me.value = first;
  localStorage.clear();
  finishSignOut(true);
  expect(localStorage.length).toBe(0);
});
it('a matching sign-out closes another active tab and unregisters cleanly', () => {
  const stop = watchSignOut();
  const fire = (newValue: string) => dispatchEvent(new StorageEvent('storage', { key: 'tw-signout', newValue }));
  me.value = first;
  fire('bob');
  expect(me.value).toBe(first);
  fire('alice');
  expect(me.value).toBeNull();
  stop();
  me.value = first;
  fire('alice');
  expect(me.value).toBe(first);
});
