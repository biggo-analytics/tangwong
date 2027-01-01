import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { anchors } from '../apps/web/scripts/guide.mjs';
import { pages, writePages } from '../apps/web/scripts/updates-pages.mjs';
import { checkChange, checkGuides, materialize, published, released, testedBase, validate } from './updates.mjs';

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
  validate([{ ...fresh, top: true }]);
  assert.throws(() => validate([fresh, fresh]));
  for (const patch of [
    { id: 'x y' },
    { day: '2026-02-30' },
    { kind: 'internal' },
    { email: 'private' },
    { top: false },
    { top: 'yes' },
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

/** Entries of some days, the first day being the oldest. The source has the newest entries on top. */
const history = (...counts) =>
  counts
    .flatMap((count, d) =>
      Array.from({ length: count }, (_, i) => ({
        ...prior,
        id: `n-${d}-${i}`,
        kind: ['new', 'improved', 'fixed'][i % 3],
        day: new Date(Date.UTC(2026, 0, 1 + d)).toISOString().slice(0, 10),
      })),
    )
    .reverse();

const ids = (notes) => notes.map((n) => n.id).join(' ');

test('the page files hold every entry once, whole days only, and say how much each day brought', () => {
  const notes = history(3, 50, 1, 20, 18, 7, 90, 12);
  const { latest, files } = pages(notes);
  const inOrder = files.toReversed().flat();
  assert.equal(ids(inOrder), ids(notes));
  assert.deepEqual(
    latest.days.map(([day]) => day),
    [...new Set(notes.map((n) => n.day))].sort().reverse(),
  );
  for (const [day, added, improved, fixed, file] of latest.days) {
    const mine = files[file - 1].filter((n) => n.day === day);
    assert.deepEqual(
      ['new', 'improved', 'fixed'].map((kind) => mine.filter((n) => n.kind === kind).length),
      [added, improved, fixed],
    );
    assert.equal(mine.length, notes.filter((n) => n.day === day).length, 'A day is never split');
  }
  // the newest days are in the first answer already: here 12 entries, and the 90 before them
  assert.equal(ids(latest.notes), ids(inOrder.slice(0, 102)));
  assert.ok(
    files.slice(0, -1).every((list) => list.length >= 40),
    'Only the newest file may be small',
  );
});

test('a later release never changes a page file that is full, however the days go', () => {
  const counts = [3, 50, 1, 20, 18, 7, 90, 12, 45, 5];
  for (let day = 1; day < counts.length; day++) {
    const before = pages(history(...counts.slice(0, day))).files;
    const after = pages(history(...counts.slice(0, day + 1))).files;
    for (const [i, list] of before.entries()) if (list.length >= 40) assert.equal(ids(after[i]), ids(list));
  }
  // one release signs at most 1,024 files, and this page has to stay a small part of them
  assert.ok(pages(history(...Array(365).fill(1))).files.length <= 10);
});

test('entries without a day come first, in a preview as on a laptop', () => {
  const notes = [...history(2, 3), { ...fresh, id: 'waits' }];
  const { latest, files } = pages(notes);
  assert.deepEqual(latest.days[0], [null, 1, 0, 0, 1]);
  assert.equal(files[0][0].id, 'waits');
  assert.equal(latest.notes[0].id, 'waits');
});

test('writing the page files again removes those of an earlier split', () => {
  const dist = mkdtempSync(path.join(tmpdir(), 'tangwong-news-'));
  try {
    mkdirSync(path.join(dist, 'updates'));
    writeFileSync(path.join(dist, 'updates', '9.json'), '[]');
    assert.equal(writePages(dist, history(45, 45, 2)), 3);
    assert.deepEqual(readdirSync(path.join(dist, 'updates')).sort(), [
      '1.json',
      '2.json',
      '3.json',
      'guide.json',
      'latest.json',
    ]);
    assert.equal(writePages(dist, history(2)), 1);
    assert.deepEqual(readdirSync(path.join(dist, 'updates')).sort(), ['1.json', 'guide.json', 'latest.json']);
  } finally {
    rmSync(dist, { recursive: true });
  }
});

test('a new or improved entry names a manual card that exists, and older entries stay valid', () => {
  const note = { id: 'later', day: null, kind: 'new', th: ['ก', 'ข'], en: ['a', 'b'] };
  const cards = new Set(['play#start-a-game']);
  validate([{ ...note, guide: 'play#start-a-game' }]);
  assert.throws(() => validate([{ ...note, guide: 'play' }]), /file#heading/);
  checkGuides([{ ...note, guide: 'play#start-a-game' }], cards, []);
  checkGuides([note, { ...note, id: 'f', kind: 'fixed' }], cards, ['later']);
  assert.throws(() => checkGuides([note], cards, []), /Name the manual card of later/);
  assert.throws(() => checkGuides([{ ...note, kind: 'improved' }], cards, []), /Name the manual card/);
  assert.throws(
    () => checkGuides([{ ...note, kind: 'fixed', guide: 'play#gone' }], cards, ['later']),
    /No card play#gone/,
  );
});

test('the published list passes the check against the guides', () => {
  const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
  checkGuides(read('apps/web/public/updates.json'), anchors(), read('scripts/updates-no-guide.json'));
});
