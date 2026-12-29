import * as v from 'valibot';
import { expect, it } from 'vitest';
import { listFor, MEET_OPS, MEET_PLAN_ITEMS, MEET_WHY, MeetPlanSchema } from '../src/meet-plan';
import type { TkStage } from '../src/tasks';

const ok = (x: unknown) => v.safeParse(MeetPlanSchema, x).success;
const at = { room: 'meet', sid: 7 };

it('accepts what the page sends about a room, a plan and its lines', () => {
  for (const request of [
    { action: 'info', room: 'meet' },
    { action: 'info', room: 'rm12', who: 'u_1' },
    { action: 'link', ...at, board: 3, mode: 'auto' },
    { action: 'unlink', ...at },
    { action: 'run', ...at },
    { action: 'get', plan: 1 },
    { action: 'undo', plan: 1 },
    { action: 'undo', plan: 1, n: 4 },
    {
      action: 'apply',
      plan: 1,
      items: [
        { n: 1, on: true },
        { n: 2, on: true, title: ' ทำป้าย ', text: 'ก', who: ['a', 'b'], due: '2026-12-31', stage: 'doing', card: 9 },
        { n: 3, on: false, who: [], due: '', stage: '' },
      ],
    },
  ])
    expect(ok(request), JSON.stringify(request)).toBe(true);
  const { output } = v.safeParse(MeetPlanSchema, {
    action: 'apply',
    plan: 1,
    items: [{ n: 1, on: true, title: ' ทำป้าย ' }],
  });
  expect(output).toEqual({ action: 'apply', plan: 1, items: [{ n: 1, on: true, title: 'ทำป้าย' }] });
});

it('refuses other rooms, wrong numbers, control characters and anything extra', () => {
  const apply = (item: unknown) => ({ action: 'apply', plan: 1, items: [item] });
  for (const request of [
    {},
    { action: 'drop', room: 'meet' },
    { action: 'info', room: 'under' },
    { action: 'info', room: 'rm0' },
    { action: 'info', room: 'meet', uid: 'x' },
    { action: 'link', ...at, board: 3, mode: 'always' },
    { action: 'link', ...at, board: 0, mode: 'ask' },
    { action: 'run', room: 'meet' },
    { action: 'run', room: 'meet', sid: 70_000 },
    { action: 'get', plan: 1.5 },
    { action: 'undo', plan: 1, n: MEET_PLAN_ITEMS + 1 },
    { action: 'apply', plan: 1, items: [] },
    { action: 'apply', plan: 1, items: Array.from({ length: MEET_PLAN_ITEMS + 1 }, () => ({ n: 1, on: true })) },
    apply({ n: 0, on: true }),
    apply({ n: 1 }),
    apply({ n: 1, on: true, title: '  ' }),
    apply({ n: 1, on: true, title: 'ก'.repeat(201) }),
    apply({ n: 1, on: true, text: 'หนึ่ง\nสอง' }),
    apply({ n: 1, on: true, due: '31/12/2026' }),
    apply({ n: 1, on: true, due: '2027-02-30' }),
    apply({ n: 1, on: true, who: Array.from({ length: 9 }, () => 'a') }),
    apply({ n: 1, on: true, stage: 'later' }),
    apply({ n: 1, on: true, op: 'done' }),
  ])
    expect(ok(request), JSON.stringify(request)).toBe(false);
});

it('names every kind of change and every reason once', () => {
  expect(new Set(MEET_OPS).size).toBe(MEET_OPS.length);
  expect(new Set(MEET_WHY).size).toBe(MEET_WHY.length);
});

it('finds the column a purpose means, or the nearest one there is', () => {
  const at = (stage: TkStage, ...stages: TkStage[]) =>
    listFor(
      stages.map((s) => ({ stage: s })),
      stage,
    )?.stage;
  const stages = ['backlog', 'todo', 'doing', 'review', 'done'] as const;
  for (const stage of stages) expect(at(stage, ...stages)).toBe(stage);
  // no column for checking: the card stays where work is done
  expect(at('review', 'todo', 'doing', 'done')).toBe('doing');
  // nowhere to move to
  expect(at('doing', 'todo', 'done')).toBeUndefined();
  expect(at('todo')).toBeUndefined();
  // new work never starts in the last column when there is another
  expect(at('todo', '', 'done')).toBe('');
  expect(at('todo', 'done', 'backlog', 'doing')).toBe('backlog');
  expect(at('', 'done', 'doing')).toBe('doing');
  expect(at('todo', 'done')).toBe('done');
});
