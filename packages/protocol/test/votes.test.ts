import * as v from 'valibot';
import { expect, it } from 'vitest';
import {
  type ActivityContext,
  applySocial,
  eraseSocial,
  initialSocial,
  nextSocialAlarm,
  prepareSocialViews,
  type SocialAction,
  type SocialState,
  SpaceClientSchema,
  tickSocial,
  viewSocial,
  voteClosedText,
} from '../src';

const DAY = 86_400_000;
const now = 1_800_000_000_000;
const ctx = (uid: string, at = now, staff = false): ActivityContext => ({
  uid,
  name: `ชื่อ-${uid}`,
  now: at,
  staff,
  owner: false,
  members: ['one', 'two', 'three'],
  online: [],
  zone: 'z',
  meetingZones: [],
  tables: [],
  looks: {},
});
const run = (s: SocialState, a: SocialAction, uid = 'one', at = now, staff = false) => {
  const r = applySocial(s, a, ctx(uid, at, staff));
  if (typeof r === 'string') throw new Error(r);
  return r;
};
const refused = (s: SocialState, a: SocialAction, uid = 'one', at = now, staff = false) =>
  typeof applySocial(s, a, ctx(uid, at, staff)) === 'string';
const votes = (s: SocialState, uid = 'one', at = now) => viewSocial(s, uid, at).votes ?? [];
const choice = (over: Partial<Extract<SocialAction, { kind: 'choice.new' }>> = {}): SocialAction => ({
  kind: 'choice.new',
  title: 'กินอะไรดี',
  closeAt: now + DAY,
  share: false,
  ch: 0,
  options: [{ name: 'ส้มตำ' }, { name: 'ชาบู' }, { name: 'ข้าวมันไก่' }],
  multi: false,
  named: true,
  ...over,
});

it('closes a choice at closeAt, with the winner, and drops it after the keep time', () => {
  let s = run(initialSocial(), choice());
  const id = votes(s)[0]!.id;
  s = run(s, { kind: 'choice.pick', id, opt: 2, on: true }, 'two');
  s = run(s, { kind: 'choice.pick', id, opt: 2, on: true }, 'three');
  s = run(s, { kind: 'choice.pick', id, opt: 1, on: true }, 'one');
  expect(votes(s)[0]!.closedAt).toBeUndefined();
  expect(nextSocialAlarm(s, now)).toBe(now + DAY);
  const closed = votes(s, 'one', now + DAY + 5)[0]!;
  expect(closed.closedAt).toBe(now + DAY);
  expect(closed.type === 'choice' && closed.winners).toEqual([2]);
  expect(voteClosedText(closed)).toBe('โหวต กินอะไรดี ปิดแล้ว · ชาบู');
  // no change after it closed
  expect(
    refused(tickSocial(s, now + DAY + 5), { kind: 'choice.pick', id, opt: 3, on: true }, 'two', now + DAY + 5),
  ).toBe(true);
  expect(votes(s, 'one', now + 16 * DAY)).toEqual([]);
});

it('lets a person change their vote until it closes; ties highlight every winner', () => {
  let s = run(initialSocial(), choice());
  const id = votes(s)[0]!.id;
  s = run(s, { kind: 'choice.pick', id, opt: 1, on: true }, 'two');
  s = run(s, { kind: 'choice.pick', id, opt: 3, on: true }, 'two');
  const [o1, , o3] = (votes(s, 'two')[0] as Extract<ReturnType<typeof votes>[number], { type: 'choice' }>).options;
  expect([o1!.count, o3!.count, o3!.voted]).toEqual([0, 1, true]);
  s = run(s, { kind: 'choice.pick', id, opt: 1, on: true }, 'one');
  expect((votes(s, 'one', now + DAY)[0] as { winners: number[] }).winners).toEqual([1, 3]);
  s = run(s, { kind: 'choice.pick', id, opt: 1, on: false }, 'one');
  expect((votes(s)[0] as { voters: number }).voters).toBe(1);
});

