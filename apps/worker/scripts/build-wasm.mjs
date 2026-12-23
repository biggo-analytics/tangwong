// Build from the locked source for every environment, including preview and recovery drills.
// Derive the TS call signatures from the real binary so a removed export or a wrong arity fails CI.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const cwd = new URL('rust/', root);
const target = 'wasm32-unknown-unknown';
execFileSync('cargo', ['build', '--locked', '--offline', '--release', '--target', target, '--target-dir', 'target'], {
  cwd,
  stdio: 'inherit',
});
const binary = readFileSync(new URL(`target/${target}/release/tangwong_kernels.wasm`, cwd));
const module = new WebAssembly.Module(binary);
if (WebAssembly.Module.imports(module).length) throw Error('Rust kernels cannot import host functions');
const { exports: api } = new WebAssembly.Instance(module);
const methods = Object.keys(api)
  .sort()
  .filter((key) => typeof api[key] === 'function');
const signatures = methods.map((key) => {
  const args = Array.from({ length: api[key].length }, (_, i) => `arg${i}: number`);
  return `  ${key}(${args.join(', ')}): number;`;
});
const directory = new URL('src/generated/', root);
mkdirSync(directory, { recursive: true });
writeFileSync(new URL('kernels.wasm', directory), binary);
writeFileSync(
  new URL('kernels.d.ts', directory),
  ['export interface Kernels {', '  memory: WebAssembly.Memory;', ...signatures, '}', ''].join('\n'),
);
console.log(`Worker Wasm: ${methods.length} functions, ${binary.length} bytes`);
