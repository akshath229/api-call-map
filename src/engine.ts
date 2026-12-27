// Everything that single photos, batches and the comparison share: opening files, talking to the
// background worker, and turning results into files.
import { decode } from './decode'
import { SIDE } from './cutout'
import type { FromWorker, ModelName, Scale, ToWorker } from './types'

// Largest finished photo, in pixels. Phones, iPhones above all, refuse bigger canvases.
export const iPhone = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export const LIMIT = iPhone ? 16.7e6 : matchMedia('(pointer: coarse)').matches ? 32e6 : 64e6
/** Phones and tablets have less memory, so their work is cut into smaller pieces. */
export const phone = iPhone || /Android|Mobile/.test(navigator.userAgent) || ((navigator as any).deviceMemory ?? 8) <= 3
export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
export const show = (id: string, on: boolean) => { $(id).hidden = !on }
export const dims = (w: number, h: number) => `${w} × ${h}`

/* Files in */
export class Unreadable extends Error {}
export class TooBig extends Error { constructor(public w: number, public h: number) { super() } }
export type Opened = { canvas: HTMLCanvasElement; own: HTMLCanvasElement | null }

/** Draws a file on `canvas`. `own` is the file's transparency, if it has any. */
export async function openFile(file: Blob, canvas = document.createElement('canvas')): Promise<Opened> {
  let bmp: ImageBitmap
  try { bmp = await decode(file) } catch { throw new Unreadable() }
  const { width: w, height: h } = bmp
  if (w * h > LIMIT) { bmp.close(); throw new TooBig(w, h) }
  canvas.width = w; canvas.height = h
  const g = canvas.getContext('2d', { willReadFrequently: true })!
  g.drawImage(bmp, 0, 0); bmp.close()
  const own = /png|webp|avif|gif/.test(file.type) ? transparency(g) : null
  g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h)
  g.globalCompositeOperation = 'source-over'
  return { canvas, own }
}

/** The picture's transparency as a mask, or null if it is solid. */
function transparency(g: CanvasRenderingContext2D) {
  const { width: w, height: h } = g.canvas, px = g.getImageData(0, 0, w, h).data
  let solid = true
  for (let i = 3; i < px.length; i += 4) if (px[i] < 250) { solid = false; break }
  return solid ? null : copy(g.canvas)
}
export function copy(from: HTMLCanvasElement) {
  const c = document.createElement('canvas'); c.width = from.width; c.height = from.height
  c.getContext('2d', { willReadFrequently: true })!.drawImage(from, 0, 0)
  return c
}

/* The worker */
let worker: Worker | null = null, lastId = 0
export const newId = () => ++lastId
export const engine = {
  /** Gets messages that belong to the single photo on the page. */
  message: (_: FromWorker) => {},
  /** The worker could not start at all. */
  broken: () => {},
  gpu: null as boolean | null,
}
export function send(m: ToWorker, t: Transferable[] = []) {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = e => receive(e.data)
    worker.onerror = () => { endWorker(); if (job) settle(new Error('worker')); else engine.broken() }
  }
  worker.postMessage(m, t)
}
export function endWorker() { worker?.terminate(); worker = null }

/* Jobs that return a promise, one at a time */
export class Stopped extends Error {}
export class Offline extends Error {}
export type Progress = (share: number | null, text: string) => void
let job: { id: number; on: (m: FromWorker) => void; reject: (e: Error) => void } | null = null
const settle = (e: Error) => { const j = job; job = null; j?.reject(e) }

function receive(m: FromWorker) {
  if (m.type === 'backend') engine.gpu = m.backend === 'gpu'
  if (!job || m.type === 'backend') return engine.message(m)
  if ('id' in m && m.id !== job.id) return
  // After an error the worker may be short of memory, so the next job gets a fresh one
  if (m.type === 'error') { endWorker(); return settle(m.offline ? new Offline() : new Error('failed')) }
  job.on(m)
}
/** Stops the current job. Its promise is rejected with `Stopped`. */
export function stopJob() { if (job) { endWorker(); settle(new Stopped()) } }

