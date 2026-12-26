import {
  applyOffice,
  initialOffice,
  initialSocial,
  type OfficeAction,
  planBooking,
  prepareSocialViews,
  viewSocial,
} from '@tangwong/protocol';
import { expect, it, vi } from 'vitest';
import { booking, house, minute, now } from '../scripts/meeting-fixtures';
import { ballots } from '../scripts/phase2-fixtures';
import { workerBooking } from '../src/office-rust';
import { voteCounts } from '../src/selection-rust';
import { wasm } from '../src/wasm';

it('matches office insertion, touching boundaries, mixed rooms and conflict priority on unsorted snapshots', () => {
  for (const n of [0, 1, 12, 32, 59, 60, 61]) {
    const bookings = Array.from({ length: n }, (_, i) => booking(i, i % 3 === 0 ? 'rm1' : 'meet'));
    for (const rows of [bookings, [...bookings].reverse(), bookings.map((b) => ({ ...b, uid: house.uid }))]) {
      for (const i of [0, 1, 9, n]) {
        const request = { ...booking(i), uid: house.uid };
        for (const shift of [-1, 0, 1]) {
          const candidate = { ...request, start: request.start + shift, end: request.end + shift };
          expect(workerBooking(rows, candidate)).toEqual(planBooking(rows, candidate));
        }
      }
    }
  }
  expect(wasm.office_plan(61, 1, 2)).toBe(-3);
});

it('inserts after existing equal starts in a full-size result even when the old rows are unsorted', () => {
  const slots = Array.from({ length: 59 }, (_, i) => {
    const { start, end } = booking(i % 3);
    return { ...booking(i, 'rm1'), start, end };
  });
  const request = { ...booking(1, 'meet'), id: 60, uid: house.uid };
  const result = workerBooking(slots, request);
  expect(result).toEqual(planBooking(slots, request));
  expect(Array.isArray(result) && result[40]).toBe(request);
});

it('keeps expired and removed rooms out of new reservations and preserves validation messages', () => {
  const state = { ...initialOffice(), bookings: [booking(-1), booking(1, 'rm9'), booking(2)] };
  for (const zone of ['meet', 'rm9', 'rm1'])
    for (const offset of [-1, 0, 1, 2, 3]) {
      const start = now + offset * 30 * minute;
      const action: OfficeAction = { kind: 'book', zone, title: 'plan', start, end: start + 30 * minute };
      expect(applyOffice(state, action, house, workerBooking)).toEqual(applyOffice(state, action, house));
    }
});

it('tallies a choice once across 50 recipients and preserves named picks, ties, closed and private data', () => {
  const poll = ballots(128),
    small = ballots(5, 2);
  const named = { ...poll, id: 2, named: true };
  const base = { uid: 'owner', name: 'group', id: 8, title: 'Sign up', at: 1, closeAt: 10 };
  const s = initialSocial();
  s.capsules = [{ id: 1, uid: 'owner', to: 'u1', name: 'group', at: 1, opens: 2, opened: true, note: 'private' }];
  s.votes = [
    poll,
    named,
    { ...small, id: 3 },
    { ...base, type: 'signup', entries: [{ uid: 'u1', name: 'one', note: '', at: 1 }] },
    { ...base, type: 'ask', id: 9, next: 2, questions: [{ id: 1, uid: 'u2', text: 'question', at: 1, likes: ['u3'] }] },
  ];
  const tally = vi.fn(voteCounts);
  const project = prepareSocialViews(s, 3, tally);
  for (const uid of ['owner', 'visitor', ...Array.from({ length: 50 }, (_, i) => `u${i}`)]) {
    const view = project(uid);
    expect(view).toEqual(viewSocial(s, uid, 3));
    expect(JSON.stringify(view.votes![0])).not.toContain('"who"');
    if (uid !== 'u1' && uid !== 'owner') expect(view.capsules).toEqual([]);
  }
  expect(tally).toHaveBeenCalledTimes(2);
  expect(tally.mock.calls.map(([x]) => x.id)).toEqual([1, 3]);
  const next = prepareSocialViews({ ...s, votes: [{ ...poll, ballots: [] }] }, 3, tally);
  expect(next('u0').votes![0]).toMatchObject({ voters: 0, winners: [] });
  expect(project('u0').votes![0]).toMatchObject({ voters: 128 });
  expect(prepareSocialViews({ ...s, votes: undefined }, 20)('owner')).toEqual(
    viewSocial({ ...s, votes: undefined }, 'owner', 20),
  );
});
