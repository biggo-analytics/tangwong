#!/usr/bin/env node
/**
 * Removes the images from Playwright traces before CI uploads them as artifacts.
 *
 *   node scripts/strip-traces.mjs <dir>
 *
 * This repository is public, so anyone can download its artifacts, and a trace keeps every file the page loaded: the
 * LimeZu art too, which may not be redistributed (docs/ASSET_LICENSES.md). For every .zip under <dir> this deletes
 * each image except the screencast frames (screencast/page@….jpeg, pictures of the page as the test saw it) and keeps
 * the rest: actions, console, network list, sources. A picture that a test saved beside its trace goes too. Then it
 * checks that no other image is left, in a trace or as a loose file.
 *
 * Exit code 0 = no image is left, the folder may be uploaded. Anything else = do not upload it.
 * Needs the zip and unzip commands (both are on GitHub's Ubuntu runners). Used by .github/workflows/ci.yml.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const IMAGE = /\.(png|jpe?g|gif|webp|avif|bmp|tiff?)$/i;
const isLeak = (entry) => IMAGE.test(entry) && !entry.startsWith('screencast/');

const dir = process.argv[2];
if (!dir) {
  console.error('usage: node scripts/strip-traces.mjs <dir>');
  process.exit(2);
}
if (!existsSync(dir)) {
  console.log(`${dir} does not exist: nothing to strip`);
  process.exit(0);
}

const list = (zip) => execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).split('\n').filter(Boolean);

const files = readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((d) => d.isFile())
  .map((d) => join(d.parentPath, d.name));

let removed = 0;
const left = [];
for (const file of files) {
  if (!file.toLowerCase().endsWith('.zip')) {
    if (!IMAGE.test(file)) continue;
    rmSync(file, { force: true });
    removed++;
    if (existsSync(file)) left.push(file);
    continue;
  }
  const images = list(file).filter(isLeak);
  if (images.length > 0) {
    // -nw: the names are literal, not wildcards.
    execFileSync('zip', ['-q', '-nw', '-d', file, ...images]);
    removed += images.length;
  }
  for (const entry of list(file).filter(isLeak)) left.push(`${file}: ${entry}`);
}

const traces = files.filter((f) => f.toLowerCase().endsWith('.zip')).length;
console.log(`Removed ${removed} image(s) from ${traces} trace(s) and the folders around them`);
if (left.length > 0) {
  console.log(`${left.length} image(s) are still there:\n${left.slice(0, 20).join('\n')}`);
  process.exit(1);
}
