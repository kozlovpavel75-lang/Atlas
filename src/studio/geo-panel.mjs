import {importGeoResponse} from '../core/geo-import.mjs';
import {tileFor} from '../core/osm.mjs';
import {setBasemap} from '../core/geo-basemap.mjs';
import {parseCoordinate,circleZone,addGeo,parseGeoJSON,exportGeoJSON,geoMeasure,nearby} from '../core/geo.mjs';
export function mountGeoPanel(api){const panel=document.createElement('section');panel.hidden=true;panel.innerHTML=`<section id="geo-quick"><div class="chart-summary"><strong>Підкладка</strong><small id="geo-map-state"></small></div><div class="row"><button id="geo-overview" >Огляд</button><button id="geo-grid">Сітка</button></div></section><button id="geo-pin" class="primary full">Поставити точку на карті</button><details id="geo-coordinates"><summary>Додати за координатами</summary><p class="hint">Широта, довгота. Для маршруту — одна пара на рядок.</p><input id="geo-name" class="full" placeholder="Назва"><textarea id="geo-coords" style="width:100%;height:90px" placeholder="50.25, 26.5&#10;Одна пара на рядок"></textarea><select id="geo-kind" class="full"><option value="Point">Точки (пакет)</option><option value="LineString">Ручний маршрут</option><option value="Polygon">Полігон</option><option value="circle">Радіусна зона</option></select><label class="field"><span>Радіус (м)</span><input id="geo-radius" type="number" min="1" max="1000000" value="1000"></label><button id="geo-add" class="full">Додати геометрію</button></details><details id="geo-analysis"><summary>Вимірювання та імпорт</summary><button id="geo-measure" class="full">Виміряти вибране</button><button id="geo-near" class="full">Точки в радіусі</button><details><summary>GeoJSON</summary><textarea id="geo-json" style="width:100%;height:100px" placeholder="FeatureCollection WGS84"></textarea><p class="hint">Імпорт: точки, лінії, полігони без отворів. Зберігаються назви та координати, інші властивості не імпортуються.</p><button id="geo-import" class="full">Імпортувати</button><button id="geo-export" class="full">Експортувати видимі</button></details></details><pre id="geo-result" style="white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.4 Arial" aria-live="polite"></pre>`;document.querySelector('.workspace .panel').append(panel);const $=id=>panel.querySelector('#geo-'+id),result=$('result'),coords=()=>$('coords').value.split(/\r?\n/).filter(s=>s.trim()).map(parseCoordinate);const run=fn=>async()=>{try{await fn();}catch(e){result.textContent=e.message;}};
  function add(features,fit=true){const h=api.history(),ids=addGeo(h,{revision:h.project.revision,sheetId:api.sheet().id,layerId:api.layerId(),features});api.changed(ids);if(fit)api.fit();result.textContent='Додано: '+ids.length;}
  $('pin').onclick=api.pin;
  function changeOverview(visible){
    if(api.currentOsm())api.showOsm(null);
    const h=api.history(),s=api.sheet();
    const {basemap,...rest}=s;
    const record={...rest,geoOverview:visible,...(basemap?{basemap:{...basemap,visible:false}}:{})};
    if(s.geoOverview!==visible||basemap?.visible){
      h.commit('GEO overview',[{action:'replace',collection:'sheets',id:s.id,record}]);
      api.changed([]);
    }else sync();
  }
  $('overview').onclick=run(()=>changeOverview(true));
  $('grid').onclick=run(()=>changeOverview(false));
  $('add').onclick=run(()=>{const p=coords(),kind=$('kind').value,label=$('name').value.trim()||'Об’єкт';if(kind==='Point')add(p.map((v,i)=>({label:p.length>1?label+' '+(i+1):label,geometry:{type:kind,coordinates:v}})));else if(kind==='circle'){if(p.length!==1)throw Error('Вкажіть один центр');add([{label,geometry:circleZone(p[0],Number($('radius').value))}]);}else{if(!p.length)throw Error('Вкажіть координати');if(kind==='Polygon'&&(p[0][0]!==p.at(-1)[0]||p[0][1]!==p.at(-1)[1]))p.push([...p[0]]);add([{label,geometry:{type:kind,coordinates:kind==='Polygon'?[p]:p}}]);}});
  $('measure').onclick=run(()=>{const es=api.selection().filter(e=>e.kind==='geo');if(!es.length)throw Error('Виберіть геометрію');result.textContent=es.map(e=>(e.label??'')+': '+JSON.stringify(geoMeasure(e.geometry))).join('\n');});
  $('near').onclick=run(()=>{const p=coords();if(p.length!==1)throw Error('Вкажіть один центр');result.textContent=nearby(api.history().project,api.sheet(),p[0],Number($('radius').value)).slice(0,100).map(e=>e.label+': '+e.distance.toFixed(0)+' м').join('\n')||'Немає точок';});
  $('import').onclick=run(()=>importBatch($('json').value,'GeoJSON'));$('export').onclick=run(async()=>{const text=JSON.stringify(exportGeoJSON(api.history().project,api.sheet()),null,2);if(window.atlasStudio){const saved=await window.atlasStudio.exportSvg(new TextEncoder().encode(text),'atlas.geojson');if(saved)result.textContent='Експорт завершено';}else $('json').value=text;});const map=document.createElement('details');map.innerHTML=`<summary>Власна підкладка PNG</summary><p class="hint">PNG у проєкції Web Mercator, північ угорі, до 2 МБ та 8 Мп. Координати кутів WGS84: широта, довгота. Без перепроєктування.</p><input id="map-file" class="full" type="file" accept="image/png"><input id="map-nw" class="full" placeholder="Північно-західний кут"><input id="map-se" class="full" placeholder="Південно-східний кут"><input id="map-credit" class="full" placeholder="Джерело / атрибуція"><label class="field"><span>Непрозорість</span><input id="map-opacity" type="range" min="0.1" max="1" step="0.05" value="0.8"></label><button id="map-apply" class="full">Додати підкладку</button><button id="map-update" class="full">Оновити непрозорість</button><button id="map-toggle" class="full">Показати / приховати</button><button id="map-remove" class="full">Прибрати підкладку</button>`;panel.append(map);const f=k=>map.querySelector('#map-'+k);
  function commit(b){if(api.currentOsm())api.showOsm(null);const h=api.history();setBasemap(h,{revision:h.project.revision,sheetId:api.sheet().id,basemap:b});api.changed([]);api.fit();result.textContent='Підкладку оновлено';}
  f('apply').onclick=run(async()=>{const file=f('file').files[0];if(!file||file.size>2*1024*1024)throw Error('Виберіть PNG до 2 МБ');const h=api.history(),projectId=h.project.id,revision=h.project.revision,sheetId=api.sheet().id;const [west,north]=parseCoordinate(f('nw').value),[east,south]=parseCoordinate(f('se').value),attribution=f('credit').value.trim(),opacity=Number(f('opacity').value);const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('Не вдалося прочитати PNG'));r.readAsDataURL(file);});if(api.history().project.id!==projectId||api.history().project.revision!==revision||api.sheet().id!==sheetId)throw Error('Проєкт змінився');commit({data,west,north,east,south,attribution,opacity,visible:true});f('file').value='';});
  f('toggle').onclick=run(()=>{const b=api.sheet().basemap;if(b)commit({...b,visible:!b.visible});});f('update').onclick=run(()=>{const b=api.sheet().basemap;if(b)commit({...b,opacity:Number(f('opacity').value)});});f('remove').onclick=run(()=>commit(null));
  const osm=document.createElement('details');
  osm.innerHTML=`<summary>Вулиці · OpenStreetMap</summary>
    <p class="hint">Завантажує одну ділянку вулиць. Потрібен Інтернет.</p>
    <label>Центр ділянки<input id="osm-center" class="full" placeholder="Широта, довгота"></label>
    <div class="row"><button id="osm-current">Центр екрана</button><button id="osm-kyiv">Київ</button></div>
    <label class="field"><span>Деталізація</span><select id="osm-zoom"><option value="9">Регіон</option><option value="12" selected>Місто</option><option value="15">Вулиці</option><option value="17">Квартал</option></select></label>
    <button id="osm-load" class="primary full">Завантажити ділянку</button>
    <button id="osm-hide" class="full">Приховати OSM</button><p id="osm-status" class="hint" aria-live="polite"></p>
    <details><summary>Кеш і приватність</summary><p class="hint">IP та область можуть бути видимі OSM. HTTP-кеш зберігається окремо. Ділянка OSM не входить до проєкту чи експорту.</p><button id="osm-clear" class="full">Очистити HTTP-кеш</button></details>`;
  panel.insertBefore(osm,$('pin'));
  panel.insertBefore(map,$('pin'));
  const o=id=>osm.querySelector('#osm-'+id);
  const center=()=>{const [lon,lat]=api.center();o('center').value=lat.toFixed(5)+', '+lon.toFixed(5);};
  osm.addEventListener('toggle',()=>{if(osm.open&&!o('center').value&&api.sheet().module==='GEO'){try{center();}catch{o('center').value='50.4501, 30.5234';}}});
  o('kyiv').onclick=()=>{o('center').value='50.4501, 30.5234';};
  o('current').onclick=run(center);
  o('load').onclick=async()=>{
    try{
      if(!window.atlasStudio?.viewOsm)throw Error('Потрібен ATLAS Desktop');
      if(!o('center').value.trim())center();
      const point=parseCoordinate(o('center').value);
      const projectId=api.history().project.id,sheetId=api.sheet().id;
      o('load').disabled=true;o('status').textContent='Завантаження карти…';
      const raster=await window.atlasStudio.viewOsm(tileFor(...point,Number(o('zoom').value)));
      if(!raster){o('status').textContent='Завантаження скасовано';return;}
      if(api.history().project.id!==projectId||api.sheet().id!==sheetId)throw Error('Аркуш змінився');
      api.showOsm(raster);sync();o('status').textContent='Ділянку OpenStreetMap завантажено';
    }catch(error){
      const detail=String(error?.message??'');
      o('status').textContent=detail.includes('OSM')?'Не вдалося завантажити OSM. Оглядова карта доступна офлайн.':detail;
    }finally{o('load').disabled=false;}
  };
  o('hide').onclick=()=>{api.showOsm(null);o('status').textContent='';sync();};
  o('clear').onclick=run(async()=>{if(!window.atlasStudio?.clearOsmCache)throw Error('Потрібен ATLAS Desktop');await window.atlasStudio.clearOsmCache();api.showOsm(null);sync();result.textContent='Кеш очищено';});
  function importBatch(text,format,delimiter=','){const r=importGeoResponse(text,format,{delimiter});if(r.warnings.length&&!confirm('Попередження: '+r.warnings.slice(0,8).join('\n')+'\nПродовжити імпорт '+r.features.length+' об’єктів?')){result.textContent=r.warnings.join('\n');return;}if(r.features.length)add(r.features);result.textContent='Імпортовано: '+r.features.length+'\n'+r.warnings.join('\n');}
  const batch=document.createElement('details');batch.innerHTML=`<summary>Імпорт таблиць і відповідей сервісів</summary><p class="hint">Без мережі. CSV: заголовки name,lat,lon або name,coordinate. TXT: одна пара координат на рядок. Nominatim/Overpass/OSRM/OHsome: готові JSON-відповіді. Імпортовані дані не підтверджують фактичне місцеположення, переміщення чи власність.</p><select id="batch-format" class="full"><option>CSV</option><option>TXT</option><option>Nominatim</option><option>Overpass</option><option>OSRM</option><option>OHsome</option><option>GeoJSON</option></select><select id="batch-delimiter" class="full"><option value=",">Кома</option><option value=";">Крапка з комою</option><option value="tab">Табуляція</option></select><input type="file" id="batch-file" class="full" accept=".txt,.csv,.json,.geojson,.tsv"><textarea id="batch-text" style="width:100%;height:100px" placeholder="Вставте дані"></textarea><button id="batch-import" class="full">Імпортувати</button><button id="batch-meta" class="full">Метадані вибраного</button>`;panel.querySelector('#geo-analysis').append(batch);const b=id=>batch.querySelector('#batch-'+id);
  b('import').onclick=run(async()=>{const file=b('file').files[0],projectId=api.history().project.id,revision=api.history().project.revision,sheetId=api.sheet().id,format=b('format').value,delimiter=b('delimiter').value;if(file&&file.size>8000000)throw Error('Файл завеликий');const text=file?await file.text():b('text').value;if(api.history().project.id!==projectId||api.history().project.revision!==revision||api.sheet().id!==sheetId)throw Error('Проєкт змінився');importBatch(text,format,delimiter==='tab'?'\t':delimiter);b('file').value='';});
  b('meta').onclick=run(()=>{const es=api.selection().filter(e=>e.kind==='geo'&&e.geoMeta);result.textContent=es.map(e=>(e.label??'')+'\n'+JSON.stringify(e.geoMeta,null,2)).join('\n\n')||'Немає імпортованих метаданих';});
  function sync(){
    const sheet=api.sheet();panel.hidden=sheet.module!=='GEO';
    if(panel.hidden)return;
    const online=!!api.currentOsm(),local=!!sheet.basemap?.visible;
    const overview=!online&&!local&&sheet.geoOverview!==false;
    $('map-state').textContent=online?'OpenStreetMap · тимчасова ділянка':local?'Власна PNG-підкладка':overview?'Оглядова карта · працює офлайн':'Координатна сітка';
    $('overview').setAttribute('aria-pressed',String(overview));
    $('grid').setAttribute('aria-pressed',String(!overview&&!online&&!local));
    o('hide').hidden=!online;
    for(const id of ['update','toggle','remove'])f(id).disabled=!sheet.basemap;
  }
  sync.pinAt=point=>add([{label:$('name').value.trim()||'Позначка',geometry:{type:'Point',coordinates:point}}],false);
  return sync;
}
