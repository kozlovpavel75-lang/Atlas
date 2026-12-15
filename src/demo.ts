import { createLayer, createMetadata, createProject, createSheet, makeGeoFeature, makeNode, uid } from './model'
import type { Edge, Flow, Geo, Project } from './model'

export function demonstration(uk: boolean): Project {
  const title = uk ? 'Демонстраційний проєкт' : 'Demonstration project'
  const flow = createSheet('flow',uk ? 'Верифікація повідомлень' : 'Report verification',uk ? 'Процес' : 'Process') as Flow
  const primary = flow.layers[0].id
  const notes = createLayer(uk ? 'Примітки' : 'Notes')
  flow.layers.push(notes)
  const specs = [
    ['round',104,102,uk ? 'Отримано повідомлення' : 'Report received','#d6eee9'],
    ['rect',104,265,uk ? 'Зафіксувати джерело' : 'Record the source','#dce9f3'],
    ['diamond',466,250,uk ? 'Є підтвердження?' : 'Corroborated?','#f9ebce'],
    ['rect',818,170,uk ? 'Готово до публікації' : 'Ready to publish','#d6eee9'],
    ['rect',818,365,uk ? 'Запросити уточнення' : 'Request clarification','#f2e5de'],
  ] as const
  flow.nodes = specs.map(([kind,x,y,label,fill]) => ({
    ...makeNode(kind,primary,x,y,label), fill, w: 200, h:kind === 'diamond' ? 117 : 75,
  }))
  flow.nodes.push({
    ...makeNode('text',notes.id,100,525,uk ? 'Висновок фіксується разом із джерелом і датою перевірки.' : 'Record the conclusion with its source and verification date.'),
    w:485, h:38,
  })
  const wire = (a:number,b:number,label = ''): Edge => ({ id:uid(),layerId:primary,from:flow.nodes[a].id,
    to:flow.nodes[b].id,label,route:'orthogonal',arrow:true,stroke:'#426775',meta:createMetadata() })
  flow.edges = [wire(0,1),wire(1,2),wire(2,3,uk?'Так':'Yes'),wire(2,4,uk?'Ні':'No')]
  const geo = createSheet('geo',uk ? 'Огляд території' : 'Area overview',uk ? 'Умовна підкладка' : 'Fictional basemap') as Geo
  const overlay = createLayer(uk ? 'Об’єкти спостереження' : 'Observation features')
  geo.layers.push(overlay)
  geo.center = [30.52,50.45]
  geo.zoom = 12
  geo.features = [
    { ...makeGeoFeature(geo.layers[0].id,{ type:'Polygon', coordinates:[
      [[30.431,50.432],[30.466,50.484],[30.541,50.486],[30.599,50.463],[30.578,50.422],[30.488,50.417],[30.431,50.432]],
    ]},uk?'Умовна територія':'Fictional area'), fill:'#bad5c5',stroke:'#7b9f91' },
    { ...makeGeoFeature(overlay.id,{ type:'LineString', coordinates:[[30.463,50.439],[30.501,50.457],[30.526,50.452],[30.562,50.467]]},
      uk?'Навчальний маршрут':'Sample route'),stroke:'#327b9b' },
    makeGeoFeature(overlay.id,{ type:'Point',coordinates:[30.501,50.457]},uk?'Точка A':'Point A'),
    { ...makeGeoFeature(overlay.id,{type:'Point',coordinates:[30.562,50.467]},uk?'Точка Б':'Point B'),
      meta:{ ...createMetadata(), confidence:'unverified' } },
  ]
  const project = createProject(title,flow)
  project.sheets.push(geo)
  return project
}
