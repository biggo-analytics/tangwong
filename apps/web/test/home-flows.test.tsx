import { DEFAULT_LOOK } from '@tangwong/protocol';
import { render, type VNode } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError, api } from '../src/lib/api';
import { language } from '../src/lib/i18n';
import { installed, installPrompt, knownHouses, me, navigate, route, setMode, toasts } from '../src/lib/store';
import { App } from '../src/ui/App';
import { Home } from '../src/ui/Home';
import { LineGroupLink } from '../src/ui/Schedule';

const host = document.createElement('div');
const profile = { uid: 'one', name: 'Pat', look: DEFAULT_LOOK };
const account = { id: 'sign-in', label: 'Work', provider: 'google' as const, at: 1, email: 'work@example.org' };
const offline = new ApiError(0, 'network');
const mount = async (page: VNode) => {
  await act(() => render(page, host));
  // Let the providers and linked-accounts effects settle before exercising their controls.
  await act(() => Promise.resolve());
};
// saving first reads the character's pictures (they fail at once here): let that finish
const settle = () => act(() => new Promise<void>((ok) => setTimeout(ok, 0)));
const button = (name: string) =>
  [...host.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name);
const click = (name: string) =>
  act(async () => {
    const target = button(name);
    expect(target, `Missing button: ${name}`).toBeDefined();
    target!.click();
  });
const item = (name: string) =>
  [...host.querySelectorAll<HTMLElement>('[role=menuitem]')].find((b) => b.querySelector('b')?.textContent === name);
const pick = (name: string) =>
  act(async () => {
    const target = item(name);
    expect(target, `Missing menu item: ${name}`).toBeDefined();
    target!.click();
  });
