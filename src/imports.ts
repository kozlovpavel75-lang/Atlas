import { Inflate, strFromU8 } from 'fflate'
import { tabularPoints } from './geometry'
import { createLayer, createMetadata, makeGeoFeature, makeNode, position, uid } from './model'
import type { Asset, Edge, Flow, GeoFeature, Geometry, Position } from './model'
import type { FeatureCollection } from 'geojson'

const MAX_TEXT = 8 * 1024 * 1024

export async function readText(file: File, max = MAX_TEXT) {
  if (file.size > max) throw new Error('Файл перевищує допустимий розмір')
  return file.text()
}
export async function imageAsset(file: File) {
  if (file.size > 12 * 1024 * 1024) throw new Error('Зображення перевищує 12 МБ')
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const ascii = new TextDecoder().decode(header)
  const mime = header[0] === 137 && ascii.slice(1, 4) === 'PNG' ? 'png'
    : header[0] === 255 && header[1] === 216 && header[2] === 255 ? 'jpeg'
    : ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP' ? 'webp' : null
  if (!mime) throw new Error('Підтримуються локальні PNG, JPEG та WebP')
  const blob = file.slice(0, file.size, 'image/' + mime)
  const bitmap = await createImageBitmap(blob)
  try {
    if (bitmap.width * bitmap.height > 25_000_000) throw new Error('Зображення перевищує 25 мегапікселів')
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(new Error('Не вдалося прочитати зображення'))
      reader.readAsDataURL(blob)
    })
    const asset: Asset = { name: file.name.slice(0, 200), data }
    return { asset, ratio: bitmap.width / bitmap.height }
  } finally { bitmap.close() }
}
function xmlDocument(raw: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(raw)) throw new Error('Декларації DTD та ENTITY не підтримуються')
  const doc = new DOMParser().parseFromString(raw, 'application/xml')
  if (doc.querySelector('parsererror')) throw new Error('Помилка XML')
  return doc
}
function splitGeometry(input: unknown): Geometry[] {
  if (!input || typeof input !== 'object' || !('type' in input)) throw new Error('Відсутня геометрія')
  const shape = input as {type: string; coordinates?: unknown; geometries?: unknown[]}
  const pair = (c: unknown): Position => position.parse(Array.isArray(c) ? c.slice(0, 2) : c)
  const path = (coords: unknown, min: number) => {
    if (!Array.isArray(coords) || coords.length < min || coords.length > 12000) throw new Error('Невалідна геометрія')
    return coords.map(pair)
  }
  const polygon = (rings: unknown) => {
    if (!Array.isArray(rings) || !rings.length || rings.length > 64) throw new Error('Невалідний полігон')
    return rings.map(ring => {
      const points = path(ring, 4)
      const [x, y] = points.at(-1)!
      if (x !== points[0][0] || y !== points[0][1]) throw new Error('Незамкнений полігон')
      return points
    })
  }
  switch (shape.type) {
    case 'Point': return [{ type: 'Point', coordinates: pair(shape.coordinates) }]
    case 'LineString': return [{ type: 'LineString', coordinates: path(shape.coordinates, 2) }]
    case 'Polygon': return [{ type: 'Polygon', coordinates: polygon(shape.coordinates) }]
    case 'GeometryCollection': return (shape.geometries ?? []).flatMap(splitGeometry)
    case 'MultiPoint': case 'MultiLineString': case 'MultiPolygon': {
      if (!Array.isArray(shape.coordinates)) throw new Error('Невалідний набір геометрій')
      return shape.coordinates.flatMap(coordinates => splitGeometry({ type: shape.type.slice(5), coordinates }))
    }
    default: throw new Error('Непідтримувана геометрія ' + shape.type)
  }
}
export async function importGeography(raw: string, filename: string, layerId: string) {
  const ext = filename.split('.').at(-1)?.toLowerCase()
  const add = (shape: Geometry, name: string, properties: Record<string, unknown>) => {
    const feature = makeGeoFeature(layerId, shape, name, properties)
    feature.meta.source = filename.slice(0, 200)
    return feature
  }
  if (ext === 'csv' || ext === 'txt' || ext === 'tsv') return tabularPoints(raw).map(
    row => add({ type: 'Point', coordinates: row.point }, row.label, row.properties),
  )
  let data: unknown
  if (ext === 'gpx' || ext === 'kml') {
    const doc = xmlDocument(raw)
    if (doc.documentElement.localName.toLowerCase() !== ext) throw new Error('Невалідний файл ' + ext)
    const [{ default: Reader }, { default: GeoJSON }] = await Promise.all([
      ext === 'gpx' ? import('ol/format/GPX.js') : import('ol/format/KML.js'),
      import('ol/format/GeoJSON.js'),
    ])
    const format = new Reader({ extractStyles: false, showPointNames: false })
    const features = format.readFeatures(doc)
    // Preserve supplied geometry and scalar metadata through a plain GeoJSON representation.
    data = JSON.parse(new GeoJSON().writeFeatures(features))
  } else {
    data = JSON.parse(raw)
    if (data && typeof data === 'object' && 'crs' in data) {
      throw new Error('Перепроєктуйте GeoJSON у WGS 84 (EPSG:4326) перед імпортом')
    }
  }
  if (!data || typeof data !== 'object' || !('type' in data)) throw new Error('Невалідний GeoJSON')
  const items = data.type === 'FeatureCollection' && 'features' in data ? data.features
    : data.type === 'Feature' ? [data] : [{ geometry: data }]
  if (!Array.isArray(items) || items.length > 8000) throw new Error('Невалідна або завелика колекція')
  const result: GeoFeature[] = []
  items.forEach((item, i) => {
    if (!item || typeof item !== 'object') throw new Error('Невалідний геооб’єкт')
    const props = item.properties && typeof item.properties === 'object' && !Array.isArray(item.properties) ? item.properties : {}
    const name = String(props.name ?? props.label ?? item.id ?? '')
    try { result.push(...splitGeometry(item.geometry).map(geometry => add(geometry, name, props))) }
    catch (error) { throw new Error('Геооб’єкт ' + (i + 1) + '. ' + String((error as Error).message)) }
    if (result.length > 8000) throw new Error('Ліміт — 8000 об’єктів')
  })
  if (!result.length) throw new Error('У файлі немає геооб’єктів')
  return result
}

