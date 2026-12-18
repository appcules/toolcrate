# Passport Photo model pack — bundled third-party components

Since v0.6.6 the background-fix / face auto-position model pack is
**bundled with ToolCrate** and works offline on first use. The five
binary files in this directory are fetched at build time by
`scripts/fetch-model-pack.mjs` from the pinned URLs in the
`PASSPORT_MODEL_PACK` manifest (`tools/tools-image.js`), SHA-256
verified against that manifest, and shipped inside the app. They are
not committed to git (see `.gitignore`); this notice and the licence
texts beside it are.

Components:

- **ONNX Runtime Web 1.31.1** (`ort.wasm.min.js`,
  `ort-wasm-simd-threaded.wasm`, `ort-wasm-simd-threaded.mjs`) —
  Microsoft, MIT licence (`LICENSE-onnxruntime.txt`).
- **MODNet** portrait-matting model, fp16 ONNX conversion by Xenova
  (`modnet-fp16.onnx`) — Apache License 2.0 (`LICENSE-modnet.txt`).
  Upstream: https://github.com/ZHKKKe/MODNet
- **YuNet** face detector 2023mar (`yunet-2023mar.onnx`) — Shiqi Yu,
  MIT licence (`LICENSE-yunet.txt`). Upstream:
  https://github.com/opencv/opencv_zoo

No photo or other user data is sent anywhere by these components;
inference runs entirely on the user's device.
