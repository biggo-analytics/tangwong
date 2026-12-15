import type { SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { connect, newHouse, signup, sleep } from './helpers';

/** What one client sends in the first second of joining a room of `peers` people: per link a "sdp" and 10 candidates. */
const SIGNALS_PER_LINK = 11;

it('delivers every signalling message of a member who joins a room of eight', async () => {
  const owner = await signup('แพรว');
  const house = await newHouse(owner.cookie);
  const path = `/api/houses/${house.id}/ws`;
  const sender = await connect<SpaceServerMsg>(path, owner.cookie);
  const peers = await Promise.all(Array.from({ length: 8 }, () => connect<SpaceServerMsg>(path, owner.cookie)));
  try {
    await sender.next('welcome');
    const sids = await Promise.all(peers.map(async (p) => (await p.next('welcome')).sid));
    for (const to of sids) {
      sender.send({ t: 'rtc', to, data: { kind: 'sdp', type: 'offer', sdp: 'v=0' } });
      for (let i = 0; i < SIGNALS_PER_LINK - 1; i++)
        sender.send({ t: 'rtc', to, data: { kind: 'ice', candidate: null } });
    }
    await sleep(500);
    const got = peers.map((p) => p.msgs.filter((m) => m.t === 'rtc').length);
    expect(sender.msgs.filter((m) => m.t === 'error' && m.code === 'rate_limited')).toEqual([]);
    expect(got).toEqual(sids.map(() => SIGNALS_PER_LINK));
  } finally {
    for (const c of [sender, ...peers]) c.ws.close();
  }
});
