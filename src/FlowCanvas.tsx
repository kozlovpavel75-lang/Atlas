import { useRef, useState, type PointerEvent, type RefObject } from 'react'
import { visibleLayers, type DiagramStyleId, type Edge, type Flow, type Node, type Project } from './model'
import { getDiagramTheme, resolveEdgeColor, resolveNodeColors, type DiagramTheme } from './themes'

export type FlowTool = 'select' | 'connect' | Exclude<Node['kind'], 'image'>
type XY = { x: number; y: number }
type Drag = { id: string; start: XY; x: number; y: number; w: number; h: number; resize: boolean }

function textLines(label: string, width: number, limit = 8) {
  const size = Math.max(4, Math.floor(width / 7.8))
  return label.split('\n').flatMap(paragraph => {
    const lines: string[] = []
    let remaining = paragraph
    while (remaining.length > size && lines.length < limit) {
      const space = remaining.lastIndexOf(' ', size)
      const cut = space > 0 ? space : size
      lines.push(remaining.slice(0, cut))
      remaining = remaining.slice(cut).trimStart()
    }
    lines.push(remaining)
    return lines
  }).slice(0, limit)
}
function placeText(node: Node, ink: string, font: string, area?: { x: number; w: number; align: 'middle' | 'start' }) {
  const boxW = area ? area.w : (node.kind === 'diamond' ? node.w * .6 : node.w - 20)
  const lines = textLines(node.label, boxW, Math.max(1, Math.floor((node.h - 10) / 17)))
  const anchorX = area ? area.x : node.w / 2
  const anchor = area ? area.align : 'middle'
  return <text x={anchorX} y={node.h / 2 - (lines.length - 1) * 8.5} fill={ink} textAnchor={anchor}
    dominantBaseline="central" fontFamily={font} fontSize={13.5} fontWeight={node.kind === 'text' ? 400 : 600}>
    {lines.map((line, i) => <tspan key={i} x={anchorX} dy={i === 0 ? 0 : 17}
      fontSize={area && i === lines.length - 1 && lines.length > 1 && line.includes(':') ? 11.5 : undefined}
      fontWeight={area && i === lines.length - 1 && lines.length > 1 && line.includes(':') ? 400 : undefined}
      opacity={area && i === lines.length - 1 && lines.length > 1 && line.includes(':') ? .82 : undefined}>{line}</tspan>)}
  </text>
}
function renderNode(node: Node, assets: Project['assets'], styleId: DiagramStyleId | undefined, theme: DiagramTheme) {
  const { w, h, kind, meta } = node
  const colors = resolveNodeColors(node, styleId)
  const style = { fill: colors.fill, stroke: colors.stroke, strokeWidth: 2, strokeDasharray: meta.confidence === 'hypothesis' ? '7 5'
    : meta.confidence === 'unverified' ? '2 4' : undefined }
  const cardAsset = kind !== 'image' && kind !== 'line' && kind !== 'text' && node.assetId ? assets[node.assetId] : undefined
  const box = kind === 'diamond' ? <path d={`M ${w / 2} 0 L ${w} ${h / 2} ${w / 2} ${h} 0 ${h / 2} Z`} {...style} />
    : kind === 'ellipse' ? <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} {...style} />
    : kind === 'line' ? <line x1="0" y1={h} x2={w} y2="0" {...style} strokeWidth="3" />
    : kind === 'image' && node.assetId ? <image href={assets[node.assetId]?.data} width={w} height={h} preserveAspectRatio="xMidYMid meet" />
    : kind === 'text' ? <rect width={w} height={h} fill="transparent" />
    : <rect width={w} height={h} rx={kind === 'round' ? Math.min(h / 2, 22) : 8} {...style} />

  if (cardAsset && w >= 120 && h >= 50) {
    const pad = 10
    const thumb = Math.min(h - pad * 2, Math.max(36, Math.min(68, Math.round(w * 0.28))))
    const thumbY = Math.round((h - thumb) / 2)
    const clipId = `clip-${node.id}`
    const radius = kind === 'round' ? Math.round(thumb / 2) : 6
    const textX = pad + thumb + 11
    const textW = Math.max(40, w - textX - 10)
    return <>
      {box}
      <defs>
        <clipPath id={clipId}><rect x={pad} y={thumbY} width={thumb} height={thumb} rx={radius} /></clipPath>
      </defs>
      <image href={cardAsset.data} x={pad} y={thumbY} width={thumb} height={thumb}
        preserveAspectRatio="xMidYMid slice" clipPath={`url(#${clipId})`} />
      <rect x={pad} y={thumbY} width={thumb} height={thumb} rx={radius} fill="none" stroke={theme.imageFrame} strokeWidth={1.2} />
      {node.label && placeText(node, colors.ink, theme.font, { x: textX, w: textW, align: 'start' })}
    </>
  }

  return <>{box}{node.label && kind !== 'line' && kind !== 'image' && placeText(node, colors.ink, theme.font)}</>
}
const center = (node: Node) => ({ x: node.x + node.w / 2, y: node.y + node.h / 2 })
function perimeter(node: Node, away: XY) {
  const mid = center(node)
  const dx = away.x - mid.x || .00001
  const dy = away.y - mid.y
  const x = Math.abs(dx) / (node.w / 2)
  const y = Math.abs(dy) / (node.h / 2)
  const divisor = node.kind === 'ellipse' ? Math.hypot(x, y) : node.kind === 'diamond' ? x + y : Math.max(x, y)
  return { x: mid.x + dx / divisor, y: mid.y + dy / divisor }
}
function edgePath(edge: Edge, from: Node, to: Node) {
  const a = perimeter(from, center(to))
  const b = perimeter(to, center(from))
  const x = (a.x + b.x) / 2
  const y = (a.y + b.y) / 2
  const vertical = Math.abs(a.y - b.y) > Math.abs(a.x - b.x)
  const bends = vertical ? [{ x: a.x, y }, { x: b.x, y }] : [{ x, y: a.y }, { x, y: b.y }]
  const [u, v] = bends
  const path = edge.route === 'orthogonal' ? `L ${u.x} ${u.y} L ${v.x} ${v.y} L ${b.x} ${b.y}`
    : edge.route === 'curve' ? `C ${u.x} ${u.y} ${v.x} ${v.y} ${b.x} ${b.y}` : `L ${b.x} ${b.y}`
  const tip = edge.route === 'straight' || (v.x === b.x && v.y === b.y) ? a : v
  const angle = Math.atan2(b.y - tip.y, b.x - tip.x)
  return { d: `M ${a.x} ${a.y} ` + path, x, y, b, angle }
}

