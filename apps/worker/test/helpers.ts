import { env, runInDurableObject, SELF } from 'cloudflare:test';
import { DEFAULT_ROLES, DEFAULT_STARTER, type HouseView, type Look, type Perm } from '@tangwong/protocol';

export const ORIGIN = 'https://tangwong.test';
export const LOOK: Look = { skin: 1, hair: 2, style: 'bob', shirt: 3, pattern: 'stripe' };
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** For tests in which the day must not change: just before midnight they wait for the next day. In UTC, or `zone` ahead. */
export async function sameDay(zone = 0) {
  const left = 86_400_000 - ((Date.now() + zone) % 86_400_000);
  if (left < 10_000) await sleep(left + 100);
}

export async function waitFor<T>(fn: () => T | undefined | Promise<T | undefined>, timeout = 3000): Promise<T> {
  const t0 = Date.now();
  for (;;) {
    const v = await fn();
    if (v !== undefined && v !== null && v !== false) return v;
    if (Date.now() - t0 > timeout) throw new Error('waitFor timed out');
    await sleep(10);
  }
}

export interface ApiOpts {
  method?: string;
  body?: unknown;
  cookie?: string;
  origin?: string | null;
  headers?: Record<string, string>;
}

export function api(path: string, o: ApiOpts = {}): Promise<Response> {
  const headers: Record<string, string> = { ...o.headers };
  if (o.cookie) headers.Cookie = o.cookie;
  if (o.origin !== null) headers.Origin = o.origin ?? ORIGIN;
  if (o.body !== undefined) headers['Content-Type'] = 'application/json';
  return SELF.fetch(`${ORIGIN}${path}`, {
    method: o.method ?? (o.body !== undefined ? 'POST' : 'GET'),
    headers,
    body: o.body !== undefined ? JSON.stringify(o.body) : undefined,
  });
}

export async function json<T>(res: Response | Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}

/** Create a guest profile and return its cookie and uid. */
export async function signup(name: string): Promise<{ cookie: string; uid: string }> {
  const res = await api('/api/me', { body: { name, look: LOOK } });
  if (res.status !== 200) throw new Error(`signup failed: ${res.status} ${await res.text()}`);
  const cookie = (res.headers.get('Set-Cookie') ?? '').split(';')[0]!;
  const { me } = (await res.json()) as { me: { uid: string } };
  return { cookie, uid: me.uid };
}

/**
 * A new house. The tests were written for the first house's old map (the built-in meeting room beside it, the old furniture
 * and 59 x 28 tiles of land), so the default here is v1. A v2 house has the office wing, v3 gets the picker's default.
 */
export async function newHouse(cookie: string, name = 'บ้านทดสอบ', map: 'v1' | 'v2' | 'v3' = 'v1'): Promise<HouseView> {
  const res = await api('/api/houses', {
    body: map === 'v3' ? { name, starter: DEFAULT_STARTER } : { name, map },
    cookie,
  });
  if (res.status !== 201) throw new Error(`create house failed: ${res.status} ${await res.text()}`);
  return ((await res.json()) as { house: HouseView }).house;
}

/** Back to the two default roles; only the helper role stays where it was given (for tests that share a house). */
export function resetRoles(sql: SqlStorage) {
  sql.exec('INSERT OR REPLACE INTO kv(k, v) VALUES (?, ?)', 'roles', JSON.stringify(DEFAULT_ROLES));
  sql.exec(`UPDATE members SET roles = CASE WHEN roles LIKE '%"helper"%' THEN '["helper"]' ELSE '[]' END`);
}

/** The owner makes a role with these permissions and gives it to `uid`; returns the role's id. */
export async function grant(
  owner: string,
  house: string,
  uid: string,
  perms: Perm[],
  name = perms.join('+'),
): Promise<string> {
  const made = await api(`/api/houses/${house}/roles`, { body: { name, color: '#4a4fe0', perms }, cookie: owner });
  if (made.status !== 201) throw new Error(`make role failed: ${made.status} ${await made.text()}`);
  const { role } = (await made.json()) as { role: { id: string } };
  const given = await api(`/api/houses/${house}/members/${uid}/roles`, {
    body: { role: role.id, on: true },
    cookie: owner,
  });
  if (given.status !== 200) throw new Error(`give role failed: ${given.status} ${await given.text()}`);
  return role.id;
}

export async function inviteAndJoin(owner: string, guest: string, house: string): Promise<void> {
  const { invite } = await json<{ invite: string }>(api(`/api/houses/${house}/invite`, { body: {}, cookie: owner }));
  const res = await api(`/api/houses/${house}/join`, { body: { invite }, cookie: guest });
  if (res.status !== 200) throw new Error(`join failed: ${res.status} ${await res.text()}`);
}

export interface Client<T extends { t: string }> {
  ws: WebSocket;
  msgs: T[];
  bins: Uint8Array[];
  /** How many `pong` keep-alive answers came (they are not JSON, so they are not in `msgs`). */
  pongs: number;
  send(o: Record<string, unknown>): void;
  next<K extends T['t']>(t: K, pred?: (m: Extract<T, { t: K }>) => boolean): Promise<Extract<T, { t: K }>>;
}

