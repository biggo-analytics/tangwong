import { DEFAULT_LOOK } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError, api } from '../src/lib/api';
import { personGain, setPersonPercent } from '../src/lib/person-volume';
import * as push from '../src/lib/push';
import { knownHouses, me, navigate, route, toasts } from '../src/lib/store';
import { Privacy, PrivacyLink } from '../src/ui/Privacy';
import rows from '../src/ui/privacy-rows.json';

const host = document.createElement('div');
const user = { uid: 'private-id', name: 'private-name', look: DEFAULT_LOOK };
const member = { id: 'abcdefghij', name: 'private-house', role: 'member' as const, at: 1 };
const advance = (ms = 0) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const mount = async () => {
  await act(async () => {
    render(<Privacy />, host);
    await vi.dynamicImportSettled();
  });
  await advance();
};
const click = (selector = '.erase-all button') =>
  act(async () => {
    host.querySelector<HTMLElement>(selector)!.click();
    await vi.advanceTimersByTimeAsync(0);
  });
const confirm = async () => {
  await click();
  await click();
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(rows)));
  document.body.append(host);
  navigate('/privacy?invite=private-invite', true);
  me.value = user;
  knownHouses.value = [member];
  vi.spyOn(api, 'about').mockResolvedValue({ app: 'Test site', contact: null });
  vi.spyOn(api, 'rememberLegacy').mockResolvedValue({ ok: true, uid: user.uid });
  vi.spyOn(api, 'myHouses').mockResolvedValue({ uid: user.uid, houses: [member], next: null });
  vi.spyOn(api, 'eraseNextHouse').mockResolvedValue(false);
  vi.spyOn(api, 'deleteAccount').mockResolvedValue({ ok: true });
  vi.spyOn(push, 'endPush').mockResolvedValue();
});