interface Props {
  sheet: Flow; assets: Project['assets']; svgRef: RefObject<SVGSVGElement | null>; zoom: number
  selected: string[]; select(ids: string[]): void; tool: FlowTool; pending: string | null
  place(kind: Node['kind'], point: XY): void; link(target: string): void
  changeNode(id: string, geometry: Partial<Node>): void
}
export default function FlowCanvas(props: Props) {
  const { sheet, svgRef, assets, zoom, select, selected, tool } = props
  const drag = useRef<Drag | null>(null)
  const [preview, setPreview] = useState<{ id: string } & Partial<Node> | null>(null)
  const theme = getDiagramTheme(sheet.style)
  const layers = visibleLayers(sheet)
  const layerMap = new Map(layers.map(l => [l.id, l]))
  const nodes = sheet.nodes.map(n => n.id === preview?.id ? { ...n, ...preview } : n)
  const lookup = new Map(nodes.filter(n => layerMap.has(n.layerId)).map(n => [n.id, n]))
  function point(e: PointerEvent) {
    const matrix = svgRef.current?.getScreenCTM()
    return matrix ? new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse()) : { x: 0, y: 0 }
  }
  function geometry(e: PointerEvent, pending: Drag) {
    const p = point(e)
    const x = Math.round(p.x - pending.start.x)
    const y = Math.round(p.y - pending.start.y)
    return pending.resize
      ? { w: Math.max(20, Math.min(10000, pending.w + x)), h: Math.max(20, Math.min(10000, pending.h + y)) }
      : { x: Math.max(-100000, Math.min(100000, pending.x + x)), y: Math.max(-100000, Math.min(100000, pending.y + y)) }
  }
  function start(e: PointerEvent, node: Node, resize = false) {
    if (e.button !== 0) return
    e.stopPropagation()
    if (tool === 'connect') { props.link(node.id); return }
    if (tool !== 'select') { props.place(tool, point(e)); return }
    if (e.shiftKey && !resize) {
      select(selected.includes(node.id) ? selected.filter(id => id !== node.id) : [...selected, node.id])
      return
    }
    select([node.id])
    if (layerMap.get(node.layerId)?.locked) return
    drag.current = { id: node.id, start: point(e), x: node.x, y: node.y, w: node.w, h: node.h, resize }
    svgRef.current?.setPointerCapture(e.pointerId)
  }
  function finish(e: PointerEvent, cancel = false) {
    const active = drag.current
    if (!active) return
    drag.current = null
    setPreview(null)
    if (!cancel && Math.hypot(point(e).x - active.start.x, point(e).y - active.start.y) >= 2) {
      props.changeNode(active.id, geometry(e, active))
    }
  }
  return <div className="paper-scroll"><div className="paper-wrap">
    <svg ref={svgRef} role="img" aria-label={sheet.name} data-diagram-style={theme.id}
      className={'diagram ' + (tool === 'select' ? '' : 'crosshair')}
      xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${sheet.width} ${sheet.height}`}
      width={Math.round(sheet.width * zoom)} height={Math.round(sheet.height * zoom)}
      style={{ background: theme.paper }}
      onPointerDown={e => {
        if (e.button !== 0) return
        if (tool === 'select' || tool === 'connect') select([])
        else props.place(tool, point(e))
      }}
      onPointerMove={e => {
        if (drag.current) setPreview({ id: drag.current.id, ...geometry(e, drag.current) })
      }}
      onPointerUp={e => finish(e)} onPointerCancel={e => finish(e, true)}>
      <rect width={sheet.width} height={sheet.height} fill={theme.paper} />
      <g data-editor="true" pointerEvents="none">
        <defs><pattern id={`paper-dot-${theme.id}`} width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".85" fill={theme.grid} /></pattern></defs>
        <rect width={sheet.width} height={sheet.height} fill={`url(#paper-dot-${theme.id})`} />
      </g>
      {layers.map(layer => <g key={layer.id} opacity={layer.opacity}>
        {sheet.edges.filter(e => e.layerId === layer.id).map(edge => {
          const from = lookup.get(edge.from), to = lookup.get(edge.to)
          if (!from || !to) return null
          const { d, x, y, b, angle } = edgePath(edge, from, to)
          const line = selected.includes(edge.id)
          const strokeColor = resolveEdgeColor(edge, sheet.style)
          const shortLabel = edge.label.slice(0, 47)
          const width = Math.min(360, shortLabel.length * 7.2 + 18)
          return <g key={edge.id} data-edge={edge.id} onPointerDown={e => {
            if (e.button !== 0 || tool !== 'select') return
            e.stopPropagation()
            select(e.shiftKey ? [...new Set([...selected, edge.id])] : [edge.id])
          }}>
            <path data-editor="true" d={d} fill="none" stroke="transparent" strokeWidth={14} />
            {line && <path data-editor="true" d={d} fill="none" stroke="#61bbae" strokeWidth={6} opacity={.45} />}
            <path d={d} fill="none" stroke={strokeColor} strokeWidth={2.2} strokeDasharray={edge.meta.confidence === 'confirmed' ? undefined : '6 4'} />
            {edge.arrow && <path d="M 0 0 L -11 -5 L -11 5 Z" fill={strokeColor} transform={`translate(${b.x} ${b.y}) rotate(${angle * 180 / Math.PI})`} />}
            {shortLabel && <><rect x={x - width / 2} y={y - 11} width={width} height={22} rx="4" fill={theme.edgeLabelBg} stroke={theme.edgeLabelBorder} strokeWidth={1} />
              <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fontFamily={theme.font} fontSize="12" fill={theme.edgeLabelInk}>{shortLabel}</text></>}
          </g>
        })}
        {nodes.filter(n => n.layerId === layer.id).map(node => <g key={node.id} data-node={node.id}
          transform={`translate(${node.x} ${node.y})`} onPointerDown={e => start(e, node)}>
          <rect data-editor="true" width={node.w} height={node.h} fill="transparent" />
          <g opacity={node.opacity}>{renderNode(node, assets, sheet.style, theme)}</g>
          {(selected.includes(node.id) || props.pending === node.id) && <g data-editor="true">
            <rect x="-4" y="-4" width={node.w + 8} height={node.h + 8} fill="none" rx="5" stroke="#158a7e" strokeDasharray="5 4" />
            {!layer.locked && tool === 'select' && selected.length === 1 &&
              <rect x={node.w - 3} y={node.h - 3} width="10" height="10" rx="2" fill="#158a7e"
                style={{ cursor: 'nwse-resize' }} onPointerDown={e => start(e, node, true)} />}
          </g>}
        </g>)}
      </g>)}
    </svg>
  </div></div>
}
