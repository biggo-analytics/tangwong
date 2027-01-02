import { DEFAULT_FEED } from '@tangwong/protocol/team';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import type { HouseSession } from '../src/lib/house';
import { FeedCardRow, FeedGroup } from '../src/ui/FeedCard';
import { FeedSettings } from '../src/ui/Meeting';

const host = document.createElement('div');
document.body.append(host);
afterEach(() => act(() => render(null, host)));

it('draws a GitHub card with its failing checks and only github links, never as a person', () => {
  const msg = { id: 1, uid: 'sys:github', name: 'GitHub', text: 'x', at: Date.now() };
  act(() =>
    render(
      <ol>
        <FeedCardRow
          m={msg}
          card={{
            kind: 'ci',
            state: 'bad',
            ref: 'ci:1',
            title: 'CI ล้ม · PR #3',
            lines: ['a.spec.ts', 'b.spec.ts'],
            links: [{ label: 'ดู log ที่ล้ม', url: 'https://github.com/o/r/runs/1' }],
          }}
        />
      </ol>,
      host,
    ),
  );
  expect(host.textContent).toContain('CI ล้ม · PR #3');
  expect(host.textContent).toContain('a.spec.ts');
  const a = host.querySelector('a')!;
  expect(a.getAttribute('href')).toBe('https://github.com/o/r/runs/1');
  expect(a.getAttribute('rel')).toContain('noopener');
});

it('loads feed settings only for members with an active feed and limits configuration to admins', async () => {
  const send = vi.fn();
  const fake = (admin: boolean, on = true, member = true) =>
    ({
      meetAt: { value: 'meet' },
      send,
      feeds: { value: { meet: { on, cfg: DEFAULT_FEED, level: 'off', admin, member } } },
    }) as unknown as HouseSession;
  act(() => render(<FeedSettings house={fake(true, false)} />, host));
  expect(host.querySelector('details')).toBeNull();
  act(() => render(<FeedSettings house={fake(false, true, false)} />, host));
  expect(host.querySelector('details')).toBeNull();
  act(() => render(<FeedSettings house={fake(false)} />, host));
  await vi.waitFor(() => expect(host.querySelector('details')).not.toBeNull());
  expect(send).toHaveBeenCalledWith({ t: 'mt.feed.get' });
  expect(host.querySelector('fieldset')).toBeNull();
  const level = host.querySelector<HTMLSelectElement>('select[aria-label="ข้อความจาก GitHub"]')!;
  act(() => {
    level.value = 'fail';
    level.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(send).toHaveBeenCalledWith({ t: 'mt.feed.level', level: 'fail' });
  act(() => render(<FeedSettings house={fake(true)} />, host));
  const box = [...host.querySelectorAll('label')]
    .find((l) => l.textContent?.includes('CI ผ่าน'))!
    .querySelector('input')!;
  act(() => box.click());
  expect(send).toHaveBeenLastCalledWith({ t: 'mt.feed.set', cfg: { ...DEFAULT_FEED, ciPass: true } });
  act(() => render(<FeedSettings house={fake(false, true, false)} />, host));
  expect(host.querySelector('details')).toBeNull();
});

it('draws news of one repository as one block of two-line rows, and a tap shows the whole name and the links', () => {
  const long = 'Make the chat keep the news of a repository together in one block '.repeat(2).trim();
  const items = [
    {
      m: { id: 1, at: Date.now() },
      card: {
        kind: 'pr' as const,
        state: 'ok' as const,
        ref: 'pr:1',
        title: 'PR #1 merge แล้ว',
        detail: `${long} · demo`,
        name: long,
        word: 'merge แล้ว',
        meta: 'PR #1 · demo',
        links: [{ label: 'เปิด PR', url: 'https://github.com/o/r/pull/1' }],
      },
    },
    {
      // a card stored before the new fields: drawn from its title and detail
      m: { id: 2, at: Date.now() },
      card: {
        kind: 'ci' as const,
        state: 'bad' as const,
        ref: 'ci:1',
        title: 'CI ล้ม · PR #2',
        detail: 'e2e · feat/x',
        links: [{ label: 'ดู log', url: 'https://github.com/o/r/runs/1' }],
      },
    },
  ];
  act(() => render(<ol>{<FeedGroup repo="o/r" items={items} />}</ol>, host));
  expect(host.querySelectorAll('.ghgh b')).toHaveLength(1);
  expect(host.querySelector('.ghgh b')?.textContent).toBe('r');
  expect(host.textContent).toContain('2 อัปเดต');
  const rows = host.querySelectorAll<HTMLButtonElement>('.ghr');
  expect(rows).toHaveLength(2);
  expect(rows[0]!.textContent).toContain('merge แล้ว');
  expect(rows[0]!.textContent).toContain('PR #1 · demo');
  expect(rows[1]!.textContent).toContain('CI ล้ม · PR #2');
  expect(rows[1]!.textContent).toContain('ไม่สำเร็จ');
  expect(rows[1]!.textContent).toContain('e2e · feat/x');
  // the links wait behind the tap
  expect(host.querySelector('a')).toBeNull();
  act(() => rows[0]!.click());
  expect(rows[0]!.getAttribute('aria-expanded')).toBe('true');
  expect(host.querySelector('a')?.getAttribute('href')).toBe('https://github.com/o/r/pull/1');
  expect(host.querySelector('a')?.getAttribute('rel')).toContain('noopener');
});

it('says in the row when an updated card changed, and shows no borrowed time on an old one', () => {
  const at = Date.UTC(2027, 0, 5, 2, 0); // 09:00 in Bangkok, whatever the machine's time zone
  const card = { kind: 'ci' as const, state: 'ok' as const, ref: 'ci:1', title: 'CI', links: [] };
  const items = [
    { m: { id: 1, at }, card: { ...card, updated: at + 3_600_000 } },
    // stored before cards kept their first time: only the time of the update is known
    { m: { id: 2, at, moved: true, was: at + 86_400_000 }, card },
    { m: { id: 3, at }, card },
  ];
  act(() => render(<ol>{<FeedGroup repo="o/r" items={items} />}</ol>, host));
  const when = [...host.querySelectorAll('.ghwhen')];
  expect(when[0]?.querySelector('time')?.textContent).toMatch(/09:00/);
  expect(when[0]?.querySelector('small')?.textContent).toMatch(/^อัปเดต 10:00/);
  expect(when[1]?.querySelector('time')).toBeNull();
  expect(when[1]?.querySelector('small')?.textContent).toMatch(/^อัปเดต .+09:00/);
  expect(when[2]?.querySelector('small')).toBeNull();
});
