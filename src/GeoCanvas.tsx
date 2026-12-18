import { useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import OlMap from 'ol/Map.js'
import View from 'ol/View.js'
import Feature from 'ol/Feature.js'
import type OlGeometry from 'ol/geom/Geometry.js'
import Point from 'ol/geom/Point.js'
import LineString from 'ol/geom/LineString.js'
import Polygon, { circular } from 'ol/geom/Polygon.js'
import CircleGeometry from 'ol/geom/Circle.js'
import type BaseLayer from 'ol/layer/Base.js'
import VectorLayer from 'ol/layer/Vector.js'
import ImageLayer from 'ol/layer/Image.js'
import ImageStatic from 'ol/source/ImageStatic.js'
import VectorSource from 'ol/source/Vector.js'
import { Style, Fill, Stroke, Circle, Text } from 'ol/style.js'
import { fromLonLat, toLonLat, transformExtent, getPointResolution } from 'ol/proj.js'
import { ScaleLine, defaults as defaultControls } from 'ol/control.js'
import { defaults as defaultInteractions, Draw } from 'ol/interaction.js'
import { createEmpty, extend, isEmpty } from 'ol/extent.js'
import { getDistance } from 'ol/sphere.js'
import type { Coordinate } from 'ol/coordinate.js'
import { visibleLayers, type Geo, type GeoFeature, type Geometry, type Position, type Project } from './model'
import { useText } from './language'
import 'ol/ol.css'

export type GeoTool = 'pan' | Geometry['type']
export type MapHandle = { fit(): void; snapshot(multiplier: number): Promise<HTMLCanvasElement> }
const mercatorLimit = 85.05112878
const projected = ([x, y]: Position): [number, number] => {
  const [px, py] = fromLonLat([x, Math.max(-mercatorLimit, Math.min(mercatorLimit, y))])
  return [px, py]
}
function lonLat(point: Coordinate): Position {
  const [lon, lat] = toLonLat(point)
  return [Number(lon.toFixed(8)), Number(lat.toFixed(8))]
}
function geometry(shape: Geometry) {
  switch (shape.type) {
    case 'Point': return new Point(projected(shape.coordinates))
    case 'LineString': return new LineString(shape.coordinates.map(projected))
    case 'Polygon': return new Polygon(shape.coordinates.map(r => r.map(projected)))
    case 'Circle': return circular(shape.coordinates, shape.radius, 96).transform('EPSG:4326', 'EPSG:3857')
  }
}
function hexAlpha(hex: string, alpha: number) {
  const clamped = Math.max(0, Math.min(1, alpha))
  return hex + Math.round(clamped * 255).toString(16).padStart(2, '0')
}
async function decodeDataImage(dataUrl: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = dataUrl
  })
}
function featureLabelAnchor(entry: GeoFeature, toPx: (coord: [number, number]) => [number, number]): [number, number] | null {
  const shape = entry.geometry
  if (shape.type === 'Point' || shape.type === 'Circle') {
    const [x, y] = toPx(projected(shape.coordinates))
    return [x, y - 16]
  }
  if (shape.type === 'LineString') {
    const mid = shape.coordinates[Math.floor(shape.coordinates.length / 2)]
    const [x, y] = toPx(projected(mid))
    return [x, y - 14]
  }
  const outer = shape.coordinates[0]
  if (!outer?.length) return null
  let sx = 0, sy = 0
  const count = Math.max(1, outer.length - 1)
  for (let i = 0; i < count; i++) {
    const [x, y] = toPx(projected(outer[i]))
    sx += x; sy += y
  }
  return [sx / count, sy / count]
}

