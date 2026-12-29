import { env, runInDurableObject } from 'cloudflare:test';
import type { SpaceServerMsg, TkCard } from '@tangwong/protocol';
import { vi } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { connect, inviteAndJoin, newHouse, signup, sleep } from './helpers';

/* A house with a task board, for the tests of ADR 0050. */

export type M = SpaceServerMsg;
export type Client = Awaited<ReturnType<typeof connect<M>>>;
type Person = Awaited<ReturnType<typeof signup>>;

const stub = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));
export const sql = <T>(id: string, q: string, ...a: (string | number | null)[]) =>
  runInDurableObject(stub(id), (_o, s) => s.storage.sql.exec(q, ...a).toArray() as T[]);
/** What the alarm does for the boards, now. */
export const scan = (id: string) =>
  runInDurableObject(stub(id), (o: SpaceDO) => (o as unknown as { tasks(): { scanDue(): void } }).tasks().scanDue());
export const wake = async (id: string) =>
  Number((await sql<{ v: string }>(id, "SELECT v FROM kv WHERE k = 'tk:wake'"))[0]?.v ?? 0);

// these tests say a lot, at the pace below
vi.setConfig({ testTimeout: 30_000 });

/** The house takes 20 messages a second from a person. A test with more to say waits its turn, in order. */
function paced(c: Client): Client {
  const sent: number[] = [];
  const raw = c.send;
  return Object.assign(c, {
    send(o: Record<string, unknown>) {
      const now = Date.now();
      const at = Math.max(now, sent.at(-1) ?? 0, (sent.at(-18) ?? 0) + 1100);
      sent.push(at);
      if (at > now) setTimeout(() => raw(o), at - now);
      else raw(o);
    },
  });
}

let everyone: Person[] | undefined;

/** `n` people in a new house, connected. The same people in every house of a file: signing up is rate limited. */
export async function crew(n = 2) {
  everyone ??= [await signup('ต้น'), await signup('แพรว'), await signup('บอย')];
  const people = everyone.slice(0, n) as [Person, ...Person[]];
  const house = (await newHouse(people[0].cookie, 'บ้านงาน')).id;
  for (const p of people.slice(1)) await inviteAndJoin(people[0].cookie, p.cookie, house);
  const cs: Client[] = [];
  for (const p of people) {
    const c = paced(await connect<M>(`/api/houses/${house}/ws`, p.cookie));
    await c.next('welcome');
    cs.push(c);
  }
  return { people, house, cs: cs as [Client, Client, Client] };
}

/** Make a board from a ready-made one and open it. */
export async function kit(c: Client, name = 'ทีมงาน', over: Record<string, unknown> = {}) {
  c.send({ t: 'tk.board.add', name, kit: 'kanban', ref: name, ...over });
  const { board } = await c.next('tk.board.created', (m) => m.ref === name);
  c.send({ t: 'tk.open', board });
  const snap = await c.next('tk.board', (m) => m.board.id === board);
  return { id: board, lists: snap.lists.map((l) => l.id), snap };
}

export async function card(
  c: Client,
  list: number,
  title: string,
  extra: Record<string, unknown> = {},
): Promise<TkCard> {
  c.send({ t: 'tk.card.add', list, title, ...extra });
  return (await c.next('tk.card', (m) => m.card.title === title)).card;
}

/** Everything the server had to say so far has arrived: an answer after it is a barrier. */
export async function settle(c: Client) {
  c.send({ t: 'tk.notices' });
  await c.next('tk.notices', (m) => !m.fresh);
}
export const code = async (c: Client) => (await c.next('error')).code;
export { sleep };
