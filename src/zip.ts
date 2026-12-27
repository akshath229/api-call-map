/** Writes a ZIP without compressing, since photos are compressed already. */
const table = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n })
async function crc(blob: Blob) {
  let c = -1
  const reader = blob.stream().getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return (c ^ -1) >>> 0
    for (let i = 0; i < value.length; i++) c = table[(c ^ value[i]) & 255] ^ (c >>> 8)
  }
}
export function crcOf(d: Uint8Array) { let c = -1; for (const b of d) c = table[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0 }
export const ZIP_LIMIT = 4e9 // the plain ZIP format stops just above this

export async function zip(files: { name: string; blob: Blob }[]) {
  const d = new Date(), time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1
  const date = (d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate()
  const parts: BlobPart[] = [], index: BlobPart[] = []
  let at = 0, indexSize = 0
  for (const { name, blob } of files) {
    const n = new TextEncoder().encode(name), sum = await crc(blob)
    const head = (central: boolean) => {
      const size = central ? 46 : 30, v = new DataView(new ArrayBuffer(size)), o = central ? 2 : 0
      v.setUint32(0, central ? 0x02014b50 : 0x04034b50, true)
      if (central) v.setUint16(4, 20, true)
      v.setUint16(4 + o, 20, true); v.setUint16(6 + o, 0x800, true) // names are UTF-8
      v.setUint16(10 + o, time, true); v.setUint16(12 + o, date, true)
      v.setUint32(14 + o, sum, true); v.setUint32(18 + o, blob.size, true); v.setUint32(22 + o, blob.size, true)
      v.setUint16(26 + o, n.length, true)
      if (central) v.setUint32(42, at, true)
      return v.buffer
    }
    parts.push(head(false), n, blob); index.push(head(true), n)
    at += 30 + n.length + blob.size; indexSize += 46 + n.length
  }
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true)
  end.setUint32(12, indexSize, true); end.setUint32(16, at, true)
  return new Blob([...parts, ...index, end.buffer], { type: 'application/zip' })
}
