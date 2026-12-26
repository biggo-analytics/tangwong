import { env, runInDurableObject, SELF } from 'cloudflare:test';
import type { ChatMsg, SocialAction, SocialState, SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, type Client, connect, inviteAndJoin, newHouse, ORIGIN, signup } from './helpers';

const open = (id: string, cookie: string) => connect<SpaceServerMsg>(`/api/houses/${id}/ws`, cookie);
const stub = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));
const send = (socket: Client<SpaceServerMsg>, action: SocialAction) => socket.send({ t: 'social', action });
const DAY = 86_400_000;
const read = (sql: SqlStorage): SocialState =>
  JSON.parse(sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'activities:social'").one().v);

it('shares a vote as a live chat card, keeps question authors out of every view and forgets a person', async () => {
  const a = await signup('คนตั้งวง');
  const b = await signup('คนมาร่วม');
  const { id } = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, id);
  const ca = await open(id, a.cookie);
  await ca.next('welcome');
  const cb = await open(id, b.cookie);
  await cb.next('welcome');

  send(ca, {
    kind: 'choice.new',
    title: 'กินอะไรดี',
    closeAt: Date.now() + DAY,
    share: true,
    ch: 0,
    options: [{ name: 'ส้มตำ', link: 'https://example.com/a' }, { name: 'ชาบู' }],
    multi: false,
    named: true,
  });
  const card = (await cb.next('chat', (m) => m.msg.vote !== undefined)).msg;
  expect(card).toMatchObject({ uid: a.uid, text: '📊 กินอะไรดี' });
  const view = (await cb.next('social.view', (m) => !!m.view.votes?.length)).view.votes![0]!;
  expect(view.id).toBe(card.vote);

  // the card is still a card after a reload of the history
  cb.send({ t: 'hist', ch: 0 });
  const hist = await cb.next('hist');
  expect((hist.msgs.find((m) => m.id === card.id) as ChatMsg | undefined)?.vote).toBe(card.vote);

  send(cb, { kind: 'choice.pick', id: view.id, opt: 2, on: true });
  const voted = (
    await ca.next(
      'social.view',
      (m) => !!m.view.votes?.[0] && m.view.votes[0].type === 'choice' && m.view.votes[0].voters === 1,
    )
  ).view.votes![0]!;
  expect(voted.type === 'choice' && voted.options[1]!.who).toEqual(['คนมาร่วม']);

  send(ca, { kind: 'ask.new', title: 'ถาม', closeAt: Date.now() + DAY, share: false, ch: 0 });
  const ask = (
    await cb.next('social.view', (m) => m.view.votes?.some((x) => x.type === 'ask') ?? false)
  ).view.votes!.find((x) => x.type === 'ask')!;
  send(cb, { kind: 'ask.post', id: ask.id, text: 'โบนัสออกเมื่อไหร่' });
  const seen = await ca.next(
    'social.view',
    (m) => m.view.votes?.some((x) => x.type === 'ask' && x.questions.length === 1) ?? false,
  );
  expect(JSON.stringify(seen.view)).not.toContain(b.uid);
  expect(JSON.stringify(seen.view.votes?.find((x) => x.type === 'ask'))).not.toContain('คนมาร่วม');

  // the house itself keeps the author, for abuse control and so they can delete their own question
  await runInDurableObject(stub(id), (_, state) => {
    expect(JSON.stringify(read(state.storage.sql).votes)).toContain(b.uid);
  });

  expect((await api(`/api/houses/${id}/forget-me`, { body: {}, cookie: b.cookie })).ok).toBe(true);
  await runInDurableObject(stub(id), (_, state) => {
    expect(JSON.stringify(read(state.storage.sql).votes)).not.toContain(b.uid);
    expect(state.storage.sql.exec('SELECT COUNT(*) AS n FROM vote_cards').one().n).toBe(1);
  });
});

