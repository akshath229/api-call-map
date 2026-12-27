// Copies ONNX Runtime into public/ort. The .wasm files are gzipped because the
// GPU build is 28 MB and Cloudflare allows 25 MiB per file.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
const from = 'node_modules/onnxruntime-web/dist/', to = 'public/ort/'
mkdirSync(to, { recursive: true })
for (const f of ['ort.webgpu.min.mjs', 'ort.wasm.min.mjs', 'ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.mjs'])
  copyFileSync(from + f, to + f)
// Opens iPhone photos in browsers that can't. Kept as its own files, as its licence (LGPL) asks.
const heif = 'node_modules/libheif-js/', heifVersion = JSON.parse(readFileSync(heif + 'package.json')).version
writeFileSync(to + 'libheif.mjs', readFileSync(heif + 'libheif-wasm/libheif.js', 'utf8') + '\nexport default libheif\n')
writeFileSync(`${to}heif-${heifVersion}.bin`, gzipSync(readFileSync(heif + 'libheif-wasm/libheif.wasm'), { level: 9 }))
const { version } = JSON.parse(readFileSync('node_modules/onnxruntime-web/package.json'))
for (const [src, name] of [['ort-wasm-simd-threaded.asyncify.wasm', 'gpu'], ['ort-wasm-simd-threaded.wasm', 'cpu']]) {
  const out = `${to}${name}-${version}.bin`
  if (!existsSync(out)) writeFileSync(out, gzipSync(readFileSync(from + src), { level: 9 }))
}
