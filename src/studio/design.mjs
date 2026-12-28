import {arrangeGraph,modes,formats,dimensions} from '../core/composition.mjs';
import {applyDiagramTheme,DIAGRAM_THEMES} from '../core/presentation.mjs';
import {renderSheet} from '../core/render.mjs';

export function openDesign({project,sheet,selection,measure,save}){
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
 #atlasDesign output{flex:1;font-size:13px}
 </style>
 <header><b>Оформлення аркуша</b><span style="flex:1"></span><button id="designReset">Скинути зміни</button><button id="designClose">Закрити</button></header>
 <section><article>
 <details open><summary>01　Компонування та аркуш</summary>
 <label>Розміщення<select id="dm"></select></label>
 <label>Інтервал<select id="dg"><option value="24">Щільний</option><option value="48" selected>Звичайний</option><option value="88">Вільний</option></select></label>
 <label>Початковий кут °<input id="da" type="number" min="-360" max="360" value="0"></label>
 <label>Рухати лише вибрані<input type="checkbox" id="ds"></label>
 <label>Формат<select id="df"><option value="">Без рамки</option></select></label>
 <label>Орієнтація<select id="do"><option value="wide">Альбомна</option><option value="tall">Книжкова</option><option value="auto">Автоматична</option></select></label>
 <label>Поля, мм<input type="number" id="dp" min="0" max="50" value="10"></label>
 </details>
 <details open><summary>02　Стиль і палітра</summary>
 <label>Застосувати до<select id="scope"><option value="sheet">Аркуша</option><option value="selection">Вибраного</option><option value="shape">Карток</option><option value="connector">Зв’язків</option></select></label>
 <label>Лише кольори<input type="checkbox" id="colors"></label>
 <label>Зберегти ручні зміни<input type="checkbox" id="keep" checked></label>
 <div class="themes"></div></details>
 <details id="individual"><summary>03　Деталі вибраного (${selected.size})</summary>
 <div id="fields"></div></details>
 </article><figure><img alt="Попередній перегляд аркуша"></figure></section>
 <footer><output></output><button id="designApply">Застосувати</button></footer>`;
 document.body.append(d);
 const $=id=>d.querySelector('#'+id),img=d.querySelector('img'),out=d.querySelector('output');
 const patch={},buttons=new Map(),layers=new Map(sheet.layers.map(l=>[l.id,l]));
 let theme='',draft,timer,url;
 const targets=selection.filter(e=>['shape','connector'].includes(e.kind)&&layers.get(e.layerId)?.visible&&!layers.get(e.layerId).locked);
 const first=targets[0];
 for(const [id,name] of Object.entries(modes))$('dm').add(new Option(name,id));
 for(const key of Object.keys(formats))$('df').add(new Option(key,key));
 $('df').value=frame?.paper??'';$('do').value=frame?.landscape===false?'tall':'wide';$('dp').value=frame?.margin??10;
 $('ds').disabled=!selected.size;
 if(!canArrange)d.querySelector('details').hidden=true;
 for(const id of ['df','do','dp'])$(id).disabled=!!(sheet.slideFrame||sheet.page);
 const themes=d.querySelector('.themes');
 function themeButton(id,name,colors){
  const b=document.createElement('button'),stripe=document.createElement('i');
  stripe.style.background='linear-gradient(90deg,'+colors.map((c,i)=>c+' '+i*100/colors.length+'% '+(i+1)*100/colors.length+'%').join(',')+')';
  b.append(stripe,name);b.dataset.theme=id;themes.append(b);buttons.set(id,b);
  b.onclick=()=>{theme=id;preview()};
 }
 themeButton('','Як є',['#dbe3ea','#a3b5c5']);
 for(const [id,t] of Object.entries(DIAGRAM_THEMES))themeButton(id,t.name,t.accents);
 if(!first)$('fields').textContent='Виберіть картки або лінії на доступному шарі та відкрийте панель знову.';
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
  field('stroke','Контур / лінія','color',s.stroke??'#315b71');
  field('strokeWidth','Товщина · 0–30','number',a.strokeWidth??2);
  field('dash','Штрих','select',a.dash??'solid',{solid:'Суцільний',dash:'Штриховий',dot:'Крапки'});
  field('opacity','Видимість, %','number',(s.opacity??1)*100);
  field('fontSize','Розмір тексту · 8–96','number',a.fontSize??(first.kind==='shape'?14:12));
  field('fontWeight','Насиченість','select',a.fontWeight??600,{400:'Звичайний',600:'Напівжирний',700:'Жирний'});
  if(targets.some(e=>e.kind==='shape')){
   field('fill','Заливка','color',s.fill??'#ffffff');field('ink','Текст','color',s.ink??'#203549');
   field('effect','Ефект','select','',{ '':'Як є',flat:'Без ефектів',shadow:'Тінь',gradient:'Градієнт',halo:'Ореол'});
   field('photoRadius','Заокруглення фото, % · 0–50','number',a.photoRadius??10);
   field('photo','Розміщення фото','select',first.photo?.layout??'avatar',{avatar:'Портрет',background:'Тло'});
   field('fit','Масштаб фото','select',first.photo?.fit??'cover',{cover:'Заповнити',contain:'Вписати'});
  }
  if(targets.some(e=>e.kind==='connector')){
   field('arrow','Стрілки','select',first.connection?.arrow??'end',{none:'Без стрілок',start:'Початок',end:'Кінець',both:'Обидва кінці'});
   field('labelBackground','Фон підпису','color',a.labelBackground??'#ffffff');
   field('labelInk','Текст підпису','color',a.labelInk??'#233b51');
  }
  $('individual').open=true;
 }
 const targetIds=new Set(targets.map(e=>e.id));
 function customize(e){
  if(!targetIds.has(e.id)||!Object.keys(patch).length)return e;
  const shape=e.kind==='shape',style={...e.style},a={...e.appearance};
  const r={...e,style,appearance:a};
  if('lock' in patch)r.designLocked=patch.lock;
  if(Object.keys(patch).some(k=>k!=='lock'))r.designCustom=true;
  for(const k of ['stroke',...(shape?['fill','ink']:[])])if(k in patch)style[k]=patch[k];
  if('opacity' in patch){if(!(patch.opacity>=0&&patch.opacity<=100))throw Error('Видимість 0–100%');style.opacity=patch.opacity/100;}
  for(const k of ['strokeWidth','dash','fontSize',...(shape?['photoRadius']:['labelBackground','labelInk'])])if(k in patch)a[k]=patch[k];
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
 function preview(){
  clearTimeout(timer);draft=null;$('designApply').disabled=true;
  try{
   for(const [id,b] of buttons)b.setAttribute('aria-pressed',String(theme===id));
   let next=sheet;
   if(theme){
    const scope=$('scope').value;
    const ids=scope==='sheet'?undefined:scope==='selection'?selected:new Set(sheet.elements.filter(e=>e.kind===scope).map(e=>e.id));
    if(ids&&!ids.size)throw Error('Немає відповідних елементів');
    applyDiagramTheme({project,commit:(_,ops)=>{next=ops[0].record}},{revision:project.revision,sheetId:sheet.id,themeId:theme,scope:ids,colorsOnly:$('colors').checked,keepCustom:$('keep').checked});
   }
   next={...next,elements:next.elements.map(customize)};
   const mode=$('dm').value,paper=$('df').value,notes=[];
   if(paper)next.printFrame={paper,landscape:$('do').value==='wide',margin:$('dp').valueAsNumber};
   else delete next.printFrame;
   const [w,h]=paper?dimensions(next.printFrame):[16,10],m=next.printFrame?.margin??0;
   if(mode!=='keep'){
    const r=arrangeGraph(next,{mode,root:selection.find(e=>e.kind==='shape')?.id,ratio:(w-2*m)/(h-2*m),gap:+$('dg').value,angle:+$('da').value,ids:$('ds').checked?selected:undefined});
    next.elements=r.elements;notes.push(modes[r.type]);if(r.crossings!=null)notes.push('Перетини прямих ≈ '+r.crossings);
   }
   const p={...project,sheets:project.sheets.map(s=>s.id===sheet.id?next:s)};
   let result=renderSheet(p,sheet.id,{target:'export',measure});
   if(paper&&$('do').value==='auto'){
    const alt={...next,printFrame:{...next.printFrame,landscape:true}};
    const wide=renderSheet({...p,sheets:p.sheets.map(s=>s===next?alt:s)},sheet.id,{target:'export',measure});
    if(wide.bounds.w*wide.bounds.h<result.bounds.w*result.bounds.h){next=alt;result=wide;}
    notes.push(next.printFrame.landscape?'Альбомна':'Книжкова');
   }
   if(url)URL.revokeObjectURL(url);
   url=URL.createObjectURL(new Blob([result.svg],{type:'image/svg+xml'}));img.src=url;
   if(/^A/.test(paper)){
    const sizes=next.elements.filter(e=>e.kind==='shape').map(e=>e.appearance?.fontSize??14);
    if(sizes.length){const pt=Math.min(...sizes)*dimensions(next.printFrame)[0]*72/25.4/result.bounds.w;notes.push('Заголовки ≈ '+pt.toFixed(1)+' pt'+(pt<8?' · дрібний друк!':''));}
   }
   if(result.warnings.length)notes.push(result.warnings[0]);
   out.textContent=notes.join('  ·  ')||'Перегляд без зміни проєкту';
   draft=next;$('designApply').disabled=false;
  }catch(error){out.textContent=error.message;img.removeAttribute('src');}
 }
 d.oninput=()=>{clearTimeout(timer);$('designApply').disabled=true;timer=setTimeout(preview,90)};
 d.onchange=()=>{if(timer)preview()};
 d.onclose=()=>{clearTimeout(timer);if(url)URL.revokeObjectURL(url);d.remove()};
 $('designClose').onclick=()=>d.close();
 $('designReset').onclick=()=>{d.close();openDesign({project,sheet,selection,measure,save})};
 $('designApply').onclick=()=>{try{if(draft){save(draft);d.close()}}catch(e){out.textContent=e.message}};
 d.showModal();preview();
}