it('refuses a second creator and a bad link, and a quiet upload makes no chat message', async () => {
  const a = await signup('คนตั้งวง');
  const b = await signup('คนมาร่วม');
  const { id } = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, id);
  const ca = await open(id, a.cookie);
  await ca.next('welcome');
  ca.send({
    t: 'social',
    action: {
      kind: 'choice.new',
      title: 'x',
      closeAt: Date.now() + DAY,
      share: false,
      ch: 0,
      multi: false,
      named: true,
      options: [{ name: 'a', link: 'javascript:alert(1)' }, { name: 'b' }],
    },
  });
  expect((await ca.next('error')).code).toBe('bad_message');
  const up = await SELF.fetch(`${ORIGIN}/api/houses/${id}/files?name=p.png&type=image%2Fpng&quiet=1`, {
    method: 'POST',
    headers: { Cookie: a.cookie, Origin: ORIGIN, 'Content-Type': 'application/octet-stream' },
    body: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
  });
  expect(up.status).toBe(201);
  const { file } = (await up.json()) as { file: { id: string } };
  // no chat message announces it
  ca.send({ t: 'hist', ch: 0 });
  expect((await ca.next('hist')).msgs.some((m) => (m as ChatMsg).file?.id === file.id)).toBe(false);
  // and the id is accepted as the picture of an option
  send(ca, {
    kind: 'choice.new',
    title: 'มีรูป',
    closeAt: Date.now() + DAY,
    share: false,
    ch: 0,
    multi: false,
    named: true,
    options: [{ name: 'a', pic: file.id }, { name: 'b' }],
  });
  const created = await ca.next('social.view', (m) => !!m.view.votes?.length);
  expect(created.view.votes?.[0]).toMatchObject({ type: 'choice', options: [{ pic: file.id }, {}] });
});

const upload = async (id: string, cookie: string, name: string, type: string, extra = '') => {
  const res = await SELF.fetch(
    `${ORIGIN}/api/houses/${id}/files?name=${name}&type=${encodeURIComponent(type)}${extra}`,
    {
      method: 'POST',
      headers: { Cookie: cookie, Origin: ORIGIN, 'Content-Type': 'application/octet-stream' },
      body: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]),
    },
  );
  expect(res.status).toBe(201);
  return ((await res.json()) as { file: { id: string } }).file.id;
};
const fileStatus = async (id: string, cookie: string, fid: string) =>
  (await SELF.fetch(`${ORIGIN}/api/houses/${id}/files/${fid}`, { headers: { Cookie: cookie, Origin: ORIGIN } })).status;
const choiceWith = (pic: string | undefined, title = 'มีรูป'): SocialAction => ({
  kind: 'choice.new',
  title,
  closeAt: Date.now() + DAY,
  share: false,
  ch: 0,
  multi: false,
  named: true,
  options: [{ name: 'a', ...(pic ? { pic } : {}) }, { name: 'b' }],
});

it("accepts only the creator's own picture files for options", async () => {
  const a = await signup('คนตั้งวง');
  const b = await signup('คนมาร่วม');
  const { id } = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, id);
  const ca = await open(id, a.cookie);
  await ca.next('welcome');
  const text = await upload(id, a.cookie, 't.txt', 'text/plain', '&quiet=1');
  const others = await upload(id, b.cookie, 'o.png', 'image/png', '&quiet=1');
  const mine = await upload(id, a.cookie, 'm.png', 'image/png', '&quiet=1');
  for (const bad of ['fAAAAAAAAAAAAAAA', text, others]) {
    send(ca, choiceWith(bad));
    expect((await ca.next('activity.error')).message).toContain('รูป');
  }
  send(ca, choiceWith(mine));
  expect((await ca.next('social.view', (m) => !!m.view.votes?.length)).view.votes).toHaveLength(1);
});

