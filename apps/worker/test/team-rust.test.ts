import type { AutomationRule, ProviderData } from '@tangwong/protocol/team';
import { expect, it } from 'vitest';
import { matchingRefs } from '../src/team-automation';
import { commonSlots, freeSlots } from '../src/team-availability';

const halfHour = 30 * 60_000;
const day = 86_400_000;
const monday = Date.parse('2026-12-21T09:00:00+07:00');
const span = (from: number, to: number) => ({ start: new Date(from).toISOString(), end: new Date(to).toISOString() });

it('matches weekday filtering and half-open exclusions across multiple busy chunks', () => {
  for (let weekday = 0; weekday < 7; weekday++) {
    const start = monday + weekday * day;
    const now = start + (weekday - 1) * halfHour;
    const busy = [
      span(start + 4 * halfHour, start + 5 * halfHour),
      ...Array.from({ length: 1024 }, () => span(start - day, start)),
      span(start + 2 * day - 1, start + 2 * day + 1),
      span(start + 3 * day + 15 * halfHour, start + 4 * day + halfHour),
      span(start + 6 * day, start + 7 * day),
    ];
    const ranges = busy.map((r) => [Date.parse(r.start), Date.parse(r.end)] as const);
    const expected: number[] = [];
    for (let date = start; date < start + 7 * day; date += day) {
      if ([0, 6].includes(new Date(date).getUTCDay())) continue;
      for (let t = date; t < date + 16 * halfHour; t += halfHour) {
        if (t > now && !ranges.some(([from, to]) => from < t + halfHour && t < to)) expected.push(t);
      }
    }
    expect(freeSlots(start, now, busy)).toEqual(expected);
    expect(freeSlots(start, now, [...busy, span(start, start)])).toBeNull();
  }
  expect(freeSlots(monday, monday, [{ start: 'bad', end: 'bad' }])).toBeNull();
  expect(freeSlots(monday, monday - 1, [])).toHaveLength(80);
  expect(freeSlots(monday, monday, [])).toHaveLength(79);
});

it('intersects all rows and columns before applying the display cap, preserving first-seen order', () => {
  const slots = Array.from({ length: 33000 }, (_, i) => monday + (33000 - i) * halfHour);
  const first = new Set([...slots, monday, monday - 1]);
  const tail = new Set(slots.slice(-20).reverse());
  const calls = [
    [],
    [first],
    [new Set<number>(), first],
    [first, first, tail],
    [first, tail, new Set<number>()],
    [first, new Set([monday - 1, monday, monday + halfHour])],
    [...Array<Set<number>>(1000).fill(new Set(slots.slice(-80))), tail],
  ];
  for (const sets of calls) {
    const expected =
      sets.length < 2 ? [] : [...sets[0]!].filter((t) => t > monday && sets.every((s) => s.has(t))).slice(0, 12);
    expect(commonSlots(sets, monday)).toEqual(expected);
  }
});

it('preserves approval, merge and CI transition rules for missing and repeated pull requests', () => {
  const repo = 'sample/project';
  const github = (exists: boolean, approved: boolean, merged: boolean, checks: string, sha: string): ProviderData => ({
    github: {
      repo,
      deployments: [],
      issues: [],
      limited: false,
      pulls: exists
        ? [
            {
              number: 6,
              title: '',
              author: '',
              state: '',
              url: '',
              sha,
              checks,
              review: approved ? 'อนุมัติแล้ว' : 'รอรีวิว',
              mergedAt: merged ? '2026-12-21' : undefined,
            },
          ]
        : [],
    },
  });
  const rule = (event: AutomationRule['event']): AutomationRule => ({ event, source: repo, id: 1, by: 'test' });
  for (let mask = 0; mask < 256; mask++) {
    const flag = (index: number) => !!(mask & (1 << index));
    const before = github(flag(0), flag(1), flag(2), flag(3) ? 'ไม่ผ่าน' : 'สำเร็จ', 'a');
    const after = github(true, flag(4), flag(5), flag(6) ? 'เกิดข้อผิดพลาด' : 'รอผล', flag(7) ? 'b' : 'a');
    expect(matchingRefs(rule('prApproved'), before, after)).toEqual(flag(0) && !flag(1) && flag(4) ? ['6'] : []);
    expect(matchingRefs(rule('prMerged'), before, after)).toEqual(flag(0) && !flag(2) && flag(5) ? ['6'] : []);
    expect(matchingRefs(rule('checksFailed'), before, after)).toEqual(
      flag(0) && flag(6) && (!flag(3) || flag(7)) ? ['6'] : [],
    );
  }
});
