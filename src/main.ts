import { viewer } from './viewer'
import { isSaved } from './files'
import { setUpOffline } from './offline'
import { study, type Look } from './suggest'
import { batch } from './batch'
import { openCompare } from './compare'
import { $, LIMIT, TooBig, copy, cutInput, cutResult, dims, endWorker, engine, extension, iPhone, newId, openFile, phone, safeName, send, show } from './engine'
import { ending, options } from './options'
import { studio } from './studio'
import type { FromWorker, Job, ModelName, Scale } from './types'

const before = $<HTMLCanvasElement>('before'), result = $<HTMLCanvasElement>('result'), texture = $<HTMLCanvasElement>('texture')
const form = $<HTMLFormElement>('controls'), fileInput = $<HTMLInputElement>('file')
const grain = $<HTMLInputElement>('grain'), blend = $<HTMLInputElement>('blend'), bar = $<HTMLProgressElement>('bar')
const go = $<HTMLButtonElement>('go'), download = $<HTMLButtonElement>('download')

type Stroke = { restore: boolean; size: number; points: [number, number][] }
type Cutout = {
  mask: HTMLCanvasElement; clean: HTMLCanvasElement
  /** As first found, so brush strokes can be undone. */
  first: { mask: HTMLCanvasElement; clean: HTMLCanvasElement }
  strokes: Stroke[]; plain: boolean; byColour: boolean
}
let photo: { file: File; name: string; w: number; h: number } | null = null
let running: { id: number; kind: 'up' | 'cut'; quiet?: boolean; scale: Scale; first: number; firstDone?: number; masked: boolean; key: string } | null = null
let finished: { kind: 'up' | 'cut' | 'edit'; scale: Scale; masked: boolean; key: string } | null = null
/** What the photo looks like, and whether the person has picked a quality setting themselves. */
let look: Look | null = null, ownChoice = false
/** The subject on its own, once the background has been removed or if the file came with transparency. */
let cutout: Cutout | null = null
const caption = (id: string, label = '', w = 0, h = 0) => {
  const size = document.createElement('span'); size.textContent = w ? dims(w, h) : ''
  $(id).replaceChildren(label + ' ', size)
}
const say = (t: string) => { $('live').textContent = t }

/* The sample shown before a photo is chosen */
const stage = $('photo')
viewer.cover(true); viewer.size(Number(stage.dataset.w), Number(stage.dataset.h)); viewer.compare(true)
form.querySelector<HTMLInputElement>(`[name=model][value=${document.body.dataset.preset}]`)!.checked = true
for (const c of document.querySelectorAll<HTMLElement>('.cmp')) {
  const r = c.querySelector('input')!
  r.addEventListener('input', () => c.style.setProperty('--at', r.value + '%'))
}

form.querySelector<HTMLInputElement>(`[name=task][value=${document.body.dataset.task}]`)!.checked = true

/* Settings */
const picked = (name: string) => (form.querySelector(`[name=${name}]:checked`) as HTMLInputElement).value
const task = () => picked('task') as 'up' | 'cut' | 'edit'
const keepCut = $<HTMLInputElement>('keep-cut'), nameBox = $<HTMLInputElement>('name'), exportButton = $<HTMLButtonElement>('export-open')
const useCut = () => !!cutout && keepCut.checked
const model = () => picked('model') as ModelName
const scale = () => Number(picked('scale')) as Scale
const key = () => task() === 'cut' ? 'cut' : task() === 'edit' ? `edit/${useCut()}` : `${model()}/${scale()}/${model() === 'fast' ? grain.value : ''}/${useCut()}`

