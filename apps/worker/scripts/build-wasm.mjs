// Each target gets its own Cargo output directory. Concurrent web and Worker builds must never read
// one another's artifact from target/release. The browser receives only the requested client computations.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const cwd = new URL('rust/', root);
const target = 'wasm32-unknown-unknown';

function publish(file, content) {
  const tmp = new URL(`${file.href}.${process.pid}`);
  writeFileSync(tmp, content);
  renameSync(tmp, file);
}

function build(feature, file, type) {
  const output = `target/${feature}`;
  execFileSync(
    'cargo',
    [
      'build',
      '--locked',
      '--offline',
      '--release',
      '--target',
      target,
      '--target-dir',
      output,
      '--no-default-features',
      '--features',
      feature,
    ],
    { cwd, stdio: 'inherit' },
  );
  const binary = readFileSync(new URL(`${output}/${target}/release/tangwong_kernels.wasm`, cwd));
  const module = new WebAssembly.Module(binary);
  if (WebAssembly.Module.imports(module).length) throw Error('Rust kernels cannot import host functions');
  const { exports: api } = new WebAssembly.Instance(module);
  const methods = Object.keys(api)
    .sort()
    .filter((key) => typeof api[key] === 'function');
  // Derive the TS signatures from the binary. An outdated call or a removed export fails typecheck.
  const signatures = methods.map((key) => {
    const args = Array.from({ length: api[key].length }, (_, i) => `arg${i}: number`);
    return `  ${key}(${args.join(', ')}): number;`;
  });
  const directory = new URL(feature === 'worker' ? 'src/generated/' : '../web/src/lib/generated/', root);
  mkdirSync(directory, { recursive: true });
  publish(new URL(`${file}.wasm`, directory), binary);
  publish(
    new URL(`${file}.d.ts`, directory),
    [`export interface ${type} {`, '  memory: WebAssembly.Memory;', ...signatures, '}', ''].join('\n'),
  );
  console.log(`${feature} Wasm: ${methods.length} functions, ${binary.length} bytes`);
}

if (!process.argv.includes('--web')) build('worker', 'kernels', 'Kernels');
if (!process.argv.includes('--worker')) {
  build('world', 'world', 'WorldKernels');
  build('audio', 'audio', 'AudioKernels');
  build('hint', 'hint', 'HintKernels');
  build('agenda', 'agenda', 'AgendaKernels');
}
