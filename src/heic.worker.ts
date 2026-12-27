// Opens HEIC photos with libheif, for browsers that can't do it themselves.
import { getFile, gunzip } from './files'
declare const __HEIF_VERSION__: string
let lib: Promise<any> | null = null
const load = () => lib ??= (async () => {
  const wasm = await gunzip(await getFile(`/ort/heif-${__HEIF_VERSION__}.bin`))
  const { default: make } = await import(/* @vite-ignore */ new URL('/ort/libheif.mjs', self.location.origin).href)
  const m = make({ wasmBinary: wasm })
  return m.ready ? await m.ready : m
})().catch(e => { lib = null; throw e })

self.onmessage = async (e: MessageEvent<{ id: number; data: ArrayBuffer }>) => {
  const { id, data } = e.data, post = (m: object, t: Transferable[] = []) => (self as unknown as Worker).postMessage(m, t)
  try {
    const heif = await load(), all = new heif.HeifDecoder().decode(new Uint8Array(data))
    const image = all.find((i: any) => i.is_primary?.()) ?? all[0]
    const width = image.get_width(), height = image.get_height()
    const out = await new Promise<{ data: Uint8ClampedArray }>((ok, no) =>
      image.display({ data: new Uint8ClampedArray(width * height * 4), width, height }, (d: any) => d ? ok(d) : no(new Error('heic'))))
    for (const i of all) i.free?.()
    post({ id, width, height, pixels: out.data.buffer }, [out.data.buffer])
  } catch (err) { console.error(err); post({ id }) }
}