function refresh() {
  show('also-row', false); show('batch-slot', batch.active); show('close', batch.active); show('compare-open', !batch.active)
  $('change').textContent = batch.active ? 'Add photos' : 'Change photo'
  if (batch.active) return batch.refresh()
  if (!photo) return startOver()
  suggest()
  const up = task() === 'up', m = model(), s = scale(), busy = !!running, current = finished?.key === key()
  show('quality', up); show('size', up); show('cut-info', task() === 'cut' && !cutout); show('edit-info', task() === 'edit'); show('keep-row', task() !== 'cut' && !!cutout)
  show('grain-row', up && m === 'fast')
  const cm = (px: number) => Math.round(px / 300 * 2.54)
  $('print').textContent = `Prints sharply up to ${cm(photo.w * s)} × ${cm(photo.h * s)} cm (300 DPI).`
  $('grain-out').textContent = grain.value + '%'
  $('blend-out').textContent = blend.value + '%'
  texture.style.opacity = String(Number(blend.value) / 100)
  for (const id of ['tasks', 'quality', 'size']) ($(id) as HTMLFieldSetElement).disabled = busy
  grain.disabled = keepCut.disabled = $<HTMLButtonElement>('compare-open').disabled = busy
  download.textContent = iPhone ? 'Save or share' : 'Download'
  show('progress', busy)
  show('go', !busy && !current)
  show('save', !busy && !!finished); show('next-up', task() === 'cut' && finished?.kind === 'cut')
  show('texture-row', !busy && finished?.kind === 'up')
  go.textContent = task() === 'edit' ? 'Choose size and file type' : !up ? 'Remove background' : finished?.kind === 'up' ? 'Apply new settings' : s === 1 ? 'Clean photo' : 'Upscale photo'
  go.classList.toggle('again', !!finished)

  // Background behind a cut-out subject
  const masked = finished?.masked ?? false, colour = options.fill()
  const after = $('after'), subject = $('subject')
  after.classList.toggle('checks', masked && !colour)
  after.style.backgroundColor = masked ? colour ?? '' : ''
  subject.style.maskImage = (running ? running.kind === 'up' && running.masked : masked && finished?.kind === 'up') ? `url(${maskUrl})` : ''
  const canFix = !busy && task() === 'cut' && finished?.kind === 'cut'
  show('fix-row', canFix); show('colour-row', canFix && cutout!.plain)
  $<HTMLInputElement>('by-colour').checked = cutout?.byColour ?? false
  $<HTMLButtonElement>('undo').disabled = !cutout?.strokes.length
  if (!canFix) stopBrush()
  options.refresh(masked)
  $('ext').textContent = ending()
}

function setUpSizes() {
  const { w, h } = photo!
  let largest = 0
  for (const input of form.querySelectorAll<HTMLInputElement>('[name=scale]')) {
    const s = Number(input.value), ok = w * h * s * s <= LIMIT
    input.disabled = !ok
    input.parentElement!.querySelector('small')!.textContent = ok ? dims(w * s, h * s) : 'Too big'
    if (ok) largest = s
  }
  form.querySelector<HTMLInputElement>(`[name=scale][value="${largest}"]`)!.checked = true
  show('size-note', largest < 4)
  $('size-note').textContent = `This photo is already large, so ${largest === 1 ? 'it can be cleaned but not upscaled' : '4× would be too big'} on this device.`
}

/** Back to the first screen, after the last photo of a batch is removed. */
function startOver() {
  show('intro', true); show('controls', false)
  document.body.classList.remove('working')
  viewer.cover(true); viewer.size(Number(stage.dataset.w), Number(stage.dataset.h)); viewer.reset(); viewer.compare(true)
  document.getElementById('cap-before')!.replaceChildren(...firstCaptions[0]); document.getElementById('cap-after')!.replaceChildren(...firstCaptions[1])
}
const firstCaptions = ['cap-before', 'cap-after'].map(id => [...$(id).cloneNode(true).childNodes])

