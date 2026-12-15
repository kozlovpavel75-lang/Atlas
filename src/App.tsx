import { lazy, Suspense, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import {
  ArrowDownToLine, ArrowRight, Check, ChevronDown, Circle, Compass, Diamond, File, FolderOpen, Hand, Image,
  Layers, LocateFixed, Map as MapIcon, MapPin, Minus, Moon, MousePointer2, Plus, Redo2, Route, Save,
  Search, Square, Sun, TextCursorInput, Undo2, X, Workflow, Scaling, GitBranch, RectangleHorizontal,
  PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Shapes, Trash2, MoveUpRight, Crosshair,
} from 'lucide-react'
import FlowCanvas, { measureNodeText, type FlowTool } from './FlowCanvas'
import { fitTextBox } from './core/text-fit.mjs'
import { arrangeGeometry, reorderLayer, type ArrangeMode, type StackDirection } from './core/arrange.mjs'
import type { GeoTool, MapHandle } from './GeoCanvas'
import Inspect, { Field, IconButton } from './Inspect'
import { Language, useText } from './language'
import {
  createLayer, createMetadata, createProject, createSheet, makeGeoFeature, makeNode, parseProject, uid,
  type Bounds, type Edge, type Flow, type Geo, type GeoFeature, type Geometry, type Node, type Position, type Project, type Sheet,
} from './model'
import { autosave, filename, openProject, recover, saveExport, saveProject } from './storage'
import { geographyJson, imageAsset, importDiagram, importGeography, readText } from './imports'
import { readPair } from './geometry'
import { demonstration } from './demo'
import type { PictureFormat } from './export'

const GeoCanvas = lazy(() => import('./GeoCanvas'))
const filters = {
  project: '.atlas', geography: '.geojson,.json,.csv,.txt,.tsv,.kml,.gpx', diagram: '.drawio,.xml,.graphml',
  image: 'image/png,image/jpeg,image/webp', raster: 'image/png,image/jpeg,image/webp',
}
type Action = keyof typeof filters
type Dialog = 'coordinates' | 'raster' | 'export' | 'new' | null
type Status = { text: string; error?: boolean }
const getPreference = (key: string) => { try { return localStorage.getItem(key) } catch { return null } }

export default function App() {
  const [language, setLanguage] = useState<'uk' | 'en'>(() => getPreference('atlas-language') === 'en' ? 'en' : 'uk')
  return <Language.Provider value={language}><Editor language={language} chooseLanguage={setLanguage} /></Language.Provider>
}
function Editor({ language, chooseLanguage }: { language:'uk'|'en'; chooseLanguage(value:'uk'|'en'):void }) {
  const t = useText()
  const blank = (mode: Sheet['type'] = 'flow') => createProject(t('Новий проєкт','New project'),
    createSheet(mode, mode === 'flow' ? t('Схема 1','Diagram 1') : t('Карта 1','Map 1'), t('Основний шар','Base layer')))
  const [initial] = useState(() => blank())
  const [project, setProject] = useState(initial)
  const projectRef = useRef(initial)
  const [sheetId, setSheetId] = useState(initial.sheets[0].id)
  const [selected, setSelected] = useState<string[]>([])
  const [layerId, setLayerId] = useState('')
  const [flowTool, setFlowTool] = useState<FlowTool>('select')
  const [geoTool, setGeoTool] = useState<GeoTool>('pan')
  const [pending, setPending] = useState<string | null>(null)
  const [theme, setTheme] = useState(() => getPreference('atlas-theme') === 'light' ? 'light' : 'dark')
  const [zoom, setZoom] = useState(.7)
  const [snapGrid, setSnapGrid] = useState(false)
  const [smartGuides, setSmartGuides] = useState(true)
  const [menu, setMenu] = useState<'file'|'sheets'|null>(null)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [status, setStatus] = useState<Status | null>(null)
  const [recovery, setRecovery] = useState<Project | null>(null)
  const [dirty, setDirty] = useState(false)
  const [auto, setAuto] = useState(false)
  const [search, setSearch] = useState('')
  const [left, showLeft] = useState(true)
  const [right, showRight] = useState(true)
  const [busy, setBusy] = useState(false)
  const [exportKind, setExportKind] = useState<PictureFormat>('png')
  const [quality, setQuality] = useState(2)
  const [mapAsset, setMapAsset] = useState<Awaited<ReturnType<typeof imageAsset>> | null>(null)
  const past = useRef<Project[]>([])
  const future = useRef<Project[]>([])
  const root = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const map = useRef<MapHandle>(null)
  const file = useRef<HTMLInputElement>(null)
  const fileAction = useRef<Action>('project')
  const sheet = project.sheets.find(p => p.id === sheetId) ?? project.sheets[0]
  const layer = sheet.layers.find(l => l.id === layerId) ?? sheet.layers.at(-1)!
  const editable = !layer.locked && layer.visible && layer.opacity > 0
  const isFlow = sheet.type === 'flow'
  const notify = (text: string, error = false) => setStatus({text,error})
  const error = (err: unknown) => notify(err instanceof Error ? err.message : String(err), true)

  useEffect(() => {
    recover().then(setRecovery).catch(() => setStatus({text:'Не вдалося прочитати автозбереження',error:true}))
  }, [])
  useEffect(() => {
    if (!dirty) return
    setAuto(false)
    const timer = setTimeout(() => {
      autosave(project).then(() => { if (projectRef.current === project) setAuto(true) })
        .catch(err => setStatus({text:String(err.message),error:true}))
    }, 650)
    return () => clearTimeout(timer)
  }, [dirty, project])
  useEffect(() => {
    document.documentElement.lang = language
    try { localStorage.setItem('atlas-language',language); localStorage.setItem('atlas-theme',theme) } catch { /* Settings are optional. */ }
  }, [theme, language])
  useEffect(() => {
    if (!status || status.error) return
    const timer = setTimeout(() => setStatus(null), 4800)
    return () => clearTimeout(timer)
  }, [status])
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (!dirty || auto) return
      event.preventDefault()
    }
    window.addEventListener('beforeunload', unload)
    return () => window.removeEventListener('beforeunload', unload)
  }, [dirty, auto])

  function setDocument(value: Project, modified: boolean) {
    projectRef.current = value
    setProject(value)
    setDirty(modified)
  }
  function commit(change: (p: Project) => Project) {
    const current = projectRef.current
    const next = change(current)
    if (next === current) return
    past.current = [...past.current.slice(-59), current]
    future.current = []
    setDocument(next, true)
  }
  function replaceSheet<T extends Sheet>(id: string, type: T['type'], change: (s: T) => T, assets?: Project['assets']) {
    commit(p => ({ ...p, assets: assets ? { ...p.assets, ...assets } : p.assets,
      sheets: p.sheets.map(s => s.id === id && s.type === type ? change(s as T) : s) }))
  }
  function patchCurrent(change: (s: Sheet) => Sheet) {
    commit(p => ({ ...p, sheets:p.sheets.map(s => s.id === sheet.id ? change(s) : s) }))
  }
  function activate(id: string) {
    setSheetId(id); setSelected([]); setPending(null); setLayerId(''); setSearch('')
    setFlowTool('select'); setGeoTool('pan')
  }
  function activateProject(next: Project, recovered = false) {
    setDocument(next, recovered)
    past.current = []; future.current = []
    activate(next.sheets[0].id)
    setRecovery(null); setDialog(null)
  }
  function canReplace() {
    return !dirty || window.confirm(t('Відкрити інший проєкт? Збережіть поточний у файл, щоб не втратити зміни.',
      'Open another project? Save the current project to a file to keep its changes.'))
  }
  function undo(back = true) {
    const list = back ? past.current : future.current
    const old = list.pop()
    if (!old) return
    ;(back ? future.current : past.current).push(projectRef.current)
    setDocument(old,true)
    setPending(null)
  }
  function newSheet(type: Sheet['type']) {
    if (project.sheets.length >= 40) return
    const n = project.sheets.filter(s => s.type === type).length + 1
    const next = createSheet(type,(type === 'flow' ? t('Схема','Diagram') : t('Карта','Map')) + ' ' + n,t('Основний шар','Base layer'))
    commit(p => ({ ...p, sheets:[...p.sheets,next] }))
    activate(next.id)
    setMenu(null)
  }
  function removeSheet() {
    if (project.sheets.length < 2 || !window.confirm(t('Видалити поточний аркуш?', 'Remove the current sheet?'))) return
    const remaining = project.sheets.filter(s => s.id !== sheet.id)
    commit(p => ({ ...p,sheets:p.sheets.filter(s => s.id !== sheet.id) }))
    activate(remaining[0].id)
  }
  async function save() {
    const current = projectRef.current
    setMenu(null)
    try {
      if (await saveProject(current)) {
        if (projectRef.current === current) setDirty(false)
        notify(t('Проєкт збережено','Project saved'))
      }
    } catch (err) { error(err) }
  }
  async function chooseFile(action: Action) {
    setMenu(null)
    if (action === 'project' && !canReplace()) return
    if (action === 'project' && window.atlasDesktop) {
      try {
        const result = await window.atlasDesktop.openProject()
        if (result) { activateProject(parseProject(result.text)); notify(t('Проєкт відкрито','Project opened')) }
      } catch (err) { error(err) }
      return
    }
    fileAction.current = action
    if (!file.current) return
    file.current.accept = filters[action]
    file.current.click()
  }
  async function imported(event: ChangeEvent<HTMLInputElement>) {
    const pick = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!pick) return
    const action = fileAction.current
    try {
      setBusy(true)
      if (action === 'project') {
        activateProject(await openProject(pick))
        notify(t('Проєкт відкрито','Project opened'))
      } else if (action === 'image' || action === 'raster') {
        const image = await imageAsset(pick)
        if (action === 'raster') { setMapAsset(image); setDialog('raster'); return }
        if (!editable || sheet.type !== 'flow') return
        const key = uid()
        const shape = makeNode('image',layer.id,sourceIndex(sheet.nodes.length,4,130),sourceIndex(sheet.nodes.length,3,110),'')
        shape.assetId = key
        shape.h = Math.max(20, Math.min(340, Math.round(shape.w / image.ratio)))
        replaceSheet<Flow>(sheet.id,'flow',s => ({ ...s,nodes:[...s.nodes,shape] }),{[key]:image.asset})
        setSelected([shape.id]); setFlowTool('select')
        notify(t('Зображення додано','Image added'))
      } else {
        const raw = await readText(pick)
        if (action === 'diagram') {
          const base = createSheet('flow',pick.name,t('Основний шар','Base layer')) as Flow
          const sheets = importDiagram(raw,pick.name,base)
          if (sheets.length + projectRef.current.sheets.length > 40) throw new Error(t('Ліміт — 40 аркушів','Limit is 40 sheets'))
          commit(p => ({ ...p,sheets:[...p.sheets,...sheets] }))
          activate(sheets[0].id)
          notify(t('Схему імпортовано','Diagram imported'))
        } else if (sheet.type === 'geo') {
          const importedLayer = createLayer(pick.name.slice(0,200))
          const items = await importGeography(raw,pick.name,importedLayer.id)
          if (sheet.layers.length >= 80 || sheet.features.length + items.length > 8000) throw new Error(t('Перевищено ліміт об’єктів або шарів','Feature or layer limit exceeded'))
          replaceSheet<Geo>(sheet.id,'geo',s => ({ ...s,layers:[...s.layers,importedLayer],features:[...s.features,...items] }))
          setLayerId(importedLayer.id); setSelected([])
          requestAnimationFrame(() => map.current?.fit())
          notify(t('Імпортовано об’єктів: ','Features imported: ') + items.length)
        }
      }
    } catch (err) { error(err) } finally { setBusy(false) }
  }
  function place(kind: Node['kind'], point: { x:number;y:number }) {
    if (sheet.type !== 'flow' || !editable || sheet.nodes.length >= 4000) return
    const labels = { rect:t('Блок','Process'),round:t('Початок / кінець','Start / end'),
      ellipse:t('Подія','Event'),diamond:t('Умова?','Condition?'),text:t('Текст','Text'),line:'',image:'' }
    const node = makeNode(kind,layer.id,Math.round(point.x),Math.round(point.y),labels[kind])
    node.x = Math.max(0,Math.min(sheet.width-node.w,node.x))
    node.y = Math.max(0,Math.min(sheet.height-node.h,node.y))
    replaceSheet<Flow>(sheet.id,'flow',s => ({ ...s,nodes:[...s.nodes,node] }))
    setSelected([node.id]); setFlowTool('select')
  }
  function link(id: string) {
    if (sheet.type !== 'flow' || !editable || id === pending || sheet.edges.length >= 8000) return
    if (!pending) { setPending(id); setSelected([id]); return }
    if (!sheet.nodes.some(n => n.id === pending)) { setPending(id); return }
    const edge: Edge = { id:uid(),from:pending,to:id,layerId:layer.id,label:'',route:'orthogonal',arrow:true,
      stroke:'#345867',meta:createMetadata() }
    replaceSheet<Flow>(sheet.id,'flow',s => ({ ...s,edges:[...s.edges,edge] }))
    setPending(null); setSelected([edge.id]); setFlowTool('select')
  }
  function patchItem(id: string, patch: Partial<Node> | Partial<Edge> | Partial<GeoFeature>) {
    const editing = (entry: Node | Edge | GeoFeature) => entry.id === id && !sheet.layers.find(l => l.id === entry.layerId)?.locked
    patchCurrent(s => s.type === 'flow' ? { ...s,nodes:s.nodes.map(n => editing(n) ? { ...n,...patch as Partial<Node> } : n),
      edges:s.edges.map(e => editing(e) ? { ...e,...patch as Partial<Edge> } : e) }
      : { ...s,features:s.features.map(f => editing(f) ? { ...f,...patch as Partial<GeoFeature> } : f) })
  }
  function fitSelectedText() {
    if(sheet.type!=='flow')return
    const editable=new Set(sheet.layers.filter(l=>l.visible&&!l.locked&&l.opacity>0).map(l=>l.id))
    const patches=new Map<string,Partial<Node>>()
    let overflow=false
    try {
      for(const n of sheet.nodes.filter(n=>selected.includes(n.id)&&editable.has(n.layerId)&&n.kind!=='image'&&n.kind!=='line')){
        const fitted=fitTextBox(n.label,n,n.kind,text=>measureNodeText(n,text),{maxWidth:Math.max(n.w,600)})
        if(fitted.w!==n.w||fitted.h!==n.h)patches.set(n.id,{w:fitted.w,h:fitted.h})
        overflow ||= fitted.overflow
      }
      patchNodes(patches)
      if(overflow)notify(t('Частина тексту не вміщується','Some text does not fit'),true)
    } catch(err){error(err)}
  }
  function patchNodes(patches: Map<string, Partial<Node>>) {
    if(sheet.type!=='flow'||!patches.size)return
    replaceSheet<Flow>(sheet.id,'flow',s=>{
      const editable = new Set(s.layers.filter(l=>l.visible&&!l.locked&&l.opacity>0).map(l=>l.id))
      if([...patches.keys()].some(id=>!s.nodes.some(n=>n.id===id&&editable.has(n.layerId))))return s
      return {...s,nodes:s.nodes.map(n=>patches.has(n.id)?{...n,...patches.get(n.id)!}:n)}
    })
  }
  function remove() {
    const locked = new Set(sheet.layers.filter(l => l.locked).map(l => l.id))
    const allowed = (v: { id:string;layerId:string }) => !locked.has(v.layerId) && selected.includes(v.id)
    if (isFlow && ![...sheet.nodes,...sheet.edges].some(allowed) || sheet.type === 'geo' && !sheet.features.some(allowed)) return
    patchCurrent(v => {
      if (v.type === 'geo') return { ...v,features:v.features.filter(f=>!allowed(f)) }
      const protectedNodes = new Set(v.edges.filter(e=>locked.has(e.layerId)).flatMap(e=>[e.from,e.to]))
      const nodes = v.nodes.filter(n => !allowed(n) || protectedNodes.has(n.id))
      const ids = new Set(nodes.map(n=>n.id))
      return { ...v,nodes,edges:v.edges.filter(e=>!allowed(e) && ids.has(e.from) && ids.has(e.to)) }
    })
    setSelected([]); setPending(null)
  }
  function addGeo(shape: Geometry, title = '') {
    if (sheet.type !== 'geo' || !editable || sheet.features.length >= 8000) return
    if (shape.type === 'Circle' && (shape.radius <= 0 || shape.radius > 2_000_000)) {
      notify(t('Очікується радіус від 0 до 2 000 км','Radius must be between 0 and 2,000 km'),true)
      return
    }
    const feature = makeGeoFeature(layer.id,shape,title)
    replaceSheet<Geo>(sheet.id,'geo',s => ({ ...s,features:[...s.features,feature] }))
    setGeoTool('pan'); setSelected([feature.id])
  }
  function moveLayer(step: number) {
    patchCurrent(s => {
      const list = [...s.layers], a = list.findIndex(l=>l.id===layer.id), b = a + step
      if (b < 0 || b >= list.length) return s
      const [item] = list.splice(a,1)
      list.splice(b,0,item)
      return { ...s,layers:list }
    })
  }
  function removeLayer() {
    if (sheet.layers.length < 2 || layer.locked) return
    if (sheet.type === 'flow') {
      const included = new Set(sheet.nodes.filter(n => n.layerId === layer.id).map(n => n.id))
      const locked = new Set(sheet.layers.filter(l => l.locked).map(l => l.id))
      if (sheet.edges.some(e => locked.has(e.layerId) && (included.has(e.from) || included.has(e.to)))) {
        notify(t('Є з’єднання на заблокованому шарі.','A connector is on a locked layer.'),true)
        return
      }
    }
    if (!window.confirm(t('Видалити шар та його вміст?', 'Remove this layer and its contents?'))) return
    patchCurrent(s => {
      const layers = s.layers.filter(l=>l.id!==layer.id)
      if (s.type === 'geo') return { ...s,layers,features:s.features.filter(f=>f.layerId!==layer.id),
        rasters:s.rasters.filter(r=>r.layerId!==layer.id) }
      const nodes = s.nodes.filter(n=>n.layerId!==layer.id)
      const ids = new Set(nodes.map(n=>n.id))
      return { ...s,layers,nodes,edges:s.edges.filter(e=>e.layerId!==layer.id && ids.has(e.from) && ids.has(e.to)) }
    })
    setLayerId(''); setSelected([]); setPending(null)
  }
  function align(mode: ArrangeMode = 'top') {
    if (sheet.type !== 'flow') return
    const layers = new Set(sheet.layers.filter(l=>!l.locked&&l.visible&&l.opacity>0).map(l=>l.id))
    const nodes = sheet.nodes.filter(n=>selected.includes(n.id)&&layers.has(n.layerId))
    if (nodes.length < 2) return
    try {
      const arranged=arrangeGeometry(nodes.map(n=>({id:n.id,geometry:{x:n.x,y:n.y,w:n.w,h:n.h}})),mode)
      for(const g of arranged.values()) if(Math.abs(g.x)>100000||Math.abs(g.y)>100000) throw new Error(t('За межами полотна','Outside canvas limits'))
      replaceSheet<Flow>(sheet.id,'flow',s=>({...s,nodes:s.nodes.map(n=>arranged.has(n.id)?{...n,...arranged.get(n.id)!}:n)}))
    } catch(err) { error(err) }
  }
  function stack(direction: StackDirection) {
    if(sheet.type!=='flow') return
    const layers=new Set(sheet.layers.filter(l=>!l.locked&&l.visible&&l.opacity>0).map(l=>l.id))
    const ids=sheet.nodes.filter(n=>selected.includes(n.id)&&layers.has(n.layerId)).map(n=>n.id)
    if(!ids.length)return
    try {const nodes=reorderLayer(sheet.nodes,ids,direction);replaceSheet<Flow>(sheet.id,'flow',s=>({...s,nodes}))}catch(err){error(err)}
  }
  async function layout() {
    if (sheet.type !== 'flow') return
    try {
      const { autoLayout } = await import('./layout')
      replaceSheet<Flow>(sheet.id,'flow',autoLayout)
      notify(t('Компонування застосовано','Layout applied'))
    } catch (err) { error(err) }
  }
  async function exportCurrent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const keep = exportKind
    setBusy(true)
    try {
      const image = sheet.type === 'flow' ? svg.current : await map.current?.snapshot(quality)
      if (!image) throw new Error(t('Аркуш ще завантажується','Sheet is still loading'))
      const { exportPicture } = await import('./export')
      if (await exportPicture(keep,projectRef.current,sheet.name,image,quality)) {
        setDialog(null); notify(t('Експорт завершено','Export complete'))
      }
    } catch (err) { error(err) } finally { setBusy(false) }
  }
  function changeMapView(center: Position, z: number) {
    const current = projectRef.current
    const existing = current.sheets.find(s=>s.id===sheet.id)
    if (!existing || existing.type !== 'geo' || (existing.center[0]===center[0] && existing.center[1]===center[1] && existing.zoom===z)) return
    setDocument({ ...current, sheets:current.sheets.map(s=>s.id===existing.id ? { ...existing,center,zoom:z } : s) },true)
  }
  function coordinates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    try {
      const coord = readPair(String(form.get('coordinates')))
      addGeo({type:'Point',coordinates:coord},String(form.get('label') ?? ''))
      setDialog(null)
      requestAnimationFrame(() => map.current?.fit())
    } catch (err) { error(err) }
  }
  function addRaster(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sheet.type !== 'geo' || !mapAsset || sheet.layers.length >= 80 || sheet.rasters.length >= 12) return
    const form = new FormData(event.currentTarget)
    const values = ['west','south','east','north'].map(key => Number(String(form.get(key)).replace(',','.'))) as Bounds
    const [w,s,e,n] = values
    if (!values.every(Number.isFinite) || w < -180 || e > 180 || s < -85 || n > 85 || w >= e || s >= n) {
      notify(t('Перевірте межі растра у WGS 84','Check raster bounds in WGS 84'),true); return
    }
    const rasterLayer = createLayer(mapAsset.asset.name)
    const key = uid()
    const entry = {id:uid(),layerId:rasterLayer.id,assetId:key,bbox:values}
    replaceSheet<Geo>(sheet.id,'geo',s => ({
      ...s,layers:[rasterLayer,...s.layers],rasters:[...s.rasters,entry],
    }),{[key]:mapAsset.asset})
    setMapAsset(null); setDialog(null); requestAnimationFrame(() => map.current?.fit())
  }
  function searchText(text: string) {
    setSearch(text)
    const q = text.trim().toLowerCase()
    const list = isFlow ? [...sheet.nodes,...sheet.edges] : sheet.features
    const visible = new Set(sheet.layers.filter(l=>l.visible && l.opacity>0).map(l=>l.id))
    setSelected(q ? list.filter(item=>visible.has(item.layerId) &&
      [item.label,item.meta.source,item.meta.notes,item.meta.category].some(value=>value.toLowerCase().includes(q))).map(item=>item.id) : [])
  }
  useEffect(() => {
    function keyboard(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (busy) return
        setDialog(null); setMenu(null); setPending(null); setFlowTool('select'); setGeoTool('pan')
        return
      }
      if (dialog || busy) return
      const mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase()
      if (mod && key === 's') { e.preventDefault(); void save(); return }
      if (mod && key === 'o') { e.preventDefault(); void chooseFile('project'); return }
      const target = e.target as HTMLElement | null
      if (target?.matches('input,textarea,select,[contenteditable]')) return
      if (mod && key === 'z') { e.preventDefault(); undo(!e.shiftKey) }
      if (mod && key === 'y') { e.preventDefault(); undo(false) }
      if (e.key === 'Delete') remove()
    }
    window.addEventListener('keydown',keyboard)
    return () => window.removeEventListener('keydown',keyboard)
  })

  const flowTools: [FlowTool,string,ReactNode][] = [
    ['select',t('Вибір','Select'),<MousePointer2 />],['rect',t('Блок','Process block'),<Square />],
    ['round',t('Початок / кінець','Start / end'),<RectangleHorizontal />],['diamond',t('Умова','Decision'),<Diamond />],
    ['ellipse',t('Подія','Event'),<Circle />],['text',t('Текст','Text'),<TextCursorInput />],
    ['line',t('Лінія','Line'),<Minus />],['connect',t('З’єднання','Connector'),<GitBranch />],
  ]
  const geoTools: [GeoTool,string,ReactNode][] = [
    ['pan',t('Панорама','Pan'),<Hand />],['Point',t('Точка','Point'),<MapPin />],
    ['LineString',t('Маршрут','Route'),<Route />],['Polygon',t('Полігон','Polygon'),<Shapes />],['Circle',t('Окружність','Circle'),<Circle />],
  ]
  const count = isFlow ? sheet.nodes.length + sheet.edges.length : sheet.features.length + sheet.rasters.length
  const popupButton = (icon: ReactNode, label: string, act: () => void, suffix?: string, disabled?: boolean) =>
    <button type="button" className="popup-row" onClick={act} disabled={disabled}>{icon}<span>{label}</span>{suffix && <kbd>{suffix}</kbd>}</button>
  return <div ref={root} className={'app ' + theme} onPointerDown={e => { if (!(e.target as HTMLElement).closest?.('[data-menu]')) setMenu(null) }}>
    <input type="file" ref={file} hidden onChange={imported} />
    <header className="top">
      <div className="brand"><div className="brand-symbol"><Compass strokeWidth={1.5} /></div><strong>ATLAS</strong><span>Studio</span></div>
      <div className="main-actions">
        <div className="menu-host" data-menu>
          <button type="button" className="plain navbutton" aria-expanded={menu==='file'} onClick={()=>setMenu(menu==='file'?null:'file')}>
            {t('Файл','File')} <ChevronDown />
          </button>
          {menu === 'file' && <div className="popup">
            {popupButton(<File />,t('Новий проєкт','New project'),()=>{setMenu(null);if(canReplace())setDialog('new')})}
            {popupButton(<FolderOpen />,t('Відкрити .atlas','Open .atlas'),()=>void chooseFile('project'),'Ctrl+O')}
            {popupButton(<Save />,t('Зберегти .atlas','Save .atlas'),()=>void save(),'Ctrl+S')}
            {popupButton(<ArrowDownToLine />,t('Експорт аркуша','Export sheet'),()=>{setDialog('export');setMenu(null)})}
            <hr />
            {popupButton(<Workflow />,t('Демо-проєкт','Demo project'),()=>{setMenu(null);if(canReplace())activateProject(demonstration(language==='uk'))})}
            {recovery && popupButton(<Undo2 />,t('Відновити автозбереження','Restore autosave'),()=>{setMenu(null);if(canReplace())activateProject(recovery,true)})}
          </div>}
        </div>
        <IconButton icon={<FolderOpen />} label={t('Відкрити проєкт','Open project')} onClick={()=>void chooseFile('project')} />
        <IconButton icon={<Save />} label={t('Зберегти проєкт','Save project')} onClick={()=>void save()} />
        <span className="divider" />
        <IconButton icon={<Undo2 />} label={t('Скасувати дію','Undo')} disabled={!past.current.length} onClick={()=>undo()} />
        <IconButton icon={<Redo2 />} label={t('Повторити дію','Redo')} disabled={!future.current.length} onClick={()=>undo(false)} />
      </div>
      <div className="project-heading">
        <input aria-label={t('Назва проєкту','Project title')} maxLength={200} key={project.title}
          defaultValue={project.title} onBlur={e=>{const name=e.currentTarget.value.trim();if(name && name!==project.title)commit(p=>({...p,title:name}))}}
          onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}} />
        {dirty && <i title={t('Є зміни','Modified')} />}
      </div>
      <div className="top-end">
        <IconButton icon={theme==='dark'?<Sun />:<Moon />} label={t('Змінити тему','Switch theme')}
          onClick={()=>setTheme(theme==='dark'?'light':'dark')} />
        <button type="button" className="plain language" aria-label={t('English interface','Український інтерфейс')}
          onClick={()=>chooseLanguage(language==='uk'?'en':'uk')}>{language==='uk'?'UA':'EN'}</button>
        <button type="button" className="primary export-top" disabled={busy} onClick={()=>setDialog('export')}><ArrowDownToLine />{t('Експорт','Export')}</button>
      </div>
    </header>
    <div className="sheet-strip">
      <IconButton icon={left?<PanelLeftClose />:<PanelLeftOpen />} label={t('Панель інструментів','Tools panel')} pressed={left} onClick={()=>showLeft(!left)} />
      <div className="sheet-tabs" role="tablist" aria-label={t('Аркуші','Sheets')}>
        {project.sheets.map(s=><button role="tab" type="button" key={s.id} aria-selected={s.id===sheet.id} onClick={()=>activate(s.id)}>
          {s.type==='flow'?<Workflow />:<MapIcon />}<span>{s.name}</span></button>)}
      </div>
      <div className="menu-host" data-menu>
        <IconButton icon={<Plus />} label={t('Додати аркуш','Add sheet')} pressed={menu==='sheets'} disabled={project.sheets.length>=40}
          onClick={()=>setMenu(menu==='sheets'?null:'sheets')} />
        {menu==='sheets' && <div className="popup">
          {popupButton(<Workflow />,t('Новий аркуш FLOW','New FLOW sheet'),()=>newSheet('flow'))}
          {popupButton(<MapIcon />,t('Новий аркуш GEO','New GEO sheet'),()=>newSheet('geo'))}
        </div>}
      </div>
      <div className="strip-end">
        <label className="search"><Search /><input value={search} onChange={e=>searchText(e.target.value)}
          placeholder={t('Пошук на аркуші','Search sheet')} aria-label={t('Пошук на аркуші','Search sheet')} /></label>
        <IconButton icon={right?<PanelRightClose />:<PanelRightOpen />} label={t('Панель властивостей','Properties panel')} pressed={right} onClick={()=>showRight(!right)} />
      </div>
    </div>
    <div className={'work ' + (left?'':'no-left ') + (right?'':'no-right')}>
      {left && <aside className="tools">
        <div className="mode-title"><div className="mode-icon">{isFlow?<Workflow />:<MapIcon />}</div>
          <div><h1>{isFlow?'FLOW':'GEO'}</h1><span>{isFlow?t('Редактор схем','Diagram editor'):t('Картографія','Map editor')}</span></div>
        </div>
        <div className="tool-group"><h2>{t('Інструменти','Tools')}</h2>
          {isFlow ? flowTools.map(([key, label, icon]) => <button type="button" key={key} className={'tool '+(flowTool===key?'active':'')}
            aria-pressed={flowTool===key} disabled={!editable && key!=='select'} onClick={()=>{setFlowTool(key);setPending(null)}}>
            {icon}<span>{label}</span></button>)
            : geoTools.map(([key,label,icon])=><button type="button" className={'tool '+(geoTool===key?'active':'')} key={key}
              aria-pressed={geoTool===key} disabled={!editable&&key!=='pan'} onClick={()=>setGeoTool(key)}>
              {icon}<span>{label}</span></button>)}
        </div>
        {isFlow && <div className="tool-group"><h2>{t('Розташування','Arrange')}</h2>
          <label><input type="checkbox" checked={snapGrid} onChange={e=>setSnapGrid(e.target.checked)} /> {t('Прив’язка до сітки','Snap to grid')}</label>
          <label><input type="checkbox" checked={smartGuides} onChange={e=>setSmartGuides(e.target.checked)} /> {t('Розумні напрямні','Smart guides')}</label>
          <button type="button" className="tool" disabled={!selected.length} onClick={fitSelectedText}><Scaling />{t('Розмір під текст','Fit to text')}</button>
          <select aria-label={t('Вирівнювання','Alignment')} value="" disabled={selected.length<2}
            onChange={e=>{if(e.target.value)align(e.target.value as ArrangeMode)}}>
            <option value="">{t('Вирівняти…','Align…')}</option>
            <option value="left">{t('Ліворуч','Left')}</option>
            <option value="center">{t('Центр по горизонталі','Horizontal center')}</option>
            <option value="right">{t('Праворуч','Right')}</option>
            <option value="top">{t('Зверху','Top')}</option>
            <option value="middle">{t('Центр по вертикалі','Vertical center')}</option>
            <option value="bottom">{t('Знизу','Bottom')}</option>
            <option value="horizontal" disabled={selected.length<3}>{t('Рівні інтервали по горизонталі','Equal horizontal gaps')}</option>
            <option value="vertical" disabled={selected.length<3}>{t('Рівні інтервали по вертикалі','Equal vertical gaps')}</option>
          </select>
          <select aria-label={t('Порядок об’єктів','Object order')} value="" disabled={!selected.length}
            onChange={e=>{if(e.target.value)stack(e.target.value as StackDirection)}}>
            <option value="">{t('Змінити порядок…','Change order…')}</option>
            <option value="front">{t('На передній план','Bring to front')}</option>
            <option value="forward">{t('На один крок вперед','Bring forward')}</option>
            <option value="backward">{t('На один крок назад','Send backward')}</option>
            <option value="back">{t('На задній план','Send to back')}</option>
          </select>
        </div>}
        <div className="tool-group"><h2>{t('Імпорт','Import')}</h2>
          {isFlow ? <>
            <button type="button" className="tool" disabled={!editable||busy} onClick={()=>void chooseFile('image')}><Image />{t('Зображення','Image')}</button>
            <button type="button" className="tool" disabled={busy} onClick={()=>void chooseFile('diagram')}><Workflow />Draw.io / GraphML</button>
          </> : <>
            <button type="button" className="tool" disabled={!editable||busy} onClick={()=>setDialog('coordinates')}><Crosshair />{t('Координати','Coordinates')}</button>
            <button type="button" className="tool" disabled={busy} onClick={()=>void chooseFile('geography')}><Layers />{t('Геодані','Geodata')}</button>
            <button type="button" className="tool" disabled={busy} onClick={()=>void chooseFile('raster')}><Image />{t('Локальний растр','Local raster')}</button>
          </>}
        </div>
        {left && <div className="tool-bottom">
          <button className="plain link-button" type="button" onClick={()=>{if(canReplace())activateProject(demonstration(language==='uk'))}}>
            {t('Демо-проєкт','Demo project')} <MoveUpRight /></button>
        </div>}
      </aside>}
      <main className="workspace">
        <div className="workbar">
          <div className="sheet-title"><Field label={t('Назва аркуша','Sheet title')} value={sheet.name} onEdit={s=>s.trim()&&patchCurrent(v=>({...v,name:s.trim().slice(0,200)}))} /></div>
          <div className="workbar-tools">
            {isFlow ? <>
              <IconButton icon={<Workflow />} label={t('Скомпонувати схему','Auto layout')} onClick={()=>void layout()} disabled={sheet.nodes.length<2} />
              <IconButton icon={<Scaling />} label={t('Вирівняти по верхньому краю','Align top')} onClick={()=>align()} disabled={selected.length<2} />
            </> : <>
              <IconButton icon={<LocateFixed />} label={t('Показати всі геодані','Fit geodata')} onClick={()=>map.current?.fit()} disabled={!count} />
              <IconButton icon={<Layers />} label={t('Легенда','Legend')} pressed={sheet.legend}
                onClick={()=>replaceSheet<Geo>(sheet.id,'geo',s=>({...s,legend:!s.legend}))} />
              <IconButton icon={<ArrowRight />} label={t('Експортувати GeoJSON','Export GeoJSON')} disabled={!sheet.features.length}
                onClick={()=>{void saveExport(new Blob([geographyJson(sheet.features)],{type:'application/geo+json'}),filename(sheet.name)+'.geojson').catch(error)}} />
            </>}
            <IconButton icon={<Trash2 />} label={t('Видалити виділене','Delete selection')} disabled={!selected.length} onClick={remove} />
            <IconButton icon={<X />} label={t('Видалити аркуш','Remove sheet')} disabled={project.sheets.length<2} onClick={removeSheet} />
          </div>
        </div>
        <div className="stage">
          {isFlow ? <FlowCanvas key={sheet.id} svgRef={svg} sheet={sheet} assets={project.assets} zoom={zoom}
            selected={selected} select={setSelected} tool={flowTool} pending={pending} place={place} link={link} changeNodes={patchNodes} snapGrid={snapGrid} smartGuides={smartGuides} />
            : <Suspense fallback={<div className="loading">{t('Завантаження карти…','Loading map…')}</div>}>
                <GeoCanvas key={sheet.id} mapRef={map} sheet={sheet} assets={project.assets} tool={geoTool}
                  selected={selected} select={setSelected} add={addGeo} view={changeMapView} />
              </Suspense>}
          {!count && (isFlow ? flowTool==='select' : geoTool==='pan') && <div className="stage-help">
            {isFlow?<Workflow />:<MapIcon />}
            <strong>{isFlow?t('Порожній аркуш','Blank sheet'):t('Локальна карта','Local map')}</strong>
            <p>{isFlow?t('Виберіть інструмент і клацніть на полотні.','Choose a tool and click the canvas.')
              :t('Імпортуйте геодані або додайте локальну підкладку.','Import geodata or add a local basemap.')}</p>
          </div>}
          {recovery && !dirty && <div className="recovery">
            <button type="button" className="secondary" onClick={()=>activateProject(recovery,true)}>{t('Відновити попередній сеанс','Restore previous session')}</button>
            <IconButton icon={<X />} label={t('Закрити підказку','Dismiss recovery prompt')} onClick={()=>setRecovery(null)} />
          </div>}
        </div>
        <div className="work-footer">
          <span>{isFlow && flowTool==='connect' ? pending?t('Виберіть кінцевий блок','Select the end node'):t('Виберіть початковий блок','Select the start node')
            : !isFlow && (geoTool==='LineString'||geoTool==='Polygon') ? t('Подвійний клік завершує малювання','Double-click to finish drawing')
            : selected.length ? t('Виділено','Selected')+' '+selected.length : t('Об’єктів','Objects')+' '+count}</span>
          {isFlow && <div className="zoom">
            <IconButton icon={<Minus />} label={t('Зменшити масштаб','Zoom out')} disabled={zoom<=.3} onClick={()=>setZoom(Math.max(.3,zoom-.1))} />
            <button type="button" className="plain zoom-label" title={t('Масштаб 100%','Reset to 100%')} onClick={()=>setZoom(1)}>{Math.round(zoom*100)}%</button>
            <IconButton icon={<Plus />} label={t('Збільшити масштаб','Zoom in')} disabled={zoom>=2} onClick={()=>setZoom(Math.min(2,zoom+.1))} />
          </div>}
          {!isFlow && <span>WGS 84 · {sheet.center[1].toFixed(4)}, {sheet.center[0].toFixed(4)}</span>}
        </div>
      </main>
      {right && <Inspect sheet={sheet} layer={layer} selected={selected} search={search} selectLayer={id=>{setLayerId(id);setPending(null)}}
        patchLayer={(id,patch)=>patchCurrent(s=>({...s,layers:s.layers.map(l=>l.id===id?{...l,...patch}:l)}))}
        addLayer={()=>{const fresh=createLayer(t('Шар','Layer')+' '+(sheet.layers.length+1));patchCurrent(s=>({...s,layers:[...s.layers,fresh]}));setLayerId(fresh.id)}}
        deleteLayer={removeLayer} moveLayer={moveLayer} patchItem={patchItem} />}
    </div>
    <footer className="statusbar">
      <span><i />{t('Автономний режим','Offline mode')}</span>
      <span>{busy ? t('Обробка…','Working…') : dirty ? auto ? t('Автозбереження виконано','Recovery snapshot saved')
        : t('Незбережені зміни','Unsaved changes') : t('Готово','Ready')}</span>
      <span className="version">ATLAS 0.2</span>
    </footer>
    {dialog && <div className="modal-backdrop" onPointerDown={e=>{if(e.target===e.currentTarget&&!busy)setDialog(null)}}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-header"><h2 id="modal-title">{dialog==='new'?t('Новий проєкт','New project')
          :dialog==='raster'?t('Прив’язка локального растра','Local raster placement')
          :dialog==='coordinates'?t('Додати координати','Add coordinates'):t('Експорт аркуша','Export sheet')}</h2>
          <IconButton icon={<X />} label={t('Закрити','Close')} disabled={busy} onClick={()=>setDialog(null)} /></div>
        {dialog==='new' && <div className="new-choices">
          <button type="button" className="secondary" onClick={()=>activateProject(blank('flow'))}><Workflow />FLOW</button>
          <button type="button" className="secondary" onClick={()=>activateProject(blank('geo'))}><MapIcon />GEO</button>
        </div>}
        {dialog==='coordinates' && <form onSubmit={coordinates}>
          <label className="field">{t('Широта, довгота','Latitude, longitude')}<input name="coordinates" placeholder="50.3211, 26.8756" autoFocus required />
            <small>50.3211, 26.8756 · 501916N 0265232E</small></label>
          <label className="field">{t('Підпис','Label')}<input name="label" maxLength={500} /></label>
          <button className="primary" type="submit"><Plus />{t('Додати точку','Add point')}</button>
        </form>}
        {dialog==='raster' && <form onSubmit={addRaster}>
          <p>{mapAsset?.asset.name}</p>
          <p className="small-note">{t('Введіть відомі межі зображення у WGS 84, десяткові градуси.','Enter the known image bounds in WGS 84, decimal degrees.')}</p>
          <div className="field-grid">
            {([['west',t('Захід','West')],['south',t('Південь','South')],['east',t('Схід','East')],['north',t('Північ','North')]] as const)
              .map(([name,title])=><label key={name} className="field">{title}<input name={name} inputMode="decimal" required /></label>)}
          </div>
          <button className="primary" type="submit"><Plus />{t('Додати підкладку','Add basemap')}</button>
        </form>}
        {dialog==='export' && <form onSubmit={exportCurrent}>
          <label className="field">{t('Формат','Format')}<select aria-label={t('Формат','Format')} value={exportKind} onChange={e=>setExportKind(e.target.value as PictureFormat)}>
            <option value="png">PNG</option><option value="svg">SVG</option><option value="pdf">PDF</option><option value="html">HTML</option>
          </select></label>
          {(exportKind==='png'||exportKind==='pdf'||!isFlow) && <label className="field">{t('Роздільність','Resolution')}
            <select aria-label={t('Роздільність','Resolution')} value={quality} onChange={e=>setQuality(Number(e.target.value))}><option value={1}>1×</option><option value={2}>2×</option><option value={3}>3×</option></select>
          </label>}
          <button className="primary" type="submit" disabled={busy}><ArrowDownToLine />{t('Зберегти аркуш','Save sheet')}</button>
        </form>}
      </section>
    </div>}
    {status && <div className={'toast '+(status.error?'error':'')} role={status.error?'alert':'status'}>
      {!status.error && <Check />}<span>{status.text}</span><IconButton icon={<X />} label={t('Закрити сповіщення','Dismiss notification')} onClick={()=>setStatus(null)} />
    </div>}
  </div>
}
function sourceIndex(index: number, columns: number, step: number) { return 48 + (index % columns) * step }
