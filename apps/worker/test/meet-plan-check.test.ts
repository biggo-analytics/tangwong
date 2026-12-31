import type { TkStage } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import benchmark from '../../asr/benchmarks/tasks.json';
import {
  agree,
  type Found,
  gather,
  judge,
  known,
  type Passage,
  type PlanCard,
  type Proposal,
} from '../src/meet-plan-check';
import { thaiDue } from '../src/meet-plan-date';
import { ask, batchOf, passagesOf, pickCards, pickPeople } from '../src/meet-plan-run';
import { called, invented, numbers, overlap, said, same } from '../src/meet-plan-words';

/* The rules between the assistant and the board (ADR 0051), on synthetic meetings only. */

interface Wanted {
  op: string;
  card?: number;
  who?: number[];
  title?: string[];
  due?: string;
  stage?: string;
  sure?: boolean;
}
interface Meeting {
  id: string;
  set: string;
  day: string;
  people: string[];
  cards: { title: string; who: number[]; stage: string; due: string }[];
  clips: { speaker: number; text: string }[];
  expect: Wanted[];
  allow: Wanted[];
  answer: (Partial<Proposal> & Pick<Proposal, 'clips' | 'op' | 'card' | 'text' | 'verdict'>)[];
}
const BLANK = { name: '', who: [], title: '', due: '', stage: '' as const };
const u = (i: number) => `u${i}`;

function planOf(m: Meeting): Found[] {
  const people = m.people.map((name, i) => ({ uid: u(i + 1), name, member: true }));
  const cards = m.cards.map(
    (c, i): PlanCard => ({ id: i + 1, title: c.title, who: c.who.map(u), stage: c.stage as TkStage, due: c.due }),
  );
  const day = Date.parse(`${m.day}T03:00:00Z`);
  const clips = m.clips.map((c, i): Passage => ({ uid: u(c.speaker), at: day + i * 8000, text: c.text, ids: [i + 1] }));
  const list: Found[] = [];
  for (const a of m.answer) {
    const f = judge({ ...BLANK, ...a }, { clips, cards, people });
    const line = f && known(f, cards);
    if (line) gather(list, line);
  }
  return agree(list);
}

/** Whether a line is the change somebody wrote down for this meeting; a wrong date is a wrong change. */
function fits(t: Found, e: Wanted, m: Meeting): boolean {
  if (!e.op.split('|').includes(t.op) && !(e.op === 'due' && t.due && t.card === e.card)) return false;
  if (t.op === 'new') {
    if (e.card && !e.title) return false;
    if (!(e.title ?? []).every((g) => g.split('|').some((w) => t.title.includes(w)))) return false;
    if ((e.stage === 'done') !== (t.stage === 'done')) return false;
  } else {
    if (e.card && t.card !== e.card) return false;
    if (e.stage && t.stage && t.stage !== e.stage) return false;
  }
  if (e.who && ['new', 'help', 'assign'].includes(t.op) && [...t.who].sort().join() !== e.who.map(u).sort().join())
    return false;
  // the day of a card can stand in another entry about the same card
  const days = t.op === 'new' ? [] : [...m.expect, ...m.allow].filter((x) => x.card === t.card).map((x) => x.due);
  if (t.due && t.due !== e.due && !days.includes(t.due)) return false;
  return e.op !== 'due' || t.due === e.due;
}

function score(meetings: Meeting[]) {
  const s = { expected: 0, found: 0, alone: 0, sure: 0, wrong: [] as string[] };
  for (const m of meetings) {
    const plan = planOf(m);
    s.expected += m.expect.length;
    const sure = plan.filter((t) => !t.why.length);
    s.found += m.expect.filter((e) => plan.some((t) => fits(t, e, m))).length;
    s.alone += m.expect.filter((e) => sure.some((t) => fits(t, e, m))).length;
    s.sure += sure.length;
    for (const t of sure)
      if (!m.expect.some((e) => fits(t, e, m)) && !m.allow.some((e) => e.sure !== false && fits(t, e, m)))
        s.wrong.push(`${m.id}: ${t.op} ${t.title} [${t.who}] ${t.text}`);
  }
  return s;
}

describe('recorded answers of the assistant', () => {
  const meetings = benchmark.meetings as unknown as Meeting[];
  it.each([
    ['unseen', 0.9, 0.75],
    ['tuned', 0.94, 0.8],
  ])('puts only right changes on the board by itself (%s meetings)', (set, found, alone) => {
    const s = score(meetings.filter((m) => m.set === set));
    // nothing wrong may ever count as certain: this is what goes to the board without a person
    expect(s.wrong).toEqual([]);
    expect(s.found / s.expected).toBeGreaterThan(found);
    expect(s.alone / s.expected).toBeGreaterThan(alone);
  });

  it('proposes nothing for small talk', () => {
    for (const m of meetings.filter((x) => !x.expect.length && !x.allow.length)) expect(planOf(m)).toEqual([]);
  });
});

