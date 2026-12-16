import {writeFile} from 'node:fs/promises';
import {crc32,deflateSync} from 'node:zlib';
import {createProject,makeEntity,validateProject} from '../src/core/project.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {executeCommand} from '../src/core/commands.mjs';
import {createRelation} from '../src/core/link.mjs';
import {saveObjectCard} from '../src/core/object-card.mjs';
import {addEvent,structureRelation} from '../src/core/time-structure.mjs';
import {addGeo,geoDrawing,projectGeo} from '../src/core/geo.mjs';
import {setBasemap} from '../src/core/geo-basemap.mjs';
import {addLane,addPlanMark,calibratePlan} from '../src/core/flow-plan.mjs';
import {putVisual} from '../src/core/info-free.mjs';
import {putMedia} from '../src/core/media.mjs';
import {putComponent} from '../src/core/components.mjs';
import {executeGroupCommand} from '../src/core/groups.mjs';
import {builtinStyles,executePresentationCommand} from '../src/core/presentation.mjs';
import {replaceShowSteps} from '../src/core/show-settings.mjs';
import {buildShow} from '../src/core/show.mjs';
import {renderSheet} from '../src/core/render.mjs';
import {encodeProject,decodeProject} from '../src/core/container.mjs';
import assert from 'node:assert/strict';

// Original synthetic rasters. The file opens offline with no asset dependencies.
function png(pixel){
  const width=192,height=128,rows=Buffer.alloc((width*3+1)*height),header=Buffer.alloc(13);
  header.writeUInt32BE(width,0);header.writeUInt32BE(height,4);header[8]=8;header[9]=2;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)rows.set(pixel(x,y),y*(width*3+1)+1+x*3);
  const chunk=(name,data)=>{
    const bytes=Buffer.concat([Buffer.from(name),data]),len=Buffer.alloc(4),sum=Buffer.alloc(4);
    len.writeUInt32BE(data.length);sum.writeUInt32BE(crc32(bytes));
    return Buffer.concat([len,bytes,sum]);
  };
  return 'data:image/png;base64,'+Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))]).toString('base64');
}
const avatar=png((x,y)=>Math.hypot(x-96,y-39)<22?[234,193,129]:Math.hypot((x-96)*.75,y-108)<35?[101,157,161]:[21+Math.round(y/9),40+Math.round(y/8),54+Math.round(y/6)]);
const raster=png((x,y)=>{
  if(Math.abs(y-(88-20*Math.sin(x/34)))<7)return [141,183,203];
  if(Math.abs(y-(26+x*.32))<3||Math.abs(x-65)<2)return [222,191,143];
  if((x%16)<=1||(y%16)<=1)return [180,194,190];
  return x>123&&y<57?[191,213,190]:[231,229,213];
});

