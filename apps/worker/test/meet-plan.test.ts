import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import {
  MEET_PLAN_KEEP_MS,
  type MeetPlan,
  type MeetPlanInfo,
  type MeetPlanRequest,
} from '@tangwong/protocol/meet-plan';
import { dayOf, plusDays } from '@tangwong/protocol/task-logic';
import { beforeEach, expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { migrateHouse } from '../src/space-schema';
import { api, json, setSchemaBefore, signup, waitFor } from './helpers';
import { type Client, card, crew, kit, sql } from './task-helpers';

/* From a meeting to the task board (ADR 0051), in a real house with a stand-in for the assistant. */

type Task = {
  clips: number[];
  op: string;
  card?: number;
  who?: number[];
  name?: string;
  title?: string;
  text: string;
  due?: string;
  stage?: string;
  verdict?: string;
};
interface Asked {
  format: string;
  clips: { id: number; speaker: number; text: string }[];
  people: { id: number; name: string }[];
  cards: { id: number; title: string; who: number[]; stage: string; due: string }[];
}
/** What the assistant says to each request, by order. A number is a failure of the service. */
let answers: (((r: Asked) => Task[] | Promise<Task[]>) | number)[] = [];
let asked: Asked[] = [];
beforeEach(() => {
  answers = [];
  asked = [];
});

const house = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));
const SEATED = { status: 'free', mic: false, cam: false, share: false, sit: true, lock: false, call: false } as const;
const assistant = {
  async fetch(_url: RequestInfo, init?: RequestInit) {
    const request = JSON.parse(String(init!.body)) as Asked;
    asked.push(request);
    const answer = answers.shift() ?? 503;
    if (typeof answer === 'number') return new Response(null, { status: answer });
    const tasks = (await answer(request)).map((t) => ({
      card: 0,
      who: [],
      name: '',
      title: '',
      due: '',
      stage: '',
      verdict: 'ok',
      ...t,
    }));
    return Response.json({ tasks, partial: false });
  },
};

/** Three people, a board of the first two, the assistant in place, and everybody in the meeting room. */
async function meeting(over: Record<string, unknown> = {}) {
  const { people, house: id, cs } = await crew(3);
  const [ton, praew, boy] = people as [(typeof people)[0], (typeof people)[0], (typeof people)[0]];
  let self!: SpaceDO;
  await runInDurableObject(house(id), (o: SpaceDO) => {
    self = o;
    Reflect.set(o, 'env', { ...env, SPEECH: assistant });
  });
  const b = await kit(cs[0], 'งานทีม', { members: [praew.uid], vis: 'members', ...over });
  const [todo, doing, , done] = b.lists as [number, number, number, number];
  const login = await card(cs[0], doing, 'แก้หน้าเข้าสู่ระบบ', { who: [ton.uid] });
  const mail = await card(cs[0], doing, 'ทำระบบส่งอีเมล', { who: [praew.uid] });
  const sids: number[] = [];
  for (const c of cs) {
    c.send({ t: 'state', zone: 'meet', ...SEATED });
    // one person sits down at a time, so the next new connection in the room is theirs
    sids.push((await c.next('state', (m) => m.zone === 'meet' && !sids.includes(m.sid))).sid);
  }
  const http = (who: number, body: Record<string, unknown>) =>
    api(`/api/houses/${id}/meet-plan`, { cookie: people[who]!.cookie, body });
  // straight to the house: the route takes 30 requests a minute from one person, and the people here are the same ones
  const ask = async (who: number, body: Record<string, unknown>) => {
    const r = await house(id).meetPlan(people[who]!.uid, body as MeetPlanRequest);
    return typeof r === 'string' ? Response.json({ error: r }, { status: 409 }) : Response.json(r);
  };
  const info = (who: number, extra = {}) => json<MeetPlanInfo>(ask(who, { action: 'info', room: 'meet', ...extra }));
  const plan = (who: number, n: number) => json<MeetPlan>(ask(who, { action: 'get', plan: n }));
  const link = (who: number, mode: string, board = b.id) =>
    ask(who, { action: 'link', room: 'meet', sid: sids[who], board, mode });
  const run = (who = 0) => ask(who, { action: 'run', room: 'meet', sid: sids[who] });
  /** Wait until the newest plan is not being made any more. */
  const settled = async (who = 0) => {
    const { id: newest } = await waitFor(
      async () =>
        (
          await sql<{ id: number; state: string }>(id, 'SELECT id, state FROM meet_plans ORDER BY id DESC LIMIT 1')
        ).filter((p) => !['wait', 'run'].includes(p.state))[0],
    );
    return plan(who, newest);
  };
  let clock = Date.now() - 1_200_000;
  /** Somebody says something. Answers with the day after it, in Thailand: what "tomorrow" means in those words. */
  const say = async (who: number, text: string, room = 'meet') => {
    clock += 20_000;
    await sql(
      id,
      'INSERT INTO meeting_speech(room, uid, name, text, at, clip) VALUES (?, ?, ?, ?, ?, ?)',
      room,
      people[who]!.uid,
      'x',
      text,
      clock,
      crypto.randomUUID(),
    );
    return plusDays(dayOf(clock), 1);
  };
  return {
    id,
    /** The house itself, for what happens inside it while the assistant is reading. */
    self,
    cs,
    people,
    ton,
    praew,
    boy,
    b,
    todo,
    doing,
    done,
    login,
    mail,
    sids,
    http,
    ask,
    info,
    plan,
    link,
    run,
    settled,
    say,
  };
}

