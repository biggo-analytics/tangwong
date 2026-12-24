#!/usr/bin/env node
/** Local load against the real Worker and SQLite Durable Objects. See docs/load-test.en.md. */
import { randomUUID } from 'node:crypto';
import { availableParallelism, loadavg } from 'node:os';
import { createHistogram } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createTestHarness, experimental_readRawConfig } from 'wrangler';
import { WebSocket } from 'ws';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const LOOK = { skin: 1, hair: 2, style: 'bob', shirt: 3, pattern: 'stripe' };
const now = () => performance.now();
const round = (value) => Math.round(value * 100) / 100;

export function options(args) {
  const { values } = parseArgs({
    args,
    options: {
      houses: { type: 'string' },
      peers: { type: 'string' },
      seconds: { type: 'string' },
      hz: { type: 'string' },
      spread: { type: 'boolean', default: false },
      legacy: { type: 'boolean', default: false },
    },
  });
  const count = (key, fallback, min, max) => {
    const raw = values[key] ?? String(fallback);
    if (!/^\d+$/.test(raw) || Number(raw) < min || Number(raw) > max)
      throw new Error(`--${key} must be an integer in ${min}..${max}`);
    return Number(raw);
  };
  return {
    houses: count('houses', 2, 1, 4),
    peers: count('peers', 50, 2, 50),
    seconds: count('seconds', 20, 2, 60),
    hz: count('hz', 4, 1, 4),
    spread: values.spread,
    legacy: values.legacy,
  };
}

function localServer() {
  // Whitelist the actual entry point, runtime, SQLite migrations and rate limits. No assets, routes or live credentials.
  const { rawConfig } = experimental_readRawConfig(
    { config: `${ROOT}wrangler.jsonc` },
    { useRedirectIfAvailable: false },
  );
  const { main, compatibility_date, compatibility_flags, migrations, durable_objects, ratelimits } = rawConfig;
  const config = {
    name: 'load-test',
    main,
    compatibility_date,
    compatibility_flags,
    migrations,
    durable_objects,
    ratelimits,
    vars: { SESSION_SECRET: randomUUID(), APP_NAME: 'load-test', ALLOWED_ORIGINS: '' },
  };
  return createTestHarness({ root: ROOT, workers: [{ config }] });
}

export function metric(limitMs) {
  // Keep bounded memory even for millions of deliveries. Record in microseconds, report in milliseconds.
  const h = createHistogram();
  let last = 0;
  let overLimit = 0;
  return {
    add(start, end = now()) {
      last = end;
      const elapsed = last - start;
      if (elapsed > limitMs) overLimit++;
      h.record(Math.max(1, Math.round(elapsed * 1000)));
    },
    get last() {
      return last;
    },
    get count() {
      return h.count;
    },
    summary: () => ({
      count: h.count,
      overLimit,
      p50: round(h.percentile(50) / 1000),
      p95: round(h.percentile(95) / 1000),
      p99: round(h.percentile(99) / 1000),
    }),
  };
}

export function gates({ houses, users, latencyMs, expected, errors, deliveredPerSecond, targetPerSecond }) {
  const failures = [];
  for (const [key, ms] of Object.entries({ join: 2000, welcome: 2000, chat: 500, move: 500 })) {
    if (latencyMs[key].p95 > ms) failures.push(`${key} p95 exceeds ${ms} ms`);
  }
  if (latencyMs.join.count !== users - houses) failures.push('missing joins');
  if (latencyMs.welcome.count !== users) failures.push('missing welcomes');
  if (latencyMs.chat.count !== expected.chat) failures.push('chat delivery below 100%');
  if (latencyMs.move.count < expected.move * 0.99) failures.push('move delivery below 99%');
  if (deliveredPerSecond < targetPerSecond * 0.9) failures.push('delivery rate below 90% of target');
  if (errors) failures.push('unexpected WebSocket errors, disconnects or deliveries');
  return failures;
}

async function batch(items, n, fn) {
  for (let i = 0; i < items.length; i += n) {
    await Promise.all(items.slice(i, i + n).map(fn));
  }
}

/** A single relay or a batch of complete relays; this scenario sends positive coordinates only. */
export function relayCount(b, legacy = false) {
  if (b.length === 8 && b[0] === 1) return 1;
  const count = (b.length - 1) / 8;
  if (legacy || b[0] !== 10 || !Number.isInteger(count) || count < 2 || count > 49) return 0;
  for (let offset = 1; offset < b.length; offset += 8) if (b[offset] !== 1) return 0;
  return count;
}

