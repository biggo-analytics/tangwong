import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const testDir = resolve(repo, 'apps/web/e2e');

// Mean file durations from CI #51596823532 and #51636165259, standard suite only.
// Entries are ms [Chrome, WebKit]. Zero denotes a conditional file and never excludes it.
const durations = JSON.parse(readFileSync(new URL('e2e-durations.json', import.meta.url), 'utf8'));
// Account for the separate SFU, voice, monitor and v2 office steps on jobs 1–3 and 7.
// Use each project's median file time for new and renamed tests.
const projects = [
  { name: 'chrome', reserve: [50000, 74000, 83000, 0, 0, 0], median: 6250 },
  { name: 'webkit', reserve: [204000, 0, 0, 0, 0, 0, 0, 0, 0, 0], median: 12350 },
];

// Match Playwright's default .spec/.test JS and TS files, including nested directories.
export function specFiles(root = testDir) {
  const files = [];
  function visit(prefix) {
    for (const entry of readdirSync(resolve(root, prefix), { withFileTypes: true })) {
      const file = prefix + entry.name;
      if (entry.isDirectory() && entry.name !== 'node_modules') visit(`${file}/`);
      const ext = extname(entry.name);
      if (entry.isFile() && ext === ext.toLowerCase() && /\.(spec|test)\.[cm]?[jt]sx?$/i.test(entry.name))
        files.push(file);
    }
  }
  visit('');
  return files.sort();
}

/** Assign whole files in descending time order to the least loaded lane of each project. */
export function planShards(files = specFiles(), timings = durations) {
  // Playwright CLI file patterns are case-insensitive. Ambiguous paths could run twice.
  if (!files.length || new Set(files.map((file) => file.toLowerCase())).size !== files.length)
    throw new Error('Expected a nonempty set of distinct Playwright test files');
  const ordered = [...files].sort();
  return projects.flatMap(({ name, reserve, median }, index) => {
    const lanes = reserve.map((ms) => ({ project: name, ms, files: [] }));
    const work = ordered.map((file) => ({ file, ms: timings[file]?.[index] ?? median }));
    work.sort((a, b) => b.ms - a.ms);
    for (const { file, ms } of work) {
      const lane = lanes.reduce((a, b) => (b.ms < a.ms ? b : a));
      lane.files.push(file);
      lane.ms += ms;
    }
    return lanes;
  });
}

// Playwright treats positional filters as regexes on absolute file paths. Escape
// the checkout path as well as the filename so punctuation and duplicate stems are safe.
export function fileFilter(file, root = testDir) {
  return `^${resolve(root, file).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`;
}

export function shardArgs(args, shards = planShards()) {
  const index = Number(args[0]);
  if (args.length !== 1 || !Number.isInteger(index) || String(index) !== args[0] || index < 1 || index > shards.length)
    throw new Error(`Usage: node scripts/e2e-shards.mjs <1-${shards.length}>`);
  const lane = shards[index - 1];
  // No filters would run the entire project on a leftover lane.
  if (!lane?.files.length) throw new Error('Empty Playwright shard');
  return [
    '--filter',
    '@tangwong/web',
    'exec',
    'playwright',
    'test',
    `--project=${lane.project}`,
    '--workers=1',
    ...lane.files.map((file) => fileFilter(file)),
  ];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const shards = planShards();
  const command = shardArgs(args, shards);
  const lane = shards[Number(args[0]) - 1];
  console.log(
    'Shard',
    args[0],
    lane.project,
    lane.files.length,
    'files, estimated seconds including extra checks',
    Math.round(lane.ms / 1000),
  );
  const result = spawnSync('pnpm', command, { cwd: repo, stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
