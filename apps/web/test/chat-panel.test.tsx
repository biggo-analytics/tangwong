import { DEFAULT_LOOK } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api } from '../src/lib/api';
import { HouseSession } from '../src/lib/house';
import { me } from '../src/lib/store';
import { ChatPanel } from '../src/ui/Chat';
import { FilesPane } from '../src/ui/Files';

const host = document.createElement('div');
const alice = { name: 'อลิส', uid: 'alice', look: DEFAULT_LOOK };
let house: HouseSession;
beforeEach(() => {
  document.body.append(host);
  house = new HouseSession('home', alice.uid);
  me.value = alice;
});
afterEach(() => {
  act(() => render(null, host));
  house.close();
  host.remove();
  me.value = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('opens the list on phones, hides restricted rooms on revocation and docks both panes on wider screens', () => {
  vi.stubGlobal('innerWidth', 390);
  house.channels.value = [{ id: 7, name: 'ทีม', members: [alice.uid], by: 'bob', at: 2 }];
  house.roomChat.value = { 7: [{ id: 5, ch: 7, scope: 'all', at: 1, uid: 'bob', name: 'บ็อบ', text: 'private text' }] };
  act(() => render(<ChatPanel house={house} members={[]} staff={false} onClose={vi.fn()} onSent={vi.fn()} />, host));
  expect(host.querySelector('.chat-conv')).toBeNull();
  expect(host.querySelector('[aria-label="สร้างห้องแชต"]')).toBeNull();
  const room = [...host.querySelectorAll<HTMLButtonElement>('.citem')].find((b) => b.textContent?.includes('ทีม'))!;
  act(() => room.click());
  expect(house.viewing).toBe('room:7');
  expect(host.querySelector('.chat-list')).toBeNull();
  expect(host.textContent).toContain('private text');
  act(() => {
    house.channels.value = [];
  });
  expect(host.textContent).not.toContain('private text');
  expect(house.viewing).toBeNull();
  vi.stubGlobal('innerWidth', 1280);
  Object.defineProperty(host.querySelector('.chat')!, 'clientWidth', { value: 640 });
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
  expect(host.querySelector('.chat-list')).not.toBeNull();
  expect(house.viewing).toBe('room:0');
  expect(document.documentElement.classList.contains('chat-docked')).toBe(true);
  act(() => render(null, host));
  expect(document.documentElement.classList.contains('chat-docked')).toBe(false);
});

it('offers deletion only to the author or board staff and requires a second click', async () => {
  const mine = { id: 'f', name: 'plan.pdf', type: 'application/pdf', size: 5, by: alice.name, uid: alice.uid, at: 1 };
  const other = { ...mine, id: 'g', name: 'team.png', type: 'image/png', uid: 'bob' };
  vi.spyOn(api, 'files').mockResolvedValue({ files: [mine, other], used: 10 });
  const del = vi.spyOn(api, 'deleteFile').mockResolvedValue({});
  act(() => render(<FilesPane house={house} />, host));
  await act(async () => {
    await Promise.resolve();
  });
  const buttons = () => host.querySelectorAll<HTMLButtonElement>('.flist button');
  expect(buttons()).toHaveLength(1);
  expect(host.querySelector('a[download]')?.getAttribute('download')).toBe('plan.pdf');
  expect(host.querySelector('img')?.getAttribute('loading')).toBe('lazy');
  act(() => {
    house.role.value = 'owner';
  });
  expect(buttons()).toHaveLength(2);
  act(() => buttons()[1]!.click());
  expect(del).not.toHaveBeenCalled();
  await act(async () => buttons()[1]!.click());
  expect(del).toHaveBeenCalledExactlyOnceWith('home', 'g');
});