const rows = (id: string, card: number) =>
  sql<{ list: number; title: string; due: string; done: number; arch: number | null; descr: string }>(
    id,
    'SELECT list, title, due, done, arch, descr FROM tk_cards WHERE id = ?',
    card,
  ).then((r) => r[0]!);
const who = async (id: string, card: number) =>
  (await sql<{ uid: string }>(id, 'SELECT uid FROM tk_card_members WHERE card = ? ORDER BY uid', card)).map(
    (r) => r.uid,
  );
const comments = async (id: string, card: number) =>
  (
    await sql<{ text: string }>(
      id,
      "SELECT text FROM tk_comments WHERE card = ? AND uid = 'sys:meet' ORDER BY id",
      card,
    )
  ).map((r) => r.text);
const number = (r: Asked, title: string) => r.cards.find((c) => c.title === title)!.id;
const person = (r: Asked, name: string) => r.people.find((p) => p.name === name)!.id;
const text = async (r: Response | Promise<Response>) => ((await (await r).json()) as { error: string }).error;

/**
 * A meeting with a finished card, a problem, new work with a date, and something that is only a question. Answers with
 * the date. It was said some minutes ago, so right after midnight its "tomorrow" is today.
 */
async function talk(m: Awaited<ReturnType<typeof meeting>>) {
  await m.say(0, 'หน้าเข้าสู่ระบบแก้เสร็จแล้วครับ');
  await m.say(1, 'ระบบส่งอีเมลติดปัญหาค่ะโดเมนโดนบล็อก');
  await m.say(0, 'แพรวทำป้ายงานวิ่งด้วยนะภายในพรุ่งนี้');
  const tomorrow = await m.say(1, 'ได้ค่ะ');
  await m.say(0, 'แล้วใครจะจองห้องประชุมใหญ่ดี');
  answers.push((r) => [
    { clips: [1], op: 'done', card: number(r, 'แก้หน้าเข้าสู่ระบบ'), text: 'แก้หน้าเข้าสู่ระบบเสร็จแล้ว', stage: 'done' },
    { clips: [2], op: 'blocked', card: number(r, 'ทำระบบส่งอีเมล'), text: 'ระบบส่งอีเมลติดปัญหา โดเมนโดนบล็อก' },
    {
      clips: [3, 4],
      op: 'new',
      title: 'ทำป้ายงานวิ่ง',
      text: 'ทำป้ายงานวิ่งให้ทันพรุ่งนี้',
      name: 'แพรว',
      who: [person(r, 'แพรว')],
      due: 'ภายในพรุ่งนี้',
      stage: 'todo',
    },
    { clips: [5], op: 'new', title: 'จองห้องประชุมใหญ่', text: 'จองห้องประชุมใหญ่', stage: 'todo' },
  ]);
  return tomorrow;
}

it('links a room only for members of the board in the room, and by itself only for its admins', async () => {
  const m = await meeting();
  expect((await m.info(0)).link).toBeNull();
  expect((await m.info(0)).boards).toMatchObject([{ id: m.b.id, name: 'งานทีม', admin: true }]);
  expect((await m.info(1)).boards).toMatchObject([{ id: m.b.id, admin: false }]);
  expect((await m.info(2)).boards).toEqual([]);
  expect(await text(m.link(2, 'ask'))).toBe('not_board_member');
  expect(await text(m.link(1, 'auto'))).toBe('not_board_admin');
  expect(await text(m.link(0, 'auto', 999))).toBe('not_board_member');
  expect(await text(m.run())).toBe('no_link');
  // somebody else's connection is not mine
  const other = await m.http(0, { action: 'link', room: 'meet', sid: m.sids[1], board: m.b.id, mode: 'ask' });
  expect([other.status, await text(other)]).toEqual([403, 'not_in_room']);
  const early = await m.http(0, { action: 'run', room: 'meet', sid: m.sids[0] });
  expect([early.status, await text(early)]).toEqual([409, 'no_link']);
  expect(await text(m.ask(0, { action: 'info', room: 'rm9999' }))).toBe('not_allowed');
  for (const bad of [{}, { action: 'info' }, { action: 'link', room: 'meet', sid: 0, board: 1, mode: 'auto' }])
    expect((await m.http(0, bad)).status).toBe(400);
  // somebody from another house gets nowhere near it
  const stranger = await signup('คนนอก');
  const from = { cookie: stranger.cookie, body: { action: 'info', room: 'meet' } };
  expect((await api(`/api/houses/${m.id}/meet-plan`, from)).status).toBe(403);

  expect((await m.link(1, 'ask')).status).toBe(200);
  await m.cs[2].next('mt.plan');
  expect((await m.info(1)).link).toEqual({
    mode: 'ask',
    board: { id: m.b.id, name: 'งานทีม', color: expect.any(String) },
    mine: true,
  });
  // a members-only board stays a secret, but not that the room is linked
  expect((await m.info(2)).link).toEqual({ mode: 'ask', mine: false });
  expect(await text(m.ask(2, { action: 'unlink', room: 'meet', sid: m.sids[2] }))).toBe('not_board_member');
  expect((await m.link(0, 'auto')).status).toBe(200);
  expect((await m.info(1)).link).toMatchObject({ mode: 'auto', mine: true });
  // the cards of whoever is speaking
  expect((await m.info(1, { who: m.ton.uid })).cards).toMatchObject([
    { id: m.login.id, title: 'แก้หน้าเข้าสู่ระบบ', stage: 'doing' },
  ]);
  expect((await m.info(2, { who: m.ton.uid })).cards).toBeUndefined();
  expect((await m.ask(1, { action: 'unlink', room: 'meet', sid: m.sids[1] })).status).toBe(200);
  expect((await m.info(0)).link).toBeNull();
});

