import type { Project } from './model'
import { filename, saveExport } from './storage'

export type PictureFormat = 'svg' | 'png' | 'pdf' | 'html'
const svgNs = 'http://www.w3.org/2000/svg'
function svgString(surface: SVGSVGElement) {
  const svg = surface.cloneNode(true) as SVGSVGElement
  svg.querySelectorAll('[data-editor]').forEach(el => el.remove())
  const [, , w, h] = (svg.getAttribute('viewBox') ?? '').split(' ').map(Number)
  svg.setAttribute('width', String(w))
  svg.setAttribute('height', String(h))
  svg.removeAttribute('class')
  return new XMLSerializer().serializeToString(svg)
}
function mapSvg(canvas: HTMLCanvasElement) {
  const svg = document.createElementNS(svgNs, 'svg')
  svg.setAttribute('width', String(canvas.width)); svg.setAttribute('height', String(canvas.height))
  svg.setAttribute('viewBox', `0 0 ${canvas.width} ${canvas.height}`)
  const img = document.createElementNS(svgNs,'image')
  img.setAttribute('width', String(canvas.width)); img.setAttribute('height', String(canvas.height))
  img.setAttribute('href', canvas.toDataURL('image/png'))
  svg.append(img)
  return new XMLSerializer().serializeToString(svg)
}
async function rasterize(svg: string, scale: number) {
  const url = URL.createObjectURL(new Blob([svg], {type:'image/svg+xml;charset=utf-8'}))
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas')
    const safeScale = Math.min(scale, Math.sqrt(28_000_000 / (img.width * img.height)))
    canvas.width = Math.round(img.width * safeScale)
    canvas.height = Math.round(img.height * safeScale)
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally { URL.revokeObjectURL(url) }
}
const png = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) => canvas.toBlob(
  blob => blob ? resolve(blob) : reject(new Error('Не вдалося створити PNG')), 'image/png'))
export async function exportPicture(format: PictureFormat, data: Project, title: string, source: SVGSVGElement | HTMLCanvasElement, scale: number) {
  const svg = () => source instanceof HTMLCanvasElement ? mapSvg(source) : svgString(source)
  let output: Blob
  if (format === 'svg') output = new Blob([svg()], { type:'image/svg+xml;charset=utf-8' })
  else if (format === 'html') {
    const titleNode = document.createElement('title')
    titleNode.textContent = title
    const body = '<!doctype html><html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'">' +
      titleNode.outerHTML + '<style>body{margin:0;background:#eaf0f1;padding:24px}svg{display:block;width:min(100%,1400px);height:auto;margin:auto}</style></head><body>' + svg() + '</body></html>'
    output = new Blob([body], { type:'text/html;charset=utf-8' })
  } else {
    const canvas = source instanceof HTMLCanvasElement ? source : await rasterize(svg(), scale)
    output = await png(canvas)
    if (format === 'pdf') {
      const { PDFDocument } = await import('pdf-lib')
      const pdf = await PDFDocument.create()
      const image = await pdf.embedPng(await output.arrayBuffer())
      const [pw, ph] = canvas.width >= canvas.height ? [841.89, 595.28] : [595.28, 841.89]
      const page = pdf.addPage([pw,ph])
      const fitted = image.scaleToFit(pw - 40, ph - 40)
      page.drawImage(image, { ...fitted, x:(pw-fitted.width)/2, y:(ph-fitted.height)/2 })
      pdf.setTitle(data.title + ' — ' + title)
      output = new Blob([new Uint8Array(await pdf.save())],{ type:'application/pdf' })
    }
  }
  return saveExport(output, filename(data.title) + ' - ' + filename(title) + '.' + format)
}