it('keeps several picks only for a multi-choice vote, and hides names when asked', () => {
  const one = run(initialSocial(), choice({ multi: false, named: false }));
  const a = votes(one)[0]!.id;
  let s = run(one, { kind: 'choice.pick', id: a, opt: 1, on: true }, 'two');
  s = run(s, { kind: 'choice.pick', id: a, opt: 2, on: true }, 'two');
  expect((votes(s, 'two')[0] as { options: { voted: boolean }[] }).options.map((o) => o.voted)).toEqual([
    false,
    true,
    false,
  ]);
  expect(JSON.stringify(votes(s, 'one'))).not.toContain('ชื่อ-two');
  const many = run(initialSocial(), choice({ multi: true }));
  const m = votes(many)[0]!.id;
  let t = run(many, { kind: 'choice.pick', id: m, opt: 1, on: true }, 'two');
  t = run(t, { kind: 'choice.pick', id: m, opt: 3, on: true }, 'two');
  const view = votes(t, 'one')[0] as { options: { who?: string[] }[] };
  expect(view.options.map((o) => o.who)).toEqual([['ชื่อ-two'], [], ['ชื่อ-two']]);
});

it('checks the create rules', () => {
  const s = initialSocial();
  expect(refused(s, choice({ closeAt: now - 1 }))).toBe(true);
  expect(refused(s, choice({ closeAt: now + 31 * DAY }))).toBe(true);
  expect(refused(s, choice({ options: [{ name: 'a' }, { name: 'A' }] }))).toBe(true);
  const parse = (m: unknown) => v.safeParse(SpaceClientSchema, { v: 1, t: 'social', action: m }).success;
  const ok = { kind: 'choice.new', title: 't', closeAt: now + 1, multi: false, named: true };
  // one option passes the schema (a vote others may add to), applySocial wants two unless it is open
  expect(parse({ ...ok, options: [{ name: 'a' }] })).toBe(true);
  expect(parse({ ...ok, options: [] })).toBe(false);
  expect(parse({ ...ok, options: Array.from({ length: 11 }, (_, i) => ({ name: `n${i}` })) })).toBe(false);
  expect(parse({ ...ok, options: [{ name: 'a', link: 'http://x.com/a' }, { name: 'b' }] })).toBe(false);
  expect(parse({ ...ok, options: [{ name: 'a', link: 'javascript:alert(1)' }, { name: 'b' }] })).toBe(false);
  expect(parse({ ...ok, options: [{ name: 'a', link: 'https://x.com/a b' }, { name: 'b' }] })).toBe(false);
  expect(
    parse({ ...ok, options: [{ name: 'a', link: 'https://x.com/a', pic: 'fABCDEFGHIJKLMNO' }, { name: 'b' }] }),
  ).toBe(true);
  expect(parse({ ...ok, options: [{ name: 'a', pic: '../x' }, { name: 'b' }] })).toBe(false);
  // four open items per person
  let t = s;
  for (let i = 0; i < 4; i++) t = run(t, choice());
  expect(refused(t, choice())).toBe(true);
  expect(refused(t, choice(), 'two')).toBe(false);
});

it('caps sign-ups, lets people change their note and withdraw', () => {
  let s = run(initialSocial(), { kind: 'signup.new', title: 'ชา', closeAt: now + DAY, max: 2, share: false, ch: 0 });
  const id = votes(s)[0]!.id;
  s = run(s, { kind: 'signup.join', id, note: 'หวาน 50%' }, 'one');
  s = run(s, { kind: 'signup.join', id, note: 'ไม่หวาน' }, 'one');
  s = run(s, { kind: 'signup.join', id, note: '' }, 'two');
  expect(refused(s, { kind: 'signup.join', id, note: 'x' }, 'three')).toBe(true);
  const view = votes(s, 'one')[0] as { entries: { note: string; mine: boolean }[]; joined: boolean };
  expect(view.entries.map((e) => [e.note, e.mine])).toEqual([
    ['ไม่หวาน', true],
    ['', false],
  ]);
  s = run(s, { kind: 'signup.leave', id }, 'two');
  s = run(s, { kind: 'signup.join', id, note: 'ok' }, 'three');
  expect((votes(s, 'three')[0] as { entries: unknown[] }).entries).toHaveLength(2);
  expect(refused(s, { kind: 'signup.join', id, note: 'x'.repeat(61) }, 'two')).toBe(true);
});

