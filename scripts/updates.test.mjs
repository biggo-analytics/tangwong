import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkChange, materialize, published, released, testedBase, validate } from './updates.mjs';

test('validate against the tested merge parent and require the exact PR head', () => {
  const current = 'a'.repeat(40);
  const head = 'b'.repeat(40);
  const pair = [current, head].join(' ');
  assert.equal(testedBase(pair, head), current);
  for (const bad of [
    '',
    head,
    current,
    [head, current].join(' '),
    [pair, current].join(' '),
    ['invalid', head].join(' '),
  ]) {
    assert.throws(() => testedBase(bad, head));
  }
  assert.throws(() => testedBase(pair, undefined));
});

const archive = JSON.parse(readFileSync(new URL('../apps/web/public/updates.json', import.meta.url), 'utf8'));
const prior = {
  id: 'older',
  kind: 'improved',
  day: '2026-01-01',
  th: ['ของเดิม', 'เลือกจากเมนู'],
  en: ['Previous change', 'Use the menu.'],
};
const fresh = { ...prior, kind: 'new', id: 'garden', day: null };
const midnight = Date.parse('2026-01-02T17:00:00Z');

test('every public entry is unique, short, bilingual and contains only display fields', () => {
  validate(archive);
  assert.throws(() => validate([fresh, fresh]));
  for (const patch of [
    { id: 'x y' },
    { day: '2026-02-30' },
    { kind: 'internal' },
    { email: 'private' },
    { th: ['Title', 'Body'] },
    { en: ['<script>', 'ok'] },
    { th: ['สวัสดี', 'ก'.repeat(301)] },
  ])
    assert.throws(() => validate([{ ...fresh, ...patch }]));
});

test('features and fixes must add a new note even when they also edit older entries', () => {
  const edited = { ...prior, en: ['Corrected title', 'Corrected description'] };
  for (const branch of ['feat/room-search', 'fix/portrait-crop']) {
    checkChange([fresh, edited], [prior], branch);
    assert.throws(() => checkChange([edited], [prior], branch), /must add a public note/);
    assert.throws(() => checkChange([{ ...fresh, day: '2026-02-10' }, prior], [prior], branch), /day: null/);
  }
});

test('all branches keep existing IDs and days, even when no new note is required', () => {
  for (const branch of ['', 'docs/typo', 'chore/tools']) {
    checkChange([prior], [prior], branch);
    assert.throws(() => checkChange([fresh], [prior], branch), /Keep the original/);
    assert.throws(() => checkChange([{ ...prior, day: '2026-02-10' }], [prior], branch), /Keep the original/);
  }
});

test('previews keep new work pending and production uses midnight in Bangkok', () => {
  const list = [prior, fresh];
  assert.equal(materialize(list, [], midnight, true)[0].day, null);
  assert.equal(materialize(list, [], midnight - 1)[0].day, '2026-01-02');
  assert.equal(materialize(list, [], midnight)[0].day, '2026-01-03');
  assert.equal(fresh.day, null);
});

test('redeploys keep original days, preserve reviewed edits and exclude unrelated remote text', () => {
  const initial = materialize([prior, fresh], [], midnight);
  const later = midnight + 86400000;
  const list = [prior, { ...fresh, en: ['Edited', 'New text'] }, { ...fresh, id: 'third' }];
  const combined = materialize(list, [...initial, { id: 'unexpected', day: '2025-01-01' }], later);
  assert.deepEqual(
    combined.map((n) => n.day),
    ['2026-01-04', '2026-01-03', '2026-01-01'],
  );
  assert.equal(combined[1].en[1], 'New text');
  assert.deepEqual(materialize(list, combined, later + 86400000), combined);
  assert.throws(() => materialize(list, [fresh], later));
  assert.throws(() => materialize(list, [prior, prior], later));
});

test('bootstrap from an older build only, fail closed on network errors and mixed versions', async () => {
  const build = 123456;
  const content = JSON.stringify([prior]);
  const updates = createHash('sha256').update(content).digest('hex');
  const request = async (url, options) => {
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.equal(options.cache, 'no-store');
    if (url.endsWith('/build.json')) return Response.json({ build, updates });
    assert.ok(url.endsWith('/updates.json'));
    return new Response(content);
  };
  assert.deepEqual(await published(request), [prior]);
  assert.deepEqual(await published(async () => Response.json({ build })), []);
  await assert.rejects(
    published(async () => Response.json({})),
    /Invalid live build/,
  );
  await assert.rejects(
    published(async () => new Response(null, { status: 503 })),
    /503/,
  );
  await assert.rejects(
    published(async () => Response.json({ build, updates })),
    /different build/,
  );
});

test('waits for the release while an edge still serves the one before, and fails when it never comes', async () => {
  const before = [prior];
  const now = [{ ...fresh, day: '2026-01-03' }, prior];
  const mixed = () => {
    throw Error('Updates came from a different build');
  };
  const answers = [() => before, mixed, () => now];
  const waits = [];
  const pause = async (ms) => void waits.push(ms);
  assert.deepEqual(await released(now, async () => answers.shift()(), pause), now);
  assert.equal(waits.length, 2);
  await assert.rejects(
    released(now, async () => before, pause),
    /differ from the release/,
  );
  assert.ok(waits.reduce((a, b) => a + b, 0) >= 60_000);
});
