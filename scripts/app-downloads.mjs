/**
 * The installers that the home page links to: `node scripts/app-downloads.mjs`, before the web client is built.
 *
 * apps/downloads.json says which version of each app, with the SHA-256 of its file. So a new installer reaches people
 * through a reviewed pull request, like code. Whatever else is published as a release changes nothing on the page.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const REPO = 'biggo-analytics/tangwong';
const FILES = { android: 'TangWong.apk', windows: 'TangWong-Setup.exe', mac: 'TangWong.dmg' };

/** What apps/downloads.json says. An app that is not in it has no link. */
export function pinned(json) {
  return Object.entries(JSON.parse(json)).map(([app, pin]) => {
    assert.ok(Object.hasOwn(FILES, app), `Unknown app ${app}`);
    assert.deepEqual(Object.keys(pin).sort(), ['sha256', 'version'], app);
    assert.match(pin.version, /^\d+\.\d+\.\d+$/, app);
    assert.match(pin.sha256, /^[0-9a-f]{64}$/, app);
    return { app, ...pin, tag: `${app}-v${pin.version}`, file: FILES[app] };
  });
}

/** Whether the release has the file of the pin, and its checksum file. Other contents are an error, not a missing link. */
export function published({ tag, file, sha256 }, release) {
  if (!release || release.draft) return false;
  assert.equal(release.tag_name, tag);
  const sidecar = createHash('sha256').update(`${sha256}  ${file}\n`).digest('hex');
  const wanted = [
    [file, sha256],
    [`${file}.sha256`, sidecar],
  ];
  const assets = wanted.map(([name]) => release.assets.find((a) => a.name === name && a.state === 'uploaded'));
  if (!assets.every(Boolean)) return false;
  // GitHub calculates the digest itself, from what was uploaded
  for (const [i, [name, digest]] of wanted.entries())
    assert.equal(assets[i].digest, `sha256:${digest}`, `${tag}: ${name} is not the one that apps/downloads.json names`);
  return true;
}

function release(tag) {
  try {
    const args = ['api', `repos/${REPO}/releases/tags/${tag}`];
    return JSON.parse(execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  } catch (error) {
    if (String(error.stderr).includes('HTTP 404')) return null;
    throw error;
  }
}

function main() {
  for (const pin of pinned(readFileSync(new URL('../apps/downloads.json', import.meta.url), 'utf8'))) {
    if (published(pin, release(pin.tag))) {
      appendFileSync(process.env.GITHUB_ENV, `VITE_${pin.app.toUpperCase()}_VERSION=${pin.version}\n`);
      console.log(`${pin.tag} ${pin.sha256}`);
    } else console.log(`::warning::${pin.tag} is not published, so the home page has no link to it`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