it('puts the certain changes on the board by itself, leaves the rest for a person, and takes everything back', async () => {
  const m = await meeting();
  expect((await m.link(0, 'auto')).status).toBe(200);
  const tomorrow = await talk(m);
  expect((await m.run()).status).toBe(200);
  const plan = await m.settled();
  expect(asked[0]).toMatchObject({ format: 'tasks' });
  // somebody who neither is on the board, nor spoke, nor was called stays out of what leaves the house
  expect(asked[0]!.people.map((p) => p.name).sort()).toEqual(['ต้น', 'แพรว']);
  expect(asked[0]!.clips.map((c) => c.text)).toContain('ได้ค่ะ');
  expect(JSON.stringify(asked[0])).not.toContain(m.ton.uid);
  expect(plan).toMatchObject({ state: 'ready', mode: 'auto', on: 3, open: 1, check: 1, boardName: 'งานทีม' });
  expect(plan.items.map((i) => [i.op, i.state, i.sure])).toEqual([
    ['done', 'on', true],
    ['blocked', 'on', true],
    ['new', 'on', true],
    ['new', 'open', false],
  ]);
  expect(plan.items[3]).toMatchObject({ title: 'จองห้องประชุมใหญ่', why: ['nobody'], who: [] });
  expect(plan.items[0]!.heard[0]).toMatchObject({ uid: m.ton.uid, text: 'หน้าเข้าสู่ระบบแก้เสร็จแล้วครับ' });

  // finished, in the last column
  expect(await rows(m.id, m.login.id)).toMatchObject({ list: m.done, done: 1 });
  expect(plan.items[0]!.from).toMatchObject({ stage: 'doing' });
  // stuck: a label and what was said
  const label = await sql<{ name: string }>(
    m.id,
    'SELECT l.name FROM tk_card_labels c JOIN tk_labels l ON l.id = c.label WHERE c.card = ?',
    m.mail.id,
  );
  expect(label).toEqual([{ name: 'ติดปัญหา' }]);
  const [said] = await comments(m.id, m.mail.id);
  expect(said).toMatch(/^ระบบส่งอีเมลติดปัญหา โดเมนโดนบล็อก\nจากประชุม ห้องประชุม · .+ น\. · แพรว$/);
  // new work for the person who was asked, with a date and where it came from, but nobody's exact words
  const made = plan.items[2]!.card!;
  expect(await rows(m.id, made)).toMatchObject({ title: 'ทำป้ายงานวิ่ง', due: tomorrow, list: m.todo });
  expect((await rows(m.id, made)).descr).toMatch(/^ทำป้ายงานวิ่งให้ทันพรุ่งนี้\nจากประชุม ห้องประชุม · /);
  expect(await who(m.id, made)).toEqual([m.praew.uid]);
  // she hears about her new card from the assistant
  m.cs[1].send({ t: 'tk.notices' });
  const { items: notices } = await m.cs[1].next('tk.notices', (x) => x.items.some((k) => k.card === made));
  expect(notices.find((k) => k.card === made)).toMatchObject({ actor: 'sys:meet' });

  // the open line: a person is chosen, and it goes on too
  const fixed = await json<MeetPlan>(
    m.ask(0, {
      action: 'apply',
      plan: plan.id,
      items: [{ n: 4, on: true, title: 'จองห้องใหญ่ชั้น 3', who: [m.ton.uid], stage: 'doing' }],
    }),
  );
  expect(fixed).toMatchObject({ state: 'done', on: 4, open: 0 });
  expect(await rows(m.id, fixed.items[3]!.card!)).toMatchObject({ title: 'จองห้องใหญ่ชั้น 3', list: m.doing });

  const back = await json<MeetPlan>(m.ask(1, { action: 'undo', plan: plan.id }));
  expect(back.items.map((i) => i.state)).toEqual(['undone', 'undone', 'undone', 'undone']);
  expect(await rows(m.id, m.login.id)).toMatchObject({ list: m.doing, done: 0 });
  expect(await comments(m.id, m.mail.id)).toEqual([]);
  expect(await sql(m.id, 'SELECT 1 FROM tk_card_labels WHERE card = ?', m.mail.id)).toEqual([]);
  expect((await rows(m.id, made)).arch).not.toBeNull();
  // and on again
  const again = await json<MeetPlan>(m.ask(0, { action: 'apply', plan: plan.id, items: [{ n: 1, on: true }] }));
  expect(again.items[0]).toMatchObject({ state: 'on' });
  expect(await rows(m.id, m.login.id)).toMatchObject({ list: m.done, done: 1 });
});

