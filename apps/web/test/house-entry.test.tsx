import { DEFAULT_LOOK, type HouseView } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError, api } from '../src/lib/api';
import { HouseSession } from '../src/lib/house';
import { LocalMedia } from '../src/lib/media';
import { knownHouses, me, navigate, rememberHouse, route, toasts } from '../src/lib/store';
import { HouseApp } from '../src/ui/House';

const host = document.createElement('div');
const id = 'abcdefghij';
const person = { uid: 'alice', name: 'อลิส', look: DEFAULT_LOOK };
const house: HouseView = {
  id,
  name: 'ทีม',
  owner: 'bob',
  role: 'member',
  created: 1,
  members: [{ ...person, role: 'member', joined: 1 }],
};
const notMember = new ApiError(403, 'not_member');
function pending() {
  let resolve!: (h: HouseView) => void;
  let reject!: (err: ApiError) => void;
  const request = new Promise<HouseView>((ok, error) => {
    resolve = ok;
    reject = error;
  });
  return { request, resolve, reject };
}

async function open(invite: string | null = null) {
  navigate(`/h/${id}${invite ? `?invite=${invite}` : ''}`, true);
  await act(() => render(<HouseApp id={id} invite={invite} />, host));
  await act(() => Promise.resolve());
}
const close = () => act(() => render(null, host));

beforeEach(() => {
  document.body.append(host);
  me.value = person;
  // Keep the real world, media and mesh lifecycle, without opening network connections.
  vi.spyOn(HouseSession.prototype, 'connect').mockImplementation(() => {});
  vi.spyOn(api, 'house').mockResolvedValue(house);
  vi.spyOn(api, 'join').mockResolvedValue(house);
  vi.spyOn(api, 'ice').mockResolvedValue([]);
  vi.spyOn(api, 'balance').mockResolvedValue({ balance: 1 });
  vi.spyOn(api, 'loans').mockResolvedValue({ loans: [], now: 1 });
});
afterEach(async () => {
  await close();
  host.remove();
  vi.restoreAllMocks();
  navigate('/', true);
  me.value = undefined;
  knownHouses.value = [];
  toasts.value = [];
  localStorage.clear();
});

it('loads a known house without rejoining, replaces the invitation URL and releases media on exit', async () => {
  const read = pending();
  vi.mocked(api.house).mockReturnValueOnce(read.request);
  const closeSession = vi.spyOn(HouseSession.prototype, 'close');
  const stopMedia = vi.spyOn(LocalMedia.prototype, 'stopAll');
  await open('unused');
  expect(host.textContent).toContain('กำลังเปิดบ้าน');
  expect(HouseSession.prototype.connect).not.toHaveBeenCalled();
  const length = history.length;
  await act(async () => {
    read.resolve(house);
    await read.request;
  });
  expect(api.house).toHaveBeenCalledWith(id);
  expect(api.join).not.toHaveBeenCalled();
  expect(location.search).toBe('');
  expect(history.length).toBe(length);
  expect(knownHouses.value).toMatchObject([{ id, name: house.name, role: house.role }]);
  expect(HouseSession.prototype.connect).toHaveBeenCalledOnce();
  expect(document.querySelector('.rtc-video')).not.toBeNull();
  expect(document.querySelector('.rtc-audio')).not.toBeNull();
  dispatchEvent(new Event('online'));
  expect(HouseSession.prototype.connect).toHaveBeenCalledTimes(2);
  expect(api.ice).toHaveBeenCalledTimes(2);
  await close();
  dispatchEvent(new Event('online'));
  expect(api.ice).toHaveBeenCalledTimes(2);
  expect(closeSession).toHaveBeenCalledOnce();
  expect(stopMedia).toHaveBeenCalledOnce();
  expect(document.querySelector('.rtc-video, .rtc-audio')).toBeNull();
});

it('joins only when membership is missing, then strips the token and welcomes the new member', async () => {
  vi.mocked(api.house).mockRejectedValueOnce(notMember);
  await open('valid');
  expect(api.join).toHaveBeenCalledExactlyOnceWith(id, 'valid');
  expect(route.value).toEqual({ name: 'house', id, invite: null });
  expect(toasts.value.some((t) => t.text.includes(house.name))).toBe(true);
  expect(HouseSession.prototype.connect).toHaveBeenCalledOnce();
});