/* Opening photos */
function openAll(files: File[]) {
  if (!files.length) return
  if (batch.active || files.length > 1) {
    stop(); photo = null; finished = null; cutout = null; stopBrush()
    show('error', false); show('intro-error', false); show('intro', false); show('controls', true)
    document.body.classList.add('working')
    for (const input of form.querySelectorAll<HTMLInputElement>('[name=scale]')) { input.disabled = false; input.parentElement!.querySelector('small')!.textContent = '' }
    if (!batch.active && matchMedia('(max-width: 860px)').matches) scrollTo({ top: 0 })
    batch.add(files)
    if (task() === 'up') send({ type: 'warm' })
  } else open(files[0])
}
async function open(file: File) {
  const fail = (t: string) => { const id = photo ? 'error' : 'intro-error'; $(id).textContent = t; show(id, true) }
  show('error', false); show('intro-error', false)
  // Opened on the side first, so a file that fails leaves the current photo alone
  let opened
  try { opened = await openFile(file) }
  catch (e) {
    return fail(e instanceof TooBig ? `This photo is ${dims(e.w, e.h)}, which is larger than this device can process here.`
      : 'This file could not be opened as a photo. Try a JPEG, PNG, WebP or HEIC.')
  }
  const { canvas, own: see } = opened
  stop()
  look = null
  photo = { file, name: file.name.replace(/\.[^.]+$/, '') || 'photo', w: canvas.width, h: canvas.height }
  before.width = photo.w; before.height = photo.h
  before.getContext('2d', { willReadFrequently: true })!.drawImage(canvas, 0, 0)
  canvas.width = 0
  result.width = result.height = 1
  finished = null; blend.value = '0'; nameBox.value = ''; nameBox.dataset.edited = ''; keepCut.checked = true
  cutout = null; stopBrush()
  $('file-name').textContent = photo.name
  caption('cap-before', 'Original', photo.w, photo.h); caption('cap-after')
  show('intro', false); show('controls', true)
  document.body.classList.add('working'); viewer.cover(false)
  if (matchMedia('(max-width: 860px)').matches) scrollTo({ top: 0 })
  viewer.compare(false); viewer.size(photo.w, photo.h); viewer.reset()
  look = study(before)
  if ('convert' in document.body.dataset) $<HTMLSelectElement>('format').value = file.type === 'image/png' ? 'image/webp' : 'image/jpeg'
  setUpSizes(); refresh()
  if (see) startCut(see)
  else if (task() === 'edit') finishEdit()
  else if (task() === 'up') send({ type: 'warm' })
}

/** Finds the subject, or tidies the edges of transparency the file already has. */
let ownMask: HTMLCanvasElement | null = null
function startCut(own: HTMLCanvasElement | null = null, byColour?: boolean) {
  const { pixels, small, alpha, width, height } = cutInput(before, own)
  ownMask = own
  running = { id: newId(), kind: 'cut', quiet: !!own, scale: 1, first: 0, masked: true, key: 'cut' }
  $('status').textContent = own ? 'Reading transparency' : 'Finding the subject'; bar.removeAttribute('value')
  send({ type: 'cut', job: { id: running.id, pixels, width, height, small, alpha, byColour } }, [pixels, small])
  refresh()
}

const pick = () => { fileInput.value = ''; fileInput.click() }
$('choose').onclick = pick; $('change').onclick = pick
fileInput.onchange = () => openAll([...fileInput.files ?? []])
$('close').onclick = () => batch.close()
batch.setUp(() => ({ task: task(), also: $<HTMLInputElement>('also').checked, model: model(), scale: scale(), grain: Number(grain.value) / 100, look: options.look(), type: options.type(), quality: options.quality(), side: options.side(), most: options.most(), keep: options.keep() }), refresh)
options.place(false)
$('compare-open').onclick = () => openCompare(before, Number(grain.value) / 100, m => { form.querySelector<HTMLInputElement>(`[name=model][value=${m}]`)!.checked = true; ownChoice = true; refresh() })
addEventListener('paste', e => {
  const f = [...e.clipboardData?.files ?? []].filter(f => f.type.startsWith('image/'))
  if (f.length && !document.querySelector('dialog[open]')) { e.preventDefault(); openAll(f) }
})
let depth = 0
const hasFile = (e: DragEvent) => e.dataTransfer?.types.includes('Files')
addEventListener('dragenter', e => { if (hasFile(e)) { depth++; show('drop', true) } })
addEventListener('dragleave', e => { if (hasFile(e) && --depth <= 0) { depth = 0; show('drop', false) } })
addEventListener('dragover', e => { if (hasFile(e)) e.preventDefault() })
addEventListener('drop', e => { if (!hasFile(e)) return; e.preventDefault(); depth = 0; show('drop', false); for (const d of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) d.close(); openAll([...e.dataTransfer!.files]) })

