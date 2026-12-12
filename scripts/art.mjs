#!/usr/bin/env node
// Brings the pixel art into the working tree from the private repo biggo-analytics/tangwong-art.
//
//   pnpm art                 copy app/** of tangwong-art (at the commit pinned in art.lock) to the same paths here
//   pnpm art --check         only verify every file is present and art.manifest lists them all; exit 1 if not
//   pnpm art --release       offline check of a clean pinned checkout, installed bytes and manifest before a deploy
//   pnpm art --update        pin art.lock to the current tangwong-art main, then copy and rewrite art.manifest
//   pnpm art --manifest      rewrite art.manifest from tangwong-art at the commit in art.lock, then copy
//   pnpm art --placeholders  needs no access: draw a plain image of the right size for each file in art.manifest that
//                            is missing here, so the web client builds and its tests run without the real art
//
// Source: the clone in $TANGWONG_ART_DIR if set (used as is), else .art-cache/tangwong-art, fetched shallow with
// a sparse checkout of app/ only (the repository also holds ~350 MB of raw LimeZu packs that builds don't need).
// Auth is whatever git already has (gh auth setup-git / https credentials locally, an SSH deploy key in CI).
// $TANGWONG_ART_REPO overrides the remote URL. Node only, no dependencies.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lockFile = path.join(root, 'art.lock');
const manifestFile = path.join(root, 'art.manifest');
const repoUrl = process.env.TANGWONG_ART_REPO || 'https://github.com/biggo-analytics/tangwong-art.git';
const args = new Set(process.argv.slice(2));
const release = args.has('--release');
const check = release || args.has('--check');
const update = args.has('--update');
const writeManifest = update || args.has('--manifest');
const placeholders = args.has('--placeholders');

const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const fail = (msg) => {
  console.error(`art: ${msg}`);
  process.exit(1);
};

if (release && args.size !== 1) fail('--release cannot be combined with other options');

// Only images come from tangwong-art: anything else there (a script, package.json, a workflow) is never copied, so
// write access to the art repository can't change the code that CI builds and deploys.
const IMAGE = /\.(png|webp|jpe?g|gif|ico)$/i;
// A path from tangwong-art or art.manifest lands inside this repository, never in .git.
const insideRepo = (rel) => {
  const to = path.resolve(root, rel);
  return to.startsWith(root + path.sep) && !rel.split('/').some((s) => s === '..' || s === '.git') ? to : null;
};
// Files git tracks here are never overwritten, so private art or a placeholder can't end up staged over a public
// file by accident (identical files count as unchanged; once the images leave this repo none are tracked).
const trackedFiles = () => new Set(git(root, 'ls-files', '-z').split('\0').filter(Boolean));

// ---------- PNG: read the size of the real art, draw placeholders of the same size ----------

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const pngChunk = (type, data) => {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
};

/** Width and height of a PNG file, or null when it is not a PNG. */
function pngSize(file) {
  const head = Buffer.alloc(24);
  const fd = fs.openSync(file, 'r');
  try {
    fs.readSync(fd, head, 0, 24, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (!head.subarray(0, 8).equals(PNG_SIGNATURE) || head.toString('latin1', 12, 16) !== 'IHDR') return null;
  return { w: head.readUInt32BE(16), h: head.readUInt32BE(20) };
}

/** A see-through grey checkerboard (8 px squares), plainly not the real image, at the size the code expects. */
function placeholderPng(w, h) {
  const row = w * 4 + 1;
  const raw = Buffer.alloc(row * h); // each row starts with filter type 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * row + 1 + x * 4;
      const v = ((x >> 3) + (y >> 3)) & 1 ? 120 : 200;
      raw[i] = v;
      raw[i + 1] = v;
      raw[i + 2] = v;
      raw[i + 3] = 160;
    }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- art.manifest: every image tangwong-art provides, with its size ----------

const MANIFEST_HEAD = [
  '# Every image that tangwong-art provides at the commit in art.lock: path, width and height in pixels.',
  '# `pnpm art --placeholders` draws a plain image of each size, so the app builds without the private art.',
  '# Written by `pnpm art --update` and `pnpm art --manifest`. `pnpm art --check` fails when it is out of date.',
];

function readManifest() {
  if (!fs.existsSync(manifestFile)) fail('art.manifest is missing');
  return fs
    .readFileSync(manifestFile, 'utf8')
    .split('\n')
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => {
      const m = /^(\S+) (\d+) (\d+)$/.exec(l);
      if (!m || !IMAGE.test(m[1])) fail(`art.manifest: cannot read the line "${l}"`);
      return { rel: m[1], w: Number(m[2]), h: Number(m[3]) };
    });
}

if (placeholders) {
  const tracked = trackedFiles();
  let drawn = 0;
  let present = 0;
  for (const { rel, w, h } of readManifest()) {
    const to = insideRepo(rel);
    if (!to || !/\.png$/i.test(rel) || w < 1 || h < 1 || w > 8192 || h > 8192)
      fail(`art.manifest: will not draw ${rel} (${w}x${h})`);
    if (fs.existsSync(to) || tracked.has(rel)) {
      present++;
      continue;
    }
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, placeholderPng(w, h));
    drawn++;
  }
  console.log(`art: ${drawn} placeholder(s) drawn, ${present} file(s) already here`);
  console.log('art: placeholders are for building and testing only; `pnpm art` replaces them with the real art');
  process.exit(0);
}

