#!/usr/bin/env node
/**
 * Web Push keys (ADR 0019). Makes a P-256 key pair and stores the private key as the Worker secret VAPID_PRIVATE_KEY
 * (PKCS #8 DER, base64url) without ever printing it or writing it to disk. Prints only the public key, which the
 * Worker also works out from the secret by itself: there is nothing else to set.
 *
 *   pnpm vapid                  set it on Cloudflare (`wrangler secret put`); refuses if the Worker has one already
 *   pnpm vapid --rotate         replace it: every browser has to turn notifications on again (old subscriptions die)
 *   pnpm vapid --local          write it into apps/worker/.dev.vars instead, for `pnpm dev` and `pnpm start`
 *   pnpm vapid --name <worker>  other options go to wrangler as they are (another Worker, --env, --config …)
 *
 * Needs `npx wrangler login` first (except --local).
 */
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const NAME = 'VAPID_PRIVATE_KEY';
const WORKER = join(dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'worker');
const args = process.argv.slice(2).filter((a) => a !== '--');
const rotate = args.includes('--rotate');
const local = args.includes('--local');
const wranglerArgs = args.filter((a) => a !== '--rotate' && a !== '--local');
if (args.includes('--help') || args.includes('-h')) {
  console.log('usage: pnpm vapid [--rotate] [--local] [wrangler options such as --name <worker> or --env <env>]');
  process.exit(0);
}

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const secret = privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64url');
const { x, y } = publicKey.export({ format: 'jwk' });
const pub = Buffer.concat([Buffer.of(4), Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url')]).toString(
  'base64url',
);

const wrangler = (cmd, opts) =>
  spawnSync('pnpm', ['exec', 'wrangler', ...cmd, ...wranglerArgs], { cwd: WORKER, ...opts });

if (local) {
  const file = join(WORKER, '.dev.vars');
  const lines = existsSync(file) ? readFileSync(file, 'utf8').split('\n') : [];
  const at = lines.findIndex((l) => l.startsWith(`${NAME}=`));
  if (at >= 0 && !rotate) {
    console.error(`${NAME} is in apps/worker/.dev.vars already. Run again with --rotate to replace it.`);
    process.exit(1);
  }
  if (at >= 0) lines[at] = `${NAME}=${secret}`;
  else lines.splice(lines.at(-1) === '' ? -1 : lines.length, 0, `${NAME}=${secret}`);
  // A new file is private from the start. The mode of one that exists only changes with chmod.
  writeFileSync(file, `${lines.join('\n').replace(/\n*$/, '')}\n`, { mode: 0o600 });
  chmodSync(file, 0o600);
  console.log(`${NAME} written to apps/worker/.dev.vars (its value was not shown).`);
} else {
  const list = wrangler(['secret', 'list', '--format', 'json'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  let names;
  try {
    names = JSON.parse(list.stdout).map((s) => s.name);
  } catch {
    console.error('Could not list the Worker secrets. Log in with `npx wrangler login` and deploy the Worker first.');
    process.exit(1);
  }
  if (names.includes(NAME) && !rotate) {
    console.error(`The Worker has ${NAME} already. A new key ends every subscription made with the old one,`);
    console.error('so everyone has to turn notifications on again. Run again with --rotate if that is what you want.');
    process.exit(1);
  }
  // the value goes to wrangler on stdin only: it is never an argument, an environment variable, a file or output
  const put = wrangler(['secret', 'put', NAME], { input: secret, stdio: ['pipe', 'inherit', 'inherit'] });
  if (put.status !== 0) {
    console.error(`wrangler secret put ${NAME} failed.`);
    process.exit(put.status ?? 1);
  }
  console.log(`${NAME} is set on Cloudflare (its value was not shown).`);
}
console.log('');
console.log('Public key (browsers subscribe with it; GET /api/houses/<id>/push answers the same one):');
console.log(`  ${pub}`);
console.log('Nothing else to set: the Worker works the public key out from the secret.');