afterEach(async () => {
  await act(() => render(null, host));
  host.remove();
  me.value = null;
  toasts.value = [];
  navigate('/', true);
  localStorage.clear();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('keeps erasure available and retries the full policy table after an invalid response', async () => {
  vi.mocked(fetch).mockResolvedValueOnce(new Response('[["invalid"]]'));
  await mount();
  expect(host.querySelector('.erase-all button')).toBeTruthy();
  expect(host.querySelector('tbody button')?.textContent).toContain('ลองอีกครั้ง');
  await click('tbody button');
  await advance();
  const cells = Array.from(host.querySelectorAll('tbody td'), (cell) => cell.textContent);
  expect(cells).toEqual(rows.flat());
});

it('navigates within the app and falls back to public guidance without exposing local data or API errors', async () => {
  me.value = null;
  localStorage.setItem('tw-label', 'private-label');
  navigate('/', true);
  await act(() => render(<PrivacyLink />, host));
  await click('a');
  expect(route.value.name).toBe('privacy');
  vi.mocked(api.about).mockRejectedValueOnce(new Error('private-error'));
  await mount();
  expect(document.title).toContain('นโยบายความเป็นส่วนตัว');
  expect(host.querySelector('.erase-all')).toBeNull();
  expect(host.querySelector('a[href*="github.com"]')?.getAttribute('rel')).toBe('noopener noreferrer');
  expect(host.innerHTML).not.toContain('private-');
  await click('header button');
  expect(route.value.name).toBe('home');
});

it.each([
  ['help@example.org', 'mailto:help@example.org'],
  ['https://example.org/contact', 'https://example.org/contact'],
  ['<img src=x>', null],
  ['javascript:alert(1)', null],
])('renders the configured contact safely as a link or plain text (%s)', async (contact, href) => {
  vi.mocked(api.about).mockResolvedValueOnce({ app: 'Test site', contact });
  await mount();
  const notice = host.querySelector('.policy h2 + p')!;
  expect(notice.textContent).toContain('Test site');
  expect(notice.textContent).toContain(contact);
  expect(notice.querySelector('img')).toBeNull();
  const link = notice.querySelector('a');
  expect(link?.getAttribute('href') ?? null).toBe(href);
  if (href?.startsWith('https:')) expect(link?.rel).toBe('noopener noreferrer');
  expect(host.innerHTML).not.toContain('private-');
});

it('blocks erasure for owners and lists only the houses requiring ownership transfer', async () => {
  knownHouses.value = [member, { ...member, id: '0123456789', role: 'owner', name: 'owned house' }];
  await mount();
  const warning = host.querySelector('.erase-all .warn')!;
  expect(warning.textContent).toContain('owned house');
  expect(warning.textContent).not.toContain(member.name);
  expect(host.querySelector('.erase-all button')).toBeNull();
});

it('cancels an unconfirmed request on timeout or leaving the page', async () => {
  await mount();
  await click();
  expect(host.querySelector('.erase-all .armed')).toBeTruthy();
  await advance(3501);
  expect(host.querySelector('.erase-all .armed')).toBeNull();
  await click();
  await act(() => render(null, host));
  await mount();
  await click();
  expect(api.eraseNextHouse).not.toHaveBeenCalled();
  expect(api.deleteAccount).not.toHaveBeenCalled();
});

it.each([
  ['owner_cannot_leave', 'เจ้าของบ้าน'],
  ['banned', 'ถูกเชิญออก'],
])('stops on %s, keeps settings, and requires fresh confirmation to retry', async (code, message) => {
  vi.mocked(api.eraseNextHouse).mockRejectedValueOnce(new ApiError(code === 'banned' ? 403 : 409, code));
  localStorage.setItem('tw-label', 'keep');
  await mount();
  expect(host.querySelector('.erase-all')?.textContent).toContain('ก่อนลบบัญชี');
  expect(host.querySelector('.erase-all')?.textContent).toContain('ข้อมูลที่ลบแล้วกู้คืนไม่ได้');
  await confirm();
  expect(toasts.value.at(-1)?.text).toContain(message);
  expect(api.deleteAccount).not.toHaveBeenCalled();
  expect(me.value).toEqual(user);
  expect(localStorage.getItem('tw-label')).toBe('keep');
  await click();
  expect(api.eraseNextHouse).toHaveBeenCalledOnce();

  await click();
  expect(api.deleteAccount).toHaveBeenCalledOnce();
  expect(push.endPush).not.toHaveBeenCalled();
});

it('erases houses in order before deleting the account, ending push and clearing app data only', async () => {
  knownHouses.value = [member, { ...member, id: '0123456789' }];
  vi.mocked(api.eraseNextHouse).mockResolvedValueOnce(true);
  localStorage.setItem('tw-push', JSON.stringify([member.id]));
  localStorage.setItem('tw-label', 'private-label');
  setPersonPercent('friend', 0);
  expect(personGain('friend')).toBe(0);
  localStorage.setItem('tw-media-protection', JSON.stringify('high'));
  localStorage.setItem('tw-media-notices', 'true');
  localStorage.setItem('tk-views', JSON.stringify({ 1: 'dash' }));
  sessionStorage.setItem('tw-take', 'private-invite');
  localStorage.setItem('unrelated', 'keep');
  sessionStorage.setItem('unrelated', 'keep');
  await mount();
  await confirm();
  expect(vi.mocked(api.eraseNextHouse).mock.calls).toEqual([[user.uid], [user.uid]]);
  expect(api.eraseNextHouse).toHaveBeenCalledBefore(vi.mocked(api.deleteAccount));
  expect(api.deleteAccount).toHaveBeenCalledWith(user.uid);
  expect(api.deleteAccount).toHaveBeenCalledBefore(vi.mocked(push.endPush));
  expect(push.endPush).toHaveBeenCalledOnce();
  expect(me.value).toBeNull();
  expect(knownHouses.value).toEqual([]);
  expect(Object.keys(localStorage)).toEqual(['unrelated']);
  expect(Object.keys(sessionStorage)).toEqual(['unrelated']);
  sessionStorage.removeItem('unrelated');
  expect(personGain('friend')).toBe(1);
  expect(toasts.value.at(-1)?.text).toContain('ลบข้อมูลของคุณแล้ว');
  expect(route.value.name).toBe('home');
});

it('stops before account deletion if another tab signs out during a house request', async () => {
  vi.mocked(api.eraseNextHouse).mockImplementationOnce(async () => {
    me.value = null;
    return true;
  });
  await mount();
  await confirm();
  expect(api.deleteAccount).not.toHaveBeenCalled();
});

it('rejects a second confirmation even after reopening the page while account deletion is pending', async () => {
  let finish!: (r: { ok: true }) => void;
  vi.mocked(api.deleteAccount).mockReturnValueOnce(
    new Promise<{ ok: true }>((resolve) => {
      finish = resolve;
    }),
  );
  await mount();
  await confirm();
  await act(() => render(null, host));
  await mount();
  expect(host.querySelector<HTMLButtonElement>('.erase-all button')!.disabled).toBe(true);
  await confirm();
  expect(api.eraseNextHouse).toHaveBeenCalledOnce();
  expect(api.deleteAccount).toHaveBeenCalledOnce();
  finish({ ok: true });
  await advance();
});

it('checks later pages for ownership before removing data from even the first house', async () => {
  vi.mocked(api.myHouses)
    .mockResolvedValueOnce({ uid: user.uid, houses: [member], next: '2' })
    .mockResolvedValueOnce({ uid: user.uid, houses: [{ ...member, role: 'owner', name: 'บน Mac' }], next: null });
  await mount();
  await confirm();
  expect(api.myHouses).toHaveBeenLastCalledWith('2');
  expect(host.querySelector('.erase-all .warn')!.textContent).toContain('บน Mac');
  expect(api.eraseNextHouse).not.toHaveBeenCalled();
  expect(api.deleteAccount).not.toHaveBeenCalled();
});

it('does not erase after another browser login has replaced the cookie', async () => {
  vi.mocked(api.myHouses).mockResolvedValue({ uid: 'another', houses: [], next: null });
  await mount();
  await confirm();
  expect(api.eraseNextHouse).not.toHaveBeenCalled();
  expect(api.deleteAccount).not.toHaveBeenCalled();
  expect(toasts.value.at(-1)?.text).toContain('บัญชีเปลี่ยน');
});