// ---------- copying the real art ----------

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
  const dir = path.resolve(process.env.TANGWONG_ART_DIR || path.join(root, '.art-cache', 'tangwong-art'));
  if (release) {
    // Never fetch, update a checkout or replace files during release verification.
    if (!fs.existsSync(path.join(dir, '.git')) || !fs.existsSync(path.join(dir, 'app')))
      fail('a local tangwong-art checkout is required for release. Run: pnpm art');
    if (git(dir, 'rev-parse', 'HEAD') !== sha) fail('tangwong-art HEAD does not match art.lock');
    if (git(dir, 'status', '--porcelain', '--untracked-files=all', '--ignored', '--', 'app'))
      fail('tangwong-art app/ must be clean for release');
    return dir;
  }
  if (process.env.TANGWONG_ART_DIR) {
    if (!fs.existsSync(path.join(dir, 'app'))) fail(`TANGWONG_ART_DIR=${dir} has no app/ folder`);
    let head = '';
    try {
      head = git(dir, 'rev-parse', 'HEAD');
    } catch {}
    if (head && head !== sha)
      console.warn(`art: warning: ${dir} is at ${head.slice(0, 8)}, art.lock pins ${sha.slice(0, 8)}`);
    return dir;
  }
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

const tracked = check ? null : trackedFiles();
const src = path.join(sourceDir(), 'app');
let copied = 0;
let unchanged = 0;
let skipped = 0;
const missing = [];
const listed = [];
for (const from of walk(src)) {
  const rel = path.relative(src, from).split(path.sep).join('/');
  const to = insideRepo(rel);
  if (!IMAGE.test(rel) || !to) {
    console.warn(`art: skipped ${rel} (only image files inside the repository are copied)`);
    skipped++;
    continue;
  }
  const size = pngSize(from);
  if (size) listed.push(`${rel} ${size.w} ${size.h}`);
  else console.warn(`art: ${rel} is not a PNG, so art.manifest leaves it out and it gets no placeholder`);
  const exists = fs.existsSync(to);
  if (check && !release) {
    if (!exists) missing.push(rel);
    continue;
  }
  if (exists && fs.statSync(to).size === fs.statSync(from).size && fs.readFileSync(to).equals(fs.readFileSync(from))) {
    unchanged++;
    continue;
  }
  if (release) {
    missing.push(rel);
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

const manifest = `${[...MANIFEST_HEAD, ...listed.sort()].join('\n')}\n`;
const manifestNow = fs.existsSync(manifestFile) ? fs.readFileSync(manifestFile, 'utf8') : '';
if (writeManifest && manifest !== manifestNow) {
  fs.writeFileSync(manifestFile, manifest);
  console.log(`art: art.manifest rewritten (${listed.length} images)`);
}

if (check) {
  if (release && !listed.length) fail('no PNG images in the pinned checkout');
  let ok = true;
  if (missing.length) {
    const reason = release ? 'missing or different from the pinned art' : 'missing';
    console.error(
      `art: ${missing.length} file(s) ${reason}. Run: pnpm art\n${missing.map((m) => `  ${m}`).join('\n')}`,
    );
    ok = false;
  }
  if (manifest !== manifestNow) {
    console.error(`art: art.manifest does not match tangwong-art ${sha.slice(0, 8)}. Run: pnpm art --manifest`);
    ok = false;
  }
  if (!ok) process.exit(1);
  console.log('art: all art files are present and art.manifest lists them');
} else {
  console.log(`art: ${copied} copied, ${unchanged} unchanged, ${skipped} skipped (tangwong-art ${sha.slice(0, 8)})`);
}