it('deletes the pictures a vote uploaded when it is deleted or expires, but never one used elsewhere', async () => {
  const a = await signup('คนตั้งวง');
  const { id } = await newHouse(a.cookie);
  const ca = await open(id, a.cookie);
  await ca.next('welcome');
  const quiet = await upload(id, a.cookie, 'q.png', 'image/png', '&quiet=1');
  const announced = await upload(id, a.cookie, 'c.png', 'image/png'); // a normal chat upload
  const second = await upload(id, a.cookie, 's.png', 'image/png', '&quiet=1');
  send(ca, {
    ...(choiceWith(quiet) as Extract<SocialAction, { kind: 'choice.new' }>),
    options: [
      { name: 'a', pic: quiet },
      { name: 'b', pic: announced },
    ],
  });
  const first = (await ca.next('social.view', (m) => !!m.view.votes?.length)).view.votes![0]!;
  send(ca, choiceWith(second, 'อีกอัน'));
  await ca.next('social.view', (m) => m.view.votes?.length === 2);
  send(ca, { kind: 'vote.del', id: first.id });
  await ca.next('social.view', (m) => m.view.votes?.length === 1);
  await expect.poll(() => fileStatus(id, a.cookie, quiet)).toBe(404);
  expect(await fileStatus(id, a.cookie, announced)).toBe(200);
  expect(await fileStatus(id, a.cookie, second)).toBe(200);
  // expiry: the vote closed more than 14 days ago is dropped on the next change, with its picture
  await runInDurableObject(stub(id), (_, state) => {
    const s = read(state.storage.sql);
    const old = Date.now() - 15 * DAY;
    s.votes = s.votes!.map((x) => ({ ...x, closeAt: old, closedAt: old }));
    state.storage.sql.exec("UPDATE kv SET v = ? WHERE k = 'activities:social'", JSON.stringify(s));
  });
  send(ca, choiceWith(undefined, 'ใหม่'));
  await ca.next('social.view', (m) => m.view.votes?.length === 1 && m.view.votes[0]!.title === 'ใหม่');
  await expect.poll(() => fileStatus(id, a.cookie, second)).toBe(404);
});

it('puts one choice vote on every member’s map: its maker or staff switch it, the view says which, old rows still read', async () => {
  const a = await signup('คนตั้งวง');
  const b = await signup('คนมาร่วม');
  const { id } = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, id);
  const ca = await open(id, a.cookie);
  await ca.next('welcome');
  const cb = await open(id, b.cookie);
  await cb.next('welcome');
  const make = (title: string) =>
    send(cb, {
      kind: 'choice.new',
      title,
      closeAt: Date.now() + DAY,
      share: false,
      ch: 0,
      options: [{ name: 'ก' }, { name: 'ข' }],
      multi: false,
      named: true,
    });
  make('ข้อแรก');
  const first = (await ca.next('social.view', (m) => m.view.votes?.length === 1)).view.votes![0]!.id;
  // a state saved before the map card existed has no mapVote: it reads as "none"
  expect((await runInDurableObject(stub(id), (_i, state) => read(state.storage.sql))).mapVote).toBeUndefined();

  // the maker (not staff) turns it on, and everybody's view names it
  send(cb, { kind: 'vote.map', id: first, on: true });
  expect((await ca.next('social.view', (m) => m.view.mapVote === first)).view.mapVote).toBe(first);
  make('ข้อสอง');
  const second = (await ca.next('social.view', (m) => m.view.votes?.length === 2)).view.votes!.find(
    (x) => x.id !== first,
  )!.id;
  // the owner (staff) puts another on; it replaces the first, and the stored state keeps the one id
  send(ca, { kind: 'vote.map', id: second, on: true });
  await cb.next('social.view', (m) => m.view.mapVote === second);
  const stored = await runInDurableObject(stub(id), (_i, state) => read(state.storage.sql));
  expect(stored.mapVote).toBe(second);
  // a member who made neither is refused, and taking the vote off clears it for everybody
  const c = await signup('คนนอก');
  await inviteAndJoin(a.cookie, c.cookie, id);
  const cc = await open(id, c.cookie);
  await cc.next('welcome');
  send(cc, { kind: 'vote.map', id: first, on: true });
  await cc.next('activity.error');
  send(ca, { kind: 'vote.map', id: second, on: false });
  expect((await cb.next('social.view', (m) => m.view.mapVote === undefined)).view.mapVote).toBeUndefined();
  // deleting the vote that is shown takes it off as well
  send(cb, { kind: 'vote.map', id: first, on: true });
  await ca.next('social.view', (m) => m.view.mapVote === first);
  send(cb, { kind: 'vote.del', id: first });
  expect(
    (await ca.next('social.view', (m) => m.view.mapVote === undefined && m.view.votes?.length === 1)).view.mapVote,
  ).toBeUndefined();
});