/* Doing the work */
engine.message = receive
engine.broken = () => failed('The software could not start in this browser. Update the browser or try Chrome or Edge.')
/** Keeps a phone's screen on, because a sleeping screen pauses the work. */
let lock: Promise<{ release(): Promise<void> } | null | undefined> | null = null
function awake(on: boolean) {
  if (on) lock ??= Promise.resolve(navigator.wakeLock?.request('screen')).catch(() => null)
  else { lock?.then(l => l?.release()).catch(() => {}); lock = null }
}
function stop() {
  awake(false)
  if (!running) return
  // Before the first tile the worker may be busy inside a graphics driver and unable to listen
  if (running.first) send({ type: 'cancel' })
  else endWorker()
  running = null
}
function failed(text: string) {
  awake(false)
  running = null; finished = null; result.width = result.height = 1
  endWorker()
  viewer.compare(false)
  caption('cap-after')
  $('error').textContent = text; show('error', true); refresh()
}
const mb = (n: number) => (n / 1e6).toFixed(n < 1e7 ? 1 : 0)
function duration(s: number) {
  if (s < 10) return 'a few seconds left'
  if (s < 50) return `about ${Math.ceil(s / 10) * 10} seconds left`
  const m = Math.round(s / 60)
  return m <= 1 ? 'about a minute left' : m < 90 ? `about ${m} minutes left` : `about ${Math.round(m / 60)} hours left`
}

let maskUrl = ''
form.onsubmit = async e => {
  e.preventDefault()
  if (batch.active) return batch.run()
  if (studio.isOpen()) return
  if (!photo || running) return
  show('error', false)
  if (task() === 'edit') return finishEdit()
  finished = null; awake(true)
  if (task() === 'cut') {
    result.width = result.height = 1
    viewer.compare(false); viewer.size(photo.w, photo.h); caption('cap-after')
    if (cutout) return showCut()
    startCut(); say('Started'); $('cancel').focus({ preventScroll: true })
    return
  }
  if (useCut()) {
    // The page shows an upscaled cutout by laying this mask over it
    const blob = await new Promise<Blob | null>(r => cutout!.mask.toBlob(r))
    URL.revokeObjectURL(maskUrl); maskUrl = blob ? URL.createObjectURL(blob) : ''
    if (running || !photo) return
  }
  const { w, h } = photo, s = scale(), source = useCut() ? cutout!.clean : before
  running = { id: newId(), kind: 'up', scale: s, first: 0, masked: useCut(), key: key() }
  texture.width = w; texture.height = h; texture.getContext('2d')!.drawImage(source, 0, 0)
  result.width = w * s; result.height = h * s
  viewer.compare(false); viewer.size(w * s, h * s)
  caption('cap-after')
  bar.value = 0; $('status').textContent = 'Getting ready'
  const pixels = source.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data.buffer as ArrayBuffer
  const job: Job = { id: running.id, pixels, width: w, height: h, model: model(), scale: s, grain: Number(grain.value) / 100, phone }
  send({ type: 'run', job }, [pixels])
  refresh(); say('Started')
  $('cancel').focus({ preventScroll: true })
}
$('cancel').onclick = () => {
  if (batch.active) return batch.cancel()
  stop(); result.width = result.height = 1
  viewer.size(photo!.w, photo!.h); refresh(); say('Cancelled'); go.focus({ preventScroll: true })
}