export async function run({ houses, peers, seconds, hz = 4, spread = false, legacy = false }, signal) {
  const users = houses * peers;
  const server = localServer();
  const join = metric(2000),
    welcome = metric(2000),
    chat = metric(500),
    move = metric(500),
    dispatchLag = metric(100);
  const rooms = Array.from({ length: houses }, (_, id) => ({ id, clients: [], bySid: new Map() }));
  const clients = Array.from({ length: users }, (_, index) => {
    const room = rooms[index % houses];
    const client = {
      index,
      room,
      seenChat: new Uint8Array(seconds),
      seenMove: new Uint8Array(seconds * hz * peers),
      sent: [],
      posts: 0,
      journalDays: 0,
    };
    room.clients.push(client);
    return client;
  });
  let errors = 0;
  let closing = false;
  const receivedFrames = { chat: 0, journal: 0, movement: 0, movementBatches: 0 };
  const expected = { chat: seconds * users, move: seconds * hz * users * (peers - 1) };

  // Match each recipient, sender and sequence exactly once. A duplicate cannot hide a missed delivery.
  function receive(client, data) {
    const { room, seenChat, seenMove } = client;
    if (typeof data === 'string') {
      const msg = JSON.parse(data);
      if (msg.t === 'join') return;
      // The first post each Bangkok day updates only that writer's private journal.
      // Count it separately, including a possible midnight rollover during the run.
      if (msg.t === 'journal') {
        const active = msg.journal?.active;
        if (
          client.posts <= client.journalDays ||
          active?.days !== client.journalDays + 1 ||
          !Number.isInteger(active.last) ||
          active.last <= (client.lastDay ?? -Infinity)
        ) {
          errors++;
          return;
        }
        client.lastDay = active.last;
        client.journalDays++;
        receivedFrames.journal++;
        return;
      }
      if (msg.t !== 'chat') {
        errors++;
        return;
      }
      receivedFrames.chat++;
      const seq = room.posts.get(msg.msg.text);
      if (!seq || seenChat[seq.id] || msg.msg.uid !== seq.uid) {
        errors++;
        return;
      }
      seenChat[seq.id] = 1;
      chat.add(seq.at);
    } else {
      // packages/protocol/src/move.ts: [op][sid:2][x:2][y:2][dir].
      const b = data;
      receivedFrames.movement++;
      const count = relayCount(b, legacy);
      if (!count) {
        errors++;
        return;
      }
      if (count > 1) receivedFrames.movementBatches++;
      for (let offset = count === 1 ? 0 : 1; offset < b.length; offset += 8) {
        const sender = room.bySid.get(b.readUInt16BE(offset + 1));
        const tick = (b.readUInt16BE(offset + 3) - 336) / 2;
        const id = tick * peers + Math.floor((sender?.index ?? 0) / houses);
        if (
          !sender ||
          sender === client ||
          sender.sent[tick] === undefined ||
          seenMove[id] ||
          b.readUInt16BE(offset + 5) !== sender.index + 4 ||
          b[offset + 7] !== 3
        ) {
          errors++;
          continue;
        }
        seenMove[id] = 1;
        move.add(sender.sent[tick]);
      }
    }
  }

  try {
    const { url } = await server.listen();
    if (url.hostname !== '127.0.0.1') throw new Error('expected isolated loopback server');
    async function request(path, cookie, body) {
      signal?.throwIfAborted();
      const headers = { Origin: url.origin, 'Content-Type': 'application/json' };
      if (cookie) headers.Cookie = cookie;
      const response = await server.fetch(path, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error(`${path.split('/').pop()} HTTP ${response.status}`);
      return response;
    }

    // The Worker limits new guests to 30 per IP per minute. Pace setup and exclude it from steady-state results.
    for (let offset = 0; offset < users; offset += 30) {
      if (offset) await sleep(61000, undefined, { signal });
      await batch(clients.slice(offset, offset + 30), 10, async (client) => {
        const r = await request('/api/me', undefined, { name: `load-${client.index}`, look: LOOK });
        client.cookie = r.headers.get('set-cookie')?.split(';')[0];
        client.uid = (await r.json()).me.uid;
        if (!client.cookie || !client.uid) throw new Error('guest creation failed');
      });
      console.error(`Created ${Math.min(offset + 30, users)}/${users} local guests`);
    }
    for (const room of rooms) {
      const owner = room.clients[0].cookie;
      const made = await request('/api/houses', owner, { name: `load-${room.id}` });
      room.house = (await made.json()).house.id;
      room.path = `/api/houses/${room.house}`;
      room.invite = (await (await request(`${room.path}/invite`, owner, {})).json()).invite;
      room.posts = new Map();
    }
    await batch(clients.slice(houses), 10, async ({ room, cookie }) => {
      const start = now();
      const r = await request(`${room.path}/join`, cookie, { invite: room.invite });
      if ((await r.json()).house.id !== room.house) throw new Error('wrong house');
      join.add(start);
    });
    await batch(clients, 10, async (client) => {
      const { room, cookie } = client;
      const start = now();
      signal?.throwIfAborted();
      const ws = new WebSocket(`ws://${url.host}${room.path}/ws?bin=1${legacy ? '' : '&batch=1'}`, {
        headers: { Origin: url.origin, Cookie: cookie },
        handshakeTimeout: 15000,
        perMessageDeflate: false,
      });
      client.ws = ws;
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('welcome timed out')), 15000);
        const broken = () => {
          if (!closing) errors++;
          clearTimeout(timer);
          reject(new Error('connection failed'));
        };
        ws.on('error', broken);
        ws.on('close', broken);
        ws.on('message', (data, binary) => {
          if (closing) return;
          try {
            if (client.ready) return receive(client, binary ? data : data.toString());
            const m = JSON.parse(data);
            if (m.t !== 'welcome' || room.bySid.has(m.sid) || m.house.id !== room.house) return broken();
            room.bySid.set(m.sid, client);
            client.ready = true;
            welcome.add(start);
            clearTimeout(timer);
            resolve();
          } catch {
            broken();
          }
        });
      });
    });

    // Same interest area. A rotating sender posts once per second in each house.
    // For independent movement, stagger users across up to twenty groups per interval.
    const load = [loadavg()[0]];
    const start = now();
    const width = spread ? Math.ceil(users / 20) : users;
    for (let tick = 0; tick < seconds * hz; tick++) {
      for (let i = 0; i < users; i++) {
        const client = clients[i];
        if (i % width === 0) {
          const scheduled = start + ((tick + i / users) * 1000) / hz;
          // Keep each group's 150 ms recovery spacing independent of the Worker's sliding rate limits.
          const due = Math.max(scheduled, (client.sent.at(-1) ?? -Infinity) + 150);
          await sleep(Math.max(0, due - now()), undefined, { signal });
          dispatchLag.add(scheduled);
        }
        const b = Buffer.alloc(6);
        b[0] = 1;
        b.writeUInt16BE(336 + tick * 2, 1);
        b.writeUInt16BE(client.index + 4, 3);
        b[5] = 3;
        client.sent.push(now());
        client.ws.send(b);
      }
      if (tick % hz === 0) {
        load.push(loadavg()[0]);
        for (const room of rooms) {
          const id = tick / hz;
          const sender = room.clients[id % peers];
          const text = `load-${room.id}-${id}`;
          room.posts.set(text, { id, uid: sender.uid, at: now() });
          sender.posts++;
          sender.ws.send(JSON.stringify({ v: 1, t: 'chat', scope: 'all', text }));
        }
      }
    }
    const lastSent = now();
    const end = start + seconds * 1000;
    await sleep(Math.max(0, end - now()), undefined, { signal });
    while (now() < end + 3000 && (chat.count < expected.chat || move.count < expected.move))
      await sleep(25, undefined, { signal });
    // Count late receipts, but not the idle timeout spent waiting for an already dropped frame.
    const duration = (Math.max(end, lastSent, chat.last, move.last) - start) / 1000;
    for (const client of clients) if (client.posts && !client.journalDays) errors++;
    const report = {
      houses,
      peers,
      users,
      seconds,
      movementHz: hz,
      spread,
      legacy,
      receivedFrames,
      host: { cpus: availableParallelism(), minLoad1m: round(Math.min(...load)), maxLoad1m: round(Math.max(...load)) },
      dispatchOverrunMs: round(Math.max(0, lastSent - end)),
      elapsedSeconds: round(duration),
      expected,
      errors,
      latencyMs: { join: join.summary(), welcome: welcome.summary(), chat: chat.summary(), move: move.summary() },
      dispatchLagMs: dispatchLag.summary(),
      targetPerSecond: (expected.chat + expected.move) / seconds,
      deliveredPerSecond: round((chat.count + move.count) / duration),
    };
    return { ...report, failures: gates(report) };
  } finally {
    closing = true;
    try {
      for (const client of clients) client.ws?.terminate();
    } finally {
      await server.close();
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    const report = await run(options(process.argv.slice(2)), controller.signal);
    console.log(JSON.stringify(report, null, 2));
    if (report.failures.length) process.exitCode = 1;
  } catch (e) {
    console.error(`Load test stopped: ${e.message}`);
    process.exitCode = 1;
  }
}
