import { DEFAULT_LOOK, initialSocial, type SocialState, viewSocial } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import {
  type Covers,
  isMinimised,
  mapPoll,
  pollCardHidden,
  pollFold,
  pollSide,
  RESULT_MS,
  setPollFold,
  setPollSide,
} from '../src/lib/poll-map';
import { me } from '../src/lib/store';
import { PollMapCard } from '../src/ui/PollMapCard';
import { VotesPane, voteSummary } from '../src/ui/Votes';

const now = 1_800_000_000_000;
const root = document.createElement('div');
let house: HouseSession;
let send: ReturnType<typeof vi.spyOn>;

const none: Covers = {
  modal: false,
  activity: false,
  popover: false,
  board: false,
  chat: false,
  profile: false,
  side: false,
  rules: false,
  tool: false,
  personMenu: false,
  call: false,
};
type Opt = { id: number; name: string; picks: string[] };
const ballot = (picks: Opt[]) => picks.flatMap((o) => o.picks.map((uid) => ({ uid, name: uid, picks: [o.id] })));
function show(over: { closedAt?: number; closeAt?: number; mapVote?: number | null; mine?: boolean } = {}) {
  const options = [
    { id: 1, name: 'ส้มตำ', picks: ['a', 'b'] },
    { id: 2, name: 'ชาบู', picks: over.mine ? ['self'] : ['c'] },
  ];
  const state: SocialState = {
    ...initialSocial(),
    votes: [
      {
        id: 7,
        uid: 'a',
        name: 'ต้น',
        at: now - 1000,
        type: 'choice',
        title: 'กินอะไรดี',
        closeAt: over.closeAt ?? now + 2 * 3_600_000,
        ...(over.closedAt === undefined ? {} : { closedAt: over.closedAt }),
        options: options.map((o) => ({ id: o.id, name: o.name })),
        multi: false,
        named: true,
        ballots: ballot(options),
      },
    ],
    ...(over.mapVote === null ? {} : { mapVote: over.mapVote ?? 7 }),
  };
  house.social.value = viewSocial(state, 'self', now);
}
const draw = (hidden = false) => act(() => render(<PollMapCard house={house} hidden={hidden} />, root));
const btn = (label: string) => [...root.querySelectorAll('button')].find((b) => b.textContent?.includes(label));

beforeEach(() => {
  localStorage.clear();
  setPollSide('r');
  pollFold.value = null;
  document.body.append(root);
  me.value = { uid: 'self', name: 'ฉัน', look: DEFAULT_LOOK };
  house = new HouseSession('abcdefghij', 'self');
  house.status.value = 'open';
  vi.spyOn(house, 'serverNow').mockReturnValue(now);
  send = vi.spyOn(house, 'send').mockImplementation(() => {});
});
afterEach(async () => {
  await act(() => render(null, root));
  root.remove();
  me.value = undefined;
  vi.restoreAllMocks();
});

it('shows the house’s map vote while it is open and for a minute after it closed, then not at all', () => {
  show();
  expect(mapPoll(house, now)?.title).toBe('กินอะไรดี');
  show({ closedAt: now - 1000 });
  expect(mapPoll(house, now)?.closedAt).toBe(now - 1000);
  expect(mapPoll(house, now - 1000 + RESULT_MS - 1)).not.toBeNull();
  expect(mapPoll(house, now - 1000 + RESULT_MS)).toBeNull();
  // closed by its own time (the server has not yet written closedAt) counts the same
  show({ closeAt: now - RESULT_MS - 5 });
  expect(mapPoll(house, now)).toBeNull();
  show({ mapVote: null });
  expect(mapPoll(house, now)).toBeNull();
  show({ mapVote: 99 });
  expect(mapPoll(house, now)).toBeNull();
});

it('draws the question, time left, voters and each option with its count, and says when I have not voted', () => {
  show();
  draw();
  const card = root.querySelector('[data-pmap="card"]')!;
  expect(card.textContent).toContain('กินอะไรดี');
  expect(card.textContent).toContain('เหลือ 2 ชม. 0 นาที');
  expect(card.textContent).toContain('3 คนโหวต');
  expect(card.textContent).toContain('คุณยังไม่โหวต');
  const opts = [...card.querySelectorAll<HTMLButtonElement>('.pmap-opt')];
  expect(opts.map((o) => o.textContent)).toEqual(['ส้มตำ2', 'ชาบู1']);
  expect(card.classList.contains('r')).toBe(true);
  show({ mine: true });
  draw();
  expect(root.textContent).not.toContain('คุณยังไม่โหวต');
  expect(root.querySelectorAll('.pmap-opt')[1]?.getAttribute('aria-pressed')).toBe('true');
  expect(root.querySelectorAll('.pmap-opt')[1]?.textContent).toContain('✓');
});