/** Straight to the export window, with no AI step. */
function finishEdit() {
  const masked = useCut()
  result.width = photo!.w; result.height = photo!.h
  if (masked) drawCut(); else result.getContext('2d')!.drawImage(before, 0, 0)
  texture.width = texture.height = 1; blend.value = '0'
  finished = { kind: 'edit', scale: 1, masked, key: key() }
  if (!nameBox.dataset.edited) nameBox.value = defaultName()
  caption('cap-after'); viewer.size(photo!.w, photo!.h); viewer.reset(); viewer.compare(false)
  refresh(); exportButton.click()
}
/** Shows the subject at the photo's own size. */
function showCut() {
  result.width = photo!.w; result.height = photo!.h; drawCut()
  texture.width = texture.height = 1
  finish({ kind: 'cut', scale: 1, masked: true, key: 'cut' }, 'Cutout')
}
function drawCut() {
  const g = result.getContext('2d')!
  g.globalCompositeOperation = 'copy'; g.drawImage(cutout!.clean, 0, 0)
  g.globalCompositeOperation = 'destination-in'; g.drawImage(cutout!.mask, 0, 0)
  g.globalCompositeOperation = 'source-over'
}

/* Fixing a cutout by hand */
let brush: 'erase' | 'restore' | null = null
const brushSize = $<HTMLInputElement>('brush-size'), ring = $('ring')
function setBrush(b: typeof brush) {
  brush = b
  for (const n of ['erase', 'restore'] as const) $(n).setAttribute('aria-pressed', String(b === n))
  document.body.classList.toggle('brushing', !!b)
  show('brush-row', !!b); ring.hidden = true
  if (finished) viewer.compare(!b)
  viewer.onPaint = b ? paint : null
}
const stopBrush = () => { if (brush) setBrush(null) }
for (const n of ['erase', 'restore'] as const) $(n).onclick = () => setBrush(brush === n ? null : n)

const tip = document.createElement('canvas')
/** Puts one soft-edged dab on the cutout. */
function dab(c: Cutout, restore: boolean, x: number, y: number, size: number) {
  const r = Math.max(1, size / 2), d = Math.ceil(size) + 2, left = Math.round(x - d / 2), top = Math.round(y - d / 2)
  tip.width = tip.height = d
  const t = tip.getContext('2d')!, soft = t.createRadialGradient(d / 2, d / 2, r * .7, d / 2, d / 2, r)
  soft.addColorStop(0, '#000'); soft.addColorStop(1, 'transparent')
  t.fillStyle = soft; t.fillRect(0, 0, d, d)
  const on = (canvas: HTMLCanvasElement, op: GlobalCompositeOperation) => {
    const g = canvas.getContext('2d')!; g.globalCompositeOperation = op; g.drawImage(tip, left, top); g.globalCompositeOperation = 'source-over'
  }
  if (!restore) { on(c.mask, 'destination-out'); on(result, 'destination-out'); return }
  on(c.mask, 'source-over')
  t.globalCompositeOperation = 'source-in'; t.drawImage(before, -left, -top)
  on(c.clean, 'source-over'); on(result, 'source-over')
}
function line(c: Cutout, s: Stroke, from: number) {
  for (let i = Math.max(from, 0); i < s.points.length; i++) {
    const [x, y] = s.points[i], [px, py] = s.points[Math.max(0, i - 1)]
    const steps = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / Math.max(1, s.size / 6)))
    for (let k = 1; k <= steps; k++) dab(c, s.restore, px + (x - px) * k / steps, py + (y - py) * k / steps, s.size)
  }
}
/** Called with positions in photo pixels. `perPixel` is how many photo pixels one screen pixel covers. */
function paint(phase: 'start' | 'move' | 'end' | 'hover' | 'leave', x: number, y: number, perPixel: number, sx: number, sy: number) {
  const size = Number(brushSize.value)
  ring.hidden = phase === 'leave'
  ring.style.width = ring.style.height = size + 'px'; ring.style.left = sx + 'px'; ring.style.top = sy + 'px'
  const c = cutout!
  if (phase === 'start') c.strokes.push({ restore: brush === 'restore', size: size * perPixel, points: [[x, y]] })
  else if (phase === 'move') c.strokes.at(-1)!.points.push([x, y])
  else { if (phase === 'end') refresh(); return }
  const s = c.strokes.at(-1)!
  line(c, s, s.points.length - 1)
}
$('undo').onclick = () => {
  const c = cutout!
  c.strokes.pop()
  c.mask = copy(c.first.mask); c.clean = copy(c.first.clean); drawCut()
  for (const s of c.strokes) line(c, s, 0)
  refresh()
}
$('by-colour').onchange = () => { const on = $<HTMLInputElement>('by-colour').checked; cutout = null; finished = null; startCut(null, on) }