export async function connect<T extends { t: string }>(path: string, cookie: string): Promise<Client<T>> {
  const res = await SELF.fetch(`${ORIGIN}${path}`, {
    headers: { Upgrade: 'websocket', Cookie: cookie, Origin: ORIGIN },
  });
  if (res.status !== 101 || !res.webSocket) throw new Error(`upgrade failed: ${res.status}`);
  const ws = res.webSocket;
  const msgs: T[] = [];
  const bins: Uint8Array[] = [];
  const client = { pongs: 0 };
  ws.accept();
  ws.addEventListener('message', (e) => {
    const data: unknown = e.data;
    if (data === 'pong') client.pongs += 1;
    else if (typeof data === 'string') msgs.push(JSON.parse(data) as T);
    else if (data instanceof ArrayBuffer) bins.push(new Uint8Array(data));
    else if (ArrayBuffer.isView(data)) bins.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    else if (data instanceof Blob) void data.arrayBuffer().then((b) => bins.push(new Uint8Array(b)));
  });
  return {
    ws,
    msgs,
    bins,
    get pongs() {
      return client.pongs;
    },
    send: (o) => ws.send(JSON.stringify({ v: 1, ...o })),
    next: (t, pred) =>
      waitFor(() => {
        const i = msgs.findIndex((m) => m.t === t && (!pred || pred(m as never)));
        return i >= 0 ? (msgs.splice(i, 1)[0] as Extract<T, { t: typeof t }>) : undefined;
      }) as Promise<never>,
  };
}

// Actual stored versions immediately before each upgrade. Offsets from today's schema
// silently skip the migration under test whenever a new step is appended.
const schemaBefore = {
  interiorWalls: 12,
  chatLinkBackfill: 17,
  houseFurniture: 21,
  gameSpots: 24,
  meetingRooms: 26,
  roomVoice: 27,
  mapVersion: 28,
  memberRoles: 29,
  removeFans: 30,
  moveUnderHouse: 31,
  moveFused: 32,
  boardCards: 36,
  commentPics: 38,
  nearNotStored: 39,
  openChannels: 43,
  groupChats: 45,
  taskBoards: 47,
  taskMore: 53,
  duplicateIndexes: 54,
  meetPlans: 55,
  taskMirrors: 56,
  areas: 57,
  meetingNames: 60,
  eventDetails: 61,
} as const;

/** The fixture restores the earlier tables first. Rewind the marker so the real migrations run on them. */
export function setSchemaBefore(sql: SqlStorage, step: keyof typeof schemaBefore) {
  sql.exec("UPDATE kv SET v = ? WHERE k = 'schema'", String(schemaBefore[step]));
}

/** Undo the threads migration (columns, tables, indexes), so a test can run it again as an upgrade of an older house. */
export function dropThreadsSchema(sql: SqlStorage) {
  for (const t of ['follows', 'thread_read', 'activity']) sql.exec(`DROP TABLE IF EXISTS ${t}`);
  sql.exec('DROP INDEX IF EXISTS chat_parent');
  sql.exec('DROP INDEX IF EXISTS dm_parent');
  for (const t of ['chat', 'dm']) for (const c of ['parent', 'also']) sql.exec(`ALTER TABLE ${t} DROP COLUMN ${c}`);
}

/** Take back the meeting rooms migration: rooms.meet and the room column of the board and chat rows. */
export function dropMeetRoomsSchema(sql: SqlStorage) {
  sql.exec('DROP INDEX IF EXISTS meet_chat_ref');
  sql.exec('DROP INDEX IF EXISTS meet_chat_room');
  sql.exec('DROP INDEX IF EXISTS meet_strokes_room');
  sql.exec('ALTER TABLE meet_chat DROP COLUMN room');
  sql.exec('ALTER TABLE meet_strokes DROP COLUMN room');
  sql.exec('ALTER TABLE rooms DROP COLUMN meet');
}

/**
 * Every house starts with its own furniture as decor rows (LEGACY_V1, by = LEGACY_BY). Tests that count or fill the
 * furniture of a house about something else start from a house without them.
 */
export function clearLegacy(house: { id: string }): Promise<void> {
  return runInDurableObject(env.SPACE.get(env.SPACE.idFromName(house.id)), (_o, state) => {
    state.storage.sql.exec("DELETE FROM decor WHERE by = 'house'");
  });
}

/** Binary upload with room/thread query parameters. */
export function fetchFile(x: { house: { id: string } }, q: string, cookie: string) {
  return SELF.fetch(
    `${ORIGIN}/api/houses/${x.house.id}/files?name=${encodeURIComponent('สรุป.txt')}&type=text%2Fplain&${q}`,
    {
      method: 'POST',
      headers: { Cookie: cookie, Origin: ORIGIN, 'Content-Type': 'application/octet-stream' },
      body: new TextEncoder().encode('hello'),
    },
  );
}