interface Props {
  sheet: Geo; assets: Project['assets']; tool: GeoTool; selected: string[]; mapRef: Ref<MapHandle>
  select(ids: string[]): void; add(shape: Geometry): void; view(center: Position, zoom: number): void
}
export default function GeoCanvas({ sheet, assets, tool, select, selected, add, view, mapRef }: Props) {
  const t = useText()
  const target = useRef<HTMLDivElement>(null)
  const map = useRef<OlMap | null>(null)
  const layers = useRef<BaseLayer[]>([])
  const selectLatest = useRef(select)
  const toolLatest = useRef(tool)
  const viewLatest = useRef(view)
  const addLatest = useRef(add)
  const lastGeo = useRef(sheet)
  const lastAssets = useRef(assets)
  selectLatest.current = select
  toolLatest.current = tool
  viewLatest.current = view
  addLatest.current = add
  lastGeo.current = sheet
  lastAssets.current = assets

  useEffect(() => {
    if (!target.current) return
    const m = new OlMap({
      target: target.current,
      view: new View({ center: projected(lastGeo.current.center), zoom: lastGeo.current.zoom,
        minZoom: 1, maxZoom: 20, enableRotation: false, multiWorld: false, showFullExtent: true }),
      controls: defaultControls({ attribution: false, rotate: false }).extend([new ScaleLine({ minWidth: 100 })]),
      interactions: defaultInteractions({ altShiftDragRotate: false, pinchRotate: false }),
    })
    map.current = m
    m.on('singleclick', e => {
      if (toolLatest.current !== 'pan') return
      const id = m.forEachFeatureAtPixel(e.pixel, f => f.get('atlasId'))
      selectLatest.current(id ? [String(id)] : [])
    })
    m.on('moveend', () => {
      const center = m.getView().getCenter()
      const zoom = m.getView().getZoom()
      if (center && zoom !== undefined) viewLatest.current(lonLat(center), Number(zoom.toFixed(5)))
    })
    const observer = new ResizeObserver(() => m.updateSize())
    observer.observe(target.current)
    return () => { observer.disconnect(); m.setTarget(undefined); m.dispose(); map.current = null; layers.current = [] }
  }, [])

  useEffect(() => {
    const m = map.current
    if (!m) return
    for (const l of layers.current) m.removeLayer(l)
    const ordered = visibleLayers(sheet).flatMap(layer => {
      const images = sheet.rasters.filter(r => r.layerId === layer.id).flatMap(raster => {
        const asset = assets[raster.assetId]
        if (!asset) return []
        const source = new ImageStatic({ url: asset.data, projection: 'EPSG:3857',
          imageExtent: transformExtent(raster.bbox, 'EPSG:4326', 'EPSG:3857') })
        return [new ImageLayer({ source, opacity: layer.opacity })]
      })
      const features = sheet.features.filter(f => f.layerId === layer.id).map(entry => {
        const feature = new Feature({ geometry: geometry(entry.geometry), atlasId: entry.id })
        const highlighted = selected.includes(entry.id)
        const fill = new Fill({ color: hexAlpha(entry.fill, entry.opacity * 0.48) })
        const stroke = new Stroke({
          color: highlighted ? '#16736e' : hexAlpha(entry.stroke, entry.opacity),
          width: highlighted ? 4 : 2.5,
          lineDash: entry.meta.confidence === 'hypothesis' ? [9, 5] : entry.meta.confidence === 'unverified' ? [2, 4] : undefined,
        })
        feature.setStyle(new Style({
          fill, stroke, image: new Circle({ radius: highlighted ? 8 : 6, fill: new Fill({ color: entry.fill }), stroke }),
          text: entry.label ? new Text({ text: entry.label.slice(0, 60), font: '600 13px Arial, sans-serif',
            fill: new Fill({ color: entry.ink }), stroke: new Stroke({ color: '#ffffff', width: 3 }), offsetY: -16 }) : undefined,
        }))
        return feature
      })
      return [...images, new VectorLayer({ source: new VectorSource({ features, wrapX: false }), opacity: layer.opacity })]
    })
    layers.current = ordered
    ordered.forEach(l => m.addLayer(l))
  }, [sheet.layers, sheet.rasters, sheet.features, assets, selected])

  useEffect(() => {
    const m = map.current
    if (!m || tool === 'pan') return
    const interaction = new Draw({ type: tool })
    interaction.on('drawend', event => {
      const drawn = event.feature.getGeometry() as OlGeometry
      if (drawn instanceof Point) addLatest.current({ type: 'Point', coordinates: lonLat(drawn.getCoordinates()) })
      else if (drawn instanceof LineString) addLatest.current({ type: 'LineString', coordinates: drawn.getCoordinates().map(lonLat) })
      else if (drawn instanceof Polygon) addLatest.current({ type: 'Polygon', coordinates: drawn.getCoordinates().map(r => r.map(lonLat)) })
      else if (drawn instanceof CircleGeometry) {
        const center = drawn.getCenter()
        const edge = [center[0] + drawn.getRadius(), center[1]]
        addLatest.current({ type: 'Circle', coordinates: lonLat(center), radius: getDistance(lonLat(center), lonLat(edge)) })
      }
    })
    m.addInteraction(interaction)
    return () => { m.removeInteraction(interaction) }
  }, [tool])

  useImperativeHandle(mapRef, () => ({
    fit() {
      const m = map.current
      if (!m) return
      const area = createEmpty()
      const data = lastGeo.current
      const ids = new Set(visibleLayers(data).map(l => l.id))
      data.features.filter(f => ids.has(f.layerId)).forEach(f => extend(area, geometry(f.geometry).getExtent()))
      data.rasters.filter(r => ids.has(r.layerId)).forEach(r => extend(area, transformExtent(r.bbox, 'EPSG:4326', 'EPSG:3857')))
      if (!isEmpty(area)) m.getView().fit(area, { padding: [55, 165, 85, 65], maxZoom: 16 })
    },
    async snapshot(multiplier) {
      const m = map.current
      if (!m || !target.current) throw new Error('Карта ще недоступна')
      m.updateSize()
      const size = m.getSize()
      const mapView = m.getView()
      const resolution = mapView.getResolution()
      const center = mapView.getCenter()
      if (!size || !size[0] || !size[1] || !resolution || !center) {
        throw new Error('Карта ще недоступна')
      }

      const [width, height] = size
      const extent = mapView.calculateExtent(size)
      const data = lastGeo.current
      const currentAssets = lastAssets.current
      const safeMultiplier = Math.max(1, Math.min(multiplier, Math.sqrt(28_000_000 / Math.max(1, width * height))))

      const canvas = document.createElement('canvas')
      canvas.width = Math.round(width * safeMultiplier)
      canvas.height = Math.round(height * safeMultiplier)
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Не вдалося створити полотно для експорту карти')

      ctx.scale(safeMultiplier, safeMultiplier)
      ctx.fillStyle = '#edf2f0'
      ctx.fillRect(0, 0, width, height)

      // Subtle background cartographic grid so the map frame always renders cleanly
      const gridStep = Math.max(48, Math.round(Math.min(width, height) / 9))
      ctx.save()
      ctx.strokeStyle = '#d7e2df'
      ctx.lineWidth = 1
      ctx.beginPath()
      for (let gx = gridStep; gx < width; gx += gridStep) {
        ctx.moveTo(gx, 0); ctx.lineTo(gx, height)
      }
      for (let gy = gridStep; gy < height; gy += gridStep) {
        ctx.moveTo(0, gy); ctx.lineTo(width, gy)
      }
      ctx.stroke()
      ctx.restore()

      const toPx = ([mx, my]: [number, number]): [number, number] => [
        (mx - extent[0]) / resolution,
        (extent[3] - my) / resolution,
      ]

      // Render every visible layer directly from project data at full export resolution
      for (const layer of visibleLayers(data)) {
        // 1. Local raster basemaps on this layer
        for (const raster of data.rasters.filter(r => r.layerId === layer.id)) {
          const asset = currentAssets[raster.assetId]
          if (!asset?.data) continue
          const img = await decodeDataImage(asset.data)
          if (!img) continue
          const [rw, rs, re, rn] = transformExtent(raster.bbox, 'EPSG:4326', 'EPSG:3857')
          const [x1, y1] = toPx([rw, rn])
          const [x2, y2] = toPx([re, rs])
          ctx.save()
          ctx.globalAlpha = layer.opacity
          ctx.drawImage(img, x1, y1, x2 - x1, y2 - y1)
          ctx.restore()
        }

        // 2. Vector features on this layer
        const layerFeatures = data.features.filter(f => f.layerId === layer.id)
        for (const entry of layerFeatures) {
          const dash = entry.meta.confidence === 'hypothesis' ? [9, 5]
            : entry.meta.confidence === 'unverified' ? [2, 4] : []
          ctx.save()
          ctx.globalAlpha = layer.opacity
          ctx.lineJoin = 'round'
          ctx.lineCap = 'round'
          ctx.lineWidth = 2.5
          ctx.setLineDash(dash)
          ctx.strokeStyle = hexAlpha(entry.stroke, entry.opacity)
          ctx.fillStyle = hexAlpha(entry.fill, entry.opacity * 0.48)

          const shape = entry.geometry
          if (shape.type === 'Polygon') {
            ctx.beginPath()
            for (const ring of shape.coordinates) {
              ring.forEach((pt, idx) => {
                const [px, py] = toPx(projected(pt))
                if (idx === 0) ctx.moveTo(px, py)
                else ctx.lineTo(px, py)
              })
              ctx.closePath()
            }
            ctx.fill('evenodd')
            ctx.stroke()
          } else if (shape.type === 'Circle') {
            const poly = circular(shape.coordinates, shape.radius, 96).transform('EPSG:4326', 'EPSG:3857')
            const rings = poly.getCoordinates()
            ctx.beginPath()
            for (const ring of rings) {
              ring.forEach((pt, idx) => {
                const [px, py] = toPx([pt[0], pt[1]])
                if (idx === 0) ctx.moveTo(px, py)
                else ctx.lineTo(px, py)
              })
              ctx.closePath()
            }
            ctx.fill()
            ctx.stroke()
          } else if (shape.type === 'LineString') {
            ctx.beginPath()
            shape.coordinates.forEach((pt, idx) => {
              const [px, py] = toPx(projected(pt))
              if (idx === 0) ctx.moveTo(px, py)
              else ctx.lineTo(px, py)
            })
            ctx.stroke()
          } else if (shape.type === 'Point') {
            const [px, py] = toPx(projected(shape.coordinates))
            ctx.beginPath()
            ctx.arc(px, py, 6, 0, Math.PI * 2)
            ctx.fillStyle = hexAlpha(entry.fill, entry.opacity)
            ctx.fill()
            ctx.stroke()
          }

          if (entry.label) {
            const anchor = featureLabelAnchor(entry, toPx)
            if (anchor) {
              ctx.setLineDash([])
              ctx.font = '600 13px Arial, sans-serif'
              ctx.textAlign = 'center'
              ctx.textBaseline = 'middle'
              ctx.lineWidth = 3
              ctx.strokeStyle = '#ffffff'
              const text = entry.label.slice(0, 60)
              ctx.strokeText(text, anchor[0], anchor[1])
              ctx.fillStyle = entry.ink
              ctx.fillText(text, anchor[0], anchor[1])
            }
          }
          ctx.restore()
        }
      }

      // Map title & North arrow
      ctx.save()
      ctx.fillStyle = '#17303b'
      ctx.font = 'bold 18px Arial, sans-serif'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'alphabetic'
      ctx.fillText(data.name.slice(0, 70), 28, 35, Math.max(80, width - 96))
      ctx.textAlign = 'right'
      ctx.fillText('↑ N', width - 22, 35)
      ctx.restore()

      // Legend box
      if (data.legend) {
        const items = legendItems(data)
        const totalHeight = 38 + Math.max(1, items.length) * 21
        const boxX = width - 216
        const boxY = height - totalHeight - 20
        ctx.save()
        ctx.fillStyle = '#ffffffeb'
        ctx.fillRect(boxX, boxY, 196, totalHeight)
        ctx.strokeStyle = '#cbdadb'
        ctx.lineWidth = 1
        ctx.strokeRect(boxX, boxY, 196, totalHeight)
        ctx.fillStyle = '#17303b'
        ctx.font = 'bold 13px Arial, sans-serif'
        ctx.fillText(t('Легенда', 'Legend'), boxX + 13, boxY + 20)
        if (!items.length) {
          ctx.fillStyle = '#5a737d'
          ctx.font = '11px Arial, sans-serif'
          ctx.fillText(t('Немає видимих об’єктів', 'No visible features'), boxX + 13, boxY + 40, 170)
        } else {
          items.forEach((entry, i) => {
            const y = boxY + 38 + i * 21
            ctx.fillStyle = entry.color
            ctx.fillRect(boxX + 14, y - 8, 10, 10)
            ctx.fillStyle = '#17303b'
            ctx.font = '12px Arial, sans-serif'
            ctx.fillText(entry.label, boxX + 33, y + 1, 148)
          })
        }
        ctx.restore()
      }

      // Scale bar
      const meters = getPointResolution('EPSG:3857', resolution, center, 'm') * 100
      if (Number.isFinite(meters) && meters > 0) {
        const base = 10 ** Math.floor(Math.log10(meters))
        const distance = Math.max(base, Math.floor(meters / base) * base)
        const pixels = Math.max(20, Math.min(110, (distance / meters) * 100))
        ctx.save()
        ctx.fillStyle = '#ffffffeb'
        ctx.fillRect(19, height - 51, 130, 34)
        ctx.strokeStyle = '#cbdadb'
        ctx.lineWidth = 1
        ctx.strokeRect(19, height - 51, 130, 34)
        ctx.fillStyle = '#17303b'
        ctx.fillRect(28, height - 29, pixels, 2)
        ctx.font = '12px Arial, sans-serif'
        ctx.fillText(distance >= 1000 ? distance / 1000 + ' km' : distance + ' m', 28, height - 34)
        ctx.restore()
      }

      return canvas
    },
  }), [t])

  return <div className="geo-stage">
    <div className="ol-map" ref={target} aria-label={t('Інтерактивна карта', 'Interactive map')} />
    <div className="north" aria-label={t('Північ', 'North')}>↑<span>N</span></div>
    {sheet.legend && <aside className="map-legend">
      <strong>{t('Легенда', 'Legend')}</strong>
      {legendItems(sheet).map((item, i) => <div key={i}><i style={{ background: item.color }} />{item.label}</div>)}
      {!legendItems(sheet).length && <small>{t('Немає видимих об’єктів', 'No visible features')}</small>}
    </aside>}
  </div>
}
function legendItems(sheet: Geo) {
  const list = visibleLayers(sheet).flatMap(layer => {
    const features = sheet.features.filter(f => f.layerId === layer.id)
    return features.length || sheet.rasters.some(r => r.layerId === layer.id) ? [{ label: layer.name, color: features[0]?.fill ?? '#668487' }] : []
  })
  return list.slice(0, 8)
}