const specs=[
  ['brief','INFO','01 · Огляд'],['link','LINK','02 · Зв’язки'],['geo','GEO','03 · Карта'],
  ['time','TIME','04 · Хронологія'],['scale','TIME','05 · Шкала часу'],['structure','STRUCTURE','06 · Структура'],
  ['flow','FLOW','07 · Процес'],['sub','FLOW','08 · Підпроцес'],['plan','PLAN','09 · План приміщення'],
  ['charts','INFO','10 · Типи діаграм'],['free','FREE','11 · Вільна композиція'],['basemap','GEO','12 · PNG-підкладка'],
];
const p=createProject('Маяк · запуск навчального центру','INFO');
const layer=(id,name)=>({id,name,visible:true,locked:false,opacity:1});
const paper={kind:'solid',color:'#f4f1e9'};
p.sheets=specs.map(([id,module,name])=>({id,module,name,layers:[layer(id+'-base','Основний'),layer(id+'-detail','Деталі')],elements:[],
  ...(module==='INFO'?{page:{w:1440,h:810},backgrounds:{screen:paper,export:paper}}:{}),
  ...(id==='scale'?{timelineView:'scale'}:id==='time'?{timelineView:'lanes'}:{}),
}));
p.sources=[{id:'demo-brief',title:'Вигаданий навчальний бриф',note:'Усі дані створено для демонстрації ATLAS.'}];
const facts=[
  ['hub','Навчальний центр «Маяк»','Організація'],
  ['lead','Марія Левченко','Координаторка'],
  ['ops','Команда подій','Підрозділ'],
  ['tech','Технічна команда','Підрозділ'],
  ['venue','Навчальна зала','Локація'],
  ['partner','Мережа «Горизонт»','Партнер'],
];
p.entities=facts.map(([id,label,category])=>({...makeEntity(label,category),id,sourceIds:['demo-brief'],confidence:'confirmed',description:'Вигаданий запис навчального проєкту.'}));
const h=new ProjectHistory(p);
const sheet=id=>h.project.sheets.find(s=>s.id===id);
const req=(id,detail=false)=>({revision:h.project.revision,sheetId:id,layerId:id+(detail?'-detail':'-base')});
const at=(x,y,w,h)=>({x,y,w,h});
const preset=id=>builtinStyles().find(s=>s.id==='studio-'+id);
function shape(s,label,g,{kind='round',tone='paper',entityId,role}={}){
  const {style}=preset(tone);
  return executeCommand(h,{...req(s),type:'shape',...(entityId?{}:{label}),shape:kind,geometry:g,style,...(entityId?{entityId}:{}),...(role?{processRole:role}:{})}).createdId;
}
function caption(s,label,x,y,w){return shape(s,label,at(x,y,w,36),{kind:'text'});}
function link(s,from,to,label,mode='auto',waypoints=[]){
  return executeCommand(h,{...req(s),type:'connect',from,to,...(label?{label}:{}),connection:{mode,waypoints,arrow:'end'}}).createdId;
}
function applyPreset(s,tone,ids){
  executePresentationCommand(h,{revision:h.project.revision,sheetId:s,type:'applyStyle',styleId:'studio-'+tone,ids});
}
function chart(s,label,type,g,rows,extra={}){
  return putVisual(h,{...req(s),label,geometry:g,visual:{type,color:'#287687',fill:'#bddcdb',unit:'',rows,...extra}});
}
const rows=(...entries)=>entries.map(([label,value])=>({label,value}));

caption('brief','ПРОЄКТ «МАЯК» / ПІДГОТОВКА ДО ВІДКРИТТЯ',32,18,1376);
caption('brief','ВИГАДАНІ ДАНІ · 12 РЕДАГОВАНИХ АРКУШІВ · ВІДКРИЙТЕ РЕЖИСЕР ДЕМОНСТРАЦІЇ',32,54,1376);
chart('brief','Готовність програми','kpi',at(34,118,420,158),rows(['Готові заняття',18]),{aggregate:'percent',denominator:24,color:'#765831'});
chart('brief','Заплановано занять','kpi',at(478,118,482,158),rows(['Занять',24]),{aggregate:'sum'});
chart('brief','Місткість залів','kpi',at(984,118,420,158),rows(['Зала',28],['Студія',16]),{aggregate:'sum',unit:'місць'});
chart('brief','Записи за тижнями','line',at(34,305,665,460),rows(['Тиж. 1',8],['Тиж. 2',17],['Тиж. 3',24],['Тиж. 4',38]),{unit:'учасників'});

const views={};
for(const [i,[entityId,label]] of facts.entries()){
  const spots=[[465,70],[465,330],[45,330],[885,330],[45,620],[885,620]];
  const [x,y]=spots[i];views[entityId]=shape('link',label,at(x,y,310,180),{entityId,kind:'round',tone:i===0?'ink':i%2?'steel':'paper'});
}
for(const [a,b,label,mode,confidence,waypoints] of [
  ['hub','lead','координує','straight','confirmed',[]],
  ['hub','ops','програма','orthogonal','confirmed',[]],
  ['hub','tech','обладнання','auto','confirmed',[]],
  ['partner','tech','можлива підтримка','curve','hypothesis',[{x:1240,y:560}]],
  ['ops','venue','бронювання','auto','disputed',[]],
]){
  createRelation(h,{...req('link',true),from:views[a],to:views[b],label,confidence,sourceIds:['demo-brief'],validFrom:'2026-11-09',connection:{mode,waypoints,arrow:'end'}});
}
const card={category:'Координаторка',description:'Вигадана контактна особа. Узгоджує терміни, матеріали і залежності між командами.',tags:['програма','запуск'],confidence:'confirmed',fields:[{name:'Роль',value:'Координація відкриття'},{name:'Канал',value:'Навчальний внутрішній канал'}]};
saveObjectCard(h,{revision:h.project.revision,sheetId:'link',id:views.lead,label:'Марія Левченко',shape:'round',card,photo:{data:avatar,fit:'cover',layout:'avatar'},display:{mode:'detailed',summary:'Узгодження термінів',fields:['Роль']}});
for(const [id,label,category] of facts.filter(([id])=>id!=='lead'))saveObjectCard(h,{revision:h.project.revision,sheetId:'link',id:views[id],label,shape:'round',card:{category,description:'Вигадана навчальна сутність.',confidence:'confirmed',tags:[],fields:[{name:'Функція',value:{hub:'Навчальний проєкт',ops:'Підготовка програми',tech:'Обладнання',venue:'Проведення занять',partner:'Партнерська підтримка'}[id]}]},display:{mode:'detailed',summary:'',fields:['Функція']}});
executePresentationCommand(h,{revision:h.project.revision,sheetId:'link',type:'legend',legend:{mode:'manual',scope:'sheet',ids:[],dimensions:['confidence'],rows:[{label:'Фактичний зв’язок',color:'#315b71',symbol:'connector'},{label:'Картка спільної сутності',color:'#e8eff3',symbol:'round'}],position:{x:45,y:70},visible:true,pinned:false}});