/** The picture-and-name menu, then "My account": the window with the sign-ins. */
const openAccount = async () => {
  await click('Pat · Account menu');
  await pick('My account');
  await vi.waitFor(() => expect(button('Pat · Edit name and appearance')).toBeDefined());
};
/** The same menu, then "Profile": the name and appearance editor. */
const openProfile = async () => {
  await click('Pat · Account menu');
  await pick('Profile');
};
const change = (selector: string, value: string) =>
  act(() => {
    const control = host.querySelector<HTMLInputElement | HTMLSelectElement>(selector)!;
    control.value = value;
    control.dispatchEvent(new Event(control instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  });
const latest = () => toasts.value.at(-1)?.text;

// the part pictures of a character never load here: fail at once instead of waiting
class NoPicture {
  onerror: (() => void) | null = null;
  set src(_: string) {
    queueMicrotask(() => this.onerror?.());
  }
}
beforeEach(() => {
  vi.stubGlobal('Image', NoPicture);
  document.body.append(host);
  me.value = profile;
  language.value = 'en';
  vi.spyOn(api, 'providers').mockResolvedValue({ google: true });
  vi.spyOn(api, 'links').mockResolvedValue([]);
  vi.spyOn(api, 'mcpApps').mockResolvedValue([]);
  vi.spyOn(api, 'myReports').mockResolvedValue({ reports: [] });
  vi.spyOn(api, 'myHouses').mockResolvedValue({ uid: profile.uid, houses: [], next: null });
});
afterEach(async () => {
  await act(() => render(null, host));
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  navigate('/', true);
  me.value = undefined;
  knownHouses.value = [];
  toasts.value = [];
  language.value = 'th';
  document.documentElement.lang = 'th';
  setMode('system');
  installed.value = false;
  installPrompt.value = null;
  localStorage.clear();
});

it('takes guests to the right entry control and keeps their draft while they explore the landing page', async () => {
  me.value = null;
  await mount(<App />);
  const field = host.querySelector('[autocomplete=nickname]');
  const provider = host.querySelector('.signin a.google');
  expect(provider).not.toBeNull();
  await click('Sign in');
  expect(document.activeElement).toBe(provider);
  await click('Start for free');
  expect(document.activeElement).toBe(field);
  await change('[autocomplete=nickname]', 'Pat');
  expect(host.querySelector('#features .welcome-ai')?.textContent).toContain('Paxa');
  expect(host.querySelector('#faq')?.textContent).toContain('90 days of transcripts');
  await click('Try drafting a task');
  expect(host.querySelector<HTMLTextAreaElement>('.welcome-ai textarea')?.value).toContain('house plans');
  await click('Back to transcript');
  await change('[aria-label="ภาษา / Language"]', 'th');
  expect(host.querySelector('h1')?.textContent).toContain('บ้านพิกเซล');
  expect(host.querySelectorAll('#features article')).toHaveLength(5);
  expect(host.querySelector('#faq')?.textContent).toContain('อ่านบทถอดเสียงย้อนหลังได้ 90 วัน');
  expect(host.querySelector('#faq')?.textContent).toContain('ไม่เก็บไฟล์เสียง');
  await click('ลองใช้เป็นร่างงาน');
  expect(host.querySelector<HTMLTextAreaElement>('.welcome-ai textarea')?.value).toContain('ส่งแบบบ้าน');
  await change('.welcome-ai textarea', 'แก้ร่างตัวอย่าง');
  await click('กลับไปดูคำพูด');
  expect(host.querySelector('.welcome-example')?.textContent).toContain('ส่งแบบบ้าน');
  expect(host.querySelector<HTMLInputElement>('[autocomplete=nickname]')?.value).toBe('Pat');
});

it('keeps the invitation destination and skips the marketing page for a signed-out visitor', async () => {
  me.value = null;
  const next = '/h/abcdefghij?invite=abc%2B123';
  navigate(next, true);
  await mount(<App />);
  expect(host.querySelector('#features')).toBeNull();
  expect(host.querySelector('[autocomplete=nickname]')).not.toBeNull();
  const provider = host.querySelector<HTMLAnchorElement>('.signin a.google')!;
  expect(new URL(provider.href).searchParams.get('next')).toBe(next);
});

it('lets returning members choose a house by name and role before account settings', async () => {
  vi.mocked(api.links).mockResolvedValue([account]);
  vi.mocked(api.myHouses).mockResolvedValue({
    uid: profile.uid,
    houses: [
      { id: 'abcdefghij', name: 'Studio', role: 'owner', at: 2 },
      { id: 'klmnopqrst', name: 'Garden', role: 'member', at: 1 },
    ],
    next: null,
  });
  setMode('day');
  await mount(<Home />);
  expect(host.querySelector('h1')?.textContent).toContain('My houses');
  expect(button('Pat · Account menu')).toBeDefined();
  expect(host.querySelector('.lobby-sky')?.textContent).not.toContain(account.email);
  const choices = host.querySelectorAll<HTMLButtonElement>('.house-list button');
  expect(choices).toHaveLength(2);
  expect(choices[0]?.textContent).toMatch(/Studio.*Owner.*Enter house/);
  expect(host.textContent).not.toContain('Last visited');
  expect(choices[1]?.textContent).toMatch(/Garden.*Member/);
  expect(choices[0]?.querySelector('img')?.getAttribute('src')).toBe('/icons/welcome-garden.png');
  expect(choices[1]?.querySelector('img')?.src).toMatch(/lobby-member\.png$/);
  // the sign-ins are not on the page any more: they live in the "My account" window
  expect(host.querySelector('details.lobby-account')).toBeNull();
  expect(host.textContent).not.toContain(account.email);
  await openAccount();
  await settle();
  expect(host.querySelector('[role=dialog]')?.textContent).toContain(account.email);
  await click('Close');
  await change('[aria-label="Theme"]', 'night');
  expect(choices[0]?.querySelector('img')?.getAttribute('src')).toBe('/icons/welcome-night.png');
  await change('[aria-label="ภาษา / Language"]', 'th');
  expect(choices[1]?.textContent).toContain('สมาชิก');
  await act(() => choices[1]!.click());
  expect(route.value).toMatchObject({ name: 'house', id: 'klmnopqrst' });
});

it('cancels a pending unlink when the My account window is closed', async () => {
  vi.mocked(api.links).mockResolvedValue([account]);
  vi.mocked(api.myHouses).mockResolvedValue({
    uid: profile.uid,
    houses: [{ id: 'abcdefghij', name: 'Studio', role: 'member', at: 1 }],
    next: null,
  });
  await mount(<Home />);
  await openAccount();
  await settle();
  await click('Unlink');
  expect(button('Confirm (this device only)')).toBeDefined();
  await click('Close');
  await openAccount();
  await settle();
  expect(button('Confirm (this device only)')).toBeUndefined();
  expect(button('Unlink')).toBeDefined();
});

it('opens the profile editor from the first row of the window', async () => {
  vi.mocked(api.myHouses).mockResolvedValue({
    uid: profile.uid,
    houses: [{ id: 'abcdefghij', name: 'Studio', role: 'member', at: 1 }],
    next: null,
  });
  await mount(<Home />);
  await openProfile();
  expect(host.querySelector('[autocomplete=nickname]')).not.toBeNull();
  expect(host.textContent).not.toContain('Security');
});

it('keeps separate create and invite drafts when a returning member closes and reopens each dialog', async () => {
  vi.mocked(api.myHouses).mockResolvedValue({
    uid: profile.uid,
    houses: [{ id: 'abcdefghij', name: 'Studio', role: 'member', at: 1 }],
    next: null,
  });
  const create = vi.spyOn(api, 'createHouse').mockRejectedValue(offline);
  await mount(<Home />);
  expect(host.querySelector('.lobby-actions form')).toBeNull();
  const field = '[role="dialog"] input';
  const invitation = '/h/klmnopqrst?invite=abc%2B123';
  await click('Create a house');
  expect(host.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Create a house');
  await change(field, 'New team');
  await click('Close');
  expect(host.querySelector('[role="dialog"]')).toBeNull();
  await click('Join with a link');
  expect(host.querySelector<HTMLInputElement>(field)?.value).toBe('');
  await change(field, invitation);
  await click('Close');
  await click('Create a house');
  expect(host.querySelector<HTMLInputElement>(field)?.value).toBe('New team');
  await click('Next');
  await vi.waitFor(() => expect(button('Create house')).toBeDefined());
  await click('Create house');
  expect(create).toHaveBeenCalledExactlyOnceWith('New team', 'compact-c');
  // the failure stays in the plan dialog with the plan that was chosen; Back returns to the name, still there
  await vi.waitFor(() => expect(host.querySelector('[role="alert"]')).not.toBeNull());
  expect(host.querySelector('[role="radio"][aria-checked="true"]')?.getAttribute('data-starter')).toBe('compact-c');
  await click('Back');
  expect(host.querySelector<HTMLInputElement>(field)?.value).toBe('New team');
  await click('Close');
  await click('Join with a link');
  expect(host.querySelector<HTMLInputElement>(field)?.value).toBe(invitation);
  await click('Join house');
  expect(route.value).toEqual({ name: 'house', id: 'klmnopqrst', invite: 'abc+123' });
});

it('validates and trims the house name, preserving the draft and remembering only successful creations', async () => {
  const id = 'abcdefghij';
  const create = vi.spyOn(api, 'createHouse').mockRejectedValueOnce(offline).mockResolvedValue({
    id,
    name: 'Team',
    role: 'owner',
    created: 1,
    owner: profile.uid,
    members: [],
  });
  await mount(<Home />);
  await click('Next');
  expect(create).not.toHaveBeenCalled();
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
  await change('input[maxlength="40"]', '  Team  ');
  await click('Next');
  await vi.waitFor(() => expect(button('Create house')).toBeDefined());
  // another plan than the default, picked with the arrow keys
  const first = host.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')!;
  await act(() => void first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })));
  await click('Create house');
  expect(create).toHaveBeenCalledExactlyOnceWith('Team', 'farmhouse');
  expect(knownHouses.value).toEqual([]);
  expect(button('Try again')?.disabled).toBe(false);
  await click('Try again');
  expect(route.value).toMatchObject({ name: 'house', id });
  expect(knownHouses.value).toMatchObject([{ id, name: 'Team', role: 'owner' }]);
  await act(() => navigate('/'));
  const remembered = host.querySelector<HTMLButtonElement>('.house-list button')!;
  expect(remembered.textContent).toContain('Team');
  await act(() => remembered.click());
  expect(route.value).toMatchObject({ id });
});

