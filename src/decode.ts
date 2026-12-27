// Turns any supported file into a bitmap, the right way up.
let worker: Worker | null = null, last = 0
const waiting = new Map<number, (m: any) => void>()

export async function isHeic(file: Blob) {
  const head = new TextDecoder('latin1').decode(await file.slice(4, 32).arrayBuffer())
  return head.startsWith('ftyp') && /hei[cxms]|hev[cxms]|mif1|msf1/.test(head)
}
export async function decode(file: Blob): Promise<ImageBitmap> {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }) }
  catch (e) { if (!await isHeic(file)) throw e }
  if (!worker) {
    worker = new Worker(new URL('./heic.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = m => { waiting.get(m.data.id)?.(m.data); waiting.delete(m.data.id) }
    worker.onerror = () => { worker = null; for (const f of waiting.values()) f({}); waiting.clear() }
  }
  const id = ++last, data = await file.arrayBuffer()
  const m = await new Promise<any>(r => { waiting.set(id, r); worker!.postMessage({ id, data }, [data]) })
  if (!m.pixels) throw new Error('heic')
  return createImageBitmap(new ImageData(new Uint8ClampedArray(m.pixels), m.width, m.height))
}