it('never puts the author of a question in any view', () => {
  let s = run(initialSocial(), { kind: 'ask.new', title: 'ถาม', closeAt: now + DAY, share: false, ch: 0 }, 'one');
  const id = votes(s)[0]!.id;
  s = run(s, { kind: 'ask.post', id, text: 'โบนัสออกเมื่อไหร่' }, 'two');
  s = run(s, { kind: 'ask.post', id, text: 'WFH ได้ไหม' }, 'three');
  s = run(s, { kind: 'ask.like', id, q: 2, on: true }, 'one');
  s = run(s, { kind: 'ask.like', id, q: 2, on: true }, 'two');
  s = run(s, { kind: 'ask.like', id, q: 1, on: true }, 'two');
  for (const viewer of ['one', 'two', 'three', 'nobody']) {
    const text = JSON.stringify(viewSocial(s, viewer, now));
    expect(text).not.toMatch(/"uid":"(two|three)"/);
    expect(text).not.toContain('ชื่อ-two');
    expect(text).not.toContain('ชื่อ-three');
  }
  const q = (votes(s, 'two')[0] as { questions: { id: number; likes: number; mine: boolean }[] }).questions;
  expect(q.map((x) => [x.id, x.likes, x.mine])).toEqual([
    [2, 2, false],
    [1, 1, true],
  ]);
  expect(votes(s, 'one')[0]!.own).toBe(true);
  // the author deletes their own; the creator may delete any; a stranger may not
  expect(refused(s, { kind: 'ask.del', id, q: 1 }, 'three')).toBe(true);
  expect((votes(run(s, { kind: 'ask.del', id, q: 1 }, 'two'))[0] as { questions: unknown[] }).questions).toHaveLength(
    1,
  );
  expect((votes(run(s, { kind: 'ask.del', id, q: 2 }, 'one'))[0] as { questions: unknown[] }).questions).toHaveLength(
    1,
  );
  // at most 5 questions each
  for (let i = 0; i < 4; i++) s = run(s, { kind: 'ask.post', id, text: `q${i}` }, 'three');
  expect(refused(s, { kind: 'ask.post', id, text: 'more' }, 'three')).toBe(true);
});

it('lets the creator or staff close early or delete; others cannot', () => {
  const s = run(initialSocial(), choice());
  const id = votes(s)[0]!.id;
  expect(refused(s, { kind: 'vote.close', id }, 'two')).toBe(true);
  expect(refused(s, { kind: 'vote.del', id }, 'two')).toBe(true);
  expect(votes(run(s, { kind: 'vote.close', id }, 'two', now, true))[0]!.closedAt).toBe(now);
  expect(votes(run(s, { kind: 'vote.close', id }, 'one'))[0]!.closedAt).toBe(now);
  expect(votes(run(s, { kind: 'vote.del', id }, 'one'))).toEqual([]);
});

it('forgets a person: their votes, sign-ups, questions, likes and items', () => {
  let s = run(initialSocial(), choice(), 'one');
  const c = votes(s)[0]!.id;
  s = run(s, { kind: 'signup.new', title: 'ชา', closeAt: now + DAY, share: false, ch: 0 }, 'one');
  s = run(s, { kind: 'ask.new', title: 'ถาม', closeAt: now + DAY, share: false, ch: 0 }, 'one');
  const [a, g] = votes(s).map((x) => x.id);
  s = run(s, { kind: 'choice.pick', id: c, opt: 1, on: true }, 'two');
  s = run(s, { kind: 'signup.join', id: g!, note: 'x' }, 'two');
  s = run(s, { kind: 'ask.post', id: a!, text: 'q' }, 'two');
  s = run(s, { kind: 'ask.like', id: a!, q: 1, on: true }, 'three');
  const erased = eraseSocial(s, 'two');
  expect(JSON.stringify(erased.votes)).not.toContain('two');
  expect(votes(erased, 'one')).toHaveLength(3);
  expect(votes(eraseSocial(s, 'one'))).toEqual([]);
});