it('waits for a person when the room asks for it, applies only what was ticked, and leaves later work alone', async () => {
  const m = await meeting();
  await m.link(1, 'ask');
  await talk(m);
  await m.run(1);
  const plan = await m.settled(1);
  expect(plan).toMatchObject({ state: 'ready', on: 0, open: 4, check: 1 });
  expect(await rows(m.id, m.login.id)).toMatchObject({ list: m.doing, done: 0 });
  expect(await comments(m.id, m.mail.id)).toEqual([]);
  // not on the board, not in the plan: he spoke in the room, but the board is not his
  expect(await text(m.ask(2, { action: 'get', plan: plan.id }))).toBe('no_plan');
  expect((await m.info(2)).plans).toEqual([]);
  // a member may not bring somebody new onto the board; its admin may
  const boy = [{ n: 3, on: true, who: [m.boy.uid] }];
  expect(await text(m.ask(1, { action: 'apply', plan: plan.id, items: boy }))).toBe('not_board_admin');
  const items = [{ n: 1, on: true }, { n: 2, on: false }, ...boy, { n: 4, on: true, card: m.mail.id }];
  const after = await json<MeetPlan>(m.ask(0, { action: 'apply', plan: plan.id, items }));
  expect(after.items.map((i) => i.state)).toEqual(['on', 'off', 'on', 'on']);
  expect(after.members.map((x) => x.uid)).toContain(m.boy.uid);
  // the card of the first line goes to a board of his own under another name: the plan shows the title it had here
  const own = await kit(m.cs[0], 'ของต้น', { vis: 'members' });
  m.cs[0].send({ t: 'tk.card.move', id: m.login.id, list: own.lists[0]! });
  await m.cs[0].next('tk.card', (x) => x.card.id === m.login.id && x.card.board === own.id);
  m.cs[0].send({ t: 'tk.card.edit', id: m.login.id, title: 'เรื่องเงินเดือน' });
  await m.cs[0].next('tk.card', (x) => x.card.title === 'เรื่องเงินเดือน');
  expect((await m.plan(1, plan.id)).items[0]).toMatchObject({ card: m.login.id, title: 'แก้หน้าเข้าสู่ระบบ' });
  m.cs[0].send({ t: 'tk.card.move', id: m.login.id, list: m.done });
  await m.cs[0].next('tk.card', (x) => x.card.id === m.login.id && x.card.board === m.b.id);
  expect((await m.plan(1, plan.id)).items[0]).toMatchObject({ title: 'เรื่องเงินเดือน' });
  // pointed at a card that is there: no second one, a comment on it
  expect(after.items[3]).toMatchObject({ card: m.mail.id, title: 'ทำระบบส่งอีเมล', op: 'progress' });
  expect(await comments(m.id, m.mail.id)).toEqual([expect.stringMatching(/^จองห้องประชุมใหญ่\n/)]);

  // somebody goes on with the cards; taking back leaves what they did
  const made = after.items[2]!.card!;
  m.cs[0].send({ t: 'tk.card.edit', id: made, title: 'ทำป้ายงานวิ่งสามผืน' });
  await m.cs[0].next('tk.card', (x) => x.card.title === 'ทำป้ายงานวิ่งสามผืน');
  m.cs[0].send({ t: 'tk.card.move', id: m.login.id, list: m.todo });
  await m.cs[0].next('tk.card', (x) => x.card.id === m.login.id && x.card.list === m.todo);
  const back = await json<MeetPlan>(m.ask(0, { action: 'undo', plan: plan.id, n: 3 }));
  expect(back.items[2]).toMatchObject({ state: 'undone', kept: true });
  expect((await rows(m.id, made)).arch).toBeNull();
  // the card that stayed is the one the line is about: ticking it again makes no second one
  const once = await json<MeetPlan>(m.ask(0, { action: 'apply', plan: plan.id, items: [{ n: 3, on: true }] }));
  expect(once.items[2]).toMatchObject({ state: 'on', card: made, title: 'ทำป้ายงานวิ่งสามผืน' });
  expect(await sql(m.id, "SELECT id FROM tk_cards WHERE title LIKE 'ทำป้ายงานวิ่ง%'")).toEqual([{ id: made }]);
  const all = await json<MeetPlan>(m.ask(0, { action: 'undo', plan: plan.id }));
  expect(all.items[0]).toMatchObject({ state: 'undone', kept: true });
  expect(await rows(m.id, m.login.id)).toMatchObject({ list: m.todo });
});

