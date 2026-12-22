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