const day = Date.parse('2026-12-28T03:00:00Z');
const people = [
  { uid: 'a', name: 'ต้น', member: true },
  { uid: 'b', name: 'แพรว', member: true },
  { uid: 'c', name: 'บอย', member: false },
];
const cards: PlanCard[] = [
  { id: 11, title: 'แก้หน้าเข้าสู่ระบบ', who: ['a'], stage: 'doing', due: '' },
  { id: 12, title: 'ทำป้ายงานวิ่ง', who: [], stage: 'todo', due: '2026-12-31' },
  { id: 13, title: 'ย้ายเซิร์ฟเวอร์', who: ['b'], stage: 'done', due: '' },
];
const say = (...lines: [string, string][]) =>
  lines.map(([uid, text], i): Passage => ({ uid, text, at: day + i * 5000, ids: [100 + i] }));
const one = (clips: Passage[], p: Partial<Proposal>, on = cards) =>
  judge(
    { ...BLANK, clips: clips.map((_, i) => i + 1), op: 'done', card: 1, text: 'x', verdict: 'ok', ...p },
    { clips, cards: on, people },
  );

describe('one proposal against its words', () => {
  it('finishes a card only when its own person says so in plain words', () => {
    const done = { op: 'done', card: 1, text: 'แก้หน้าเข้าสู่ระบบเสร็จแล้ว', stage: 'done' } as const;
    expect(one(say(['a', 'หน้าเข้าสู่ระบบแก้เสร็จแล้วครับ']), done)).toMatchObject({ op: 'done', card: 11, uid: 'a', why: [] });
    for (const [uid, text, why] of [
      ['a', 'หน้าเข้าสู่ระบบยังไม่เสร็จครับ', 'unsure'],
      ['a', 'หน้าเข้าสู่ระบบเกือบเสร็จแล้วครับ', 'unsure'],
      ['b', 'หน้าเข้าสู่ระบบเสร็จหรือยัง', 'unsure'],
      ['b', 'หน้าเข้าสู่ระบบเขาทำเสร็จแล้วค่ะ', 'other'],
    ] as const)
      expect(one(say([uid, text]), done)!.why, text).toContain(why);
    // already finished: nothing to do
    expect(one(say(['b', 'ย้ายเซิร์ฟเวอร์เสร็จแล้ว']), { ...done, card: 3, text: 'ย้ายเซิร์ฟเวอร์เสร็จแล้ว' })).toBeNull();
  });

  it('never takes a number, a name or a card that was not said', () => {
    const words = say(['a', 'หน้าเข้าสู่ระบบแก้ไปครึ่งนึงแล้ว']);
    const p = { op: 'progress', card: 1, stage: 'doing' } as const;
    expect(one(words, { ...p, text: 'แก้หน้าเข้าสู่ระบบไปครึ่งหนึ่ง' })!.why).toEqual([]);
    expect(one(words, { ...p, text: 'แก้หน้าเข้าสู่ระบบไป 80%' })!.why).toContain('number');
    expect(one(words, { ...p, card: 2, text: 'ทำป้ายงานวิ่งแล้ว' })!.why).toContain('card');
    expect(one(words, { ...p, clips: [9] })).toBeNull();
    expect(one(words, { ...p, card: 9 })).toBeNull();
    // the second look said no, and the rules are not sure either
    expect(one(words, { ...p, card: 2, text: 'ทำป้ายงานวิ่งแล้ว', verdict: 'no' })).toBeNull();
    expect(one(words, { ...p, text: 'แก้หน้าเข้าสู่ระบบไปครึ่งหนึ่ง', verdict: 'no' })!.why).toEqual(['unsure']);
  });

  it('takes polite endings off a title, and does not stop at an assistant that repeats itself', () => {
    const words = say(['a', 'แพรวสั่งหมึกพิมพ์ให้หน่อยนะคะ'], ['b', 'ได้ค่ะ']);
    const titled = (title: string) =>
      one(words, { op: 'new', card: 0, title, text: 'สั่งหมึกพิมพ์', stage: 'todo', name: 'แพรว', who: [2] })!.title;
    for (const end of ['นะคะ', 'ให้หน่อยนะครับ', 'ด้วยค่ะ', 'นะคะ'.repeat(26)])
      expect(titled(`สั่งหมึกพิมพ์${end}`), end).toBe('สั่งหมึกพิมพ์');
    // every way to split these endings was tried when something else came last: about a minute for this one
    expect(titled(`สั่งหมึกพิมพ์${'นะคะ'.repeat(26)}น`)).toContain('สั่งหมึกพิมพ์');
  });

  it('gives work to the person who was called or who promised', () => {
    const task = { op: 'new', card: 0, title: 'สั่งหมึกพิมพ์', text: 'สั่งหมึกพิมพ์', stage: 'todo' } as const;
    const told = say(['a', 'แพรวสั่งหมึกพิมพ์ให้หน่อยภายในพรุ่งนี้นะ'], ['b', 'ได้ค่ะ']);
    expect(one(told, { ...task, name: 'แพรว', who: [2], due: 'ภายในพรุ่งนี้' })).toMatchObject({
      who: ['b'],
      due: '2026-12-29',
      stage: 'todo',
      why: [],
    });
    expect(one(told, { ...task, name: 'แพรว', who: [1] })!.why).toContain('who');
    // not on the board, a refusal, and a name nobody has
    expect(one(say(['a', 'บอยสั่งหมึกพิมพ์นะ'], ['c', 'ครับ']), { ...task, name: 'บอย', who: [3] })!.why).toEqual(['member']);
    expect(one(say(['a', 'แพรวสั่งหมึกพิมพ์ได้ไหม'], ['b', 'ไม่ว่างค่ะ']), { ...task, name: 'แพรว', who: [2] })!.why).toContain(
      'open',
    );
    expect(one(say(['a', 'สมชายสั่งหมึกพิมพ์นะ']), { ...task, name: 'สมชาย' })).toMatchObject({ who: [], call: 'สมชาย' });
    expect(one(say(['a', 'ใครก็ได้สั่งหมึกพิมพ์']), task)!.why).toContain('nobody');
    // asking for anybody is not taking it, whatever the assistant made of it; taking it in the same breath is
    const open = { ...task, name: 'ตัวเอง', who: [1] };
    for (const words of ['ใครก็ได้ช่วยสั่งหมึกพิมพ์หน่อยครับ', 'ใครว่างสั่งหมึกพิมพ์ให้ทีครับ'])
      expect(one(say(['a', words]), open), words).toMatchObject({ who: [], why: ['nobody'] });
    expect(one(say(['a', 'ใครจะสั่งหมึกพิมพ์ งั้นเดี๋ยวผมสั่งเอง']), open)).toMatchObject({ who: ['a'], why: [] });
    expect(
      one(say(['a', 'ใครว่างสั่งหมึกพิมพ์บ้างครับ'], ['b', 'แพรวสั่งให้ค่ะ']), { ...task, name: 'แพรว', who: [2] }),
    ).toMatchObject({ who: ['b'], why: [] });
    // a date nobody can put on a calendar
    expect(
      one(say(['a', 'แพรวสั่งหมึกพิมพ์เร็วๆนี้นะ'], ['b', 'ได้ค่ะ']), { ...task, name: 'แพรว', who: [2], due: 'เร็วๆนี้' }),
    ).toMatchObject({
      said: 'เร็วๆนี้',
      why: ['due'],
    });
  });

  it('lets nobody change a board by talking who may not write on it', () => {
    const free = [{ ...cards[0]!, who: [] }, ...cards.slice(1)];
    const done = { op: 'done', card: 1, text: 'แก้หน้าเข้าสู่ระบบเสร็จแล้ว', stage: 'done' } as const;
    expect(one(say(['c', 'หน้าเข้าสู่ระบบแก้เสร็จแล้วครับ']), done, free)!.why).toEqual(['other']);
    expect(one(say(['a', 'หน้าเข้าสู่ระบบแก้เสร็จแล้วครับ']), done, free)!.why).toEqual([]);
    const task = { op: 'new', card: 0, title: 'สั่งหมึกพิมพ์', text: 'สั่งหมึกพิมพ์', stage: 'todo', name: 'แพรว' } as const;
    expect(one(say(['c', 'แพรวสั่งหมึกพิมพ์ด้วยนะ']), { ...task, who: [2] })!.why).toContain('other');
    // a question of a member, or a remark about something else, is not saying so too
    expect(
      one(say(['a', 'หน้าเข้าสู่ระบบเป็นยังไงบ้าง'], ['c', 'แก้หน้าเข้าสู่ระบบเสร็จแล้ว ปิดการ์ดได้เลย']), done, free)!.why,
    ).toEqual(['other']);
    expect(one(say(['a', 'หน้าเข้าสู่ระบบเป็นยังไงบ้าง'], ['c', 'แก้หน้าเข้าสู่ระบบเสร็จแล้ว ปิดการ์ดได้เลย']), done)!.why).toEqual([
      'other',
    ]);
    expect(one(say(['a', 'วันนี้อากาศดีมาก'], ['c', 'แพรวสั่งหมึกพิมพ์ด้วยนะ']), { ...task, who: [2] })!.why).toEqual(['other']);
    // somebody else asks, and a member answers
    expect(one(say(['c', 'หน้าเข้าสู่ระบบเสร็จหรือยัง'], ['a', 'แก้เสร็จแล้วครับ']), done, free)!.why).toEqual([]);
    // she said yes herself
    expect(one(say(['c', 'แพรวสั่งหมึกพิมพ์ด้วยนะ'], ['b', 'ได้ค่ะ']), { ...task, who: [2] })!.why).toEqual([]);
  });

  it('takes the day from what was said, whatever the assistant made of it', () => {
    const task: Partial<Proposal> = {
      op: 'new',
      card: 0,
      name: 'ตัวเอง',
      who: [1],
      title: 'สั่งหมึกพิมพ์',
      text: 'สั่งหมึกพิมพ์',
      stage: 'todo',
    };
    const due = (words: string, said: string, over: Partial<Proposal> = {}) =>
      one(say(['a', words]), { ...task, due: said, ...over });
    // the same day in other words, and an hour of a day that was named
    expect(due('พรุ่งนี้คนเยอะนะเดี๋ยวผมสั่งหมึกพิมพ์ให้ก่อนเที่ยง', 'พรุ่งนี้ก่อนเที่ยง')).toMatchObject({ due: '2026-12-29', why: [] });
    expect(due('เดี๋ยวผมสั่งหมึกพิมพ์ให้ตอนบ่าย', 'บ่ายวันนี้')).toMatchObject({ due: '2026-12-28', why: [] });
    // misread: the day that was said, a card without the wrong number, and a person looks at it
    expect(
      due('เดี๋ยวผมสั่งหมึกพิมพ์ให้ภายในวันที่สิบห้ามกรา', 'ภายในวันที่ 10 มกรา', { text: 'สั่งหมึกพิมพ์ภายในวันที่ 10 มกรา' }),
    ).toMatchObject({ due: '2027-01-15', text: 'สั่งหมึกพิมพ์', why: ['due'] });
    // two days were named: nobody guesses which one
    const two = due('เดี๋ยวผมสั่งหมึกพิมพ์วันพุธไม่ก็วันศุกร์', 'กลางอาทิตย์');
    expect(two).toMatchObject({ said: 'กลางอาทิตย์', why: ['due'] });
    expect(two!.due).toBeUndefined();
    // the middle of a week is no day in particular: a fair guess, and a person looks at it
    expect(due('เดี๋ยวผมสั่งหมึกพิมพ์ให้กลางอาทิตย์หน้า', 'กลางอาทิตย์หน้า')).toMatchObject({ due: '2027-01-06', why: ['due'] });
    expect(due('เดี๋ยวผมสั่งหมึกพิมพ์ให้ช่วงกลางอาทิตย์หน้า', 'กลางสัปดาห์หน้า')).toMatchObject({ due: '2027-01-06', why: ['due'] });
    // the day it starts is not the day it is due
    const start = due('เดี๋ยวผมสั่งหมึกพิมพ์จะเริ่มหาร้านพรุ่งนี้', 'พรุ่งนี้');
    expect([start!.due, start!.why]).toEqual([undefined, []]);
    // a day that was only mentioned does not quietly replace the one on the card
    const take: Partial<Proposal> = {
      op: 'assign',
      card: 2,
      name: 'ตัวเอง',
      who: [1],
      text: 'ต้นรับทำป้ายงานวิ่ง',
      due: 'พรุ่งนี้',
    };
    expect(one(say(['a', 'พรุ่งนี้ฝนตกป้ายงานวิ่งเดี๋ยวผมทำเอง']), take)).toMatchObject({ due: '2026-12-29', why: ['due'] });
    expect(one(say(['a', 'ป้ายงานวิ่งเดี๋ยวผมทำเองให้เสร็จพรุ่งนี้']), take)).toMatchObject({ due: '2026-12-29', why: [] });
  });

  it('makes a card of its own for work that only came up while talking about another', () => {
    const words = say(['b', 'ต้นช่วยแก้เรื่องรูปโปรไฟล์ไม่ขึ้นหน่อยได้ไหม'], ['a', 'ได้ครับจะได้ไม่ต้องเดาเดี๋ยวทำให้เสร็จพรุ่งนี้']);
    const help: Partial<Proposal> = {
      op: 'help',
      card: 2,
      name: 'ต้น',
      who: [1],
      text: 'ต้นรับแก้รูปโปรไฟล์ไม่ขึ้น เสร็จพรุ่งนี้',
      due: 'พรุ่งนี้',
    };
    // the assistant put it on a card nobody named; with a day of its own it is work of its own
    expect(one(words, help)).toMatchObject({
      op: 'new',
      card: 0,
      title: 'แก้รูปโปรไฟล์ไม่ขึ้น',
      who: ['a'],
      due: '2026-12-29',
      why: [],
    });
    expect(one(words, { ...help, due: '' })).toMatchObject({ op: 'help', card: 12 });
    expect(one(words, { ...help, due: '' })!.why).toContain('card');
    // the gateway sends the sentence when there was no title
    const text = 'บอสจะเพิ่มลิงก์ในหน้าแรก';
    const boss: Partial<Proposal> = { op: 'new', card: 0, name: 'บอส', who: [1], title: text, text, stage: 'todo' };
    expect(one(say(['a', 'เดี๋ยวบอสเพิ่มลิงก์ในหน้าแรกให้']), boss)!.title).toBe('เพิ่มลิงก์ในหน้าแรก');
  });

  it('hands a card over only when it was said so, and always asks before putting one away', () => {
    const assign: Partial<Proposal> = { op: 'assign', card: 1, name: 'แพรว', who: [2], text: 'แพรวรับหน้าเข้าสู่ระบบ' };
    expect(one(say(['a', 'หน้าเข้าสู่ระบบให้แพรวทำแทนนะ'], ['b', 'ได้ค่ะ']), assign)).toMatchObject({
      who: ['b'],
      drop: ['a'],
      why: [],
    });
    expect(one(say(['a', 'หน้าเข้าสู่ระบบแพรว'], ['b', 'ค่ะ']), assign)!.why).toContain('who');
    const gone = one(say(['a', 'ป้ายงานวิ่งไม่ทำแล้วนะ']), { op: 'cancel', card: 2, text: 'ไม่ทำป้ายงานวิ่งแล้ว' });
    expect(gone).toMatchObject({ card: 12, why: ['cancel'] });
    // finished work that broke again, and trouble with a card
    expect(
      one(say(['b', 'ย้ายเซิร์ฟเวอร์กลับมาพังอีกแล้วต้องทำใหม่']), { op: 'reopen', card: 3, text: 'ย้ายเซิร์ฟเวอร์พังต้องทำใหม่' }),
    ).toMatchObject({
      op: 'reopen',
      stage: 'doing',
      why: [],
    });
    expect(
      one(say(['a', 'หน้าเข้าสู่ระบบไม่ติดอะไร']), { op: 'blocked', card: 1, text: 'หน้าเข้าสู่ระบบติดปัญหา' })!.why,
    ).toContain('unsure');
    // slow is not stuck
    const slow = { op: 'blocked', card: 1, text: 'หน้าเข้าสู่ระบบแก้ได้ครึ่งนึง เครื่องช้า' } as const;
    expect(one(say(['a', 'หน้าเข้าสู่ระบบแก้ไปได้ครึ่งนึงแล้วเครื่องมันช้ามาก']), slow)).toMatchObject({ op: 'progress', why: [] });
  });
});

