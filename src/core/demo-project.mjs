import { createProject, makeEntity, entityView, MODULES } from './project.mjs';
import { ProjectHistory } from './history.mjs';
import { makeStarter } from './wizard.mjs';
import { createRelation } from './link.mjs';
import { addGeo } from './geo.mjs';
import { addEvent, structureRelation, setTimelineView } from './time-structure.mjs';
import { addLane, addPlanMark, calibratePlan, setProcess } from './flow-plan.mjs';
import { putVisual } from './info-free.mjs';
import { putComponent } from './components.mjs';
import { replaceShowSteps } from './show-settings.mjs';

const names = {
  LINK:'Співпраця', GEO:'Навчальний маршрут', TIME:'Хронологія', STRUCTURE:'Підпорядкування',
  FLOW:'Опрацювання джерел', PLAN:'План приміщення', INFO:'Підсумки', FREE:'Композиція',
};
function styleDemoFlow(flow) {
  const stages = [
    {label:'Вхідні матеріали', x:56, y:191, w:172, h:70, fill:'#29303b', stroke:'#29303b', ink:'#fcf7ed'},
    {label:'Перевірити джерела', x:290, y:184, w:207, h:84, fill:'#fffcf6', stroke:'#807563', ink:'#292724'},
    {label:'Дані надійні?', x:563, y:166, w:214, h:120, fill:'#ebdabc', stroke:'#8a6943', ink:'#32261b'},
    {label:'Підготувати висновок', x:854, y:105, w:207, h:76, fill:'#29303b', stroke:'#29303b', ink:'#fcf7ed'},
    {label:'Уточнити дані', x:854, y:283, w:207, h:76, fill:'#fffcf6', stroke:'#807563', ink:'#292724'},
  ];
  flow.elements.filter(e=>e.kind==='shape').forEach((shape,i)=>{
    const {label,x,y,w,h,fill,stroke,ink}=stages[i];
    Object.assign(shape,{label,geometry:{x,y,w,h},style:{fill,stroke,ink,opacity:1},appearance:{strokeWidth:1.55}});
  });
  flow.elements.filter(e=>e.kind==='connector').forEach((edge,i)=>{
    edge.label=i===2?'Так':i===3?'Ні':'';
    edge.style={stroke:'#77664f',opacity:1};
  });
}
export function createStudioDemo() {
  const project = createProject('ATLAS · Навчальний проєкт', 'FLOW');
  project.sheets = ['FLOW', ...MODULES.filter(m => m !== 'FLOW')].map(module=>makeStarter({
    module,name:names[module],blank:['LINK','STRUCTURE'].includes(module),
  }));
  styleDemoFlow(project.sheets[0]);
  const info=project.sheets.find(s=>s.module==='INFO');
  info.page={w:1200,h:720};
  info.elements=info.elements.slice(0,1);
  Object.assign(info.elements[0],{label:'Підсумки навчального проєкту',geometry:{x:80,y:36,w:1040,h:70}});
  info.backgrounds={screen:{kind:'solid',color:'#f5f1e8'}};
  const h = new ProjectHistory(project);
  const sheet = module => h.project.sheets.find(s => s.module===module);
  const options = (module, opts) => ({
    revision:h.project.revision,sheetId:sheet(module).id,layerId:sheet(module).layers[0].id,...opts,
  });
  const lab = makeEntity('Навчальна лабораторія', 'Організація');
  const group = makeEntity('Група візуалізації', 'Команда');
  h.commit('Навчальні сутності', [lab, group].map(record=>({action:'insert',collection:'entities',record})));
  for (const module of ['LINK','STRUCTURE']) {
    const {sheetId,layerId}=options(module);
    h.commit('Представлення', [lab,group].map((entity,i)=>({
      action:'insert',collection:'elements',sheetId,
      record:{...entityView(entity.id,layerId,{x:90+i*330,y:95+i*45,w:225,h:80}),shape:'round'},
    })));
  }
  const endpoints=module=>({from:sheet(module).elements[0].id,to:sheet(module).elements[1].id});
  createRelation(h,options('LINK',{...endpoints('LINK'),label:'Координує',type:'Співпраця',confidence:'confirmed'}));
  structureRelation(h,options('STRUCTURE',{...endpoints('STRUCTURE'),type:'direct'}));
  addGeo(h,options('GEO',{features:[
    {label:'Умовний пункт А',entityId:lab.id,geometry:{type:'Point',coordinates:[24.0,49.8]}},
    {label:'Умовний пункт Б',geometry:{type:'Point',coordinates:[30.7,46.5]}},
    {label:'Умовний маршрут',geometry:{type:'LineString',coordinates:[[24.0,49.8],[26.5,49.4],[28.5,48.9],[30.7,46.5]]}},
  ]}));
  addEvent(h,options('TIME',{label:'Старт навчального проєкту',category:'Планування',confidence:'confirmed',date:{kind:'exact',start:'2026-12-10'},participantIds:[lab.id]}));
  addEvent(h,options('TIME',{label:'Орієнтовна демонстрація',category:'Програма',confidence:'hypothesis',relatedEventIds:[h.project.events[0].id],date:{kind:'approximate',start:'2026-12',end:'2026-12'},participantIds:[group.id]}));
  addEvent(h,options('TIME',{label:'Окрема презентація',date:{kind:'unknown'}}));
  setTimelineView(h,{revision:h.project.revision,sheetId:sheet('TIME').id,mode:'lanes'});
  const flow = sheet('FLOW');
  addLane(h,options('FLOW',{label:'Оцінювання матеріалів',geometry:{x:28,y:63,w:1062,h:330}}));
  const decision = flow.elements.find(e=>e.shape==='diamond');
  setProcess(h,options('FLOW',{id:decision.id,process:{role:'decision',assignee:'Група візуалізації',description:'Перевірити походження даних'}}));
  calibratePlan(h,options('PLAN',{a:[100,100],b:[500,100],meters:8}));
  addPlanMark(h,options('PLAN',{label:'Ширина',mark:'dimension',points:[[100,425],[500,425]]}));
  const materials=[{label:'Графи',value:12},{label:'Карти',value:7},{label:'Плани',value:4}];
  putVisual(h,options('INFO',{label:'Підготовлені матеріали',geometry:{x:76,y:127,w:542,h:140},
    visual:{type:'kpi',unit:'',color:'#785832',fill:'#f4eadb',aggregate:'sum',rows:materials}}));
  putVisual(h,options('INFO',{label:'Матеріали за типами',geometry:{x:76,y:293,w:542,h:351},
    visual:{type:'bar',unit:'одиниць',color:'#956d43',fill:'#f4eadb',rows:materials}}));
  putComponent(h,options('INFO',{sourceId:sheet('GEO').id,mode:'live',label:'Навчальний маршрут',geometry:{x:648,y:127,w:476,h:517}}));
  putVisual(h,options('FREE',{label:'Навчальний контур',geometry:{x:100,y:345,w:450,h:280},
    visual:{type:'bezier',unit:'',color:'#245b84',fill:'#f3f7fb',points:[[0,.9],[.3,0],[.7,1],[1,.1]]}}));
  putComponent(h,options('FREE',{sourceId:sheet('LINK').id,mode:'snapshot',label:'Знімок зв’язків',geometry:{x:775,y:260,w:350,h:340}}));
  replaceShowSteps(h,['FLOW','GEO','INFO'].map(module=>({sheetId:sheet(module).id,mode:'full',seconds:4,effect:'fade',caption:names[module],ids:[]})));
  const demo=structuredClone(h.project);
  demo.revision=0;
  return demo;
}