it('starts by itself after a round and after the last person left, and not for speech it has read', async () => {
  const m = await meeting();
  await m.link(0, 'ask');
  const due = async () => (await sql<{ due: number }>(m.id, 'SELECT due FROM meet_links'))[0]!.due;
  const alarm = async () => {
    await sql(m.id, 'UPDATE meet_links SET due = 1 WHERE due > 0');
    await sql(m.id, "UPDATE meet_plans SET next = 1 WHERE state IN ('wait', 'run')");
    await runDurableObjectAlarm(house(m.id));
  };
  // a silent round
  m.cs[0].send({ t: 'mt.start', shuffle: false, secs: 60 });
  await m.cs[0].next('mt', (x) => !!x.meet.standup);
  m.cs[0].send({ t: 'mt.end' });
  await m.cs[0].next('mt', (x) => !x.meet.standup);
  expect(await due()).toBe(0);

  await talk(m);
  m.cs[0].send({ t: 'mt.start', shuffle: false, secs: 60 });
  await m.cs[0].next('mt', (x) => !!x.meet.standup);
  m.cs[0].send({ t: 'mt.end' });
  await m.cs[0].next('mt', (x) => !x.meet.standup);
  expect(await due()).toBeGreaterThan(Date.now() + 20_000);
  await alarm();
  const plan = await m.settled();
  expect(plan.items).toHaveLength(4);
  await m.cs[1].next('mt.plan');

  // nothing new was said: leaving starts nothing
  const out = (c: Client) => c.send({ t: 'state', zone: 'under', ...SEATED, sit: false });
  await m.say(1, 'เดี๋ยวแพรวเช็กโดเมนอีกที');
  out(m.cs[0]);
  out(m.cs[1]);
  await waitFor(
    async () =>
      (await m.info(2)).link &&
      (await sql(m.id, "SELECT 1 FROM meet_links WHERE seen LIKE '%' || ? || '%'", m.praew.uid)).length > 0,
  );
  expect(await due()).toBe(0);
  out(m.cs[2]);
  await waitFor(async () => (await due()) > 0);
  answers.push(() => []);
  await alarm();
  const quiet = await waitFor(async () => (await m.info(1)).plans.find((p) => p.id !== plan.id && p.state === 'empty'));
  expect(quiet).toMatchObject({ open: 0, on: 0 });
  expect(asked.at(-1)!.clips).toEqual([{ id: 1, speaker: 1, text: 'เดี๋ยวแพรวเช็กโดเมนอีกที' }]);
  // she took part, so she can open it from anywhere in the house
  expect((await m.plan(1, quiet.id)).items).toEqual([]);
  expect((await m.info(1)).plans).toHaveLength(2);
});

it('tries again when the assistant is away, says so in the end, and never makes something up', async () => {
  const m = await meeting();
  await m.link(0, 'auto');
  await talk(m);
  const good = answers.pop()!;
  const again = async () => {
    await sql(m.id, "UPDATE meet_plans SET next = 1 WHERE state = 'wait'");
    await runDurableObjectAlarm(house(m.id));
  };
  const state = async () =>
    (await sql<{ state: string; tries: number }>(m.id, 'SELECT state, tries FROM meet_plans'))[0]!;
  answers.push(429, 429, 503, () => [{ clips: [1], op: 'done', card: 99, text: 'x' }]);
  await m.run();
  await waitFor(async () => (await state()).state === 'wait');
  // somebody else's turn does not count as a failure
  expect((await state()).tries).toBe(0);
  expect(await text(m.run())).toBe('plan_busy');
  // … unless it goes on for long: then it counts, and waits as long as after one
  await sql(m.id, 'UPDATE meet_plans SET at = at - 700000');
  for (let i = 1; i <= 5; i++) {
    await again();
    await waitFor(async () => (await state()).state === 'wait' && (await state()).tries === i);
    if (i === 1)
      expect((await sql<{ next: number }>(m.id, 'SELECT next FROM meet_plans'))[0]!.next).toBeGreaterThan(
        Date.now() + 25_000,
      );
  }
  await again();
  await waitFor(async () => (await state()).state === 'fail');
  expect(await rows(m.id, m.login.id)).toMatchObject({ list: m.doing, done: 0 });
  expect((await m.info(0)).plans).toMatchObject([{ state: 'fail', open: 0, on: 0 }]);
  // the button reads the same meeting once more; what was said since is a meeting of its own
  await m.say(1, 'เดี๋ยวแพรวเช็กโดเมนอีกที');
  answers.push(good, () => []);
  await m.run();
  expect(await m.settled()).toMatchObject({ state: 'empty' });
  expect((await m.info(0)).plans).toMatchObject([{ state: 'empty' }, { on: 3, open: 1 }]);
  expect(asked.at(-1)!.clips).toHaveLength(1);
  expect(await text(m.run())).toBe('no_speech');
});

it('reads every meeting again that it could not read, each as the plan it was', async () => {
  const m = await meeting();
  await m.link(0, 'ask');
  const words = ['เดี๋ยวผมจองสนามซ้อมเองครับ', 'เดี๋ยวผมซื้อน้ำดื่มเองครับ'];
  for (const w of words) {
    await m.say(0, w);
    // what five tries without an answer leave
    await sql(
      m.id,
      `INSERT INTO meet_plans(room, board, mode, state, first, last, since, until, at, next, people)
       SELECT room, ?, 'ask', 'fail', id, id, at, at, at, 0, json_array(uid) FROM meeting_speech ORDER BY id DESC LIMIT 1`,
      m.b.id,
    );
    await sql(m.id, 'UPDATE meet_links SET upto = (SELECT MAX(id) FROM meeting_speech)');
  }
  for (const title of ['จองสนามซ้อม', 'ซื้อน้ำดื่ม'])
    answers.push((r) => [
      { clips: [1], op: 'new', title, text: title, name: 'ต้น', who: [person(r, 'ต้น')], stage: 'todo' },
    ]);
  await m.run();
  await waitFor(async () => {
    await sql(m.id, "UPDATE meet_plans SET next = 1 WHERE state = 'wait'");
    await runDurableObjectAlarm(house(m.id));
    return (await sql(m.id, "SELECT 1 FROM meet_plans WHERE state = 'ready'")).length === 2;
  });
  expect(asked.map((r) => r.clips.map((c) => c.text))).toEqual(words.map((w) => [w]));
  expect((await m.plan(0, 1)).items.map((i) => i.title)).toEqual(['จองสนามซ้อม']);
  expect((await m.plan(0, 2)).items.map((i) => i.title)).toEqual(['ซื้อน้ำดื่ม']);
  expect(await text(m.run())).toBe('no_speech');
});

