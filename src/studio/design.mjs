import {layoutStamp} from '../core/routing.mjs';
import {openGroups} from './analytical-groups.mjs';
import {cardFormat} from '../core/object-card.mjs';
import {SHAPE_NAMES} from '../core/canvas.mjs';
import {arrangeGraph,modes,formats,dimensions,frameBounds,papers,screens,sizeLabel} from '../core/composition.mjs';
import {applyDiagramTheme,DIAGRAM_THEMES,personalTheme,rememberDesign,recallDesign} from '../core/presentation.mjs';
import {buildGraph,graphBrokers} from '../core/graph-intelligence.mjs';
import {graphLayoutPins} from '../core/graph-layout.mjs';
import {renderSheet,cardSizer,layoutCard} from '../core/render.mjs';

export function profiledSheet(sheet,profile,keepCustom,codes,uniform=false){
 const graph=buildGraph(sheet),pins=graphLayoutPins(sheet,graph);
 const {articulation}=graphBrokers(graph),locked=new Set(sheet.layers.filter(l=>l.locked).map(l=>l.id));
 const simple=profile==='presentation',full=profile==='detailed'||(!simple&&graph.nodes.size<=12);
 const top=Math.max(4,...Array.from(graph.adjacency.values(),v=>v.size));
 const elements=sheet.elements.map(e=>{
  if(locked.has(e.layerId)||e.designLocked||keepCustom&&e.designCustom)return e;
  if(graph.edges.has(e.id)&&e.connection?.start==null&&e.connection?.end==null&&!e.connection?.waypoints?.length&&!['manual','curve'].includes(e.connection?.mode)){
   const edge={...e};
   if(!full&&codes)edge.layoutCodes=true;else delete edge.layoutCodes;
   return edge;
  }
  if(!graph.nodes.has(e.id)||pins.has(e.id)||e.cardDisplay?.mode!=='detailed')return e;
  const card={...e},degree=graph.adjacency.get(e.id).size;
  delete card.layoutDetail;
  if(full)return card;
  const hub=degree>=Math.max(4,top*.4);
  if(uniform){
   card.layoutDetail=e.photo&&(!simple||hub)?'portrait':'name';
   return card;
  }
  if(!simple&&hub)return card;
  if(hub||!simple&&(articulation.has(e.id)||degree>=3))card.layoutDetail='brief';
  else if(e.photo&&(!simple||degree>=2))card.layoutDetail='portrait';
  else card.layoutDetail='name';
  return card;
 });
 return {...sheet,elements};
}

const printFloor=9;
function smallestText(svg){
 let size=Infinity;
 for(const m of svg.matchAll(/<text\b[^>]*?\sfont-size="([\d.]+)"/g))size=Math.min(size,Number(m[1]));
 return size;
}
// Use the unframed artwork. Re-scaling a framed SVG would count its margins twice.
export function suggestPaper(result,margin=10,preferred=true,size=smallestText(result.svg)){
 if(!result.contentBounds||!Number.isFinite(size)||size<=0)return null;
 for(const paper of papers){
  let best;
  for(const landscape of [preferred,!preferred]){
   const frame={paper,margin,landscape};
   const pt=size*dimensions(frame)[0]*72/25.4/frameBounds(result.contentBounds,frame).w;
   if(pt>=printFloor&&(!best||pt>best.pt+1e-6))best={frame,pt};
  }
  if(best)return best;
 }
 return null;
}

// Compare the rendered sheet, including badges, long captions and real margins.
export function layoutQuality(result,info){
 const frame=info.frame;
 let min=Infinity,sum=0,lines=0;
 for(const m of result.svg.matchAll(/<text\b[^>]*?\sfont-size="([\d.]+)"/g)){const fs=Number(m[1]);min=Math.min(min,fs);sum+=fs;lines++;}
 const scale=!frame?Math.min(info.canvasWidth??1,(info.canvasHeight??Infinity)*result.bounds.w/result.bounds.h):papers.includes(frame.paper)?dimensions(frame)[0]*72/25.4:
  screens[frame.paper]?.[frame.landscape?1:2]??1;
 const count=re=>result.warnings.filter(w=>re.test(w)).length;
 const cards=info.changes?.filter(e=>e.geometry)??[];
 const [w,h]=frame?dimensions(frame):[1,1],margin=frame?.margin??0;
 const usable=!frame&&info.canvasHeight?info.canvasWidth*info.canvasHeight*(result.bounds.w/scale)**2:
  result.bounds.w*(result.bounds.h??result.bounds.w)*(1-2*margin/w)*(1-2*margin/h);
 const fill=cards.reduce((v,e)=>v+e.geometry.w*e.geometry.h,0)/usable;
 const print=papers.includes(frame?.paper)&&result.contentBounds&&lines;
 const pick=print?suggestPaper(result,margin,frame.landscape,min):null;
 const paperRank=print?(pick?papers.indexOf(pick.frame.paper):papers.length):0;
 return {fill,paperRank,mean:lines?sum/lines*scale/result.bounds.w:0,size:min*scale/result.bounds.w,cut:count(/overflow:|truncated:/),labels:count(/Caption overlap/),
  fallback:count(/Route fallback/),missing:info.missing,crossings:info.crossings,shared:info.shared,cost:info.cost};
}
export function preferLayout(a,b){
 const risks=['cut','labels','fallback','missing','crossings','shared'];
 if(a.size<b.size||risks.some(k=>a[k]>b[k]))return false;
 return risks.some(k=>a[k]<b[k])||a.size>b.size+.01||a.cost<b.cost;
}

// Guard against regressions relative to the original proposal, not the
// previously visited alternative. Prioritize legibility on small prints.
export function rankLayout(a,b,paper){
 const da=paper?Math.min(a.size,9):0,db=paper?Math.min(b.size,9):0;
 return a.cut-b.cut||a.labels-b.labels||a.fallback-b.fallback||a.missing-b.missing||
  db-da||a.crossings-b.crossings||a.shared-b.shared||a.cost-b.cost;
}

// Never trade unreadable or lost content for a denser arrangement.
// Among complete routes compare visible type, page usage and line clutter.
export function portfolioRank(a,b,goal,links){
 const merit=q=>5*Math.min(1,q.size/goal)+1.2*Math.min(1,q.mean/(goal*1.45))+
  Math.min(.75,q.fill)-1.15*(q.crossings+3*q.shared)/Math.max(1,links);
 return a.cut-b.cut||a.missing-b.missing||a.fallback-b.fallback||a.labels-b.labels||
  (a.paperRank??0)-(b.paperRank??0)||merit(b)-merit(a)||a.cost-b.cost;
}

// Grow into unused space only. Keep each bend fixed, and slide a port
// along its own straight segment. A rounded corner or short stub is fixed.
export function expandCards(info,sheet,captions,keepCustom,growth=1,hold=new Set()){
 if(info.missing||(!info.frame&&!info.canvasHeight))return info;
 const source=new Map(sheet.elements.map(e=>[e.id,e])),cards=new Map(),lines=[];
 const occupied=[...captions],stubs=new Map(),shapes=new Map();
 for(const p of info.changes){
  if(p.geometry){shapes.set(p.id,p.shape??source.get(p.id).shape);cards.set(p.id,{...p.geometry});stubs.set(p.id,[]);}
  else if(p.layoutRoute)lines.push({...p,layoutRoute:{...p.layoutRoute,points:p.layoutRoute.points.map(q=>({...q}))}});
  else return info;
 }
 if(!cards.size)return info;
 for(const p of lines){
  const pts=p.layoutRoute.points,e=source.get(p.id);
  if(!cards.has(e.from)||!cards.has(e.to))return info;
  for(let i=1;i<pts.length;i++){
   const a=pts[i-1],b=pts[i];
   occupied.push({x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x),h:Math.abs(a.y-b.y),lane:true,
    from:i===1?e.from:null,to:i===pts.length-1?e.to:null});
  }
  stubs.get(e.from).push([pts[0],pts[1]]);
  stubs.get(e.to).push([pts.at(-1),pts.at(-2)]);
 }
 const all=[...cards.values()],left=Math.min(...all.map(g=>g.x)),right=Math.max(...all.map(g=>g.x+g.w));
 const top=Math.min(...all.map(g=>g.y)),bottom=Math.max(...all.map(g=>g.y+g.h));
 const [w,h]=info.frame?dimensions(info.frame):[info.canvasWidth,info.canvasHeight],m=info.frame?.margin??0,ratio=(w-2*m)/(h-2*m);
 const extraX=Math.max(0,((bottom-top+48)*ratio-(right-left+48))/2);
 const extraY=Math.max(0,((right-left+48)/ratio-(bottom-top+48))/2);
 for(const [id,g] of cards){
  const e=source.get(id);
  if(hold.has(id)||g.w>7600||g.h>6800||e.designLocked||keepCustom&&e.designCustom||!['rect','round'].includes(shapes.get(id)??'rect'))continue;
  const ports=stubs.get(id).map(([a,b])=>{
   const dx=b.x-a.x,dy=b.y-a.y;
   if(Math.abs(dy)<.01&&Math.abs(a.x-(dx>0?g.x+g.w:g.x))<.01)return {a,side:dx>0?1:0,len:Math.abs(dx)};
   if(Math.abs(dx)<.01&&Math.abs(a.y-(dy>0?g.y+g.h:g.y))<.01)return {a,side:dy>0?3:2,len:Math.abs(dy)};
  });
  if(ports.some(p=>!p))continue;
  const limits=[g.x-left+extraX,right+extraX-g.x-g.w,g.y-top+extraY,bottom+extraY-g.y-g.h];
  const blockers=occupied.filter(o=>o.from!==id&&o.to!==id);
  for(const other of all)if(other!==g)blockers.push(other);
  const maxX=g.w*.15*growth,maxY=g.h*.22*growth;
  for(const side of [0,1,2,3]){
   let delta=Math.min(limits[side],side<2?maxX:maxY);
   for(const p of ports)if(p.side===side)delta=Math.min(delta,p.len/2-18);
   for(const o of blockers){
    const pad=o.lane?14:20;
    if(side<2?(o.y+o.h+pad<=g.y||o.y>=g.y+g.h+pad):(o.x+o.w+pad<=g.x||o.x>=g.x+g.w+pad))continue;
    const dist=side===0?g.x-o.x-o.w:side===1?o.x-g.x-g.w:side===2?g.y-o.y-o.h:o.y-g.y-g.h;
    if(dist>=0)delta=Math.min(delta,dist-pad);
   }
   delta=Math.floor(delta);
   if(delta<2)continue;
   if(side===0)g.x-=delta;
   if(side===2)g.y-=delta;
   if(side<2)g.w+=delta;else g.h+=delta;
   for(const p of ports)if(p.side===side)p.a[side<2?'x':'y']+=side%2?delta:-delta;
  }
 }
 for(const p of lines){
  const e=source.get(p.id);
  p.layoutRoute.stamp=layoutStamp(cards.get(e.from),cards.get(e.to));
 }
 return {...info,changes:[...info.changes.filter(e=>cards.has(e.id)).map(e=>({...e,geometry:cards.get(e.id)})),...lines]};
}


