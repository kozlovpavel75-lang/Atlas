import { useState } from 'react'
import { ChevronDown, ChevronUp, Eye, EyeOff, Lock, LockOpen, Plus, Trash2 } from 'lucide-react'
import { useText } from './language'
import { measureGeometry } from './geometry'
import type { Edge, GeoFeature, Layer, Metadata, Node, Sheet } from './model'

export function Field({ label, value, onEdit, type = 'text', disabled = false }: {
  label: string; value: string | number; onEdit(value: string): void; type?: string; disabled?: boolean
}) {
  return <label className="field">{label}<input key={String(value)} aria-label={label} type={type} disabled={disabled} defaultValue={value}
    onBlur={e => { if (e.currentTarget.value !== String(value)) onEdit(e.currentTarget.value) }}
    onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} /></label>
}
export const IconButton = ({ icon, label, onClick, pressed, disabled, extra = '' }: {
  icon: React.ReactNode; label: string; onClick(): void; pressed?: boolean; disabled?: boolean; extra?: string
}) => <button type="button" className={'icon-button ' + extra} title={label} aria-label={label} aria-pressed={pressed}
  disabled={disabled} onClick={onClick}>{icon}</button>

type Item = Node | Edge | GeoFeature
interface Props {
  sheet: Sheet; layer: Layer; selected: string[]; selectLayer(id: string): void
  patchLayer(id: string, update: Partial<Layer>): void; addLayer(): void; deleteLayer(): void; moveLayer(step: number): void
  patchItem(id:string, patch: Partial<Node> | Partial<Edge> | Partial<GeoFeature>): void
  search: string
}
export default function Inspect(props: Props) {
  const t = useText()
  const [tab, setTab] = useState<'layers' | 'properties' | 'sources'>('layers')
  const { sheet, layer, selected, patchItem } = props
  const items = sheet.type === 'flow' ? [...sheet.nodes, ...sheet.edges] : sheet.features
  const item: Item | undefined = items.find(i => i.id === selected[0])
  const locked = item ? sheet.layers.find(l => l.id === item.layerId)?.locked : false
  const patch = (value: Partial<Node> | Partial<Edge> | Partial<GeoFeature>) => item && patchItem(item.id, value)
  const meta = (key: keyof Metadata, value: string) => item && patch({ meta: { ...item.meta, [key]: value } })
  const measurement = item && 'geometry' in item ? measureGeometry(item.geometry) : null
  const setNumber = (key: 'x'|'y'|'w'|'h', value: string) => {
    if (!value.trim() || !Number.isFinite(Number(value))) return
    const min = key === 'w' || key === 'h' ? 20 : -100000
    const max = key === 'w' || key === 'h' ? 10000 : 100000
    patch({ [key]: Math.max(min, Math.min(max, Number(value))) })
  }
  return <aside className="inspector">
    <div className="pane-tabs" role="tablist" aria-label={t('Інспектор', 'Inspector')}>
      {([['layers',t('Шари','Layers')],['properties',t('Властивості','Properties')],['sources',t('Джерела','Sources')]] as const).map(([name,title]) =>
        <button key={name} type="button" role="tab" aria-selected={tab === name} onClick={() => setTab(name)}>{title}</button>)}
    </div>
    {tab === 'layers' ? <div className="pane-scroll">
      <div className="pane-title"><h2>{t('Шари аркуша','Sheet layers')}</h2>
        <IconButton label={t('Додати шар','Add layer')} icon={<Plus />} disabled={sheet.layers.length >= 80} onClick={props.addLayer} /></div>
      <div className="layer-list">
        {sheet.layers.slice().reverse().map(l => <div className={'layer-row' + (l.id === layer.id ? ' active' : '')} key={l.id}>
          <button type="button" className="layer-name" aria-pressed={l.id === layer.id} onClick={() => props.selectLayer(l.id)}>
            <i />{l.name}
          </button>
          <IconButton icon={l.visible ? <Eye /> : <EyeOff />} label={l.name + ' · ' + (l.visible ? t('Приховати','Hide') : t('Показати','Show'))}
            onClick={() => props.patchLayer(l.id, { visible: !l.visible })} />
          <IconButton icon={l.locked ? <Lock /> : <LockOpen />} label={l.name + ' · ' + (l.locked ? t('Розблокувати','Unlock') : t('Заблокувати','Lock'))}
            onClick={() => props.patchLayer(l.id,{locked:!l.locked})} />
        </div>)}
      </div>
      <div className="layer-actions">
        <IconButton label={t('Підняти шар','Raise layer')} icon={<ChevronUp />} disabled={layer.id === sheet.layers.at(-1)?.id} onClick={() => props.moveLayer(1)} />
        <IconButton label={t('Опустити шар','Lower layer')} icon={<ChevronDown />} disabled={layer.id === sheet.layers[0].id} onClick={() => props.moveLayer(-1)} />
        <IconButton label={t('Видалити шар','Delete layer')} icon={<Trash2 />}
          disabled={sheet.layers.length < 2 || layer.locked} onClick={props.deleteLayer} />
      </div>
      <div className="inspector-section">
        <Field label={t('Назва шару','Layer name')} value={layer.name} onEdit={value => value.trim() && props.patchLayer(layer.id,{name:value.trim().slice(0,200)})} />
        <label className="field">{t('Непрозорість шару','Layer opacity')} <output>{Math.round(layer.opacity*100)}%</output>
          <input type="range" key={layer.id + layer.opacity} defaultValue={layer.opacity} min="0" max="1" step=".05"
            onPointerUp={e => props.patchLayer(layer.id,{opacity:Number(e.currentTarget.value)})}
            onKeyUp={e => props.patchLayer(layer.id,{opacity:Number(e.currentTarget.value)})} />
        </label>
      </div>
      {props.search && <div className="inspector-section small-note">{t('Пошук виділяє збіги на поточному аркуші.', 'Search selects matches on the current sheet.')}</div>}
    </div> : !item ? <div className="inspector-section small-note">{t('Виберіть об’єкт на аркуші.', 'Select an object on the sheet.')}</div>
      : <div className="pane-scroll inspector-section">
        {selected.length > 1 && <p className="small-note">{t('Показано властивості першого об’єкта групи виділення.','Showing properties of the first selected object.')}</p>}
        {locked && <p className="small-note">{t('Шар заблоковано.','Layer locked.')}</p>}
        {tab === 'sources' ? <>
          {([{key:'category',label:t('Категорія','Category')},{key:'source',label:t('Джерело','Source')},
            {key:'url',label:'URL'},{key:'eventDate',label:t('Дата події','Event date')},
            {key:'acquiredDate',label:t('Дата одержання','Date received')}] as const).map(({key,label}) =>
            <Field key={key} label={label} value={item.meta[key]} disabled={locked} onEdit={v => meta(key,v.slice(0,key === 'url' ? 2048 : 200))} />)}
          <label className="field">{t('Достовірність','Confidence')}
            <select aria-label={t('Достовірність','Confidence')} value={item.meta.confidence} disabled={locked} onChange={e => meta('confidence',e.target.value)}>
              <option value="confirmed">{t('Підтверджено','Confirmed')}</option>
              <option value="unverified">{t('Потребує перевірки','Unverified')}</option>
              <option value="hypothesis">{t('Припущення','Hypothesis')}</option>
            </select>
          </label>
          <label className="field">{t('Коментар аналітика','Analyst note')}
            <textarea key={item.id + item.meta.notes} defaultValue={item.meta.notes} maxLength={4000} disabled={locked}
              onBlur={e => { if (e.currentTarget.value !== item.meta.notes) meta('notes',e.currentTarget.value) }} />
          </label>
        </> : <>
          <Field label={t('Підпис','Label')} value={item.label} disabled={locked} onEdit={v => patch({label:v.slice(0,500)})} />
          <label className="field">{t('Шар об’єкта','Object layer')}
            <select aria-label={t('Шар об’єкта','Object layer')} value={item.layerId} disabled={locked} onChange={e => patch({layerId:e.target.value})}>
              {sheet.layers.map(l => <option key={l.id} value={l.id} disabled={l.locked}>{l.name}</option>)}
            </select>
          </label>
          {'w' in item && <div className="field-grid">
            {(['x','y','w','h'] as const).map(key => <Field key={key} label={key === 'w' ? t('Ширина','Width')
              : key === 'h' ? t('Висота','Height') : key.toUpperCase()} value={item[key]} type="number" disabled={locked} onEdit={v => setNumber(key,v)} />)}
          </div>}
          {'route' in item && <>
            <label className="field">{t('З’єднання','Connector')}
              <select aria-label={t('З’єднання','Connector')} disabled={locked} value={item.route} onChange={e => patch({route:e.target.value as Edge['route']})}>
                <option value="straight">{t('Пряме','Straight')}</option><option value="orthogonal">{t('Ламане','Orthogonal')}</option>
                <option value="curve">{t('Криволінійне','Curved')}</option>
              </select>
            </label>
            <label className="check"><input type="checkbox" checked={item.arrow} disabled={locked} onChange={e => patch({arrow:e.target.checked})} />{t('Стрілка','Arrow')}</label>
          </>}
          <div className="field-grid">
            {(['stroke','fill','ink'] as const).map((key,i) => key in item && <label key={key} className="field">
              {[t('Контур','Stroke'),t('Заливка','Fill'),t('Текст','Text')][i]}
              <input type="color" key={item.id + key + (item as Node)[key]} defaultValue={(item as Node)[key]} disabled={locked}
                onBlur={e => { if (e.currentTarget.value !== (item as Node)[key]) patch({[key]:e.currentTarget.value}) }} />
            </label>)}
          </div>
          {'opacity' in item && <Field label={t('Непрозорість (%)','Opacity (%)')} type="number" value={Math.round(item.opacity*100)}
            disabled={locked} onEdit={v => { if (v.trim() && Number.isFinite(Number(v))) patch({opacity: Math.max(.1,Math.min(1,Number(v)/100))}) }} />}
          {'geometry' in item && <div className="small-note">
            {item.geometry.type === 'Point' || item.geometry.type === 'Circle' ? item.geometry.coordinates.slice().reverse().join(', ') : null}
            <div>{measurement && (!measurement.area
              ? t('Довжина','Length')+' '+Math.round(measurement.value)+' m'
              : t('Площа','Area')+' '+Math.round(measurement.value)+' m²')}</div>
          </div>}
        </>}
      </div>}
  </aside>
}