it('old saved state without votes still works', () => {
  const { votes: _drop, ...old } = initialSocial();
  expect(viewSocial(old as SocialState, 'one', now).votes).toEqual([]);
  expect(votes(run(old as SocialState, choice()))).toHaveLength(1);
});

it('lets the creator delete a closed item, and counts closed items toward the person cap', () => {
  let s = run(initialSocial(), choice());
  const id = votes(s)[0]!.id;
  const later = now + DAY + 1;
  expect(votes(run(s, { kind: 'vote.del', id }, 'one', later), 'one', later)).toEqual([]);
  expect(refused(s, { kind: 'vote.del', id }, 'two', later)).toBe(true);
  s = initialSocial();
  for (let i = 0; i < 8; i++) {
    s = run(s, choice(), 'one');
    s = run(s, { kind: 'vote.close', id: votes(s)[0]!.id }, 'one');
  }
  expect(refused(s, choice(), 'one')).toBe(true);
});

it('shows one open choice vote on the map: its maker or staff turn it on and off, one at a time', () => {
  let s = run(initialSocial(), choice(), 'one');
  s = run(s, choice({ title: 'ที่สอง' }), 'two');
  const [second, first] = votes(s).map((x) => x.id) as [number, number];
  expect(viewSocial(s, 'three', now).mapVote).toBeUndefined();
  // somebody who did not make it, and is not staff, cannot
  expect(refused(s, { kind: 'vote.map', id: first, on: true }, 'three')).toBe(true);
  s = run(s, { kind: 'vote.map', id: first, on: true }, 'one');
  expect(viewSocial(s, 'three', now).mapVote).toBe(first);
  // turning another on replaces it
  s = run(s, { kind: 'vote.map', id: second, on: true }, 'three', now, true);
  expect(viewSocial(s, 'one', now).mapVote).toBe(second);
  // turning off a vote that is not the one shown changes nothing; the right one, by its maker, clears it
  expect(run(s, { kind: 'vote.map', id: first, on: false }, 'one').mapVote).toBe(second);
  expect(refused(s, { kind: 'vote.map', id: second, on: false }, 'one')).toBe(true);
  expect(viewSocial(run(s, { kind: 'vote.map', id: second, on: false }, 'two'), 'one', now)).not.toHaveProperty(
    'mapVote',
  );
});

it('only a choice vote that is still open can be put on the map', () => {
  let s = run(initialSocial(), choice(), 'one');
  s = run(s, { kind: 'signup.new', title: 'ชา', closeAt: now + DAY, share: false, ch: 0 }, 'one');
  const [signup, pick] = votes(s).map((x) => x.id) as [number, number];
  expect(refused(s, { kind: 'vote.map', id: signup, on: true }, 'one')).toBe(true);
  expect(refused(s, { kind: 'vote.map', id: 999, on: true }, 'one')).toBe(true);
  s = run(s, { kind: 'vote.map', id: pick, on: true }, 'one');
  // closing keeps the card (it shows the result for a while); it is gone once the vote is deleted or forgotten
  const closed = run(s, { kind: 'vote.close', id: pick }, 'one');
  expect(closed.mapVote).toBe(pick);
  expect(refused(closed, { kind: 'vote.map', id: pick, on: true }, 'one')).toBe(true);
  expect(run(s, { kind: 'vote.del', id: pick }, 'one').mapVote).toBeUndefined();
  expect(eraseSocial(s, 'one').mapVote).toBeUndefined();
  expect(tickSocial(s, now + 15 * DAY + DAY).mapVote).toBeUndefined();
});

it('reads state saved before the map card existed, and the schema takes only the new message shape', () => {
  const old = initialSocial();
  expect(old.mapVote).toBeUndefined();
  expect(viewSocial(old, 'one', now)).not.toHaveProperty('mapVote');
  const ok = (a: unknown) => v.safeParse(SpaceClientSchema, { v: 1, t: 'social', action: a }).success;
  expect(ok({ kind: 'vote.map', id: 3, on: true })).toBe(true);
  expect(ok({ kind: 'vote.map', id: 3 })).toBe(false);
  expect(ok({ kind: 'vote.map', id: 0, on: true })).toBe(false);
  expect(ok({ kind: 'vote.map', id: 3, on: true, extra: 1 })).toBe(false);
});

