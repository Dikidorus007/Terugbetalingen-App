import { copyFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = dirname(fileURLToPath(import.meta.url));
const outDir = join(root, 'paddle-scanner-v1');
const require = createRequire(import.meta.url);
const runtimeDir = dirname(require.resolve('onnxruntime-web'));
const assets = {
  'paddle-models': [
    'PP-OCRv5_mobile_det.tar',
    'latin_PP-OCRv5_mobile_rec.tar'
  ],
  'paddle-runtime': [
    'ort-wasm-simd-threaded.mjs',
    'ort-wasm-simd-threaded.wasm',
    'ort-wasm-simd-threaded.jsep.mjs',
    'ort-wasm-simd-threaded.jsep.wasm'
  ]
};

await build({
  configFile: false,
  root,
  base: './',
  publicDir: false,
  resolve: {
    alias: { 'onnxruntime-web': join(runtimeDir, 'ort.wasm.min.mjs') }
  },
  build: {
    target: 'safari16.4',
    outDir,
    rollupOptions: {
      input: join(root, 'receipt-paddle-browser.mjs'),
      preserveEntrySignatures: 'strict',
      output: { entryFileNames: 'scanner.mjs' }
    }
  }
});

for (const [directory, files] of Object.entries(assets)) {
  const source = directory === 'paddle-models' ? join(root, '.paddle-browser-models') : runtimeDir;
  const destination = join(outDir, directory);
  await mkdir(destination, { recursive: true });
  for (const file of files) await copyFile(join(source, file), join(destination, file));
}
