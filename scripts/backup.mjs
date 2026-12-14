// Offline only. Stop Wrangler and all writers before creating a snapshot.
// Format v1: authenticated magic + salt + IV, encrypted manifest length + JSON + file bytes, GCM tag.
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  realpathSync,
  rmSync,
  unlinkSync,
  writeSync,
} from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DEFAULT_STATE = fileURLToPath(new URL('../apps/worker/.wrangler/state', import.meta.url));
const MAGIC = Buffer.from('TWSNAP01');
const HEADER = MAGIC.length + 16 + 12;
const TAG = 16;
const CHUNK = 1024 * 1024;
// GCM allows at most 2^39 - 256 bits of plaintext per IV.
const MAX_PLAINTEXT = 2 ** 36 - 32;
const MAX_MANIFEST = 8 * CHUNK;
const MAX_ENTRIES = 50_000;
const unsafe = () => new Error('Unsafe archive path or invalid manifest');

function directory(path) {
  if (!lstatSync(path).isDirectory() || realpathSync.native(path) !== path) throw unsafe();
}

function checkName(name) {
  if (typeof name !== 'string' || name.length > 4096 || /[\\:\p{Cc}\p{Cs}\uFFFD]/u.test(name)) throw unsafe();
  const segments = name.split('/');
  if (
    segments.length > 64 ||
    segments.some((x) => !x || /[. ]$/.test(x) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(x))
  )
    throw unsafe();
}

/** Entries are ordered [relative path, byte count or null for directory]. Require parents before children. */
export function validateManifest(entries, bytes) {
  if (!Array.isArray(entries) || !entries.length || entries.length > MAX_ENTRIES) throw unsafe();
  const paths = new Map();
  let total = 0;
  for (const item of entries) {
    if (!Array.isArray(item) || item.length !== 2) throw unsafe();
    const [name, size] = item;
    checkName(name);
    const split = name.lastIndexOf('/');
    if (paths.has(name) || (split >= 0 && paths.get(name.slice(0, split)) !== null)) throw unsafe();
    if (size !== null) {
      if (!Number.isSafeInteger(size) || size < 0) throw unsafe();
      total += size;
    }
    paths.set(name, size);
  }
  if (!Number.isSafeInteger(total) || total !== bytes) throw unsafe();
}

const stamp = (s) => [s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs].join(':');

function scan(root) {
  const entries = [];
  const stamps = [];
  let nameBytes = 0;
  function visit(name) {
    const path = join(root, name);
    const info = lstatSync(path, { bigint: true });
    const dir = info.isDirectory();
    if (!dir && (!info.isFile() || info.nlink !== 1n)) throw unsafe();
    if (name) {
      nameBytes += Buffer.byteLength(name);
      if (entries.length >= MAX_ENTRIES || nameBytes > MAX_MANIFEST) throw unsafe();
      checkName(name);
      entries.push([name, dir ? null : Number(info.size)]);
      stamps.push(stamp(info));
    }
    if (dir) {
      for (const child of readdirSync(path).sort()) visit(name ? `${name}/${child}` : child);
    }
  }
  directory(root);
  visit('');
  if (!entries.some(([, size]) => size !== null)) throw new Error('No local state files found');
  return { entries, stamps };
}

function openInput(path) {
  directory(dirname(path));
  const info = lstatSync(path, { bigint: true });
  if (!info.isFile() || info.nlink !== 1n) throw unsafe();
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  if (stamp(fstatSync(fd, { bigint: true })) !== stamp(info)) {
    closeSync(fd);
    throw unsafe();
  }
  return fd;
}

function read(fd, length, position) {
  const data = Buffer.allocUnsafe(length);
  let offset = 0;
  while (offset < length) {
    const n = readSync(fd, data, offset, length - offset, position + offset);
    if (!n) throw new Error('Truncated file');
    offset += n;
  }
  return data;
}

function write(fd, data) {
  for (let offset = 0; offset < data.length; ) {
    const n = writeSync(fd, data, offset, data.length - offset);
    if (!n) throw new Error('Incomplete write');
    offset += n;
  }
}

function derive(password, header) {
  if (typeof password !== 'string' || password.trim().length < 16) {
    throw new Error('Set TANGWONG_BACKUP_PASSWORD to a strong passphrase of at least 16 characters');
  }
  return scryptSync(password, header.subarray(MAGIC.length, -12), 32, { N: 65536, r: 8, p: 2, maxmem: 96 * CHUNK });
}