function finish(f: NonNullable<typeof finished>, label: string) {
  finished = f; running = null; awake(false)
  if (!nameBox.dataset.edited) nameBox.value = defaultName()
  caption('cap-after', label, result.width, result.height)
  viewer.size(result.width, result.height); viewer.reset(); viewer.compare(true)
  refresh(); say('Finished'); updateSaved(); if (!matchMedia('(pointer: coarse)').matches) exportButton.focus({ preventScroll: true })
}

function receiveCut(m: Extract<FromWorker, { type: 'cutout' }>) {
  const { mask, clean } = cutResult(m, photo!.w, photo!.h, ownMask)
  if (m.id !== running?.id) return
  cutout = { mask, clean, first: { mask: copy(mask), clean: copy(clean) }, strokes: [], plain: m.plain, byColour: m.byColour }
  if (running.quiet) { running = null; refresh(); if (task() === 'edit') finishEdit() } else showCut()
}

function receive(m: FromWorker) {
  if (m.type === 'backend') { suggest()
    $('device').textContent = m.backend === 'gpu' ? '' : 'This browser can’t use the graphics chip, so photos take longer. Chrome or Edge on a computer is usually fastest.' }
  if (m.type === 'preparing' && running) { $('status').textContent = running.kind === 'cut' ? 'Finding the subject' : 'Preparing'; bar.removeAttribute('value') }
  if (!('id' in m) || m.id !== running?.id) return
  if (m.type === 'download') { bar.value = m.loaded / m.total; $('status').textContent = `Loading software, ${mb(m.loaded)} of ${mb(m.total)} MB` }
  if (m.type === 'tile') {
    result.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(m.pixels), m.w, m.h), m.x, m.y)
    const now = performance.now()
    // The first part includes one-off setup, so timing starts after it
    if (!running.first) { running.first = now; running.firstDone = m.done }
    const since = m.done - running.firstDone!, each = since ? (now - running.first) / since : 0
    bar.value = m.done / m.total
    $('status').textContent = `${Math.floor(m.done / m.total * 100)}% done` + (each ? `, ${duration(each * (m.total - m.done) / 1000)}` : '')
  }
  if (m.type === 'cutout') receiveCut(m)
  if (m.type === 'error') failed(m.offline
    ? 'This needs one download before it works offline. Connect to the internet and try again.'
    : running.kind === 'cut' ? 'The background could not be removed. This step needs a lot of memory, so close other tabs or use a computer.'
    : 'The photo could not be finished. Try a smaller size or close other tabs, then try again.')
  if (m.type === 'done') {
    const { kind, scale, masked, key } = running
    finish({ kind, scale, masked, key }, scale === 1 ? 'Cleaned' : 'Upscaled')
  }
}
form.addEventListener('input', e => {
  const name = (e.target as HTMLInputElement).name
  if (name === 'model') ownChoice = true
  if (name === 'task' && task() === 'up' && engine.gpu === null && (photo || batch.active)) send({ type: 'warm' })
  refresh()
})

