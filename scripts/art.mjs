#!/usr/bin/env node
// Brings the pixel art into the working tree from the private repo biggo-analytics/tangwong-art.
//
//   pnpm art            copy app/** of tangwong-art (at the commit pinned in art.lock) to the same paths here
//   pnpm art --check    only verify every file is present; list the missing ones and exit 1 (copies nothing)
//   pnpm art --update   pin art.lock to the current tangwong-art main, then copy
//
// Source: the clone in $TANGWONG_ART_DIR if set (used as is), else .art-cache/tangwong-art, fetched shallow with
// a sparse checkout of app/ only (the repository also holds ~350 MB of raw LimeZu packs that builds don't need).
// Auth is whatever git already has (gh auth setup-git / https credentials locally, an SSH deploy key in CI).
// $TANGWONG_ART_REPO overrides the remote URL. Node only, no dependencies.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lockFile = path.join(root, 'art.lock');
const repoUrl = process.env.TANGWONG_ART_REPO || 'https://github.com/biggo-analytics/tangwong-art.git';
const args = new Set(process.argv.slice(2));
const check = args.has('--check');
const update = args.has('--update');

const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const fail = (msg) => {
  console.error(`art: ${msg}`);
  process.exit(1);
};

function readLock() {
  if (!fs.existsSync(lockFile)) return null;
  const line = fs
    .readFileSync(lockFile, 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith('#'));
  if (!line || !/^[0-9a-f]{40}$/.test(line)) fail('art.lock must hold a full 40-character commit sha');
  return line;
}

function writeLock(sha) {
  fs.writeFileSync(
    lockFile,
    `# Commit of biggo-analytics/tangwong-art that this tangwong commit builds with. Bump with: pnpm art --update\n${sha}\n`,
  );
}

if (update) {
  const out = git(root, 'ls-remote', repoUrl, 'refs/heads/main');
  const sha = out.split(/\s+/)[0];
  if (!/^[0-9a-f]{40}$/.test(sha ?? '')) fail('could not read tangwong-art main (no access? see CONTRIBUTING.md)');
  writeLock(sha);
  console.log(`art: art.lock -> ${sha}`);
}

const sha = readLock();
if (!sha) fail('art.lock is missing. Run: pnpm art --update');

function sourceDir() {
  if (process.env.TANGWONG_ART_DIR) {
    const dir = path.resolve(process.env.TANGWONG_ART_DIR);
    if (!fs.existsSync(path.join(dir, 'app'))) fail(`TANGWONG_ART_DIR=${dir} has no app/ folder`);
    let head = '';
    try {
      head = git(dir, 'rev-parse', 'HEAD');
    } catch {}
    if (head && head !== sha)
      console.warn(`art: warning: ${dir} is at ${head.slice(0, 8)}, art.lock pins ${sha.slice(0, 8)}`);
    return dir;
  }
  const dir = path.join(root, '.art-cache', 'tangwong-art');
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(path.join(dir, '.git'))) {
    git(dir, 'init', '-q');
    git(dir, 'remote', 'add', 'origin', repoUrl);
  }
  let head = '';
  try {
    head = git(dir, 'rev-parse', 'HEAD');
  } catch {}
  if (head !== sha) {
    console.log(`art: fetching ${sha.slice(0, 8)} from ${repoUrl} (app/ only)`);
    git(dir, 'sparse-checkout', 'set', '--cone', 'app');
    try {
      git(dir, 'fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', sha);
    } catch {
      fail('fetch failed. You need read access to biggo-analytics/tangwong-art (see CONTRIBUTING.md)');
    }
    git(dir, 'checkout', '-q', '--force', sha);
  }
  return dir;
}

function* walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (e.isFile()) yield p;
  }
}

// Only images come from tangwong-art: anything else there (a script, package.json, a workflow) is never copied, so
// write access to the art repository can't change the code that CI builds and deploys.
const IMAGE = /\.(png|webp|jpe?g|gif|ico)$/i;
// Files git tracks here are never overwritten with different content, so private art can't end up staged over a
// public file by accident (identical files count as unchanged; once the images leave this repo none are tracked).
const tracked = new Set(git(root, 'ls-files', '-z').split('\0').filter(Boolean));

const src = path.join(sourceDir(), 'app');
let copied = 0;
let unchanged = 0;
let skipped = 0;
const missing = [];
for (const from of walk(src)) {
  const rel = path.relative(src, from).split(path.sep).join('/');
  const to = path.resolve(root, rel);
  const inside = to.startsWith(root + path.sep) && !rel.split('/').some((s) => s === '..' || s === '.git');
  if (!IMAGE.test(rel) || !inside) {
    console.warn(`art: skipped ${rel} (only image files inside the repository are copied)`);
    skipped++;
    continue;
  }
  const exists = fs.existsSync(to);
  if (check) {
    if (!exists) missing.push(rel);
    continue;
  }
  if (exists && fs.statSync(to).size === fs.statSync(from).size && fs.readFileSync(to).equals(fs.readFileSync(from))) {
    unchanged++;
    continue;
  }
  if (tracked.has(rel)) {
    console.warn(`art: kept ${rel} (git tracks it here and its content differs from tangwong-art)`);
    skipped++;
    continue;
  }
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  copied++;
}

if (check) {
  if (missing.length) {
    console.error(`art: ${missing.length} file(s) missing. Run: pnpm art\n${missing.map((m) => `  ${m}`).join('\n')}`);
    process.exit(1);
  }
  console.log('art: all art files are present');
} else {
  console.log(`art: ${copied} copied, ${unchanged} unchanged, ${skipped} skipped (tangwong-art ${sha.slice(0, 8)})`);
}