function geo(s,mode,label,coords,color,entityId){
  addGeo(h,{...req(s),features:[{label,geometry:geoDrawing(mode,coords.map(projectGeo)),...(entityId?{entityId}:{}),
    style:{fill:color,stroke:color,opacity:1},geoDraw:{mode,width:3,fillOpacity:.15,dash:mode==='freehand'?'dash':'solid'}}]});
}
geo('geo','pin','Навчальний центр',[[30.45,50.46]],'#267887','hub');
geo('geo','pin','Навчальна зала',[[30.66,50.40]],'#816344','venue');
geo('geo','arrow','Учбовий маршрут',[[30.45,50.46],[30.54,50.435],[30.66,50.40]],'#276983');
geo('geo','circle','Зона 1',[[30.43,50.44],[30.457,50.44]],'#196b62');
geo('geo','rectangle','Сектор A',[[30.57,50.48],[30.65,50.465]],'#a07132');
geo('geo','polygon','Сектор B',[[30.495,50.42],[30.55,50.412],[30.57,50.394],[30.49,50.388]],'#5b649b');
geo('geo','freehand','Резервний шлях',[[30.41,50.406],[30.46,50.409],[30.48,50.401],[30.52,50.406]],'#697b88');
geo('geo','text','Умовна навчальна ділянка',[[30.39,50.48]],'#384f62');
setBasemap(h,{revision:h.project.revision,sheetId:'basemap',basemap:{data:raster,west:30.42,south:50.42,east:30.58,north:50.52,visible:true,opacity:1,attribution:'Синтетична підкладка · Маяк'}});
geo('basemap','pin','Контрольна точка 1',[[30.46,50.475]],'#325f78','hub');
geo('basemap','line','Межа ділянки',[[30.45,50.45],[30.52,50.48],[30.55,50.46]],'#96784b');

for(const [label,date,category,color,person] of [
  ['Схвалено програму',{kind:'exact',start:'2026-11-09'},'Рішення','#367a70','lead'],
  ['Підготовка обладнання',{kind:'interval',start:'2026-11-10',end:'2026-11-28'},'Підготовка','#3b7295','tech'],
  ['Майстер-класи',{kind:'interval',start:'2026-11-18',end:'2026-12-02'},'Програма','#9a713d','ops'],
  ['Генеральна репетиція',{kind:'approximate',start:'2026-12',end:'2026-12'},'План','#726598','lead'],
  ['Відкриття',{kind:'exact',start:'2026-12-15T10:00:00+02:00'},'Подія','#367a70','hub'],
  ['Фінальна зустріч партнерів',{kind:'unknown'},'Очікується','#725467','partner'],
]){
  const prev=h.project.events.at(-1);const view=addEvent(h,{...req('time'),label,date,category,color,confidence:date.kind==='approximate'||date.kind==='unknown'?'hypothesis':'confirmed',...(person==='lead'?{photoData:avatar}:{}),...(prev&&date.kind!=='unknown'?{relatedEventIds:[prev.id]}:{}),participantIds:[person],sourceIds:['demo-brief'],description:'Умовна подія сценарію запуску.'});
  addEvent(h,{...req('scale'),eventId:sheet('time').elements.find(e=>e.id===view).fact.id});
}