it('rejects invalid invitations and opens a valid house path locally without following an external origin', async () => {
  await mount(<Home />);
  const origin = location.origin;
  await change('input[placeholder^="https"]', 'https://example.org/not-a-house');
  await click('Join house');
  expect(route.value.name).toBe('home');
  expect(latest()).toContain('invitation link');
  await change('input[placeholder^="https"]', 'https://example.org/h/abcdefghij/?invite=abc%2B123#other');
  await click('Join house');
  expect(location.origin).toBe(origin);
  expect(route.value).toEqual({ name: 'house', id: 'abcdefghij', invite: 'abc+123' });
});

it('keeps the active account when sign-out fails and returns to onboarding after a confirmed response', async () => {
  vi.spyOn(api, 'logout').mockRejectedValueOnce(offline).mockResolvedValue({});
  await mount(<App />);
  await click('Sign out');
  expect(me.value).toBe(profile);
  expect(host.querySelector('[aria-live="polite"]')?.textContent).toContain('Sign-out failed');
  await click('Sign out');
  expect(me.value).toBeNull();
  expect(host.querySelector('[autocomplete=nickname]')).not.toBeNull();
});

it('retries loading linked accounts and warns before unlinking the last sign-in', async () => {
  vi.mocked(api.links).mockRejectedValueOnce(offline).mockResolvedValueOnce([account]);
  const unlink = vi.spyOn(api, 'unlink').mockRejectedValueOnce(offline).mockResolvedValue({ ok: true, left: 0 });
  vi.spyOn(api, 'me').mockResolvedValue(profile);
  await mount(<Home />);
  await click('Could not load linked accounts. Try again.');
  expect(host.textContent).toContain(account.email);
  await click('Unlink');
  expect(unlink).not.toHaveBeenCalled();
  await click('Confirm (this device only)');
  expect(host.textContent).toContain(account.email);
  await click('Confirm (this device only)');
  expect(unlink).toHaveBeenCalledWith(account.id);
  await vi.waitFor(() => expect(host.textContent).toContain('This account works on this device.'));
  expect(host.textContent).not.toContain(account.email);
  expect(button('Sign out all devices')).toBeUndefined();
});