it('keeps personalized vote flags and ordering identical for indexed and unindexed members', () => {
  const base = { name: 'host', uid: 'one', at: now, closeAt: now + DAY, title: 'test' };
  const state = initialSocial();
  state.votes = [
    { ...base, id: 1, type: 'signup', max: 3, entries: [{ name: 'member', uid: 'two', note: '', at: now }] },
    {
      ...base,
      id: 2,
      type: 'ask',
      next: 3,
      questions: [
        { id: 1, uid: 'two', text: 'first', at: now, likes: [] },
        { id: 2, uid: 'one', text: 'second', at: now, likes: ['two'] },
      ],
    },
    {
      ...base,
      id: 3,
      type: 'choice',
      multi: false,
      named: false,
      open: true,
      options: [
        { id: 1, name: 'a', by: 'one', byName: 'host' },
        { id: 2, name: 'b', by: 'two', byName: 'member' },
      ],
      ballots: [],
    },
  ];
  const views = prepareSocialViews(state, now, undefined, undefined, (vote) => ({
    order: vote.type === 'ask' ? [1, 0] : [],
    flags(uid) {
      if (uid === 'three') return;
      if (vote.type === 'signup') return Uint8Array.of(uid === 'two' ? 1 : 0);
      return uid === 'two' ? Uint8Array.of(1, 2) : Uint8Array.of(0, 1);
    },
  }));
  for (const uid of ['one', 'two', 'three', 'one']) expect(views(uid)).toEqual(viewSocial(state, uid, now));
});

const open = (over: Partial<Extract<SocialAction, { kind: 'choice.new' }>> = {}) => choice({ open: true, ...over });
type Opt = { id: number; name: string; by?: string; mine?: boolean };
const opts = (s: SocialState, uid = 'one') => (votes(s, uid)[0] as { options: Opt[] }).options;

it('needs two options unless others may add more', () => {
  expect(refused(initialSocial(), choice({ options: [{ name: 'ส้มตำ' }] }))).toBe(true);
  const s = run(initialSocial(), open({ options: [{ name: 'ส้มตำ' }] }));
  expect(votes(s)[0]).toMatchObject({ type: 'choice', open: true });
  expect(votes(run(initialSocial(), choice()))[0]).not.toHaveProperty('open');
});

it('lets any member add an option while the vote is open, with the adder named only for a named vote', () => {
  let s = run(initialSocial(), open());
  const id = votes(s)[0]!.id;
  s = run(s, { kind: 'choice.add', id, name: 'ก๋วยเตี๋ยว  เรือ', link: 'https://example.com/a' }, 'two');
  const added = opts(s, 'one').find((o) => o.id === 4)!;
  expect(added).toMatchObject({ name: 'ก๋วยเตี๋ยว  เรือ', by: 'ชื่อ-two' });
  expect(opts(s, 'two').find((o) => o.id === 4)!.mine).toBe(true);
  expect(opts(s, 'one').find((o) => o.id === 4)!.mine).toBeUndefined();
  expect(JSON.stringify(votes(s))).not.toContain('"two"');
  // an anonymous vote does not say who added an option
  const anon = run(initialSocial(), open({ named: false }));
  const t = run(anon, { kind: 'choice.add', id: votes(anon)[0]!.id, name: 'ใหม่' }, 'two');
  expect(opts(t, 'one').find((o) => o.id === 4)!.by).toBeUndefined();
  expect(opts(t, 'two').find((o) => o.id === 4)!.mine).toBe(true);
  // and the new option can be voted for
  s = run(s, { kind: 'choice.pick', id, opt: 4, on: true }, 'one');
  expect(opts(s).find((o) => o.id === 4)).toMatchObject({ count: 1, voted: true });
});