/* Suggesting a quality setting */
function suggest() {
  const on = !!photo && !!look && task() === 'up'
  if (!on) return show('suggest-note', false)
  const small = photo!.w * photo!.h <= 1.1e6 && look!.clean
  const best: ModelName = look!.drawing ? 'art' : small && engine.gpu ? 'max' : 'fast'
  // Someone on the anime page has already told us what they have
  const preset = document.body.dataset.preset !== 'fast'
  if (!ownChoice && !preset && !running && !finished) form.querySelector<HTMLInputElement>(`[name=model][value=${best}]`)!.checked = true
  show('suggest-note', !preset || best === document.body.dataset.preset)
  $('suggest-note').textContent = best === 'art' ? 'Art is suggested, because this looks like a drawing or logo.'
    : best === 'max' ? 'Max is suggested, because this photo is small and clean enough for finer detail to show.'
    : small && engine.gpu === false ? 'Fast is suggested. Max may show finer detail, but takes much longer on this device.' : 'Fast is suggested. It suits most photos.'
}

/* Naming and saving */
const defaultName = () => photo!.name + (finished!.kind !== 'up' ? '' : finished!.scale === 1 ? '-clean' : `-${finished!.scale}x`) + (finished!.masked && finished!.kind !== 'edit' ? '-no-background' : '')
// Selecting everything on the first tap makes it quick to type a new name
nameBox.addEventListener('focus', () => nameBox.select())
nameBox.addEventListener('input', () => { nameBox.dataset.edited = nameBox.value.trim() ? '1' : '' })
nameBox.addEventListener('blur', () => { if (batch.active) nameBox.value = cleanName() || 'trueupscale-photos'; else if (finished) nameBox.value = cleanName() || defaultName() })
nameBox.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); download.click() } })
const cleanName = () => safeName(nameBox.value)
const fileName = (type: string) => `${cleanName() || defaultName()}.${extension(type)}`

download.onclick = () => batch.active ? batch.download() : studio.download()
exportButton.onclick = () => {
  const f = finished!
  stopBrush()
  studio.open({ base: f.kind === 'up' ? result : f.masked ? cutout!.clean : before, texture: f.kind === 'up' ? [texture, Number(blend.value) / 100] : undefined, mask: f.masked ? cutout!.mask : undefined }, photo!.file, fileName)
}
$('next-up').onclick = () => { form.querySelector<HTMLInputElement>('[name=task][value=up]')!.checked = true; refresh(); go.focus({ preventScroll: true }) }

const notes = ['max-note', 'art-note', 'cut-note'].map(id => [id, $(id).textContent!] as const)
const updateSaved = async () => {
  if (await isSaved(['/models/max.0.bin', '/models/max.1.bin'])) $('max-note').textContent = 'Saved on this device.'
  if (await isSaved(['/models/art.0.bin'])) $('art-note').textContent = 'Saved on this device.'
  if (await isSaved(['/models/cut.0.bin', '/models/cut.1.bin'])) $('cut-note').textContent = 'The software is saved on this device.'
}

setUpOffline(() => { for (const [id, t] of notes) $(id).textContent = t; updateSaved() })
updateSaved()
if (typeof DecompressionStream === 'undefined' || typeof WebAssembly === 'undefined') {
  $('intro-error').textContent = 'This browser is too old for these tools. Update it, or use a recent Chrome, Edge, Firefox or Safari.'; show('intro-error', true)
}
show('cut-phone', matchMedia('(pointer: coarse)').matches)
if (import.meta.env.PROD && 'serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js'))
