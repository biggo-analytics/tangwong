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
  // anyone may make an open room; the settings gear stays for staff and the room's maker
  expect(host.querySelector('[aria-label="สร้างห้องแชท"]')).not.toBeNull();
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

it('keeps the reading position through a resize while older chat messages arrive', () => {
  vi.stubGlobal('innerWidth', 1280);
  let resize!: () => void;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly notify: (entries: { target: Element }[]) => void) {}
      observe(target: Element) {
        if (target.matches('.chat ol')) resize = () => this.notify([{ target }]);
      }
      disconnect() {}
    },
  );
  const line = (id: number) => ({ id, scope: 'all' as const, at: id, uid: 'bob', name: 'บ็อบ', text: String(id) });
  house.chat.value = [line(2), line(3)];
  act(() => render(<ChatPanel house={house} members={[]} staff={false} onClose={vi.fn()} onSent={vi.fn()} />, host));
  const list = host.querySelector('.chat ol')!;
  let height = 1200;
  let viewport = 200;
  let top = height - viewport;
  Object.defineProperties(list, {
    clientHeight: { get: () => viewport },
    scrollHeight: { get: () => height },
    scrollTop: {
      get: () => top,
      set: (y: number) => {
        top = Math.min(y, height - viewport);
      },
    },
  });
  resize();
  const load = vi.spyOn(house, 'loadOlder').mockImplementation(() => {});
  act(() => {
    house.histMeta.value = { 'room:0': { older: true, newer: false, loading: false } };
  });
  // The scroll arrives on a changed layout before the resize is delivered.
  viewport = 180;
  list.scrollTop = 0;
  act(() => {
    list.dispatchEvent(new Event('scroll'));
  });
  expect(load).toHaveBeenCalledExactlyOnceWith('room:0');
  act(() => {
    height += 600;
    house.chat.value = [line(1), ...house.chat.value];
  });
  expect(list.scrollTop).toBe(600);
  resize();
  expect(list.scrollTop).toBe(600);
  // A reader who returns to the bottom should still follow the newest line.
  list.scrollTop = height - viewport;
  list.dispatchEvent(new Event('scroll'));
  viewport = 140;
  resize();
  expect(list.scrollTop).toBe(height - viewport);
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

it('keeps nearby messages out of whole-house scheduling and syncs groups on open after a live message', () => {
  vi.stubGlobal('innerWidth', 1280);
  house.channels.value = [{ id: 7, name: 'ทริป', members: [alice.uid], by: 'bob', at: 2, group: true }];
  house.roomChat.value = { 7: [{ id: 5, ch: 7, scope: 'all', at: 1, uid: 'bob', name: 'บ็อบ', text: 'ข้อความล่าสุด' }] };
  const send = vi.spyOn(house, 'send');
  act(() => render(<ChatPanel house={house} members={[]} staff={false} onClose={vi.fn()} onSent={vi.fn()} />, host));
  Object.defineProperty(host.querySelector('.chat')!, 'clientWidth', { value: 640 });
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
  const schedule = () => host.querySelector('[aria-label="ตั้งเวลาโพสต์"]');
  expect(schedule()).not.toBeNull();
  act(() => host.querySelectorAll<HTMLButtonElement>('.scope button')[1]!.click());
  expect(schedule()).toBeNull();
  const group = [...host.querySelectorAll<HTMLButtonElement>('.citem')].find((b) => b.textContent?.includes('ทริป'))!;
  act(() => group.click());
  expect(send).toHaveBeenCalledWith({ t: 'ch.sync', id: 7 });
  expect(schedule()).not.toBeNull();
});

it('loads the history of a room that already holds only a GitHub card that arrived while chat was closed', () => {
  vi.stubGlobal('innerWidth', 1280);
  house.channels.value = [{ id: 7, name: 'ci', members: [alice.uid], by: 'bob', at: 2 }];
  const news = (id: number) => ({
    id,
    ch: 7,
    scope: 'all' as const,
    at: Date.now(),
    uid: 'sys:github',
    name: 'GitHub',
    text: `PR ${id}`,
    gh: {
      repo: 'o/r',
      card: { kind: 'pr' as const, state: 'ok' as const, ref: `pr:${id}`, title: `PR ${id}`, links: [] },
    },
  });
  house.roomChat.value = { 7: [news(9)] };
  const send = vi.spyOn(house, 'send');
  act(() => render(<ChatPanel house={house} members={[]} staff={false} onClose={vi.fn()} onSent={vi.fn()} />, host));
  expect(send).toHaveBeenCalledWith({ t: 'ch.sync', id: 7 });
  act(() => {
    (house as unknown as { handle(m: unknown): void }).handle({
      v: 1,
      t: 'ch.chats',
      id: 7,
      msgs: [news(7), news(8), news(9)],
    });
  });
  Object.defineProperty(host.querySelector('.chat')!, 'clientWidth', { value: 640 });
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
  act(() =>
    [...host.querySelectorAll<HTMLButtonElement>('.citem')].find((b) => b.textContent?.includes('ci'))!.click(),
  );
  expect(host.querySelectorAll('li.ghgroup')).toHaveLength(1);
  expect(host.querySelectorAll('li.ghgroup .ghr')).toHaveLength(3);
});
