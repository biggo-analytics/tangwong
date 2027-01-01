import type {
  CalAction,
  CalAlso,
  CalAnswer,
  CalDraft,
  CalEntry,
  CalNotice,
  CalNoticeKind,
  CalOffDay,
} from '@tangwong/protocol';
import { api, connect, inviteAndJoin, newHouse, signup, sleep, waitFor } from './helpers';
import { inside, type Peer } from './leave-kit';

/* A house with a calendar, for its tests (ADR 0057). */

type Person = Awaited<ReturnType<typeof signup>>;
type Notices = Extract<Peer['msgs'][number], { t: 'cal.notices' }>;

let req = 0;
/** One try: nothing when the house takes no more from this page for now, which is after 20 messages in a second. */
async function once(c: Peer, action: CalAction): Promise<CalAnswer | undefined> {
  const n = ++req;
  c.send({ t: 'cal', req: n, action });
  const got = await waitFor(() => {
    const i = c.msgs.findIndex((m) => (m.t === 'cal' ? m.req === n : m.t === 'error' && m.code === 'rate_limited'));
    return c.msgs.splice(i, i < 0 ? 0 : 1)[0];
  });
  if (got.t !== 'cal') return undefined;
  const { v: _v, t: _t, req: _req, ...answer } = got;
  return answer;
}
/** Until it was taken. A test is faster than any person, so it has to wait now and then. */
async function paced(go: () => Promise<CalAnswer | undefined>): Promise<CalAnswer> {
  for (;;) {
    const answer = await go();
    if (answer) return answer;
    await sleep(200);
  }
}
/** Ask the calendar something, and give what it answers. */
export const cal = (c: Peer, action: CalAction): Promise<CalAnswer> => paced(() => once(c, action));
/** The same for an answer of one kind. Any other fails the test, with what it was. */
export async function want<K extends CalAnswer['is']>(c: Peer, is: K, action: CalAction) {
  const answer = await cal(c, action);
  if (answer.is !== is) throw new Error(`wanted "${is}", got ${JSON.stringify(answer)}`);
  return answer as Extract<CalAnswer, { is: K }>;
}
/** Put something into the calendar, and give its number. */
export const make = async (c: Peer, draft: CalDraft) => (await want(c, 'done', { op: 'new', ...draft })).id;
/** What this person sees on some days. `also`: what their page can show beside the first kinds. */
export const rows = async (c: Peer, from: string, to = from, also?: CalAlso[]): Promise<CalEntry[]> =>
  (await want(c, 'view', { op: 'view', from, to, ...(also && { also }) })).view.rows;
export const open = async (c: Peer, id: number, own?: string) =>
  (await want(c, 'item', { op: 'open', id, ...(own && { own }) })).item;

const heard = new WeakMap<Peer, number>();
/** The next notice of this kind that this person has not been asked about here. */
export async function told(c: Peer, kind: CalNoticeKind): Promise<CalNotice> {
  const last = heard.get(c) ?? 0;
  const news = await waitFor(() =>
    c.msgs
      .flatMap((m) => (m.t === 'cal.notices' ? m.items : []))
      .filter((n) => n.id > last && n.kind === kind)
      .sort((a, b) => a.id - b.id)
      .at(0),
  );
  heard.set(c, news.id);
  return news;
}
/** The bell of this person as it is now, the newest first. */
export async function bell(c: Peer): Promise<Notices> {
  await paced(() => {
    c.send({ t: 'cal', req: ++req, action: { op: 'notices' } });
    // whatever the house had to say before this answer has arrived with it
    return once(c, { op: 'me' });
  });
  return c.msgs.filter((m): m is Notices => m.t === 'cal.notices').at(-1)!;
}

/** What this person's page knows of the days off when it asks now. */
export async function daysOff(c: Peer): Promise<CalOffDay[]> {
  await bell(c);
  const said = c.msgs.filter((m) => m.t === 'cal.off').at(-1)!;
  c.msgs.splice(0, c.msgs.length, ...c.msgs.filter((m) => m.t !== 'cal.off'));
  return said.days;
}

/** What the house does when its alarm goes off. */
export const alarm = (id: string) => inside(id, (_sql, o) => o.alarm());
/** A moment in Thailand, in milliseconds. */
export const at = (day: string, clock: string) => Date.parse(`${day}T${clock}:00+07:00`);
/** The file for other calendar programs, as such a program reads it: without a cookie. */
export const file = (address: string) => api(new URL(address, 'https://tangwong.test').pathname, { origin: null });

let people: [Person, Person, Person] | undefined;

/**
 * A house with its owner and two others who have no rights, all of them inside. The public holidays are taken out, as
 * these tests count days. The people are the same in a whole file, because signing up is rate limited.
 */
export async function calHouse() {
  people ??= [await signup('เจ้าของ'), await signup('มด'), await signup('ต้น')];
  const [owner, mod, ton] = people;
  const { id } = await newHouse(owner.cookie, 'บ้านนัด');
  for (const p of [mod, ton]) await inviteAndJoin(owner.cookie, p.cookie, id);
  const enter = async (p: Person): Promise<Peer> => {
    const c: Peer = await connect(`/api/houses/${id}/ws`, p.cookie);
    await c.next('welcome');
    return c;
  };
  const [co, cm, ct] = [await enter(owner), await enter(mod), await enter(ton)];
  // the first question fills the holidays in
  await cal(co, { op: 'me' });
  await inside(id, (sql) => {
    sql.exec('DELETE FROM lv_holidays');
  });
  return { id, owner, mod, ton, co, cm, ct, enter };
}
export type CalHouse = Awaited<ReturnType<typeof calHouse>>;
