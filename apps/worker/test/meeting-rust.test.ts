import {
  dayKey,
  type MeetAction,
  type MeetState,
  meetApply,
  meetInitial,
  meetingCalculations,
  meetRestore,
  meetView,
  STALE_STANDUP_MS,
} from '@tangwong/meeting';
import { expect, it } from 'vitest';
import { meeting, member, now, referenceMembers, roomPeers, roster } from '../scripts/meeting-fixtures';
import { meetingMembers, workerMeeting } from '../src/meeting-rust';
import { wasm } from '../src/wasm';

function step(s: MeetState, a: MeetAction, at = now) {
  function run(calc?: typeof workerMeeting) {
    const draws: number[] = [];
    const ctx = {
      now: at,
      inRoom: true,
      staff: false,
      rng: {
        int(n: number) {
          draws.push(n);
          return (draws.length * 7) % n;
        },
      },
    };
    return { result: meetApply(s, a, ctx, calc), draws };
  }
  const actual = run(workerMeeting);
  expect(actual).toEqual(run());
  if (!actual.result.ok) throw Error(actual.result.code);
  return actual.result.state;
}

it('retains the first tab, priorities and every shuffle draw, even with missing members', () => {
  for (const n of [0, 1, 8, 10, 20, 30, 50, 255]) {
    const start = roster(n);
    start.present.push({ uid: 'u0', name: 'second tab' });
    for (const shuffle of [false, true]) {
      for (const first of [undefined, ['missing', 'u2', 'u2', 'u0'], start.first]) {
        step(meetInitial(), { ...start, first, shuffle });
      }
    }
  }
  expect(wasm.meeting_order(256, 0)).toBe(-1);
});

it('matches the current view and chronological blocker summary including ties and a Bangkok day boundary', () => {
  for (const n of [1, 10, 30, 50, 300]) {
    const s = meeting(n);
    // First exercise the regular newest-day-first Rust selection, then a
    // restored snapshot with older days preceding the newest day.
    expect(meetView(s, now, workerMeeting)).toEqual(meetView(s, now));
    s.updates.reverse();
    s.updates.push(
      { ...s.updates.at(-1)!, today: 'same time' },
      { ...member(301), day: dayKey(now - 1), at: now - 1, today: 'last minute', yesterday: '', blockers: 'x' },
    );
    for (const at of [now - 1, now, now + 86400000, now + 86400000 * 90])
      expect(meetView(s, at, workerMeeting)).toEqual(meetView(s, at));
    for (const day of [dayKey(now), dayKey(now - 1)]) {
      expect(workerMeeting.blockers(s.updates, day)).toEqual(meetingCalculations.blockers(s.updates, day));
    }
  }
  expect(wasm.meeting_updates(4097, 0, 0)).toBe(-1);
});

it('rounds turn times at half seconds and retains skipped, rejoined, final and stale turns after restore', () => {
  const by = member(0);
  for (const ms of [-1001, 0, 499, 500, 1499, 1500, 3_600_123]) {
    expect(workerMeeting.elapsed(ms)).toBe(meetingCalculations.elapsed(ms));
  }
  let s = step(meeting(30), { ...roster(2), first: [by.uid] });
  s = step(s, { t: 'skip', by }, now + 3000);
  s = step(s, { t: 'join', by }, now + 3100);
  s = step(meetRestore(JSON.parse(JSON.stringify(s))), { t: 'next', by }, now + 4500);
  const ended = step(s, { t: 'next', by }, now + 8000);
  expect(ended.history[0]!.turns.map((t) => t.secs)).toEqual([0, 2, 4]);
  expect(step(s, { t: 'end', by }, now + 8000).history).toEqual(ended.history);
  expect(step(s, roster(3), now + STALE_STANDUP_MS).history).toHaveLength(1);
});

it('handles oversized and out-of-order retained updates and keeps stable ordering across days', () => {
  const copy = meeting(50, 1).updates;
  copy[2]!.day = 'x';
  expect(workerMeeting.latest(copy, '2026-01-01')).toEqual(meetingCalculations.latest(copy, '2026-01-01'));
  const rows = meeting(4, 3).updates;
  rows.push(
    { ...rows[rows.length - 1]!, at: now + 5 },
    { ...rows[0]!, today: 'last edit', at: now + 4 },
    { ...rows[1]!, at: now + 4 },
  );
  for (const data of [rows, rows.slice(0, -2), rows.slice(-2)]) {
    const since = dayKey(now - 2 * 86400000);
    expect(workerMeeting.latest(data, since)).toEqual(meetingCalculations.latest(data, since));
  }
  const many = meeting(4096, 1).updates;
  for (const updates of [many, [...many, many[0]!]]) {
    expect(workerMeeting.latest(updates, dayKey(now))).toEqual(meetingCalculations.latest(updates, dayKey(now)));
  }
});

it('keeps only the earliest active tab per member in the requested room', () => {
  for (const n of [0, 1, 8, 50, 255, 330]) {
    const peers = roomPeers(n);
    expect(meetingMembers(peers, 'meet')).toEqual(referenceMembers(peers));
    expect(meetingMembers(peers, 'missing')).toEqual([]);
  }
  const tabs = roomPeers(4);
  tabs[1]!.p.sid = 65535;
  tabs.push({ p: { ...tabs[1]!.p, name: 'duplicate' } });
  expect(meetingMembers(tabs, 'meet')).toEqual(referenceMembers(tabs));
  tabs[1]!.p.sid++;
  expect(meetingMembers(tabs, 'meet')).toEqual(referenceMembers(tabs));
  expect(wasm.meeting_members(256)).toBe(-1);
});
