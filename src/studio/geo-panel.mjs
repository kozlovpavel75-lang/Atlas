import {createProject} from '../core/project.mjs';
import {ProjectHistory} from '../core/history.mjs';
import {importGeoResponse} from '../core/geo-import.mjs';
import {setBasemap} from '../core/geo-basemap.mjs';
import {routeByLines,sectorZone,visibleKml,bearing,distanceMeters,parseCoordinate,circleZone,addGeo,parseGeoJSON,exportGeoJSON,geoMeasure,nearby} from '../core/geo.mjs';
export function mountGeoPanel(api){const panel=document.createElement('section');panel.hidden=true;panel.innerHTML=`<section id="geo-quick"><div class="chart-summary"><strong>Підкладка</strong><small id="geo-map-state"></small></div><div class="row"><button id="geo-overview" >Огляд</button><button id="geo-grid">Сітка</button></div></section><button id="geo-pin" class="primary full">Поставити точку на карті</button><details id="geo-coordinates"><summary>Додати за координатами</summary><p class="hint">Широта, довгота. Для маршруту — одна пара на рядок.</p><input id="geo-name" class="full" placeholder="Назва"><textarea id="geo-coords" style="width:100%;height:90px" placeholder="50.25, 26.5&#10;Одна пара на рядок"></textarea><select id="geo-kind" class="full"><option value="Point">Точки (пакет)</option><option value="LineString">Ручний маршрут</option><option value="Polygon">Полігон</option><option value="circle">Радіусна зона</option></select><label class="field"><span>Радіус (м)</span><input id="geo-radius" type="number" min="1" max="1000000" value="1000"></label><details><summary>Сектор</summary><label>Азимут від півночі, ° <input type="number" id="geo-az" min="0" max="360" value="0"></label><label>Кут, ° <input type="number" id="geo-span" min="1" max="360" value="60"></label><button id="geo-sector" class="full">Додати сектор за радіусом</button></details>
<details><summary>Маршрут по лініях</summary><p class="hint">Введіть початок і кінець вище. Видимі лінії двосторонні, з’єднуються у спільних вершинах. Правила руху не враховуються.</p><label>Допуск прив’язки, м <input id="geo-snap" type="number" value="100" min="0" max="10000"></label><button id="geo-network" class="full">Знайти найкоротший шлях</button></details>
<button id="geo-add" class="full">Додати геометрію</button></details><details id="geo-analysis"><summary>Вимірювання та імпорт</summary><input class="full" id="geo-find" type="search" placeholder="Назва видимої точки"><div id="geo-hits"></div><button id="geo-animate" class="full">Показати рух по лінії</button><button id="geo-measure" class="full">Виміряти вибране</button><button id="geo-near" class="full">Точки в радіусі</button><details><summary>GeoJSON і KML</summary><button id="geo-kml" class="full">Експортувати KML</button><textarea id="geo-json" style="width:100%;height:100px" placeholder="FeatureCollection WGS84"></textarea><p class="hint">Імпорт: точки, лінії, полігони без отворів. Зберігаються назви та координати, інші властивості не імпортуються.</p><button id="geo-import" class="full">Імпортувати</button><button id="geo-export" class="full">Експортувати видимі</button></details></details><pre id="geo-result" style="white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.4 Arial" aria-live="polite"></pre>`;document.querySelector('.workspace .panel').append(panel);const $=id=>panel.querySelector('#geo-'+id),result=$('result'),coords=()=>$('coords').value.split(/\r?\n/).filter(s=>s.trim()).map(parseCoordinate);const run=fn=>async()=>{try{await fn();}catch(e){result.textContent=e.message;}};
  function add(features,fit=true){const h=api.history(),ids=addGeo(h,{revision:h.project.revision,sheetId:api.sheet().id,layerId:api.layerId(),features});api.changed(ids);if(fit)api.fit();result.textContent='Додано: '+ids.length;}
  $('pin').onclick=api.pin;
  function changeOverview(visible){api.setMapMode(visible?'overview':'grid');}
  $('overview').onclick=run(()=>changeOverview(true));
  $('grid').onclick=run(()=>changeOverview(false));
  $('add').onclick=run(()=>{const p=coords(),kind=$('kind').value,label=$('name').value.trim()||'Об’єкт';if(kind==='Point')add(p.map((v,i)=>({label:p.length>1?label+' '+(i+1):label,geometry:{type:kind,coordinates:v}})));else if(kind==='circle'){if(p.length!==1)throw Error('Вкажіть один центр');add([{label,geometry:circleZone(p[0],Number($('radius').value))}]);}else{if(!p.length)throw Error('Вкажіть координати');if(kind==='Polygon'&&(p[0][0]!==p.at(-1)[0]||p[0][1]!==p.at(-1)[1]))p.push([...p[0]]);add([{label,geometry:{type:kind,coordinates:kind==='Polygon'?[p]:p}}]);}});
  const visible=()=>exportGeoJSON(api.history().project,api.sheet()).features;
  $('sector').onclick=run(()=>{
   const p=coords();if(p.length!==1)throw Error('Вкажіть один центр');
   add([{label:$('name').value.trim()||'Сектор',geometry:sectorZone(p[0],$('radius').valueAsNumber,$('az').valueAsNumber,$('span').valueAsNumber)}]);
  });
  const length=m=>m>=1000?(m/1000).toFixed(2)+' км':m.toFixed(1)+' м';
  $('network').onclick=run(()=>{
   const p=coords();if(p.length!==2)throw Error('Вкажіть дві пари координат');
   const r=routeByLines(visible().map(f=>f.geometry),p[0],p[1],$('snap').valueAsNumber);
   const report='Шлях по мережі — '+length(r.meters)+'. Відстані до вершин — '+r.offsets.map(length).join(', ')+'.';
   result.textContent=report;
   if(confirm(report+' Додати лінію на активний шар?')){add([{label:$('name').value.trim()||'Шлях '+length(r.meters),geometry:r.geometry}]);result.textContent=report;}
  });
  $('find').oninput=run(()=>{
   const q=$('find').value.trim().toLocaleLowerCase(),hits=$('hits');hits.replaceChildren();if(!q)return;
   for(const f of visible()){
    if(f.geometry.type!=='Point'||!f.properties.name.toLocaleLowerCase().includes(q))continue;
    const b=document.createElement('button');b.textContent=f.properties.name;b.className='full';
    b.onclick=run(()=>api.gotoMap(f.geometry.coordinates,15));hits.append(b);if(hits.childElementCount===20)break;
   }
   if(!hits.childElementCount)hits.textContent='Немає збігів';
  });
  $('kml').onclick=run(async()=>{
   if(!confirm('Передати назви й координати видимих об’єктів до KML?'))return;
   const text=visibleKml(api.history().project,api.sheet());
   if(window.atlasStudio)result.textContent=await window.atlasStudio.exportSvg(new TextEncoder().encode(text),'atlas.kml')?'KML збережено':'Скасовано';
   else $('json').value=text;
  });
  let routeFrame=0;
  function stopRoute(){
   cancelAnimationFrame(routeFrame);routeFrame=0;
   document.getElementById('atlas-route-playhead')?.remove();$('animate').textContent='Показати рух по лінії';
  }
  $('animate').onclick=run(()=>{
   if(routeFrame){stopRoute();return;}
   const lines=api.selection().filter(e=>e.kind==='geo'&&e.geometry.type==='LineString');
   if(lines.length!==1)throw Error('Виберіть одну лінію');
   const points=lines[0].geometry.coordinates,dist=[0],s=api.sheet();
   for(let i=1;i<points.length;i++)dist.push(dist[i-1]+distanceMeters(points[i-1],points[i]));
   const total=dist.at(-1);if(!total)throw Error('Нульова довжина');
   const dot=document.createElement('span');dot.id='atlas-route-playhead';dot.style.cssText='position:fixed;pointer-events:none;z-index:16;width:16px;height:16px;transform:translate(-50%,-50%);border-radius:50%;border:3px solid white;background:#e44a2b;box-shadow:0 0 0 6px #ec5d3538,0 1px 5px #163a52';
   document.body.append(dot);$('animate').textContent='Зупинити рух';
   const start=performance.now();let i=1;
   function tick(now){
    if(api.sheet()!==s||!api.selection().includes(lines[0])){stopRoute();return;}
    const d=Math.min(1,(now-start)/12000)*total;
    while(i<points.length-1&&dist[i]<d)i++;
    const t=(d-dist[i-1])/(dist[i]-dist[i-1]||1);
    const p=points[i-1].map((v,k)=>v+(points[i][k]-v)*t);
    const {x,y,inside}=api.toScreen(p);dot.hidden=!inside;dot.style.left=x+'px';dot.style.top=y+'px';
    if(d>=total)stopRoute();else routeFrame=requestAnimationFrame(tick);
   }
   routeFrame=requestAnimationFrame(tick);
  });
  $('measure').onclick=run(()=>{
   const gs=api.selection().filter(e=>e.kind==='geo').map(e=>e.geometry);
   if(!gs.length)throw Error('Виберіть геометрію');
   if(gs.length===2&&gs.every(g=>g.type==='Point')){
    const [a,b]=gs.map(g=>g.coordinates),az=bearing(a,b);
    result.textContent=length(distanceMeters(a,b))+(az==null?'':' · азимут '+az.toFixed(1)+'°');return;
   }
   result.textContent=gs.map(g=>{
    const m=geoMeasure(g);
    if(g.type==='Point')return [...g.coordinates].reverse().join(', ');
    return g.type==='LineString'?'Довжина — '+length(m.lengthMeters):'Периметр — '+length(m.perimeterMeters)+' · площа — '+m.areaSquareMeters.toFixed(1)+' м²';
   }).join('\n');
  });
  $('near').onclick=run(()=>{const p=coords();if(p.length!==1)throw Error('Вкажіть один центр');result.textContent=nearby(api.history().project,api.sheet(),p[0],Number($('radius').value)).slice(0,100).map(e=>e.label+': '+e.distance.toFixed(0)+' м').join('\n')||'Немає точок';});
  $('import').onclick=run(()=>importBatch($('json').value,'GeoJSON'));$('export').onclick=run(async()=>{const data=exportGeoJSON(api.history().project,api.sheet());if(!confirm('Експортувати '+data.features.length+' видимих об’єктів GeoJSON? Координати, назви та метадані можуть містити приватні дані.'))return;const text=JSON.stringify(data,null,2);if(window.atlasStudio){const saved=await window.atlasStudio.exportSvg(new TextEncoder().encode(text),'atlas.geojson');result.textContent=saved?'Експорт завершено':'Експорт скасовано';}else $('json').value=text;});const map=document.createElement('details');map.innerHTML=`<summary>Власна підкладка PNG</summary><p class="hint">PNG у проєкції Web Mercator, північ угорі, до 2 МБ та 8 Мп. Координати кутів WGS84: широта, довгота. Без перепроєктування.</p><input id="map-file" class="full" type="file" accept="image/png"><input id="map-nw" class="full" placeholder="Північно-західний кут"><input id="map-se" class="full" placeholder="Південно-східний кут"><input id="map-credit" class="full" placeholder="Джерело / атрибуція"><label class="field"><span>Непрозорість</span><input id="map-opacity" type="range" min="0.1" max="1" step="0.05" value="0.8"></label><button id="map-apply" class="full">Додати підкладку</button><button id="map-update" class="full">Оновити непрозорість</button><button id="map-toggle" class="full">Показати / приховати</button><button id="map-remove" class="full">Прибрати підкладку</button>`;panel.append(map);const f=k=>map.querySelector('#map-'+k);
  function commit(b,refit=false){const h=api.history();setBasemap(h,{revision:h.project.revision,sheetId:api.sheet().id,basemap:b});api.changed([]);if(refit)api.fit();result.textContent='Підкладку оновлено';}
  f('apply').onclick=run(async()=>{const file=f('file').files[0];if(!file||file.size>2*1024*1024)throw Error('Виберіть PNG до 2 МБ');const h=api.history(),projectId=h.project.id,revision=h.project.revision,sheetId=api.sheet().id;const [west,north]=parseCoordinate(f('nw').value),[east,south]=parseCoordinate(f('se').value),attribution=f('credit').value.trim(),opacity=Number(f('opacity').value);const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('Не вдалося прочитати PNG'));r.readAsDataURL(file);});if(api.history().project.id!==projectId||api.history().project.revision!==revision||api.sheet().id!==sheetId)throw Error('Проєкт змінився');const image=new Image();image.src=data;await image.decode();if(api.history()!==h||h.project.revision!==revision||api.sheet().id!==sheetId)throw Error('Проєкт змінився');commit({data,west,north,east,south,attribution,opacity,visible:true},true);f('file').value='';});
  f('toggle').onclick=run(()=>{const b=api.sheet().basemap;if(b)commit({...b,visible:!b.visible});});f('update').onclick=run(()=>{const b=api.sheet().basemap;if(b)commit({...b,opacity:Number(f('opacity').value)});});f('remove').onclick=run(()=>commit(null));
  const pack=document.createElement('details');
  pack.innerHTML='<summary>Пакет офлайн-карти</summary><p class="hint">Власний PNG з межами, атрибуція та видимі об’єкти. Онлайн-тайли не копіюються.</p><button id="geo-savepack" class="full">Зберегти пакет</button><input id="geo-readpack" class="full" type="file" accept=".json"><button id="geo-loadpack" class="full">Додати як нову карту</button>';
  panel.append(pack);
  $('savepack').onclick=run(async()=>{
   const p=api.history().project,s=api.sheet();
   if(!window.atlasStudio)throw Error('Потрібен ATLAS Desktop');
   if(!confirm('Передати видимі координати, назви, метадані об’єктів і всю видиму власну підкладку разом з її метаданими?'))return;
   const features=exportGeoJSON(p,s);
   if(features.features.length>1000||JSON.stringify(features).length>8000000)throw Error('Розділіть карту на частини');
   const data=new TextEncoder().encode(JSON.stringify({version:'atlas-map-1',features,...(s.basemap?.visible?{basemap:s.basemap}:{})}));
   if(data.length>16000000)throw Error('Пакет перевищує 16 МБ');
   if(await window.atlasStudio.exportSvg(data,'atlas-map.json'))result.textContent='Пакет збережено';
  });
  $('loadpack').onclick=run(async()=>{
   const file=$('readpack').files[0],h=api.history(),p=h.project;
   if(!file||file.size>16000000)throw Error('Виберіть пакет карти до 16 МБ');
   const raw=JSON.parse(await file.text());
   if(raw.version!=='atlas-map-1'||raw.features?.type!=='FeatureCollection'||!Array.isArray(raw.features.features))throw Error('Невідомий пакет');
   const temp=new ProjectHistory(createProject('Офлайн-карта','GEO')),s=temp.project.sheets[0];
   if(raw.basemap)setBasemap(temp,{revision:0,sheetId:s.id,basemap:raw.basemap});
   if(raw.features.features.length){
    const imported=importGeoResponse(JSON.stringify(raw.features),'GeoJSON');
    if(imported.features.length!==raw.features.features.length)throw Error('Частину геометрії неможливо прочитати');
    addGeo(temp,{revision:temp.project.revision,sheetId:s.id,layerId:s.layers[0].id,features:imported.features});
   }
   if(api.history()!==h||p!==h.project)throw Error('Проєкт змінився');
   const record={...temp.project.sheets[0],name:'Офлайн-карта',geoOnline:false};
   if(!confirm('Додати окремий аркуш із '+record.elements.length+' об’єктами?'))return;
   h.commit('Офлайн-карта',[{action:'insert',collection:'sheets',record}]);$('readpack').value='';api.openSheet(record.id);
  });
  const clients=document.createElement('details');
  clients.innerHTML='<summary>Адреси й автомобільні маршрути</summary><p class="hint">Зовнішні сервіси · © OpenStreetMap contributors. Не вводьте конфіденційні дані. Запит потребує окремого підтвердження.</p><input class="full" id="geo-address" placeholder="Місто, вулиця, будинок" maxlength="240"><button class="full" id="geo-geocode">Знайти адресу · Nominatim</button><p class="hint">Для OSRM введіть 2–12 точок у полі координат, по одній на рядок.</p><button class="full" id="geo-driving">Прокласти маршрут · OSRM</button><div id="geo-candidates"></div>';
  $('coordinates').after(clients);
  let geoEpoch=0;
  async function lookup(kind,value){
   if(!window.atlasStudio?.queryGeo)throw Error('Потрібен ATLAS Desktop');
   if(api.onlineState()==='protected')throw Error('Захищений проєкт');
   const p=api.history().project,s=api.sheet(),epoch=++geoEpoch;
   const current=()=>epoch===geoEpoch&&api.history().project===p&&api.sheet()===s;
   const list=$('candidates');list.replaceChildren();result.textContent='Запит до '+kind;
   const text=await window.atlasStudio.queryGeo(kind,value);
   if(!current())return;
   if(!text){result.textContent='Скасовано';return;}
   const {features,warnings}=importGeoResponse(text,kind);
   result.textContent=features.length?'Виберіть результат для додавання. © OpenStreetMap contributors':'Немає результатів. '+warnings.slice(0,2).join(' ');
   for(const f of features){
    const button=document.createElement('button');button.className='full';button.style.whiteSpace='normal';
    button.textContent=kind==='OSRM'?'Додати маршрут · '+length(geoMeasure(f.geometry).lengthMeters):f.label;
    button.onclick=run(()=>{
     if(!current())throw Error('Повторіть пошук для поточного аркуша');
     add([f],kind==='OSRM');if(kind==='Nominatim')api.gotoMap(f.geometry.coordinates,16);
     list.replaceChildren();
    });
    list.append(button);
   }
  }
  $('geocode').onclick=run(()=>lookup('Nominatim',$('address').value));
  $('driving').onclick=run(()=>lookup('OSRM',coords()));
  const osm=document.createElement('details');
  osm.innerHTML=`<summary>Онлайн-карта · OpenStreetMap</summary>
    <p class="hint">Карта автоматично завантажує видимі тайли. Для переходу до ділянки можна ввести координати.</p>
    <label>Центр ділянки<input id="osm-center" class="full" placeholder="Широта, довгота"></label>
    <div class="row"><button id="osm-current">Центр екрана</button><button id="osm-kyiv">Київ</button></div>
    <label class="field"><span>Деталізація</span><select id="osm-zoom"><option value="9">Регіон</option><option value="12" selected>Місто</option><option value="15">Вулиці</option><option value="17">Квартал</option></select></label>
    <button id="osm-load" class="primary full">Увімкнути онлайн-карту</button>
    <button id="osm-goto" class="full">Перейти до координат</button>
    <button id="osm-hide" class="full">Лише офлайн</button><div class="row"><button id="osm-save-view">Зберегти ракурс</button><button id="osm-restore-view">Відновити ракурс</button></div><p id="osm-status" class="hint" aria-live="polite"></p>
    <details><summary>Кеш і приватність</summary><p class="hint">IP та область можуть бути видимі OSM. HTTP-кеш зберігається окремо. Онлайн-тайли не входять до проєкту. Для автономної роботи використовуйте оглядову карту або власний PNG; переглянута карта включається до PNG/JPG, SVG та PDF через панель експорту.</p><button id="osm-clear" class="full">Очистити HTTP-кеш</button></details>`;
  panel.insertBefore(osm,$('pin'));
  panel.insertBefore(map,$('pin'));
  const o=id=>osm.querySelector('#osm-'+id);
  const center=()=>{const [lon,lat]=api.center();o('center').value=lat.toFixed(5)+', '+lon.toFixed(5);};
  osm.addEventListener('toggle',()=>{if(osm.open&&!o('center').value&&api.sheet().module==='GEO'){try{center();}catch{o('center').value='50.4501, 30.5234';}}});
  o('kyiv').onclick=()=>{o('center').value='50.4501, 30.5234';};
  o('current').onclick=run(center);
  o('load').onclick=run(()=>{if(!window.atlasStudio?.visibleOsm)throw Error('Потрібен ATLAS Desktop');const state=api.onlineState();if(['offline','denied'].includes(state)&&o('center').value.trim())api.gotoMap(parseCoordinate(o('center').value),Number(o('zoom').value));api.setOnline(true);sync();});
  o('goto').onclick=run(()=>{if(!o('center').value.trim())center();api.gotoMap(parseCoordinate(o('center').value),Number(o('zoom').value));});
  o('hide').onclick=()=>{api.setOnline(false);sync();};
  o('save-view').onclick=run(()=>{api.saveMapView();sync();});
  o('restore-view').onclick=run(()=>{api.restoreMapView();sync();});
  o('clear').onclick=run(async()=>{if(!window.atlasStudio?.clearOsmCache)throw Error('Потрібен ATLAS Desktop');await api.clearOnline();await window.atlasStudio.clearOsmCache();sync();result.textContent='Кеш очищено';});
  function importBatch(text,format,delimiter=','){const r=importGeoResponse(text,format,{delimiter});if(r.warnings.length&&!confirm('Попередження: '+r.warnings.slice(0,8).join('\n')+'\nПродовжити імпорт '+r.features.length+' об’єктів?')){result.textContent=r.warnings.join('\n');return;}if(r.features.length)add(r.features);result.textContent='Імпортовано: '+r.features.length+'\n'+r.warnings.join('\n');}
  const batch=document.createElement('details');batch.innerHTML=`<summary>Імпорт таблиць і відповідей сервісів</summary><p class="hint">Без мережі. CSV: заголовки name,lat,lon або name,coordinate. TXT: одна пара координат на рядок. Nominatim/Overpass/OSRM/OHsome: готові JSON-відповіді. Імпортовані дані не підтверджують фактичне місцеположення, переміщення чи власність.</p><select id="batch-format" class="full"><option>CSV</option><option>TXT</option><option>Nominatim</option><option>Overpass</option><option>OSRM</option><option>OHsome</option><option>GeoJSON</option></select><select id="batch-delimiter" class="full"><option value=",">Кома</option><option value=";">Крапка з комою</option><option value="tab">Табуляція</option></select><input type="file" id="batch-file" class="full" accept=".txt,.csv,.json,.geojson,.tsv"><textarea id="batch-text" style="width:100%;height:100px" placeholder="Вставте дані"></textarea><button id="batch-import" class="full">Імпортувати</button><button id="batch-meta" class="full">Метадані вибраного</button>`;panel.querySelector('#geo-analysis').append(batch);const b=id=>batch.querySelector('#batch-'+id);
  b('import').onclick=run(async()=>{const file=b('file').files[0],projectId=api.history().project.id,revision=api.history().project.revision,sheetId=api.sheet().id,format=b('format').value,delimiter=b('delimiter').value;if(file&&file.size>8000000)throw Error('Файл завеликий');const text=file?new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()):b('text').value;if(api.history().project.id!==projectId||api.history().project.revision!==revision||api.sheet().id!==sheetId)throw Error('Проєкт змінився');importBatch(text,format,delimiter==='tab'?'\t':delimiter);b('file').value='';});
  b('meta').onclick=run(()=>{const es=api.selection().filter(e=>e.kind==='geo'&&e.geoMeta);result.textContent=es.map(e=>(e.label??'')+'\n'+JSON.stringify(e.geoMeta,null,2)).join('\n\n')||'Немає імпортованих метаданих';});
  let syncedSheet='',syncedMap=null;
  let searchProject;
  function sync(){
    if(searchProject!==api.history().project||syncedSheet!==api.sheet().id){searchProject=api.history().project;geoEpoch++;$('candidates').replaceChildren();$('hits').replaceChildren();$('find').value='';}
    const sheet=api.sheet();panel.hidden=sheet.module!=='GEO';
    if(panel.hidden)return;
    if(syncedSheet!==sheet.id||syncedMap!==sheet.basemap){if(syncedSheet!==sheet.id)o('center').value='';syncedSheet=sheet.id;syncedMap=sheet.basemap;if(sheet.basemap){const b=sheet.basemap;f('opacity').value=String(b.opacity);f('nw').value=b.north+', '+b.west;f('se').value=b.south+', '+b.east;f('credit').value=b.attribution;}else{f('opacity').value='0.8';f('nw').value=f('se').value=f('credit').value='';}}
    const online=!!api.currentOsm(),local=!!sheet.basemap?.visible,state=api.onlineState();
    const overview=!online&&!local&&sheet.geoOverview!==false;
    $('map-state').textContent=online?'OpenStreetMap · онлайн':local?'Власна PNG-підкладка':overview?'Оглядова карта · працює офлайн':'Координатна сітка';
    $('overview').setAttribute('aria-pressed',String(overview));
    $('grid').setAttribute('aria-pressed',String(!overview&&!online&&!local));
    const coverage=api.coverage();o('restore-view').disabled=!sheet.geoView;
    o('status').textContent=state==='partial'?'Завантажено '+coverage.loaded+' / '+coverage.total+' тайлів · решта на оглядовій карті':state==='loading'?'Завантаження карти…':state==='online'?'Онлайн-карта активна':state==='denied'?'Онлайн-карту не дозволено':state==='unavailable'?'OSM недоступний · оглядова карта офлайн':state==='protected'?'Захищений проєкт · тільки офлайн':'';
    o('hide').hidden=state==='offline'||state==='protected';o('load').disabled=state==='protected'||state==='loading';o('load').textContent=state==='online'||state==='partial'||state==='unavailable'?'Повторити відсутні ділянки':'Увімкнути онлайн-карту';
    for(const id of ['update','toggle','remove'])f(id).disabled=!sheet.basemap;
  }
  sync.pinAt=point=>add([{label:$('name').value.trim()||'Позначка',geometry:{type:'Point',coordinates:point}}],false);
  return sync;
}

