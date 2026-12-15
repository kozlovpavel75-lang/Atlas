import { createProject, makeEntity, entityView, MODULES } from './project.mjs';
import { ProjectHistory } from './history.mjs';
import { makeStarter } from './wizard.mjs';
import { createRelation } from './link.mjs';
import { addGeo } from './geo.mjs';
import { addEvent, structureRelation } from './time-structure.mjs';
import { addLane, addPlanMark, calibratePlan, setProcess } from './flow-plan.mjs';
import { putVisual } from './info-free.mjs';
import { putComponent } from './components.mjs';
import { replaceShowSteps } from './show-settings.mjs';

const names = {
  LINK:'Співпраця', GEO:'Навчальний маршрут', TIME:'Хронологія', STRUCTURE:'Підпорядкування',
  FLOW:'Опрацювання джерел', PLAN:'План приміщення', INFO:'Підсумки', FREE:'Композиція',
};
export function createStudioDemo() {
  const project = createProject('ATLAS · Навчальний проєкт', 'FLOW');
  project.sheets = ['FLOW', ...MODULES.filter(m => m !== 'FLOW')].map(module=>makeStarter({
    module,name:names[module],blank:['LINK','STRUCTURE'].includes(module),
  }));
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
    {label:'Умовний пункт А',entityId:lab.id,geometry:{type:'Point',coordinates:[30.52,50.46]}},
    {label:'Умовний пункт Б',geometry:{type:'Point',coordinates:[30.55,50.45]}},
    {label:'Умовний маршрут',geometry:{type:'LineString',coordinates:[[30.52,50.46],[30.53,50.45],[30.55,50.45]]}},
  ]}));
  addEvent(h,options('TIME',{label:'Старт навчального проєкту',date:{kind:'exact',start:'2026-12-10'},participantIds:[lab.id]}));
  addEvent(h,options('TIME',{label:'Орієнтовна демонстрація',date:{kind:'approximate',start:'2026-12',end:'2026-12'},participantIds:[group.id]}));
  addEvent(h,options('TIME',{label:'Окрема презентація',date:{kind:'unknown'}}));
  const flow = sheet('FLOW');
  addLane(h,options('FLOW',{label:'Перевірка',geometry:{x:20,y:40,w:770,h:580}}));
  const decision = flow.elements.find(e=>e.shape==='diamond');
  setProcess(h,options('FLOW',{id:decision.id,process:{role:'decision',assignee:'Група візуалізації',description:'Перевірити походження даних'}}));
  calibratePlan(h,options('PLAN',{a:[100,100],b:[500,100],meters:8}));
  addPlanMark(h,options('PLAN',{label:'Ширина',mark:'dimension',points:[[100,425],[500,425]]}));
  putVisual(h,options('INFO',{label:'Підготовлені матеріали',geometry:{x:85,y:255,w:570,h:380},
    visual:{type:'bar',unit:'матеріалів',color:'#245b84',fill:'#f3f7fb',rows:[{label:'Графи',value:12},{label:'Карти',value:7},{label:'Плани',value:4}]}}));
  putComponent(h,options('INFO',{sourceId:sheet('GEO').id,mode:'live',label:'Маршрут',geometry:{x:775,y:260,w:350,h:340}}));
  putVisual(h,options('FREE',{label:'Навчальний контур',geometry:{x:100,y:345,w:450,h:280},
    visual:{type:'bezier',unit:'',color:'#245b84',fill:'#f3f7fb',points:[[0,.9],[.3,0],[.7,1],[1,.1]]}}));
  putComponent(h,options('FREE',{sourceId:sheet('LINK').id,mode:'snapshot',label:'Знімок зв’язків',geometry:{x:775,y:260,w:350,h:340}}));
  replaceShowSteps(h,['FLOW','GEO','INFO'].map(module=>({sheetId:sheet(module).id,mode:'full',seconds:4,effect:'fade',caption:names[module],ids:[]})));
  const demo=structuredClone(h.project);
  demo.revision=0;
  return demo;
}