describe('putting lines together', () => {
  const line = (over: Partial<Found>): Found => ({
    op: 'new',
    card: 0,
    title: 'ทำป้ายงานวิ่ง',
    text: 'ทำป้ายงานวิ่ง',
    uid: 'a',
    who: ['a'],
    why: [],
    ids: [1],
    at: 1,
    ...over,
  });

  it('uses the card that is there instead of making a second one', () => {
    expect(known(line({}), cards)).toMatchObject({ op: 'assign', card: 12 });
    expect(known(line({ title: 'แก้หน้าเข้าสู่ระบบ', who: ['a'] }), cards)).toBeNull();
    expect(known(line({ title: 'แก้หน้าเข้าสู่ระบบ', who: ['b'] }), cards)).toMatchObject({
      op: 'new',
      like: 11,
      why: ['similar'],
    });
    expect(known(line({ title: 'จองโรงแรม' }), cards)).toEqual(line({ title: 'จองโรงแรม' }));
  });

  it('merges what is said twice and lets later words fill a card the plan just made', () => {
    const list: Found[] = [];
    gather(list, line({}));
    gather(list, line({ due: '2027-01-08', text: 'ทำป้ายงานวิ่งสามผืน', ids: [2], at: 2 }));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ due: '2027-01-08', ids: [1, 2], text: 'ทำป้ายงานวิ่งสามผืน' });
    gather(list, line({ op: 'assign', card: -1, who: ['b'], uid: 'b', ids: [3], at: 3 }));
    gather(list, line({ op: 'done', card: -1, ids: [4], at: 4 }));
    expect(list[0]).toMatchObject({ op: 'new', who: ['b'], stage: 'done', why: ['finished'], ids: [1, 2, 3, 4] });
    gather(list, line({ op: 'progress', card: -7 }));
    expect(list).toHaveLength(1);
  });

  it('takes a day, a person and words along only as surely as the line that brings them', () => {
    const together = (...lines: Partial<Found>[]) => {
      const list: Found[] = [];
      for (const [i, l] of lines.entries()) gather(list, line({ ids: [i + 1], at: i + 1, ...l }));
      expect(list).toHaveLength(1);
      return list[0]!;
    };
    const day = '2027-01-01';
    // whoever may not write on the board sets no day and adds nobody, whatever comes first and in whatever part
    for (const two of [
      [{}, { due: day, why: ['other'] }],
      [{ due: day, why: ['other'] }, {}],
      [{}, { op: 'due', card: -1, who: [], due: day, why: ['other'] }],
    ] satisfies Partial<Found>[][])
      expect(together(...two)).toMatchObject({ due: day, why: ['other'], ids: [1, 2] });
    for (const l of [{}, { op: 'help', card: -1 }] satisfies Partial<Found>[])
      expect(together({}, { ...l, who: ['b'], why: ['other', 'open'], title: 'ทำป้ายงานวิ่ง' })).toMatchObject({
        who: ['a', 'b'],
        why: ['other', 'open'],
      });
    // what they only say is still among what was heard, and the card goes on without it
    for (const l of [{}, { op: 'progress', card: -1, who: [] }] satisfies Partial<Found>[]) {
      const more = { ...l, text: 'ป้ายต้องใหญ่กว่าเดิม' };
      expect(together({}, { ...more, why: ['other'] })).toMatchObject({ text: 'ทำป้ายงานวิ่ง', why: [], ids: [1, 2] });
      expect(together({}, more)).toMatchObject({ text: 'ทำป้ายงานวิ่ง · ป้ายต้องใหญ่กว่าเดิม', why: [] });
    }
    // two that are both in doubt do not settle each other
    expect(together({ why: ['unsure'] }, { why: ['other'] }).why).toEqual(['unsure', 'other']);
    expect(together({ due: day, why: ['due'] }, { due: day, why: ['other'] }).why).toEqual(['due', 'other']);
    expect(together({ why: ['open'] }, { why: ['other'] }).why).toEqual(['open', 'other']);
    expect(together({}, { op: 'cancel', card: -1, who: [], why: ['cancel'] }, {}).why).toEqual(['conflict']);
    // … but what one of them leaves open, the other one can say
    expect(together({ who: [], why: ['nobody'] }, {})).toMatchObject({ who: ['a'], uid: 'a', why: [] });
    expect(together({ why: ['open'] }, {}).why).toEqual([]);
    expect(together({ why: ['open'] }, { op: 'assign', card: -1, who: ['b'], uid: 'b' })).toMatchObject({
      who: ['b'],
      why: [],
    });
    expect(together({ due: day, why: ['due'] }, { due: day })).toMatchObject({ due: day, why: [] });
    expect(together({ who: [], why: ['nobody'] }, { who: [], call: 'พี่หนึ่ง', why: ['who'] })).toMatchObject({
      who: [],
      call: 'พี่หนึ่ง',
      why: ['nobody', 'who'],
    });
    // the last day that was said counts, with its doubt; one that could not be read is asked for
    expect(together({ due: day }, { due: '2027-01-12', why: ['due'] })).toMatchObject({
      due: '2027-01-12',
      why: ['due'],
    });
    expect(together({}, { said: 'ก่อนงาน', why: ['due'] })).toMatchObject({ said: 'ก่อนงาน', why: ['due'] });
    expect(together({ at: 5 }, { at: 1, due: day })).toMatchObject({ at: 5, due: day, why: [] });
    // the one that is certain names the card, and a card that is made finished is always asked
    expect(together({ title: 'ทำป้ายงานวิ่งใหม่', why: ['unsure'] }, {})).toMatchObject({ title: 'ทำป้ายงานวิ่ง', why: [] });
    expect(together({ stage: 'todo' }, { stage: 'done', why: ['finished'] })).toMatchObject({
      stage: 'done',
      why: ['finished'],
    });
  });

  it('drops progress from before a card was finished, and doubts a finish that was taken back', () => {
    const done = line({ op: 'done', card: 11, at: 5 });
    expect(agree([line({ op: 'progress', card: 11, at: 2 }), done])).toEqual([done]);
    const [first] = agree([done, line({ op: 'blocked', card: 11, at: 9 })]);
    expect(first!.why).toEqual(['conflict']);
    const moved = line({ op: 'assign', card: 12, due: '2027-01-08' });
    expect(agree([moved, line({ op: 'due', card: 12, due: '2027-01-08' })])).toEqual([moved]);
  });
});

