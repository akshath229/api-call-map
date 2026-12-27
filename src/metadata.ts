// Camera details (EXIF): reads them from the original file and puts them in the saved one.
import { crcOf } from './zip'
const text = (d: Uint8Array, at: number, n: number) => String.fromCharCode(...d.subarray(at, at + n))
const join = (...p: Uint8Array[]) => { const r = new Uint8Array(p.reduce((n, a) => n + a.length, 0)); let at = 0; for (const a of p) { r.set(a, at); at += a.length } return r }
const ascii = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0))
const u32 = (n: number, little = false) => { const v = new DataView(new ArrayBuffer(4)); v.setUint32(0, n, little); return new Uint8Array(v.buffer) }

/** The raw EXIF block of a JPEG, PNG or WebP, or null. */
export async function readExif(file: Blob): Promise<Uint8Array | null> {
  const d = new Uint8Array(await file.arrayBuffer()), v = new DataView(d.buffer)
  try {
    if (v.getUint16(0) === 0xffd8) {
      for (let at = 2; at < d.length && d[at] === 0xff && d[at + 1] !== 0xda; at += 2 + v.getUint16(at + 2))
        if (d[at + 1] === 0xe1 && text(d, at + 4, 4) === 'Exif') return d.slice(at + 10, at + 2 + v.getUint16(at + 2))
    } else if (text(d, 1, 3) === 'PNG') {
      for (let at = 8; at < d.length; at += 12 + v.getUint32(at)) if (text(d, at + 4, 4) === 'eXIf') return d.slice(at + 8, at + 8 + v.getUint32(at))
    } else if (text(d, 8, 4) === 'WEBP') {
      for (let at = 12, n = 0; at < d.length; at += 8 + n + (n & 1)) {
        n = v.getUint32(at + 4, true)
        if (text(d, at, 4) === 'EXIF') { const e = d.slice(at + 8, at + 8 + n); return text(e, 0, 4) === 'Exif' ? e.slice(6) : e }
      }
    }
  } catch { /* a damaged file has nothing to keep */ }
  return null
}

/** Makes the details true for the new picture, and blanks the small copy of the original inside them. */
function update(exif: Uint8Array, w: number, h: number) {
  const d = exif.slice(), v = new DataView(d.buffer), little = text(d, 0, 2) === 'II'
  const u16 = (o: number) => v.getUint16(o, little), long = (o: number) => v.getUint32(o, little)
  const set = (o: number, n: number) => { v.setUint16(o + 2, 4, little); v.setUint32(o + 4, 1, little); v.setUint32(o + 8, n, little) }
  const walk = (at: number, on: (tag: number, o: number) => void) => { const n = u16(at); for (let i = 0; i < n; i++) on(u16(at + 2 + i * 12), at + 2 + i * 12); return at + 2 + n * 12 }
  if (u16(2) !== 42) throw new Error('exif')
  let camera = 0
  const next = walk(long(4), (tag, o) => {
    if (tag === 0x112) v.setUint16(o + 8, 1, little) // already turned the right way up
    if (tag === 0x100) set(o, w)
    if (tag === 0x101) set(o, h)
    if (tag === 0x8769) camera = long(o + 8)
  })
  if (camera) walk(camera, (tag, o) => {
    if (tag === 0xa001) v.setUint16(o + 8, 1, little) // saved as sRGB
    if (tag === 0xa002) set(o, w)
    if (tag === 0xa003) set(o, h)
    if (tag === 0x927c && long(o + 4) > 4) d.fill(0, long(o + 8), long(o + 8) + long(o + 4)) // maker notes can hold another small copy
  })
  const thumb = long(next)
  if (thumb) {
    let at = 0, size = 0
    walk(thumb, (tag, o) => { if (tag === 0x201) at = long(o + 8); if (tag === 0x202) size = long(o + 8) })
    if (at) d.fill(0, at, at + size)
    v.setUint32(next, 0, little)
  }
  return d
}

export async function addExif(blob: Blob, exif: Uint8Array, w: number, h: number): Promise<Blob> {
  try {
    const e = update(exif, w, h), d = new Uint8Array(await blob.arrayBuffer()), v = new DataView(d.buffer)
    const done = (...p: Uint8Array[]) => new Blob([join(...p) as BlobPart], { type: blob.type })
    if (blob.type === 'image/jpeg' && e.length < 65500) {
      const at = d[3] === 0xe0 ? 4 + v.getUint16(4) : 2, n = e.length + 8
      return done(d.subarray(0, at), new Uint8Array([0xff, 0xe1, n >> 8, n & 255]), ascii('Exif\0\0'), e, d.subarray(at))
    }
    if (blob.type === 'image/png') {
      const body = join(ascii('eXIf'), e)
      return done(d.subarray(0, 33), u32(e.length), body, u32(crcOf(body)), d.subarray(33))
    }
    if (blob.type === 'image/webp') {
      const chunk = join(ascii('EXIF'), u32(e.length, true), e, new Uint8Array(e.length & 1))
      let rest = d.slice(12)
      if (text(rest, 0, 4) === 'VP8X') rest[8] |= 8
      else {
        const alpha = text(rest, 0, 4) === 'VP8L' ? 16 : 0
        rest = join(ascii('VP8X'), u32(10, true), new Uint8Array([8 | alpha, 0, 0, 0]), u32(w - 1, true).subarray(0, 3), u32(h - 1, true).subarray(0, 3), rest)
      }
      return done(ascii('RIFF'), u32(4 + rest.length + chunk.length, true), ascii('WEBP'), rest, chunk)
    }
  } catch { /* unreadable details are left out */ }
  return blob
}
