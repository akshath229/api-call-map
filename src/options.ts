// The export settings. The same controls sit in the export window for one photo and in the side panel for a batch.
import { $, extension, show } from './engine'
import type { Look } from './export'

const input = (id: string) => $<HTMLInputElement>(id), chosen = (name: string) => document.querySelector<HTMLInputElement>(`[name=${name}]:checked`)!.value
const format = $<HTMLSelectElement>('format')
export const options = {
  /** The chosen background colour, or null for transparent. */
  fill: () => ({ none: null, white: '#ffffff', color: input('color').value })[chosen('back') as 'none'],
  look: (dx = .5, dy = .5): Look => ({ fill: options.fill(), shadow: Number(input('shadow').value) / 100, ratio: Number(chosen('ratio')), dx, dy }),
  type: () => format.value,
  quality: () => Number(input('quality-of').value) / 100,
  keep: () => input('keep-exif').checked,
  /** Largest file in bytes, or 0 for no limit. */
  most: () => format.value === 'image/png' ? 0 : Math.max(0, Number(input('most').value) || 0) * 1000,
  /** Longest side for a batch, or 0 for full size. */
  side: () => Math.max(0, Math.round(Number(input('side').value) || 0)),
  place(batch: boolean) {
    $(batch ? 'batch-slot' : 'studio-side').append($('options')); $(batch ? 'save' : 'studio-side').append($('saver'))
    show('export-open', !batch); show('side-row', batch); show('dims-row', !batch)
  },
  refresh(masked: boolean) {
    show('back-row', masked); show('shadow-row', masked)
    $('shadow-out').textContent = input('shadow').value + '%'
    const jpeg = format.options[0]
    jpeg.disabled = masked && !options.fill()
    if (jpeg.disabled && format.value === jpeg.value) format.value = 'image/png'
    show('quality-row', format.value !== 'image/png'); show('most-row', format.value !== 'image/png'); $('quality-out').textContent = input('quality-of').value + '%'
  },
}
input('color').addEventListener('input', () => { document.querySelector<HTMLInputElement>('[name=back][value=color]')!.checked = true })
export const ending = () => '.' + extension(format.value)
