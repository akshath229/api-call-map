// The comparison view: two layers of the same photo, a movable line, fit or 100% zoom.
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const view = $('view'), photo = $('photo'), after = $('after'), split = $('split'), zoom = $('zoom'), modes = $('modes')

let mode: 'both' | 'before' | 'after' = 'both'
let w = 1, h = 1, scale = 1, x = 0, y = 0
let at = 0.5 // position of the line, as a share of the visible photo
/** Zoom chosen by the person, or 0 to fit. `full` is true whenever it isn't fitted. */
let level = 0, full = false, comparing = false, cover = false

function layout() {
  const vw = view.clientWidth, vh = view.clientHeight
  if (!vw || !vh) return
  const fit = (cover ? Math.max : Math.min)(vw / w, vh / h)
  scale = level || fit
  const pw = w * scale, ph = h * scale
  x = pw <= vw || !full ? (vw - pw) / 2 : Math.min(0, Math.max(vw - pw, x))
  y = ph <= vh || !full ? (vh - ph) / 2 : Math.min(0, Math.max(vh - ph, y))
  photo.style.width = pw + 'px'; photo.style.height = ph + 'px'
  photo.style.transform = `translate(${x}px, ${y}px)`
  const left = Math.max(0, x), right = Math.min(vw, x + pw), line = left + (right - left) * at
  split.style.left = line + 'px'
  split.style.top = Math.max(0, y) + 'px'; split.style.bottom = Math.max(0, vh - y - ph) + 'px'
  after.style.clipPath = mode === 'before' && comparing ? 'inset(0 0 0 100%)' : comparing && mode === 'both' ? `inset(0 0 0 ${line - x}px)` : 'none'
  photo.style.setProperty('--line-at', !comparing || mode === 'before' ? '100%' : mode === 'after' ? '0%' : line - x + 1 + 'px')
  split.hidden = !comparing || mode !== 'both'
  modes.classList.toggle('off', !comparing)
  split.setAttribute('aria-valuenow', String(Math.round(at * 100)))
}

function moveLine(clientX: number) {
  const r = view.getBoundingClientRect(), pw = w * scale
  const left = Math.max(0, x), right = Math.min(r.width, x + pw)
  at = Math.min(1, Math.max(0, (clientX - r.left - left) / (right - left)))
  layout()
}

const one = () => 1 / devicePixelRatio
const fitted = () => Math.min(view.clientWidth / w, view.clientHeight / h)
/** Zooms to `to` screen pixels per photo pixel, keeping the point under (cx, cy) still. 0 fits the photo. */
function setZoom(to: number, cx = view.clientWidth / 2, cy = view.clientHeight / 2) {
  const px = (cx - x) / scale, py = (cy - y) / scale, fit = fitted()
  if (to) to = Math.min(8 * one(), to)
  if (to && to <= fit && to !== one()) to = 0
  level = to; full = to > 0
  const s = to || fit
  x = cx - px * s; y = cy - py * s
  view.classList.toggle('full', full)
  for (const [name, on] of [['fit', !full], ['full', to === one()]] as const) zoom.querySelector(`[data-zoom=${name}]`)!.setAttribute('aria-pressed', String(on))
  layout()
}

zoom.addEventListener('click', e => {
  const z = (e.target as HTMLElement).dataset.zoom
  if (z) setZoom({ fit: 0, full: one(), in: scale * 1.5, out: scale / 1.5 }[z]!)
})
// Pinching on a trackpad arrives as a wheel event with Ctrl held
view.addEventListener('wheel', e => {
  if (cover || !(e.ctrlKey || e.metaKey)) return
  e.preventDefault()
  const r = view.getBoundingClientRect(); setZoom(scale * Math.exp(-Math.max(-40, Math.min(40, e.deltaY)) * .012), e.clientX - r.left, e.clientY - r.top)
}, { passive: false })
/* Two fingers */
const fingers = new Map<number, [number, number]>()
let pinch: { apart: number; scale: number } | null = null
const between = () => { const [a, b] = [...fingers.values()], r = view.getBoundingClientRect(); return { apart: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2 - r.left, y: (a[1] + b[1]) / 2 - r.top } }

function setMode(m: typeof mode) {
  mode = m
  for (const b of modes.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.mode === m))
  layout()
}
modes.addEventListener('click', e => { const m = (e.target as HTMLElement).dataset.mode; if (m) setMode(m as typeof mode) })
view.addEventListener('dblclick', e => {
  if (cover || viewer.onPaint) return
  const r = view.getBoundingClientRect(); setZoom(full ? 0 : one(), e.clientX - r.left, e.clientY - r.top)
})
let drag: { line: boolean; px: number; py: number } | null = null
type Phase = 'start' | 'move' | 'end' | 'hover' | 'leave'
/** Sends a pointer event to the brush, in photo pixels. */
function brush(phase: Phase, e: PointerEvent) {
  const r = view.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top
  viewer.onPaint!(phase, (sx - x) / scale, (sy - y) / scale, 1 / scale, sx, sy)
}
let painting = false
view.addEventListener('pointerleave', e => { if (viewer.onPaint && !painting) brush('leave', e) })
view.addEventListener('pointerdown', e => {
  if (e.button) return
  if (e.pointerType === 'touch' && !cover && !viewer.onPaint) {
    fingers.set(e.pointerId, [e.clientX, e.clientY])
    if (fingers.size === 2) { drag = null; pinch = { apart: between().apart, scale }; view.setPointerCapture(e.pointerId); return }
  }
  if (viewer.onPaint) { painting = true; view.setPointerCapture(e.pointerId); brush('start', e); return }
  const onLine = split.contains(e.target as Node)
  if (!full && (!comparing || mode !== 'both')) return
  drag = { line: onLine || !full, px: e.clientX - x, py: e.clientY - y }
  view.setPointerCapture(e.pointerId)
  view.classList.toggle('drag', !drag.line)
  if (drag.line && !onLine && e.pointerType === 'mouse') moveLine(e.clientX)
})
view.addEventListener('pointermove', e => {
  if (viewer.onPaint) return brush(painting ? 'move' : 'hover', e)
  if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY])
  if (pinch && fingers.size === 2) { const b = between(); return setZoom(pinch.scale * b.apart / pinch.apart, b.x, b.y) }
  if (!drag) return
  if (drag.line) moveLine(e.clientX)
  else { x = e.clientX - drag.px; y = e.clientY - drag.py; layout() }
})
for (const t of ['pointerup', 'pointercancel']) view.addEventListener(t, e => {
  if (painting && viewer.onPaint) brush('end', e as PointerEvent)
  fingers.delete((e as PointerEvent).pointerId); pinch = null
  painting = false; drag = null; view.classList.remove('drag') })
split.addEventListener('keydown', e => {
  const step = { ArrowLeft: -.05, ArrowDown: -.05, ArrowRight: .05, ArrowUp: .05, Home: -1, End: 1 }[e.key]
  if (!step) return
  e.preventDefault(); at = Math.min(1, Math.max(0, at + step)); layout()
})
new ResizeObserver(layout).observe(view)

export const viewer = {
  /** While set, dragging paints instead of moving the line. */
  onPaint: null as null | ((phase: Phase, x: number, y: number, perPixel: number, sx: number, sy: number) => void),
  /** Fill the whole area, cropping the sides. Used for the sample. */
  cover(on: boolean) { cover = on; layout() },
  /** Size of the finished photo in pixels. */
  size(nw: number, nh: number) { w = nw; h = nh; layout() },
  reset() { setZoom(0); at = .5; setMode('both') },
  compare(on: boolean) { comparing = on; layout() },
}
