#!/usr/bin/env node
/**
 * Local-only load exercise for an isolated Wrangler instance. See docs/capacity.md.
 * The live tabs are distinct from the queued HTTP client counts, which share test identities.
 */
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const origin = 'http://127.0.0.1:8795';
const timeout = 10_000;
const maxFailures = 10;
const round = (n) => Math.round(n * 100) / 100;

function integer(value, max, name) {
  if (!/^[1-9]\d*$/.test(value) || Number(value) > max) throw new Error(`${name} must be an integer in 1..${max}`);
  return Number(value);
}

export function options(args) {
  const { values } = parseArgs({
    args,
    options: {
      clients: { type: 'string', default: '100' },
      concurrency: { type: 'string', default: '32' },
      'live-tabs': { type: 'string', default: '100' },
      'max-p95-ms': { type: 'string' },
    },
  });
  const clients = values.clients.split(',').map((count) => integer(count, 10_000, 'clients'));
  if (clients.length > 3 || clients.some((n, i) => i && n <= clients[i - 1])) {
    throw new Error('Use up to three increasing client counts');
  }
  const liveTabs = integer(values['live-tabs'], 1000, 'live-tabs');
  if (liveTabs !== 100 && liveTabs !== 1000) throw new Error('Choose 100 or 1000 live tabs');
  return {
    clients,
    liveTabs,
    concurrency: integer(values.concurrency, 64, 'concurrency'),
    maxP95: values['max-p95-ms'] !== undefined ? integer(values['max-p95-ms'], timeout, 'max-p95-ms') : undefined,
  };
}

/** Nearest-rank percentiles. Exclude queued time from service latency, include it in phase elapsed time. */
export function latency(times) {
  const sorted = times.slice().sort((a, b) => a - b);
  const at = (p) => (sorted.length ? round(sorted[Math.ceil(sorted.length * p) - 1]) : null);
  return { count: times.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), max: at(1) };
}

export async function pool(count, concurrency, task, signal) {
  let next = 0;
  let failed;
  async function lane() {
    while (next < count && !failed && !signal?.aborted) {
      try {
        await task(next++);
      } catch (error) {
        failed = error;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(count, concurrency) }, lane));
  if (failed) throw failed;
}

async function request(path, cookie, body) {
  const headers = { Origin: origin };
  if (cookie) headers.Cookie = cookie;
  if (body) headers['Content-Type'] = 'application/json';
  const response = await fetch(origin + path, {
    method: body ? 'POST' : 'GET',
    body: body && JSON.stringify(body),
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status });
  }
  return { data: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
}

async function fixtures(liveTabs) {
  const health = await request('/api/health');
  if (health.data?.ok !== true || !health.data.version?.id) throw new Error('Expected a local TangWong worker');
  const look = { skin: 2, hair: 1, style: 'short', shirt: 0, pattern: 'none' };
  const houses = [];
  // Keep each account below 30 upgrades/minute and each local IP below 30 guest creations/minute.
  for (let h = 0; h < liveTabs / 50; h++) {
    if (h === 10) await sleep(61_000);
    const members = [];
    let id;
    let invite;
    for (let m = 0; m < (liveTabs === 100 ? 5 : 2); m++) {
      const { data, cookie } = await request('/api/me', null, { name: `Load ${h}-${m}`, look });
      if (!cookie || !data.me?.uid) throw new Error('Guest setup failed');
      if (!m) {
        id = (await request('/api/houses', cookie, { name: `Local load ${h}` })).data.house.id;
        if (!/^[a-z0-9]{10}$/.test(id)) throw new Error('Missing house');
        invite = (await request(`/api/houses/${id}/invite`, cookie, {})).data.invite;
      } else {
        await request(`/api/houses/${id}/join`, cookie, { invite });
      }
      members.push({ cookie, uid: data.me.uid, id });
    }
    houses.push(members);
  }
  return houses;
}

function waitFor(socket, match) {
  return new Promise((resolve, reject) => {
    const fail = () => finish(new Error('WebSocket closed or timed out'));
    const timer = setTimeout(fail, timeout);
    function message(event) {
      if (typeof event.data !== 'string' || event.data === 'pong') return;
      try {
        const data = JSON.parse(event.data);
        if (data.t === 'error') finish(new Error('WebSocket request rejected'));
        else if (match(data)) finish();
      } catch {
        finish(new Error('Invalid WebSocket frame'));
      }
    }
    function finish(error) {
      clearTimeout(timer);
      socket.removeEventListener('message', message);
      socket.removeEventListener('error', fail);
      socket.removeEventListener('close', fail);
      if (error) reject(error);
      else resolve();
    }
    socket.addEventListener('message', message);
    socket.addEventListener('error', fail);
    socket.addEventListener('close', fail);
  });
}

