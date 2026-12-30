import {a2Request,a2Pages} from '../core/a2-print.mjs';
import {papers,screens,sizeLabel} from '../core/composition.mjs';
import {outputSize,sizedSvg,rasterLimit} from '../core/export-tools.mjs';
import {backgroundData} from './media-panel.mjs';
import {renderSheet} from '../core/render.mjs';
import {preflight} from '../core/review.mjs';
import {matchDiagramWords,detectDiagram,officePicture,labelTable,printTiles,rasterSize,rasterPdf,graphML,drawio,readGraphML,insertGraph,cropExportSvg,editableGraph} from '../core/export-tools.mjs';
import {parseDatabasePackage,insertDatabasePackage} from '../core/package-import.mjs';
async function logoToPng(dataUrl){
 if(typeof dataUrl!=='string'||!dataUrl.startsWith('data:image/'))return undefined;
 if(dataUrl.startsWith('data:image/png;base64,'))return dataUrl;
 const im=new Image();im.src=dataUrl;
 try{
  await im.decode();
  const maxSide=256,scale=Math.min(1,maxSide/Math.max(1,im.naturalWidth||1,im.naturalHeight||1));
  const w=Math.max(1,Math.round((im.naturalWidth||128)*scale)),h=Math.max(1,Math.round((im.naturalHeight||128)*scale));
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  canvas.getContext('2d').drawImage(im,0,0,w,h);
  return canvas.toDataURL('image/png');
 }catch{return undefined;}
}
export async function rasterize(svg,width,height,type){if(width>8192||height>8192||width*height>rasterLimit)throw Error('Зображення завелике');const doc=new DOMParser().parseFromString(svg,'image/svg+xml'),root=doc.documentElement;if(root.localName!=='svg'||doc.querySelector('parsererror'))throw Error('Некоректний SVG');root.setAttribute('width',String(width));root.setAttribute('height',String(height));const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(root)],{type:'image/svg+xml'})),im=new Image();try{im.src=url;await im.decode();if(svg.includes('data:image/'))await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d');if(type==='image/jpeg'){ctx.fillStyle='#ffffff';ctx.fillRect(0,0,width,height);}ctx.drawImage(im,0,0,width,height);return new Uint8Array(await (await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Не вдалося створити зображення')),type,.92))).arrayBuffer());}finally{URL.revokeObjectURL(url);}}
export function rasterMapSnapshot(api,format,enabled,preview=false,sheetId=api.sheet().id){
 if(!enabled||!['PNG','JPG','PPTX','DOCX','SVG','PDF','PDF-вектор'].includes(format)||(api.history?.().project.sheets.find(s=>s.id===sheetId)??api.sheet()).module!=='GEO')return;
 const map=api.visibleMap?.(sheetId);
 if(!map)return;
 const {loaded,total}=map.coverage;
 if(!preview&&(!total||loaded!==total||!map.tiles.length))
   throw Error('Аркуш «'+(api.history?.().project.sheets.find(s=>s.id===sheetId)?.name??sheetId)+'». Підкладка OSM завантажена не повністю ('+loaded+'/'+total+'). Зачекайте відкрийте цей аркуш і дочекайтеся карти або вимкніть OSM в експорті.');
 return {viewport:map.viewport,tiles:map.tiles};
}
export function exportMapSnapshots(api,format,enabled,preview,ids){
 const p=api.history().project,visited=new Set(),snapshots={};
 const visit=id=>{
  if(visited.has(id))return;visited.add(id);
  const s=p.sheets.find(s=>s.id===id);if(!s)return;
  if(s.module==='GEO'){const v=rasterMapSnapshot(api,format,enabled,preview,id);if(v)snapshots[id]=v;}
  for(const e of s.elements)if(e.kind==='component'&&e.mode==='live'&&e.style?.opacity!==0&&s.layers.some(l=>l.id===e.layerId&&l.visible&&l.opacity>0))visit(e.sheetId);
 };
 if(!['GraphML','Draw.io'].includes(format))ids.forEach(visit);
 return snapshots;
}
export function mountExport(api){const panel=document.createElement('details');panel.innerHTML=`<summary>Експорт та друк</summary>
<div id="ex-shortcuts"><button type="button" data-pick="PDF-вектор">Друк</button><button type="button" data-pick="PNG">Зображення</button></div>
<label>Формат<select id="ex-format" class="full"><option value="SVG">SVG · вектор</option><option value="PNG">PNG · без втрат</option><option value="JPG">JPG · малий файл</option><option value="PDF-вектор">PDF · векторний</option><option value="PDF">PDF · растровий</option><option>GraphML</option><option>Draw.io</option><option value="PPTX">PowerPoint · зображення</option><option value="DOCX">Word · зображення</option><option value="XLSX">Excel · підписи</option><option value="CSV">CSV · підписи</option><option value="JSON">JSON · підписи</option></select></label>
<button id="ex-a2" class="full" type="button" hidden title="На першій сторінці — номери та назви карток, далі — підписи зв’язків. Без фото й додаткових полів.">PDF А2 · мережа та покажчик</button>
<div id="ex-visual">
<label id="ex-imageSize">Розмір<select id="ex-size" class="full"></select></label>
<label id="ex-pdfSize">Папір<select id="ex-paper" class="full"></select></label>
<label id="ex-orient"><input type="checkbox" id="ex-landscape" checked> Альбомна орієнтація</label>
<label id="ex-resolution">Якість друку<select id="ex-dpi" class="full"><option value="96">96 DPI</option><option value="150" selected>150 DPI</option><option value="300">300 DPI</option></select></label>
<label id="ex-custom">Ширина, px<input id="ex-width" type="number" value="2400" min="100" max="8192" class="full"></label>
<div id="ex-dimensions" class="hint"></div>
</div>
<label id="ex-map"><input id="ex-osm" type="checkbox" checked> Карти з OSM · видима ділянка</label>
<details id="ex-pdfOptions"><summary>PDF · параметри друку</summary>
<select id="ex-mode" class="full"><option value="fit">Один аркуш на сторінку</option><option value="tile">Розбити на сторінки</option></select><label>Масштаб частин<input id="ex-scale" type="number" min="0.01" max="10" step="0.1" value="1" class="full"></label><label>Перекриття частин, мм<input id="ex-overlap" type="number" min="0" max="10" step="1" value="0" class="full"></label><label><input type="checkbox" id="ex-all"> Всі аркуші проєкту</label></details><button id="ex-preview" class="full">Перевірити розмір</button><button id="ex-save" class="full">Експортувати</button><details><summary>Імпорт пакета бази (JSON)</summary><p class="hint">Імпорт об’єктів (entities), фото/логотипів та зв’язків (relationships) із зовнішньої бази на новий аркуш LINK.</p><input id="ex-db-file" type="file" accept=".json,application/json" class="full"><button id="ex-db-import" class="full">Імпортувати пакет JSON</button></details><details><summary>GraphML · імпорт</summary><p class="hint">Один плоский граф, скалярні ключі label, shape, x/y/w/h. Інші конструкції відхиляються. Дані імпортуються як графіка, не підтверджені факти.</p><input id="ex-file" type="file" accept=".graphml,.xml" class="full"><button id="ex-import" class="full">Відкрити GraphML</button></details><details><summary>Схема із зображення</summary><p class="hint">Темні контури на світлому тлі. Перевірте форми блоків і з’єднання. Назви й напрямки задайте вручну.</p><input class="full" type="file" id="ex-picture" accept="image/png,image/jpeg,.svg,.pdf"><label>Сторінка PDF<input id="ex-page" type="number" min="1" max="500" value="1" class="full"></label><button id="ex-scan" class="full">Розпізнати блоки</button></details><pre id="ex-result" style="white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.4 Arial" aria-live="polite"></pre>`;document.querySelector('.workspace .panel').append(panel);const $=id=>panel.querySelector('#ex-'+id),v=id=>$(id).value,result=$('result');let busy=false;const run=f=>async()=>{if(busy)return;busy=true;result.textContent='Зачекайте…';const controls=[...panel.querySelectorAll('button,input,select,textarea')].map(b=>[b,b.disabled]);for(const [b] of controls)b.disabled=true;try{await f();}catch(e){result.textContent=e.message;}finally{busy=false;for(const [b,disabled] of controls)b.disabled=disabled;}};
 const options=()=>({paper:v('paper'),landscape:$('landscape').checked,dpi:Number(v('dpi')),mode:v('mode'),scale:Number(v('scale')),overlap:Number(v('overlap'))});
 const isPdf=format=>format.startsWith('PDF');
 const bitmap=f=>['PNG','JPG','DOCX','PPTX'].includes(f);
 const orientation=()=>$('landscape').checked;
 function group(select,title,ids){
  const g=document.createElement('optgroup');g.label=title;
  for(const id of ids)g.append(new Option(sizeLabel(id),id));
  select.append(g);
 }
 $('size').add(new Option('Як на аркуші','native'));
 group($('size'),'Екран',Object.keys(screens));
 group($('size'),'Папір',papers);
 $('size').add(new Option('Своя ширина…','custom'));
 for(const id of papers)$('paper').add(new Option(sizeLabel(id,false),id));
 const imports=document.createElement('details');
 imports.id='ex-imports';
 const summary=document.createElement('summary');summary.textContent='Імпорт даних і схем';
 imports.append(summary);
 for(const id of ['db-file','file','picture'])imports.append($(id).closest('details'));
 $('result').after(imports);
 for(const b of $('shortcuts').querySelectorAll('button'))b.onclick=()=>{
  $('format').value=b.dataset.pick;
  $('format').dispatchEvent(new Event('change'));
 };
 let last='SVG';
 function sync(){
  const f=v('format'),pdf=isPdf(f),image=bitmap(f)||f==='SVG';
  if(image&&bitmap(f)&&v('size')==='native')$('size').value='FHD';
  if(f==='SVG'&&last!=='SVG'&&v('size')==='custom')$('size').value='native';
  last=f;
  for(const b of $('shortcuts').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.pick==='PNG'?['PNG','JPG'].includes(f):pdf));
  for(const key of ['scale','overlap'])$(key).parentElement.hidden=v('mode')!=='tile';
  $('save').firstChild.nodeValue='Експортувати '+(pdf?'PDF':f);
  $('preview').textContent=pdf?'Перевірити сторінки':'Перевірити розмір';
  const id=pdf?v('paper'):v('size'),paper=papers.includes(id),land=orientation();
  $('size').querySelector('[value="native"]').disabled=f!=='SVG';
  $('size').querySelector('[value="custom"]').disabled=f==='SVG';
  $('visual').hidden=!pdf&&!image;$('map').hidden=(!pdf&&!image)||!api.history()?.project.sheets.some(s=>s.module==='GEO'&&(s.id===api.sheet().id||pdf&&$('all').checked||api.sheet().elements.some(e=>e.kind==='component'&&e.mode==='live')));
  $('pdfOptions').hidden=!pdf;$('pdfSize').hidden=!pdf;$('imageSize').hidden=pdf;
  $('custom').hidden=id!=='custom';$('orient').hidden=['native','custom'].includes(id);
  $('resolution').hidden=!paper||f==='SVG'||f==='PDF-вектор';
  for(const select of [$('size'),$('paper')])for(const opt of select.options)
   if(papers.includes(opt.value)||Object.hasOwn(screens,opt.value))opt.text=sizeLabel(opt.value,land);
  for(const opt of $('dpi').options){
   try{if(paper)outputSize(id,land,+opt.value);opt.disabled=false;}catch{opt.disabled=true;}
  }
  if($('dpi').selectedOptions[0]?.disabled)$('dpi').value='150';
  let hint='';
  if(paper&&bitmap(f)){
   const size=outputSize(id,land,+v('dpi'));hint=size.width+' × '+size.height+' px';
  }else if(id==='custom')hint='Висота залежить від пропорцій схеми.';
  else if(image&&id!=='native')hint='Вся схема без обрізання. Пропорції збережено.';
  if(f==='PDF-вектор')hint='Чіткі лінії та текст для друку. Фото зберігають свою роздільність.';
  if(f==='PDF')hint='Сторінки як зображення. Для великого аркуша краще підійде векторний PDF.';
  $('dimensions').textContent=hint;
 }
 const showOverview=()=>{$('a2').hidden=api.sheet().module!=='LINK'||!window.atlasStudio?.optimizeLayout;};
 $('a2').onclick=run(async()=>{
  const owner=api.history(),project=owner.project,sheet=api.sheet();
  const job=a2Request(project,sheet);
  const layout=await window.atlasStudio.optimizeLayout(job);
  const ctx=document.createElement('canvas').getContext('2d');
  const pages=a2Pages(job,layout,(s,size,bold)=>{
   ctx.font=(bold?'bold ':'')+size+'px Arial, sans-serif';
   return ctx.measureText(s).width;
  });
  if(api.history()!==owner||owner.project!==project||api.sheet().id!==sheet.id)throw Error('Аркуш змінився. Повторіть експорт.');
  if(!confirm('PDF А2 · сторінок '+pages.length+'. Видимі картки й зв’язки в новому розміщенні. Без фото, додаткових полів та оформлення. Дані можуть бути приватними. Експортувати?')){
   result.textContent='Експорт скасовано';return;
  }
  result.textContent=await window.atlasStudio.exportVectorPdf(pages)?'Експорт завершено':'Експорт скасовано';
 });
 function resetSize(){
  showOverview();
  const frame=api.sheet().printFrame,id=frame?.paper;
  $('paper').value=papers.includes(id)?id:'A4';
  $('size').value=Object.hasOwn(screens,id)||papers.includes(id)?id:v('format')==='SVG'?'native':'FHD';
  $('landscape').checked=frame?.landscape??!isPdf(v('format'));
  sync();
 }
 for(const key of ['format','size','paper','landscape','dpi','mode','all'])$(key).addEventListener('change',()=>{
  if(key==='format'&&isPdf(v('format'))&&!isPdf(last)&&!api.sheet().printFrame)$('landscape').checked=false;
  if(key==='format'&&!isPdf(v('format'))&&isPdf(last)&&!api.sheet().printFrame)$('landscape').checked=true;
  if(key==='size'&&papers.includes(v('size')))$('paper').value=v('size');
  sync();result.textContent='';
 });
 $('size').addEventListener('atlas-frame',resetSize);
 panel.addEventListener('toggle',()=>{if(panel.open){showOverview();sync();}});
 sync();
 const pixels=b=>v('size')==='custom'?rasterSize(b,Number(v('width'))):outputSize(v('size'),orientation(),+v('dpi'));
 function plan({preview=false}={}){
  const p=api.history().project,format=v('format'),ids=isPdf(format)&&$('all').checked?p.sheets.map(s=>s.id):[api.sheet().id],opts=options();
  if(isPdf(format)&&ids.length>48)throw Error('PDF обмежено 48 сторінками; експортуйте аркуші частинами');
  const geoSnapshots=exportMapSnapshots(api,format,$('osm').checked,preview,ids);
  const sheets=ids.map(id=>({id,r:renderSheet(p,id,{target:'export',measure:api.measure,geoSnapshots,boundsOnly:preview||isPdf(format)})}));
  const pages=isPdf(format)?sheets.flatMap(({id,r})=>printTiles(r.bounds,{...opts,framed:(f=>f?.paper===opts.paper&&f.landscape===opts.landscape)(p.sheets.find(s=>s.id===id).printFrame)}).map(page=>({id,...page}))):[];
  if(pages.length>48||format==='PDF'&&pages.reduce((n,a)=>n+a.pixelWidth*a.pixelHeight,0)>120000000)throw Error('PDF обмежено 48 сторінками та 120 Мп сумарно');
  if(!preview&&isPdf(format))for(const sheet of sheets)sheet.r=renderSheet(p,sheet.id,{target:'export',measure:api.measure,geoSnapshots});
  return {p,format,ids,sheets,pages,geoSnapshots,byId:new Map(sheets.map(({id,r})=>[id,r]))};
 }
 $('preview').onclick=run(()=>{
  const t=plan({preview:true}),r=t.sheets[0].r;
  if(isPdf(t.format)){result.textContent='Сторінок: '+t.pages.length+(t.format==='PDF'?' · '+v('dpi')+' DPI':'')+'\n'+t.sheets.map(({id})=>{const a=t.pages.find(p=>p.id===id);return t.p.sheets.find(s=>s.id===id).name+': '+a.columns+' × '+a.rows;}).join('\n');}
  else if(['PNG','JPG','PPTX','DOCX'].includes(t.format)){const size=pixels(r.bounds);result.textContent=size.width+' × '+size.height+' px · '+(size.width*size.height/1e6).toFixed(2)+' Мп';}
  else if(['GraphML','Draw.io'].includes(t.format)){const g=editableGraph(t.p,t.ids[0]);result.textContent=g.nodes.length+' блоків · '+g.edges.length+' зв’язків';}
  else if(t.format==='SVG'&&v('size')!=='native')result.textContent=sizeLabel(v('size'),orientation());
  else result.textContent='Аркуш: '+Math.round(r.bounds.w)+' × '+Math.round(r.bounds.h);
 });
 $('save').onclick=run(async()=>{
  const owner=api.history(),t=plan(),r=t.sheets[0].r,findings=t.sheets.flatMap(({id,r})=>preflight(t.p,id,{rendered:r}));
  // Validate format-specific limits before showing the confirmation.
  if(['GraphML','Draw.io'].includes(t.format))editableGraph(t.p,t.ids[0]);
  const raster=['PNG','JPG','PPTX','DOCX'].includes(t.format)?pixels(r.bounds):null;
  if(!confirm('Експортувати '+t.format+'? Видимий вміст може містити приватні дані. '+(Object.keys(t.geoSnapshots).length?'Видима область із підкладкою © OpenStreetMap. ':t.ids.some(id=>t.p.sheets.find(s=>s.id===id)?.module==='GEO')?'Онлайн-підкладка OSM не включається. ':'')+(isPdf(t.format)?'Сторінок: '+t.pages.length+'. Масштаб не є геодезичним. ':['GraphML','Draw.io'].includes(t.format)?'Оформлення, маршрути, легенди, ефекти та картки не переносяться. ':'')+'\n'+findings.slice(0,8).map(f=>f.message).join('\n')+(findings.length>8?'\nІнші попередження: '+(findings.length-8):''))){result.textContent='Експорт скасовано';return;}
  if(!window.atlasStudio)throw Error('Потрібен ATLAS Desktop');
  const unchanged=()=>{if(api.history()!==owner||owner.project!==t.p)throw Error('Проєкт змінився під час експорту');};
  if(t.format==='PDF-вектор'){
   const encoder=new TextEncoder(),sizes=new Map(t.sheets.map(({id,r})=>[id,encoder.encode(r.svg).length]));
   // Bound repeated SVG payloads before constructing or sending them.
   if(t.pages.reduce((n,a)=>n+sizes.get(a.id)+256,0)>24*1024*1024)throw Error('Векторний PDF обмежено 24 МіБ вхідної графіки. Розділіть аркуші або зменште кількість плиток.');
   const pages=t.pages.map(({id,bounds,pw,ph,x,y,w,h})=>({pw,ph,x,y,w,h,svg:cropExportSvg(t.byId.get(id),bounds)}));
   unchanged();result.textContent=await window.atlasStudio.exportVectorPdf(pages)?'Експорт завершено':'Експорт скасовано';return;
  }
  let data,name;
  if(t.format==='PDF'){
   const pages=[];let bytes=0;
   for(const [i,a] of t.pages.entries()){
    unchanged();result.textContent='Сторінка '+(i+1)+' / '+t.pages.length;
    const svg=cropExportSvg(t.byId.get(a.id),a.bounds),jpeg=await rasterize(svg,a.pixelWidth,a.pixelHeight,'image/jpeg');
    bytes+=jpeg.byteLength;if(bytes>79*1024*1024)throw Error('PDF перевищує ліміт 80 МіБ; зменште DPI або кількість сторінок');
    pages.push({...a,jpeg});
   }
   data=rasterPdf(pages);name='atlas.pdf';
  }else if(['PPTX','DOCX'].includes(t.format)){
   const png=await rasterize(r.svg,raster.width,raster.height,'image/png');
   data=officePicture(t.format,png,raster.width,raster.height);name='atlas.'+t.format.toLowerCase();
  }else if(['XLSX','CSV','JSON'].includes(t.format)){
   const doc=new DOMParser().parseFromString(r.svg,'image/svg+xml');
   if(doc.querySelector('parsererror'))throw Error('Не вдалося прочитати підписи');
   const labels=[...doc.querySelectorAll('text')].filter(el=>!el.closest('defs,clipPath,mask,symbol,[display="none"],[visibility="hidden"],[opacity="0"]')).map(el=>el.textContent.trim()).filter(Boolean);
   data=labelTable(t.format,labels);name='atlas.'+t.format.toLowerCase();
  }else if(raster){data=await rasterize(r.svg,raster.width,raster.height,t.format==='PNG'?'image/png':'image/jpeg');name=t.format==='PNG'?'atlas.png':'atlas.jpg';}
  else{data=new TextEncoder().encode(t.format==='GraphML'?graphML(t.p,t.ids[0]):t.format==='Draw.io'?drawio(t.p,t.ids[0]):sizedSvg(r.svg,v('size'),orientation()));name=t.format==='GraphML'?'atlas.graphml':t.format==='Draw.io'?'atlas.drawio':'atlas.svg';}
  unchanged();result.textContent=await window.atlasStudio.exportSvg(data,name)?'Експорт завершено':'Експорт скасовано';
 });
 $('scan').onclick=run(async()=>{
  const file=$('picture').files[0],h=api.history(),revision=h.project.revision;
  const documentInput=/\.(pdf|svg)$/i.test(file?.name??'');
  if(!file||(!documentInput&&!['image/png','image/jpeg'].includes(file.type))||file.size>(documentInput?6:12)*1024*1024)
   throw Error('Оберіть PNG або JPEG до 12 МіБ чи SVG або PDF до 6 МіБ');
  let source=file;
  if(documentInput){
   const image=new Image();
   image.src=await backgroundData(file,$('page').valueAsNumber);
   await image.decode();source=image;
  }
  const bitmap=await createImageBitmap(source);
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
  try{
   const scale=Math.min(1,2048/Math.max(bitmap.width,bitmap.height));
   canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
   ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  }finally{bitmap.close();}
  const clean=document.createElement('canvas');clean.width=canvas.width;clean.height=canvas.height;
  clean.getContext('2d').drawImage(canvas,0,0);
  const graph=detectDiagram(canvas.width,canvas.height,ctx.getImageData(0,0,canvas.width,canvas.height).data);

  if(api.history()!==h||h.project.revision!==revision)throw Error('Проєкт змінився');
  const modal=document.createElement('dialog');
  modal.style.cssText='max-width:92vw;width:950px;max-height:90vh;overflow:auto';
  modal.innerHTML='<h2>Перевірте блоки й лінії</h2><p>Обведіть пропущені блоки мишею. Зніміть позначки із зайвих блоків і замініть умовні назви. Для кожної лінії виберіть напрям або пропустіть її.</p>';
  const grid=document.createElement('div'),fields=document.createElement('div');
  grid.style.cssText='display:grid;grid-template-columns:58% 42%;gap:6px;align-items:start';
  fields.style.cssText='max-height:54vh;overflow:auto';canvas.style.width='100%';
  grid.append(canvas,fields);modal.append(grid);
  const manual=document.createElement('div'),fieldsByEnd=[];
  manual.style.cssText='display:flex;gap:6px;align-items:center;margin-top:8px';
  const createLink=document.createElement('button');createLink.textContent='Додати лінію';
  for(const name of ['Від','До']){
   const select=document.createElement('select');select.setAttribute('aria-label',name);
   fieldsByEnd.push(select);manual.append(name,select);
  }
  manual.append(createLink);modal.append(manual);
  const links=[];
  function appendLink(e){
   const select=document.createElement('select'),a=Number(e.from.slice(1))+1,b=Number(e.to.slice(1))+1;
   for(const [text,value] of [['Пропустити '+a+' — '+b,'skip'],[a+' — '+b,'line'],[a+' → '+b,'forward'],[b+' → '+a,'reverse']])select.add(new Option(text,value));
   select.className='full';fields.append(select);links.push(select);
  }
  const controls=[];
  function appendBlock({geometry:g,label,shape}){
   const i=controls.length;
   ctx.strokeStyle='#008878';ctx.lineWidth=2;ctx.strokeRect(g.x,g.y,g.w,g.h);
   ctx.fillStyle='#008878';ctx.fillRect(g.x,g.y,32,19);ctx.fillStyle='white';ctx.font='bold 14px sans-serif';ctx.fillText(String(i+1),g.x+3,g.y+14);
   const row=document.createElement('div'),check=document.createElement('input'),input=document.createElement('input'),kind=document.createElement('select');
   for(const [key,name] of [['rect','Блок'],['round','Крок'],['ellipse','Овал'],['diamond','Умова'],['text','Текст']])kind.add(new Option(name,key));
   kind.value=shape;check.type='checkbox';check.checked=true;input.value=label;input.maxLength=500;input.style.width='48%';
   row.append(check,' '+(i+1)+' ',input,kind);fields.insertBefore(row,links[0]??null);
   controls.push({check,input,kind});
   fieldsByEnd.forEach(select=>select.add(new Option(String(i+1),'b'+i)));
  }
  graph.nodes.forEach(appendBlock);graph.edges.forEach(appendLink);
  createLink.onclick=()=>{
   const [from,to]=fieldsByEnd.map(s=>s.value);
   if(!from||!to||from===to||links.length>=1800)return;
   const e={from,to,label:'',directed:false};graph.edges.push(e);appendLink(e);
   links.at(-1).value='forward';links.at(-1).scrollIntoView({block:'nearest'});
  };
  canvas.style.touchAction='none';canvas.style.cursor='crosshair';let origin;
  function location(e){
   const r=canvas.getBoundingClientRect();
   return [Math.round(Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*canvas.width),Math.round(Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))*canvas.height)];
  }
  canvas.onpointerdown=e=>{origin=location(e);canvas.setPointerCapture(e.pointerId);};
  canvas.onpointercancel=()=>{origin=null;};
  canvas.onpointerup=e=>{
   if(!origin||controls.length>=150)return;
   const [a,b]=origin,[c,d]=location(e);origin=null;
   const geometry={x:Math.min(a,c),y:Math.min(b,d),w:Math.abs(c-a),h:Math.abs(d-b)};
   if(geometry.w<10||geometry.h<10)return;
   const node={id:'b'+controls.length,label:'Блок '+(controls.length+1),shape:'rect',geometry};
   graph.nodes.push(node);appendBlock(node);controls.at(-1).input.select();
  };
  const apply=document.createElement('button'),cancel=document.createElement('button'),message=document.createElement('p');
  const readLabels=document.createElement('button'),language=document.createElement('select');
  for(const lang of ['ukr+rus+eng','ukr','eng','rus'])language.add(new Option(lang,lang));
  readLabels.textContent='Прочитати підписи · OCR';
  readLabels.disabled=!window.atlasStudio?.diagramWords;
  modal.append(language,readLabels);
  readLabels.onclick=async()=>{
   readLabels.disabled=true;apply.disabled=true;message.textContent='Розпізнавання підписів на цьому комп’ютері…';
   try{
    const blob=await new Promise(resolve=>clean.toBlob(resolve,'image/png'));
    const tsv=await window.atlasStudio.diagramWords(new Uint8Array(await blob.arrayBuffer()),language.value);
    if(!modal.isConnected)return;
    const matches=matchDiagramWords(graph.nodes,tsv);let count=0;
    matches.forEach((match,i)=>{
     const input=controls[i].input;
     if(!match||input.value!==graph.nodes[i].label)return;
     input.value=match.text;count++;
     if(match.uncertain){input.style.outline='2px solid #d7801c';input.title='Перевірте неточне розпізнавання';}
    });
    message.textContent='Заповнено підписів — '+count+'. Перевірте текст перед вставкою. Помаранчева рамка вказує на низьку впевненість.';
   }catch(e){message.textContent='OCR недоступне. Перевірте Tesseract і вибрані мовні пакети або введіть назви вручну.';}
   finally{readLabels.disabled=false;apply.disabled=false;}
  };
  apply.textContent='Створити аркуш';cancel.textContent='Скасувати';modal.append(message,apply,cancel);
  cancel.onclick=()=>modal.close();modal.onclose=()=>modal.remove();
  apply.onclick=()=>{
   try{
    if(api.history()!==h||h.project.revision!==revision)throw Error('Проєкт змінився');
    const nodes=graph.nodes.flatMap((n,i)=>controls[i].check.checked?[{...n,shape:controls[i].kind.value,label:controls[i].input.value.trim()||n.label}]:[]);
    if(!nodes.length)throw Error('Виберіть хоча б один блок');
    const ids=new Set(nodes.map(n=>n.id));
    const edges=graph.edges.flatMap((e,i)=>{
     const mode=links[i].value;
     if(mode==='skip'||!ids.has(e.from)||!ids.has(e.to))return [];
     return [{...e,directed:mode!=='line',...(mode==='reverse'?{from:e.to,to:e.from}:{})}];
    });
    const id=insertGraph(h,{revision,graph:{nodes,edges},picture:true});modal.close();$('picture').value='';api.openSheet(id);
    result.textContent='Блоків — '+nodes.length+', ліній — '+edges.length;
   }catch(e){message.textContent=e.message;}
  };
  document.body.append(modal);modal.showModal();
 });
 $('import').onclick=run(async()=>{const f=$('file').files[0],h=api.history(),revision=h.project.revision;if(!f||f.size>2000000)throw Error('Оберіть GraphML до 2 МБ');const text=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());const graph=readGraphML(text,s=>new DOMParser().parseFromString(s,'application/xml'));if(api.history()!==h||h.project.revision!==revision)throw Error('Проєкт змінився');if(!confirm('Імпортувати '+graph.nodes.length+' блоків і '+graph.edges.length+' зв’язків на новий аркуш?'))return;const id=insertGraph(h,{revision,graph});$('file').value='';api.openSheet(id);result.textContent='Граф імпортовано';});
 $('db-import').onclick=run(async()=>{const f=$('db-file').files[0],h=api.history(),revision=h.project.revision;if(!f||f.size>25000000)throw Error('Оберіть JSON-пакет до 25 МБ');const text=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());const pkg=parseDatabasePackage(text);const photosByExternalId={};for(const item of pkg.entities){if(item.logo){const png=await logoToPng(item.logo);if(png)photosByExternalId[item.extId]=png;}}if(api.history()!==h||h.project.revision!==revision)throw Error('Проєкт змінився');const photoCount=Object.keys(photosByExternalId).length;if(!confirm('Імпортувати '+pkg.entities.length+' об’єктів, '+pkg.relationships.length+' зв’язків'+(photoCount?' та '+photoCount+' фото':'')+' на новий аркуш LINK?'))return;const sheetName=f.name.replace(/\.json$/i,'').slice(0,100)||'Імпорт із бази';const res=insertDatabasePackage(h,{revision,pkg,sheetName,photosByExternalId});$('db-file').value='';api.openSheet(res.sheetId);result.textContent='Імпортовано: '+res.entitiesCount+' об’єктів, '+res.relationsCount+' зв’язків'+(res.photosCount?', '+res.photosCount+' фото':'');});}

