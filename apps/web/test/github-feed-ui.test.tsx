import { DEFAULT_FEED } from '@tangwong/protocol/team';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import type { HouseSession } from '../src/lib/house';
import { FeedCardRow } from '../src/ui/FeedCard';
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
