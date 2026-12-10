import { PaddleOCR } from '@paddleocr/paddleocr-js';
import { readPaddleReceipt } from './receipt-paddle-fields.mjs';

const detector = 'PP-OCRv5_mobile_det';
const recognizer = 'latin_PP-OCRv5_mobile_rec';
const scannerBase = import.meta.url;
const model = name => ({ url: new URL(`./paddle-models/${name}.tar`, scannerBase).href });
let sharedModel;
let workerSupport;

function supportsCanvasWorker() {
  if (!workerSupport) workerSupport = new Promise(resolve => {
    let url;
    let probe;
    let timer;
    const finish = result => {
      clearTimeout(timer);
      probe?.terminate();
      if (url) URL.revokeObjectURL(url);
      resolve(result);
    };
    try {
      url = URL.createObjectURL(new Blob([
        'postMessage(typeof OffscreenCanvas === "function" && !!new OffscreenCanvas(2, 2).getContext("2d"));'
      ], { type: 'text/javascript' }));
      probe = new Worker(url);
      probe.onmessage = event => finish(event.data === true);
      probe.onerror = () => finish(false);
      timer = setTimeout(() => finish(false), 800);
    } catch {
      finish(false);
    }
  });
  return workerSupport;
}

export function warmBrowserReceiptScanner() {
  if (!sharedModel) {
    sharedModel = supportsCanvasWorker().then(worker => PaddleOCR.create({
      textDetectionModelName: detector,
      textDetectionModelAsset: model(detector),
      textRecognitionModelName: recognizer,
      textRecognitionModelAsset: model(recognizer),
      worker,
      ortOptions: {
        backend: 'wasm',
        numThreads: 1,
        wasmPaths: new URL('./paddle-runtime/', scannerBase).href
      }
    })).catch(error => {
      sharedModel = undefined;
      throw error;
    });
  }
  return sharedModel;
}

async function prepareReceiptImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const factor = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * factor));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * factor));
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function scanBrowserReceipt(file, signal) {
  const started = performance.now();
  const modelPromise = warmBrowserReceiptScanner();
  const [ocr, photo] = await Promise.all([modelPromise, prepareReceiptImage(file)]);
  signal?.throwIfAborted();
  const abort = () => {
    if (sharedModel === modelPromise) sharedModel = undefined;
  };
  signal?.addEventListener('abort', abort, { once: true });
  try {
    const [result] = await ocr.predict(photo, { textDetMaxSideLimit: 1800 });
    signal?.throwIfAborted();
    if (performance.now() - started >= 19500) throw new DOMException('Scan duurde te lang.', 'TimeoutError');
    const boxes = result.items.flatMap(({ text, score, poly }) => {
      if (!poly?.length) return [];
      const xs = poly.map(point => point[0]);
      const ys = poly.map(point => point[1]);
      const top = Math.min(...ys);
      const bottom = Math.max(...ys);
      const clipped = bottom >= result.image.height - Math.max(4, (bottom - top) * 0.30);
      return [[text, score, Math.min(...xs), top, Math.max(...xs), bottom, clipped]];
    });
    return readPaddleReceipt(boxes).fields;
  } finally {
    signal?.removeEventListener('abort', abort);
    if (signal?.aborted) void ocr.dispose().catch(() => {});
  }
}
