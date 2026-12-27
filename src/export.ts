// Puts the finished picture together: crop, cutout, shadow, background, size and file type.
import { LIMIT } from './engine'
import { addExif } from './metadata'

export type Look = {
  /** Background colour, or null for transparent. */
  fill: string | null
  /** 0 to 1. Only used behind a cutout. */
  shadow: number
  /** Width divided by height, or 0 to keep the shape. */
  ratio: number
  /** Where the crop sits. 0.5 is the middle. */
  dx: number; dy: number
}
export type Layers = { base: HTMLCanvasElement; mask?: HTMLCanvasElement; texture?: [HTMLCanvasElement, number]; box?: Box | null }
/** Where the subject is, as shares of the picture. */
type Box = { l: number; t: number; r: number; b: number }

export function subjectBox(mask: HTMLCanvasElement): Box | null {
  const k = Math.min(1, 512 / Math.max(mask.width, mask.height)), w = Math.max(1, Math.round(mask.width * k)), h = Math.max(1, Math.round(mask.height * k))
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(mask, 0, 0, w, h)
  const px = g.getImageData(0, 0, w, h).data
  let l = w, t = h, r = -1, b = -1
  for (let y = 0, i = 3; y < h; y++) for (let x = 0; x < w; x++, i += 4) if (px[i] > 24) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; b = y }
  return r < 0 ? null : { l: l / w, t: t / h, r: (r + 1) / w, b: (b + 1) / h }
}

/** The part of the picture to save, in its own pixels. Around a cutout it can reach past the edges. */
export function frame({ base: { width: W, height: H }, box }: Layers, { ratio, dx, dy }: Look) {
  if (!ratio) return { x: 0, y: 0, w: W, h: H }
  if (!box) {
    const w = Math.min(W, H * ratio), h = w / ratio
    return { x: (W - w) * dx, y: (H - h) * dy, w, h }
  }
  const bw = (box.r - box.l) * W, bh = (box.b - box.t) * H, gap = Math.max(bw, bh) * .08
  // No gap on a side where the photo itself cuts the subject off, or it would seem to float
  const cut = { l: box.l <= 0, t: box.t <= 0, r: box.r >= 1, b: box.b >= 1 }
  const w0 = bw + (cut.l ? 0 : gap) + (cut.r ? 0 : gap), h0 = bh + (cut.t ? 0 : gap) + (cut.b ? 0 : gap)
  const w = Math.max(w0, h0 * ratio), h = w / ratio
  const place = (from: number, size: number, room: number, a: boolean, b: boolean) => a === b ? from + size / 2 - room / 2 : a ? from : from + size - room
  return { x: place(box.l * W, bw, w, cut.l, cut.r) - (dx - .5) * w, y: place(box.t * H, bh, h, cut.t, cut.b) - (dy - .5) * h, w, h }
}
/** Largest sensible size: every pixel that is there, and nothing stretched. */
export function fullSize(f: { w: number; h: number }) {
  const k = Math.min(1, Math.sqrt(LIMIT / (f.w * f.h)))
  return { w: Math.max(1, Math.floor(f.w * k + .01)), h: Math.max(1, Math.floor(f.h * k + .01)) }
}

export function draw(layers: Layers, look: Look, w: number, h: number, out = document.createElement('canvas')) {
  const { base, mask, texture, box } = layers, f = frame(layers, look), kx = w / f.w, ky = h / f.h
  out.width = w; out.height = h
  const g = out.getContext('2d')!, whole = (c: CanvasRenderingContext2D, img: HTMLCanvasElement, k = 1) => c.drawImage(img, -f.x * kx * k, -f.y * ky * k, base.width * kx * k, base.height * ky * k)
  g.imageSmoothingQuality = 'high'
  whole(g, base)
  if (texture?.[1]) { g.globalAlpha = texture[1]; whole(g, texture[0]); g.globalAlpha = 1 }
  if (mask) {
    g.globalCompositeOperation = 'destination-in'; whole(g, mask)
    g.globalCompositeOperation = 'destination-over'
    if (look.shadow && box) {
      // Soft anyway, so it is made small and stretched
      const k = Math.min(1, 700 / Math.max(w, h)), size = Math.max((box.r - box.l) * base.width * kx, (box.b - box.t) * base.height * ky) * k
      const flat = document.createElement('canvas'), soft = document.createElement('canvas')
      flat.width = soft.width = Math.ceil(w * k); flat.height = soft.height = Math.ceil(h * k)
      whole(flat.getContext('2d')!, mask, k)
      const s = soft.getContext('2d')!, away = soft.width * 2
      s.shadowOffsetX = away
      for (const [strength, blur, drop] of [[.5, .02, .008], [.6, .12, .045]]) {
        s.shadowColor = `rgba(0,0,0,${strength})`; s.shadowBlur = size * blur; s.shadowOffsetY = size * drop
        s.drawImage(flat, -away, 0)
      }
      g.globalAlpha = look.shadow; g.drawImage(soft, 0, 0, w, h); g.globalAlpha = 1
    }
    if (look.fill) { g.fillStyle = look.fill; g.fillRect(0, 0, w, h) }
    g.globalCompositeOperation = 'source-over'
  }
  return out
}

const toBlob = (c: HTMLCanvasElement, type: string, quality: number) => new Promise<Blob | null>(r => c.toBlob(r, type, quality))
/** Saves the picture. With `most`, quality is lowered to fit that many bytes, then the pixel size if that isn't enough. */
export async function encode(c: HTMLCanvasElement, type: string, quality: number, exif: Uint8Array | null, most = 0) {
  if (exif && most) most -= exif.length + 100
  let blob = await toBlob(c, type, quality), low = .5
  if (most && blob && type !== 'image/png' && blob.size > most) {
    let good: Blob | null = null
    for (let tries = 0; tries < 8 && !good; tries++) {
      const least = await toBlob(c, type, Math.min(low, quality))
      if (!least) break
      if (least.size <= most) { good = least; break }
      const k = Math.max(.3, Math.min(.92, Math.sqrt(most / least.size))), s = document.createElement('canvas')
      s.width = Math.max(1, Math.round(c.width * k)); s.height = Math.max(1, Math.round(c.height * k))
      const g = s.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, s.width, s.height)
      c.width = c.height = 0; c = s
    }
    for (let i = 0, a = low, b = quality; good && i < 6; i++) {
      const q = (a + b) / 2, t = await toBlob(c, type, q)
      if (t && t.size <= most) { good = t; a = q } else b = q
    }
    blob = good
  }
  const { width, height } = c
  c.width = c.height = 0
  if (!blob) return null
  return { blob: exif ? await addExif(blob, exif, width, height) : blob, w: width, h: height }
}
