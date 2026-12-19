import * as v from 'valibot';
import { expect, it } from 'vitest';
import {
  type AutomationAction,
  AutomationActionSchema,
  type AutomationState,
  applyAutomation,
  automationText,
  eraseAutomation,
  initialAutomation,
  restrictAutomation,
  validAutomationRoute,
} from '../src/team-automation';

const ctx = {
  uid: 'creator',
  admin: true,
  members: ['creator', 'approver'],
  enabled: ['automation', 'github', 'trello', 'slack'],
  now: 123,
};
const source = 'demo/project';
const board = 'a'.repeat(24);
const channel = 'C00000001';
const add = { kind: 'add', event: 'checksFailed', source } as const;
const authorize = { kind: 'authorize', id: 1, event: add.event, source, channel, confirm: true } as const;
const destinations = { github: source, trello: board, slack: channel };
const run = { id: 2, rule: 1, at: 100, refs: ['23'], count: 2, status: 'draft' } as const;
function apply(state: AutomationState, action: AutomationAction, uid = ctx.uid) {
  const next = applyAutomation(state, v.parse(AutomationActionSchema, action), { ...ctx, uid });
  if (typeof next === 'string') throw new Error(next);
  return next;
}
const draft = apply(initialAutomation(), add);
const approved = apply({ ...draft, next: 3, history: [{ ...run, refs: [...run.refs] }] }, authorize, 'approver');

it('requires a separate explicit approval with an exact binding and denies extra fields or arbitrary URLs', () => {
  expect(draft.rules[0]?.slack).toBeUndefined();
  expect(approved.rules[0]?.slack).toEqual({ by: 'approver', channel });
  for (const invalid of [
    { ...add, channel },
    { ...add, source: 'https://example.test' },
    { ...add, list: 'other' },
    { ...authorize, confirm: false },
    { ...authorize, confirm: undefined },
    { ...authorize, channel: 'any' },
    { ...authorize, url: 'https://example.test' },
    { kind: 'remove', id: 0 },
    { kind: 'send', id: 1 },
  ])
    expect(v.safeParse(AutomationActionSchema, invalid).success).toBe(false);
  expect(validAutomationRoute(add, destinations)).toBe(true);
  expect(validAutomationRoute(authorize, destinations)).toBe(true);
  expect(validAutomationRoute({ ...add, source: 'else/repo' }, destinations)).toBe(false);
  expect(validAutomationRoute({ ...authorize, channel: 'C00000002' }, destinations)).toBe(false);
  expect(validAutomationRoute({ kind: 'draft', id: 1 }, {})).toBe(true);
  expect(automationText(draft.rules[0]!, approved.history[0]!)).toBe('GitHub · CI ของ PR ไม่ผ่าน · 2 รายการ · #23 …');
});

it('checks administration and enabled features, forbids misbound authors and rejects missing or edited rules', () => {
  for (const overrides of [
    { admin: false },
    { members: [] },
    { enabled: [] },
    { enabled: ['automation'] },
    { enabled: ['automation', 'github'] },
  ]) {
    expect(applyAutomation(draft, authorize, { ...ctx, ...overrides })).toBeTypeOf('string');
  }
  for (const change of [
    add,
    { ...add, source: board },
    { ...add, list: board },
    { ...authorize, id: 2 },
    { ...authorize, event: 'prMerged' },
    { ...authorize, source: 'else/repo' },
    { ...authorize, list: board },
  ] as const)
    expect(applyAutomation(draft, change, ctx)).toBeTypeOf('string');
});

it('bounds and disambiguates list-specific rules, keeping rule IDs unique after deletion', () => {
  const action = { kind: 'add', event: 'cardMoved', source: board } as const;
  let state = apply(initialAutomation(), { ...action, list: board });
  expect(applyAutomation(state, action, ctx)).toBeTypeOf('string');
  expect(applyAutomation(state, { ...action, list: board }, ctx)).toBeTypeOf('string');
  expect(automationText(state.rules[0]!, { count: 1, refs: ['ABCD1234'] })).toContain(' · ABCD1234');
  for (let i = 0; i < 11; i++) state = apply(state, { ...action, list: String(i).padStart(24, '0') });
  expect(applyAutomation(state, add, ctx)).toContain('12');
  expect(apply(apply(state, { kind: 'remove', id: 1 }), add).rules.at(-1)?.id).toBe(13);
});

it('revokes authorizations on opt-out, feature shutdown or loss of the approver and removes dependent history', () => {
  expect(apply(approved, { kind: 'draft', id: 1 }).rules).toEqual(draft.rules);
  expect(apply(approved, { kind: 'dismiss', id: 2 }).history).toEqual([]);
  expect(apply(approved, { kind: 'remove', id: 1 })).toEqual({ ...initialAutomation(), next: 3 });
  for (const enabled of [
    ['automation', 'github'],
    ['slack', 'github'],
  ])
    expect(restrictAutomation(approved, enabled).rules).toEqual(draft.rules);
  expect(restrictAutomation(approved, ctx.enabled)).toEqual(approved);
  expect(restrictAutomation(approved, ['automation']).history).toEqual([]);
  expect(eraseAutomation(approved, 'creator').history).toEqual([]);
  expect(eraseAutomation(approved, 'approver').rules).toEqual(draft.rules);
  expect(eraseAutomation(approved, 'unrelated')).toEqual(approved);
});
