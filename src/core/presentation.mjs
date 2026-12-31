import {PLAN_NAMES,PLAN_ZONES,PLAN_SYMBOLS} from './flow-plan.mjs';
import {SHAPE_NAMES} from './canvas.mjs';
import {validateAppearance} from './appearance.mjs';
import {groupBounds,groupDescendants} from './groups.mjs';
const fail=m=>{throw new Error(m);};
const fields=(o,keys)=>{if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).some(k=>!keys.includes(k)))fail('Invalid presentation fields');};
const text=(v,max=200)=>{if(typeof v!=='string'||!v.trim()||v.length>max)fail('Invalid presentation text');return v;};
const number=(v,min,max)=>{if(!Number.isFinite(v)||v<min||v>max)fail('Invalid presentation number');};
const color=v=>{if(typeof v!=='string'||!/^#[0-9a-f]{6}$/i.test(v))fail('Invalid presentation color');return v;};
const id=v=>{if(typeof v!=='string'||!(/^[A-Za-z0-9_-]{1,128}$/).test(v))fail('Invalid presentation ID');};
const symbols=[...Object.keys(SHAPE_NAMES),'line','image','connector'];
const dimensions=['category','confidence','symbol','color'];
export function builtinStyles(){return [
  ['analytical','Аналітичний','#dbe8f0','#315b71','#172d3f',2],
  ['official','Офіційний світлий','#ffffff','#34465c','#142033',1],
  ['mono','Монохромний','#eeeeee','#222222','#111111',2],
  ['graphite','Графіт / метал','#353e49','#a6b4c3','#ffffff',2],
  ['technology','Технологічний','#142c42','#56c5dd','#e6f7ff',2],
  ['editorial','Редакційний','#f4eadb','#926c4d','#302219',1.5],
  ['studio-paper','Studio · Папір','#ffffff','#a2b4c0','#172d3f',1.25],
  ['studio-steel','Studio · Сталь','#e8eff3','#627e92','#172d3f',1.5],
  ['studio-brass','Studio · Латунь','#f7eedc','#af8b4c','#3c3020',1.5],
  ['studio-ink','Studio · Чорнило','#182c40','#536d83','#f7fafc',1.25],
  ['studio-jade','Studio · Нефрит','#e4f0eb','#5c8a79','#234a40',1.5],
].map(([key,name,fill,stroke,ink,strokeWidth])=>({id:key,name,style:{fill,stroke,ink,opacity:1},appearance:{strokeWidth}}));}
function collection(name,ink,to,colors,width,weight,photoRadius,effect){
 const accents=colors.split(' ').map(c=>'#'+c);
 const fills=accents.map(c=>'#'+c.slice(1).match(/../g).map(v=>Math.round(255*.90+parseInt(v,16)*.10).toString(16)).join(''));
 return {name,ink,from:'#ffffff',to,accents,fills,profile:{width,weight,photoRadius,effect}};
}
export const DIAGRAM_THEMES=Object.freeze({
 signature:collection('ATLAS · Латунь','#282e39','#f5f1e9','95702d 293f58 926628 456d70 934d42 6d6381',1.5,700,50,'shadow'),
 executive:collection('Дирекція','#102847','#edf1f8','193763 234872 30678c 287079 446081 73664e',1,600,4,'flat'),
 dossier:collection('Досьє','#193432','#f2f7f3','17635e 24618c 34705a a15f26 8c485c 564575',2,700,50,'gradient'),
 public:collection('Відомчий','#182637','#ffffff','273748 204978 3b5853 805934 584667 396788',1.4,600,0,'flat'),
 field:collection('Топографія','#303928','#edeede','555d3b 455233 666332 775539 566363 726748',2.3,700,3,'flat'),
 drafting:collection('Інженерний','#123856','#e9f5fc','245986 14619c 197977 475791 3d6793 2a6085',1,400,0,'flat'),
 nordic:collection('Північ','#263c50','#eef5f7','58768c 4c7d90 428679 937059 79618e 427084',.8,600,35,'shadow'),
 editorial:collection('Редакційний','#261e25','#fff7ed','942f2e 293e62 a44627 8f2b40 5b3761 256465',3,700,0,'flat'),
 minimal:collection('Мінімалізм','#313942','#ffffff','71818e 577089 47766c 73634b 795979 627577',.6,400,50,'flat'),
 corporate:collection('Корпоративний','#172960','#f3f5ff','344cac 2f52a3 117474 804976 524693 146c92',1.6,600,12,'gradient'),
 panorama:collection('Панорама','#182541','#e8edf7','aa6c13 1f5993 00776e b95e28 833e71 5848a4',2.6,700,50,'shadow'),

 paper:{name:'Папір',ink:'#223b50',from:'#fffefa',to:'#ecf2f5',fills:['#ffffff','#e3eef6','#e0efe9','#f6ecd7','#ebe8f5','#e4eff0'],accents:['#496c8a','#256f9b','#277b69','#9b7134','#76648c','#398287']},
 steel:{name:'Сталь',ink:'#1b334b',from:'#f8fbff',to:'#dce7f0',fills:['#f9fcff','#dbe8f5','#dcece7','#f0e5d3','#e5e5f3','#deebef'],accents:['#446781','#315f94','#3d786c','#98733e','#686b99','#367786']},
 warm:{name:'Архів',ink:'#493d30',from:'#fffdf6',to:'#eee4d3',fills:['#fffcf5','#e9e6da','#e4ebdf','#f4e2c2','#ece1df','#e0e9e6'],accents:['#7a674e','#59748a','#537759','#a17b3e','#89667d','#52837d']},
 mono:{name:'Монохром',ink:'#20252a',from:'#ffffff',to:'#e9ecee',fills:['#ffffff','#e5e8eb','#d5dade','#f3f4f5','#c5cdd3','#e0e3e6'],accents:['#626d77','#404b55','#59656e','#737d85','#303b46','#85919a']},
 graphite:{name:'Графіт (темна)',dark:true,ink:'#eef3f8',from:'#1e252e',to:'#131820',fills:['#27313d','#223544','#223833','#383024','#2f2a3e','#213639'],accents:['#7fb0d6','#5ec2e6','#58c4a6','#e0b05c','#a996e0','#5ec4cb']},
 blueprint:{name:'Креслення',dark:true,ink:'#eaf4ff',from:'#102840',to:'#0a1c2e',fills:['#163654','#1a4164','#153e4e','#283d54','#22365c','#144052'],accents:['#76b9f0','#59d0f2','#5fd4b8','#e6c26e','#9eb4f5','#68d6de']}
});
export function personalTheme(base,custom){
 if(!Object.hasOwn(DIAGRAM_THEMES,base))fail('Невідома базова тема');
 fields(custom,['ink','background','accent','width','radius','effect']);
 for(const k of ['ink','background','accent'])color(custom[k]);
 number(custom.width,0,30);number(custom.radius,0,50);
 if(!['flat','shadow','gradient'].includes(custom.effect))fail('Невідомий ефект');
 const t=DIAGRAM_THEMES[base];
 return {...t,ink:custom.ink,from:custom.background,to:custom.background,
  accents:[custom.accent,custom.accent,...t.accents.slice(2)],
  profile:{weight:t.profile?.weight??600,width:custom.width,photoRadius:custom.radius,effect:custom.effect}};
}
export function applyDiagramTheme(session,{revision,sheetId,themeId,scope,colorsOnly=false,keepCustom=false,custom}){
 if(session.project.revision!==revision)fail('Stale project revision');
 const p=session.project,s=p.sheets.find(v=>v.id===sheetId),t=custom?personalTheme(themeId,custom):DIAGRAM_THEMES[themeId];
 if(!s||!t)fail('Unknown diagram theme');
 if(s.layers.some(l=>l.locked&&s.elements.some(e=>e.layerId===l.id)))fail('Розблокуйте шари перед зміною теми всієї схеми');
 const colorGroups=new Map();
 const slot=c=>{if(!c||['#ffffff','#fff','#transparent'].includes(String(c).toLowerCase()))return 0;const key=String(c).toLowerCase();if(!colorGroups.has(key))colorGroups.set(key,1+colorGroups.size%5);return colorGroups.get(key);};
 const entities=new Map(p.entities.map(e=>[e.id,e])),relations=new Map(p.relations.map(e=>[e.id,e]));
 const groupKey=e=>e.style?.stroke??e.style?.fill??(e.fact?.kind==='entity'?entities.get(e.fact.id)?.category:undefined);
 for(const e of s.elements)if(e.kind==='shape'||e.kind==='geo')slot(groupKey(e));
 const elements=s.elements.map(e=>{
  if(e.designLocked||scope&&!scope.has(e.id)||keepCustom&&e.designCustom)return e;
  const f=e.fact?.kind==='relation'?relations.get(e.fact.id):e.fact?.kind==='entity'?entities.get(e.fact.id):e.card;
  const n=slot(groupKey(e)),uncertain=['hypothesis','disputed','unverified'].includes(f?.confidence);
  const accent=uncertain?(themeId==='mono'?'#333333':t.dark?'#e07868':'#a24e3f'):t.accents[n];
  const style={...e.style,ink:t.ink,stroke:accent};
  if(e.kind==='shape')style.fill=t.fills[n];
  if(e.kind==='geo'){delete style.ink;style.fill=accent;}
  if(e.kind==='connector')delete style.ink;
  const record=['shape','connector','geo'].includes(e.kind)?{...e,style}:structuredClone(e);
  if(e.appearance){
   record.appearance={...e.appearance};
   if(record.appearance.cardText)record.appearance.cardText=record.appearance.cardText.map(v=>({...v,ink:t.ink}));
   if(record.appearance.gradient)record.appearance.gradient={...record.appearance.gradient,from:t.fills[n],to:t.fills[0]};
   for(const key of ['halo','shadow'])if(record.appearance[key])record.appearance[key]={...record.appearance[key],color:key==='halo'?accent:t.ink};
  }
  if(t.profile&&!colorsOnly&&['shape','connector'].includes(e.kind)){
   const {width,weight,photoRadius,effect}=t.profile;
   const a=record.appearance={...record.appearance,strokeWidth:width,fontWeight:weight};
   if(e.kind==='shape'){
    a.photoRadius=photoRadius;
    delete a.shadow;delete a.gradient;
    if(effect==='shadow')a.shadow={color:t.ink,opacity:.17,radius:8,dx:1,dy:4};
    if(effect==='gradient')a.gradient={from:'#ffffff',to:t.fills[n],angle:90};
   }else{a.labelBackground=t.from;a.labelInk=t.ink;}
  }
  if(e.container)record.container={...e.container,fill:t.fills[n],stroke:accent};
  if(e.kind==='visual')record.visual={...e.visual,color:accent,fill:t.fills[n]};
  if(e.kind==='component')record.border=t.accents[0];
  return record;
 });
 if(scope)return session.commit('Стиль вибраного',[{action:'replace',collection:'sheets',id:s.id,record:{...s,elements}}]);
 const background={kind:'gradient',color:t.from,gradient:{from:t.from,to:t.to,angle:32}};
 const slideTheme=t.dark?'ink':themeId==='warm'?'brass':themeId==='steel'?'steel':'paper';
 return session.commit('Тема всієї схеми',[{action:'replace',collection:'sheets',id:s.id,record:{...s,elements,diagramTheme:themeId,...(s.legendConfig?{legendConfig:{...s.legendConfig,rows:s.legendConfig.rows.map(r=>({...r,color:t.accents[slot(r.color)]}))}}:{}),backgrounds:{screen:background,export:structuredClone(background)},...(s.slideFrame?{slideFrame:{...s.slideFrame,theme:slideTheme}}:{})}}]);
}
export function validateStyle(s){fields(s,['id','name','style','appearance']);id(s.id);text(s.name);fields(s.style,['fill','stroke','ink','opacity']);for(const k of ['fill','stroke','ink'])color(s.style[k]);number(s.style.opacity,0,1);validateAppearance(s.appearance);return s;}
export function validateStyleLibrary(list){if(!Array.isArray(list)||list.length>200)fail('Invalid style library');const seen=new Set(builtinStyles().map(s=>s.id));for(const s of list){validateStyle(s);if(seen.has(s.id))fail('Duplicate style ID');seen.add(s.id);}return list;}
export function validateContainer(c){fields(c,['fill','stroke','opacity','padding','headerHeight','radius']);color(c.fill);color(c.stroke);number(c.opacity,0,1);number(c.padding,0,200);number(c.headerHeight,0,100);number(c.radius,0,80);return c;}
export function containerBounds(sheet,groupId){const g=sheet.elements.find(e=>e.id===groupId&&e.kind==='group');if(!g?.container)fail('Missing visual container');const c=validateContainer(g.container),b=groupBounds(sheet,groupId,c.padding);return b?{...b,y:b.y-c.headerHeight,h:b.h+c.headerHeight}:null;}
export function validateLegend(l){fields(l,['mode','scope','ids','dimensions','rows','position','visible','pinned','columns','title','fill','stroke','ink']);for(const k of ['fill','stroke','ink'])if(l[k]!==undefined)color(l[k]);if(l.title!==undefined)text(l.title,28);if(!['auto','manual'].includes(l.mode)||!['sheet','selection'].includes(l.scope)||typeof l.visible!=='boolean'||typeof l.pinned!=='boolean')fail('Invalid legend settings');if(l.columns!==undefined&&(!Number.isInteger(l.columns)||l.columns<1||l.columns>4))fail('Invalid legend columns');fields(l.position,['x','y']);number(l.position.x,-1e7,1e7);number(l.position.y,-1e7,1e7);if(!Array.isArray(l.ids)||l.ids.length>10000||new Set(l.ids).size!==l.ids.length||l.scope==='sheet'&&l.ids.length)fail('Invalid legend selection');l.ids.forEach(id);if(!Array.isArray(l.dimensions)||!l.dimensions.length||new Set(l.dimensions).size!==l.dimensions.length||l.dimensions.some(d=>!dimensions.includes(d)))fail('Invalid legend dimensions');if(!Array.isArray(l.rows)||l.rows.length>200)fail('Invalid legend rows');for(const r of l.rows){fields(r,['label','color','symbol']);text(r.label);color(r.color);if(!symbols.includes(r.symbol))fail('Invalid legend symbol');}return l;}
// Counts refer to displayed representations, never to unique persons or facts.
export function legendRows(project,sheet,legend=sheet.legendConfig){validateLegend(legend);if(!legend.visible)return [];if(legend.mode==='manual')return structuredClone(legend.rows);const layers=new Map(sheet.layers.map(l=>[l.id,l])),selected=legend.scope==='selection'?groupDescendants(sheet,legend.ids):null,hidden=groupDescendants(sheet,sheet.elements.filter(e=>e.kind==='group'&&e.collapsed).map(e=>e.id));const facts={entity:new Map(project.entities.map(e=>[e.id,e])),relation:new Map(project.relations.map(e=>[e.id,e])),event:new Map(project.events.map(e=>[e.id,e]))};const rows=new Map();for(const e of sheet.elements){const layer=layers.get(e.layerId);if(!layer?.visible||layer.opacity===0||e.style?.opacity===0||hidden.has(e.id)||selected&&!selected.has(e.id)||!['shape','connector','planMark'].includes(e.kind))continue;const fact=e.fact?facts[e.fact.kind]?.get(e.fact.id):null;const symbol=e.kind==='connector'?'connector':e.shape??e.legacy?.kind??'rect';const swatch=e.appearance?.gradient?.from??e.style?.[e.kind==='connector'?'stroke':'fill']??e.legacy?.stroke??'#dbe8f0';const plan=e.kind==='planMark',values=plan?{category:e.mark==='room'?PLAN_ZONES[e.zone??'neutral']?.[0]:undefined,symbol:PLAN_NAMES[e.mark],color:undefined}:{category:fact?.category,confidence:fact?.confidence??e.legacy?.meta?.confidence,symbol,color:swatch};for(const d of legend.dimensions){const v=values[d];if(typeof v!=='string'||!v.trim())continue;const key=JSON.stringify([d,v]);const row=rows.get(key)??{dimension:d,label:v,count:0,...(plan?{color:e.mark==='room'?(PLAN_ZONES[e.zone??'neutral']?.[1]??'#e9f0f2'):e.mark==='route'?(e.routeColor??'#b24e45'):e.mark==='marker'?'#f0cb69':'#718187',symbol:['wall','dimension','route','window','callout'].includes(e.mark)?'line':e.mark==='marker'?'pin':'rect'}:{})};row.count++;rows.set(key,row);}}return [...rows.values()].sort((a,b)=>a.dimension.localeCompare(b.dimension)||a.label.localeCompare(b.label));}
// The clipboard contains paint only, never geometry, photos, facts, routes or labels.
export function capturePaint(e){
  if(!e||!['shape','connector'].includes(e.kind))fail('Unsupported paint source');
  const a=e.appearance??{};validateAppearance(a);
  const style={stroke:e.style?.stroke??e.legacy?.stroke??(e.kind==='shape'?'#315b71':'#46677e'),opacity:e.style?.opacity??1};
  if(e.kind==='shape')Object.assign(style,{fill:e.style?.fill??'#dbe8f0',ink:e.style?.ink??'#172d3f'});
  const appearance=e.kind==='shape'?a:Object.fromEntries(Object.entries(a).filter(([key])=>['strokeWidth','dash'].includes(key)));
  return structuredClone(validatePaint({kind:e.kind,style,appearance}));
}
function validatePaint(paint){
  fields(paint,['kind','style','appearance']);
  if(!['shape','connector'].includes(paint.kind))fail('Invalid paint kind');
  const keys=paint.kind==='shape'?['fill','stroke','ink','opacity']:['stroke','opacity'];
  fields(paint.style,keys);for(const key of keys)key==='opacity'?number(paint.style[key],0,1):color(paint.style[key]);
  validateAppearance(paint.appearance);
  if(paint.kind==='connector'&&Object.keys(paint.appearance).some(k=>!['strokeWidth','dash'].includes(k)))fail('Invalid connector paint');
  return paint;
}
export function executePresentationCommand(session,cmd){const allowed={saveStyle:['preset'],deleteStyle:['styleId'],applyStyle:['styleId','ids'],pastePaint:['paint','ids'],container:['groupId','container'],legend:['legend']};if(!cmd||!Object.hasOwn(allowed,cmd.type)||Object.keys(cmd).some(k=>!['type','sheetId','revision',...allowed[cmd.type]].includes(k)))fail('Unknown presentation command');const p=session.project;if(p.revision!==cmd.revision)fail('Stale project revision');const s=p.sheets.find(s=>s.id===cmd.sheetId);if(!s)fail('Unknown sheet');const elements=new Map(s.elements.map(e=>[e.id,e])),layers=new Map(s.layers.map(l=>[l.id,l]));const edit=id=>{const e=elements.get(id),l=layers.get(e?.layerId);if(!e||!l?.visible||l.locked||l.opacity===0)fail('Element is not editable');return e;};const sheet=record=>({action:'replace',collection:'sheets',id:s.id,record});const element=record=>({action:'replace',collection:'elements',sheetId:s.id,id:record.id,record});let ops;
  if(cmd.type==='saveStyle'){const preset=structuredClone(validateStyle(cmd.preset));const styles=[...(s.styles??[]).filter(v=>v.id!==preset.id),preset];validateStyleLibrary(styles);ops=[sheet({...s,styles})];}
  else if(cmd.type==='deleteStyle'){if(!(s.styles??[]).some(v=>v.id===cmd.styleId))fail('Unknown custom style');ops=[sheet({...s,styles:s.styles.filter(v=>v.id!==cmd.styleId)})];}
  else if(cmd.type==='pastePaint'){const paint=validatePaint(cmd.paint);if(!Array.isArray(cmd.ids)||!cmd.ids.length||new Set(cmd.ids).size!==cmd.ids.length)fail('Invalid paint selection');ops=cmd.ids.map(id=>{const e=edit(id);if(e.kind!==paint.kind)fail('Paint requires the same element kind');return element({...e,style:structuredClone(paint.style),appearance:structuredClone(paint.appearance)});});}
  else if(cmd.type==='applyStyle'){const preset=[...builtinStyles(),...(s.styles??[])].find(v=>v.id===cmd.styleId);if(!preset||!Array.isArray(cmd.ids)||!cmd.ids.length||new Set(cmd.ids).size!==cmd.ids.length)fail('Invalid style selection');ops=cmd.ids.map(id=>{const e=edit(id);if(e.kind!=='shape')fail('Style requires a shape');return element({...e,style:structuredClone(preset.style),appearance:structuredClone(preset.appearance)});});}
  else if(cmd.type==='container'){const e=edit(cmd.groupId);if(e.kind!=='group')fail('Container requires a group');const {container,...rest}=e;ops=[element(cmd.container===null?rest:{...rest,container:structuredClone(validateContainer(cmd.container))})];}
  else ops=[sheet({...s,legendConfig:structuredClone(validateLegend(cmd.legend))})];
  return {changed:session.commit(cmd.type,ops),revision:session.project.revision};
}

// Presentation pages are separate from the editable working canvas. Fit is proportional.
export const SLIDE_FORMATS=Object.freeze({wide:[1920,1080],classic:[1600,1200],a4:[1684,1191],portrait:[1191,1684]});
export const SLIDE_THEMES=Object.freeze({paper:{paper:'#ffffff',ink:'#172d3f',accent:'#396981',muted:'#586f82'},steel:{paper:'#e9eff3',ink:'#172d3f',accent:'#54788e',muted:'#4e6879'},brass:{paper:'#f8f3e8',ink:'#3c3020',accent:'#b18b4b',muted:'#77664e'},ink:{paper:'#172b3e',ink:'#f3f7fa',accent:'#d1af70',muted:'#b9c9d5'}});
export function validateSlideFrame(v){fields(v,['w','h','title','subtitle','footer','theme','margin']);number(v.w,480,8192);number(v.h,320,8192);number(v.margin,16,160);if(v.w<=2*v.margin+100||v.h<=2*v.margin+150||!Object.hasOwn(SLIDE_THEMES,v.theme))fail('Invalid slide frame');for(const k of ['title','subtitle','footer'])if(typeof v[k]!=='string'||v[k].length>240)fail('Invalid slide text');return v;}
export function setSlideFrame(h,{revision,sheetId,frame}){const p=h.project,s=p.sheets.find(s=>s.id===sheetId);if(!s||p.revision!==revision)fail('Stale sheet');const {slideFrame,...rest}=s;return h.commit('Slide frame',[{action:'replace',collection:'sheets',id:s.id,record:frame===null?rest:{...rest,slideFrame:structuredClone(validateSlideFrame(frame))}}]);}
export function slideLayout(f){validateSlideFrame(f);const m=f.margin,inner=f.h-2*m,foot=f.footer?Math.min(44,Math.floor(inner*.2)):0,head=f.title||f.subtitle?Math.min(126,Math.floor((inner-foot)*.55)):0;return {x:m,y:m+head,w:f.w-2*m,h:f.h-2*m-head-foot};}
// Deterministic grid arrangement, selected unlocked shapes only; manual edge routes stay untouched.
export function arrangePresentationGrid(h,{revision,sheetId,ids,columns=3,gap=52}){const p=h.project,s=p.sheets.find(s=>s.id===sheetId);if(!s||revision!==p.revision||!Array.isArray(ids)||ids.length<2||ids.length>200||new Set(ids).size!==ids.length||!Number.isInteger(columns)||columns<1||columns>12||!Number.isFinite(gap)||gap<8||gap>200)fail('Invalid layout');const nodes=ids.map(id=>s.elements.find(e=>e.id===id));for(const e of nodes){const l=s.layers.find(l=>l.id===e?.layerId);if(e?.kind!=='shape'||!l?.visible||l.locked||!l.opacity||e.parentGroupId||!e.geometry)fail('Select unlocked ungrouped shapes');}const selected=new Set(ids);if(s.elements.some(e=>e.kind==='connector'&&(selected.has(e.from)||selected.has(e.to))&&e.connection?.waypoints?.length))fail('Clear manual waypoints before arranging');nodes.sort((a,b)=>a.geometry.y-b.geometry.y||a.geometry.x-b.geometry.x);const x=Math.min(...nodes.map(e=>e.geometry.x)),y=Math.min(...nodes.map(e=>e.geometry.y)),w=Math.max(...nodes.map(e=>e.geometry.w)),height=Math.max(...nodes.map(e=>e.geometry.h));return h.commit('Presentation grid',nodes.map((e,i)=>({action:'replace',collection:'elements',sheetId,id:e.id,record:{...e,geometry:{...e.geometry,x:x+(i%columns)*(w+gap)+(w-e.geometry.w)/2,y:y+Math.floor(i/columns)*(height+gap)+(height-e.geometry.h)/2}}}))); }


// Sheet variants contain presentation fields only. Never snapshot facts or media.
const designKeys=['style','appearance','designLocked','designCustom','layoutDetail','layoutCodes'];
const sheetKeys=['diagramTheme','printFrame','backgrounds'];
const legendKeys=['fill','stroke','ink','title','columns','position','visible'];
const take=(item,keys)=>Object.fromEntries(keys.filter(k=>item?.[k]!==undefined).map(k=>[k,structuredClone(item[k])]));
function overlay(current,captured,keys){
 const copy={...current};
 for(const k of keys)delete copy[k];
 return Object.assign(copy,take(captured,keys));
}
export function rememberDesign(sheet,name){
 name=name.trim();text(name,60);
 const variants=sheet.designVariants??[];
 if(variants.some(v=>v.name===name))fail('Ця назва вже зайнята. Виберіть іншу.');
 const entries=[];
 for(const e of sheet.elements){
  const row={id:e.id,kind:e.kind,...take(e,designKeys)};
  if(e.kind==='shape'){
   row.geometry=take(e.geometry,['x','y','w','h']);
   if(e.shape)row.shape=e.shape;
   row.display=take(e.cardDisplay,['mode','layout','minimalShape']);
   if(e.photo)row.photo=take(e.photo,['layout','fit']);
  }
  if(e.kind==='visual')row.colors=take(e.visual,['fill','color']);
  if(e.kind==='connector'&&e.connection){
   row.route=take(e.connection,['mode','waypoints','arrow','start','end']);
   row.from=e.from;row.to=e.to;
  }
  if(e.container)row.container=take(e.container,['fill','stroke','opacity','padding','headerHeight','radius']);
  entries.push(row);
 }
 const snapshot={name,entries,...take(sheet,sheetKeys)};
 if(sheet.legendConfig)snapshot.legend=take(sheet.legendConfig,legendKeys);
 if(sheet.slideFrame)snapshot.slideTheme=sheet.slideFrame.theme;
 return {...sheet,designVariants:[...variants,snapshot]};
}
export function recallDesign(sheet,index){
 const v=sheet.designVariants?.[index];
 if(!v||!Array.isArray(v.entries))fail('Виберіть варіант аркуша');
 const saved=new Map(v.entries.map(e=>[e.id,e]));
 const layers=new Set(sheet.layers.filter(l=>l.locked).map(l=>l.id));
 const frozen=new Set(sheet.elements.filter(e=>e.pinned||e.layoutPinned||layers.has(e.layerId)).map(e=>e.id));
 for(const e of sheet.elements)if(e.kind==='connector'&&e.connection?.waypoints?.length){
  for(const id of [e.from,e.to]){
   if(!saved.get(e.id)?.route||layers.has(e.layerId))frozen.add(id);
  }
 }
 const next=overlay(sheet,v,sheetKeys);
 if(sheet.legendConfig&&v.legend)next.legendConfig=overlay(sheet.legendConfig,v.legend,legendKeys);
 if(sheet.slideFrame&&v.slideTheme)next.slideFrame={...sheet.slideFrame,theme:v.slideTheme};
 next.elements=sheet.elements.map(e=>{
  const r=saved.get(e.id);
  if(!r||r.kind!==e.kind||layers.has(e.layerId))return e;
  const item=overlay(e,r,designKeys);
  if(e.kind==='shape'){
   if(!frozen.has(e.id))item.geometry={...e.geometry,...take(r.geometry,['x','y','w','h'])};
   if(r.shape)item.shape=r.shape;else delete item.shape;
   if(e.cardDisplay||r.display?.mode)item.cardDisplay=overlay({summary:'',...e.cardDisplay},r.display?.mode?r.display:{mode:'compact'},['mode','layout','minimalShape']);
   if(e.photo&&r.photo)item.photo={...e.photo,...take(r.photo,['layout','fit'])};
  }
  if(e.kind==='visual')item.visual={...e.visual,...take(r.colors,['fill','color'])};
  if(e.kind==='group'){
   if(r.container)item.container=structuredClone(r.container);else delete item.container;
  }
  if(e.kind==='connector'&&r.route&&e.from===r.from&&e.to===r.to&&!frozen.has(e.from)&&!frozen.has(e.to))
   item.connection=take(r.route,['mode','waypoints','arrow','start','end']);
  return item;
 });
 return next;
}
