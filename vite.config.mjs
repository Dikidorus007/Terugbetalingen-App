import { defineConfig } from 'vite';
import { createReadStream } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const runtimeDir = dirname(require.resolve('onnxruntime-web'));
const models = new Set(['PP-OCRv5_mobile_det.tar', 'latin_PP-OCRv5_mobile_rec.tar']);

export default defineConfig({
  optimizeDeps: {
    exclude: ['@paddleocr/paddleocr-js'],
    include: [
      '@paddleocr/paddleocr-js > js-yaml',
      '@paddleocr/paddleocr-js > clipper-lib',
      '@paddleocr/paddleocr-js > @techstark/opencv-js'
    ]
  },
  server: {
    fs: { deny: ['.env', '.env.*', '**/.git/**', '**/.paddle-local/**', '**/.paddle-models/**', '**/.playwright-local/**', '**/.codex/**'] }
  },
  plugins: [{
    name: 'paynote-local-paddle-trial',
    transformIndexHtml(html) {
      return html.replace('<html lang="nl">', '<html lang="nl" data-browser-receipt-trial="true">');
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split('?')[0] || '';
        const filename = path.split('/').at(-1);
        const asset = path.startsWith('/paddle-models/') && models.has(filename)
          ? join(process.cwd(), '.paddle-browser-models', filename)
          : path.startsWith('/paddle-runtime/') && /^ort-wasm[\w.-]+\.(?:wasm|mjs)$/.test(filename)
            ? join(runtimeDir, filename) : null;
        if (!asset || req.method !== 'GET') return next();
        const stream = createReadStream(asset);
        stream.on('open', () => {
          res.setHeader('Content-Type', filename.endsWith('.mjs') ? 'text/javascript'
            : filename.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream');
          res.setHeader('Cache-Control', 'public, max-age=3600');
          stream.pipe(res);
        });
        stream.on('error', () => { res.statusCode = 404; res.end('PaddleOCR-bestand ontbreekt.'); });
        res.on('close', () => stream.destroy());
      });
    }
  }]
});
