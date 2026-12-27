// The export window for one photo: a live preview, the settings, and the real file size.
import { $, save, show } from './engine'
import { draw, encode, frame, fullSize, subjectBox, type Layers } from './export'
import { readExif } from './metadata'
import { options } from './options'

const box = $<HTMLDialogElement>('studio'), preview = $<HTMLCanvasElement>('studio-preview'), view = $('studio-view'), info = $('studio-info')
const wide = $<HTMLInputElement>('wide'), tall = $<HTMLInputElement>('tall'), download = $<HTMLButtonElement>('download'), keep = $<HTMLInputElement>('keep-exif')
let full: Layers, small: Layers, exif: Uint8Array | null = null, dx = .5, dy = .5
/** Chosen width, or 0 for full size. */
let width = 0, timer = 0, turn = 0, making: ReturnType<typeof encode> | null = null, naming: (type: string) => string

const largest = () => fullSize(frame(full, options.look(dx, dy)))
function size() {
  const m = largest(), w = width ? Math.min(width, m.w) : m.w
  return { w, h: Math.max(1, Math.round(w * m.h / m.w)), m }
}
function paint() {
  const { w, h } = size(), k = Math.min(1, 900 / Math.max(w, h))
  draw(small, options.look(dx, dy), Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)), preview)
  view.classList.toggle('checks', !!full.mask && !options.fill())
  view.classList.toggle('movable', options.look().ratio > 0)
}
const weight = (n: number) => n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(1)} MB`
function make() {
  const { w, h } = size(), mine = ++turn
  making = encode(draw(full, options.look(dx, dy), w, h), options.type(), options.quality(), keep.checked ? exif : null, options.most())
  making.then(b => { if (mine === turn) info.textContent = b ? `${b.w} × ${b.h} pixels, ${weight(b.blob.size)}${b.w < w ? '. Made smaller to fit the limit' : ''}` : `${w} × ${h} pixels. This size could not be saved, so try a smaller one.` })
  return making
}
function update() {
  if (!box.open) return
  const { w, h, m } = size()
  if (document.activeElement !== wide) wide.value = String(w)
  if (document.activeElement !== tall) tall.value = String(h)
  wide.max = String(m.w); tall.max = String(m.h)
  show('full-size', w < m.w); $('full-size').textContent = `Back to full size, ${m.w} × ${m.h}`
  const { ratio } = options.look()
  show('shape-hint', ratio > 0); $('shape-hint').textContent = full.mask ? 'The subject is centred with a little space around it. Drag the picture to move it.' : 'Drag the picture to choose what stays in.'
  paint()
  // Making the real file takes a moment, so wait until the settings stop changing
  making = null; turn++; clearTimeout(timer)
  info.textContent = `${w} × ${h} pixels, working out the file size`
  timer = setTimeout(make, 350)
}
for (const el of [wide, tall]) {
  el.addEventListener('input', () => {
    const m = largest(), n = Math.round(Number(el.value) || 0)
    width = n > 0 ? Math.min(m.w, Math.max(1, Math.round(el === wide ? n : n * m.w / m.h))) : 0
    if (width === m.w) width = 0
  })
  el.addEventListener('blur', update)
  el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); el.blur() } })
}
$('full-size').onclick = () => { width = 0; update() }

/* Moving the crop */
let from: { x: number; y: number; dx: number; dy: number } | null = null
function move(px: number, py: number, sx: number, sy: number) {
  const look = options.look(sx, sy), f = frame(full, look), clamp = (n: number) => Math.min(1, Math.max(0, n))
  if (full.box) { dx = clamp(sx + px); dy = clamp(sy + py) }
  else {
    const rx = full.base.width - f.w, ry = full.base.height - f.h
    if (rx > 1) dx = clamp(sx - px * f.w / rx)
    if (ry > 1) dy = clamp(sy - py * f.h / ry)
  }
}
view.addEventListener('pointerdown', e => { if (options.look().ratio) { from = { x: e.clientX, y: e.clientY, dx, dy }; view.setPointerCapture(e.pointerId) } })
view.addEventListener('pointermove', e => {
  if (!from) return
  const r = preview.getBoundingClientRect(); move((e.clientX - from.x) / r.width, (e.clientY - from.y) / r.height, from.dx, from.dy); paint()
})
for (const t of ['pointerup', 'pointercancel']) view.addEventListener(t, () => { if (from) { from = null; update() } })
view.addEventListener('keydown', e => {
  const d = { ArrowLeft: [-.03, 0], ArrowRight: [.03, 0], ArrowUp: [0, -.03], ArrowDown: [0, .03] }[e.key]
  if (d && options.look().ratio) { e.preventDefault(); move(d[0], d[1], dx, dy); update() }
})

export const studio = {
  isOpen: () => box.open,
  open(layers: Layers, file: File, name: (type: string) => string) {
    full = { ...layers, box: layers.mask && subjectBox(layers.mask) }; naming = name; dx = dy = .5; width = 0; exif = null
    const shrink = (c: HTMLCanvasElement) => {
      const k = Math.min(1, 1400 / Math.max(c.width, c.height)); if (k === 1) return c
      const s = document.createElement('canvas'); s.width = Math.round(c.width * k); s.height = Math.round(c.height * k)
      const g = s.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, s.width, s.height); return s
    }
    small = { base: shrink(full.base), mask: full.mask && shrink(full.mask), texture: full.texture, box: full.box }
    show('keep-row-exif', false)
    readExif(file).then(e => { exif = e; show('keep-row-exif', !!e); if (e && keep.checked) update() })
    show('studio-error', false); box.showModal(); update()
  },
  update,
  async download() {
    clearTimeout(timer)
    const label = download.textContent; download.disabled = true
    if (!making) download.textContent = 'Preparing the file'
    const made = await (making ?? make())
    download.disabled = false; download.textContent = label
    show('studio-error', !made)
    if (made) await save(made.blob, naming(made.blob.type))
  },
}
box.addEventListener('input', () => queueMicrotask(update))
$('studio-close').onclick = () => box.close()
box.addEventListener('click', e => { if (e.target === box) box.close() })
box.addEventListener('close', () => { clearTimeout(timer); turn++; making = null })