// Refine only inside the winning boxes. A change of type size cannot
// invalidate a route stamp. Use the same measurement as the export.
export function fillTypography(info,sheet,project,measure,keepCustom,uniform=false){
 const items=new Map(sheet.elements.map(e=>[e.id,e])),size=cardSizer(project,measure);
 // For equal cards use the largest common increment that fits every
 // editable title, including the space reserved for its real photograph.
 if(uniform){
  const editable=info.changes.filter(p=>p.geometry&&p.shape==='round'&&p.appearance?.fontSize);
  if(!editable.length)return info;
  const start=editable[0].appearance.fontSize;
  for(let fontSize=Math.min(96,Math.floor(start*1.8));fontSize>start;fontSize--){
   const updates=new Map();
   for(const p of editable){
    const patch={...p,appearance:{...p.appearance,fontSize}};
    const fit=size({...items.get(p.id),...patch});
    if(fit.w>p.geometry.w||fit.h>p.geometry.h)break;
    updates.set(p.id,patch);
   }
   if(updates.size===editable.length)return {...info,enlarged:updates.size,changes:info.changes.map(p=>updates.get(p.id)??p)};
  }
  return info;
 }
 let enlarged=0;
 const changes=info.changes.map(patch=>{
  const e=items.get(patch.id),a=patch.appearance;
  if(!e||!a?.fontSize||!patch.geometry||e.designLocked||keepCustom&&e.designCustom||
     !['rect','round','person','document'].includes(patch.shape??e.shape??'rect'))return patch;
  const card={...e,...patch},g=patch.geometry;
  for(const k of [1.8,1.6,1.45,1.32,1.26,1.2,1.16,1.12,1.09,1.06,1.03]){
   const grow=v=>Math.min(96,Math.max(v,Math.round(v*k)));
   const appearance={...a,fontSize:grow(a.fontSize)};
   if(a.cardText)appearance.cardText=a.cardText.map(t=>({...t,size:grow(t.size)}));
   const fit=size({...card,appearance});
   if(fit.w<=g.w&&fit.h<=g.h&&appearance.fontSize>a.fontSize){
    enlarged++;
    return {...patch,appearance};
   }
  }
  return patch;
 });
 return enlarged?{...info,changes,enlarged}:info;
}

