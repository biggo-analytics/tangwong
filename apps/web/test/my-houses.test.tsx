import { DEFAULT_LOOK } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError, api } from '../src/lib/api';
import { language } from '../src/lib/i18n';
import { syncLegacyHouses } from '../src/lib/my-houses';
import { type KnownHouse, knownHouses, me, rememberHouse } from '../src/lib/store';
import { Home } from '../src/ui/Home';

const host = document.createElement('div');
const alice = { uid: 'alice', name: 'Alice', look: DEFAULT_LOOK };
const bob = { uid: 'bob', name: 'Bob', look: DEFAULT_LOOK, provider: 'google' as const };
const row = (name: string, index = 1): KnownHouse => ({
  id: String(index).padStart(10, '0'),
  role: 'member',
  name,
  at: index,
});
const page = (houses: KnownHouse[], next: string | null = null, uid = alice.uid) => ({ uid, houses, next });
const names = () => Array.from(host.querySelectorAll('.house-list b'), (el) => el.textContent);
const mount = async () => {
  await act(() => render(<Home />, host));
  await act(() => Promise.resolve());
};
const click = (text: string) =>
  act(async () => {
    const btn = Array.from(host.querySelectorAll('button')).find((el) => el.textContent === text);
    expect(btn).toBeDefined();
    btn!.click();
  });

beforeEach(() => {
  document.body.append(host);
  me.value = alice;
  language.value = 'en';
  vi.spyOn(api, 'providers').mockResolvedValue({});
  vi.spyOn(api, 'links').mockResolvedValue([]);
  vi.spyOn(api, 'myHouses').mockResolvedValue(page([]));
  vi.spyOn(api, 'rememberLegacy').mockResolvedValue({ uid: alice.uid, ok: true });
});

afterEach(async () => {
  await act(() => render(null, host));
  host.remove();
  me.value = null;
  localStorage.clear();
  language.value = 'th';
  vi.restoreAllMocks();
});

it('promotes the most recent local visit per profile without changing the membership cache', async () => {
  const studio = row('Studio', 3);
  const garden = row('Garden', 2);
  const office = row('Office', 1);
  const houses = [studio, garden, office];
  vi.mocked(api.myHouses)
    .mockResolvedValueOnce(page(houses))
    .mockResolvedValueOnce(page(houses, null, bob.uid));
  localStorage.setItem(`tw-visit-alice-${garden.id}`, '100');
  localStorage.setItem(`tw-visit-alice-${office.id}`, '200');
  localStorage.setItem(`tw-visit-bob-${studio.id}`, '300');
  await mount();
  expect(names()).toEqual(['Office', 'Garden', 'Studio']);
  expect(host.querySelectorAll('.recent-house')).toHaveLength(1);
  expect(host.querySelector('.house-list button')?.textContent).toMatch(/Office.*Last visited/);
  expect(knownHouses.value).toEqual(houses);
  await act(() => {
    me.value = bob;
  });
  await act(() => Promise.resolve());
  expect(names()).toEqual(['Studio', 'Garden', 'Office']);
  expect(host.querySelector('.house-list button')?.textContent).toMatch(/Studio.*Last visited/);
});

it('preserves server order and omits the visit badge for missing, malformed or future device history', async () => {
  const houses = [row('First'), row('Second', 2), row('Third', 3), row('Fourth', 4), row('Fifth', 5)];
  vi.mocked(api.myHouses).mockResolvedValue(page(houses));
  localStorage.setItem(`tw-visit-alice-${houses[1]!.id}`, 'invalid');
  localStorage.setItem(`tw-visit-alice-${houses[2]!.id}`, '"123"');
  localStorage.setItem(`tw-visit-alice-${houses[3]!.id}`, '-1');
  localStorage.setItem(`tw-visit-alice-${houses[4]!.id}`, String(Date.now() + 86_400_000));
  localStorage.setItem('tw-visit-alice-9999999999', '456');
  await mount();
  expect(names()).toEqual(['First', 'Second', 'Third', 'Fourth', 'Fifth']);
  expect(host.textContent).not.toContain('Last visited');
  expect(host.querySelector('.lobby-account')).toBeNull();
});

it('migrates distinct ids once and only displays the server-confirmed membership and role', async () => {
  rememberHouse(row('recent'));
  const legacy = [row('duplicate'), null, { id: 'bogus' }, { ...row('someone else', 2), role: 'owner' }];
  localStorage.setItem('tw-houses', JSON.stringify(legacy));
  vi.mocked(api.myHouses).mockResolvedValue(page([row('renamed')]));
  await mount();
  expect(api.rememberLegacy).toHaveBeenCalledWith([row('').id, row('', 2).id], expect.any(AbortSignal));
  expect(names()).toEqual(['renamed']);
  expect(knownHouses.value).toEqual([row('renamed')]);
  expect(localStorage.getItem('tw-houses')).toBeNull();
  await act(() => render(null, host));
  await mount();
  expect(api.rememberLegacy).toHaveBeenCalledTimes(1);
  expect(api.myHouses).toHaveBeenCalledTimes(2);
});

