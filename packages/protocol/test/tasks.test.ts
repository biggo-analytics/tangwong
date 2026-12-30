import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { SpaceClientSchema, TK_COMMENT_MAX, TK_MAX_FIELDS, TK_MAX_OPTIONS, TK_TITLE_MAX } from '../src';

const ok = (m: Record<string, unknown>) => v.safeParse(SpaceClientSchema, { v: 1, ...m }).success;

describe('task board messages (ADR 0038)', () => {
  it('accepts legacy boards and bounds initial columns to the picker size with the normal name rules', () => {
    const add = { t: 'tk.board.add', name: 'งาน' };
    expect(ok(add)).toBe(true);
    expect(ok({ ...add, initialLists: ['ก', 'ข', 'ค', 'ง'] })).toBe(true);
    for (const initialLists of [[' '], ['ก'.repeat(101)], Array(5).fill('ก'), [1]])
      expect(ok({ ...add, initialLists })).toBe(false);
  });

  it('accepts well-formed messages of every family', () => {
    const good: Record<string, unknown>[] = [
      { t: 'tk.boards' },
      { t: 'tk.open', board: 1 },
      { t: 'tk.card.open', id: 3 },
      { t: 'tk.board.add', name: 'งาน', vis: 'house', members: ['u1'] },
      { t: 'tk.board.member', board: 1, uid: 'u2', role: 'none' },
      { t: 'tk.list.add', board: 1, name: 'รอทำ', after: null },
      { t: 'tk.card.add', list: 1, title: 'การ์ด', after: 4, from: 9 },
      {
        t: 'tk.card.edit',
        id: 1,
        due: '2030-05-01',
        dueTime: '09:30',
        who: ['u1'],
        lbs: [2],
        cover: null,
        att: ['abcdefgh12'],
      },
      { t: 'tk.card.move', id: 1, list: 2, after: null },
      { t: 'tk.card.mirror', id: 1, list: 2 },
      { t: 'tk.card.mirror', id: 1, list: 2, after: 4 },
      { t: 'tk.item.edit', id: 1, who: null, due: null, done: true },
      { t: 'tk.com.add', card: 1, text: 'ความเห็น <@u2>' },
      { t: 'tk.field.add', board: 1, name: 'ระดับ', type: 'drop', opts: ['ต่ำ', 'สูง'] },
      { t: 'tk.val.set', card: 1, field: 2, value: 5 },
      { t: 'tk.val.set', card: 1, field: 2, value: null },
      { t: 'tk.notify', kind: 'due', on: false },
      { t: 'tk.search', q: 'บั๊ก' },
      { t: 'tk.search' },
      {
        t: 'tk.search',
        f: { who: ['u1'], has: ['due'], is: ['overdue'], from: '2030-01-01', not: { label: [2] } },
        sort: 'due',
        dir: -1,
        limit: 20,
      },
      { t: 'tk.search', f: { listName: ['กำลังทำ'], labelName: ['ด่วน'], not: { listName: ['เสร็จ'] } } },
      { t: 'tk.card.add', list: 1, title: 'x', who: ['u1'], due: '2030-01-02', dueTime: '10:00' },
      { t: 'tk.items.mine' },
      { t: 'tk.list.copy', id: 1 },
      { t: 'tk.list.copy', id: 1, name: 'x', after: null },
      { t: 'tk.list.sort', id: 1, by: 'due', dir: -1 },
      { t: 'tk.list.clear', id: 1 },
      { t: 'tk.list.clear', id: 1, to: 2 },
      { t: 'tk.item.add', check: 1, text: 'x', more: ['y', 'z'] },
      { t: 'tk.board.add', name: 'x', ref: 'abc' },
      { t: 'tk.board.copy', from: 1, name: 'x', ref: 'abc' },
      { t: 'tk.com.react', id: 1, emoji: '👍' },
    ];
    for (const m of good) expect(ok(m), JSON.stringify(m)).toBe(true);
  });

  it('refuses what would break a limit or a shape', () => {
    const bad: Record<string, unknown>[] = [
      { t: 'tk.open', board: 0 },
      { t: 'tk.open', board: 1.5 },
      { t: 'tk.board.add', name: '' },
      { t: 'tk.board.add', name: 'x', vis: 'public' },
      { t: 'tk.board.member', board: 1, uid: 'u', role: 'owner' },
      { t: 'tk.card.add', list: 1, title: 'x'.repeat(TK_TITLE_MAX + 1) },
      { t: 'tk.card.edit', id: 1, due: '1/2/2030' },
      { t: 'tk.card.edit', id: 1, dueTime: '25:00' },
      { t: 'tk.card.edit', id: 1, att: ['has space'] },
      { t: 'tk.card.edit', id: 1, att: Array.from({ length: 21 }, (_, i) => `attach-id-${i}`) },
      { t: 'tk.com.add', card: 1, text: 'ก'.repeat(TK_COMMENT_MAX + 1) },
      { t: 'tk.com.add', card: 1, text: '   ' },
      { t: 'tk.field.add', board: 1, name: 'x', type: 'color' },
      {
        t: 'tk.field.add',
        board: 1,
        name: 'x',
        type: 'drop',
        opts: Array.from({ length: TK_MAX_OPTIONS + 1 }, (_, i) => `o${i}`),
      },
      { t: 'tk.val.set', card: 1, field: 1, value: { a: 1 } },
      { t: 'tk.notify', kind: 'other', on: true },
      { t: 'tk.search', q: '' },
      { t: 'tk.search', f: { has: ['nothing'] } },
      { t: 'tk.search', f: { listName: [''] } },
      { t: 'tk.search', f: { labelName: ['a', 'b', 'c', 'd', 'e', 'f'] } },
      { t: 'tk.search', limit: 101 },
      { t: 'tk.search', sort: 'random' },
      { t: 'tk.card.add', list: 1, title: 'x', due: 'soon' },
      { t: 'tk.list.sort', id: 1, by: 'color' },
      { t: 'tk.list.sort', id: 1, by: 'title', dir: 0 },
      { t: 'tk.list.clear', id: 1, to: 0 },
      { t: 'tk.item.add', check: 1, text: 'x', more: ['y', ''] },
      { t: 'tk.item.add', check: 1, text: 'x', more: Array.from({ length: 100 }, () => 'y') },
      { t: 'tk.board.add', name: 'x', ref: 'r'.repeat(41) },
      { t: 'tk.com.react', id: 1, emoji: '__proto__' },
      { t: 'tk.com.react', id: 1, emoji: 'toString' },
    ];
    for (const m of bad) expect(ok(m), JSON.stringify(m)).toBe(false);
    expect(TK_MAX_FIELDS).toBe(50);
  });

  it('takes only days that exist', () => {
    for (const due of ['', '2030-01-31', '2028-02-29', '2030-12-01'])
      expect(ok({ t: 'tk.card.edit', id: 1, due }), due).toBe(true);
    for (const due of ['2030-13-01', '2030-00-10', '2030-02-30', '2030-02-29', '2030-04-31', '2030-01-00', '30-01-01'])
      expect(ok({ t: 'tk.card.edit', id: 1, due }), due).toBe(false);
    expect(ok({ t: 'tk.sprint.add', board: 1, start: '2030-02-01', end: '2030-02-31' })).toBe(false);
  });

  it('keeps old message types working beside the new ones', () => {
    expect(ok({ t: 'ch.add', name: 'ห้อง', members: [] })).toBe(true);
  });

  it('accepts the messages of ADR 0050, and refuses what they must not carry', () => {
    const rule = { t: 'tk.rule.add', board: 1, name: 'เสร็จแล้วย้าย', trig: { on: 'done' } };
    const acts = [{ do: 'move', list: 2 }];
    for (const m of [
      { t: 'tk.board.add', name: 'x', kit: 'agile', project: 2 },
      { t: 'tk.board.edit', board: 1, desc: 'บรรทัด 1\nบรรทัด 2', project: null, agile: true },
      { t: 'tk.board.close', board: 1, on: true },
      { t: 'tk.board.star', board: 1, on: false },
      { t: 'tk.activity', board: 1, before: 40 },
      { t: 'tk.project.add', name: 'เปิดตัว', start: '2030-01-01', due: '2030-02-01', ref: 'a' },
      { t: 'tk.project.edit', id: 1, closed: true, due: '' },
      { t: 'tk.project.del', id: 1 },
      { t: 'tk.sprint.add', board: 1, goal: '' },
      { t: 'tk.sprint.edit', id: 1, start: '2030-01-01', end: '2030-01-14' },
      { t: 'tk.sprint.start', id: 1, cards: [1, 2] },
      { t: 'tk.sprint.end', id: 1, rest: 'next', archive: true },
      { t: 'tk.sprint.del', id: 1 },
      { ...rule, acts },
      { ...rule, acts, trig: { on: 'time', time: '09:00', wd: [1, 5] } },
      { ...rule, acts, trig: { on: 'due', mins: 60 } },
      { t: 'tk.rule.edit', id: 1, off: true },
      { t: 'tk.rule.del', id: 1 },
      { t: 'tk.rule.run', id: 1, card: 3 },
      { t: 'tk.list.edit', id: 1, name: 'เปลี่ยนชื่อ' },
      { t: 'tk.list.edit', id: 1, color: '#2c9d6a', lim: 5, stage: 'doing' },
      { t: 'tk.list.watch', id: 1, on: true },
      { t: 'tk.list.send', id: 1, board: 2 },
      { t: 'tk.card.add', list: 1, title: 'ก', more: ['ข', 'ค'], lbs: [1], pts: 0.5 },
      { t: 'tk.card.edit', id: 1, pts: null, sprint: null },
      { t: 'tk.card.vote', id: 1, on: true },
      { t: 'tk.check.move', id: 1, after: null },
      { t: 'tk.link.add', card: 1, url: 'https://example.com/ก?a=1' },
      { t: 'tk.link.edit', id: 1, name: 'แบบร่าง' },
      { t: 'tk.link.del', id: 1 },
    ])
      expect(ok(m), JSON.stringify(m)).toBe(true);
    for (const m of [
      { t: 'tk.board.add', name: 'x', kit: 'casino' },
      { t: 'tk.board.edit', board: 1, desc: 'ก'.repeat(2001) },
      { t: 'tk.sprint.end', id: 1 },
      { ...rule, acts: [] },
      { ...rule, acts: Array(9).fill(acts[0]) },
      { ...rule, acts: [{ do: 'delete' }] },
      { ...rule, acts, trig: { on: 'time', time: '9:00' } },
      { ...rule, acts, trig: { on: 'time', time: '09:00', wd: [7] } },
      { t: 'tk.list.edit', id: 1, color: 'red' },
      { t: 'tk.list.edit', id: 1, stage: 'later' },
      { t: 'tk.list.edit', id: 1, lim: -1 },
      { t: 'tk.card.edit', id: 1, pts: 1.3 },
      { t: 'tk.card.edit', id: 1, pts: 101 },
      { t: 'tk.card.add', list: 1, title: 'ก', more: Array(50).fill('ข') },
      ...[
        'javascript:alert(1)',
        'ftp://example.com',
        'https://',
        'https://a b',
        `https://example.com/${'a'.repeat(2000)}`,
      ].map((url) => ({ t: 'tk.link.add', card: 1, url })),
    ])
      expect(ok(m), JSON.stringify(m)).toBe(false);
  });
});