it('refuses added options that repeat one (ignoring case and spaces), that come too late, or to a closed vote', () => {
  let s = run(initialSocial(), open({ options: [{ name: 'Pad Thai' }, { name: 'ส้มตำ' }] }));
  const id = votes(s)[0]!.id;
  expect(refused(s, { kind: 'choice.add', id, name: '  pad   THAI ' }, 'two')).toBe(true);
  expect(refused(s, { kind: 'choice.add', id, name: 'ส้มตำ' }, 'two')).toBe(true);
  // a vote that was not made open takes no additions
  const plain = run(initialSocial(), choice());
  expect(refused(plain, { kind: 'choice.add', id: votes(plain)[0]!.id, name: 'ใหม่' }, 'two')).toBe(true);
  // 20 at most
  // (five each from two members, the rest from the maker, who has no personal limit)
  for (let i = 0; i < 18; i++)
    s = run(s, { kind: 'choice.add', id, name: `ข้อ ${i}` }, i < 5 ? 'two' : i < 10 ? 'three' : 'one');
  expect(opts(s)).toHaveLength(20);
  expect(refused(s, { kind: 'choice.add', id, name: 'เกิน' }, 'two')).toBe(true);
  // closed
  const closed = run(s, { kind: 'vote.close', id });
  expect(refused(closed, { kind: 'choice.add', id, name: 'สาย' }, 'two')).toBe(true);
});

it('lets the adder drop their option only while it has no votes; the maker and staff drop any', () => {
  let s = run(initialSocial(), open());
  const id = votes(s)[0]!.id;
  s = run(s, { kind: 'choice.add', id, name: 'ใหม่' }, 'two');
  expect(refused(s, { kind: 'choice.drop', id, opt: 4 }, 'three')).toBe(true);
  expect(refused(s, { kind: 'choice.drop', id, opt: 1 }, 'two')).toBe(true);
  const voted = run(s, { kind: 'choice.pick', id, opt: 4, on: true }, 'three');
  expect(refused(voted, { kind: 'choice.drop', id, opt: 4 }, 'two')).toBe(true);
  expect(opts(run(s, { kind: 'choice.drop', id, opt: 4 }, 'two'))).toHaveLength(3);
  // the maker drops any, and the ballots on it go with it
  const gone = run(voted, { kind: 'choice.drop', id, opt: 4 }, 'one');
  expect(opts(gone).map((o) => o.id)).toEqual([1, 2, 3]);
  expect((votes(gone)[0] as { voters: number }).voters).toBe(0);
  // staff may drop an original option
  expect(opts(run(voted, { kind: 'choice.drop', id, opt: 1 }, 'three', now, true)).map((o) => o.id)).toEqual([2, 3, 4]);
  expect(refused(voted, { kind: 'choice.drop', id, opt: 1 }, 'three')).toBe(true);
});

it('keeps option ids stable and unique after drops', () => {
  let s = run(initialSocial(), open());
  const id = votes(s)[0]!.id;
  s = run(s, { kind: 'choice.add', id, name: 'สี่' }, 'two');
  s = run(s, { kind: 'choice.add', id, name: 'ห้า' }, 'two');
  s = run(s, { kind: 'choice.pick', id, opt: 5, on: true }, 'three');
  s = run(s, { kind: 'choice.drop', id, opt: 4 }, 'one');
  s = run(s, { kind: 'choice.add', id, name: 'หก' }, 'two');
  expect(opts(s).map((o) => [o.id, o.name])).toEqual([
    [1, 'ส้มตำ'],
    [2, 'ชาบู'],
    [3, 'ข้าวมันไก่'],
    [5, 'ห้า'],
    [6, 'หก'],
  ]);
  // the pick on 5 still means "ห้า"
  expect(opts(s).find((o) => o.id === 5)).toMatchObject({ count: 1 });
  // the last option cannot be dropped
  let one = run(initialSocial(), open({ options: [{ name: 'เดียว' }] }));
  expect(refused(one, { kind: 'choice.drop', id: votes(one)[0]!.id, opt: 1 })).toBe(true);
  one = run(one, { kind: 'choice.add', id: votes(one)[0]!.id, name: 'สอง' }, 'two');
  expect(opts(run(one, { kind: 'choice.drop', id: votes(one)[0]!.id, opt: 1 }))).toHaveLength(1);
});