it('keeps phone and desktop navigation consistent and returns home without forgetting membership', async () => {
  await open();
  const games = host.querySelectorAll<HTMLButtonElement>('nav button[aria-label="วงเกม"]');
  expect(games).toHaveLength(2);
  const stopMedia = vi.spyOn(LocalMedia.prototype, 'stopAll');
  const dialog = () => host.querySelector('[role="dialog"][aria-label="วงเกม"]');
  for (const trigger of games) {
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
    await act(() => trigger.click());
    await vi.waitFor(() => expect(dialog()).not.toBeNull());
    for (const button of games) expect(button.getAttribute('aria-expanded')).toBe('true');
    await act(() => dialog()!.querySelector<HTMLButtonElement>('button[aria-label="ปิด"]')!.click());
    expect(dialog()).toBeNull();
    for (const button of games) expect(button.getAttribute('aria-expanded')).toBe('false');
  }
  expect(localStorage.getItem('tw-sidetab')).toBeNull();
  expect(HouseSession.prototype.connect).toHaveBeenCalledOnce();
  expect(stopMedia).not.toHaveBeenCalled();
  await act(() => host.querySelector<HTMLButtonElement>('[aria-label="กลับหน้าแรก"]')!.click());
  // leaving asks first; staying keeps the house, confirming goes home
  const confirmLeave = () => host.querySelector<HTMLElement>('[role="dialog"][aria-label="ออกจากบ้านนี้?"]');
  expect(confirmLeave()).not.toBeNull();
  expect(route.value.name).not.toBe('home');
  await act(() => confirmLeave()!.querySelector<HTMLButtonElement>('[data-initial-focus]')!.click());
  expect(confirmLeave()).toBeNull();
  expect(route.value.name).not.toBe('home');
  await act(() => host.querySelector<HTMLButtonElement>('[aria-label="กลับหน้าแรก"]')!.click());
  await act(() => confirmLeave()!.querySelector<HTMLButtonElement>('.danger')!.click());
  expect(route.value.name).toBe('home');
  expect(knownHouses.value[0]?.id).toBe(id);
});

it('explains an expired invite and lets the visitor return home without storing the failed visit', async () => {
  vi.mocked(api.house).mockRejectedValueOnce(notMember);
  vi.mocked(api.join).mockRejectedValueOnce(new ApiError(403, 'bad_invite'));
  await open('expired');
  expect(host.textContent).toContain('หมดอายุ');
  expect(knownHouses.value).toEqual([]);
  expect(HouseSession.prototype.connect).not.toHaveBeenCalled();
  await act(() => host.querySelector('button')!.click());
  expect(route.value.name).toBe('home');
});

it.each([
  ['not_member', false],
  ['network', false],
  ['banned', true],
  ['no_house', true],
] as const)('handles %s without consuming an invitation or dropping unrelated house history', async (code, removed) => {
  const other = { id: 'otherhouse', name: 'เก่า', role: 'owner' as const, at: 1 };
  rememberHouse(other);
  rememberHouse({ ...other, id });
  vi.mocked(api.house).mockRejectedValueOnce(new ApiError(403, code));
  await open(code === 'not_member' ? null : 'unused');
  expect(host.textContent).toContain('เข้าบ้านไม่ได้');
  expect(api.join).not.toHaveBeenCalled();
  expect(knownHouses.value.map((h) => h.id)).toEqual(removed ? [other.id] : [id, other.id]);
});

it.each(['unmount', 'switch'] as const)(
  'never submits an invitation after a late membership error on %s',
  async (reason) => {
    const read = pending();
    vi.mocked(api.house).mockReturnValueOnce(read.request);
    await open('old');
    if (reason === 'unmount') await close();
    else me.value = { ...person, uid: 'different' };
    await act(async () => {
      read.reject(notMember);
      await read.request.catch(() => {});
    });
    expect(api.join).not.toHaveBeenCalled();
    expect(knownHouses.value).toEqual([]);
  },
);

it('does not restore an old route, welcome toast or recent house after leaving a pending join', async () => {
  const join = pending();
  vi.mocked(api.house).mockRejectedValueOnce(notMember);
  vi.mocked(api.join).mockReturnValueOnce(join.request);
  await open('valid');
  expect(api.join).toHaveBeenCalledOnce();
  await close();
  navigate('/');
  await act(async () => {
    join.resolve(house);
    await join.request;
  });
  expect(route.value.name).toBe('home');
  expect(knownHouses.value).toEqual([]);
  expect(toasts.value).toEqual([]);
});

it('does not delete a newer account’s history when an old request is denied', async () => {
  const read = pending();
  vi.mocked(api.house).mockReturnValueOnce(read.request);
  await open();
  me.value = { ...person, uid: 'different' };
  rememberHouse({ id, name: house.name, role: 'owner', at: 2 });
  await act(async () => {
    read.reject(new ApiError(403, 'banned'));
    await read.request.catch(() => {});
  });
  expect(knownHouses.value[0]?.role).toBe('owner');
  expect(host.textContent).not.toContain('เข้าบ้านไม่ได้');
});