it('requires a fresh confirmation to retry signing out every device', async () => {
  vi.mocked(api.links).mockResolvedValue([account]);
  const all = vi.spyOn(api, 'logoutAll').mockRejectedValueOnce(offline).mockResolvedValue({});
  await mount(<Home />);
  await click('Sign out all devices');
  expect(all).not.toHaveBeenCalled();
  await click('Confirm sign out all devices');
  expect(me.value).toBe(profile);
  expect(latest()).toContain('Could not sign out');
  await click('Sign out all devices');
  expect(all).toHaveBeenCalledOnce();
  await click('Confirm sign out all devices');
  expect(me.value).toBeNull();
});

it.each([
  ['__proto__', 'Sign-in failed'],
  ['linked', 'Account linked'],
  ['cancelled', 'Sign-in cancelled'],
])('handles the %s sign-in result and removes only the result from the address bar', async (code, message) => {
  navigate(`/?login=${code}&next=x#join`, true);
  await mount(<App />);
  expect(latest()).toContain(message);
  expect(location.search + location.hash).toBe('?next=x#join');
});

it('switches language and theme while keeping the draft and restores focus after install help', async () => {
  await mount(<Home />);
  expect(host.querySelector('.lobby-empty')?.textContent).toContain('Create your first house');
  await change('input[maxlength="40"]', 'Team');
  await change('[aria-label="Theme"]', 'night');
  await change('[aria-label="ภาษา / Language"]', 'th');
  expect(document.documentElement.dataset.mode).toBe('night');
  expect(host.querySelector('.lobby-sky img')?.getAttribute('src')).toBe('/icons/welcome-night.png');
  expect(host.querySelector<HTMLInputElement>('input[maxlength="40"]')?.value).toBe('Team');
  const opener = button('ติดตั้งเป็นแอป')!;
  expect(opener.closest('header, nav')).toBeNull();
  expect(opener.closest('#downloads')).toBeTruthy();
  opener.focus();
  await click('ติดตั้งเป็นแอป');
  expect(document.activeElement?.getAttribute('role')).toBe('dialog');
  expect(host.querySelector('[role=dialog]')?.textContent).toContain('Safari');
  await click('ปิด');
  expect(document.activeElement).toBe(opener);
  await act(() => {
    dispatchEvent(new Event('appinstalled'));
  });
  expect(button('ติดตั้งเป็นแอป')).toBeUndefined();
});

