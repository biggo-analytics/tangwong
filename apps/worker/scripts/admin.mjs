#!/usr/bin/env node
// Operator tools for a TangWong deployment. Talks to /api/admin with the ADMIN_TOKEN you set as a Worker secret.
//   pnpm admin houses                       every house, least recently active first
//   pnpm admin house <id>                   one house (no chat, no member names)
//   pnpm admin delete <id> --yes            erase a house with its tables, chips and files
//   pnpm admin forget <house> <uid> --yes   erasure request for one person in one house (also if removed)
//   pnpm admin forget-account <uid> --yes   erase linked sign-ins and the saved profile
//   pnpm admin sweep                        erase houses idle past HOUSE_IDLE_DAYS now
// Token: $TANGWONG_ADMIN_TOKEN or the file ~/.tangwong-admin-token. Site: $TANGWONG_URL (default below).
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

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

async function call(method, path) {
  const res = await fetch(`${BASE}/api/admin${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token()}`,
      ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
    },
    body: method === 'POST' ? '{}' : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(`${res.status} ${data.error ?? ''}`);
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

switch (cmd) {
  case 'houses': {
    const { houses, idleDays } = await call('GET', '/houses');
    console.log(`${houses.length} houses · erased after ${idleDays} idle days`);
    for (const h of houses) console.log(`${h.id}  ${day(h.created)}  idle ${idle(h.active).padEnd(9)}  ${h.name}`);
    break;
  }
  case 'house': {
    need(1, 'house <id>');
    const { house } = await call('GET', `/houses/${pos[0]}`);
    console.log({ ...house, created: day(house.created), active: `${day(house.active)} (idle ${idle(house.active)})` });
    break;
  }
  case 'delete':
    need(1, 'delete <id> --yes');
    confirm();
    await call('POST', `/houses/${pos[0]}/delete`);
    console.log(`erased house ${pos[0]}`);
    break;
  case 'forget': {
    need(2, 'forget <house> <uid> --yes');
    confirm();
    const r = await call('POST', `/houses/${pos[0]}/members/${pos[1]}/forget`);
    console.log(`erased what ${pos[1]} wrote in ${pos[0]} (${r.files} files)`);
    break;
  }
  case 'forget-account':
    need(1, 'forget-account <uid> --yes');
    confirm();
    await call('POST', `/accounts/${pos[0]}/forget`);
    console.log(`erased sign-ins and profile of ${pos[0]}`);
    break;
  case 'sweep': {
    const r = await call('POST', '/sweep');
    console.log(`checked ${r.checked} idle houses, erased ${r.erased.length}: ${r.erased.join(' ') || '-'}`);
    break;
  }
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