async function connect(houses, tabs) {
  const times = [];
  await pool(houses.length * 50, 8, async (i) => {
    const group = i % houses.length;
    const { id, cookie } = houses[group][Math.floor(i / houses.length) % houses[group].length];
    const start = performance.now();
    const socket = new WebSocket(`${origin}/api/houses/${id}/ws?tab=capacity-${i}`, {
      headers: { Origin: origin, Cookie: cookie },
    });
    tabs[group].push(socket);
    await waitFor(socket, (m) => m.t === 'welcome' && m.house?.id === id);
    times.push(performance.now() - start);
  });
  return latency(times);
}

/** One message per house, measured at every connected browser-equivalent tab, including the sender. */
async function broadcast(tabs) {
  const text = randomUUID();
  const start = performance.now();
  const received = tabs.map((socket) =>
    waitFor(socket, (m) => m.t === 'chat' && m.msg?.text === text).then(() => performance.now() - start),
  );
  tabs[0].send(JSON.stringify({ v: 1, t: 'chat', scope: 'all', text }));
  return Promise.all(received);
}

export function route(i) {
  if (i % 5 === 0) return 'profile';
  if (i % 5 === 1) return 'house';
  return 'balance';
}

async function read({ cookie, uid, id }, type) {
  const house = `/api/houses/${id}`;
  const path = { profile: '/api/me', house, balance: `${house}/bank?view=balance` }[type];
  const { data } = await request(path, cookie);
  if (type === 'profile') return data.me?.uid === uid;
  if (type === 'house') return data.house?.id === id;
  return Number.isFinite(data.balance);
}

export async function reads(clients, concurrency, task, signal) {
  const times = { profile: [], house: [], balance: [] };
  const failures = {};
  let failed = 0;
  let active = 0;
  let peak = 0;
  const budget = new AbortController();
  const stop = signal ? AbortSignal.any([signal, budget.signal]) : budget.signal;
  const start = performance.now();
  await pool(
    clients,
    concurrency,
    async (i) => {
      const type = route(i);
      const then = performance.now();
      peak = Math.max(peak, ++active);
      try {
        if (!(await task(i, type))) throw new Error('Unexpected response');
        times[type].push(performance.now() - then);
      } catch (error) {
        const key = error.status ?? (error.name === 'TimeoutError' ? 'timeout' : 'invalid-or-network');
        failures[key] = (failures[key] ?? 0) + 1;
        if (++failed >= maxFailures) budget.abort();
      } finally {
        active--;
      }
    },
    stop,
  );
  const elapsed = performance.now() - start;
  const successes = Object.values(times).flat();
  return {
    clients,
    peak,
    elapsedMs: round(elapsed),
    okPerSecond: round((successes.length * 1000) / elapsed),
    failed,
    failures,
    skipped: clients - successes.length - failed,
    latencyMs: {
      all: latency(successes),
      ...Object.fromEntries(Object.entries(times).map(([k, list]) => [k, latency(list)])),
    },
  };
}

async function main() {
  const { clients, concurrency, liveTabs, maxP95 } = options(process.argv.slice(2));
  const houses = await fixtures(liveTabs);
  const members = houses.flat();
  const tabs = houses.map(() => []);
  const peak = () => round(process.resourceUsage().maxRSS / 1024);
  const shutdown = new AbortController();
  let ping;
  try {
    const welcomeMs = await connect(houses, tabs);
    const all = tabs.flat();
    ping = setInterval(() => {
      for (const socket of all) if (socket.readyState === WebSocket.OPEN) socket.send('ping');
    }, 25_000);
    console.log(JSON.stringify({ accounts: members.length, houses: houses.length, liveTabs: all.length, welcomeMs }));
    for (const count of clients) {
      if (all.some((socket) => socket.readyState !== WebSocket.OPEN)) throw new Error('A live tab disconnected');
      const [http, chat] = await Promise.all([
        reads(
          count,
          concurrency,
          (i, type) => read(members[(i + Math.floor(i / members.length)) % members.length], type),
          shutdown.signal,
        ),
        Promise.all(tabs.map(broadcast)),
      ]);
      console.log(JSON.stringify({ http, chatMs: latency(chat.flat()), driverPeakMiB: peak() }));
      if (all.some((socket) => socket.readyState !== WebSocket.OPEN)) throw new Error('A live tab disconnected');
      if (http.failed || http.skipped) throw new Error('HTTP failures, stopping before next phase');
      if (maxP95 && http.latencyMs.all.p95 > maxP95) throw new Error('HTTP p95 exceeded budget');
    }
  } finally {
    shutdown.abort();
    clearInterval(ping);
    for (const socket of tabs.flat()) socket.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`Capacity check failed: ${error.message}`);
    process.exitCode = 1;
  });
}
