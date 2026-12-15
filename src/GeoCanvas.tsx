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
import { visibleLayers, type Geo, type Geometry, type Position, type Project } from './model'
import { useText } from './language'
import 'ol/ol.css'

export type GeoTool = 'pan' | Geometry['type']
export type MapHandle = { fit(): void; snapshot(multiplier: number): Promise<HTMLCanvasElement> }
const mercatorLimit = 85.05112878
const projected = ([x,y]: Position) => fromLonLat([x, Math.max(-mercatorLimit, Math.min(mercatorLimit, y))])
function lonLat(point: Coordinate): Position {
  const [lon, lat] = toLonLat(point)
  return [Number(lon.toFixed(8)), Number(lat.toFixed(8))]
}
function geometry(shape: Geometry) {
  switch (shape.type) {
    case 'Point': return new Point(projected(shape.coordinates))
    case 'LineString': return new LineString(shape.coordinates.map(projected))
    case 'Polygon': return new Polygon(shape.coordinates.map(r => r.map(projected)))
    case 'Circle': return circular(shape.coordinates, shape.radius, 96).transform('EPSG:4326','EPSG:3857')
  }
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
  selectLatest.current = select
  toolLatest.current = tool
  viewLatest.current = view
  addLatest.current = add
  lastGeo.current = sheet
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
      const images = sheet.rasters.filter(r => r.layerId === layer.id).map(raster => {
        const source = new ImageStatic({ url: assets[raster.assetId].data, projection: 'EPSG:3857',
          imageExtent: transformExtent(raster.bbox, 'EPSG:4326', 'EPSG:3857') })
        return new ImageLayer({ source, opacity: layer.opacity })
      })
      const features = sheet.features.filter(f => f.layerId === layer.id).map(entry => {
        const feature = new Feature({ geometry: geometry(entry.geometry), atlasId: entry.id })
        const highlighted = selected.includes(entry.id)
        const fill = new Fill({ color: entry.fill + Math.round(entry.opacity * 123).toString(16).padStart(2, '0') })
        const stroke = new Stroke({ color: highlighted ? '#16736e' : entry.stroke + Math.round(entry.opacity * 255).toString(16).padStart(2, '0'),
          width: highlighted ? 4 : 2.5, lineDash: entry.meta.confidence === 'hypothesis' ? [9,5] : entry.meta.confidence === 'unverified' ? [2,4] : undefined })
        feature.setStyle(new Style({
          fill, stroke, image: new Circle({ radius: highlighted ? 8 : 6, fill: new Fill({ color: entry.fill }), stroke }),
          text: entry.label ? new Text({ text: entry.label.slice(0, 60), font:'600 13px Arial, sans-serif',
            fill: new Fill({color:entry.ink}), stroke: new Stroke({color:'#ffffff',width:3}), offsetY:-16 }) : undefined,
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
      if (drawn instanceof Point) addLatest.current({ type:'Point', coordinates:lonLat(drawn.getCoordinates()) })
      else if (drawn instanceof LineString) addLatest.current({ type:'LineString', coordinates:drawn.getCoordinates().map(lonLat) })
      else if (drawn instanceof Polygon) addLatest.current({ type:'Polygon', coordinates:drawn.getCoordinates().map(r => r.map(lonLat)) })
      else if (drawn instanceof CircleGeometry) {
        const center = drawn.getCenter()
        const edge = [center[0] + drawn.getRadius(), center[1]]
        addLatest.current({ type:'Circle', coordinates:lonLat(center), radius: getDistance(lonLat(center),lonLat(edge)) })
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
      data.rasters.filter(r => ids.has(r.layerId)).forEach(r => extend(area, transformExtent(r.bbox,'EPSG:4326','EPSG:3857')))
      if (!isEmpty(area)) m.getView().fit(area, { padding: [55, 165, 85, 65], maxZoom: 16 })
    },
    async snapshot(multiplier) {
      const m = map.current
      const size = m?.getSize()
      if (!m || !target.current || !size) throw new Error('Карта ще недоступна')
      await new Promise<void>((resolve, reject) => {
        const timeout = window.setTimeout(() => {
          m.un('rendercomplete', rendered)
          reject(new Error('Не вдалося завершити відображення карти'))
        }, 6000)
        function rendered() { clearTimeout(timeout); resolve() }
        m.once('rendercomplete', rendered)
        m.renderSync()
      })
      const data = lastGeo.current
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(size[0] * multiplier)
      canvas.height = Math.round(size[1] * multiplier)
      const ctx = canvas.getContext('2d')!
      ctx.scale(multiplier, multiplier)
      ctx.fillStyle = '#edf2f0'
      ctx.fillRect(0, 0, ...size as [number,number])
      for (const layerCanvas of target.current.querySelectorAll<HTMLCanvasElement>('.ol-layer canvas')) {
        if (!layerCanvas.width || !layerCanvas.height) continue
        const matrix = new DOMMatrix(layerCanvas.style.transform || undefined)
        const layerOpacity = Number(layerCanvas.parentElement?.style.opacity || layerCanvas.style.opacity || 1)
        ctx.save()
        ctx.globalAlpha = layerOpacity
        ctx.transform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f)
        ctx.drawImage(layerCanvas, 0, 0)
        ctx.restore()
      }
      ctx.fillStyle = '#17303b'
      ctx.font = 'bold 18px Arial'
      ctx.fillText(data.name.slice(0, 70), 28, 35, size[0]-70)
      ctx.fillText('↑ N', size[0]-56, 35)
      if (data.legend) {
        const items = legendItems(data)
        const totalHeight = 38 + items.length * 21
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(size[0] - 216, size[1] - totalHeight - 20, 196, totalHeight)
        ctx.fillStyle = '#17303b'
        ctx.font = 'bold 13px Arial'
        ctx.fillText(t('Легенда', 'Legend'), size[0]-203, size[1]-totalHeight)
        items.forEach((entry, i) => {
          const y = size[1] - totalHeight + 18 + i*21
          ctx.fillStyle = entry.color
          ctx.fillRect(size[0]-202,y-7,10,10)
          ctx.fillStyle = '#17303b'
          ctx.font = '12px Arial'
          ctx.fillText(entry.label, size[0]-183,y+2, 147)
        })
      }
      const resolution = m.getView().getResolution(), center = m.getView().getCenter()
      if (resolution && center) {
        const meters = getPointResolution('EPSG:3857', resolution, center, 'm') * 100
        const base = 10 ** Math.floor(Math.log10(meters))
        const distance = Math.floor(meters / base) * base
        const pixels = distance / meters * 100
        ctx.fillStyle = '#ffffff'; ctx.fillRect(19,size[1]-51,124,34)
        ctx.fillStyle = '#17303b'; ctx.fillRect(28,size[1]-29,pixels,2)
        ctx.font = '12px Arial'
        ctx.fillText(distance >= 1000 ? distance/1000 + ' km' : distance + ' m',28,size[1]-33)
      }
      return canvas
    },
  }), [t])
  return <div className="geo-stage">
    <div className="ol-map" ref={target} aria-label={t('Інтерактивна карта', 'Interactive map')} />
    <div className="north" aria-label={t('Північ', 'North')}>↑<span>N</span></div>
    {sheet.legend && <aside className="map-legend">
      <strong>{t('Легенда', 'Legend')}</strong>
      {legendItems(sheet).map((item, i) => <div key={i}><i style={{ background:item.color }} />{item.label}</div>)}
      {!legendItems(sheet).length && <small>{t('Немає видимих об’єктів', 'No visible features')}</small>}
    </aside>}
  </div>
}
function legendItems(sheet: Geo) {
  const list = visibleLayers(sheet).flatMap(layer => {
    const features = sheet.features.filter(f => f.layerId === layer.id)
    return features.length || sheet.rasters.some(r => r.layerId === layer.id) ? [{ label: layer.name, color:features[0]?.fill ?? '#668487' }] : []
  })
  return list.slice(0, 8)
}
