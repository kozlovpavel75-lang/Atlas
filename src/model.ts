import { z } from 'zod'

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/)
const short = z.string().max(200)
const coord = z.number().finite().min(-100000).max(100000)
const color = z.string().regex(/^#[\da-f]{6}$/i)
export const position = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])
export const IMAGE_DATA_URL_REGEX = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/
const imageData = z.string().max(16_000_100).regex(IMAGE_DATA_URL_REGEX)
const metadata = z.object({
  category: short, source: short, url: z.string().max(2048), eventDate: short, acquiredDate: short,
  confidence: z.enum(['confirmed', 'unverified', 'hypothesis']), notes: z.string().max(4000),
})
const appearance = { fill: color, stroke: color, ink: color, opacity: z.number().min(0.1).max(1) }
const label = z.string().max(500)
const layer = z.object({ id, name: short, visible: z.boolean(), locked: z.boolean(), opacity: z.number().min(0).max(1) })
const node = z.object({
  id, layerId: id, kind: z.enum(['rect', 'round', 'ellipse', 'diamond', 'text', 'image', 'line']), label,
  x: coord, y: coord, w: z.number().min(20).max(10000), h: z.number().min(20).max(10000),
  assetId: id.optional(), ...appearance, meta: metadata,
})
const edge = z.object({
  id, layerId: id, from: id, to: id, label,
  route: z.enum(['straight', 'orthogonal', 'curve']), arrow: z.boolean(), stroke: color, meta: metadata,
})
const ring = z.array(position).min(4).max(12000).refine(
  p => p[0][0] === p.at(-1)![0] && p[0][1] === p.at(-1)![1],
)
const geometry = z.discriminatedUnion('type', [
  z.object({ type: z.literal('Point'), coordinates: position }),
  z.object({ type: z.literal('LineString'), coordinates: z.array(position).min(2).max(12000) }),
  z.object({ type: z.literal('Polygon'), coordinates: z.array(ring).min(1).max(64) }),
  z.object({ type: z.literal('Circle'), coordinates: position, radius: z.number().positive().max(2_000_000) }),
])
const geoFeature = z.object({
  id, layerId: id, label, geometry, ...appearance, meta: metadata, properties: z.record(z.string(), z.unknown()),
})
const diagramStyleId = z.enum(['classic', 'dossier', 'blueprint', 'dark', 'editorial', 'monochrome'])
const sheetBase = { id, name: short, layers: z.array(layer).min(1).max(80) }
const flow = z.object({
  ...sheetBase, type: z.literal('flow'), width: z.number().int().min(400).max(4000),
  height: z.number().int().min(300).max(3000), style: diagramStyleId.optional(),
  nodes: z.array(node).max(4000), edges: z.array(edge).max(8000),
})
const bbox = z.tuple([z.number().min(-180).max(180), z.number().min(-85).max(85), z.number().min(-180).max(180), z.number().min(-85).max(85)])
  .refine(([w,s,e,n]) => w < e && s < n)
const geo = z.object({
  ...sheetBase, type: z.literal('geo'), center: position, zoom: z.number().min(1).max(20),
  features: z.array(geoFeature).max(8000),
  rasters: z.array(z.object({ id, layerId: id, assetId: id, bbox })).max(12), legend: z.boolean(),
})
const project = z.object({
  version: z.literal(1), id, title: short, sheets: z.array(z.discriminatedUnion('type', [flow, geo])).min(1).max(40),
  assets: z.record(id, z.object({ name: short, data: imageData })),
}).superRefine((data, ctx) => {
  function problem() { ctx.addIssue({ code: 'custom', message: 'Невалідні або дубльовані посилання на об’єкти проєкту' }) }
  if (new Set(data.sheets.map(s => s.id)).size !== data.sheets.length) problem()
  for (const sheet of data.sheets) {
    const layers = new Set(sheet.layers.map(l => l.id))
    if (layers.size !== sheet.layers.length) problem()
    const items = sheet.type === 'flow' ? [...sheet.nodes, ...sheet.edges] : [...sheet.features, ...sheet.rasters]
    if (new Set(items.map(i => i.id)).size !== items.length || items.some(i => !layers.has(i.layerId))) problem()
    if (sheet.type === 'flow') {
      const nodes = new Set(sheet.nodes.map(n => n.id))
      if (sheet.edges.some(e => !nodes.has(e.from) || !nodes.has(e.to) || e.from === e.to)) problem()
      if (sheet.nodes.some(n => n.kind === 'image' && (!n.assetId || !Object.hasOwn(data.assets, n.assetId)))) problem()
      if (sheet.nodes.some(n => n.assetId && !Object.hasOwn(data.assets, n.assetId))) problem()
    } else if (sheet.rasters.some(r => !Object.hasOwn(data.assets, r.assetId))) problem()
  }
})

