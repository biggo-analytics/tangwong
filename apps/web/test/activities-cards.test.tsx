import { DEFAULT_LOOK, initialSocial, type Member, viewSocial } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { me } from '../src/lib/store';
import { Activities } from '../src/ui/Activities';

const root = document.createElement('div');
const now = 1_800_000_000_000;
const guest: Member = { uid: 'friend', name: 'เพื่อน', look: DEFAULT_LOOK, role: 'member', joined: 1 };
const openTab = vi.fn();

function setup(tab: string) {
  const house = new HouseSession('abcdefghij', 'self');
  me.value = { uid: house.uid, name: 'ผู้ใช้', look: DEFAULT_LOOK };
  house.status.value = 'open';
  vi.spyOn(house, 'serverNow').mockReturnValue(now);
  document.body.append(root);
  const show = (t: string) =>
    act(() =>
      render(
        <Activities
          house={house}
          members={[guest]}
          zone="ground"
          tab={t}
          close={vi.fn()}
          openTab={openTab}
          enterTable={vi.fn()}
          talk={vi.fn()}
          enter={vi.fn()}
          travel={vi.fn()}
          furnish={vi.fn()}
        />,
        root,
      ),
    );
  show(tab);
  return { house, show };
}

const q = (s: string) => document.body.querySelector<HTMLElement>(s);
const cards = () => [...document.body.querySelectorAll<HTMLElement>('.act-card')];
const tabs = () => [...document.body.querySelectorAll<HTMLElement>('[role="tab"]')];
const click = (el: HTMLElement | null | undefined) => act(() => el?.click());

afterEach(async () => {
  await act(() => render(null, root));
  root.remove();
  me.value = null;
  openTab.mockClear();
  vi.restoreAllMocks();
});

it('opens the launcher on the catalog and keeps direct links on their activity', () => {
  const { show } = setup('catalog');
  expect(cards()).toHaveLength(7);
  expect(q('.act-back')).toBeNull();
  click(tabs()[2]);
  click(q('[data-act="room"]'));
  expect(openTab).toHaveBeenCalledWith('room');
  show('room');
  expect(q('.activity-pane')).not.toBeNull();
  expect(cards()).toHaveLength(0);
  click(q('.act-back'));
  expect(document.activeElement).toBe(q('[data-act="room"]'));
});

it('opening on an activity shows its pane, and back lists the cards of the same category', () => {
  setup('room');
  expect(q('.act-crumb h3')?.textContent).toBe('แต่งห้องของฉัน');
  expect(q('.activity-pane')).not.toBeNull();
  expect(cards()).toHaveLength(0);
  click(q('.act-back'));
  expect(q('.activity-pane')).toBeNull();
  expect(tabs().map((t) => t.getAttribute('aria-selected'))).toEqual(['false', 'false', 'true']);
  expect(cards().map((c) => c.dataset.act)).toEqual([
    'room',
    'levels',
    'pet',
    'garden',
    'weather',
    'seasons',
    'festival',
    'furniture',
    'arcade',
    'wardrobe',
  ]);
  expect(document.activeElement).toBe(q('[data-act="room"]'));
});

it('switches category with the tabs, shows counts and opens an activity from its card', () => {
  const { house } = setup('room');
  house.social.value = viewSocial(
    {
      ...initialSocial(),
      gifts: [
        { id: 1, uid: guest.uid, name: guest.name, at: now - 1000, item: 'coffee', to: 'self', note: '', read: false },
      ],
    },
    house.uid,
    now,
  );
  click(q('.act-back'));
  click(tabs()[0]);
  expect(cards()).toHaveLength(7);
  expect(tabs()[0]?.textContent).toContain('7');
  const gifts = q('[data-act="gifts"]')!;
  expect(gifts.getAttribute('aria-label')).toBe('ของฝาก ใหม่ 1');
  expect(gifts.querySelector('.act-badge')?.textContent).toBe('1');
  expect(q('[data-act="poll"] .act-badge')).toBeNull();
  click(tabs()[1]);
  expect(cards().map((c) => c.dataset.act)).toContain('booking');
  click(q('[data-act="booking"]'));
  expect(openTab).toHaveBeenCalledWith('booking');
});

it('a deep link to another activity lands on its pane instead of the cards', () => {
  const { show } = setup('room');
  click(q('.act-back'));
  expect(cards().length).toBeGreaterThan(0);
  show('levels');
  expect(cards()).toHaveLength(0);
  expect(q('.act-crumb h3')?.textContent).toBe('ลิฟต์และบันได');
});
