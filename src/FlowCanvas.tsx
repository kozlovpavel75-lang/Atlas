import { useRef, useState, type PointerEvent, type RefObject } from 'react'
import { visibleLayers, type Edge, type Flow, type Node, type Project } from './model'
import { resizeGeometry, type ResizeHandle } from './core/arrange.mjs'
import { dragGeometry, selectRectangle, type Guide } from './core/drag.mjs'
import { routeForEditor } from './core/routing.mjs'
import { wrapText } from './core/text-fit.mjs'

export type FlowTool = 'select' | 'connect' | Exclude<Node['kind'], 'image'>
type XY = { x: number; y: number }
type Drag = { pointerId:number; start:XY; nodes:Node[]; stationary:Node[]; resize:ResizeHandle | false }
type Marquee = { pointerId:number; start:XY; end:XY; initial:string[]; additive:boolean }

let measureContext: CanvasRenderingContext2D | null = null
export function measureNodeText(node: Node, text: string) {
  measureContext ??= document.createElement('canvas').getContext('2d')
  if(!measureContext)return text.length*8
  measureContext.font=(node.kind==='text'?'400':'600')+' 14px Arial, sans-serif'
  return measureContext.measureText(text).width
}
function placeText(node: Node) {
  const fraction=node.kind==='diamond'?.5:node.kind==='ellipse'?.7:1
  const lines=wrapText(node.label,Math.max(1,(node.w-20)*fraction),text=>measureNodeText(node,text)).slice(0,Math.max(1,Math.floor((node.h-20)*fraction/18)))
  return <text x={node.w / 2} y={node.h / 2 - (lines.length - 1) * 9} fill={node.ink} textAnchor="middle"
    dominantBaseline="central" fontFamily="Arial, sans-serif" fontSize={14} fontWeight={node.kind === 'text' ? 400 : 600}>
    {lines.map((line, i) => <tspan key={i} x={node.w / 2} dy={i === 0 ? 0 : 18}>{line}</tspan>)}
  </text>
}
function renderNode(node: Node, assets: Project['assets']) {
  const { w, h, fill, stroke, kind, meta } = node
  const style = { fill, stroke, strokeWidth: 2, strokeDasharray: meta.confidence === 'hypothesis' ? '7 5'
    : meta.confidence === 'unverified' ? '2 4' : undefined }
  const box = kind === 'diamond' ? <path d={`M ${w / 2} 0 L ${w} ${h / 2} ${w / 2} ${h} 0 ${h / 2} Z`} {...style} />
    : kind === 'ellipse' ? <ellipse cx={w/2} cy={h/2} rx={w/2} ry={h/2} {...style} />
    : kind === 'line' ? <line x1="0" y1={h} x2={w} y2="0" {...style} strokeWidth="3" />
    : kind === 'image' && node.assetId ? <image href={assets[node.assetId]?.data} width={w} height={h} preserveAspectRatio="xMidYMid meet" />
    : kind === 'text' ? <rect width={w} height={h} fill="transparent" />
    : <rect width={w} height={h} rx={kind === 'round' ? Math.min(h / 2, 30) : 6} {...style} />
  return <>{box}{node.label && kind !== 'line' && kind !== 'image' && placeText(node)}</>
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
function edgePath(edge: Edge, from: Node, to: Node, obstacles: Node[]) {
  const a = perimeter(from, center(to))
  const b = perimeter(to, center(from))
  const x = (a.x + b.x) / 2
  const y = (a.y + b.y) / 2
  if(edge.route==='orthogonal'&&obstacles.length<=200){
    const routed=routeForEditor(a,b,obstacles)
    if(routed.ok&&routed.points.length>=2){
      const points=routed.points,tip=points[points.length-2],middle=points[Math.floor(points.length/2)]
      return {d:points.map((p,i)=>(i?'L ':'M ')+p.x+' '+p.y).join(' '),x:middle.x,y:middle.y,b,angle:Math.atan2(b.y-tip.y,b.x-tip.x),fallback:false}
    }
  }
  const vertical = Math.abs(a.y - b.y) > Math.abs(a.x - b.x)
  const bends = vertical ? [{x:a.x,y},{x:b.x,y}] : [{x,y:a.y},{x,y:b.y}]
  const [u,v] = bends
  const path = edge.route === 'orthogonal' ? `L ${u.x} ${u.y} L ${v.x} ${v.y} L ${b.x} ${b.y}`
    : edge.route === 'curve' ? `C ${u.x} ${u.y} ${v.x} ${v.y} ${b.x} ${b.y}` : `L ${b.x} ${b.y}`
  const tip = edge.route === 'straight' || (v.x === b.x && v.y === b.y) ? a : v
  const angle = Math.atan2(b.y - tip.y, b.x - tip.x)
  return { d: `M ${a.x} ${a.y} ` + path, x, y, b, angle, fallback:edge.route==='orthogonal' }
}

interface Props {
  sheet: Flow; assets: Project['assets']; svgRef: RefObject<SVGSVGElement | null>; zoom: number
  selected: string[]; select(ids: string[]): void; tool: FlowTool; pending: string | null
  place(kind: Node['kind'], point: XY): void; link(target: string): void
  changeNodes(patches: Map<string, Partial<Node>>): void
  snapGrid: boolean; smartGuides: boolean
}
export default function FlowCanvas(props: Props) {
  const { sheet, svgRef, assets, zoom, select, selected, tool } = props
  const drag = useRef<Drag | null>(null)
  const marquee = useRef<Marquee | null>(null)
  const [box, setBox] = useState<Marquee | null>(null)
  const [preview, setPreview] = useState<Map<string, Partial<Node>>>(new Map())
  const [guides, setGuides] = useState<Guide[]>([])
  const layers = visibleLayers(sheet)
  const layerMap = new Map(layers.map(l => [l.id, l]))
  const visible = sheet.nodes.filter(n=>layerMap.has(n.layerId)&&n.opacity>0)
  const canEdit = (n:Node) => !!layerMap.get(n.layerId)&&!layerMap.get(n.layerId)?.locked&&n.opacity>0
  const nodes = sheet.nodes.map(n => preview.has(n.id) ? { ...n, ...preview.get(n.id)! } : n)
  const lookup = new Map(nodes.filter(n => layerMap.has(n.layerId)).map(n => [n.id, n]))
  function point(e: PointerEvent) {
    const matrix = svgRef.current?.getScreenCTM()
    return matrix ? new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse()) : { x: 0, y: 0 }
  }
  function geometry(e: PointerEvent, active: Drag): {patches:Map<string,Partial<Node>>;guides:Guide[]} {
    const p=point(e),dx=Math.round(p.x-active.start.x),dy=Math.round(p.y-active.start.y)
    const patches=new Map<string,Partial<Node>>()
    if(active.resize){
      const n=active.nodes[0],initial={x:n.x,y:n.y,w:n.w,h:n.h}
      try {
        const g=resizeGeometry(initial,active.resize,dx,dy,{aspect:e.shiftKey})
        patches.set(n.id,Math.abs(g.x)<=100000&&Math.abs(g.y)<=100000&&g.w<=10000&&g.h<=10000?g:initial)
      }catch{patches.set(n.id,initial)}
      return {patches,guides:[]}
    }
    const result=dragGeometry(active.nodes,active.stationary,{x:dx,y:dy},{zoom,grid:props.snapGrid&&!e.altKey?22:0,guides:props.smartGuides&&!e.altKey})
    for(const n of active.nodes)patches.set(n.id,{x:n.x+result.delta.x,y:n.y+result.delta.y})
    return {patches,guides:result.guides}
  }
  function start(e: PointerEvent, node: Node, resize: ResizeHandle | false = false) {
    if(e.button!==0||drag.current||marquee.current)return
    e.stopPropagation()
    if(tool==='connect'){props.link(node.id);return}
    if(tool!=='select'){props.place(tool,point(e));return}
    if(e.shiftKey&&!resize){select(selected.includes(node.id)?selected.filter(id=>id!==node.id):[...selected,node.id]);return}
    const ids=resize||!selected.includes(node.id)?[node.id]:selected
    select(ids)
    if(!canEdit(node))return
    const moving=visible.filter(n=>ids.includes(n.id)&&canEdit(n))
    if(!moving.length)return
    const set=new Set(moving.map(n=>n.id))
    drag.current={pointerId:e.pointerId,start:point(e),nodes:moving,stationary:visible.filter(n=>!set.has(n.id)),resize}
    svgRef.current?.setPointerCapture(e.pointerId)
  }
  function finish(e: PointerEvent, cancel=false) {
    const m=marquee.current
    if(m&&m.pointerId===e.pointerId){
      marquee.current=null;setBox(null)
      if(!cancel){
        const p=point(e)
        const hits=Math.hypot(p.x-m.start.x,p.y-m.start.y)>=2?selectRectangle(visible,m.start,p):[]
        select(m.additive?[...new Set([...m.initial,...hits])]:hits)
      }
    }
    const active=drag.current
    if(!active||active.pointerId!==e.pointerId)return
    drag.current=null;setPreview(new Map());setGuides([])
    if(!cancel&&Math.hypot(point(e).x-active.start.x,point(e).y-active.start.y)>=2){
      const {patches}=geometry(e,active)
      for(const n of active.nodes){const patch=patches.get(n.id);if(patch&&Object.entries(patch).every(([k,v])=>n[k as keyof Node]===v))patches.delete(n.id)}
      if(patches.size)props.changeNodes(patches)
    }
  }
  return <div className="paper-scroll"><div className="paper-wrap">
    <svg ref={svgRef} role="img" aria-label={sheet.name} className={'diagram ' + (tool === 'select' ? '' : 'crosshair')}
      xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${sheet.width} ${sheet.height}`}
      width={Math.round(sheet.width * zoom)} height={Math.round(sheet.height * zoom)}
      onPointerDown={e => {
        if(e.button!==0||drag.current||marquee.current)return
        if(tool==='select'){
          const p=point(e)
          marquee.current={pointerId:e.pointerId,start:p,end:p,initial:[...selected],additive:e.shiftKey}
          setBox(marquee.current);svgRef.current?.setPointerCapture(e.pointerId)
        }else if(tool==='connect')select([])
        else props.place(tool,point(e))
      }}
      onPointerMove={e=>{
        if(marquee.current?.pointerId===e.pointerId){marquee.current={...marquee.current,end:point(e)};setBox(marquee.current)}
        else if(drag.current?.pointerId===e.pointerId){const result=geometry(e,drag.current);setPreview(result.patches);setGuides(result.guides)}
      }}
      onPointerUp={e=>finish(e)} onPointerCancel={e=>finish(e,true)} onLostPointerCapture={e=>finish(e,true)}>
      <rect width={sheet.width} height={sheet.height} fill="#ffffff" />
      <g data-editor="true" pointerEvents="none">
        <defs><pattern id="paper-dot" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".85" fill="#c7d4d7" /></pattern></defs>
        <rect width={sheet.width} height={sheet.height} fill="url(#paper-dot)" />
      </g>
      {layers.map(layer => <g key={layer.id} opacity={layer.opacity}>
        {sheet.edges.filter(e => e.layerId === layer.id).map(edge => {
          const from = lookup.get(edge.from), to = lookup.get(edge.to)
          if (!from || !to) return null
          const { d, x, y, b, angle, fallback } = edgePath(edge, from, to, nodes.filter(n=>n.id!==from.id&&n.id!==to.id&&layerMap.has(n.layerId)&&n.opacity>0))
          const line = selected.includes(edge.id)
          const width = Math.min(340, edge.label.length * 7 + 14)
          return <g key={edge.id} data-edge={edge.id} data-routing-fallback={fallback||undefined} onPointerDown={e => {
            if (e.button !== 0 || tool !== 'select') return
            e.stopPropagation()
            select(e.shiftKey ? [...new Set([...selected, edge.id])] : [edge.id])
          }}>
            <path data-editor="true" d={d} fill="none" stroke="transparent" strokeWidth={14} />
            {line && <path data-editor="true" d={d} fill="none" stroke="#61bbae" strokeWidth={6} opacity={.45} />}
            <path d={d} fill="none" stroke={edge.stroke} strokeWidth={2.2} strokeDasharray={edge.meta.confidence === 'confirmed' ? undefined : '6 4'} />
            {edge.arrow && <path d="M 0 0 L -11 -5 L -11 5 Z" fill={edge.stroke} transform={`translate(${b.x} ${b.y}) rotate(${angle * 180 / Math.PI})`} />}
            {edge.label && <><rect x={x-width/2} y={y-11} width={width} height={22} rx="4" fill="#ffffff" />
              <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fontFamily="Arial, sans-serif" fontSize="12" fill="#233a45">{edge.label.slice(0, 47)}</text></>}
          </g>
        })}
        {nodes.filter(n => n.layerId === layer.id).map(node => <g key={node.id} data-node={node.id}
          transform={`translate(${node.x} ${node.y})`} onPointerDown={e => start(e, node)}>
          <rect data-editor="true" width={node.w} height={node.h} fill="transparent" />
          <g opacity={node.opacity}>{renderNode(node, assets)}</g>
          {(selected.includes(node.id) || props.pending === node.id) && <g data-editor="true">
            <rect x="-4" y="-4" width={node.w + 8} height={node.h + 8} fill="none" rx="5" stroke="#158a7e" strokeDasharray="5 4" />
            {!layer.locked && tool === 'select' && selected.length === 1 &&
              ([
                ['nw',0,0,'nwse-resize'],['n',node.w/2,0,'ns-resize'],['ne',node.w,0,'nesw-resize'],
                ['w',0,node.h/2,'ew-resize'],['e',node.w,node.h/2,'ew-resize'],
                ['sw',0,node.h,'nesw-resize'],['s',node.w/2,node.h,'ns-resize'],['se',node.w,node.h,'nwse-resize'],
              ] as const).map(([handle,x,y,cursor])=><rect key={handle} x={x-5} y={y-5} width="10" height="10" rx="2" fill="#158a7e"
                style={{cursor}} onPointerDown={e=>start(e,node,handle)} />)}
          </g>}
        </g>)}
      </g>)}
      <g data-editor="true" pointerEvents="none">
        {guides.map(g=>g.axis==='x'?<line key="x" x1={g.position} x2={g.position} y1={0} y2={sheet.height} stroke="#c03288" strokeWidth={1/zoom} strokeDasharray={`${5/zoom} ${4/zoom}`}/>:<line key="y" y1={g.position} y2={g.position} x1={0} x2={sheet.width} stroke="#c03288" strokeWidth={1/zoom} strokeDasharray={`${5/zoom} ${4/zoom}`}/>)}
        {box&&<rect x={Math.min(box.start.x,box.end.x)} y={Math.min(box.start.y,box.end.y)} width={Math.abs(box.end.x-box.start.x)} height={Math.abs(box.end.y-box.start.y)} fill="#158a7e" fillOpacity={.12} stroke="#158a7e" strokeWidth={1/zoom} strokeDasharray={box.end.x<box.start.x?'5 3':undefined}/>}
      </g>
    </svg>
  </div></div>
}