it('reads votes saved without open, and forgets the options an erased person added', () => {
  let s = run(initialSocial(), open());
  const id = votes(s)[0]!.id;
  const saved = JSON.parse(JSON.stringify(s)) as SocialState;
  const old = JSON.parse(JSON.stringify(run(initialSocial(), choice()))) as SocialState;
  expect(votes(old)[0]).not.toHaveProperty('open');
  expect(refused(old, { kind: 'choice.add', id: votes(old)[0]!.id, name: 'ใหม่' }, 'two')).toBe(true);
  expect(votes(saved)[0]).toMatchObject({ open: true });
  s = run(s, { kind: 'choice.add', id, name: 'ของสอง' }, 'two');
  s = run(s, { kind: 'choice.pick', id, opt: 4, on: true }, 'three');
  const erased = eraseSocial(s, 'two');
  expect(opts(erased).map((o) => o.id)).toEqual([1, 2, 3]);
  expect((votes(erased)[0] as { voters: number }).voters).toBe(0);
});

it('takes the new messages through the schema', () => {
  const ok = (a: unknown) => v.safeParse(SpaceClientSchema, { v: 1, t: 'social', action: a }).success;
  expect(ok({ kind: 'choice.add', id: 1, name: 'ใหม่', link: 'https://example.com' })).toBe(true);
  expect(ok({ kind: 'choice.add', id: 1, name: '' })).toBe(false);
  expect(ok({ kind: 'choice.add', id: 1, name: 'x'.repeat(61) })).toBe(false);
  expect(ok({ kind: 'choice.add', id: 1, name: 'x', link: 'http://example.com' })).toBe(false);
  expect(ok({ kind: 'choice.drop', id: 1, opt: 12 })).toBe(true);
  expect(ok({ kind: 'choice.drop', id: 1 })).toBe(false);
});

it('never gives a dropped option id again, even the highest one', () => {
  let s = run(initialSocial(), open());
  const id = votes(s)[0]!.id;
  s = run(s, { kind: 'choice.add', id, name: 'สี่' }, 'two');
  s = run(s, { kind: 'choice.drop', id, opt: 4 }, 'one');
  s = run(s, { kind: 'choice.add', id, name: 'ห้า' }, 'two');
  expect(opts(s).map((o) => o.id)).toEqual([1, 2, 3, 5]);
  // a vote saved before the counter existed starts from its highest id
  const saved = JSON.parse(JSON.stringify(run(initialSocial(), open()))) as SocialState;
  delete (saved.votes![0] as { next?: number }).next;
  const added = run(saved, { kind: 'choice.add', id: saved.votes![0]!.id, name: 'สี่' }, 'two');
  expect(opts(added).map((o) => o.id)).toEqual([1, 2, 3, 4]);
});

it('limits what one member adds, but not the maker, and sees through look-alike names', () => {
  let s = run(initialSocial(), open());
  const id = votes(s)[0]!.id;
  for (let i = 0; i < 5; i++) s = run(s, { kind: 'choice.add', id, name: `ข้อ ${i}` }, 'two');
  expect(refused(s, { kind: 'choice.add', id, name: 'อีกข้อ' }, 'two')).toBe(true);
  expect(refused(s, { kind: 'choice.add', id, name: 'อีกข้อ' }, 'three')).toBe(false);
  expect(refused(s, { kind: 'choice.add', id, name: 'อีกข้อ' }, 'one')).toBe(false);
  // full-width letters, zero-width characters and case do not make a second option
  const t = run(initialSocial(), open({ options: [{ name: 'Pizza' }] }));
  const tid = votes(t)[0]!.id;
  expect(refused(t, { kind: 'choice.add', id: tid, name: 'Ｐｉｚｚａ' }, 'two')).toBe(true);
  expect(refused(t, { kind: 'choice.add', id: tid, name: 'Pi\u200Bzza' }, 'two')).toBe(true);
  expect(refused(t, { kind: 'choice.add', id: tid, name: '\u200B' }, 'two')).toBe(true);
});
