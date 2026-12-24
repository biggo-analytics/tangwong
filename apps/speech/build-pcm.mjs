// Reuse the pinned Rust toolchain, but keep the speech binary out of the public Worker.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const cwd = new URL('../worker/rust/', import.meta.url);
const here = (file) => fileURLToPath(new URL(file, import.meta.url));
const run = (tool, args) => execFileSync(tool, args, { cwd, stdio: 'inherit' });
const source = here('pcm.rs');
const output = here('dist/pcm.wasm');
const args = ['--edition=2021', '-Dwarnings', source];
mkdirSync(here('dist/'), { recursive: true });
if (process.argv.includes('--check')) {
  const tests = here(process.platform === 'win32' ? 'dist/pcm-tests.exe' : 'dist/pcm-tests');
  run('rustfmt', ['--edition', '2021', '--check', source]);
  run('clippy-driver', ['--test', ...args, '--emit=metadata', '-o', here('dist/pcm.rmeta')]);
  run('rustc', ['--test', ...args, '-o', tests]);
  run(tests, []);
}
run('rustc', [
  '--target=wasm32-unknown-unknown',
  '--crate-type=cdylib',
  '-Copt-level=3',
  '-Ctarget-feature=+simd128',
  '-Cpanic=abort',
  '-Cstrip=symbols',
  ...args,
  '-o',
  output,
]);
const binary = readFileSync(output);
const module = new WebAssembly.Module(binary);
if (WebAssembly.Module.imports(module).length) throw Error('Speech PCM module cannot import host functions');
console.log(`Private speech PCM Wasm: ${binary.length} bytes`);