it.each([
  ['2026-12-28', 'ก่อนวันศุกร์', '2026-12-31'],
  ['2026-12-28', 'วันศุกร์', '2027-01-01'],
  ['2026-12-28', 'พรุ่งนี้เช้า', '2026-12-29'],
  ['2026-12-28', 'อีก 3 วัน', '2026-12-31'],
  ['2026-12-28', 'อีกสองอาทิตย์', '2027-01-11'],
  ['2027-01-06', 'วันจันทร์หน้า', '2027-01-11'],
  ['2027-01-11', 'วันที่สิบเก้า', '2027-01-19'],
  ['2027-01-20', 'วันที่ 5 เดือนหน้า', '2027-02-05'],
  ['2027-01-20', 'วันที่หนึ่งกุมภา', '2027-02-01'],
  ['2027-01-22', 'วันที่ 15 กุมภาพันธ์ 2570', '2027-02-15'],
  ['2027-01-22', '๑๕ มีนา', '2027-03-15'],
  ['2027-01-20', 'สิ้นเดือน', '2027-01-31'],
  ['2027-01-20', 'เสาร์อาทิตย์นี้', '2027-01-24'],
  ['2027-02-01', 'วันที่สามสิบเอ็ด', '2027-03-31'],
  ['2027-01-20', 'สามโมงเย็นวันนี้', '2027-01-20'],
  ['2027-01-20', 'เร็วๆนี้', null],
  ['2027-01-20', 'วันที่ 45', null],
  ['2027-01-20', 'กลางอาทิตย์หน้า', '2027-01-27'],
  ['2027-01-21', 'ต้นสัปดาห์หน้า', '2027-01-26'],
  // no such day in the calendar
  ['2027-01-20', 'วันที่ 30 กุมภา', null],
  ['2027-01-20', '31/4', null],
  ['2027-01-20', '2027-02-30', null],
  ['2027-01-20', 'ตอนประชุม', null],
])('reads a spoken date (%s, %s)', (today, words, expected) => {
  expect(thaiDue(words, today)?.day ?? null).toBe(expected);
});