it('counts a step that was lost with the memory of the house, so that it ends too', async () => {
  const m = await meeting();
  await m.link(0, 'ask');
  await talk(m);
  await m.run();
  await m.settled();
  const lost = async (tries: number) => {
    await sql(m.id, "UPDATE meet_plans SET state = 'run', items = '[]', pos = 0, next = 1, tries = ?", tries);
    await runDurableObjectAlarm(house(m.id));
    return (await sql<{ state: string; tries: number }>(m.id, 'SELECT state, tries FROM meet_plans'))[0]!;
  };
  const before = asked.length;
  expect(await lost(0)).toEqual({ state: 'wait', tries: 1 });
  expect((await lost(5)).state).toBe('fail');
  expect(asked).toHaveLength(before);
});

it('does not use an answer about somebody who asked to be forgotten while it was on its way', async () => {
  const m = await meeting();
  await m.link(0, 'auto');
  await m.say(1, 'ระบบส่งอีเมลติดปัญหาค่ะโดเมนโดนบล็อก');
  await m.say(0, 'หน้าเข้าสู่ระบบแก้เสร็จแล้วครับ');
  const done = (r: Asked): Task => ({
    clips: [r.clips.find((c) => c.text.startsWith('หน้าเข้าสู่ระบบ'))!.id],
    op: 'done',
    card: number(r, 'แก้หน้าเข้าสู่ระบบ'),
    text: 'แก้หน้าเข้าสู่ระบบเสร็จแล้ว',
    stage: 'done',
  });
  answers.push(
    async (r) => {
      const lines: Task[] = [
        { clips: [1], op: 'blocked', card: number(r, 'ทำระบบส่งอีเมล'), text: 'แพรวติดปัญหา โดเมนโดนบล็อก' },
        done(r),
      ];
      expect(await m.self.forget(m.praew.uid)).toEqual({ ok: true });
      return lines;
    },
    (r) => [done(r)],
  );
  await m.run();
  const plan = await m.settled();
  // read again without her words and her name
  expect(asked).toHaveLength(2);
  expect(asked[1]!.clips.map((c) => c.text)).toEqual(['หน้าเข้าสู่ระบบแก้เสร็จแล้วครับ']);
  expect(asked[1]!.people.map((p) => p.name)).not.toContain('แพรว');
  expect(plan.items.map((i) => [i.op, i.state])).toEqual([['done', 'on']]);
  expect(await comments(m.id, m.mail.id)).toEqual([]);
  const stored = JSON.stringify([
    await sql(m.id, 'SELECT * FROM meet_plans'),
    await sql(m.id, 'SELECT * FROM meet_said'),
    await sql(m.id, 'SELECT * FROM tk_meet_names'),
  ]);
  expect(stored).not.toContain(m.praew.uid);

  // a plan that waits for its next part starts over: the parts it counted are not the same any more
  await m.say(0, 'บอยเอาป้ายไปติดด้วยนะ');
  answers.push(503);
  await m.run();
  await waitFor(async () => (await m.info(0)).plans[0]?.again);
  await sql(m.id, "UPDATE meet_plans SET pos = 1 WHERE state = 'wait'");
  expect((await api(`/api/houses/${m.id}/forget-me`, { body: {}, cookie: m.boy.cookie })).status).toBe(200);
  expect(await sql(m.id, "SELECT pos, items FROM meet_plans WHERE state = 'wait'")).toEqual([{ pos: 0, items: '[]' }]);
});

it('changes nothing by itself on a board that was closed while the assistant was reading', async () => {
  const m = await meeting();
  await m.link(0, 'auto');
  await m.say(0, 'หน้าเข้าสู่ระบบแก้เสร็จแล้วครับ');
  answers.push((r) => {
    (Reflect.get(m.self, 'sql') as SqlStorage).exec('UPDATE tk_boards SET closed = 1 WHERE id = ?', m.b.id);
    return [{ clips: [1], op: 'done', card: number(r, 'แก้หน้าเข้าสู่ระบบ'), text: 'แก้หน้าเข้าสู่ระบบเสร็จแล้ว', stage: 'done' }];
  });
  await m.run();
  await waitFor(async () => (await sql(m.id, "SELECT 1 FROM meet_plans WHERE state = 'ready'")).length > 0);
  expect(await rows(m.id, m.login.id)).toMatchObject({ list: m.doing, done: 0 });
  // nobody uses that link any more: somebody who was never on that board can link the room to their own
  const own = await kit(m.cs[2], 'ของบอย');
  expect((await m.link(2, 'ask', own.id)).status).toBe(200);
  expect((await m.info(2)).link).toMatchObject({ board: { id: own.id }, mine: true });
});

