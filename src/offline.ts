// Shows what software is saved on the device, and lets people save it early or delete it.
import { $, engine, show } from './engine'
import { forget, forgetOld, getFile, isSaved } from './files'
declare const __ORT_VERSION__: string, __HEIF_VERSION__: string
const m = (...n: string[]) => n.map(f => '/models/' + f)
const runtimes = ['gpu', 'cpu'].map(b => `/ort/${b}-${__ORT_VERSION__}.bin`), heif = `/ort/heif-${__HEIF_VERSION__}.bin`
type Item = { name: string; use: string; files: () => string[]; mb: () => number }
const items: Item[] = [
  { name: 'Engine', use: 'Needed for Fast, Max, Art and photo cutouts', files: () => [runtimes[engine.gpu ? 0 : 1]], mb: () => engine.gpu ? 7.1 : 3.8 },
  { name: 'Fast', use: 'Most photos', files: () => m('models.json', 'fast.onnx', 'fast.0.bin', 'fast-grain.0.bin'), mb: () => 4.9 },
  { name: 'Max', use: 'Fine detail', files: () => m('models.json', 'max.onnx', 'max.0.bin', 'max.1.bin'), mb: () => 33.5 },
  { name: 'Art', use: 'Anime, drawings and logos', files: () => m('models.json', 'art.onnx', 'art.0.bin'), mb: () => 9 },
  { name: 'Background remover', use: 'Cutting out subjects', files: () => m('cut.json', 'cut-graph.bin', 'cut.0.bin', 'cut.1.bin', 'cut.2.bin'), mb: () => 45.2 },
  { name: 'HEIC opener', use: 'iPhone photos, in browsers that can’t open them', files: () => [heif], mb: () => __HEIF_MB__ },
]
declare const __HEIF_MB__: number
const box = $<HTMLDialogElement>('offline'), list = $('offline-list')
let install: any = null, changed = () => {}, busy = false

async function render() {
  const saved = await Promise.all(items.map(i => isSaved(i.files().filter(f => !f.includes('fast-grain')))))
  const total = items.reduce((n, i, k) => n + (saved[k] ? i.mb() : 0), 0)
  $('offline-total').textContent = total ? `${total.toFixed(0)} MB of software is saved on this device. Your photos are never saved here.` : 'Nothing is saved yet. Software is saved the first time you use it.'
  list.replaceChildren(...items.map((item, k) => {
    const row = document.createElement('li'), text = document.createElement('div'), name = document.createElement('b'), note = document.createElement('span'), button = document.createElement('button')
    const size = `${item.mb().toFixed(1)} MB`
    name.textContent = item.name; note.textContent = `${item.use}. ${size}`; text.append(name, note)
    button.type = 'button'; button.className = 'second'; button.textContent = saved[k] ? 'Delete' : 'Save'; button.disabled = busy
    button.setAttribute('aria-label', `${button.textContent} ${item.name}`)
    button.onclick = async () => {
      if (saved[k]) { await forget(item.files().filter(f => !f.endsWith('models.json'))); changed(); return render() }
      busy = true; for (const b of list.querySelectorAll('button')) b.disabled = true
      let got = 0
      try {
        for (const f of item.files()) await getFile(f, n => { got += n; note.textContent = `Saving, ${Math.min(99, Math.floor(got / item.mb() / 1e4))}%` })
        busy = false
        if (await isSaved(item.files())) { changed(); await render() } else fail('This browser didn’t allow it. Private windows often don’t.')
      } catch { busy = false; fail('The download stopped. Check your connection and try again.') }
      function fail(t: string) { note.textContent = t; for (const b of list.querySelectorAll('button')) b.disabled = false }
    }
    row.append(text, button); return row
  }))
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); install = e; show('install', true); show('install-hint', false) })
$('install').onclick = async () => { await install?.prompt(); install = null; show('install', false) }
$('offline-close').onclick = () => box.close()
box.addEventListener('click', e => { if (e.target === box) box.close() })
export function setUpOffline(onChange: () => void) {
  changed = onChange
  for (const b of document.querySelectorAll<HTMLElement>('.offline-open')) b.onclick = () => { show('install-hint', !install && !matchMedia('(display-mode: standalone)').matches); box.showModal(); render() }
  forgetOld([...runtimes, heif]).catch(() => {})
}
