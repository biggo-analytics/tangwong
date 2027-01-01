/** Keep reviewed, public copy in source control. Stamp new entries only in the build that ships. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { anchors } from '../apps/web/scripts/guide.mjs';
import { byDay, writePages } from '../apps/web/scripts/updates-pages.mjs';

const root = new URL('../', import.meta.url);
const source = 'apps/web/public/updates.json';
const feed = new URL('apps/web/dist/updates.json', root);
const build = new URL('apps/web/dist/build.json', root);
/** What the page opens with. It names every day, so it stands for the other files beside it. */
const latest = '/updates/latest.json';
const production = 'https://tangwong.biggo-analytics-tech.workers.dev';
const digest = (text) => createHash('sha256').update(text).digest('hex');
const dateOk = (s) =>
  typeof s === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().slice(0, 10) === s;
const textOk = (text, max) =>
  typeof text === 'string' &&
  text.length > 0 &&
  text.length <= max &&
  text.trim() === text &&
  !/[<>\p{Cc}]|https?:\/\//iu.test(text);

export function validate(notes) {
  assert.ok(Array.isArray(notes) && notes.length, 'Expected a public list of updates');
  const ids = new Set();
  for (const n of notes) {
    const { top = true, guide, ...rest } = n;
    assert.ok(guide === undefined || /^[a-z0-9-]+#[a-z0-9-]+$/.test(guide), `Write guide as file#heading for ${n.id}`);
    assert.deepEqual(Object.keys(rest).sort(), ['day', 'en', 'id', 'kind', 'th'], 'Only public fields are allowed');
    assert.equal(top, true, `Leave top out unless it is true for ${n.id}`);
    assert.ok(
      typeof n.id === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(n.id) && n.id.length <= 80 && !ids.has(n.id),
      'Expected unique, stable update IDs',
    );
    ids.add(n.id);
    assert.ok(n.day === null || dateOk(n.day), `Invalid day for ${n.id}`);
    assert.ok(['new', 'improved', 'fixed'].includes(n.kind), `Invalid kind for ${n.id}`);
    for (const locale of ['th', 'en']) {
      const pair = n[locale];
      assert.ok(
        Array.isArray(pair) && pair.length === 2 && textOk(pair[0], 80) && textOk(pair[1], 300),
        `Use a short plain title and description for ${n.id} (${locale})`,
      );
      assert.ok(
        pair.every((s) => (locale === 'th' ? /[ก-ฮ]/.test(s) : /[a-z]/i.test(s))),
        `Missing translation for ${n.id} (${locale})`,
      );
    }
  }
  return notes;
}

export function checkChange(notes, base, branch) {
  validate(notes);
  const ids = new Map(notes.map((n) => [n.id, n.day]));
  const existing = new Set();
  for (const prev of base) {
    existing.add(prev.id);
    assert.equal(ids.get(prev.id), prev.day, `Keep the original id and day for ${prev.id}`);
  }
  const added = notes.filter((n) => !existing.has(n.id));
  if (base.length)
    assert.ok(
      added.every((n) => n.day === null),
      'New updates must use day: null',
    );
  if (branch.startsWith('feat/') || branch.startsWith('fix/'))
    assert.ok(
      added.some((n) => n.day === null),
      'Feature and fix PRs must add a public note to apps/web/public/updates.json (see docs/updates.md)',
    );
}

/**
 * A new or improved entry names the card of the manual that explains it (`guide`). Entries from before the manual are
 * listed in updates-no-guide.json, which does not grow.
 */
export function checkGuides(notes, cards, before) {
  const old = new Set(before);
  for (const n of notes) {
    if (n.guide !== undefined) assert.ok(cards.has(n.guide), `No card ${n.guide} in docs/guide (${n.id})`);
    else if (n.kind !== 'fixed')
      assert.ok(old.has(n.id), `Name the manual card of ${n.id} in "guide" (see docs/updates.md)`);
  }
}

/** Preserve the first public day across a second deploy, a retry and unrelated changes. Never reuse network copy. */
export function materialize(notes, previous, now, preview = false) {
  validate(notes);
  const days = new Map();
  for (const n of previous) {
    assert.ok(dateOk(n.day) && !days.has(n.id), 'Invalid production dates');
    days.set(n.id, n.day);
  }
  const today = new Date(now + 7 * 3600000).toISOString().slice(0, 10);
  return notes.map((n) => ({ ...n, day: days.get(n.id) ?? n.day ?? (preview ? null : today) })).sort(byDay);
}

async function readLive(path, request) {
  const response = await request(production + path, {
    redirect: 'error',
    cache: 'no-store',
    credentials: 'omit',
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error(`Unable to load ${path} (HTTP ${response.status})`);
  return response.text();
}

export async function published(request = fetch) {
  // A pre-feed version of TangWong has a build number but no updates digest.
  const marker = JSON.parse(await readLive('/build.json', request));
  assert.ok(Number.isSafeInteger(marker.build), 'Invalid live build');
  if (!Object.hasOwn(marker, 'updates')) return [];
  const content = await readLive('/updates.json', request);
  assert.equal(digest(content), marker.updates, 'Updates came from a different build');
  const notes = JSON.parse(content);
  assert.ok(Array.isArray(notes) && notes.length, 'Live feed is missing');
  return notes;
}

// The two files can briefly come from different releases during propagation.
async function readHistory() {
  for (const delay of [1000, 3000]) {
    try {
      return await published();
    } catch {
      await wait(delay);
    }
  }
  return published();
}

/**
 * Wait until Production shows this release. Right after a deploy an edge can still serve both files of the one before,
 * which agree with each other as well, so a single look says nothing.
 */
export async function released(notes, read = readHistory, pause = wait) {
  const expected = JSON.stringify(notes);
  for (const delay of [2000, 5000, 10_000, 20_000, 30_000]) {
    const live = await read().catch(() => null);
    if (JSON.stringify(live) === expected) return live;
    await pause(delay);
  }
  const live = await read();
  assert.ok(JSON.stringify(live) === expected, 'Production updates differ from the release');
  return live;
}

// GitHub can rebuild the PR merge while a run is queued. Check the base in the
// actual checkout and reject a checkout for any other PR revision.
export function testedBase(parents, head) {
  const ids = parents.trim().split(/\s+/);
  assert.equal(ids.length, 2, 'Expected the GitHub PR merge commit');
  for (const id of ids) assert.match(id, /^[a-f0-9]{40}$/);
  assert.equal(ids[1], head, 'Unexpected PR revision');
  return ids[0];
}

function baseNotes(sha) {
  if (!sha) return [];
  assert.match(sha, /^[a-f0-9]{40}$/);
  const git = (...args) => execFileSync('git', args, { cwd: fileURLToPath(root), encoding: 'utf8' });
  if (!git('ls-tree', '--name-only', sha, '--', source).trim()) return [];
  return JSON.parse(git('show', `${sha}:${source}`));
}

async function main(command) {
  const notes = JSON.parse(readFileSync(new URL(source, root), 'utf8'));
  if (command === 'check') {
    const ref = process.env.GITHUB_HEAD_REF ?? '';
    let base = process.env.UPDATES_BASE;
    if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
      assert.ok(ref, 'Missing PR branch');
      const parents = execFileSync('git', ['log', '-1', '--format=%P', 'HEAD'], { cwd: root, encoding: 'utf8' });
      base = testedBase(parents, process.env.UPDATES_HEAD);
    }
    if (ref) assert.ok(base, 'Missing PR base commit');
    checkChange(notes, baseNotes(base), ref);
    const before = JSON.parse(readFileSync(new URL('scripts/updates-no-guide.json', root), 'utf8'));
    checkGuides(notes, anchors(), before);
    return;
  }
  if (command === 'verify') {
    const actual = await released(JSON.parse(readFileSync(feed, 'utf8')));
    assert.ok(actual.length && actual.every((item) => dateOk(item.day)), 'Unpublished updates on Production');
    const page = JSON.parse(readFileSync(new URL(`.${latest}`, feed), 'utf8'));
    await released(page, async () => JSON.parse(await readLive(latest, fetch)));
    return;
  }
  assert.ok(command === 'publish' || command === 'preview', 'Expected check, preview, publish or verify');
  const previous = await readHistory();
  const output = materialize(notes, previous, Date.now(), command === 'preview');
  const content = JSON.stringify(output);
  const marker = JSON.parse(readFileSync(build, 'utf8'));
  writeFileSync(feed, content);
  writeFileSync(build, JSON.stringify({ ...marker, updates: digest(content) }));
  const files = writePages(fileURLToPath(new URL('.', feed)), output);
  console.log(`${output.length} public updates in ${files} files prepared for ${command}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv[2]);
