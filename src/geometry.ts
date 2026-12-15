import Papa from 'papaparse'
import LineString from 'ol/geom/LineString.js'
import Polygon from 'ol/geom/Polygon.js'
import { getArea, getLength } from 'ol/sphere.js'
import { position, type Geometry, type Position } from './model'

function component(text: string, isLatitude: boolean): number {
  const value = text.trim().toUpperCase().replace(/[−–]/g, '-').replaceAll(',', '.')
  const hemisphere = value.match(/[NSEW]/g) ?? []
  if (hemisphere.length > 1 || (hemisphere[0] && !(isLatitude ? 'NS' : 'EW').includes(hemisphere[0]))) {
    throw new Error('Невірний напрямок координати')
  }
  const clean = value.replace(/[NSEW]/g, '').trim()
  let number: number
  const digits = isLatitude ? 2 : 3
  if (hemisphere.length && new RegExp('^\\d{' + (digits + 4) + '}(?:\\.\\d+)?$').test(clean)) {
    return fromDms([Number(clean.slice(0, digits)), Number(clean.slice(digits, digits + 2)), Number(clean.slice(digits + 2))], hemisphere[0])
  }
  if (/^[+-]?\d+(?:\.\d+)?$/.test(clean)) {
    number = Number(clean)
  } else if (/^[+-]?\d{1,3}(?:[°º\s:]+)\d{1,2}(?:['′\s:]+\d{1,2}(?:\.\d+)?["″]?)?['′]?$/.test(clean)) {
    number = fromDms(clean.match(/[+-]?\d+(?:\.\d+)?/g)!.map(Number), hemisphere[0])
    return number
  } else {
    throw new Error('Формат координати не розпізнано')
  }
  return fromDms([number], hemisphere[0])
}
function fromDms([degree, minute = 0, second = 0]: number[], hemisphere?: string) {
  if (minute >= 60 || second >= 60 || (degree < 0 && hemisphere && 'NE'.includes(hemisphere))) {
    throw new Error('Суперечлива координата або помилка в хвилинах чи секундах')
  }
  const sign = hemisphere ? ('SW'.includes(hemisphere) ? -1 : 1) : (degree < 0 || Object.is(degree, -0) ? -1 : 1)
  return sign * (Math.abs(degree) + minute / 60 + second / 3600)
}
export function readPair(input: string): Position {
  const text = input.trim()
  const dms = text.match(/^(.+?[NS])[,;\s]+(.+?[EW])$/i)
  const reverse = text.match(/^(.+?[EW])[,;\s]+(.+?[NS])$/i)
  const split = dms ? dms.slice(1) : reverse ? [reverse[2], reverse[1]]
    : text.includes(';') ? text.split(';') : text.includes('\t') ? text.split('\t')
    : text.split(/(?:,\s*|\s+)/)
  if (split.length !== 2) throw new Error('Очікується широта та довгота')
  return position.parse([component(split[1], false), component(split[0], true)])
}
export function tabularPoints(raw: string): { point: Position; label: string; properties: Record<string, string> }[] {
  const rows = Papa.parse<string[]>(raw.replace(/^\uFEFF/, ''), { skipEmptyLines: 'greedy' }).data
  if (!rows.length) throw new Error('Файл порожній')
  const header = rows[0].map(cell => cell.trim().toLowerCase())
  const lat = header.findIndex(h => ['lat', 'latitude', 'широта'].includes(h))
  const lon = header.findIndex(h => ['lon', 'lng', 'long', 'longitude', 'довгота'].includes(h))
  const name = header.findIndex(h => ['name', 'label', 'назва', 'підпис'].includes(h))
  if (lat < 0 || lon < 0) {
    return raw.split(/\r?\n/).filter(line => line.trim()).map((line, i) => {
      try { return { point: readPair(line), label: String(i + 1), properties: {} } }
      catch { throw new Error('Помилка координат у рядку ' + (i + 1)) }
    })
  }
  if (rows.length === 1) throw new Error('У таблиці немає координат')
  return rows.slice(1).map((row, i) => {
    try {
      const point = position.parse([component(row[lon], false), component(row[lat], true)])
      return { point, label: row[name] || String(i + 1), properties: Object.fromEntries(header.map((key, j) => [key, row[j] ?? ''])) }
    } catch { throw new Error('Помилка координат у рядку ' + (i + 2)) }
  })
}

export function measureGeometry(shape: Geometry) {
  if (shape.type === 'Point') return null
  if (shape.type === 'Circle') return { value: Math.PI * shape.radius ** 2, area: true }
  if (shape.type === 'LineString') {
    return { value: getLength(new LineString(shape.coordinates), { projection:'EPSG:4326' }), area: false }
  }
  return { value: getArea(new Polygon(shape.coordinates), { projection:'EPSG:4326' }), area: true }
}
