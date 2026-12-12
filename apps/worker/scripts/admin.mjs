#!/usr/bin/env node
// Operator tools for a TangWong deployment. Talks to /api/admin with the ADMIN_TOKEN you set as a Worker secret.
//   pnpm admin houses                       every house, least recently active first
//   pnpm admin index-houses [cursor] --yes [--all]   index existing memberships, up to 20 rows per request
//   pnpm admin house <id>                   one house (no chat, no member names)
//   pnpm admin delete <id> --yes            erase a house with its tables, chips and files
//   pnpm admin forget <house> <uid> --yes   erasure request for one person in one house (also if removed)
//   pnpm admin forget-account <uid> --yes   erase linked sign-ins and the saved profile
//   pnpm admin dashboard [cursor] [--html]  current page of metrics, flags and support tickets
//   pnpm admin feature <name> on|off --yes  toggle newHouses, musicSearch or reports
//   pnpm admin close-report <id> --yes       permanently remove a resolved report
// Token: $TANGWONG_ADMIN_TOKEN or the file ~/.tangwong-admin-token. Site: $TANGWONG_URL (default below).
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { dashboard, safe } from './dashboard.mjs';

const BASE = (process.env.TANGWONG_URL ?? 'https://tangwong.biggo-analytics.dev').replace(/\/$/, '');
const [cmd, ...args] = process.argv.slice(2);
const yes = args.includes('--yes');
const pos = args.filter((a) => !a.startsWith('--'));

function token() {
  if (process.env.TANGWONG_ADMIN_TOKEN) return process.env.TANGWONG_ADMIN_TOKEN.trim();
  try {
    return readFileSync(join(homedir(), '.tangwong-admin-token'), 'utf8').trim();
  } catch {
    console.error('No admin token: set TANGWONG_ADMIN_TOKEN or create ~/.tangwong-admin-token (see docs/DEPLOY.md).');
    process.exit(2);
  }
}

async function call(method, path, payload = {}) {
  const site = new URL(BASE);
  if (
    site.origin !== BASE ||
    (site.protocol !== 'https:' &&
      !(site.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(site.hostname)))
  ) {
    throw new Error('Use an HTTPS origin or a loopback test origin.');
  }
  const res = await fetch(`${BASE}/api/admin${path}`, {
    method,
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
    headers: {
      Authorization: `Bearer ${token()}`,
      ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
    },
    body: method === 'POST' ? JSON.stringify(payload) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!data || typeof data !== 'object' || (method === 'POST' && res.ok && data.ok !== true)) {
    throw new Error(`No acknowledgement from the operator API (HTTP ${res.status}). Verify state before retrying.`);
  }
  if (!res.ok) {
    console.error(`${res.status} ${safe(data.error ?? '')}`);
    process.exit(1);
  }
  return data;
}

const day = (t) => new Date(t).toISOString().slice(0, 10);
const idle = (t) => `${Math.floor((Date.now() - t) / 86_400_000)} days`;
const need = (n, usage) => {
  if (pos.length < n) {
    console.error(`usage: pnpm admin ${usage}`);
    process.exit(2);
  }
};
const confirm = () => {
  if (!yes) {
    console.error('This erases data for good. Run again with --yes.');
    process.exit(2);
  }
};

const houseId = (id) => {
  if (!/^[a-z0-9]{10}$/.test(id)) throw new Error('Invalid house ID');
  return id;
};
const userId = (id) => {
  if (!/^u[A-Za-z0-9]{20}$/.test(id)) throw new Error('Invalid user ID');
  return id;
};
switch (cmd) {
  case 'dashboard': {
    const after = pos[0] ?? '';
    if (after && !/^[a-z0-9]{10}$/.test(after)) throw new Error('Invalid cursor');
    console.log(dashboard(await call('GET', `/overview?after=${after}`), args.includes('--html'), BASE));
    break;
  }
  case 'index-houses': {
    const valid = (s) => typeof s === 'string' && /^[a-z0-9]{10}\.(0|[1-9]\d{0,15})$/.test(s);
    let cursor = pos[0] ?? '';
    if (!yes || pos.length > 1 || (cursor && !valid(cursor)))
      throw new Error('Use index-houses [cursor] --yes [--all]');
    for (;;) {
      const { processed, next } = await call('POST', '/index-houses', { cursor });
      if (
        !Number.isInteger(processed) ||
        processed < 0 ||
        processed > 20 ||
        (next !== null && (!valid(next) || next === cursor))
      )
        throw new Error('Invalid indexing response. Resume from the last confirmed cursor.');
      console.log(`Processed ${processed} memberships. ${next ? `Resume at ${next}` : 'Complete.'}`);
      if (!next || !args.includes('--all')) break;
      cursor = next;
      // Leave room within the 30/minute operator budget.
      await new Promise((resolve) => setTimeout(resolve, 2500));
    }
    break;
  }
  case 'feature': {
    need(2, 'feature newHouses|musicSearch|reports on|off --yes');
    const [name, value] = pos;
    if (!['on', 'off'].includes(value) || !['newHouses', 'musicSearch', 'reports'].includes(name) || !yes)
      throw new Error('Use a known feature and on|off --yes');
    await call('POST', '/features', { name, enabled: value === 'on' });
    console.log(name, value);
    break;
  }
  case 'close-report': {
    need(1, 'close-report <id> --yes');
    if (!/^[a-z0-9]{16}$/.test(pos[0])) throw new Error('Invalid report ID');
    confirm();
    await call('POST', `/reports/${pos[0]}/close`);
    console.log('Report closed');
    break;
  }
  case 'houses': {
    const { houses } = await call('GET', '/houses');
    console.log(`${houses.length} houses (none is erased for being idle)`);
    for (const h of houses)
      console.log(`${h.id}  ${day(h.created)}  idle ${idle(h.active).padEnd(9)}  ${safe(h.name)}`);
    break;
  }
  case 'house': {
    need(1, 'house <id>');
    const { house } = await call('GET', `/houses/${houseId(pos[0])}`);
    console.log({ ...house, created: day(house.created), active: `${day(house.active)} (idle ${idle(house.active)})` });
    break;
  }
  case 'delete':
    need(1, 'delete <id> --yes');
    confirm();
    await call('POST', `/houses/${houseId(pos[0])}/delete`);
    console.log(`erased house ${pos[0]}`);
    break;
  case 'forget': {
    need(2, 'forget <house> <uid> --yes');
    confirm();
    const r = await call('POST', `/houses/${houseId(pos[0])}/members/${userId(pos[1])}/forget`);
    if (r.houseMissing) {
      console.warn('House not found. Cleared any stale reference. Check the house id before closing the request.');
      process.exitCode = 1;
      break;
    }
    console.log(`erased what ${pos[1]} wrote in ${pos[0]} (${r.files} files)`);
    break;
  }
  case 'forget-account':
    need(1, 'forget-account <uid> --yes');
    confirm();
    await call('POST', `/accounts/${userId(pos[0])}/forget`);
    console.log(`erased sign-ins and profile of ${pos[0]}`);
    break;
  default:
    console.log(
      readFileSync(new URL(import.meta.url))
        .toString()
        .split('\n')
        .filter((l) => l.startsWith('//'))
        .join('\n')
        .replace(/^\/\/ ?/gm, ''),
    );
}