it('is open to those who were there after its first words, not to who came by before', async () => {
  const m = await meeting();
  m.cs[0].send({ t: 'tk.board.member', board: m.b.id, uid: m.boy.uid, role: 'member' });
  await m.cs[0].next('tk.members', (x) => x.members.some((k) => k.uid === m.boy.uid));
  await m.link(0, 'ask');
  const out = async (who: 1 | 2) => {
    m.cs[who].send({ t: 'state', zone: 'under', ...SEATED, sit: false });
    await m.cs[0].next('state', (x) => x.sid === m.sids[who] && x.zone === 'under');
  };
  await out(2);
  await m.say(0, 'หน้าเข้าสู่ระบบแก้เสร็จแล้วครับ');
  await out(1);
  answers.push((r) => [
    { clips: [1], op: 'done', card: number(r, 'แก้หน้าเข้าสู่ระบบ'), text: 'แก้หน้าเข้าสู่ระบบเสร็จแล้ว', stage: 'done' },
  ]);
  await m.run();
  const plan = await m.settled();
  // she only listened, and left before the end
  expect((await m.plan(1, plan.id)).items).toHaveLength(1);
  expect(await text(m.ask(2, { action: 'get', plan: plan.id }))).toBe('no_plan');
  expect((await m.info(2)).plans).toEqual([]);
});

it('reads a long meeting in parts, and later words finish a card of an earlier part', async () => {
  const m = await meeting();
  await m.link(0, 'auto');
  await m.say(0, 'แพรวสั่งหมึกพิมพ์ด้วยนะ');
  await m.say(1, 'ได้ค่ะ');
  for (let i = 0; i < 50; i++) await m.say(i % 2, `เรื่องที่ ${i} คุยกันไปเรื่อยๆ`);
  const tomorrow = await m.say(0, 'หมึกพิมพ์ขอภายในพรุ่งนี้นะ');
  answers.push(
    (r) => [
      {
        clips: [1, 2],
        op: 'new',
        title: 'สั่งหมึกพิมพ์',
        text: 'สั่งหมึกพิมพ์',
        name: 'แพรว',
        who: [person(r, 'แพรว')],
        stage: 'todo',
      },
    ],
    (r) => [{ clips: [r.clips.length], op: 'due', card: number(r, 'สั่งหมึกพิมพ์'), text: 'ขอภายในพรุ่งนี้', due: 'ภายในพรุ่งนี้' }],
  );
  await m.run();
  const plan = await m.settled();
  expect(asked).toHaveLength(2);
  expect(asked[0]!.clips).toHaveLength(48);
  expect(asked[1]!.cards.at(-1)).toMatchObject({ title: 'สั่งหมึกพิมพ์', stage: 'todo' });
  expect(plan.items).toHaveLength(1);
  expect(plan.items[0]).toMatchObject({ op: 'new', due: tomorrow, state: 'on' });
});

it('forgets a person, a room and a board, and stops acting for somebody who no longer runs the board', async () => {
  const m = await meeting();
  await m.link(0, 'auto');
  await talk(m);
  await m.run();
  const plan = await m.settled();
  expect(await comments(m.id, m.mail.id)).toHaveLength(1);
  const made = plan.items[2]!.card!;
  expect((await api(`/api/houses/${m.id}/forget-me`, { body: {}, cookie: m.praew.cookie })).status).toBe(200);
  // her lines, her words on the cards and her part in the meeting are gone
  expect(await comments(m.id, m.mail.id)).toEqual([]);
  expect((await rows(m.id, made)).descr).not.toContain('ทำป้ายงานวิ่งให้ทันพรุ่งนี้');
  // the lines that stay keep their numbers: a window that was open before chooses the same ones
  const left = await m.plan(0, plan.id);
  expect(left.items.map((i) => [i.n, i.title])).toEqual([
    [1, 'แก้หน้าเข้าสู่ระบบ'],
    [4, 'จองห้องประชุมใหญ่'],
  ]);
  const chosen = [
    { n: 2, on: true },
    { n: 4, on: true },
  ];
  const after = await json<MeetPlan>(m.ask(0, { action: 'apply', plan: plan.id, items: chosen }));
  expect(after.items.map((i) => [i.n, i.state])).toEqual([
    [1, 'on'],
    [4, 'on'],
  ]);
  const stored = JSON.stringify([
    await sql(m.id, 'SELECT * FROM meet_plans'),
    await sql(m.id, 'SELECT * FROM meet_links'),
    await sql(m.id, 'SELECT * FROM meet_said'),
  ]);
  expect(stored).not.toContain(m.praew.uid);

  // the board gets another admin, and the one who chose "by itself" steps down
  m.cs[0].send({ t: 'tk.board.member', board: m.b.id, uid: m.boy.uid, role: 'admin' });
  await m.cs[0].next('tk.members', (x) => x.members.some((k) => k.uid === m.boy.uid && k.role === 'admin'));
  m.cs[0].send({ t: 'tk.board.member', board: m.b.id, uid: m.ton.uid, role: 'member' });
  await m.cs[0].next('tk.members', (x) => x.members.some((k) => k.uid === m.ton.uid && k.role === 'member'));
  expect((await m.info(0)).link).toMatchObject({ mode: 'ask' });

  m.cs[2].send({ t: 'tk.board.close', board: m.b.id, on: true });
  await waitFor(async () => (await m.info(0)).link === null || undefined);
  expect(await text(m.ask(0, { action: 'apply', plan: plan.id, items: [{ n: 2, on: true }] }))).toBe('board_closed');
  m.cs[2].send({ t: 'tk.board.del', board: m.b.id });
  await waitFor(async () => (await sql(m.id, 'SELECT 1 FROM tk_boards WHERE id = ?', m.b.id)).length === 0);
  expect(await text(m.ask(0, { action: 'get', plan: plan.id }))).toBe('no_plan');
  await m.info(0);
  expect(await sql(m.id, 'SELECT 1 FROM meet_plans')).toEqual([]);
  expect(await sql(m.id, 'SELECT 1 FROM meet_links')).toEqual([]);
});

