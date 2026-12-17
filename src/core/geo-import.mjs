import {parseCoordinate,validateGeo,validateGeoDrawing,validateGeoStyle} from './geo.mjs';
import {validateGeoMeta} from './geo-meta.mjs';
const OSM='© OpenStreetMap contributors · openstreetmap.org/copyright';
const bounded=t=>{if(typeof t!=='string'||t.length>8000000)throw Error('Import exceeds size limit');return t.replace(/^\uFEFF/,'');};
const decimal=v=>{if(typeof v==='number'&&Number.isFinite(v))return v;if(typeof v!=='string'||!/^[-+]?\d+(?:\.\d+)?$/.test(v.trim()))throw Error('Expected decimal number');return Number(v);};
const label=v=>typeof v==='string'&&v.trim()?v.slice(0,500):'Об’єкт';
function feature(provider,name,geometry,reference='',properties={}){
  const fields=Object.entries(properties).map(([key,value])=>({key,value}));
  return {label:label(name),geometry:validateGeo(geometry),geoMeta:validateGeoMeta({provider,attribution:['Nominatim','Overpass','OSRM','OHsome'].includes(provider)?OSM:'',reference:String(reference),fields})};
}
// RFC4180-style quoted fields, explicit delimiter, no guessed axes.
export function parseTable(text,delimiter=',',{withLines=false}={}){
  if(![',',';','\t'].includes(delimiter))throw Error('Invalid delimiter');const s=bounded(text),rows=[];let row=[],cell='',quoted=false,closed=false,line=1,firstLine=1;
  const push=()=>{row.push(cell);if(row.length>100)throw Error('Too many columns');cell='';closed=false;};
  const end=()=>{push();if(row.some(v=>v!=='')){rows.push(withLines?{fields:row,line:firstLine}:row);if(rows.length>1001)throw Error('Too many rows');}row=[];};
  for(let i=0;i<s.length;i++){const c=s[i];if(quoted){if(c==='"'){if(s[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else{cell+=c;if(c==='\n'||c==='\r'&&s[i+1]!=='\n')line++;}}
    else if(c===delimiter)push();else if(c==='\r'||c==='\n'){if(c==='\r'&&s[i+1]==='\n')i++;end();firstLine=++line;}else if(c==='"'&&!cell&&!closed)quoted=true;else if(c==='"'||closed)throw Error('Invalid quoted field at line '+line);else cell+=c;
    if(cell.length>10000)throw Error('Field exceeds size limit');}
  if(quoted)throw Error('Unclosed quoted field');if(row.length||cell||closed)end();return rows;
}
export function importCoordinateTable(text,delimiter=','){
  const [head,...rows]=parseTable(text,delimiter,{withLines:true});if(!head)throw Error('Missing header');const keys=head.fields.map(v=>v.trim().toLowerCase());if(keys.some(k=>!k)||new Set(keys).size!==keys.length)throw Error('Duplicate or empty header');
  const lat=keys.indexOf('lat'),lon=keys.indexOf('lon'),coord=keys.indexOf('coordinate'),name=keys.indexOf('name');if(coord<0&&(lat<0||lon<0)||coord>=0&&(lat>=0||lon>=0))throw Error('Use lat,lon or coordinate columns, not both');
  const tableDecimal=value=>decimal(value.trim().replace(',','.'));
  return rows.map(({fields:r,line},i)=>{try{if(r.length!==keys.length)throw Error('Column count mismatch');const c=coord>=0?parseCoordinate(r[coord]):[tableDecimal(r[lon]),tableDecimal(r[lat])];const props=Object.fromEntries(keys.flatMap((k,j)=>[lat,lon,coord,name].includes(j)?[]:[[k,r[j]]]));return feature('CSV',r[name]||'Точка '+(i+1),{type:'Point',coordinates:c},'row '+line,props);}catch(e){throw Error('Row '+line+': '+e.message);}});
}
export function importGeoResponse(text,format,{delimiter=','}={}){
  const s=bounded(text),warnings=[];let features=[];
  if(format==='CSV')features=importCoordinateTable(s,delimiter);
  else if(format==='TXT'){const rows=s.split(/\r?\n/).filter(v=>v.trim());if(rows.length>1000)throw Error('Too many rows');features=rows.map((v,i)=>feature('TXT','Точка '+(i+1),{type:'Point',coordinates:parseCoordinate(v)},'row '+(i+1)));}
  else{
    const o=JSON.parse(s);
    const add=(fn,i)=>{try{features.push(fn());}catch(e){warnings.push('Record '+(i+1)+': '+e.message);}};
    if(format==='Nominatim'){
      if(!Array.isArray(o)||o.length>1000)throw Error('Expected Nominatim JSON search array');
      warnings.push('Nominatim points are returned centroids, not verified positions or boundaries.');
      o.forEach((v,i)=>add(()=>{const ref=['node','way','relation'].includes(v.osm_type)&&/^\d+$/.test(String(v.osm_id))?v.osm_type+'/'+v.osm_id:'';return feature(format,v.display_name,{type:'Point',coordinates:[decimal(v.lon),decimal(v.lat)]},ref,Object.fromEntries(['class','category','type','importance'].filter(k=>v[k]!==undefined).map(k=>[k,v[k]])));},i));
    }else if(format==='Overpass'){
      if(!Array.isArray(o?.elements)||o.elements.length>1000)throw Error('Expected Overpass JSON elements');if(o.remark)warnings.push('Provider returned a remark: response may be incomplete.');
      o.elements.forEach((v,i)=>add(()=>{if(!['node','way'].includes(v.type)||!/^\d+$/.test(String(v.id)))throw Error('Only nodes and ways with explicit geometry supported');const ref=v.type+'/'+v.id,tags=v.tags??{};const props=Object.fromEntries(Object.entries(tags).map(([k,val])=>['tag:'+k,val]));if(v.timestamp!==undefined)props.recordTimestamp=v.timestamp;let geometry;if(v.type==='node')geometry={type:'Point',coordinates:[decimal(v.lon),decimal(v.lat)]};else{if(!Array.isArray(v.geometry))throw Error('Missing way geometry');geometry={type:'LineString',coordinates:v.geometry.map(p=>[decimal(p.lon),decimal(p.lat)])};}return feature(format,tags.name??ref,geometry,ref,props);},i));
      warnings.push('Ways are lines, not inferred areas; relations and incomplete geometries are skipped.');
    }else if(format==='OSRM'){
      if(o?.code!=='Ok'||!Array.isArray(o.routes)||o.routes.length>10)throw Error('Expected successful OSRM route response');
      o.routes.forEach((v,i)=>add(()=>{if(v.geometry?.type!=='LineString'||!Number.isFinite(v.distance)||v.distance<0||!Number.isFinite(v.duration)||v.duration<0)throw Error('Expected GeoJSON route geometry, distance and duration');return feature(format,'Маршрут OSRM '+(i+1),v.geometry,'route '+(i+1),{estimatedDistanceMeters:v.distance,estimatedDurationSeconds:v.duration});},i));warnings.push('Calculated routes are estimates, not evidence of actual movement.');
    }else if(format==='OHsome'||format==='GeoJSON'){
      if(o?.type!=='FeatureCollection'||o.crs!==undefined||!Array.isArray(o.features)||o.features.length>1000)throw Error('Expected WGS84 GeoJSON FeatureCollection');
      o.features.forEach((v,i)=>add(()=>{if(v?.type!=='Feature'||v.crs!==undefined)throw Error('Invalid feature');const p=v.properties??{};if(format==='GeoJSON'&&(p.atlasGeoMeta!==undefined||p.atlasStyle!==undefined||p.atlasDraw!==undefined)){const geometry=validateGeo(v.geometry);return {label:label(p.name??p.label),geometry,...(p.atlasGeoMeta===undefined?{}:{geoMeta:validateGeoMeta(p.atlasGeoMeta)}),...(p.atlasStyle===undefined?{}:{style:validateGeoStyle(p.atlasStyle)}),...(p.atlasDraw===undefined?{}:{geoDraw:validateGeoDrawing(p.atlasDraw,geometry)})};}const scalar=Object.fromEntries(Object.entries(p).filter(([,x])=>x===null||['string','number','boolean'].includes(typeof x)));if(Object.keys(scalar).length!==Object.keys(p).length)warnings.push('Record '+(i+1)+': non-scalar properties omitted');return feature(format,p.name??p.label,v.geometry,p['@osmId']??v.id??'',scalar);},i));
      if(format==='OHsome')warnings.push('OSM edit timestamps and tag history do not establish ownership or real-world changes. Only GeoJSON extracts are supported.');
    }else throw Error('Unsupported import format');
  }
  if(features.length>1000)throw Error('Too many features');return {features,warnings};
}