it('knows a name, an English word and a number as people say them in Thai', () => {
  expect([same('บอส', 'Boss') > 0, same('บ่อย', 'บอย'), same('พี่บิ๊ก', 'บิ๊ก'), same('นัด', 'นัท') > 0]).toEqual([
    true,
    2,
    2,
    false,
  ]);
  expect([called('มด', 'ทำทั้งหมดแล้ว'), called('มด', 'มดช่วยทำแบนเนอร์'), called('ดาว', 'ดาวน์โหลดไฟล์')]).toEqual([
    false,
    true,
    false,
  ]);
  expect([said('api', 'เอพีไอจ่ายเงิน'), said('login', 'ล็อกอินกูเกิล'), said('worker', 'ในเวิร์กเกอร์')]).toEqual([
    true,
    true,
    true,
  ]);
  expect([...numbers('ถ่ายไปสิบแปดตัวจากสามสิบตัว')]).toEqual(expect.arrayContaining([18, 30]));
  expect(invented('ทำ 5 หน้า', 'ทำห้าหน้า', '')).toEqual({ number: false, word: false });
  expect(invented('ทำ 6 หน้า', 'ทำห้าหน้า', '').number).toBe(true);
  // a verb everybody uses does not name a card
  expect(overlap('สั่งปูนรอบใหม่', 'เดี๋ยวสั่งข้าวก่อน').named).toBe(false);
});