export type Project = z.infer<typeof project>
export type Sheet = Project['sheets'][number]
export type Flow = z.infer<typeof flow>
export type Geo = z.infer<typeof geo>
export type GeoFeature = z.infer<typeof geoFeature>
export type Geometry = z.infer<typeof geometry>
export type Position = z.infer<typeof position>
export type Bounds = z.infer<typeof bbox>
export type Node = z.infer<typeof node>
export type Edge = z.infer<typeof edge>
export type Layer = z.infer<typeof layer>
export type Metadata = z.infer<typeof metadata>
export type Asset = Project['assets'][string]
export type DiagramStyleId = z.infer<typeof diagramStyleId>

export const MAX_PROJECT = 48 * 1024 * 1024
export const uid = () => crypto.randomUUID()
export const createMetadata = (): Metadata => ({
  category: '', source: '', url: '', eventDate: '', acquiredDate: '', confidence: 'confirmed', notes: '',
})
export const createLayer = (name: string): Layer => ({ id: uid(), name, visible: true, locked: false, opacity: 1 })
export function createSheet(type: Sheet['type'], name: string, layerName: string): Sheet {
  const common = { id: uid(), name, layers: [createLayer(layerName)] }
  return type === 'flow'
    ? { ...common, type, width: 1120, height: 720, style: 'classic', nodes: [], edges: [] }
    : { ...common, type, center: [30.52, 50.45], zoom: 11, features: [], rasters: [], legend: true }
}
export function createProject(title: string, sheet: Sheet): Project {
  return { version: 1, id: uid(), title, sheets: [sheet], assets: {} }
}
export function makeNode(kind: Node['kind'], layerId: string, x: number, y: number, text: string): Node {
  return {
    id: uid(), layerId, kind, x, y, label: text, w: kind === 'image' ? 240 : 172, h: kind === 'image' ? 150 : 78,
    fill: '#dbe8f0', stroke: '#315b71', ink: '#172d3f', opacity: 1, meta: createMetadata(),
  }
}
export function makeGeoFeature(layerId: string, shape: Geometry, text: string, props: Record<string, unknown> = {}): GeoFeature {
  return {
    id: uid(), layerId, label: text.slice(0, 500), geometry: shape,
    fill: '#67b7a4', stroke: '#195b60', ink: '#1d3541', opacity: 1, meta: createMetadata(), properties: props,
  }
}
export function visibleLayers(sheet: Sheet) {
  return sheet.layers.filter(l => l.visible && l.opacity > 0)
}
export function discardUnusedAssets(data: Project): Project {
  const used = new Set(data.sheets.flatMap(s => s.type === 'geo'
    ? s.rasters.map(r => r.assetId) : s.nodes.flatMap(n => n.assetId ?? [])))
  return { ...data, assets: Object.fromEntries(Object.entries(data.assets).filter(([key]) => used.has(key))) }
}
export function parseProject(raw: string): Project {
  if (new Blob([raw]).size > MAX_PROJECT) throw new Error('Файл перевищує 48 МБ')
  const result = project.safeParse(JSON.parse(raw))
  if (!result.success) throw new Error('Невалідний формат .atlas (' + (result.error.issues[0]?.path.join('.') || 'version') + ')')
  return result.data
}
export function documentText(data: Project) {
  const raw = JSON.stringify(discardUnusedAssets(data))
  parseProject(raw)
  return raw
}
