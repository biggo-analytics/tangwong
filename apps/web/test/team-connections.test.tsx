import type { TeamView } from '@tangwong/protocol/team';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ConnectionNotices, Connections } from '../src/ui/team/Connections';

const host = document.createElement('div');
const uid = 'u11111111111111111111';
const view = (extra: Partial<TeamView>) =>
  ({
    zone: 'meet',
    enabled: ['github', 'trello'],
    people: [{ uid, name: 'ผู้ดูแลหนึ่ง', admin: true }],
    connectable: ['github', 'trello'],
    connections: {},
    ...extra,
  }) as TeamView;
const paint = (extra: Partial<TeamView> = {}) =>
  act(() => render(<Connections view={view(extra)} house="abcdefgh12" />, host));
const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === text)!;
const click = async (text: string) => {
  await act(async () => {
    button(text).click();
    // fetch, then its body, then the render
    await new Promise((done) => setTimeout(done, 10));
  });
};
const reply = (data: object, status = 200) => Response.json(data, { status });
const fetch = vi.fn<typeof globalThis.fetch>();
beforeEach(() => {
  document.body.append(host);
  vi.stubGlobal('fetch', fetch);
  fetch.mockReset();
});
afterEach(() => {
  act(() => render(null, host));
  host.remove();
  vi.unstubAllGlobals();
});

it('shows nothing when the service offers no connection', () => {
  paint({ connectable: [] });
  expect(host.textContent).toBe('');
});

it('shows an operator connection as fixed and a lost one as needing a new sign-in', () => {
  paint({
    connections: {
      trello: { source: 'operator' },
      github: { source: 'room', label: 'sample/repo', uid, at: 1, lost: true },
    },
  });
  expect(host.textContent).toContain('ตั้งค่าโดยผู้ดูแลระบบ');
  expect(host.textContent).toContain('การเชื่อมหลุด');
  expect(host.textContent).toContain('เชื่อมโดย ผู้ดูแลหนึ่ง');
  expect(button('เชื่อม Trello')).toBeUndefined();
  expect(button('เชื่อม GitHub')).toBeDefined();
});

it('announces a connection that ended with its person, and lets an admin dismiss or redo it', async () => {
  const connections = { trello: { source: 'dropped', reason: 'left', at: 1 } } as const;
  act(() => render(<ConnectionNotices view={view({ connections })} />, host));
  expect(host.querySelector('[role=alert]')!.textContent).toContain('การเชื่อมต่อถูกยกเลิกเพราะผู้เชื่อมออกจากบ้าน กรุณาเชื่อมใหม่');
  act(() => render(null, host));
  paint({ connections });
  expect(button('เชื่อม Trello')).toBeDefined();
  fetch.mockResolvedValueOnce(reply({ ok: true }));
  await click('รับทราบ');
  expect(JSON.parse(String(fetch.mock.lastCall![1]!.body))).toEqual({ provider: 'trello', op: 'disconnect' });
});

it('asks to enable the tool first', () => {
  paint({ enabled: [] });
  expect(host.textContent).toContain('เปิดเครื่องมือ GitHub ด้านบน');
  expect(button('เชื่อม GitHub')).toBeUndefined();
});

it('walks from authorization to the picked repository and reports a server refusal', async () => {
  paint({ connectable: ['github'] });
  fetch.mockResolvedValueOnce(reply({ url: 'https://github.com/a', install: 'https://github.com/b' }));
  await click('เชื่อม GitHub');
  expect([...host.querySelectorAll('a')].map((a) => a.href)).toEqual(['https://github.com/a', 'https://github.com/b']);
  fetch.mockResolvedValueOnce(reply({ error: 'รายการหมดอายุ กดเชื่อมใหม่อีกครั้ง' }, 409));
  await click('เลือก repository');
  expect(host.querySelector('[role=alert]')!.textContent).toContain('หมดอายุ');
  fetch.mockResolvedValueOnce(reply({ ok: true, choices: [{ id: 'sample/repo', label: 'sample/repo' }] }));
  await click('เลือก repository');
  act(() => {
    const select = host.querySelector('select')!;
    select.value = 'sample/repo';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  fetch.mockResolvedValueOnce(reply({ ok: true }));
  await click('ใช้รายการนี้');
  expect(JSON.parse(String(fetch.mock.lastCall![1]!.body))).toEqual({
    provider: 'github',
    op: 'pick',
    choice: 'sample/repo',
  });
  expect(host.querySelector('select')).toBeNull();
});
