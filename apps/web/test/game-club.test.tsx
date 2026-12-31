import { createXo } from '@tangwong/games';
import { type ClubEvent, DEFAULT_LOOK, type Member, type TableSummary } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { installed } from '../src/games';
import { api } from '../src/lib/api';
import { HouseSession } from '../src/lib/house';
import { me } from '../src/lib/store';
import { GameClub } from '../src/ui/GameClub';
import { TableEditor } from '../src/ui/TableEditor';

const root = document.createElement('div');
const members: Member[] = ['เรา', 'จ๋า', 'เด่น', 'เขียว'].map((name, i) => ({
  name,
  uid: String(i),
  role: 'member',
  look: DEFAULT_LOOK,
  joined: 1,
}));
const house = new HouseSession('abcdefghij', '0');
async function show() {
  document.body.append(root);
  await act(() => render(<GameClub house={house} members={members} back={vi.fn()} />, root));
  await vi.waitFor(() => expect(root.querySelector('.club-box')).not.toBeNull());
}
const press = async (title: string) => {
  const button = [...root.querySelectorAll('button')].find((b) => b.textContent === title)!;
  await act(async () => button.click());
};

afterEach(() => {
  render(null, root);
  root.remove();
  me.value = undefined;
  vi.restoreAllMocks();
});

it('lets a member invite selected players into a four-player bracket', async () => {
  const club = vi.spyOn(api, 'gameClub').mockResolvedValue({ events: [], blocked: [] });
  await show();
  await press('ชวนเล่น');
  for (const input of root.querySelectorAll<HTMLInputElement>('input[type=checkbox]')) await act(() => input.click());
  await press('ชวนแข่งทัวร์นาเมนต์ 4 คน');
  expect(club).toHaveBeenCalledWith(house.id, { t: 'create', game: 'xo', hours: 24, invite: ['1', '2', '3'] });
  await press('บล็อกผู้เล่น');
  await act(() => root.querySelector<HTMLInputElement>('input[type=checkbox]')!.click());
  expect(club).toHaveBeenCalledWith(house.id, { t: 'block', uid: '1', on: true });
});

it('submits a versioned move and disables the board on the other player’s turn', async () => {
  const state = createXo({ target: 1, turnSeconds: 15 });
  const event: ClubEvent = {
    id: 'id',
    game: 'xo',
    hours: 24,
    invited: ['0', '1'],
    accepted: ['0', '1'],
    created: 1,
    rounds: [[{ players: ['0', '1'], state: { ...state, phase: 'play', turn: 0 }, revision: 0, due: 86400000 }]],
  };
  const club = vi.spyOn(api, 'gameClub').mockImplementation(async (_, action) => {
    if (action?.t === 'play') event.rounds[0]![0]!.state.turn = 1;
    return { events: [event], blocked: [] };
  });
  await show();
  const cells = () => [...root.querySelectorAll<HTMLButtonElement>('.club-board button')];
  expect(cells()).toHaveLength(9);
  await act(async () => cells()[4]!.click());
  expect(club).toHaveBeenCalledWith(house.id, { t: 'play', id: 'id', path: [4], round: 0, revision: 0 });
  expect(cells().every((b) => b.disabled)).toBe(true);
});

it('drops selected invitees blocked from another tab', async () => {
  const club = vi.spyOn(api, 'gameClub').mockResolvedValue({ events: [], blocked: [] });
  await show();
  await press('ชวนเล่น');
  await act(() => root.querySelector<HTMLInputElement>('input[type=checkbox]')!.click());
  expect(root.textContent).toContain('เรา → จ๋า');
  club.mockResolvedValue({ events: [], blocked: ['1'] });
  await act(async () => {
    house.clubRevision.value++;
  });
  await vi.waitFor(() => expect(root.textContent).not.toContain('จ๋า'));
  expect(root.querySelector<HTMLButtonElement>('.club-box button.primary')?.disabled).toBe(true);
});

it('keeps a newer table policy when an earlier editor only renames the table', async () => {
  const table: TableSummary = {
    table: 'xo-1',
    game: 'xo',
    name: 'โต๊ะ',
    seats: 2,
    players: [],
    live: false,
    phase: 'waiting',
    round: 0,
    rules: { turnSeconds: 15, target: 1, bots: true },
    next: null,
  };
  const restricted: TableSummary = {
    ...table,
    private: true,
    access: { private: true, allow: ['0'], deny: [] },
  };
  const edit = vi.spyOn(api, 'editTable').mockResolvedValue({ table: restricted, pending: false });
  me.value = { uid: '0', name: 'เรา' } as never;
  document.body.append(root);
  const display = (t: TableSummary) =>
    act(() =>
      render(
        <TableEditor
          members={members}
          houseId={house.id}
          game={installed('xo')!}
          table={t}
          suggestName=""
          onDone={vi.fn()}
          onCancel={vi.fn()}
        />,
        root,
      ),
    );
  await display(table);
  const input = root.querySelector<HTMLInputElement>('input')!;
  await act(() => {
    input.value = 'วงใหม่';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await display(restricted);
  expect(root.querySelector<HTMLInputElement>('input[type=checkbox]')?.checked).toBe(true);
  await press('บันทึก');
  expect(edit).toHaveBeenCalledWith(house.id, 'xo-1', { name: 'วงใหม่' });
});
