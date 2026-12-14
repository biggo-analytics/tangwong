import { SELF } from 'cloudflare:test';
import type { SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { MAX_PEERS } from '../src/space-do';
import { type Client, connect, inviteAndJoin, newHouse, ORIGIN, signup } from './helpers';

it('limits the house by live tabs and admits a retry once a peer leaves', async () => {
  const owner = await signup('เจ้าของ');
  const house = await newHouse(owner.cookie);
  // Distribute upgrades across members so this exercises house capacity within each user's rate limit.
  const members = [owner];
  for (const name of ['ต้น', 'นัท', 'แพรว', 'บอย']) {
    const guest = await signup(name);
    await inviteAndJoin(owner.cookie, guest.cookie, house.id);
    members.push(guest);
  }
  const clients: Client<SpaceServerMsg>[] = [];
  const path = (i: number) => `/api/houses/${house.id}/ws?tab=capacity-tab-${i}`;
  const cookie = (i: number) => members[i % members.length]!.cookie;
  const open = async (i: number) => {
    const client = await connect<SpaceServerMsg>(path(i), cookie(i));
    clients.push(client);
    return client;
  };
  try {
    for (let i = 0; i < MAX_PEERS; i++) await open(i);
    const roster = await Promise.all(clients.map((c) => c.next('welcome')));
    const live = new Set(roster.map((w) => w.sid));
    expect(live.size).toBe(MAX_PEERS);
    const full = await SELF.fetch(`${ORIGIN}${path(MAX_PEERS)}`, {
      headers: { Upgrade: 'websocket', Cookie: cookie(MAX_PEERS), Origin: ORIGIN },
    });
    expect(full.status).toBe(503);
    expect(await full.text()).toBe('house is full');
    expect(full.headers.get('Retry-After')).toBe('5');
    expect(full.headers.get('Cache-Control')).toBe('no-store');

    const leaving = roster[0]!.sid;
    clients[0]!.ws.close();
    await clients[1]!.next('leave', (m) => m.sid === leaving);
    live.delete(leaving);
    const retry = await open(MAX_PEERS);
    const welcome = await retry.next('welcome');
    expect(welcome.peers).toHaveLength(MAX_PEERS - 1);
    expect(new Set(welcome.peers.map((p) => p.sid))).toEqual(live);
    expect(live.has(welcome.sid)).toBe(false);
  } finally {
    for (const c of clients) c.ws.close();
  }
});
