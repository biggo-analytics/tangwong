import * as v from 'valibot';
import { expect, it } from 'vitest';
import { type ProviderAction, ProviderActionSchema, providerOf, type TeamProvider } from '../src/team-provider';

const card = 'a'.repeat(24);
const list = 'b'.repeat(24);
const item = 'c'.repeat(24);

it('associates every supported operation with its fixed provider and rejects extra destination fields', () => {
  const cases: [ProviderAction, TeamProvider][] = [
    [{ op: 'githubSync' }, 'github'],
    [{ op: 'githubCreate', title: 'งาน', body: '' }, 'github'],
    [{ op: 'trelloSync' }, 'trello'],
    [{ op: 'trelloCreate', title: 'งาน', list, due: '2028-02-29' }, 'trello'],
    [{ op: 'trelloMove', card, list }, 'trello'],
    [{ op: 'trelloCheck', card, item, done: true }, 'trello'],
    [{ op: 'trelloEdit', card, title: 'ใหม่', desc: '', list, due: null }, 'trello'],
    [{ op: 'trelloArchive', card }, 'trello'],
    [{ op: 'githubCommit', sha: 'a'.repeat(40) }, 'github'],
    [{ op: 'slackSend', text: 'สรุป' }, 'slack'],
    [{ op: 'lineAlert', text: 'แจ้งเหตุ' }, 'line'],
  ];
  for (const [action, provider] of cases) {
    expect(providerOf(v.parse(ProviderActionSchema, action))).toBe(provider);
    expect(v.is(ProviderActionSchema, { ...action, destination: 'untrusted' })).toBe(false);
  }
});

it('checks real calendar dates, IDs and publication limits', () => {
  const create = { op: 'trelloCreate', title: 'งาน', list };
  expect(v.parse(ProviderActionSchema, { ...create, title: ' งาน ' })).toEqual(create);
  for (const bad of [
    { ...create, due: '2026-02-29' },
    { ...create, due: '2026-04-31' },
    { ...create, list: '../../' },
    { ...create, title: 'งาน\nอื่น' },
    { ...create, title: 'ก'.repeat(141) },
    { op: 'trelloCheck', card, item, done: 'false' },
    { op: 'trelloEdit', card, title: '' },
    { op: 'trelloEdit', card, desc: 'x'.repeat(2001) },
    { op: 'trelloEdit', card, due: '2026-02-30' },
    { op: 'trelloArchive', card: '../x' },
    { op: 'githubCommit', sha: 'abc' },
    { op: 'githubCreate', title: 'งาน', body: 'x'.repeat(2001) },
    { op: 'slackSend', text: '  ' },
    { op: 'lineAlert', text: 'x'.repeat(2501) },
  ])
    expect(v.safeParse(ProviderActionSchema, bad).success).toBe(false);
});
