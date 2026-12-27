// Shows a small area of the photo done with each quality setting, side by side.
import { $, Offline, Stopped, engine, stopJob, upscale } from './engine'
import type { ModelName } from './types'

const box = $<HTMLDialogElement>('compare'), map = $<HTMLCanvasElement>('compare-map'), frame = $('compare-frame'), start = $<HTMLButtonElement>('compare-go')
const models: ModelName[] = ['fast', 'art', 'max'] // quickest first
let photo: HTMLCanvasElement, grain = 1, use: (m: ModelName) => void, busy = false
let side = 96, x = 0, y = 0 // the chosen square, in photo pixels
const out = (m: string) => box.querySelector<HTMLCanvasElement>(`[data-out=${m}] canvas`)!
const note = (m: string, t: string) => { box.querySelector(`[data-out=${m}] p`)!.textContent = t }

function area() {
  const w = Math.min(side, photo.width), h = Math.min(side, photo.height)
  x = Math.round(Math.min(photo.width - w, Math.max(0, x))); y = Math.round(Math.min(photo.height - h, Math.max(0, y)))
  return { w, h }
}
function draw() {
  const { w, h } = area(), k = 100 / photo.width, v = 100 / photo.height
  frame.style.cssText = `left:${x * k}%;top:${y * v}%;width:${w * k}%;height:${h * v}%`
  const c = out('original'); c.width = w * 4; c.height = h * 4
  const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(photo, x, y, w, h, 0, 0, w * 4, h * 4)
}
function clear() { for (const m of models) { const c = out(m); c.width = c.height = 1; note(m, '') } }
function moveTo(nx: number, ny: number) { if (busy) return; x = nx; y = ny; draw(); clear(); start.hidden = false }

const point = (e: PointerEvent) => {
  const r = map.getBoundingClientRect(), { w, h } = area()
  moveTo((e.clientX - r.left) / r.width * photo.width - w / 2, (e.clientY - r.top) / r.height * photo.height - h / 2)
}
const picker = map.parentElement!
picker.addEventListener('pointerdown', e => { picker.setPointerCapture(e.pointerId); point(e) })
picker.addEventListener('pointermove', e => { if (picker.hasPointerCapture(e.pointerId)) point(e) })
picker.addEventListener('keydown', e => {
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
  if (d) { e.preventDefault(); moveTo(x + d[0] * side / 3, y + d[1] * side / 3) }
})

start.onclick = async () => {
  const { w, h } = area(), piece = document.createElement('canvas'); piece.width = w; piece.height = h
  piece.getContext('2d', { willReadFrequently: true })!.drawImage(photo, x, y, w, h, 0, 0, w, h)
  busy = true; start.hidden = true; picker.classList.add('busy')
  for (const m of models) note(m, 'Waiting')
  for (const m of models) {
    note(m, 'Working')
    try {
      const r = await upscale(piece, m, 4, grain, (_, t) => { if (t) note(m, t) }), c = out(m)
      c.width = r.width; c.height = r.height; c.getContext('2d')!.drawImage(r, 0, 0); note(m, '')
    } catch (e) {
      if (e instanceof Stopped) return
      note(m, e instanceof Offline ? 'Needs the internet the first time' : 'Couldn’t be done on this device')
    }
  }
  busy = false; picker.classList.remove('busy')
}
box.querySelectorAll<HTMLButtonElement>('[data-use]').forEach(b => b.onclick = () => { use(b.dataset.use as ModelName); box.close() })
$('compare-close').onclick = () => box.close()
box.addEventListener('click', e => { if (e.target === box) box.close() })
box.addEventListener('close', () => { if (busy) stopJob(); busy = false; picker.classList.remove('busy') })

export function openCompare(source: HTMLCanvasElement, g: number, choose: (m: ModelName) => void) {
  photo = source; grain = g; use = choose; side = engine.gpu ? 160 : 96
  const k = Math.min(1, 640 / Math.max(photo.width, photo.height))
  map.width = Math.max(1, photo.width * k); map.height = Math.max(1, photo.height * k)
  const c = map.getContext('2d')!; c.imageSmoothingQuality = 'high'; c.drawImage(photo, 0, 0, map.width, map.height)
  x = (photo.width - side) / 2; y = (photo.height - side) / 2
  clear(); start.hidden = false; box.showModal(); draw()
}