const org={};
for(const [entityId,x,y,tone] of [['hub',350,52,'ink'],['lead',350,200,'brass'],['ops',58,372,'steel'],['tech',648,372,'jade'],['partner',680,52,'paper']]){
  org[entityId]=shape('structure',facts.find(f=>f[0]===entityId)[1],at(x,y,252,82),{entityId,tone});
}
for(const [a,b,type,weight] of [['hub','lead','direct'],['lead','ops','direct'],['lead','tech','direct'],['tech','ops','functional'],['partner','hub','ownership',35]]){
  structureRelation(h,{...req('structure',true),from:org[a],to:org[b],type,weight,validFrom:'2026-11-09'});
}

addLane(h,{...req('flow'),label:'Команда програми',geometry:at(20,55,1130,220)});
addLane(h,{...req('flow'),label:'Технічна команда',geometry:at(20,278,1130,220)});
const start=shape('flow','Запит на відкриття',at(52,142,175,68),{tone:'ink',role:'start'});
const ready=shape('flow','Готові матеріали?',at(312,119,246,110),{kind:'diamond',tone:'brass',role:'decision'});
const sub=shape('flow','Підготувати комплект',at(392,363,230,76),{tone:'steel',role:'subprocess'});
const done=shape('flow','Відкрити центр',at(897,142,205,68),{tone:'jade',role:'end'});
saveObjectCard(h,{revision:h.project.revision,sheetId:'flow',id:sub,label:'Підготувати комплект',shape:'round',card:{...card,category:'Підпроцес'},process:{role:'subprocess',assignee:'Технічна команда',description:'Перевірити комплект і передати результати координаторці',duration:45,targetSheetId:'sub'}});
link('flow',start,ready,'Підготовка');link('flow',ready,done,'Так');link('flow',ready,sub,'Ні','straight');link('flow',sub,done,'Після перевірки','manual',[{x:998,y:398}]);
const first=shape('sub','Відкрити список',at(36,65,185,70),{tone:'ink',role:'start'});
const middle=shape('sub','Звірити комплект',at(298,65,211,70),{tone:'steel',role:'step'});
const last=shape('sub','Передати звіт',at(589,65,208,70),{tone:'jade',role:'end'});
link('sub',first,middle,'','straight');link('sub',middle,last,'','straight');

calibratePlan(h,{...req('plan'),a:[100,100],b:[820,100],meters:18});
const marks=[
  ['room','Зала 1',[[100,100],[550,100],[550,580],[100,580]]],['room','Студія',[[550,100],[820,100],[820,580],[550,580]]],
  ['wall','',[[100,100],[820,100]],14],['wall','',[[100,100],[100,580]],14],['wall','',[[820,100],[820,580]],14],
  ['wall','',[[100,580],[820,580]],14],['wall','',[[550,100],[550,345]],12],['wall','',[[550,423],[550,580]],12],
  ['door','',[[550,345],[550,423]]],['window','',[[182,100],[346,100]]],['window','',[[631,100],[760,100]]],
  ['dimension','Загальна ширина',[[100,52],[820,52]]],['dimension','Глибина',[[876,100],[876,580]]],
  ['furniture','Круглий стіл',[[184,244],[353,328]]],['furniture','Робоча зона',[[625,218],[769,302]]],
  ['column','',[[475,176],[499,201]]],['stairs','Сходи',[[654,422],[778,525]]],
  ['route','Шлях від входу',[[161,534],[400,534],[528,384],[614,384],[665,337]]],['callout','Робоча зона',[[680,257],[909,276]]],
];
for(const [mark,label,points,thickness] of marks)addPlanMark(h,{...req('plan'),mark,label,points,thickness,...(mark==='room'?{zone:label==='Зала 1'?'public':'work'}:mark==='furniture'?{symbol:label==='Круглий стіл'?'meeting':'desk'}:mark==='route'?{routeColor:'#b24e45'}:{})});
for(const [symbol,points] of [['sofa',[[125,140],[245,190]]],['plant',[[480,120],[523,163]]],['desk',[[125,350],[225,425]]],['cabinet',[[480,440],[530,520]]],['plant',[[765,120],[805,160]]],['server',[[765,340],[805,400]]]])addPlanMark(h,{...req('plan'),mark:'furniture',symbol,points,label:''});
addPlanMark(h,{...req('plan',true),mark:'marker',points:[[400,380]],label:'1'});
executePresentationCommand(h,{revision:h.project.revision,sheetId:'plan',type:'legend',legend:{mode:'auto',scope:'sheet',ids:[],dimensions:['symbol','category'],rows:[],position:{x:960,y:105},visible:true,pinned:false}});
caption('plan','ПЛАН 18 × 12 М / КАЛІБРОВАНО',100,604,720);