function create(archive, root, password) {
  directory(dirname(archive));
  if (root === dirname(root) || archive.startsWith(root + sep)) throw unsafe();
  const before = scan(root);
  const manifest = Buffer.from(JSON.stringify(before.entries));
  const total = before.entries.reduce((sum, [, size]) => sum + (size ?? 0), 4 + manifest.length);
  if (manifest.length > MAX_MANIFEST || total > MAX_PLAINTEXT) throw new Error('Snapshot too large for format v1');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(manifest.length);
  const header = Buffer.concat([MAGIC, randomBytes(16), randomBytes(12)]);
  const cipher = createCipheriv('aes-256-gcm', derive(password, header), header.subarray(-12));
  cipher.setAAD(header);
  const out = openSync(archive, 'wx', 0o600);
  let complete = false;
  try {
    write(out, header);
    write(out, cipher.update(length));
    write(out, cipher.update(manifest));
    for (const [i, [name, size]] of before.entries.entries()) {
      if (size === null) continue;
      const fd = openInput(join(root, name));
      try {
        if (stamp(fstatSync(fd, { bigint: true })) !== before.stamps[i]) throw unsafe();
        for (let pos = 0; pos < size; pos += CHUNK)
          write(out, cipher.update(read(fd, Math.min(CHUNK, size - pos), pos)));
      } finally {
        closeSync(fd);
      }
    }
    if (JSON.stringify(before) !== JSON.stringify(scan(root))) throw new Error('State changed during snapshot');
    write(out, cipher.final());
    write(out, cipher.getAuthTag());
    fsyncSync(out);
    complete = true;
  } finally {
    closeSync(out);
    if (!complete) unlinkSync(archive);
  }
}

function restore(archive, destination, password) {
  directory(dirname(destination));
  const fd = openInput(archive);
  let created = false;
  try {
    const size = fstatSync(fd).size;
    const header = read(fd, HEADER, 0);
    const payload = size - HEADER - TAG;
    if (!header.subarray(0, MAGIC.length).equals(MAGIC) || payload < 4 || payload > MAX_PLAINTEXT) throw unsafe();
    const key = derive(password, header);
    const tag = read(fd, TAG, size - TAG);
    const end = size - TAG;
    const decrypt = () => createDecipheriv('aes-256-gcm', key, header.subarray(-12)).setAAD(header).setAuthTag(tag);
    // Authenticate the entire snapshot before parsing filenames or creating any plaintext, with bounded memory.
    const check = decrypt();
    for (let pos = HEADER; pos < end; pos += CHUNK) check.update(read(fd, Math.min(CHUNK, end - pos), pos));
    check.final();

    const cipher = decrypt();
    let pos = HEADER;
    function take(length) {
      if (length > end - pos) throw unsafe();
      const data = cipher.update(read(fd, length, pos));
      pos += length;
      return data;
    }
    const length = take(4).readUInt32BE();
    if (length > MAX_MANIFEST) throw unsafe();
    const entries = JSON.parse(take(length).toString('utf8'));
    validateManifest(entries, end - pos);
    // The destination and every child must be new. Never merge with live or partially restored data.
    mkdirSync(destination, { mode: 0o700 });
    created = true;
    for (const [name, bytes] of entries) {
      const path = join(destination, name);
      if (bytes === null) {
        mkdirSync(path, { mode: 0o700 });
        continue;
      }
      const out = openSync(path, 'wx', 0o600);
      try {
        for (let left = bytes; left > 0; left -= CHUNK) write(out, take(Math.min(left, CHUNK)));
        fsyncSync(out);
      } finally {
        closeSync(out);
      }
    }
    cipher.final();
  } catch (error) {
    if (created) rmSync(destination, { recursive: true, force: true });
    throw error;
  } finally {
    closeSync(fd);
  }
}

export function backup(args, password) {
  const [command, file, path] = args;
  if (file && (args.length === 2 || (args.length === 3 && path))) {
    if (command === 'create') return create(resolve(file), resolve(path ?? DEFAULT_STATE), password);
    if (command === 'restore' && path) return restore(resolve(file), resolve(path), password);
  }
  throw new Error('Usage: node scripts/backup.mjs create FILE [STATE_DIR] | restore FILE NEW_DIR');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    backup(process.argv.slice(2), process.env.TANGWONG_BACKUP_PASSWORD);
    console.log('Local state operation complete.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
