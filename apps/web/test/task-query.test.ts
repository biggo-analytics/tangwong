import { describe, expect, it } from 'vitest';
import type { Board, Card } from '../src/ui/tasks/data';
import { parseQuery, passes, sorter, toServer, wordsMatch } from '../src/ui/tasks/query';

const card = (o: Partial<Card>): Card =>
  ({
    id: '1',
    col: '10',
    title: 'ทาสี',
    who: [],
    lbs: [],
    due: '',
    done: false,
    hasDesc: false,
    ckN: [0, 0],
    comN: 0,
    att: [],
    cover: null,
    createdAt: 1,
    activeAt: 1,
    ...o,
  }) as Card;
const board = {
  name: 'โปรเจกต์ A',
  labels: [{ id: '5', name: 'หน้าจอ', color: '' }],
  cols: [{ id: '10', name: 'รอทำ' }],
} as Board;
const cx = { me: 'u1', nameOf: (u: string) => (u === 'u1' ? 'ต้น' : 'แพรว'), now: Date.parse('2027-01-05T10:00:00') };

describe('task search operators', () => {
  it('splits words, operators, quotes, negation and sort', () => {
    const p = parseQuery('สี @แพรว #หน้าจอ -is:done board:"โปรเจกต์ A" sort:-due');
    expect(p.words).toEqual(['สี']);
    expect(p.ops).toEqual([
      { key: 'who', val: 'แพรว', neg: false },
      { key: 'label', val: 'หน้าจอ', neg: false },
      { key: 'is', val: 'done', neg: true },
      { key: 'board', val: 'โปรเจกต์ A', neg: false },
    ]);
    expect(p.sort).toEqual({ key: 'due', dir: -1 });
  });
  it('keeps unknown a:b as a word', () => {
    expect(parseQuery('http://x').words).toEqual(['http://x']);
  });
  it('matches people, labels, list, due and has/is', () => {
    const k = card({ who: ['u2'], lbs: ['5'], due: '2027-01-05', hasDesc: true });
    const ok = (q: string) => passes(parseQuery(q), k, board, cx);
    expect(ok('@แพรว')).toBe(true);
    expect(ok('@ฉัน')).toBe(false);
    expect(ok('-@ฉัน')).toBe(true);
    expect(ok('#หน้า label:หน้าจอ')).toBe(true);
    expect(ok('list:รอ board:โปรเจกต์')).toBe(true);
    expect(ok('due:today')).toBe(true);
    expect(ok('due:late')).toBe(false);
    expect(ok('due:<2027-02-01')).toBe(true);
    expect(ok('has:desc -has:cover')).toBe(true);
    expect(ok('is:open -is:done')).toBe(true);
    expect(ok('is:done')).toBe(false);
  });
  it('words must be in title or label; sort orders with empty due last', () => {
    expect(wordsMatch(parseQuery('หน้าจอ'), card({ lbs: ['5'] }), board)).toBe(true);
    expect(wordsMatch(parseQuery('ซ่อม'), card({}), board)).toBe(false);
    const s = sorter(parseQuery('sort:due')) as NonNullable<ReturnType<typeof sorter>>;
    const r = [{ c: card({ id: 'a' }) }, { c: card({ id: 'b', due: '2027-01-01' }) }].sort(s);
    expect(r.map((x) => x.c.id)).toEqual(['b', 'a']);
  });
});

describe('card links', () => {
  it('builds and reads ?task=board.card', async () => {
    const { cardLink, parseTaskParam } = await import('../src/ui/tasks/link');
    expect(cardLink('12', '345', { origin: 'https://x.dev', pathname: '/h/abcdefghij' })).toBe(
      'https://x.dev/h/abcdefghij?task=12.345',
    );
    expect(parseTaskParam('12.345')).toEqual({ board: 12, card: 345 });
    expect(parseTaskParam('12')).toBeNull();
    expect(parseTaskParam('a.b')).toBeNull();
  });
});

describe('task search plan for the server', () => {
  const world = {
    boards: [board],
    people: [{ uid: 'u2', name: 'แพรว' }],
    me: 'u1',
    now: Date.parse('2027-01-05T10:00:00'),
  };
  it('maps what the server understands and keeps the rest', () => {
    const plan = toServer(
      parseQuery('สี @แพรว #หน้าจอ list:รอ -is:done has:desc due:week sort:-due -@ฉัน @ไม่มีใคร due:late'),
      world,
    );
    expect(plan.q).toBe('สี');
    expect(plan.f).toEqual({
      who: ['u2'],
      labelName: ['หน้าจอ'],
      listName: ['รอ'],
      has: ['desc'],
      from: '2027-01-05',
      to: '2027-01-12',
      is: ['overdue'],
      not: { is: ['done'], who: ['u1'] },
    });
    expect(plan.sort).toBe('due');
    expect(plan.dir).toBe(-1);
    expect(plan.rest.map((o) => o.val)).toEqual(['ไม่มีใคร']);
  });
  it('keeps a person or board that nobody knows, and a second positive key, on the client', () => {
    const plan = toServer(parseQuery('board:ไม่มี @แพรว @แพรว is:mine'), world);
    expect(plan.rest.map((o) => `${o.key}:${o.val}`)).toEqual(['board:ไม่มี', 'who:แพรว', 'is:mine']);
    expect(plan.f).toEqual({ who: ['u2'] });
  });
  it('asks for columns and labels by name, also those of boards that are not open here', () => {
    const plan = toServer(parseQuery('list:กำลังทำ #ด่วน #บั๊ก -list:เสร็จ -#รอ'), { ...world, boards: [] });
    expect(plan.f).toEqual({
      listName: ['กำลังทำ'],
      labelName: ['ด่วน'],
      not: { listName: ['เสร็จ'], labelName: ['รอ'] },
    });
    // both labels have to be on the card: the server looks for the first, the page for the second
    expect(plan.rest.map((o) => o.val)).toEqual(['บั๊ก']);
    const many = toServer(parseQuery(`${'-#ก '.repeat(6)}list:${'ย'.repeat(101)}`), world);
    expect(many.f).toEqual({ not: { labelName: ['ก', 'ก', 'ก', 'ก', 'ก'] } });
    expect(many.rest).toHaveLength(2);
  });
});
