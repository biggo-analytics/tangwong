// Parse TypeScript with Vite's bundled Oxc instead of matching comments and strings.
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, posix } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const webRequire = createRequire(new URL('../apps/web/package.json', import.meta.url));
const { parseSync } = await import(pathToFileURL(webRequire.resolve('vite')));

export function sources(file, code) {
  const { module, errors } = parseSync(file, code);
  if (errors.length) throw new Error(`${file}: ${errors[0].message}`);
  const result = module.staticImports.map((i) => i.moduleRequest.value);
  for (const entry of module.staticExports.flatMap((e) => e.entries)) {
    if (entry.moduleRequest) result.push(entry.moduleRequest.value);
  }
  for (const {
    moduleRequest: { start, end },
  } of module.dynamicImports) {
    const literal = code.slice(start, end);
    if (!/^(['"`])[^'"`$]+\1$/.test(literal)) throw new Error(`${file}: use explicit lazy imports`);
    result.push(literal.slice(1, -1));
  }
  return new Set(result);
}

const moduleName = (file) => /^apps\/web\/src\/modules\/([^/]+)\//.exec(file)?.[1];
export function boundary(file, spec) {
  const target = spec.startsWith('.') ? posix.join(posix.dirname(file), spec) : spec;
  const [area, app] = file.split('/');
  if (spec.startsWith('/') || target.startsWith('..')) return 'outside the workspace';
  if (area === 'packages' && /^(apps\/|@tangwong\/(worker|web)\b)/.test(target))
    return 'shared packages cannot depend on apps';
  if (area !== 'apps') return;
  if (/^(apps\/|@tangwong\/(worker|web)\b)/.test(target) && !target.startsWith(`apps/${app}/src/`))
    return 'app boundary';
  if (
    app === 'web' &&
    file.startsWith('apps/web/src/lib/') &&
    /^apps\/web\/src\/(ui|modules|games|world)\//.test(target)
  )
    return 'library code cannot depend on screens or rendering';
  if (moduleName(target) && moduleName(target) !== moduleName(file) && !/\/index(?:\.tsx?)?$/.test(target))
    return 'use the module entry point';
}

export function audit() {
  const files = new Set();
  const entries = ['apps/web/src/main.tsx', 'apps/worker/src/index.ts'];
  for (const pkg of readdirSync(join(root, 'packages'))) {
    const manifest = JSON.parse(readFileSync(join(root, 'packages', pkg, 'package.json'), 'utf8'));
    for (const entry of Object.values(manifest.exports)) entries.push(posix.join('packages', pkg, entry));
  }
  for (const dir of [
    'apps/web/src',
    'apps/worker/src',
    ...readdirSync(join(root, 'packages')).map((k) => `packages/${k}/src`),
  ]) {
    for (const name of readdirSync(join(root, dir), { recursive: true })) {
      if (/\.[jt]sx?$/.test(name) && !name.endsWith('.d.ts')) files.add(posix.join(dir, name.replaceAll('\\', '/')));
    }
  }
  const edges = new Map();
  const problems = [];
  for (const file of files) {
    const refs = [];
    for (const spec of sources(file, readFileSync(join(root, file), 'utf8'))) {
      const error = boundary(file, spec);
      if (error) problems.push(`${file} → ${spec}: ${error}`);
      if (!spec.startsWith('.')) continue;
      const base = posix.join(posix.dirname(file), spec);
      const dep = ['', '.ts', '.tsx', '.js', '/index.ts', '/index.tsx']
        .map((ext) => base + ext)
        .find((k) => files.has(k));
      if (dep) refs.push(dep);
    }
    edges.set(file, refs);
  }
  const reached = new Set([...entries, ...Array.from(files).filter((f) => f.includes('pilot'))]);
  for (const key of reached) for (const dep of edges.get(key) ?? []) reached.add(dep);
  for (const file of files)
    if (!reached.has(file)) problems.push(`${file}: not reachable from a runtime or pilot entry point`);
  return { problems, count: files.size };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { problems, count } = audit();
  for (const message of problems) console.error(message);
  console.log(`Checked ${count} source files, ${problems.length} architecture issues.`);
  if (problems.length) process.exitCode = 1;
}
