import { defineConfig, type Plugin } from 'vite'
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { pages } from './content/pages.mjs'

const heifVersion = JSON.parse(readFileSync('node_modules/libheif-js/package.json', 'utf8')).version
const heifMB = statSync(`public/ort/heif-${heifVersion}.bin`).size / 1e6
const ortVersion = JSON.parse(readFileSync('node_modules/onnxruntime-web/package.json', 'utf8')).version

// Writes the service worker with the exact list of files the page needs offline.
// Models and the runtime are saved separately, by src/files.ts, when first used.
function serviceWorker(): Plugin {
  return {
    name: 'service-worker', apply: 'build',
    closeBundle() {
      const list = (d: string): string[] => readdirSync('dist/' + d, { withFileTypes: true })
        .flatMap(e => e.isDirectory() ? list(d + e.name + '/') : [d + e.name])
      const files = list('').filter(f => !/^(_headers|_redirects|sw\.js|404\.html|robots\.txt|sitemap\.xml|licenses\.txt|google[0-9a-f]+\.html|share\.jpg)$|\.bin$|\.onnx$|models\.json$|\.map$/.test(f)
        && !/latin-ext|vietnamese/.test(f))
      // One file the server won't serve would stop the whole site working offline
      const odd = files.filter(f => f.startsWith('_') || f.startsWith('.'))
      if (odd.length) throw new Error('Not served by Cloudflare, so leave out of the offline list: ' + odd.join(', '))
      const hash = createHash('sha256')
      files.forEach(f => hash.update(readFileSync('dist/' + f)))
      const urls = files.map(f => '/' + f.replace(/(^|\/)index\.html$/, '$1'))
      writeFileSync('dist/sw.js', readFileSync('src/sw.template.js', 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(urls)))
    },
  }
}
const isolation = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' }
export default defineConfig({
  define: { __ORT_VERSION__: JSON.stringify(ortVersion), __HEIF_VERSION__: JSON.stringify(heifVersion), __HEIF_MB__: heifMB.toFixed(1) },
  build: { target: 'es2022', assetsInlineLimit: 0, rolldownOptions: { input: pages.map(p => '.' + p.path + 'index.html') } },
  worker: { format: 'es' },
  server: { headers: isolation },
  plugins: [serviceWorker()],
})
