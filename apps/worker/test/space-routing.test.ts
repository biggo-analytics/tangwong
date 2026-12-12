import { env, runInDurableObject } from 'cloudflare:test';
import { encodeMove, type PushPayload, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it, vi } from 'vitest';
import { SpaceDO } from '../src/space-do';
import { connect, inviteAndJoin, newHouse, signup } from './helpers';

it('routes signalling to one live tab and DMs to every tab of just the two participants', async () => {
  const owner = await signup('แพรว');
  const guest = await signup('บอย');
  const bystander = await signup('แอน');
  const house = await newHouse(owner.cookie);
  await inviteAndJoin(owner.cookie, guest.cookie, house.id);
  await inviteAndJoin(owner.cookie, bystander.cookie, house.id);
  const path = `/api/houses/${house.id}/ws`;
  const reconnect = () => connect<SpaceServerMsg>(`${path}?tab=guest-primary`, guest.cookie);
  const first = await reconnect();
  const stale = (await first.next('welcome')).sid;
  const [sender, second, receiver, other, outside] = await Promise.all([
    connect<SpaceServerMsg>(path, owner.cookie),
    connect<SpaceServerMsg>(path, owner.cookie),
    reconnect(),
    connect<SpaceServerMsg>(path, guest.cookie),
    connect<SpaceServerMsg>(path, bystander.cookie),
  ]);
  const active = [sender, second, receiver, other, outside];
  try {
    const to = (await receiver.next('welcome')).sid;
    const from = (await sender.next('welcome')).sid;
    sender.send({ t: 'rtc', to: stale, data: { kind: 'bye' } });
    expect((await sender.next('error')).code).toBe('no_target');
    sender.send({ t: 'rtc', to, data: { kind: 'bye' } });
    sender.send({ t: 'dm', to: guest.uid, text: 'ส่วนตัว' });
    // Wait for the next broadcast on each socket before checking for duplicates and leaks.
    sender.send({ t: 'chat', scope: 'all', text: 'ครบ' });
    await Promise.all(active.map((c) => c.next('chat')));
    for (const c of active) {
      const rtc = c.msgs.filter((m) => m.t === 'rtc');
      expect(rtc.map((m) => m.from)).toEqual(c === receiver ? [from] : []);
      const dms = c.msgs.filter((m) => m.t === 'dm');
      expect(dms.map((m) => m.msg.text)).toEqual(c === outside ? [] : ['ส่วนตัว']);
    }
  } finally {
    for (const c of [first, ...active]) c.ws.close();
  }
});

it('rebuilds routing after a cold start with both legacy and tagged sockets', async () => {
  const owner = await signup('แพรว');
  const guest = await signup('บอย');
  const house = await newHouse(owner.cookie);
  await inviteAndJoin(owner.cookie, guest.cookie, house.id);
  const path = `/api/houses/${house.id}/ws`;
  const a = await connect<SpaceServerMsg>(path, owner.cookie);
  const b = await connect<SpaceServerMsg>(path, guest.cookie);
  try {
    const { sid } = await a.next('welcome');
    const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
    await runInDurableObject(stub, async (_o: SpaceDO, state) => {
      const sender = state.getWebSockets(`sid:${sid}`)[0]!;
      const receiver = state.getWebSockets(`uid:${guest.uid}`)[0]!;
      // A pre-upgrade tab has a persisted attachment, but no runtime tags.
      const { 0: client, 1: legacy } = new WebSocketPair();
      state.acceptWebSocket(legacy);
      client.accept();
      legacy.serializeAttachment({ ...receiver.deserializeAttachment(), sid: 65534 });
      const sent = vi.spyOn(legacy, 'send');
      try {
        const cold = new SpaceDO(state, env);
        await cold.webSocketMessage(sender, JSON.stringify({ v: 1, t: 'rtc', to: 65534, data: { kind: 'bye' } }));
        await cold.webSocketMessage(sender, JSON.stringify({ v: 1, t: 'dm', to: guest.uid, text: 'สวัสดี' }));
        expect(sent.mock.calls.map(([msg]) => JSON.parse(String(msg)).t)).toEqual(['rtc', 'dm']);
      } finally {
        sent.mockRestore();
        client.close();
      }
    });
    expect((await b.next('dm')).msg.text).toBe('สวัสดี');
    expect(b.msgs.some((m) => m.t === 'rtc')).toBe(false);
  } finally {
    a.ws.close();
    b.ws.close();
  }
});

it('reads a stationary peer attachment only once across moves from different senders after waking', async () => {
  const owner = await signup('นัท');
  const house = await newHouse(owner.cookie);
  const open = () => connect<SpaceServerMsg>(`/api/houses/${house.id}/ws`, owner.cookie);
  const clients = await Promise.all([open(), open(), open()]);
  try {
    const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
    await runInDurableObject(stub, async (_o: SpaceDO, state) => {
      const cold = new SpaceDO(state, env);
      const [listener, ...senders] = state.getWebSockets();
      const reads = vi.spyOn(listener!, 'deserializeAttachment');
      try {
        const frame = encodeMove({ x: 240, y: 0, dir: 'down' });
        for (const sender of senders) await cold.webSocketMessage(sender, frame.buffer as ArrayBuffer);
        expect(reads).toHaveBeenCalledTimes(1);
      } finally {
        reads.mockRestore();
      }
    });
  } finally {
    for (const c of clients) c.ws.close();
  }
});

it('queues a large push once per offline device across SQL batches, excluding online and unrelated people', async () => {
  const owner = await signup('นัท');
  const house = await newHouse(owner.cookie);
  const client = await connect<SpaceServerMsg>(`/api/houses/${house.id}/ws`, owner.cookie);
  try {
    await client.next('welcome');
    const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
    await runInDurableObject(stub, (o: SpaceDO, state) => {
      const sql = state.storage.sql;
      const offline = Array.from({ length: 103 }, (_, i) => `away-${i}`);
      const devices = [...offline, offline[0]!, owner.uid, 'outside'];
      for (const [index, uid] of devices.entries())
        sql.exec(
          "INSERT INTO push_subs(uid,endpoint,p256dh,auth,vapid,at) VALUES(?,?,'p','a','v',0)",
          uid,
          `https://push.invalid/${index}`,
        );
      const queue = o as unknown as {
        queuePush(uids: string[], actor: string, payload: PushPayload, ttl: number): void;
      };
      const payload: PushPayload = { v: 1, title: 'บ้าน', body: 'แจ้งเตือน', tag: 'daily', url: '/' };
      const exec = vi.spyOn(sql, 'exec');
      try {
        queue.queuePush([...offline, owner.uid, offline[0]!], owner.uid, payload, 60);
        expect(exec).toHaveBeenCalledTimes(2);
      } finally {
        exec.mockRestore();
      }
      const jobs = sql.exec<{ sub: number; uid: string }>('SELECT sub,uid FROM push_out ORDER BY sub').toArray();
      expect(jobs.map((j) => j.uid)).toEqual([...offline, offline[0]]);
      expect(new Set(jobs.map((j) => j.sub)).size).toBe(jobs.length);
    });
  } finally {
    client.ws.close();
  }
});
