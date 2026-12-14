import { lstatSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export function scaffold(root, name) {
  if (typeof name !== 'string' || !/^[a-z][a-z0-9]*(?:-[a-z][a-z0-9]*)*$/.test(name) || name.length > 48)
    throw new Error('Use a short lowercase name like team-notes');
  const component = name
    .split('-')
    .map((s) => s[0].toUpperCase() + s.slice(1))
    .join('');
  const folder = join(root, 'src', 'modules', name);
  const testFile = join(root, 'test', `${name}-panel.test.tsx`);
  // Avoid leaving an incomplete module if its test path is already used.
  if (lstatSync(testFile, { throwIfNoEntry: false })) throw new Error(`EEXIST: ${testFile}`);
  // Exclusive directory creation protects prior work, including existing symbolic links.
  mkdirSync(folder);
  writeFileSync(
    join(folder, 'index.tsx'),
    `import './panel.css';
import { t } from '../../lib/i18n';

export function ${component}Panel() {
  return (
    <section class="home-card ${name}-panel">
      <h2>{t('หัวข้อ', '${component}')}</h2>
    </section>
  );
}
`,
    { flag: 'wx' },
  );
  writeFileSync(
    join(folder, 'panel.css'),
    `.${name}-panel {
  overflow-wrap: anywhere;
}
`,
    { flag: 'wx' },
  );
  writeFileSync(
    testFile,
    `import { render } from 'preact';
import { expect, it } from 'vitest';
import { ${component}Panel } from '../src/modules/${name}';

it('renders the ${name} panel heading', () => {
  const host = document.createElement('div');
  render(<${component}Panel />, host);
  expect(host.querySelector('h2')?.textContent).toBeTruthy();
  render(null, host);
});
`,
    { flag: 'wx' },
  );
  return component;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const name = process.argv[2];
  const component = scaffold(fileURLToPath(new URL('../apps/web/', import.meta.url)), name);
  console.log(`Mount <${component}Panel /> from '../modules/${name}' in the appropriate screen, then run pnpm check.`);
}
