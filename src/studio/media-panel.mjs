import {imageDimensions,mediaHosts,putMedia,planAngle,relatedViews} from '../core/media.mjs';
import {resolvedLabel} from '../core/project.mjs';
export async function backgroundData(file,page){
 let data=new Uint8Array(await file.arrayBuffer()),type;
 if(/\.pdf$/i.test(file.name)){
  if(!window.atlasStudio?.renderPlanPage)throw Error('Для PDF потрібен ATLAS Desktop');
  data=await window.atlasStudio.renderPlanPage(data,page);
 }
 if(/\.svg$/i.test(file.name)){
  const source=new TextDecoder('utf-8',{fatal:true}).decode(data);
  if(/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(source))throw Error('Непідтримуваний SVG');
  const doc=new DOMParser().parseFromString(source,'image/svg+xml'),root=doc.documentElement;
  if(root.localName!=='svg'||root.namespaceURI!=='http://www.w3.org/2000/svg'||doc.querySelector('parsererror'))throw Error('Перевірте формат SVG');
  const allowed=new Set('svg g path rect circle ellipse line polyline polygon text tspan title desc defs clipPath linearGradient radialGradient stop'.split(' '));
  const items=doc.getElementsByTagName('*');
  if(items.length>40000)throw Error('Спрощення SVG потрібне перед імпортом');
  for(const e of items){
   if(e.namespaceURI!==root.namespaceURI||!allowed.has(e.localName))throw Error('Непідтримуваний елемент SVG — '+e.localName);
   for(const a of e.attributes)if(/^on|^href$|^src$|^base$/i.test(a.localName)||/url\s*\(\s*[^#]|@import|javascript:|\\/i.test(a.value))throw Error('Вилучіть зовнішні посилання й активні елементи SVG');
  }
  let view=(root.getAttribute('viewBox')??'').trim().split(/[ ,]+/).map(Number);
  if(view.length!==4)view=[0,0,parseFloat(root.getAttribute('width')),parseFloat(root.getAttribute('height'))];
  if(!view.every(Number.isFinite)||view[2]<=0||view[3]<=0)throw Error('SVG потребує viewBox або розмірів');
  const scale=2200/Math.max(view[2],view[3]);
  root.setAttribute('viewBox',view.join(' '));root.setAttribute('width',String(Math.max(1,Math.round(view[2]*scale))));root.setAttribute('height',String(Math.max(1,Math.round(view[3]*scale))));
  data=new XMLSerializer().serializeToString(root);type='image/svg+xml';
 }else{imageDimensions(data);type=data[0]===137?'image/png':'image/jpeg';}
 const url=URL.createObjectURL(new Blob([data],{type})),im=new Image();
 try{
  im.src=url;await im.decode();
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  for(let k=1;k>=.2;k*=.8){
   canvas.width=Math.max(1,Math.round(im.naturalWidth*k));canvas.height=Math.max(1,Math.round(im.naturalHeight*k));
   ctx.drawImage(im,0,0,canvas.width,canvas.height);
   const png=canvas.toDataURL('image/png');if(png.length<=2800000)return png;
  }
  throw Error('Зменште вихідне зображення');
 }finally{URL.revokeObjectURL(url);}
}
export function mountMedia(api){
 const panel=document.createElement('details');panel.innerHTML='<summary>Зображення, вимірювання, пов’язані аркуші</summary><section id="media-tools"><p class="hint">PNG, JPEG, простий SVG або сторінка PDF (Poppler): до 6 МіБ, 4096 px, 8 Мп. Зберігаються в проєкті як PNG до 2 МіБ. Для підкладки використовуйте нижній шар.</p><input id="media-file" class="full" type="file" accept=".png,.jpg,.jpeg,.svg,.pdf"><label>Сторінка PDF<input id="media-page" type="number" min="1" max="500" value="1"></label><input id="media-label" class="full" maxlength="200" placeholder="Назва зображення"><input id="media-box" class="full" value="100,100,640,480" placeholder="x,y,ширина,висота"><select id="media-fit" class="full"><option value="contain">Вмістити</option><option value="cover">Заповнити з обрізанням</option></select><select id="media-rotation" class="full"><option>0</option><option>90</option><option>180</option><option>270</option></select><label class="field"><span>Прозорість</span><input id="media-opacity" type="range" min="0" max="1" step="0.05" value="1"></label><button id="media-add" class="full">Вставити зображення</button><button id="media-read" class="full">Зчитати вибране зображення</button><button id="media-edit" class="full">Оновити рамку</button></section><section id="media-angle-tools"><h2>Кут PLAN</h2><input id="media-angle" class="full" value="0,0;100,0;100,100" placeholder="A_x,A_y;B_x,B_y;C_x,C_y"><button id="media-measure" class="full">Виміряти кут ABC</button></section><h2>Пов’язані представлення</h2><p class="hint">Лише той самий факт або явно зазначений учасник події. Назви не зіставляються.</p><button id="media-find" class="full">Знайти пов’язані аркуші</button><div id="media-related" style="max-height:220px;overflow:auto"></div><pre id="media-result" style="white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.4 Arial" aria-live="polite"></pre>';document.querySelector('.workspace .panel').append(panel);
 const $=id=>panel.querySelector('#media-'+id),v=id=>$(id).value,result=$('result');let busy=false;
 const run=f=>async()=>{if(busy)return;busy=true;try{await f();}catch(e){result.textContent=e.message;}finally{busy=false;}};
 function numbers(t,n){const a=t.split(',');if(a.length!==n||a.some(x=>!x.trim()||!Number.isFinite(Number(x))))throw Error('Некоректні координати');return a.map(Number);}
 function frame(){const [x,y,w,h]=numbers(v('box'),4);return {label:v('label'),geometry:{x,y,w,h},fit:v('fit'),rotation:Number(v('rotation')),opacity:Number(v('opacity'))};}
 function selected(){const a=api.selection();if(a.length!==1)throw Error('Виберіть один об’єкт');return a[0];}
 $('add').onclick=run(async()=>{const f=$('file').files[0],h=api.history(),revision=h.project.revision,sheetId=api.sheet().id,layerId=api.layerId(),options=frame();if(!f||f.size>6*1024*1024)throw Error('Оберіть файл до 6 МіБ');const data=await backgroundData(f,$('page').valueAsNumber);if(api.history()!==h||h.project.revision!==revision||api.sheet().id!==sheetId||api.layerId()!==layerId)throw Error('Проєкт, аркуш або шар змінився');const id=putMedia(h,{revision,sheetId,layerId,...options,label:options.label||f.name.slice(0,200),data});$('file').value='';api.changed([id]);api.fit();result.textContent='Зображення вставлено';});
 $('read').onclick=run(()=>{const e=selected();if(e.kind!=='rasterImage')throw Error('Виберіть зображення');const g=e.geometry;for(const [k,val] of Object.entries({label:e.label,box:[g.x,g.y,g.w,g.h].join(','),fit:e.image.fit,rotation:e.image.rotation,opacity:e.image.opacity}))$(k).value=val;});
 $('edit').onclick=run(()=>{const e=selected(),h=api.history();if(e.kind!=='rasterImage')throw Error('Виберіть зображення');putMedia(h,{revision:h.project.revision,sheetId:api.sheet().id,layerId:api.layerId(),id:e.id,...frame()});api.changed([e.id]);api.fit();result.textContent='Рамку оновлено';});
 $('measure').onclick=run(()=>{const pts=v('angle').split(';').map(p=>numbers(p,2));if(pts.length!==3)throw Error('Потрібні три точки');result.textContent='Кут ABC: '+planAngle(...pts).toFixed(2)+'°';});
 $('find').onclick=run(()=>{const p=api.history().project,e=selected(),s=api.sheet(),rows=relatedViews(p,s.id,e.id);$('related').replaceChildren(...rows.slice(0,100).map(r=>{const t=p.sheets.find(s=>s.id===r.sheetId),item=t.elements.find(e=>e.id===r.elementId),b=document.createElement('button');b.className='full';b.textContent=r.module+' · '+r.name+' · '+resolvedLabel(p,item)+' · '+(r.reason==='participant'?'учасник':'спільний факт');b.onclick=()=>{if(api.history().project!==p){result.textContent='Проєкт змінився; повторіть пошук';return;}api.locate(r.sheetId,r.elementId);};return b;}));result.textContent='Знайдено: '+rows.length+(rows.length>100?' (перші 100)':'');});
 let stamp=null;return ()=>{const s=api.sheet(),p=api.history().project,ids=api.selection().map(e=>e.id).join(',');$('tools').hidden=!mediaHosts.includes(s.module);$('angle-tools').hidden=s.module!=='PLAN';const now=p.id+':'+p.revision+':'+s.id+':'+ids;if(now!==stamp){$('related').replaceChildren();stamp=now;}};
}
