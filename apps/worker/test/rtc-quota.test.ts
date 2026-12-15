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

it('does not let a pen message that starts like signalling use the signalling budget', async () => {
  const owner = await signup('แพรว');
  const house = await newHouse(owner.cookie);
  const sender = await connect<SpaceServerMsg>(`/api/houses/${house.id}/ws`, owner.cookie);
  try {
    await sender.next('welcome');
    // a repeated "t" key parses to its last value: a valid pen batch behind an rtc-looking prefix
    const disguised = '{"v":1,"t":"rtc","t":"pen","at":1,"id":1,"c":[1,2]}';
    for (let i = 0; i < 100; i++) sender.ws.send(disguised);
    await sleep(500);
    const errors = sender.msgs.flatMap((m) => (m.t === 'error' ? [m.code] : []));
    expect(errors.filter((c) => c === 'bad_message').length).toBe(100);
  } finally {
    sender.ws.close();
  }
});