it('validates a guest nickname and keeps the layered choice across a failed save', async () => {
  me.value = null;
  const save = vi.spyOn(api, 'saveMe').mockRejectedValueOnce(offline).mockResolvedValue(profile);
  await mount(<App />);
  await change('[autocomplete=nickname]', '   ');
  await click('Continue');
  expect(save).not.toHaveBeenCalled();
  expect(latest()).toBe('Enter a nickname.');
  await change('[autocomplete=nickname]', '  Pat  ');
  // there is no choice between avatar styles: the layered editor is the only one
  expect(button('Classic')).toBeUndefined();
  expect(button('Layered')).toBeUndefined();
  // on a first visit the tabs and options stay folded until "Customize"
  expect(button('Skin')).toBeUndefined();
  await click('Customize');
  await click('Skin');
  await click('Skin 2');
  await click('Continue');
  await settle();
  // the classic fields ride along (palette indexes), for clients that are still open
  expect(save).toHaveBeenCalledWith(
    'Pat',
    expect.objectContaining({
      skin: expect.any(Number),
      style: expect.any(String),
      pattern: 'none',
      lz: expect.objectContaining({ body: 1 }),
    }),
  );
  expect(button('Skin 2')?.getAttribute('aria-pressed')).toBe('true');
  expect(me.value).toBeNull();
  await click('Continue');
  await settle();
  expect(button('Pat · Account menu')).toBeDefined();
});

it('retains layered avatar edits and closes the profile dialog after saving', async () => {
  const save = vi.spyOn(api, 'saveMe').mockResolvedValue({ ...profile, name: 'Som' });
  await mount(<Home />);
  await openProfile();
  await change('[autocomplete=nickname]', 'Som');
  await act(() => {
    button('Hair')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
  });
  expect(document.activeElement).toBe(button('Skin'));
  expect(button('Skin')?.getAttribute('aria-controls')).toBe(host.querySelector('[role=tabpanel]')?.id);
  await click('Skin 2');
  await click('Hair');
  await click('Skin');
  expect(button('Skin 2')?.getAttribute('aria-pressed')).toBe('true');
  await click('Save');
  await settle();
  expect(save).toHaveBeenCalledWith('Som', expect.objectContaining({ lz: expect.objectContaining({ body: 1 }) }));
  expect(host.querySelector('[role=dialog]')).toBeNull();
  expect(button('Som · Account menu')).toBeDefined();
});

it('ignores a late profile update after closing the editor and signing out', async () => {
  let finish!: (value: typeof profile) => void;
  const pending = new Promise<typeof profile>((resolve) => {
    finish = resolve;
  });
  vi.spyOn(api, 'saveMe').mockReturnValue(pending);
  vi.spyOn(api, 'logout').mockResolvedValue({});
  await mount(<App />);
  await openProfile();
  await change('[autocomplete=nickname]', 'Som');
  await click('Save');
  expect(button('Save')?.disabled).toBe(true);
  await click('Close');
  await click('Sign out');
  expect(me.value).toBeNull();
  await act(async () => {
    finish({ ...profile, name: 'Som' });
    await pending;
  });
  expect(me.value).toBeNull();
  expect(host.querySelector('[autocomplete=nickname]')).not.toBeNull();
});

it('restricts LINE linking to the owner, confirms unlinking and never shows a spent code again', async () => {
  const house = 'abcdefghij';
  vi.spyOn(api, 'line')
    .mockResolvedValueOnce({ enabled: true, linked: false })
    .mockResolvedValueOnce({ enabled: true, linked: true })
    .mockResolvedValue({ enabled: true, linked: false });
  vi.spyOn(api, 'lineLink')
    .mockResolvedValueOnce({ code: 'ABC234', expiresInMin: 30 })
    .mockResolvedValue({ code: 'XYZ567', expiresInMin: 30 });
  const unlink = vi.spyOn(api, 'lineUnlink').mockResolvedValue({});
  await mount(<LineGroupLink house={house} owner={false} />);
  expect(host.textContent).toContain('เฉพาะเจ้าของบ้าน');
  expect(button('ผูกกลุ่ม LINE')).toBeUndefined();
  await mount(<LineGroupLink house={house} owner />);
  await click('ผูกกลุ่ม LINE');
  expect(host.querySelector('.code')?.textContent).toContain('ABC234');
  await click('เช็กสถานะ');
  await click('เลิกผูก');
  expect(unlink).not.toHaveBeenCalled();
  await click('เลิกผูกเลย?');
  expect(unlink).toHaveBeenCalledExactlyOnceWith(house);
  await settle();
  expect(host.querySelector('.code')).toBeNull();
  await click('ผูกกลุ่ม LINE');
  expect(host.querySelector('.code')?.textContent).toContain('XYZ567');
});