it('lets a member add an option to an open vote, shows it live, and keeps old votes working', async () => {
  const a = await signup('คนสร้าง');
  const b = await signup('คนเพิ่ม');
  const { id } = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, id);
  const ca = await open(id, a.cookie);
  await ca.next('welcome');
  const cb = await open(id, b.cookie);
  await cb.next('welcome');
  type ChoiceOpts = { open?: boolean; options: { id: number; name: string; by?: string; mine?: boolean }[] };
  const choice = (m: SpaceServerMsg & { t: 'social.view' }) => m.view.votes?.[0] as unknown as ChoiceOpts | undefined;

  // one option is enough for a vote that others may add to
  send(ca, {
    kind: 'choice.new',
    title: 'ไปไหนดี',
    closeAt: Date.now() + DAY,
    share: false,
    ch: 0,
    options: [{ name: 'ทะเล' }],
    multi: false,
    named: true,
    open: true,
  });
  const created = (await cb.next('social.view', (m) => !!m.view.votes?.length)).view.votes![0]!;
  send(cb, { kind: 'choice.add', id: created.id, name: ' ภูเขา ' });
  // a repeat (any case, any spacing) is refused with a message
  send(cb, { kind: 'choice.add', id: created.id, name: 'ภูเขา' });
  expect((await cb.next('activity.error')).message).toContain('มีตัวเลือกนี้');
  const seenByA = await ca.next('social.view', (m) => (choice(m)?.options.length ?? 0) === 2);
  expect(choice(seenByA)).toMatchObject({ open: true });
  expect(choice(seenByA)!.options[1]).toMatchObject({ id: 2, name: 'ภูเขา', by: 'คนเพิ่ม' });
  expect(JSON.stringify(seenByA)).not.toContain(b.uid);
  const seenByB = await cb.next('social.view', (m) => (choice(m)?.options.length ?? 0) === 2);
  expect(choice(seenByB)!.options[1]!.mine).toBe(true);

  // A votes for it; its adder can no longer drop it, the maker can, and the ballot goes with it
  send(ca, { kind: 'choice.pick', id: created.id, opt: 2, on: true });
  await cb.next('social.view', (m) => (m.view.votes?.[0] as { voters?: number } | undefined)?.voters === 1);
  send(cb, { kind: 'choice.drop', id: created.id, opt: 2 });
  expect((await cb.next('activity.error')).message).toBeTruthy();
  send(ca, { kind: 'choice.drop', id: created.id, opt: 2 });
  const dropped = await cb.next('social.view', (m) => (choice(m)?.options.length ?? 9) === 1);
  expect((dropped.view.votes![0] as { voters: number }).voters).toBe(0);

  // a vote stored before `open` existed still reads and takes no additions
  const stored = await runInDurableObject(stub(id), (_i, s) => read(s.storage.sql));
  expect(stored.votes?.[0]).toMatchObject({ open: true });
  send(ca, {
    kind: 'choice.new',
    title: 'เก่า',
    closeAt: Date.now() + DAY,
    share: false,
    ch: 0,
    options: [{ name: 'หนึ่ง' }, { name: 'สอง' }],
    multi: false,
    named: true,
  });
  const plain = await cb.next('social.view', (m) => (m.view.votes?.length ?? 0) === 2);
  const oldVote = plain.view.votes!.find((x) => x.title === 'เก่า')!;
  expect(oldVote).not.toHaveProperty('open');
  send(cb, { kind: 'choice.add', id: oldVote.id, name: 'สาม' });
  expect((await cb.next('activity.error')).message).toBeTruthy();
});