it('votes with the existing vote message, and takes a choice back by pressing it again', () => {
  show();
  draw();
  act(() => (root.querySelectorAll('.pmap-opt')[0] as HTMLButtonElement).click());
  expect(send).toHaveBeenCalledWith({ t: 'social', action: { kind: 'choice.pick', id: 7, opt: 1, on: true } });
  show({ mine: true });
  draw();
  act(() => (root.querySelectorAll('.pmap-opt')[1] as HTMLButtonElement).click());
  expect(send).toHaveBeenLastCalledWith({ t: 'social', action: { kind: 'choice.pick', id: 7, opt: 2, on: false } });
});

it('cannot be voted once closed, and shows the result', () => {
  show({ closedAt: now - 1000 });
  draw();
  expect((root.querySelectorAll('.pmap-opt')[0] as HTMLButtonElement).disabled).toBe(true);
  expect(root.textContent).toContain('ปิดแล้ว');
});

it('folds into a pill with a red dot while I have not voted, and the choice is kept for that vote only', () => {
  show();
  draw();
  act(() => (root.querySelector('button[aria-label="ย่อการ์ดโหวต"]') as HTMLButtonElement).click());
  expect(root.querySelector('[data-pmap="card"]')).toBeNull();
  expect(root.querySelector('[data-pmap="mini"] .pmap-dot')).not.toBeNull();
  expect(JSON.parse(localStorage.getItem('tw-pollmap-min')!)).toEqual({ id: 7, min: true });
  show({ mine: true });
  draw();
  expect(root.querySelector('.pmap-dot')).toBeNull();
  act(() => (btn('กินอะไรดี') as HTMLButtonElement).click());
  expect(root.querySelector('[data-pmap="card"]')).not.toBeNull();
  // another vote starts as a card on a computer, as a pill on a phone
  expect(isMinimised(8, false)).toBe(false);
  expect(isMinimised(8, true)).toBe(true);
  setPollFold(7, true);
  expect(isMinimised(7, false)).toBe(true);
});

it('keeps the corner chosen on this device, right unless chosen', () => {
  expect(pollSide.value).toBe('r');
  show();
  setPollSide('l');
  draw();
  expect(root.querySelector('.pmap')?.classList.contains('l')).toBe(true);
  expect(localStorage.getItem('tw-pollmap-side')).toBe('"l"');
});

it('leaves the screen while anything is open over the map, and comes back when it is closed', () => {
  show();
  draw();
  expect(root.querySelector('.pmap')).not.toBeNull();
  for (const key of Object.keys(none) as (keyof Covers)[]) {
    expect(pollCardHidden({ ...none, [key]: true })).toBe(true);
  }
  expect(pollCardHidden(none)).toBe(false);
  draw(true);
  expect(root.querySelector('.pmap')).toBeNull();
  draw(false);
  expect(root.querySelector('.pmap')).not.toBeNull();
  // the small pill steps aside too, so nothing of it can catch a click aimed at a popover
  setPollFold(7, true);
  draw(true);
  expect(root.querySelector('.pmap')).toBeNull();
});

it('is drawn only for a choice vote, never for a sign-up', () => {
  show();
  const view = house.social.value;
  house.social.value = { ...view, votes: [{ ...view.votes![0]!, type: 'signup', entries: [] } as never] };
  draw();
  expect(root.querySelector('.pmap')).toBeNull();
});

it('offers the map switch to the maker of an open choice vote, and a corner to everybody', () => {
  show({ mapVote: null });
  const view = house.social.value;
  // the maker is me here
  house.social.value = { ...view, votes: [{ ...view.votes![0]!, own: true }] };
  act(() => render(<VotesPane house={house} timePoll={() => null} />, root));
  expect(root.textContent).toContain('มุมที่แสดงการ์ดบนแผนที่');
  act(() => (btn('ซ้าย') as HTMLButtonElement).click());
  expect(pollSide.value).toBe('l');
  act(() => (root.querySelector('.vote-head') as HTMLButtonElement).click());
  const sw = root.querySelector<HTMLInputElement>('input[role="switch"]')!;
  expect(sw.checked).toBe(false);
  act(() => sw.click());
  expect(send).toHaveBeenCalledWith({ t: 'social', action: { kind: 'vote.map', id: 7, on: true } });
});

it('hides the map switch from somebody who neither made the vote nor may manage', () => {
  show({ mapVote: null });
  vi.spyOn(house, 'can').mockReturnValue(false);
  act(() => render(<VotesPane house={house} timePoll={() => null} />, root));
  act(() => (root.querySelector('.vote-head') as HTMLButtonElement).click());
  expect(root.querySelector('input[role="switch"]')).toBeNull();
});

it('says in the summary that anybody may add an option, and the map card offers the input only for an open vote', () => {
  const view = (open: boolean) => ({
    id: 1,
    type: 'choice' as const,
    title: 'ไปไหนดี',
    by: 'x',
    at: now,
    closeAt: now + 3_600_000,
    own: false,
    multi: false,
    named: true,
    voters: 0,
    options: [{ id: 1, name: 'ทะเล', count: 0, voted: false }],
    ...(open ? { open: true } : {}),
  });
  expect(voteSummary(view(true), now)).toContain('ใครก็เพิ่มตัวเลือกได้');
  expect(voteSummary(view(false), now)).not.toContain('ใครก็เพิ่มตัวเลือกได้');
});
