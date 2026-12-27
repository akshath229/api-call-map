// Looks at the photo to suggest a quality setting. Drawings have flat colour, hard edges and almost nothing in between.
export type Look = { drawing: boolean; clean: boolean }
export function study(photo: HTMLCanvasElement): Look {
  const w = Math.min(768, photo.width) & ~7, h = Math.min(768, photo.height) & ~7
  if (w < 32 || h < 32) return { drawing: false, clean: false }
  const d = photo.getContext('2d', { willReadFrequently: true })!.getImageData((photo.width - w) >> 1, (photo.height - h) >> 1, w, h).data
  const g = new Float32Array(w * h)
  for (let i = 0; i < g.length; i++) g[i] = d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114
  let flat = 0, mid = 0, blocks = 0
  for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8, blocks++) {
    let s = 0, q = 0
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const v = g[(y + j) * w + x + i]; s += v; q += v * v }
    const spread = Math.sqrt(Math.max(0, q / 64 - (s / 64) ** 2))
    if (spread < 1.2) flat++; else if (spread < 8) mid++
  }
  flat /= blocks; mid /= blocks
  // How much each pixel differs from what its neighbours predict, which is mostly grain
  const rough: number[] = []
  for (let y = 1; y < h - 1; y += 2) for (let x = 1; x < w - 1; x += 2) {
    const k = y * w + x
    rough.push(Math.abs(g[k - w - 1] - 2 * g[k - w] + g[k - w + 1] - 2 * g[k - 1] + 4 * g[k] - 2 * g[k + 1] + g[k + w - 1] - 2 * g[k + w] + g[k + w + 1]))
  }
  const noise = rough.sort((a, b) => a - b)[rough.length >> 1] / 4
  return { drawing: flat > .6 && mid < .08 && flat < .99 && noise < .3, clean: noise < 1.5 }
}
