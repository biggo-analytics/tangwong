import { defineConfig } from 'vitest/config';

// Workerd freezes performance.now() during synchronous execution. Use Node for
// timing only, with the same release module, JS adapters and game SDK as workerd.
export default defineConfig({
  plugins: [
    {
      name: 'worker-compiled-wasm',
      enforce: 'pre',
      resolveId(id) {
        if (id === './generated/kernels.wasm') return '\0worker-kernels';
      },
      load(id) {
        if (id === '\0worker-kernels')
          return `import {readFileSync} from 'node:fs';
        export default new WebAssembly.Module(readFileSync('src/generated/kernels.wasm'));`;
      },
    },
  ],
  test: {
    include: ['scripts/benchmark.test.ts', 'scripts/*.benchmark.test.ts', 'scripts/*.benchmark.test.mjs'],
    fileParallelism: false,
    environment: 'node',
    testTimeout: 60_000,
  },
});