it('lets the owner retry a failed status check and renews the expiry window when replacing a code', async () => {
  vi.useFakeTimers();
  try {
    vi.spyOn(api, 'line').mockRejectedValueOnce(offline).mockResolvedValue({ enabled: true, linked: false });
    vi.spyOn(api, 'lineLink')
      .mockResolvedValueOnce({ code: 'ABC234', expiresInMin: 30 })
      .mockResolvedValueOnce({ code: 'XYZ567', expiresInMin: 30 });
    await mount(<LineGroupLink house="abcdefghij" owner />);
    expect(host.querySelector('[role=alert]')?.textContent).toContain('ตรวจสถานะบอทไม่ได้');
    await click('เช็กสถานะ');
    await click('ผูกกลุ่ม LINE');
    const minutes = (n: number) =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(n * 60000);
      });
    await minutes(20);
    await click('ขอรหัสใหม่');
    await minutes(10);
    expect(host.querySelector('.code')?.textContent).toContain('XYZ567');
    await minutes(20);
    expect(host.querySelector('.code')).toBeNull();
    expect(button('ผูกกลุ่ม LINE')).toBeDefined();
  } finally {
    vi.useRealTimers();
  }
});

it('offers the versioned Mac installer only when a release is configured, outside the Apple shell', async () => {
  const download = () => host.querySelector<HTMLAnchorElement>('.mac-download');
  const { AppDownloads } = await import('../src/ui/AppDownloads');
  try {
    for (const version of ['', '../untrusted', '0.2.0/preview']) {
      vi.stubEnv('VITE_MAC_VERSION', version);
      await mount(<AppDownloads key={version} />);
      expect(download()).toBeNull();
    }
    vi.stubEnv('VITE_MAC_VERSION', '0.2.0');
    await mount(<AppDownloads />);
    expect(download()?.href).toBe(
      'https://github.com/biggo-analytics/tangwong/releases/download/mac-v0.2.0/TangWong.dmg',
    );
    vi.stubGlobal('navigator', { userAgent: 'Macintosh TangWongApple/1' });
    expect((await import('../src/lib/standalone')).isAppleApp()).toBe(true);
    await mount(<AppDownloads key="mac" />);
    expect(download()).toBeNull();
  } finally {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  }
});

it('limits native downloads to versioned releases and hides them inside each native app', async () => {
  const { AppDownloads } = await import('../src/ui/AppDownloads');
  try {
    vi.stubEnv('VITE_MAC_VERSION', '');
    vi.stubEnv('VITE_WINDOWS_VERSION', '../bad');
    vi.stubEnv('VITE_ANDROID_VERSION', '0.1.0/untrusted');
    await mount(<AppDownloads key="no-build" />);
    expect(host.querySelectorAll('#downloads article')).toHaveLength(4);
    expect(host.querySelector('#downloads a')).toBeNull();
    vi.stubEnv('VITE_MAC_VERSION', '0.4.0');
    vi.stubEnv('VITE_WINDOWS_VERSION', '0.1.0');
    vi.stubEnv('VITE_ANDROID_VERSION', '0.2.0');
    await mount(<AppDownloads key="public" />);
    const files = Array.from(host.querySelectorAll<HTMLAnchorElement>('#downloads a'), (a) => a.href);
    const base = 'https://github.com/biggo-analytics/tangwong/releases/download/';
    expect(files).toEqual([
      `${base}android-v0.2.0/TangWong.apk`,
      `${base}android-v0.2.0/TangWong.apk.sha256`,
      `${base}windows-v0.1.0/TangWong-Setup.exe`,
      `${base}windows-v0.1.0/TangWong-Setup.exe.sha256`,
      `${base}mac-v0.4.0/TangWong.dmg`,
      `${base}mac-v0.4.0/TangWong.dmg.sha256`,
    ]);
    for (const name of ['Apple', 'Android', 'Windows']) {
      vi.stubGlobal('navigator', { userAgent: `TangWong${name}/1` });
      await mount(<AppDownloads key={name} />);
      expect(host.querySelector('#downloads')).toBeNull();
    }
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});