const chartRows=rows(['Графи',12],['Карти',7],['Плани',5]);
caption('charts','ДІАГРАМИ / УСІ ТИПИ РЕДАГУЮТЬСЯ',40,22,1360);
const catalog=[
  ['Стовпчики','bar',chartRows],['Динаміка','line',rows(['Лис',9],['Гру',17],['Січ',14],['Лют',25])],
  ['Частки','pie',chartRows],['Структура з підсумком','donut',chartRows],
  ['Точні значення','table',chartRows],['Показник','kpi',chartRows],
];
catalog.forEach(([label,type,data],i)=>chart('charts',label,type,at(36+462*(i%3),82+339*Math.floor(i/3),437,310),data,type==='kpi'?{aggregate:'sum',unit:'елементів'}:{}));

putMedia(h,{...req('free'),label:'Растрова ілюстрація',data:avatar,geometry:at(389,74,250,158),fit:'cover',rotation:90,opacity:.95});
const custom1=shape('free','Мінливий контур',at(38,63,253,83),{kind:'cloud',tone:'brass'});
const custom2=shape('free','Документ',at(41,206,248,83),{kind:'document',tone:'steel'});
applyPreset('free','jade',[custom2]);
const group=executeGroupCommand(h,{revision:h.project.revision,sheetId:'free',type:'group',ids:[custom1,custom2],label:'Група · редаговані фігури'}).createdId;
executePresentationCommand(h,{revision:h.project.revision,sheetId:'free',type:'container',groupId:group,container:{fill:'#edf1f3',stroke:'#8697a4',opacity:.65,padding:16,headerHeight:26,radius:12}});
for(const [i,[type,label,points]] of [
  ['polyline','Ламана',[[.06,.78],[.45,.19],[.88,.53]]],
  ['polygon','Полігон',[[.1,.72],[.25,.2],[.73,.14],[.92,.71]]],
  ['bezier','Крива Безьє',[[.06,.7],[.23,.05],[.68,.92],[.94,.28]]],
].entries()){
  caption('free',label,25+i*330,347,290);
  putVisual(h,{...req('free'),label,geometry:at(25+i*330,393,285,133),visual:{type,points,color:'#276483',fill:'#bcdedd',unit:''}});
}
putComponent(h,{...req('free'),sourceId:'link',mode:'snapshot',label:'Знімок графа',geometry:at(700,36,427,285)});
putComponent(h,{...req('brief'),sourceId:'geo',mode:'live',label:'Навчальний маршрут',geometry:at(727,305,676,460),border:'#a9a498'});

const full=(sheetId,caption)=>({sheetId,caption,seconds:5,effect:'fade',mode:'full',ids:[]});
const reveal=(ids,caption)=>({...full('sub',caption),mode:'reveal',ids});
replaceShowSteps(h,[
  full('brief','Маяк · огляд'),full('link','Картки, джерела та зв’язки'),full('geo','Карта навчальної ділянки'),
  full('time','Події й часові інтервали'),full('scale','Пропорційна шкала часу'),full('structure','Підпорядкування'),full('flow','Процес підготовки'),
  reveal([first],'Крок 1'),reveal([middle,last],'Крок 2 і результат'),full('plan','Калібрований план'),
  full('charts','Усі основні типи діаграм'),full('free','Композиція, фото та знімок'),full('basemap','Геоприв’язана локальна підкладка'),
]);
const readyProject=validateProject(h.project);
for(const s of readyProject.sheets)assert.ok(renderSheet(readyProject,s.id,{target:'export'}).svg.length>120);
const show=buildShow(readyProject,readyProject.presentations[0].steps);
assert.equal(show.frames.length,13);
const bytes=await encodeProject(readyProject);
const {project}=await decodeProject(bytes);
assert.equal(project.sheets.length,12);
const output=process.argv[2]??'examples/ATLAS-MAYAK-Feature-Demo.atlas';
await writeFile(output,bytes,{flag:'wx'});
console.log(output+' · '+project.sheets.length+' аркушів · '+show.frames.length+' кадрів');