it('retries an interrupted migration without showing unverified names or losing the device cache', async () => {
  rememberHouse(row('device recent'));
  localStorage.setItem('tw-houses', JSON.stringify([row('private', 2)]));
  vi.mocked(api.rememberLegacy).mockRejectedValueOnce(new Error('network'));
  await mount();
  expect(names()).toEqual(['device recent']);
  expect(api.myHouses).not.toHaveBeenCalled();
  expect(host.querySelector('[role=alert]')).toBeTruthy();
  expect(localStorage.getItem('tw-houses')).toContain('private');
  await click('Try again');
  await act(() => Promise.resolve());
  expect(api.rememberLegacy).toHaveBeenCalledTimes(2);
  expect(names()).toEqual([]);
  expect(host.textContent).toContain('Create your first house');
});

it('paginates past a fully filtered page, keeps earlier results on a failed page and de-duplicates rows', async () => {
  const rows = Array.from({ length: 20 }, (_, i) => row(`Home ${i}`, i));
  vi.mocked(api.myHouses)
    .mockResolvedValueOnce(page(rows, '42'))
    .mockResolvedValueOnce(page([], '21'))
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(page([rows[0]!, row('Another', 24)]));
  await mount();
  expect(api.rememberLegacy).not.toHaveBeenCalled();
  await click('Load more houses');
  await click('Load more houses');
  expect(names()).toHaveLength(20);
  await click('Try again');
  expect(vi.mocked(api.myHouses).mock.calls.map(([cursor]) => cursor)).toEqual([undefined, '42', '21', '21']);
  expect(names()).toEqual([...rows.map((r) => r.name), 'Another']);
  expect(host.textContent).not.toContain('Load more houses');
  expect(knownHouses.value).toEqual(rows);
  expect(JSON.parse(localStorage.getItem('tw-houses-alice')!)).toEqual(rows);
});

it('aborts old requests and discards late replies while switching accounts', async () => {
  let resolve!: (result: ReturnType<typeof page>) => void;
  vi.mocked(api.myHouses)
    .mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    )
    .mockResolvedValueOnce(page([row('B')], null, bob.uid));
  await mount();
  const signal = vi.mocked(api.myHouses).mock.calls[0]![1]!;
  await act(() => {
    me.value = bob;
  });
  await act(async () => {
    resolve(page([row('A')]));
  });
  expect(signal.aborted).toBe(true);
  expect(names()).toEqual(['B']);
  expect(localStorage.getItem('tw-houses-bob')).not.toContain('"A"');
});

it('clears a stale session if a different user is authenticated in another tab', async () => {
  rememberHouse(row('old'));
  vi.mocked(api.myHouses).mockResolvedValueOnce(page([row('wrong session')], null, bob.uid));
  await mount();
  expect(me.peek()).toBeNull();
  expect(names()).toEqual([]);
  expect(knownHouses.value).toEqual([]);
});

it('only refreshes on visible resume or reconnect, and stops on unmount', async () => {
  const clock = vi.spyOn(Date, 'now').mockReturnValue(1000);
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const resume = () =>
    act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
  await mount();
  await resume();
  hidden.mockReturnValue(true);
  clock.mockReturnValue(30_000);
  await resume();
  expect(api.myHouses).toHaveBeenCalledTimes(1);
  hidden.mockReturnValue(false);
  await resume();
  await act(async () => {
    dispatchEvent(new Event('online'));
  });
  expect(api.myHouses).toHaveBeenCalledTimes(3);
  await act(() => render(null, host));
  await act(async () => {
    dispatchEvent(new Event('online'));
  });
  expect(api.myHouses).toHaveBeenCalledTimes(3);
});

it('never marks a migration as complete after cancellation or an unrelated reply', async () => {
  rememberHouse(row('one'));
  await expect(syncLegacyHouses(bob.uid)).rejects.toMatchObject({ code: 'cancelled' });
  vi.mocked(api.rememberLegacy).mockResolvedValueOnce({ uid: bob.uid, ok: true });
  await expect(syncLegacyHouses(alice.uid)).rejects.toMatchObject({ status: 401 });
  const controller = new AbortController();
  const pending = syncLegacyHouses(alice.uid, controller.signal);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ code: 'cancelled' });
  expect(localStorage.getItem('tw-house-sync-alice')).toBeNull();
  vi.mocked(api.rememberLegacy).mockRejectedValueOnce(new ApiError(503, 'temporarily_unavailable'));
  await expect(syncLegacyHouses(alice.uid)).rejects.toMatchObject({ status: 503 });
  await syncLegacyHouses(alice.uid);
  expect(localStorage.getItem('tw-house-sync-alice')).toBe('true');
});

it('drops unscoped history if a sign-out interrupts migration, and never binds it to the next profile', async () => {
  localStorage.setItem('tw-houses', JSON.stringify([row('unverified')]));
  const pending = syncLegacyHouses(alice.uid);
  me.value = null;
  me.value = bob;
  await expect(pending).rejects.toMatchObject({ code: 'cancelled' });
  expect(localStorage.getItem('tw-houses')).toBeNull();
  expect(localStorage.getItem('tw-house-sync-alice')).toBeNull();
  await syncLegacyHouses(bob.uid);
  expect(api.rememberLegacy).toHaveBeenCalledTimes(1);
  expect(knownHouses.value).toEqual([]);
});
