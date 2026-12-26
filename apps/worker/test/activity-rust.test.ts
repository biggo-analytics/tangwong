import { initialOffice, initialSocial, prepareSocialViews, viewOffice, viewSocial } from '@tangwong/protocol';
import { expect, it, vi } from 'vitest';
import { activities, activityVotes } from '../scripts/activity-fixtures';
import { recipients } from '../scripts/projection-fixtures';
import { officeFrames, voteIndex } from '../src/activity-rust';
import { bytes, wasm } from '../src/wasm';

it('uses one order, keeps authors private and retains offline likes and duplicate tab flags', () => {
  const peers = recipients(50);
  peers[49] = peers[0]!;
  const index = voteIndex(peers);
  const state = initialSocial();
  const [ask, signup] = activityVotes();
  state.votes = [ask, signup];
  const buildIndex = vi.fn(index);
  const project = prepareSocialViews(state, 2, undefined, undefined, buildIndex);
  expect(
    bytes()
      .slice(0, 60 * 50)
      .every((n) => n === 0),
  ).toBe(true);
  expect(index(ask)?.flags('p0')).toBeDefined();
  expect(index(signup)?.flags('offline')).toBeUndefined();
  // Reusing the same memory area must not affect a plan that already returned.
  officeFrames(activities(), 33, 11)('rm1');
  for (const uid of ['p0', 'p19', 'p48', 'p50', 'p111', 'visitor']) {
    const result = project(uid);
    expect(result).toEqual(viewSocial(state, uid, 2));
    expect(JSON.stringify(result.votes)).not.toContain('"uid"');
  }
  expect(buildIndex).toHaveBeenCalledTimes(2);
});

it('uses the reference outside the bounded lists or for unsupported legacy IDs', () => {
  for (const n of [7, 8, 11, 12, 50, 51]) {
    const index = voteIndex(recipients(n));
    for (const size of [7, 8, 31, 32, 60, 61, 128, 129]) {
      const [ask, signup] = activityVotes(size, size);
      expect(!!index(ask)).toBe(n >= 8 && n <= 50 && size >= 8 && size <= 60);
      expect(!!index(signup)).toBe(n >= 12 && n <= 50 && size >= 32 && size <= 128);
    }
  }
  const index = voteIndex(recipients(20));
  const [ask, signup] = activityVotes();
  signup.entries[1]!.uid = signup.entries[0]!.uid;
  expect(index(signup)).toBeUndefined();
  ask.questions[4]!.id = Number.NaN;
  expect(index(ask)).toBeUndefined();
  ask.questions[4]!.id = 2;
  ask.questions[4]!.likes = Array(65536).fill('p1');
  expect(index(ask)).toBeUndefined();
  expect(wasm.activity_votes(1, 2, 1, 0)).toBe(-1);
});

it('shares office frames only where the exact set of visible questions is the same', () => {
  for (const state of [initialOffice(), activities(), activities(61)]) {
    state.timer = { id: 1, uid: 'p0', name: 'host', start: 1, work: 15, rest: 5, rounds: 2, participants: [] };
    for (const now of [99, 100, 101, 102, 103, 150, 1e8])
      for (const n of [1, 50]) {
        const frame = officeFrames(state, now, n);
        for (const zone of ['rm1', 'meet', 'rm2', 'rm3', '', 'rm0', 'rm1']) {
          expect(JSON.parse(frame(zone))).toEqual({ v: 1, t: 'office.view', view: viewOffice(state, 'p0', now, zone) });
        }
      }
  }
  expect(wasm.activity_active(165, 1)).toBe(-1);
});

it('serializes once per active stage and once for everyone else across 50 peers', () => {
  const frame = officeFrames(activities(), 101, 50);
  const stringify = vi.spyOn(JSON, 'stringify');
  try {
    // Only rm2 and rm3 still have active stages. Other zones share the public frame.
    for (let i = 0; i < 50; i++) frame(`rm${i % 6}`);
    expect(stringify).toHaveBeenCalledTimes(3);
  } finally {
    stringify.mockRestore();
  }
});
