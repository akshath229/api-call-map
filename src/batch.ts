// Many photos with the same settings, one after another.
import { $, LIMIT, Offline, Stopped, TooBig, Unreadable, cutOut, dims, extension, openFile, safeName, save, show, stopJob, upscale } from './engine'
import { draw, encode, frame, fullSize, subjectBox, type Look } from './export'
import { readExif } from './metadata'
import { options } from './options'
import { decode } from './decode'
import type { ModelName, Scale } from './types'
import { ZIP_LIMIT, zip } from './zip'

export type Settings = { task: 'up' | 'cut' | 'edit'; also: boolean; model: ModelName; scale: Scale; grain: number; look: Look; type: string; quality: number; side: number; most: number; keep: boolean }
type Item = {
  file: File; row: HTMLLIElement; note: HTMLElement; saveButton: HTMLButtonElement
  /** The settings this photo was last finished with. */
  key: string; out: { name: string; blob: Blob } | null; bad: boolean
}
const list = $<HTMLOListElement>('batch'), nameBox = $<HTMLInputElement>('name')
let items: Item[] = [], busy = false, settings: () => Settings, changed = () => {}
const keyOf = (s: Settings) => JSON.stringify([s.task, s.look.ratio, s.type, s.type === 'image/png' || s.quality, s.side, s.most, s.keep, ...(s.task === 'cut' ? [s.look.fill, s.look.shadow] : []), ...(s.task === 'up' || (s.task === 'cut' && s.also) ? [s.model, s.scale, s.model === 'fast' ? s.grain : 1, s.also] : [])])
const usable = () => items.filter(i => !i.bad)
const waiting = () => { const k = keyOf(settings()); return usable().filter(i => i.key !== k) }
const count = (n: number) => `${n} photo${n === 1 ? '' : 's'}`
const size = (n: number) => n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(1)} MB`

export const batch = {
  active: false,
  setUp(read: () => Settings, onChange: () => void) { settings = read; changed = onChange },

  add(files: File[]) {
    if (!batch.active) { batch.active = true; document.body.classList.add('batching'); nameBox.value = 'trueupscale-photos'; nameBox.dataset.edited = '1'; options.place(true); show('keep-row-exif', true); show('shape-hint', false); show('next-up', false) }
    for (const file of files) {
      const row = document.createElement('li'), thumb = document.createElement('canvas'), text = document.createElement('div')
      const title = document.createElement('b'), note = document.createElement('span')
      const saveButton = document.createElement('button'), remove = document.createElement('button')
      thumb.width = thumb.height = 112
      title.textContent = file.name; note.textContent = 'Waiting'; text.append(title, note)
      saveButton.type = remove.type = 'button'
      saveButton.textContent = 'Save'; saveButton.hidden = true; saveButton.setAttribute('aria-label', `Save ${file.name}`)
      remove.className = 'remove'; remove.setAttribute('aria-label', `Remove ${file.name}`)
      row.append(thumb, text, saveButton, remove); list.append(row)
      const item: Item = { file, row, note, saveButton, key: '', out: null, bad: false }
      saveButton.onclick = () => { if (item.out) save(item.out.blob, item.out.name) }
      remove.onclick = () => {
        items = items.filter(i => i !== item); row.remove()
        if (items.length) changed(); else batch.close()
      }
      items.push(item); preview(item, thumb)
    }
    changed()
  },

  close() {
    if (busy) stopJob()
    for (const id of ['back-row', 'shape-row', 'side-row', 'format-row']) $<HTMLFieldSetElement & HTMLElement>(id).disabled = false
    items = []; list.replaceChildren(); batch.active = false; document.body.classList.remove('batching')
    nameBox.value = ''; nameBox.dataset.edited = ''; options.place(false)
    changed()
  },

  refresh(): void {
    const s = settings(), todo = waiting(), ready = usable().filter(i => i.out).length, enlarge = s.task !== 'edit' && (s.task === 'up' || s.also)
    show('edit-info', s.task === 'edit'); show('suggest-note', false); show('keep-row', false)
    show('cut-info', s.task === 'cut'); show('also-row', s.task === 'cut');
    options.refresh(s.task === 'cut')
    for (const id of ['quality', 'size']) show(id, enlarge)
    show('grain-row', enlarge && s.model === 'fast')
    for (const id of ['tasks', 'quality', 'size', 'back-row', 'shape-row', 'side-row', 'format-row']) ($(id) as HTMLFieldSetElement).disabled = busy
    for (const id of ['grain', 'also', 'shadow', 'quality-of', 'keep-exif']) $<HTMLInputElement>(id).disabled = busy
    $('grain-out').textContent = Math.round(s.grain * 100) + '%'
    $('print').textContent = 'A photo that would be too big is done at the largest size that fits.'
    show('size-note', false)
    $('file-name').textContent = count(items.length)
    show('progress', busy); show('go', !busy && todo.length > 0)
    const verb = s.task === 'edit' ? s.side ? 'Resize' : 'Convert' : s.task === 'cut' ? 'Remove background from' : s.scale === 1 ? 'Clean' : 'Upscale'
    $('go').textContent = `${verb} ${count(todo.length)}`
    $('go').classList.toggle('again', ready > 0)
    show('save', !busy && ready > 0);
    $('download').textContent = ready === 1 ? 'Download photo' : `Download ${count(ready)} as ZIP`
    $('ext').textContent = '.zip'
    for (const i of items) (i.row.lastElementChild as HTMLButtonElement).disabled = busy
  },

  async run() {
    const s = settings(), key = keyOf(s), todo = waiting()
    if (!todo.length || busy) return
    busy = true; show('error', false); changed()
    const awake = await navigator.wakeLock?.request('screen').catch(() => null) // a sleeping screen pauses the work
    let failures = 0
    for (const [n, item] of todo.entries()) {
      if (!items.includes(item)) continue
      item.row.scrollIntoView({ block: 'nearest' }); item.row.setAttribute('aria-current', 'true')
      const progress = (share: number | null, text: string) => {
        const now = text || `${Math.floor((share ?? 0) * 100)}%`
        item.note.textContent = now
        $('status').textContent = `Photo ${n + 1} of ${todo.length}, ${now.toLowerCase()}`
        $<HTMLProgressElement>('bar').value = (n + (text ? 0 : share ?? 0)) / todo.length
      }
      progress(0, 'Opening')
      try {
        item.out = await work(item, s, progress); item.key = key; item.saveButton.hidden = false
      } catch (e) {
        item.row.removeAttribute('aria-current')
        if (e instanceof Stopped) { item.note.textContent = item.out ? 'Done with earlier settings' : 'Waiting'; break }
        item.out = null; item.saveButton.hidden = true; failures++
        if (e instanceof Offline) {
          item.note.textContent = 'Waiting'
          $('error').textContent = 'This needs one download before it works offline. Connect to the internet and try again.'; show('error', true); break
        }
        item.key = key // don't try it again until the settings change
        item.note.textContent = 'Couldn’t be finished. Try a smaller size.'
      }
      item.row.removeAttribute('aria-current')
    }
    awake?.release().catch(() => {})
    busy = false; changed()
    $('live').textContent = failures ? `Finished. ${count(failures)} could not be done.` : 'Finished'
  },
  cancel() { stopJob() },

  async download() {
    const done = items.filter(i => i.out).map(i => i.out!)
    if (done.length === 1) return save(done[0].blob, done[0].name)
    if (done.reduce((n, f) => n + f.blob.size, 0) > ZIP_LIMIT) {
      $('error').textContent = 'These photos are too big for one ZIP file. Save them one at a time from the list.'; return show('error', true)
    }
    const button = $<HTMLButtonElement>('download'), label = button.textContent
    button.disabled = true; button.textContent = 'Making the ZIP'
    // Two photos can share a name, so later ones get a number
    const used = new Map<string, number>()
    const files = done.map(({ name, blob }) => {
      const k = name.toLowerCase(), n = used.get(k) ?? 0; used.set(k, n + 1)
      return { blob, name: n ? name.replace(/(\.\w+)$/, ` (${n + 1})$1`) : name }
    })
    try { await save(await zip(files), (safeName(nameBox.value) || 'trueupscale-photos') + '.zip') }
    finally { button.disabled = false; button.textContent = label }
  },
}
addEventListener('beforeunload', e => { if (busy) e.preventDefault() })

async function preview(item: Item, thumb: HTMLCanvasElement) {
  try {
    const b = await decode(item.file), k = Math.max(112 / b.width, 112 / b.height)
    const g = thumb.getContext('2d')!; g.imageSmoothingQuality = 'high'
    g.drawImage(b, (112 - b.width * k) / 2, (112 - b.height * k) / 2, b.width * k, b.height * k)
    if (b.width * b.height > LIMIT) { item.bad = true; item.note.textContent = `Too large for this device, ${dims(b.width, b.height)}` }
    else if (!item.out && item.note.textContent === 'Waiting') item.note.textContent = `Waiting, ${dims(b.width, b.height)}`
    b.close()
  } catch { item.bad = true; item.note.textContent = 'Can’t be opened. Use JPEG, PNG, WebP or HEIC.' }
  if (item.bad) { item.row.classList.add('bad'); if (!busy) changed() }
}

async function work(item: Item, s: Settings, progress: (share: number | null, text: string) => void) {
  let opened
  try { opened = await openFile(item.file) } catch (e) { if (e instanceof Unreadable || e instanceof TooBig) item.bad = true; throw e }
  const { canvas, own } = opened, name = safeName(item.file.name.replace(/\.[^.]+$/, '')) || 'photo'
  const cut = s.task === 'cut' || own ? await cutOut(canvas, own, progress) : null
  let base = cut?.clean ?? canvas, scale: Scale | 0 = 0
  if (s.task === 'up' || (s.task === 'cut' && s.also)) {
    scale = ([4, 2, 1] as const).find(k => k <= s.scale && canvas.width * canvas.height * k * k <= LIMIT) ?? 1
    base = await upscale(base, s.model, scale, s.grain, progress)
  }
  const mask = cut?.mask, layers = { base, mask, box: mask && subjectBox(mask) }
  const look = s.task === 'cut' ? s.look : { ...s.look, shadow: 0, fill: s.type === 'image/jpeg' ? '#ffffff' : null }
  const full = fullSize(frame(layers, look)), k = s.side ? Math.min(1, s.side / Math.max(full.w, full.h)) : 1
  const w = Math.max(1, Math.round(full.w * k)), h = Math.max(1, Math.round(full.h * k))
  const made = await encode(draw(layers, look, w, h), s.type, s.quality, s.keep ? await readExif(item.file) : null, s.most)
  base.width = canvas.width = 0 // give the memory back straight away
  if (!made) throw new Error('blob')
  const { blob } = made, label = dims(made.w, made.h)
  item.note.textContent = `Done, ${label}, ${size(blob.size)}` + (scale && scale < s.scale ? `. Done at ${scale === 1 ? 'the same size' : '2×'}, because ${s.scale}× is too big` : '')
  return { blob, name: `${name}${scale ? scale === 1 ? '-clean' : `-${scale}x` : ''}${s.task === 'cut' ? '-no-background' : ''}.${extension(blob.type)}` }
}