function unpackDrawio(value: string) {
  const bytes = Uint8Array.from(atob(value.trim()), c => c.charCodeAt(0))
  const chunks: Uint8Array[] = []
  let total = 0
  const inflater = new Inflate((chunk) => {
    total += chunk.length
    if (total > MAX_TEXT) throw new Error('Розпакована схема перевищує допустимий розмір')
    chunks.push(chunk)
  })
  for (let offset = 0; offset < bytes.length; offset += 4096) {
    inflater.push(bytes.subarray(offset, offset + 4096), offset + 4096 >= bytes.length)
  }
  const output = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.length }
  return decodeURIComponent(strFromU8(output))
}
const plainText = (value: string) => value.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').slice(0, 500)
export function importDiagram(raw: string, filename: string, base: Flow): Flow[] {
  const doc = xmlDocument(raw)
  if (doc.documentElement.localName === 'graphml') {
    const graph = doc.querySelector('graph')
    if (!graph) throw new Error('У файлі GraphML немає графа')
    const layer = base.layers[0]
    const sourceIds = new Map<string, string>()
    const flowNodes = [...graph.querySelectorAll('node')].slice(0, 4000).map((element, i) => {
      const title = [...element.getElementsByTagName('*')].find(el => el.localName === 'NodeLabel')?.textContent
      const node = makeNode('rect', layer.id, 85 + i % 4 * 215, 70 + Math.floor(i / 4) * 120,
        (title ?? element.querySelector('data')?.textContent ?? element.id).trim().slice(0, 500))
      sourceIds.set(element.id, node.id)
      return node
    })
    const edges: Edge[] = [...graph.querySelectorAll('edge')].slice(0, 8000).flatMap(element => {
      const from = sourceIds.get(element.getAttribute('source') ?? '')
      const to = sourceIds.get(element.getAttribute('target') ?? '')
      return from && to && from !== to ? [{ id: uid(), from, to, layerId: layer.id,
        stroke: '#315b71', route: 'straight', arrow: true, label: '', meta: createMetadata() }] : []
    })
    if (!flowNodes.length) throw new Error('У файлі GraphML немає вузлів')
    return [{ ...base, name: filename.slice(0, 200), nodes: flowNodes, edges, height: Math.min(3000, Math.max(720, 90 + Math.ceil(flowNodes.length / 4) * 120)) }]
  }

  const pages = [...doc.querySelectorAll('mxfile > diagram')]
  const models = pages.length ? pages.map((page, i) => ({
    name: page.getAttribute('name') || filename + ' ' + (i + 1),
    root: page.querySelector('mxGraphModel') ?? xmlDocument(unpackDrawio(page.textContent ?? '')).documentElement,
  })) : [{ name: filename, root: doc.documentElement }]
  if (models.length > 40) throw new Error('Ліміт — 40 аркушів')
  return models.map(({ name, root }) => {
    if (root.localName !== 'mxGraphModel') throw new Error('Очікується файл Draw.io або GraphML')
    const cells = [...root.querySelectorAll('root mxCell')]
    const cellId = (c: Element) => c.getAttribute('id') ?? c.parentElement?.getAttribute('id') ?? ''
    const layers = new Map(cells.filter(c => c.getAttribute('parent') === '0').map(c => [
      cellId(c), createLayer((c.getAttribute('value') || base.layers[0].name).slice(0, 200)),
    ]))
    const projectLayers = layers.size ? [...layers.values()] : [createLayer(base.layers[0].name)]
    const sourceIds = new Map<string, string>()
    const value = (c: Element) => plainText(c.getAttribute('value') ?? c.parentElement?.getAttribute('label') ?? '')
    const layerFor = (c: Element) => layers.get(c.getAttribute('parent') ?? '')?.id ?? projectLayers[0].id
    const number = (raw: string | null | undefined, fallback: number, min: number, max: number) => {
      const n = raw ? Number(raw) : fallback
      return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback
    }
    const vertices = cells.filter(c => c.getAttribute('vertex') === '1')
    if (vertices.length > 4000 || projectLayers.length > 80) throw new Error('Схема перевищує допустимий розмір')
    const nodes = vertices.map(c => {
      const g = c.querySelector('mxGeometry')
      const style = c.getAttribute('style') ?? ''
      const node = makeNode(style.includes('ellipse') ? 'ellipse' : style.includes('rhombus') ? 'diamond'
        : style.includes('shape=text') || style.startsWith('text;') ? 'text'
        : style.includes('rounded=1') ? 'round' : 'rect',
      layerFor(c), number(g?.getAttribute('x'), 0, -100000, 100000), number(g?.getAttribute('y'), 0, -100000, 100000), value(c))
      node.w = number(g?.getAttribute('width'), node.w, 20, 10000)
      node.h = number(g?.getAttribute('height'), node.h, 20, 10000)
      for (const [key, source] of [['fill', 'fillColor'], ['stroke', 'strokeColor'], ['ink', 'fontColor']] as const) {
        const hex = style.match(new RegExp('(?:^|;)' + source + '=(#[a-f0-9]{6})(?:;|$)', 'i'))?.[1]
        if (hex) node[key] = hex
      }
      sourceIds.set(cellId(c), node.id)
      return node
    })
    const edges: Edge[] = cells.filter(c => c.getAttribute('edge') === '1').flatMap(c => {
      const from = sourceIds.get(c.getAttribute('source') ?? '')
      const to = sourceIds.get(c.getAttribute('target') ?? '')
      const style = c.getAttribute('style') ?? ''
      return from && to && from !== to ? [{ id: uid(), layerId: layerFor(c), from, to, label: value(c),
        route: style.includes('curved=1') ? 'curve' : style.includes('orthogonal') ? 'orthogonal' : 'straight',
        arrow: !style.includes('endArrow=none'), stroke: '#315b71', meta: createMetadata() }] : []
    })
    if (edges.length > 8000) throw new Error('Схема містить понад 8000 з’єднань')
    return { ...base, id: uid(), name: name.slice(0, 200), layers: projectLayers, nodes, edges,
      width: Math.min(4000, Math.max(base.width, Math.ceil(Math.max(0, ...nodes.map(n => n.x + n.w + 32))))),
      height: Math.min(3000, Math.max(base.height, Math.ceil(Math.max(0, ...nodes.map(n => n.y + n.h + 32))))) }
  })
}
export function geographyJson(features: GeoFeature[]) {
  const document: FeatureCollection = {
    type: 'FeatureCollection',
    features: features.map(f => ({
      type: 'Feature', id: f.id,
      properties: { ...f.properties, name: f.label, atlas: { ...f.meta, ...(f.geometry.type === 'Circle' ? { radiusM: f.geometry.radius } : {}) } },
      geometry: f.geometry.type === 'Circle' ? { type: 'Point', coordinates: f.geometry.coordinates } : f.geometry,
    })),
  }
  return JSON.stringify(document, null, 2)
}