describe('what the assistant gets to read', () => {
  const clip = (id: number, uid: string, text: string, at = id * 4000) => ({ id, uid, text, at });

  it('joins one person’s clips, drops an echo from a second microphone, and keeps the order', () => {
    const got = passagesOf([
      clip(1, 'a', 'หน้าเข้าสู่ระบบ'),
      clip(2, 'a', 'แก้เสร็จแล้ว'),
      clip(3, 'b', 'หน้าเข้าสู่ระบบ', 5000),
      clip(4, 'b', '...'),
      clip(5, 'b', 'ดีมาก'),
      clip(6, 'a', 'ขอบคุณครับ', 90_000),
      clip(7, 'a', 'เรื่องต่อไป', 130_000),
    ]);
    expect(got.map((p) => [p.uid, p.text, p.ids])).toEqual([
      ['a', 'หน้าเข้าสู่ระบบ แก้เสร็จแล้ว', [1, 2]],
      ['b', 'ดีมาก', [5]],
      ['a', 'ขอบคุณครับ', [6]],
      ['a', 'เรื่องต่อไป', [7]],
    ]);
  });

  it('cuts a long meeting into requests that overlap a little', () => {
    const all = Array.from({ length: 100 }, (_, i) => ({ uid: 'a', at: i, text: `ช่วงที่ ${i}`, ids: [i] }));
    const [a, b, c] = [batchOf(all, 0)!, batchOf(all, 1)!, batchOf(all, 2)!];
    expect([a.clips.length, a.more, b.clips[0]!.ids[0], b.more, c.clips.at(-1)!.ids[0], c.more]).toEqual([
      48,
      true,
      45,
      true,
      99,
      false,
    ]);
    expect(batchOf(all, 3)).toBeNull();
    expect(batchOf([], 0)).toBeNull();
    const wide = Array.from({ length: 20 }, (_, i) => ({ uid: 'a', at: i, text: 'ก'.repeat(500), ids: [i] }));
    expect(batchOf(wide, 0)!.clips).toHaveLength(16);
  });

  it('picks the cards and the people the words are about first', () => {
    const many = Array.from({ length: 80 }, (_, i) => ({
      id: i + 101,
      title: `งานเลขที่ ${i + 1}`,
      who: [],
      stage: 'backlog' as const,
      due: '',
      active: 0,
    }));
    const words = [{ uid: 'a', at: 0, text: 'หน้าเข้าสู่ระบบเสร็จแล้วบอยดูต่อนะ', ids: [1] }];
    const active = (c: PlanCard) => ({ ...c, active: day });
    const got = pickCards([...many, ...cards.map(active)], words, day);
    expect(got).toHaveLength(60);
    expect(got.some((c) => c.id === 11)).toBe(true);
    // finished long ago and not mentioned
    expect(got.some((c) => c.id === 13)).toBe(false);
    const crowd = [...people, { uid: 'x', name: 'คนนอก', member: false }];
    expect(pickPeople(crowd, words, got).map((p) => p.uid)).toEqual(['a', 'c', 'b']);
  });

  it('takes no longer over titles and words that were written to be hard to compare', () => {
    const letters = 'bdgklmnpst';
    const word = (n: number) =>
      Array.from({ length: 4 }, (_, i) => letters[(Math.floor(n / 10 ** i) + i * 3) % 10]).join('');
    const hard = Array.from({ length: 200 }, (_, i) => ({
      id: i + 1,
      title: Array.from({ length: 40 }, (_, j) => word(i * 40 + j)).join(' '),
      who: [],
      stage: 'todo' as const,
      due: '',
      active: 0,
    }));
    const words = Array.from({ length: 16 }, (_, i) => ({ uid: 'a', at: i, text: 'wym '.repeat(124), ids: [i] }));
    const from = performance.now();
    expect(pickCards(hard, words, day)).toHaveLength(60);
    expect(performance.now() - from).toBeLessThan(4000);
  });

  it('sends numbers and first names only, and refuses an answer about something else', async () => {
    const words = say(['a', 'หน้าเข้าสู่ระบบเสร็จแล้ว']);
    let sent: Record<string, unknown> = {};
    const service = (status: number, body: unknown) => ({
      fetch: (async (_url: RequestInfo, init?: RequestInit) => {
        sent = JSON.parse(String(init!.body)) as typeof sent;
        return Response.json(body, { status });
      }) as Fetcher['fetch'],
    });
    const task = { ...BLANK, clips: [1], op: 'done', card: 1, text: 'เสร็จแล้ว', stage: 'done', verdict: 'ok' };
    const go = (status: number, body: unknown) => ask(service(status, body), words, people, cards, '2026-12-28');
    expect(await go(200, { tasks: [task], partial: false })).toEqual({ tasks: [task], partial: false });
    expect(sent).toEqual({
      format: 'tasks',
      clips: [{ id: 1, speaker: 1, text: 'หน้าเข้าสู่ระบบเสร็จแล้ว' }],
      people: [
        { id: 1, name: 'ต้น' },
        { id: 2, name: 'แพรว' },
        { id: 3, name: 'บอย' },
      ],
      cards: [
        { id: 1, title: 'แก้หน้าเข้าสู่ระบบ', who: [1], stage: 'doing', due: '' },
        { id: 2, title: 'ทำป้ายงานวิ่ง', who: [], stage: 'todo', due: '2026-12-31' },
        { id: 3, title: 'ย้ายเซิร์ฟเวอร์', who: [2], stage: 'done', due: '' },
      ],
    });
    expect(await go(429, {})).toBe('busy');
    for (const [status, body] of [
      [503, {}],
      [400, {}],
      [200, { recap: [] }],
      [200, { tasks: [{ ...task, card: 4 }], partial: false }],
      [200, { tasks: [{ ...task, who: [4] }], partial: false }],
      [200, { tasks: [{ ...task, clips: [2] }], partial: false }],
      [200, { tasks: [{ ...task, extra: 1 }], partial: false }],
    ] as const)
      expect(await go(status, body)).toBe('down');
    const offline = { fetch: (() => Promise.reject(new Error('offline'))) as Fetcher['fetch'] };
    expect(await ask(offline, words, people, cards, '2026-12-28')).toBe('down');
  });
});
