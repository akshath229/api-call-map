// Downloads a file once and keeps it on the device.
const STORE = 'files-v2'

export class OfflineError extends Error {}

export async function getFile(url: string, onBytes: (n: number) => void = () => {}): Promise<Uint8Array<ArrayBuffer>> {
  const store = await caches.open(STORE).catch(() => null)
  const saved = await store?.match(url).catch(() => undefined)
  if (saved) {
    const data = new Uint8Array(await saved.arrayBuffer())
    onBytes(data.length)
    return data
  }
  for (let tries = 1; ; tries++) {
    let got = 0
    try {
      const data = await download(url, n => { got += n; onBytes(n) })
      // Private windows and full disks can refuse this. The photo still gets done.
      await store?.put(url, new Response(data)).catch(() => {})
      return data
    } catch (e) {
      if (!(e instanceof OfflineError) || tries === 3 || navigator.onLine === false) throw e
      onBytes(-got) // phones often drop a connection for a moment
      await new Promise(f => setTimeout(f, 1500 * tries))
    }
  }
}
async function download(url: string, onBytes: (n: number) => void) {
  let res: Response
  try { res = await fetch(url) } catch { throw new OfflineError() }
  if (!res.ok || !res.body) throw new Error(`Could not download ${url} (${res.status})`)
  const chunks: Uint8Array[] = []
  let size = 0
  const reader = res.body.getReader()
  for (;;) {
    let r
    try { r = await reader.read() } catch { throw new OfflineError() }
    if (r.done) break
    chunks.push(r.value); size += r.value.length; onBytes(r.value.length)
  }
  const data = new Uint8Array(size)
  let at = 0
  for (const c of chunks) { data.set(c, at); at += c.length }
  return data
}

export async function forget(urls: string[]) {
  const store = await caches.open(STORE); await Promise.all(urls.map(u => store.delete(u)))
}
/** Removes software from earlier versions of the site. */
export async function forgetOld(current: string[]) {
  const store = await caches.open(STORE)
  for (const r of await store.keys()) { const p = new URL(r.url).pathname; if (p.startsWith('/ort/') && !current.includes(p)) await store.delete(r) }
}
export async function isSaved(urls: string[]) {
  try {
    const store = await caches.open(STORE)
    return (await Promise.all(urls.map(u => store.match(u)))).every(Boolean)
  } catch { return false }
}

export async function gunzip(data: Uint8Array<ArrayBuffer>) {
  return new Uint8Array(await new Response(
    new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}