export function openDesign({project,sheet,selection,measure,save,initial=sheet}){
 const d=document.createElement('dialog'),selected=new Set(selection.map(e=>e.id));
 const canArrange=['LINK','FLOW','STRUCTURE','FREE','INFO'].includes(sheet.module);
 const frame=sheet.printFrame;
 d.id='atlasDesign';
 d.innerHTML=`<style>
 #atlasDesign{width:min(1150px,95vw);height:min(820px,93vh);padding:0;border:0;border-radius:14px;color:#203549;background:#f7f9fb;font:14px system-ui}
 #atlasDesign[open]{display:grid;grid-template-rows:auto 1fr auto}
 #atlasDesign::backdrop{background:#11243485}
 #atlasDesign header,#atlasDesign footer{display:flex;align-items:center;gap:12px;padding:14px 20px;background:white}
 #atlasDesign section{display:grid;grid-template-columns:min(360px,40%) 1fr;overflow:hidden}
 #atlasDesign article{padding:12px;overflow:auto}
 #atlasDesign summary{cursor:pointer;font-weight:650;padding:9px 0}
 #atlasDesign details{border-bottom:1px solid #d5dee6;padding-bottom:8px}
 #atlasDesign label{display:flex;align-items:center;justify-content:space-between;gap:6px;margin:6px 0}
 #atlasDesign :is(input,select,button){font:inherit;color:inherit;background:white;border:1px solid #cad6df;padding:5px;border-radius:6px;max-width:60%}
 #atlasDesign input[type=number]{width:82px}
 #atlasDesign input[type=color]{padding:1px;width:64px}
 #atlasDesign button{cursor:pointer;padding:7px 12px}
 #atlasDesign button:hover{border-color:#126c75}
 #atlasDesign button[aria-pressed=true],#atlasDesign #designApply{background:#185963;color:white}
 #atlasDesign button:disabled{opacity:.4}
 #atlasDesign .themes{display:grid;grid-template-columns:1fr 1fr;gap:5px}
 #atlasDesign .themes button{max-width:none;font-size:13px;text-align:left}
 #atlasDesign .themes i{display:block;height:8px;border-radius:3px;margin-bottom:4px}
 #atlasDesign figure{margin:0;background:#dfe6ec;display:grid;place-items:center;min-width:0;min-height:0;overflow:hidden;padding:18px}
 #atlasDesign img{width:100%;height:100%;min-height:0;object-fit:contain;filter:drop-shadow(0 3px 6px #1e34431f)}
 #atlasDesign figure img{cursor:zoom-in}
 #atlasDesign figure.enlarged{display:block;overflow:auto}
 #atlasDesign figure.enlarged img{width:300%;height:300%;max-width:none;max-height:none;cursor:zoom-out}
 #atlasDesign #optimizeLayout{background:#185963;color:white;width:100%;max-width:100%;padding:10px;font-weight:600}
 #atlasDesign #bestLayouts{margin:6px 0;display:flex;gap:4px;flex-wrap:wrap}
 #atlasDesign #bestLayouts button{padding:6px;font-size:13px;width:100%;max-width:none;text-align:left}
 #atlasDesign #bestLayouts small{display:block;color:inherit;font-size:12px}
 #atlasDesign #paperAdvice{width:100%;max-width:100%;margin:4px 0 8px;background:#e2f2ef;color:#144f50}
 #atlasDesign #compare{max-width:100%;width:100%;margin:6px 0;background:#edf5f7}
 #atlasDesign #choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;overflow:auto;padding:14px;background:#e0e7ef;align-content:start}
 #atlasDesign #choices button{max-width:100%;display:grid;grid-template-rows:150px auto;gap:6px;text-align:left}
 #atlasDesign #choices img{filter:none}
 #atlasDesign [hidden]{display:none!important}
 #atlasDesign output{flex:1;font-size:13px;color:#203549!important;opacity:1!important;line-height:1.55}
 #atlasDesign #layoutBusy{width:100%;accent-color:#185963}
 #atlasDesign #df{max-width:75%}
 #atlasDesign .layoutHint{font-size:13px;line-height:1.4;color:#465e70;margin:8px 0}
 </style>
 <header><b>Оформлення аркуша</b><span style="flex:1"></span><button id="designReset">Скинути зміни</button><button id="designClose">Закрити</button></header>
 <section><article>
 <details id="designVariants"><summary>Збережені варіанти</summary>
 <label>Переглянути<select id="savedDesign"><option value="">Поточний вигляд</option></select></label>
 <label>Назва<input id="variantName" maxlength="60" placeholder="Наприклад, для друку"></label>
 <button id="saveVariant">Зберегти варіант і застосувати</button>
 </details>
 <details open><summary>Компонування та друк</summary>
 <label>Розміщення<select id="dm"></select></label>
 <label>Формат<select id="df"><option value="">Без рамки</option></select></label>
 <label>Орієнтація<select id="do"><option value="wide">Альбомна</option><option value="tall">Книжкова</option><option value="auto">Автоматична</option></select></label>
 <label id="profileRow">Деталізація<select id="detailProfile" title="Змінює вигляд після оптимізації. Початкові дані залишаються в картках.">
 <option value="detailed">Детальна</option><option value="balanced" selected>Збалансована</option><option value="presentation">Презентаційна</option></select></label>
 <label id="cardSizeRow">Розмір карток<select id="cardSize" aria-describedby="cardSizeHelp"><option value="auto">За вмістом</option><option value="uniform">Однакові картки</option></select></label>
 <small id="cardSizeHelp" hidden>Спільна ширина й висота для вільних карток. Для великих схем показано назви й фото. Для всіх полів виберіть «Детальна». Закріплені й захищені картки та спеціальні фігури пропускаються.</small>
 <button id="paperAdvice" hidden></button>
 <button id="groupAdvice" hidden title="Огляд груп, вибрані поля й посилання на пов’язані картки.">Огляд + деталі · від 10 pt</button>
 <button id="optimizeLayout">Оптимізувати схему</button>
 <div id="bestLayouts" hidden></div>
 <progress id="layoutBusy" hidden aria-label="Триває оптимізація"></progress>
 <div class="layoutHint">Для всіх полів виберіть «Детальна». Скорочення змінюють лише вигляд. Перегляньте результат перед застосуванням.</div>
 <button id="compare">Порівняти 6 варіантів</button>
 <details id="extraLayout"><summary>Додаткові параметри</summary>
 <label id="codesRow" title="Однакові зв’язки біля однієї картки отримують спільний номер. Повний напис залишається на одній лінії.">Скорочувати повтори підписів<input type="checkbox" id="codes" checked></label>
 <label id="adaptiveRow">Адаптивне заповнення аркуша<input type="checkbox" id="adaptiveFill" checked aria-describedby="adaptiveHelp"></label>
 <small id="adaptiveHelp">У режимі «Автоматично» підбирає розмір карток і тексту під формат або пропорції полотна.</small>
 <label>Автопідбір тексту й ліній<input type="checkbox" id="fitLayout" aria-describedby="fitHelp"></label>
 <small id="fitHelp" hidden>Збільшує дрібні написи, товщину ліній і стрілки. За потреби розширює картки та проміжки.</small>
 <label>Інтервал<select id="dg"><option value="24">Щільний</option><option value="48" selected>Звичайний</option><option value="88">Вільний</option></select></label>
 <label>Початковий кут °<input id="da" type="number" min="-360" max="360" value="0"></label>
 <label>Рухати лише вибрані<input type="checkbox" id="ds"></label>
 <label>Поля, мм<input type="number" id="dp" min="0" max="50" value="10"></label>
 </details>
 </details>
 <details open><summary>Стиль і кольори</summary>
 <label>Застосувати до<select id="scope"><option value="sheet">Аркуша</option><option value="selection">Вибраного</option><option value="shape">Карток</option><option value="connector">Зв’язків</option></select></label>
 <label>Лише кольори<input type="checkbox" id="colors"></label>
 <label>Зберегти ручні зміни<input type="checkbox" id="keep" checked></label>
 <div class="themes"></div></details>
 <details id="ownTheme"><summary>Мої теми · на цьому комп’ютері</summary>
 <button type="button" id="exportPresets">Експортувати теми</button><label>Імпортувати теми<input type="file" id="importPresets" accept=".json"></label><label>Збережені<select id="libraryTheme"><option value="">Виберіть тему…</option></select></label>
 <label>Власні параметри<input id="ownActive" type="checkbox"></label>
 <label>Текст<input type="color" id="ownInk" value="#192f48"></label>
 <label>Фон<input type="color" id="ownPaper" value="#ffffff"></label>
 <label>Основний акцент<input type="color" id="ownColor" value="#236579"></label>
 <label>Товщина ліній<input type="number" id="ownWidth" min="0" max="30" step=".1" value="1.5"></label>
 <label>Заокруглення фото, %<input type="number" id="ownRadius" min="0" max="50" value="50"></label>
 <label>Ефекти<select id="ownEffect"><option value="flat">Без ефектів</option><option value="shadow">Тінь</option><option value="gradient">Градієнт</option></select></label>
 <label>Назва<input id="ownName" maxlength="50"></label>
 <button id="savePalette">Зберегти тему</button>
 </details>
 <details id="individual"><summary>Деталі вибраного (${selected.size})</summary>
 <div id="fields"></div></details>
 <details id="legendEdit"><summary>Легенда</summary>
 <label>Назва<input id="legendName" maxlength="28"></label>
 <label>Стовпці<input id="legendCols" type="number" min="1" max="4"></label>
 <label>Заливка<input type="color" id="legendFill"></label>
 <label>Рамка<input type="color" id="legendStroke"></label>
 <label>Написи<input type="color" id="legendInk"></label>
 </details>
 </article><figure><img alt="Попередній перегляд аркуша"></figure><div id="choices" hidden></div></section>
 <footer><output></output><button id="designApply">Застосувати</button></footer>`;
 document.body.append(d);
 const $=id=>d.querySelector('#'+id),img=d.querySelector('img'),out=d.querySelector('output');
 const original=initial;
 d.querySelector('article').append($('designVariants'));
 for(const [i,v] of (original.designVariants??[]).entries())$('savedDesign').add(new Option(v.name,String(i+1)));
 const patch={},buttons=new Map(),layers=new Map(sheet.layers.map(l=>[l.id,l]));
 let theme='',draft,timer,url;
 const targets=selection.filter(e=>(['shape','connector','geo','time','visual','flowLane','group'].includes(e.kind)||e.kind==='planMark'&&['marker','room','wall','route','dimension'].includes(e.mark))&&layers.get(e.layerId)?.visible&&!layers.get(e.layerId).locked);
 const first=targets[0];
 for(const [id,name] of Object.entries(modes))$('dm').add(new Option(name,id));
 if(canArrange)$('dm').add(new Option('Аналітичні групи','analytical'));
 let previousLayout=$('dm').value;
 for(const [title,ids] of [['Папір',papers],['Екран',Object.keys(screens)],['Пропорції',Object.keys(formats).filter(k=>k.includes(':'))]]){
  const group=document.createElement('optgroup');group.label=title;
  for(const key of ids)group.append(new Option(sizeLabel(key),key));
  $('df').append(group);
 }
 function syncFrame(){
  for(const opt of $('df').options)if(opt.value)opt.text=sizeLabel(opt.value,$('do').value!=='tall');
  $('dp').parentElement.hidden=!$('df').value||Object.hasOwn(screens,$('df').value);
  $('do').parentElement.hidden=!$('df').value;
 }
 $('df').oninput=$('do').oninput=syncFrame;
 $('df').value=frame?.paper??'';$('do').value=frame?.landscape===false?'tall':'wide';$('dp').value=frame?.margin??10;
 syncFrame();
 $('fitLayout').oninput=()=>{
  if($('fitLayout').checked&&$('dm').value==='keep')$('dm').value='auto';
  $('fitHelp').hidden=!$('fitLayout').checked;
 };
 $('dm').oninput=event=>{
  if($('dm').value==='analytical'){
   event.stopPropagation();$('dm').value=previousLayout;
   openGroups({project,sheet:original,save,closeDesign:()=>d.close()});
   return;
  }
  previousLayout=$('dm').value;
  if($('dm').value==='keep'){$('fitLayout').checked=false;$('fitHelp').hidden=true;}
 };
 $('ds').disabled=!selected.size;
 if(!canArrange)$('dm').closest('details').hidden=true;
 for(const id of ['df','do','dp'])$(id).disabled=!!(sheet.slideFrame||sheet.page);
 const legend=sheet.legendConfig,legendPatch={};
 $('legendEdit').hidden=!legend?.visible;
 if(legend?.visible)for(const [id,key,fallback] of [['Name','title','Легенда'],['Cols','columns',1],['Fill','fill','#ffffff'],['Stroke','stroke','#94a7b7'],['Ink','ink','#142b40']]){
  const el=$('legend'+id);el.value=legend[key]??fallback;
  el.oninput=()=>{legendPatch[key]=key==='columns'?el.valueAsNumber:el.value||fallback};
 }
 const themes=d.querySelector('.themes');
 let hoverTimer,hoverUrl;
 function endHover(){
  clearTimeout(hoverTimer);
  if(hoverUrl){
   URL.revokeObjectURL(hoverUrl);hoverUrl=null;
   if(url&&draft)img.src=url;else img.removeAttribute('src');
  }
 }
 function themeButton(id,name,colors){
  const b=document.createElement('button'),stripe=document.createElement('i');
  stripe.style.background='linear-gradient(90deg,'+colors.map((c,i)=>c+' '+i*100/colors.length+'% '+(i+1)*100/colors.length+'%').join(',')+')';
  b.append(stripe,name);b.dataset.theme=id;themes.append(b);buttons.set(id,b);
  b.onpointerenter=event=>{
   if(event.pointerType!=='mouse'||id===theme||!choices.hidden||!draft)return;
   endHover();
   hoverTimer=setTimeout(()=>{
    if(!d.open||!choices.hidden)return;
    try{
     const {result}=compose($('dm').value,id);
     hoverUrl=URL.createObjectURL(new Blob([result.svg],{type:'image/svg+xml'}));
     img.src=hoverUrl;
    }catch{endHover()}
   },220);
  };
  b.onpointerleave=endHover;
  b.onclick=()=>{$('ownActive').checked=false;theme=id;preview()};
 }
 themeButton('','Як є',['#dbe3ea','#a3b5c5']);
 for(const [id,t] of Object.entries(DIAGRAM_THEMES))themeButton(id,t.name,t.accents);
 const storageKey='atlas.personalThemes.v1';
 const controls={ink:'ownInk',accent:'ownColor',background:'ownPaper',width:'ownWidth',radius:'ownRadius',effect:'ownEffect'};
 const readOwn=()=>Object.fromEntries(Object.entries(controls).map(([k,id])=>[k,['radius','width'].includes(k)?$(id).valueAsNumber:$(id).value]));
 const library=$('libraryTheme'),presets=[];
 function addPreset(entry){
  personalTheme(entry.base,entry.paint);
  if(typeof entry.name!=='string'||entry.name.length>50||!entry.name.trim())throw Error('Назва теми');
  presets.push(entry);library.add(new Option(entry.name,String(presets.length)));
 }
 let canWrite=true;
 try{for(const entry of JSON.parse(localStorage.getItem(storageKey)??'[]'))addPreset(entry)}catch{canWrite=false}
 for(const id of Object.values(controls))$(id).oninput=()=>{$('ownActive').checked=true;library.value=''};
 library.oninput=()=>{
  const item=presets[Number(library.value)-1];if(!item)return;
  for(const [k,id] of Object.entries(controls))$(id).value=item.paint[k];
  $('ownActive').checked=true;theme=item.base;$('ownName').value=item.name;
 };
 $('exportPresets').onclick=async()=>{
  try{
   if(!presets.length||!window.atlasStudio)throw Error('Потрібні збережені теми та ATLAS Desktop');
   const data=new TextEncoder().encode(JSON.stringify({version:1,themes:presets},null,2));
   if(await window.atlasStudio.exportSvg(data,'atlas-themes.json'))out.textContent='Теми експортовано';
  }catch(e){out.textContent=e.message;}
 };
 $('importPresets').onchange=async()=>{
  try{
   const file=$('importPresets').files[0];
   if(!file||file.size>512000||!canWrite)throw Error('Оберіть пакет до 500 КіБ');
   const {version,themes}=JSON.parse(await file.text());
   if(version!==1||!Array.isArray(themes)||!themes.length||themes.length>100)throw Error('Невідомий формат пакета');
   const names=new Set(presets.map(t=>t.name)),fresh=[];
   for(const {base,name,paint} of themes){
    if(typeof name!=='string'||!name.trim()||name.length>50||!Object.hasOwn(DIAGRAM_THEMES,base))throw Error('Некоректна тема');
    personalTheme(base,paint);
    if(!names.has(name)){fresh.push({base,name,paint});names.add(name);}
   }
   if(!fresh.length)throw Error('Усі теми вже є в бібліотеці');
   if(!d.isConnected||!confirm('Додати нові теми до локальної бібліотеки ('+fresh.length+')?'))return;
   localStorage.setItem(storageKey,JSON.stringify([...presets,...fresh]));fresh.forEach(addPreset);
   out.textContent='Додано тем — '+fresh.length;
  }catch(e){out.textContent=e.message;}finally{$('importPresets').value='';}
 };
 $('savePalette').onclick=()=>{
  try{
   if(!canWrite)throw Error('Сховище тем недоступне');
   const entry={base:theme||'signature',paint:readOwn(),name:$('ownName').value.trim()};
   if(!entry.name)throw Error('Введіть назву теми');
   if(presets.some(p=>p.name===entry.name))throw Error('Така назва вже є. Введіть іншу.');
   personalTheme(entry.base,entry.paint);
   localStorage.setItem(storageKey,JSON.stringify([...presets,entry]));
   addPreset(entry);library.value=String(presets.length);library.oninput();preview();
   if(draft)out.textContent='Тему збережено на цьому комп’ютері';
  }catch(e){out.textContent=e.message}
 };
 if(!first)$('fields').textContent='Виберіть елементи на доступному шарі та відкрийте панель знову.';
 else{
  const field=(key,name,type,value,options)=>{
   const label=document.createElement('label'),el=document.createElement(type==='select'?'select':'input');
   if(options)for(const [v,title] of Object.entries(options))el.add(new Option(title,v));
   else el.type=type;
   if(type==='checkbox')el.checked=!!value;else el.value=value;
   if(type==='number')el.step='any';
   el.dataset.paint=key;
   el.oninput=()=>{patch[key]=type==='checkbox'?el.checked:type==='number'?el.valueAsNumber:el.value};
   label.append(name,el);$('fields').append(label);
  };
  const a=first.appearance??{},s=first.style??{};
  field('lock','Захист від зміни теми','checkbox',first.designLocked);
  field('stroke','Контур / лінія / акцент','color',s.stroke??'#315b71');
  if(targets.some(e=>['geo','visual','flowLane'].includes(e.kind)||['marker','room','wall'].includes(e.mark)))field('areaFill','Заливка області','color',s.fill??first.visual?.fill??'#daeaf2');
  const group=targets.find(e=>e.kind==='group');
  if(group){
   const c=group.container??{};
   field('groupFill','Заливка групи','color',c.fill??'#edf3f7');
   field('groupAlpha','Видимість фону, %','number',(c.opacity??.35)*100);
   field('padding','Поля групи · 0–200','number',c.padding??12);
   field('headerHeight','Заголовок · 0–100','number',c.headerHeight??0);
   field('radius','Заокруглення · 0–80','number',c.radius??8);
  }
  if(targets.some(e=>['shape','connector'].includes(e.kind))){
  field('strokeWidth','Товщина · 0–30','number',a.strokeWidth??2);
  field('dash','Штрих','select',a.dash??'solid',{solid:'Суцільний',dash:'Штриховий',dot:'Крапки'});
  field('opacity','Видимість, %','number',(s.opacity??1)*100);
  field('fontSize','Розмір тексту · 8–96','number',a.fontSize??(first.kind==='shape'?14:12));
  field('fontWeight','Насиченість','select',a.fontWeight??600,{400:'Звичайний',600:'Напівжирний',700:'Жирний'});
  }
  if(targets.some(e=>e.kind==='shape')){
   const current=targets.find(e=>e.kind==='shape');
   field('card','Вигляд картки','select','',{'':'Як є',compact:'Звичайна','minimal.circle':'Круглий портрет','minimal.square':'Квадратний портрет','detailed.standard':'Досьє','detailed.banner':'Досьє з банером','detailed.minimal':'Текстове досьє'});
   field('cardShape','Фігура','select','',{'':'Як є',...SHAPE_NAMES});
   field('w','Ширина','number',current.geometry.w);
   field('h','Висота','number',current.geometry.h);
   field('stripe','Кольорова смуга','select',a.stripe??'none',{none:'Без смуги',left:'Ліворуч',right:'Праворуч',top:'Зверху',bottom:'Знизу'});
   field('textAlign','Текст звичайної картки','select',a.textAlign??'auto',{auto:'Автоматично',start:'Ліворуч',middle:'По центру',end:'Праворуч'});
   field('lineSpacing','Міжрядковий інтервал · 1–2,5','number',a.lineSpacing??1.28);
   field('inset','Поля тексту · 0–48','number',a.inset??10);
   field('fill','Заливка','color',s.fill??'#ffffff');field('ink','Текст','color',s.ink??'#203549');
   field('effect','Ефект','select','',{ '':'Як є',flat:'Без ефектів',shadow:'Тінь',gradient:'Градієнт',halo:'Ореол'});
   field('photoRadius','Заокруглення фото, % · 0–50','number',a.photoRadius??10);
   field('photoZoom','Збільшення фото · 100–400%','number',a.photoZoom??100);
   field('photoX','Фокус по горизонталі · 0–100','number',a.photoX??50);
   field('photoY','Фокус по вертикалі · 0–100','number',a.photoY??50);
   field('photo','Розміщення фото','select',first.photo?.layout??'avatar',{avatar:'Портрет',background:'Тло'});
   field('fit','Масштаб фото','select',first.photo?.fit??'cover',{cover:'Заповнити',contain:'Вписати'});
  }
  if(targets.some(e=>e.kind==='connector')){
   field('arrow','Стрілки','select',first.connection?.arrow??'end',{none:'Без стрілок',start:'Початок',end:'Кінець',both:'Обидва кінці'});
   const tips={triangle:'Трикутник',chevron:'Відкритий',diamond:'Ромб',disc:'Коло',bar:'Риска',hollow:'Контурний'};
   field('tipStart','Форма на початку','select',a.tipStart??'triangle',tips);
   field('tipEnd','Форма в кінці','select',a.tipEnd??'triangle',tips);
   field('tipSize','Розмір стрілок · 50–300%','number',a.tipSize??100);
   field('bendRadius','Радіус вигинів · 0–150','number',a.bendRadius??0);
   field('labelBackground','Фон підпису','color',a.labelBackground??'#ffffff');
   field('labelInk','Текст підпису','color',a.labelInk??'#233b51');
  }
  $('individual').open=true;
 }
 const targetIds=new Set(targets.map(e=>e.id));
 function customize(e){
  if(!targetIds.has(e.id)||!Object.keys(patch).length)return e;
  const shape=e.kind==='shape',style={...e.style},a={...e.appearance};
  const r=shape?cardFormat(e,patch):{...e};
  if(e.kind==='group'){
   if('lock' in patch)r.designLocked=patch.lock;
   if(['stroke','groupFill','groupAlpha','padding','headerHeight','radius'].some(key=>key in patch)){
    const c={fill:'#edf3f7',stroke:'#829bad',opacity:.35,padding:12,headerHeight:0,radius:8,...e.container};
    for(const key of ['stroke','padding','headerHeight','radius'])if(key in patch)c[key]=patch[key];
    if(patch.groupFill)c.fill=patch.groupFill;
    if('groupAlpha' in patch)c.opacity=patch.groupAlpha/100;
    r.container=c;r.designCustom=true;
   }
   return r;
  }
  if(!shape&&e.kind!=='connector'){
   if('lock' in patch)r.designLocked=patch.lock;
   if(!patch.stroke&&!patch.areaFill)return r;
   r.designCustom=true;
   if(e.kind==='visual'){
    r.visual={...e.visual};
    if(patch.stroke)r.visual.color=patch.stroke;
    if(patch.areaFill)r.visual.fill=patch.areaFill;
   }else{
    if(patch.stroke)style.stroke=patch.stroke;
    if(patch.areaFill&&e.kind!=='time')style.fill=patch.areaFill;
    if(e.kind==='geo'){style.fill??='#5fa8b5';style.stroke??='#24566c';style.opacity??=1;}
    r.style=style;
   }
   return r;
  }
  r.style=style;r.appearance=a;
  if('lock' in patch)r.designLocked=patch.lock;
  if(Object.keys(patch).some(k=>k!=='lock'))r.designCustom=true;
  for(const k of ['stroke',...(shape?['fill','ink']:[])])if(k in patch)style[k]=patch[k];
  if('opacity' in patch){if(!(patch.opacity>=0&&patch.opacity<=100))throw Error('Видимість 0–100%');style.opacity=patch.opacity/100;}
  for(const k of ['strokeWidth','dash','fontSize',...(shape?['textAlign','stripe','inset','lineSpacing','photoRadius','photoZoom','photoX','photoY']:['tipStart','tipEnd','tipSize','bendRadius','labelBackground','labelInk'])])if(k in patch)a[k]=patch[k];
  if(patch.fontWeight)a.fontWeight=Number(patch.fontWeight);
  if(!shape&&patch.arrow)r.connection={mode:'auto',waypoints:[],...e.connection,arrow:patch.arrow};
  if(shape&&e.photo)r.photo={...e.photo,layout:patch.photo??e.photo.layout,fit:patch.fit??e.photo.fit};
  if(shape&&patch.fill)delete a.gradient;
  if(shape&&patch.effect){
   delete a.shadow;delete a.halo;delete a.gradient;
   if(patch.effect==='gradient')a.gradient={from:'#ffffff',to:style.fill??'#c7dce8',angle:90};
   if(patch.effect==='shadow')a.shadow={color:'#122839',opacity:.22,radius:9,dx:2,dy:5};
   if(patch.effect==='halo')a.halo={color:style.stroke??'#267894',opacity:.45,radius:18};
  }
  return r;
 }
 function compose(mode,look=theme){
   const custom=arguments.length===1&&$('ownActive').checked?readOwn():undefined;
   if(custom&&!look)look='signature';
   let next=sheet;
   if(look){
    const scope=$('scope').value;
    const ids=scope==='sheet'?undefined:scope==='selection'?selected:new Set(sheet.elements.filter(e=>e.kind===scope).map(e=>e.id));
    if(ids&&!ids.size)throw Error('Немає відповідних елементів');
    applyDiagramTheme({project,commit:(_,ops)=>{next=ops[0].record}},{revision:project.revision,sheetId:sheet.id,themeId:look,custom,scope:ids,colorsOnly:$('colors').checked,keepCustom:$('keep').checked});
   }
   next={...next,elements:next.elements.map(customize)};
   if(next.legendConfig&&Object.keys(legendPatch).length)next.legendConfig={...next.legendConfig,...legendPatch};
   const paper=$('df').value,notes=[];
   if(paper)next.printFrame={paper,landscape:$('do').value==='wide',margin:Object.hasOwn(screens,paper)?0:$('dp').valueAsNumber};
   else delete next.printFrame;
   const [w,h]=paper?dimensions(next.printFrame):[16,10],m=next.printFrame?.margin??0;
   if(mode!=='keep'){
    const autoFit=$('fitLayout').checked;
    const r=arrangeGraph(next,{mode,autoFit,resize:autoFit?cardSizer(project,measure):undefined,keepCustom:$('keep').checked,root:selection.find(e=>e.kind==='shape')?.id,ratio:(w-2*m)/(h-2*m),gap:+$('dg').value,angle:+$('da').value,ids:$('ds').checked?selected:undefined});
    next.elements=r.elements;notes.push(modes[r.type]);
    if(autoFit)notes.push('Автопідбір увімкнено');
    if(r.rerouted)notes.push('Обхід карток · '+r.rerouted);
   }
   const p={...project,sheets:project.sheets.map(s=>s.id===sheet.id?next:s)};
   let result=renderSheet(p,sheet.id,{target:'export',measure});
   if(paper&&$('do').value==='auto'){
    const alt={...next,printFrame:{...next.printFrame,landscape:true}};
    const wide=renderSheet({...p,sheets:p.sheets.map(s=>s===next?alt:s)},sheet.id,{target:'export',measure});
    if(wide.bounds.w*wide.bounds.h<result.bounds.w*result.bounds.h){next=alt;result=wide;}
    notes.push(next.printFrame.landscape?'Альбомна':'Книжкова');
   }
   return {next,result,notes,paper};
 }
 const choices=$('choices'),figure=d.querySelector('figure'),urls=[];
 img.title='Клацніть, щоб збільшити або зменшити перегляд';
 img.onclick=event=>{
  const rect=img.getBoundingClientRect();
  const x=(event.clientX-rect.left)/rect.width,y=(event.clientY-rect.top)/rect.height;
  if(figure.classList.toggle('enlarged')){
   figure.scrollLeft=x*img.clientWidth-figure.clientWidth/2;
   figure.scrollTop=y*img.clientHeight-figure.clientHeight/2;
  }else figure.scrollTo(0,0);
 };
 let generation=0;
 function clearChoices(){
  $('bestLayouts').replaceChildren();$('bestLayouts').hidden=true;
  $('groupAdvice').hidden=$('paperAdvice').hidden=true;$('paperAdvice').onclick=null;
  endHover();generation++;choices.hidden=true;figure.hidden=false;choices.replaceChildren();
  for(const src of urls)URL.revokeObjectURL(src);
  urls.length=0;$('compare').textContent='Порівняти 6 варіантів';
 }
 $('compare').onclick=async()=>{
  cancel();
  if(!choices.hidden){preview();return;}
  clearTimeout(timer);clearChoices();
  const epoch=generation;
  draft=null;$('designApply').disabled=true;choices.hidden=false;figure.hidden=true;
  $('compare').textContent='Повернутися до перегляду';
  out.textContent='Виберіть мініатюру для перегляду у великому форматі';
  for(const mode of ['circle','star','tree','side','ellipse','grid']){
   await new Promise(resolve=>setTimeout(resolve,15));
   if(epoch!==generation||!d.open)return;
   const b=document.createElement('button');b.dataset.layout=mode;
   try{
    const {result,notes}=compose(mode),thumb=document.createElement('img');
    const src=URL.createObjectURL(new Blob([result.svg],{type:'image/svg+xml'}));
    urls.push(src);thumb.src=src;thumb.alt=modes[mode];
    b.append(thumb,notes.join(' · '));
    b.onclick=()=>{$('dm').value=mode;preview()};
   }catch(error){b.disabled=true;b.textContent=error.message}
   choices.append(b);
  }
 };
 const optimize=$('optimizeLayout');
 let busy=false,serial=0,optimized=false;
 const normalText='Створити оптимальну схему';
 const buttonLabel=document.createElement('span');
 buttonLabel.textContent=normalText;optimize.replaceChildren(buttonLabel);
 function cancel(){
  if(!busy)return;
  busy=false;serial++;buttonLabel.textContent=normalText;$('layoutBusy').hidden=true;
  void window.atlasStudio.cancelLayout?.()?.catch(()=>{});
 }
 $('groupAdvice').onclick=()=>openGroups({project,sheet:original,save,bundle:true,frame:draft?.printFrame,closeDesign:()=>d.close()});
 function printAdvice(result,next,info){
  $('groupAdvice').hidden=true;
  const button=$('paperAdvice'),frame=next.printFrame;
  button.hidden=true;
  if(!canArrange||sheet.slideFrame||sheet.page||frame&&!papers.includes(frame.paper))return '';
  const small=smallestText(result.svg);
  if(!Number.isFinite(small))return '';
  const current=frame?small*dimensions(frame)[0]*72/25.4/result.bounds.w:null;
  const status=frame?frame.paper+' · мін. '+(current<printFloor&&current>8.95?8.9:current).toFixed(1)+' pt':'';
  const pick=suggestPaper(result,frame?.margin??10,frame?.landscape??true);
  const needsRepair=result.warnings.some(w=>/Caption overlap|overflow:|truncated:/.test(w));
  $('groupAdvice').hidden=!(next.elements.some(e=>e.kind==='shape')&&(!pick||needsRepair||frame&&current<printFloor));
  if(pick&&needsRepair)return [status,'Спершу усуньте накладання або обрізання тексту.'].filter(Boolean).join(' · ');
  if(!pick){
   if(!next.elements.some(e=>e.kind==='shape'))return [status,'Друкуйте частинами.'].filter(Boolean).join(' · ');
   button.textContent='Аналітичні групи · від 10 pt';
   button.title='Окремий список карток із посиланнями замість ліній, без додаткових полів. Схема зберігається.';
   button.onclick=()=>openGroups({project,sheet:original,save,closeDesign:()=>d.close()});
   button.hidden=false;
   return [status,'Навіть на A0 менше 9 pt. Друкуйте частинами або перегляньте групи.'].filter(Boolean).join(' · ');
  }
  const f=pick.frame;

  if(frame?.paper===f.paper&&current>=printFloor)return status+' · найменший формат від 9 pt';
  button.textContent='Спробувати '+f.paper+' · '+(f.landscape?'альбомна':'книжкова')+' · '+pick.pt.toFixed(1)+' pt';
  button.title='Найменший формат із текстом від 9 pt. Змінює лише попередній перегляд.';
  button.hidden=false;
  button.onclick=()=>{
   if(draft!==next||busy)return;
   try{
    // Keep optimized positions, routes, and manual overrides intact.
    const candidate={...next,printFrame:f};
    const r=renderSheet({...project,sheets:project.sheets.map(s=>s.id===sheet.id?candidate:s)},sheet.id,{target:'export',measure});
    const issues=res=>res.warnings.filter(w=>/Caption overlap|Route fallback|overflow:|truncated:/.test(w)).length;
    if(issues(r)>issues(result)||smallestText(r.svg)*dimensions(f)[0]*72/25.4/r.bounds.w<printFloor){
     out.textContent='Після зміни формату є конфлікти. Збережено попередній вигляд. Спробуйте оптимізацію.';return;
    }
    $('df').value=f.paper;$('do').value=f.landscape?'wide':'tall';$('dp').value=f.margin;syncFrame();
    if(url)URL.revokeObjectURL(url);
    img.src=url=URL.createObjectURL(new Blob([r.svg],{type:'image/svg+xml'}));
    draft=candidate;
    out.textContent=[info?statusFor(r,f,{...info,frame:f},candidate):r.warnings.length?'Перевірте попередження · '+r.warnings.length:'',printAdvice(r,candidate,info)].filter(Boolean).join(' · ');
   }catch(error){out.textContent=error.message;}
  };
  return [status,'Рекомендовано '+f.paper+' · від '+pick.pt.toFixed(1)+' pt'].filter(Boolean).join(' · ');
 }
 function statusFor(result,frame,info,preview){
  const small=screens[frame?.paper]?smallestText(result.svg):Infinity;
  const collisions=result.warnings.filter(w=>w.startsWith('Caption overlap:')).length;
  const cut=result.warnings.filter(w=>/overflow:|truncated:/.test(w)).length;
  const messages=[modes[info.type],'Варіантів · '+info.attempts,'Конфлікти підписів · '+collisions,'Перетини ≈ '+info.crossings];
  const methodNames={tight:'Щільні ряди',neighbourhoods:'Пов’язані групи',tracks:'Уточнені маршрути',local:'Локальний пошук',districts:'Групи та зв’язки',rows:'За сусідніми зв’язками',dot:'Ієрархія · Graphviz',sfdp:'Мережа · Graphviz',cola:'Групи · WebCola',pack:'Компактні групи'};
  if(methodNames[info.method])messages[0]=methodNames[info.method];
  else if(info.method)messages[0]=info.method==='adaptive'?'Адаптивне заповнення':info.method==='compact'?'Автоматично · ущільнено':'Автоматично · за зв’язками';
  const q=layoutQuality(result,info);
  if(q.fill>0&&q.fill<=1)messages.push('Картки займають '+Math.round(100*q.fill)+'% робочої площі');
  if(papers.includes(frame?.paper)&&q.size<printFloor){
   const floor=smallestText(result.svg);
   const limiting=new Set();
   const detailed=new Set(preview.elements.filter(e=>layoutCard(e).cardDisplay?.mode==='detailed').map(e=>e.id));
   for(const patch of info.changes){
    const a=patch.appearance;
    if(a?.fontSize===floor)limiting.add(patch.geometry?'назви':'підписи зв’язків');
    if(detailed.has(patch.id)&&a?.cardText?.some(t=>t.size===floor))limiting.add('поля карток');
   }
   messages.push('До 9 pt бракує '+(printFloor-q.size).toFixed(1)+' pt'+(limiting.size?' ('+[...limiting].join(', ')+')':''));
  }
  if(result.branches)messages.push('Спільні відгалуження · '+result.branches);
  if(info.tested)messages.push('Перевірено переміщень · '+info.tested);
  if(info.enlarged)messages.push('Збільшено текст у картках · '+info.enlarged);
  if(info.frame&&$('do').value==='auto')messages.push(info.frame.landscape?'Альбомна':'Книжкова');
  if(info.missing)messages.push('Резервні маршрути · '+info.missing);
  const blocked=result.warnings.filter(w=>w.startsWith('Route fallback:')).length;
  if(blocked)messages.push('Перевірте маршрути · '+blocked);
  if(info.shared)messages.push('Спільні відрізки ≈ '+info.shared);
  if(cut)messages.push('Не вмістилося текстів · '+cut);
  if(info.errors.length)messages.push('Пропущено варіантів · '+info.errors.length);
  if(!info.fonts)messages.push('Оцінка шрифту приблизна');
  if(frame&&Number.isFinite(small)){
   if(screens[frame.paper]){
    const px=small*screens[frame.paper][frame.landscape?1:2]/result.bounds.w;
    messages.push(frame.paper+' · мін. '+px.toFixed(1)+' px'+(px<12?' · збільште розмір екрана':''));
   }
  }
  return messages.join('  ·  ');
 }
 optimize.hidden=!window.atlasStudio?.optimizeLayout||!canArrange;
 d.querySelector('.layoutHint').hidden=optimize.hidden;
 optimize.onclick=async()=>{
  if(busy){cancel();preview();return;}
  clearTimeout(timer);clearChoices();figure.classList.remove('enlarged');
  const token=++serial;
  $('groupAdvice').hidden=$('paperAdvice').hidden=true;
  busy=true;$('layoutBusy').hidden=false;draft=null;$('designApply').disabled=true;
  buttonLabel.textContent='Скасувати обчислення';
  out.textContent='Підбираємо розмір карток, маршрути та підписи…';
  try{
   if($('dm').value==='keep')$('dm').value='auto';
   previousLayout=$('dm').value;
   const {next:raw}=compose('keep');
   const portfolio=$('dm').value==='auto'&&!$('ds').checked&&!sheet.slideFrame&&!sheet.page;
   const uniform=portfolio&&$('cardSize').value==='uniform';
   const base=portfolio?profiledSheet(raw,$('detailProfile').value,$('keep').checked,$('codes').checked,uniform):raw;
   const labels=new Map([...project.entities,...project.relations].map(e=>[e.id,e.label]));
   const facts=new Set();
   const elements=base.elements.filter(e=>['shape','connector','group','visual','component','rasterImage'].includes(e.kind)).map(e=>{
    e=layoutCard(e);
    if(e.fact?.kind==='entity')facts.add(e.fact.id);
    return {kind:e.kind,id:e.id,layerId:e.layerId,label:e.labelOverride??labels.get(e.fact?.id)??e.label??'',
     geometry:e.geometry,shape:e.shape??e.legacy?.kind,style:{opacity:e.style?.opacity},parentGroupId:e.parentGroupId,collapsed:e.collapsed,
     pinned:e.pinned,layoutPinned:e.layoutPinned,designLocked:e.designLocked,designCustom:e.designCustom,
     appearance:e.appearance,photo:e.photo?{layout:e.photo.layout,fit:e.photo.fit,data:''}:undefined,
     cardDisplay:e.cardDisplay,card:e.card,fact:e.fact,connection:e.connection,from:e.from,to:e.to};
   });
   const entities=project.entities.filter(e=>facts.has(e.id)).map(({id,label,category,tags,cardFields,confidence,sourceIds})=>({id,label,category,tags,cardFields,confidence,sourceIds}));
   const canvas=document.getElementById('canvas');
   const request={portfolio,uniform,compare:true,canvasRatio:canvas?.clientHeight?canvas.clientWidth/canvas.clientHeight:1.6,adaptive:$('adaptiveFill').checked&&$('dm').value==='auto'&&!$('ds').checked&&!sheet.slideFrame&&!sheet.page,sheet:{layers:sheet.layers,elements},entities,frame:base.printFrame,mode:$('dm').value,
    keepCustom:$('keep').checked,autoOrientation:$('do').value==='auto',gap:+$('dg').value,angle:+$('da').value,
    root:selection.find(e=>e.kind==='shape')?.id,ids:$('ds').checked?[...selected]:null};
   // Candidate previews need photo dimensions and layout, not repeated
   // multi-megabyte PNG strings. Only the full sheet can become the draft.
   const pixel='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
   function evaluate(info,light=false){
    const next={...base};
    const updates=new Map(info.changes.map(e=>[e.id,e]));
    next.elements=next.elements.map(e=>{
     const change=updates.get(e.id);if(!change)return e;
     const updated={...e,...change};
     if(change.shape==='round'&&e.shape==='person'&&e.photo?.layout==='avatar')updated.photo={...e.photo,fit:'contain'};
     if(updated.layoutRoute===null)delete updated.layoutRoute;
     return updated;
    });
    if(info.frame)next.printFrame=info.frame;
    const sample=light?{...next,elements:next.elements.map(e=>e.photo?{...e,photo:{...e.photo,data:pixel}}:e)}:next;
    const captions=[];
    const result=renderSheet({...project,sheets:project.sheets.map(s=>s.id===sheet.id?sample:s)},sheet.id,{target:'export',measure,onCaption:(b,id)=>captions.push({...b,id})});
    const conflicts=result.warnings.filter(w=>/Caption overlap|Route fallback|overflow:|truncated:/.test(w)).length;
    return {next,info,result,conflicts,captions,quality:layoutQuality(result,info)};
   }
   const pool=[];
   const links=elements.filter(e=>e.kind==='connector').length;
   const goal=papers.includes(base.printFrame?.paper)?printFloor:16;
   const compare=(a,b)=>portfolioRank(a.quality,b.quality,goal,links);
   function remember(candidate){
    if(portfolio)pool.push({quality:candidate.quality,info:candidate.info});
    return candidate;
   }
   // Rendering labels is CPU intensive. Let input and cancellation run
   // between previews; never apply an obsolete result after a new request.
   async function checkpoint(){
    await new Promise(resolve=>setTimeout(resolve,0));
    if(token!==serial||!d.open)throw Error('Обчислення скасовано');
   }
   async function choose(proposal,refine=true){
    const {alternatives=[],...baseInfo}=proposal;
    if(!baseInfo.frame&&request.adaptive){
     baseInfo.canvasWidth=canvas?.clientWidth||1200;
     baseInfo.canvasHeight=canvas?.clientHeight||750;
    }
    let current=remember(evaluate(baseInfo,alternatives.length>0));
    const baseline=current.quality,paper=papers.includes(baseInfo.frame?.paper);
    const flexible=alternatives.filter(o=>o.method==='adaptive');
    for(const option of alternatives.filter(o=>o.method!=='adaptive')){
     await checkpoint();
     try{
      const alt=remember(evaluate({...baseInfo,...option},true));
      if(preferLayout(alt.quality,baseline)&&rankLayout(alt.quality,current.quality,paper)<0)current=alt;
     }catch{baseInfo.errors.push(option.method);}
    }
    // Require improvements over the existing winner, including the
    // compact / community proposals, before replacing it.
    const reference=current.quality;
    for(const option of flexible){
     await checkpoint();
     try{
      if(option.missing>reference.missing)continue;
      let alt=remember(evaluate({...baseInfo,...option},true));
      // Browser font metrics can differ from worker estimates. Retry just
      // the affected cards without moving ports or shrinking the rest.
      if(portfolio&&!request.uniform&&alt.quality.cut&&!alt.quality.labels){
       const ids=new Set(alt.result.warnings.filter(w=>/overflow:/.test(w)).map(w=>w.split(': ').at(-1)));
       const changes=alt.info.changes.map(p=>{
        if(!ids.has(p.id)||!p.geometry||!p.appearance?.fontSize)return p;
        const e=base.elements.find(e=>e.id===p.id);
        if(!e||e.designLocked||request.keepCustom&&e.designCustom)return p;
        const a={...p.appearance,fontSize:Math.max(8,Math.floor(p.appearance.fontSize*.9))};
        if(a.cardText)a.cardText=a.cardText.map(t=>({...t,size:Math.max(8,Math.floor(t.size*.9))}));
        return {...p,appearance:a};
       });
       alt=remember(evaluate({...alt.info,changes},true));
      }
      const q=alt.quality;
      if(!preferLayout(q,reference)||q.mean<reference.mean||q.fill<reference.fill)continue;
      if(q.size>current.quality.size||q.size===current.quality.size&&q.fill>current.quality.fill)current=alt;
     }catch{baseInfo.errors.push(option.method);}
    }
    const best=pool.slice().sort(compare)[0];
    if(best&&compare(best,current)<0)current=evaluate(best.info,true);
    if(refine&&portfolio&&flexible.length&&links&&current.info.changes.length>=6){
     out.textContent='Уточнюємо розташування карток і зменшуємо перетини…';
     try{
      const pass=await window.atlasStudio.optimizeLayout({...request,frame:current.info.frame,refine:current.info.changes});
      if(token!==serial||!d.open)throw Error('Обчислення скасовано');
      const start=current;
      for(const option of pass.alternatives){
       await checkpoint();
       if(option.missing>start.quality.missing)continue;
       // A compact trial must not buy a small gain with a tangle of lines.
       if(['tight','neighbourhoods'].includes(option.method)&&option.crossings+3*option.shared>
          (start.quality.crossings+3*start.quality.shared)*1.18+2)continue;
       const alt=remember(evaluate({...start.info,...option},true));
       const q=alt.quality,b=start.quality;
       const cleaner=q.crossings<=b.crossings&&q.shared<=b.shared;
       const larger=q.size>=b.size*1.12&&q.crossings<=b.crossings*1.08&&q.shared<=b.shared;
       if(q.size+.001>=b.size&&q.fill>=b.fill-.003&&(cleaner||larger)&&
          q.cut<=b.cut&&q.labels<=b.labels&&q.fallback<=b.fallback&&compare(alt,current)<0)current=alt;
      }
      current.info.tested=pass.tested;
      current.info.attempts+=pass.attempts;
      current.info.errors.push(...pass.errors);
     }catch(error){
      if(token!==serial||!d.open)throw error;
      current.info.errors.push('Додатковий пошук');
     }
    }
    if(flexible.length){
     const winner=current;
     const hold=new Set();
     for(const expand of uniform?[0]:portfolio?[0,4.2,3.5,2.2,1]:[0,1]){
      await checkpoint();
      try{
       const input=expand?expandCards(winner.info,base,winner.captions,request.keepCustom,expand,hold):winner.info;
       const boosted=fillTypography(input,base,project,measure,request.keepCustom,uniform);
       if(!boosted.enlarged&&boosted===winner.info)continue;
       const alt=evaluate(boosted,true),q=alt.quality,b=current.quality;
       if(q.cut<=b.cut&&q.labels<=b.labels&&q.fallback<=b.fallback&&q.size>=b.size-1e-6&&
          q.mean>=b.mean&&q.fill>=b.fill-1e-6){
        current=alt;
        if(expand>1)break;
       }else if(expand&&q.labels>b.labels){
        // Freeze only the vicinity of a failed caption on the next pass.
        const ids=new Set(alt.result.warnings.filter(w=>w.startsWith('Caption overlap: ')).map(w=>w.slice(17)));
        const near=[...alt.captions,...winner.captions].filter(c=>ids.has(c.id));
        for(const e of base.elements)if(ids.has(e.id)){hold.add(e.from);hold.add(e.to);}
        for(const {id,geometry:g} of boosted.changes)if(g&&near.some(c=>
          Math.max(g.x-c.x-c.w,c.x-g.x-g.w,g.y-c.y-c.h,c.y-g.y-g.h)<220))hold.add(id);
       }
      }catch{baseInfo.errors.push('adaptive');}
     }
    }
    if(flexible.length&&current.info.routed&&current.quality.size<(paper?10:16)){
     // Allow a larger caption only after the renderer checks all labels.
     try{
      const byId=new Map(base.elements.map(e=>[e.id,e]));
      const initial=current;
      // Retry only the captions that fit. A single crowded junction should
      // not force every other label back to the smallest font.
      for(const multiplier of [1.32,1.16,1.08,1.04]){
       await checkpoint();
       const hold=new Set();
       for(let retry=0;retry<(portfolio?3:2);retry++){
        const changes=initial.info.changes.map(p=>{
         const e=byId.get(p.id),a=p.appearance;
         if(hold.has(p.id)||!p.layoutRoute||!a?.fontSize||e.designLocked||request.keepCustom&&e.designCustom)return p;
         const fontSize=Math.min(96,Math.ceil(a.fontSize*multiplier));
         return {...p,appearance:{...a,fontSize,
          strokeWidth:Math.min(30,Math.round(fontSize*1.5)/10),tipSize:105}};
        });
        const alt=evaluate({...initial.info,changes},true),q=alt.quality,b=current.quality;
        if(q.cut<=b.cut&&q.labels<=b.labels&&q.fallback<=b.fallback&&(q.size>b.size&&q.mean>=initial.quality.mean||q.size===b.size&&q.mean>b.mean))current=alt;
        const before=hold.size;
        for(const warning of alt.result.warnings){
         const m=/^(?:Caption overlap|Connector label truncated): (.+)$/.exec(warning);
         if(m)hold.add(m[1]);
        }
        if(hold.size===before)break;
        if(portfolio){
         // A later caption can be forced out of its slot by an earlier
         // enlarged one. Retry that neighbourhood at its previous size.
         const blocked=initial.captions.filter(c=>hold.has(c.id));
         for(const c of alt.captions)if(blocked.some(o=>
          Math.max(o.x-c.x-c.w,c.x-o.x-o.w,o.y-c.y-c.h,c.y-o.y-o.h)<55))hold.add(c.id);
        }
       }
       if(current!==initial&&(current.quality.size>initial.quality.size||current.quality.mean>initial.quality.mean*1.08))break;
      }
     }catch{baseInfo.errors.push('captions');}
    }
    // Raise the smallest type first. Allow some large labels to yield
    // space if that increases the print floor without introducing defects.
    if(portfolio&&flexible.length&&current.quality.size<goal){
     const source=new Map(base.elements.map(e=>[e.id,e]));
     const initial=current,low=smallestText(initial.result.svg);
     const sign=q=>q.cut+q.labels+q.fallback+q.missing;
     for(const scale of [1.24,1.12,1.04]){
      await checkpoint();
      const floor=Math.min(96,Math.ceil(low*scale));
      if(!(floor>low))break;
      const changes=initial.info.changes.map(p=>{
       const e=source.get(p.id),a=p.appearance;
       if(!a?.fontSize||!e||e.designLocked||request.keepCustom&&e.designCustom)return p;
       if(p.layoutRoute)return {...p,appearance:{...a,fontSize:Math.max(floor,a.fontSize)}};
       if(!p.geometry||!['rect','round','person','document'].includes(p.shape??e.shape??'rect'))return p;
       const appearance={...a,fontSize:Math.max(a.fontSize,floor)};
       if(a.cardText&&layoutCard(e).cardDisplay?.mode==='detailed')appearance.cardText=a.cardText.map(t=>({...t,size:Math.max(t.size,floor)}));
       return {...p,appearance};
      });
      let alt=evaluate({...initial.info,changes},true);
      if(alt.quality.labels&&!alt.quality.cut){
       // Free only the neighbourhood of a crowded caption. Do not
       // sacrifice large, readable labels elsewhere on the sheet.
       const bad=new Set(alt.result.warnings.filter(w=>w.startsWith('Caption overlap: ')).map(w=>w.slice(17)));
       const zones=alt.captions.filter(c=>bad.has(c.id));
       const nearby=new Set(alt.captions.filter(c=>zones.some(o=>Math.max(o.x-c.x-c.w,c.x-o.x-o.w,o.y-c.y-c.h,c.y-o.y-o.h)<140)).map(c=>c.id));
       const retry=changes.map(p=>{
        const e=source.get(p.id);
        if(!p.layoutRoute||!nearby.has(p.id)||!p.appearance?.fontSize||e.designLocked||request.keepCustom&&e.designCustom)return p;
        return {...p,appearance:{...p.appearance,fontSize:floor}};
       });
       await checkpoint();
       alt=evaluate({...initial.info,changes:retry},true);
      }
      const q=alt.quality,b=initial.quality;
      // A single long field or busy route should not stop the other
      // small labels from growing. Roll back the conflicting areas only.
      if(!uniform&&(q.cut||q.labels)&&!sign(b)&&scale===1.12){
       const keep=new Set(alt.result.warnings.filter(w=>/overflow:|truncated:|Caption overlap:/.test(w)).map(w=>w.split(': ').at(-1)));
       const obstacles=initial.captions.filter(c=>keep.has(c.id));
       for(const c of alt.captions)if(obstacles.some(o=>Math.max(o.x-c.x-c.w,c.x-o.x-o.w,o.y-c.y-c.h,c.y-o.y-o.h)<90))keep.add(c.id);
       const retry=changes.map((p,i)=>keep.has(p.id)?initial.info.changes[i]:p);
       await checkpoint();
       const partial=evaluate({...initial.info,changes:retry},true);
       const v=partial.quality;
       if(!sign(v)&&v.size>=current.quality.size&&v.mean>current.quality.mean)current=partial;
      }
      if(sign(q)||q.size<=b.size+.01||q.mean<b.mean*.97)continue;
      current=alt;break;
     }
    }
    if(portfolio&&base.elements.some(e=>e.layoutCodes)){
     await checkpoint();
     const changes=current.info.changes.map(p=>p.layoutRoute?{...p,layoutRoute:{...p.layoutRoute,fan:true}}:p);
     const fan=evaluate({...current.info,changes},true);
     if(fan.result.branches&&fan.conflicts<=current.conflicts&&fan.quality.size>=current.quality.size&&
        fan.quality.labels<=current.quality.labels&&fan.quality.cut<=current.quality.cut)current=fan;
    }
    return current;
   }
   const proposal=await window.atlasStudio.optimizeLayout(request);
   if(token!==serial||!d.open)return;
   let chosen=await choose(proposal);
   if(token!==serial||!d.open)return;
   if((chosen.quality.labels||chosen.quality.fallback)&&elements.length<=700){
    out.textContent='Перевіряємо підписи з більшими проміжками…';
    try{
     const second=await window.atlasStudio.optimizeLayout({...request,gap:request.gap+70});
     if(token!==serial||!d.open)return;
     const alt=await choose(second,false);
     if(token!==serial||!d.open)return;
     const total=chosen.info.attempts+alt.info.attempts;
     if(portfolio?compare(alt,chosen)<0:alt.conflicts<chosen.conflicts&&preferLayout(alt.quality,chosen.quality)&&
        (!request.adaptive||alt.quality.mean>=chosen.quality.mean&&alt.quality.fill>=chosen.quality.fill))chosen=alt;
     chosen.info.attempts=total;
    }catch{
     if(token!==serial||!d.open)return;
     chosen.info.errors.push('Не вдалося перевірити більший інтервал');
    }
   }
   const tabs=$('bestLayouts');
   const geometry=info=>JSON.stringify(info.changes.filter(e=>e.geometry).map(e=>[e.id,e.geometry.x,e.geometry.y,e.geometry.w,e.geometry.h]).sort());
   // Keep the recommendation selected. Compare only complete, rendered
   // alternatives, with consistent units and no repeated geometry.
   const picks=[chosen],titles=['Збалансований'];
   const used=new Set([geometry(chosen.info)]);
   const clear=pool.filter(({quality:q})=>!q.cut&&!q.labels&&!q.fallback&&!q.missing);
   const largest=(a,b)=>b.quality.size-a.quality.size||b.quality.mean-a.quality.mean||compare(a,b);
   const compact=(a,b)=>a.quality.paperRank-b.quality.paperRank||b.quality.fill-a.quality.fill||compare(a,b);
   for(const [title,sort] of [['Максимальна читабельність',largest],['Компактний',compact]]){
    const entry=clear.sort(sort).find(o=>!used.has(geometry(o.info))&&
     (sort===largest||o.quality.size>=Math.min(goal,chosen.quality.size*.8)));
    if(!entry)continue;
    used.add(geometry(entry.info));
    const better=sort===largest?entry.quality.size>chosen.quality.size+.001:entry.quality.paperRank<chosen.quality.paperRank||entry.quality.paperRank===chosen.quality.paperRank&&entry.quality.fill>chosen.quality.fill;
    if(!better&&sort===largest)titles[0]+=' · найбільший текст';
    picks.push(entry);
    titles.push(better?title:entry.quality.crossings<chosen.quality.crossings?'Менше перетинів':'Варіант '+picks.length);
   }
   function show(candidate,index){
    const {info,result,next}=candidate;
    if(info.frame){$('df').value=info.frame.paper;if($('do').value!=='auto')$('do').value=info.frame.landscape?'wide':'tall';syncFrame();}
    if(url)URL.revokeObjectURL(url);
    url=URL.createObjectURL(new Blob([result.svg],{type:'image/svg+xml'}));img.src=url;
    const count=next.elements.filter(e=>e.layoutDetail).length;
    out.textContent=[request.uniform?'Однакові картки':'',statusFor(result,info.frame,info,next),count?'Скорочено карток · '+count:'',printAdvice(result,next,info)].filter(Boolean).join(' · ');
    Array.from(tabs.children).forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
    draft=next;optimized=true;$('designApply').disabled=false;
   }
   if(picks.length>1){
    tabs.hidden=false;
    picks.forEach(({info,quality:q},i)=>{
     const b=document.createElement('button');
     const unit=papers.includes(info.frame?.paper)?' pt':' px';
     const format=!q.labels&&!q.cut&&!q.missing&&!q.fallback&&papers[q.paperRank]&&unit===' pt'?' · від '+papers[q.paperRank]:'';
     const min=Number.isFinite(q.size)&&(info.frame?unit===' pt'||screens[info.frame.paper]:info.canvasWidth)?(unit===' pt'&&q.size<printFloor&&q.size>8.95?8.9:q.size).toFixed(1)+unit:'';
     b.textContent=titles[i];
     const note=document.createElement('small');
     note.textContent=[min,'Перетини ≈ '+q.crossings].filter(Boolean).join(' · ')+format;
     b.append(note);
     b.title=unit===' pt'?'Найменший текст, перетини та найменший формат для друку від 9 pt':'Оцінка для поточного розміру зображення';
     b.onclick=()=>{
      if(token!==serial||busy)return;
      try{show(evaluate(info),i);}catch(error){out.textContent=error.message;}
     };
     tabs.append(b);
    });
   }
   show(evaluate(chosen.info),0);
  }catch(error){if(token===serial)out.textContent=error.message;}
  finally{if(token===serial){busy=false;$('layoutBusy').hidden=true;buttonLabel.textContent=normalText;}}
 };
 function preview(){
  optimized=false;cancel();
  clearTimeout(timer);clearChoices();figure.classList.remove('enlarged');figure.scrollTo(0,0);draft=null;$('designApply').disabled=true;
  try{
   for(const [id,b] of buttons)b.setAttribute('aria-pressed',String(theme===id));
   const {next,result,notes,paper}=compose($('dm').value);
   if(url)URL.revokeObjectURL(url);
   url=URL.createObjectURL(new Blob([result.svg],{type:'image/svg+xml'}));img.src=url;
   if(Object.hasOwn(screens,paper))notes.push(sizeLabel(paper,next.printFrame.landscape));
   const advice=printAdvice(result,next);
   if(advice)notes.push(advice);
   const overflow=result.warnings.filter(w=>/overflow:|truncated:/.test(w)).length;
   const blocked=result.warnings.filter(w=>w.startsWith('Route fallback:')).length;
   if(overflow)notes.push('Текст не вмістився · '+overflow);
   if(blocked)notes.push('Перевірте маршрути · '+blocked);
   if(!overflow&&!blocked&&result.warnings.length)notes.push(result.warnings[0]);
   out.textContent=notes.join('  ·  ')||'Перегляд без зміни проєкту';
   draft=next;$('designApply').disabled=false;
  }catch(error){out.textContent=error.message;img.removeAttribute('src');}
 }
 function syncAdaptive(){
  const visible=!optimize.hidden&&!sheet.slideFrame&&!sheet.page&&['auto','keep'].includes($('dm').value)&&!$('ds').checked;
  $('cardSizeRow').hidden=$('profileRow').hidden=!visible;
  $('cardSizeHelp').hidden=!visible||$('cardSize').value!=='uniform';
  $('codesRow').hidden=!visible||$('detailProfile').value==='detailed';
  $('adaptiveRow').hidden=$('adaptiveHelp').hidden=!visible;
 }
 syncAdaptive();
 d.oninput=event=>{
  $('groupAdvice').hidden=$('paperAdvice').hidden=true;
  $('bestLayouts').hidden=true;
  syncAdaptive();
  if(['detailProfile','cardSize','codes'].includes(event.target.id)){cancel();optimize.click();return;}
  cancel();draft=null;clearTimeout(timer);$('designApply').disabled=true;
  // Switch to manual preview immediately, before a second input can
  // replace the pending timer and revive a previous optimization.
  if(!['df','do','dp','dm','dg','da','ds','adaptiveFill','detailProfile','cardSize','codes'].includes(event.target.id)||$('dm').value==='keep')optimized=false;
  timer=setTimeout(()=>{if(optimized)optimize.click();else preview()},130);
 };
 d.onchange=()=>{if(timer&&!optimized)preview()};
 d.onclose=()=>{cancel();clearTimeout(timer);clearChoices();if(url)URL.revokeObjectURL(url);d.remove()};
 $('savedDesign').oninput=event=>event.stopPropagation();
 $('savedDesign').onchange=event=>{
  event.stopPropagation();
  try{
   const index=Number($('savedDesign').value)-1;
   const base=index<0?original:recallDesign(original,index);
   renderSheet({...project,sheets:project.sheets.map(s=>s.id===base.id?base:s)},base.id,{target:'export',measure,boundsOnly:true});
   d.close();
   const reopened=openDesign({project,sheet:base,selection:base.elements.filter(e=>selected.has(e.id)),measure,save,initial:original});
   reopened.querySelector('#savedDesign').value=index<0?'':String(index+1);
  }catch(e){out.textContent=e.message}
 };
 $('saveVariant').onclick=()=>{
  try{
   if(busy)return;if(!draft)preview();if(!draft)return;
   const name=$('variantName').value.trim();
   if(!name)throw Error('Введіть назву варіанта');
   save(rememberDesign(draft,name));d.close();
  }catch(e){out.textContent=e.message}
 };
 $('designClose').onclick=()=>d.close();
 $('designReset').onclick=()=>{d.close();openDesign({project,sheet:original,selection,measure,save})};
 $('designApply').onclick=()=>{try{if(draft){save(draft);d.close()}}catch(e){out.textContent=e.message}};
 d.showModal();preview();return d;
}
