# PayNote · lokale PaddleOCR.js-proef

De proef draait in de browser, zonder Python, facturatieaccount of OCR-server.
De bronfoto wordt voor herkenning niet geüpload. De bestaande bijlagefunctie
kan de foto zoals gebruikelijk opslaan wanneer je de kost indient.

1. Installeer de vergrendelde pakketten met `pnpm install --frozen-lockfile`.
2. Plaats de officiële ONNX-archieven in `.paddle-browser-models`:
   - [Detectie](https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/PP-OCRv5_mobile_det_onnx_infer.tar) als `PP-OCRv5_mobile_det.tar`
   - [Latijnse herkenning](https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/latin_PP-OCRv5_mobile_rec_onnx_infer.tar) als `latin_PP-OCRv5_mobile_rec.tar`
3. Draai `pnpm ocr:browser` en open [de lokale proef](http://127.0.0.1:8790/).
   Open **Nieuwe kost** om het model alvast te laden.

De herkenning gebruikt enkelvoudige WebAssembly. Waar de browser canvas in een
worker ondersteunt, blijft de herkenning van de hoofdthread af. In andere
browsers gebruikt de proef het gewone canvaspad. PayNote wacht maximaal
ongeveer 20 seconden op een scan.
Voor GitHub Pages bouwt `pnpm ocr:build` de map `paddle-scanner-v1`. Publiceer
die map samen met `index.html` en `service-worker.js`. De scanner haalt modellen
en WebAssembly uit die map op en verwerkt bonfoto's op het toestel zelf.