it('leaves the whole plan to a person when a change by itself fails half way', async () => {
  const m = await meeting();
  await m.link(0, 'auto');
  await talk(m);
  const boards = (o: SpaceDO) =>
    (
      o as unknown as { tasks(): { log?: (board: number, card: number | null, by: string, kind: string) => void } }
    ).tasks();
  await runInDurableObject(house(m.id), (o: SpaceDO) => {
    const t = boards(o);
    const log = t.log!;
    // the third line makes a card; the first two are on the board by then
    t.log = (board, card, by, kind, ...more: unknown[]) => {
      if (kind === 'card.add') throw new Error('half way');
      Reflect.apply(log, t, [board, card, by, kind, ...more]);
    };
  });
  await m.run();
  const plan = await m.settled();
  expect(plan.items.map((i) => i.state)).toEqual(['open', 'open', 'open', 'open']);
  expect((await m.info(0)).plans[0]).toMatchObject({ state: 'ready', on: 0, open: 4 });
  expect((await rows(m.id, m.login.id)).done).toBe(0);
  expect(await comments(m.id, m.mail.id)).toEqual([]);
  await runInDurableObject(house(m.id), (o: SpaceDO) => void delete boards(o).log);
  // through the real route, with much more text than the usual request may have
  const chosen = plan.items.filter((i) => i.sure).map((i) => ({ n: i.n, on: true }));
  const long = Array.from({ length: 60 }, (_, i) => ({ n: i + 20, on: true, text: 'ย'.repeat(300) }));
  expect((await m.http(0, { action: 'apply', plan: plan.id, items: [...chosen, ...long] })).status).toBe(200);
  expect((await rows(m.id, m.login.id)).done).toBe(1);
  expect(await comments(m.id, m.mail.id)).toHaveLength(1);
});

it('gives the alarm of the house a time for what waits, and for the end of a plan', async () => {
  const m = await meeting();
  await m.link(0, 'ask');
  const deadline = () =>
    runInDurableObject(house(m.id), (o: SpaceDO) =>
      (o as unknown as { plans(): { deadline(): number | null } }).plans().deadline(),
    );
  expect(await deadline()).toBeNull();
  await talk(m);
  answers.unshift(503);
  await m.run();
  await waitFor(async () => (await m.info(0)).plans[0]?.again);
  const wait = (await deadline())! - Date.now();
  expect(wait).toBeGreaterThan(0);
  expect(wait).toBeLessThanOrEqual(30_000);
  await m.run();
  const plan = await m.settled();
  // nothing waits any more: the next thing is to delete it, also in a house nobody comes back to
  expect(await deadline()).toBe(plan.at + MEET_PLAN_KEEP_MS);
  await sql(m.id, 'UPDATE meet_plans SET at = at - ?', MEET_PLAN_KEEP_MS);
  await runDurableObjectAlarm(house(m.id));
  expect(await sql(m.id, 'SELECT 1 FROM meet_plans')).toEqual([]);
  expect(await deadline()).toBeNull();
});

it('a new link reads the meeting that is going on, not an older one', async () => {
  const m = await meeting();
  const at = Date.now();
  const put = (who: number, text: string, when: number) =>
    sql(
      m.id,
      'INSERT INTO meeting_speech(room, uid, name, text, at, clip) VALUES (?, ?, ?, ?, ?, ?)',
      'meet',
      m.people[who]!.uid,
      'x',
      text,
      when,
      crypto.randomUUID(),
    );
  await put(1, 'ประชุมเช้าเรื่องเงินเดือน', at - 3 * 3_600_000);
  await put(0, 'เริ่มประชุมบ่าย', at - 300_000);
  await m.link(0, 'ask');
  answers.push(() => []);
  await m.run();
  await m.settled();
  expect(asked[0]!.clips.map((c) => c.text)).toEqual(['เริ่มประชุมบ่าย']);
  // linked after the meeting: whoever spoke in it still gets it, somebody else does not
  await sql(m.id, 'DELETE FROM meet_links');
  await sql(m.id, 'DELETE FROM meet_plans');
  await sql(m.id, 'UPDATE meeting_speech SET at = at - 3600000');
  await m.link(1, 'ask');
  expect(await text(m.run(1))).toBe('no_speech');
  await m.ask(1, { action: 'unlink', room: 'meet', sid: m.sids[1] });
  await m.link(0, 'ask');
  answers.push(() => []);
  expect((await m.run()).status).toBe(200);
  await m.settled();
  expect(asked[1]!.clips.map((c) => c.text)).toEqual(['เริ่มประชุมบ่าย']);
});

it('adds its tables to a house from before, twice without harm', async () => {
  const { house: id } = await crew(1);
  await runInDurableObject(house(id), (_o: SpaceDO, s) => {
    const db = s.storage.sql;
    for (const t of ['meet_links', 'meet_plans', 'meet_said']) db.exec(`DROP TABLE ${t}`);
    setSchemaBefore(db, 'meetPlans');
    migrateHouse(s.storage);
    migrateHouse(s.storage);
  });
  const tables = await sql(
    id,
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('meet_links', 'meet_plans', 'meet_said')",
  );
  expect(tables).toHaveLength(3);
});