function ask<T>(message: (id: number) => [ToWorker, Transferable[]], progress: Progress, on: (m: FromWorker, done: (v: T) => void) => void) {
  return new Promise<T>((resolve, reject) => {
    const id = newId()
    job = { id, reject, on: m => {
      if (m.type === 'download') progress(m.loaded / m.total, `Loading software, ${mb(m.loaded)} of ${mb(m.total)} MB`)
      else if (m.type === 'preparing') progress(null, 'Preparing')
      else on(m, v => { job = null; resolve(v) })
    } }
    send(...message(id))
  })
}
const mb = (n: number) => (n / 1e6).toFixed(n < 1e7 ? 1 : 0)
const pixelsOf = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data.buffer as ArrayBuffer

export function upscale(source: HTMLCanvasElement, model: ModelName, scale: Scale, grain: number, progress: Progress = () => {}) {
  const { width, height } = source, out = document.createElement('canvas')
  out.width = width * scale; out.height = height * scale
  const g = out.getContext('2d')!
  return ask<HTMLCanvasElement>(id => {
    const pixels = pixelsOf(source)
    return [{ type: 'run', job: { id, pixels, width, height, model, scale, grain, phone } }, [pixels]]
  }, progress, (m, done) => {
    if (m.type === 'tile') {
      g.putImageData(new ImageData(new Uint8ClampedArray(m.pixels), m.w, m.h), m.x, m.y)
      progress(m.done / m.total, '')
    }
    if (m.type === 'done') done(out)
  })
}

/** What the worker needs to cut out a subject, or to tidy transparency that came with the file. */
export function cutInput(source: HTMLCanvasElement, own: HTMLCanvasElement | null) {
  const c = document.createElement('canvas'); c.width = c.height = SIDE
  const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'
  const shrink = (from: HTMLCanvasElement) => { g.clearRect(0, 0, SIDE, SIDE); g.drawImage(from, 0, 0, SIDE, SIDE); return g.getImageData(0, 0, SIDE, SIDE).data }
  const small = shrink(source).buffer as ArrayBuffer
  let alpha: ArrayBufferLike | undefined
  if (own) { const d = shrink(own); alpha = Float32Array.from({ length: SIDE * SIDE }, (_, k) => d[k * 4 + 3] / 255).buffer }
  return { pixels: pixelsOf(source), small, alpha, width: source.width, height: source.height }
}
export type Cut = { mask: HTMLCanvasElement; clean: HTMLCanvasElement }
export function cutResult(m: Extract<FromWorker, { type: 'cutout' }>, w: number, h: number, own: HTMLCanvasElement | null): Cut {
  const canvas = (d: ImageData) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h
    c.getContext('2d', { willReadFrequently: true })!.putImageData(d, 0, 0)
    return c
  }
  const clean = canvas(new ImageData(new Uint8ClampedArray(m.pixels), w, h))
  if (own) return { clean, mask: own }
  const a = new Uint8Array(m.alpha), d = new ImageData(w, h)
  for (let i = 0; i < a.length; i++) d.data[i * 4 + 3] = a[i]
  return { clean, mask: canvas(d) }
}
export function cutOut(source: HTMLCanvasElement, own: HTMLCanvasElement | null, progress: Progress = () => {}) {
  progress(null, 'Finding the subject')
  return ask<Cut>(id => {
    const input = cutInput(source, own)
    return [{ type: 'cut', job: { id, ...input } }, [input.pixels, input.small]]
  }, (share, text) => progress(share, text === 'Preparing' ? 'Finding the subject' : text), (m, done) => {
    if (m.type === 'cutout') done(cutResult(m, source.width, source.height, own))
  })
}

/* Files out */
export const extension = (type: string) => type === 'image/jpeg' ? 'jpg' : type.split('/')[1]
/** Drops characters that Windows, macOS or phones refuse, and an ending the person may have typed. */
export const safeName = (s: string) =>
  s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\.(jpe?g|png|webp|zip)$/i, '').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '')

export async function save(blob: Blob, name: string) {
  if (iPhone) {
    // The share sheet is the only way to save straight to Photos on iPhone
    const file = new File([blob], name, { type: blob.type })
    if (navigator.canShare?.({ files: [file] })) {
      try { return await navigator.share({ files: [file] }) }
      catch (e) { if ((e as Error).name === 'AbortError') return }
    }
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob); link.download = name; link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}
