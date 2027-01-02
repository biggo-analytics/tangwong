import { SELF } from 'cloudflare:test';
import type { SharedFile, SpaceServerMsg } from '@tangwong/protocol';
import { expect } from 'vitest';
import { api, connect, inviteAndJoin, newHouse, ORIGIN, signup } from './helpers';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
export const open = (id: string, cookie: string) => connect<SpaceServerMsg>(`/api/houses/${id}/ws`, cookie);

/** A picture for a note or comment: stored like a vote option picture (a quiet house file). */
export function picture(house: string, cookie: string, dm?: string): Promise<string> {
  const q = new URLSearchParams({ name: 'p.png', type: 'image/png' });
  if (dm) q.set('dm', dm);
  else q.set('quiet', '1');
  return upload(house, cookie, q, PNG);
}

export function textFile(house: string, cookie: string) {
  const q = new URLSearchParams({ name: 'a.txt', type: 'text/plain', quiet: '1' });
  return upload(house, cookie, q, 'hello');
}

async function upload(house: string, cookie: string, q: URLSearchParams, body: Uint8Array<ArrayBuffer> | string) {
  const r = await SELF.fetch(`${ORIGIN}/api/houses/${house}/files?${q}`, {
    method: 'POST',
    headers: { Cookie: cookie, Origin: ORIGIN, 'Content-Type': 'application/octet-stream' },
    body,
  });
  expect(r.status).toBe(201);
  return ((await r.json()) as { file: SharedFile }).file.id;
}

export const fileStatus = async (house: string, cookie: string, id: string) =>
  (await api(`/api/houses/${house}/files/${id}`, { cookie })).status;

export async function trio() {
  const a = await signup('เจ้าบ้าน');
  const b = await signup('บอย');
  const c = await signup('แพรว');
  const { id } = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, id);
  await inviteAndJoin(a.cookie, c.cookie, id);
  const ca = await open(id, a.cookie);
  const cb = await open(id, b.cookie);
  const cc = await open(id, c.cookie);
  for (const x of [ca, cb, cc]) await x.next('welcome');
  return { a, b, c, id, ca, cb, cc };
}
