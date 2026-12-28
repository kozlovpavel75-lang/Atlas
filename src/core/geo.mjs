import {validateGeoMeta} from './geo-meta.mjs';
import {parseUTM} from './utm.mjs';
import {uuid} from './ids.mjs';
const R=6371008.8,D=Math.PI/180,L=85.05112878,S=10000;
export const GEO_WORLD=1800000;
export const GEO_MAX_ZOOM=256*2**19/(GEO_WORLD*2);
const fail=m=>{throw Error(m);};
export function coordinate(lon,lat){if(!Number.isFinite(lon)||!Number.isFinite(lat)||Math.abs(lon)>180||Math.abs(lat)>90)fail('Invalid WGS84 coordinate');return [lon,lat];}
function angle(raw,axis){const s=raw.trim().toUpperCase().replace(/[′’]/g,"'").replace(/[″”]/g,'"');const limit=axis==='lat'?90:180;let v;
  const compact=s.match(axis==='lat'?/^(\d{2})(\d{2})(\d{2})([NS])$/:/^(\d{3})(\d{2})(\d{2})([EW])$/);
  const dms=s.match(/^(\d{1,3})\s*°\s*(\d{1,2})\s*'\s*(\d{1,2}(?:\.\d+)?)\s*"?\s*([NSEW])$/);
  const m=compact??dms;if(m){const [,d,min,sec,h]=m;if(!(axis==='lat'?/[NS]/:/[EW]/).test(h)||+min>=60||+sec>=60)fail('Invalid DMS');v=(+d+ +min/60+ +sec/3600)*(/[SW]/.test(h)?-1:1);}
  else{const hemisphere=s.match(/^(\d+(?:\.\d+)?)\s*([NSEW])$/);if(hemisphere){if(!(axis==='lat'?/[NS]/:/[EW]/).test(hemisphere[2]))fail('Invalid hemisphere');v=Number(hemisphere[1])*(/[SW]/.test(hemisphere[2])?-1:1);}else{if(!/^[+-]?\d+(?:\.\d+)?$/.test(s))fail('Expected decimal degrees or DMS');v=Number(s);}}
  if(Math.abs(v)>limit)fail('Coordinate outside range');return v;}
// Text entry explicitly lat first; stored geometry is GeoJSON lon first.
export function parseCoordinate(input){if(typeof input!=='string'||input.length>200)fail('Invalid coordinate text');const s=input.trim().replace(/−/g,'-');if(/^UTM\s/i.test(s))return parseUTM(s);const halves=s.includes(';')?s.split(/\s*;\s*/).map(v=>v.replace(',','.')):s.split(/\s*,\s*/);if(halves.length===2)return coordinate(angle(halves[1],'lon'),angle(halves[0],'lat'));const m=s.match(/^(.+?[NS])\s+(.+?[EW])$/i);if(m)return coordinate(angle(m[2],'lon'),angle(m[1],'lat'));const dd=s.split(/\s+/);if(dd.length===2)return coordinate(angle(dd[1],'lon'),angle(dd[0],'lat'));fail('Expected latitude, longitude');}
export function projectGeo(p){const [lon,lat]=coordinate(p[0],p[1]);if(Math.abs(lat)>L)fail('Latitude outside Web Mercator');return {x:lon*S,y:-Math.log(Math.tan(Math.PI/4+lat*D/2))/D*S};}
export function inverseGeo({x,y}){if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>GEO_WORLD+1e-6||Math.abs(y)>GEO_WORLD+1e-5)fail('Outside Web Mercator map');return coordinate(Math.max(-180,Math.min(180,x/S)),Math.max(-L,Math.min(L,(2*Math.atan(Math.exp(-y/S*D))-Math.PI/2)/D)));}
export function clampGeoPoint({x,y}){return {x:Math.max(-GEO_WORLD,Math.min(GEO_WORLD,x)),y:Math.max(-GEO_WORLD,Math.min(GEO_WORLD,y))};}
export function geoCamera(view,width,height){
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)fail('Invalid viewport');
 const {center,zoom}=validateGeoView(view),g=projectGeo(center);
 return {zoom,x:width/2-g.x*zoom,y:height/2-g.y*zoom};
}
export function validateGeoView(v){
 if(!v||Object.keys(v).some(k=>!['center','zoom'].includes(k))||!Array.isArray(v.center)||v.center.length!==2||!Number.isFinite(v.zoom)||v.zoom<.00001||v.zoom>GEO_MAX_ZOOM)fail('Invalid saved map view');
 projectGeo(v.center);return v;
}
export function constrainGeoCamera(camera,w,h){
 const zoom=Math.min(GEO_MAX_ZOOM,Math.max(.00001,camera.zoom)),limit=GEO_WORLD*zoom;
 return {zoom,x:w>=2*limit?w/2:Math.max(w-limit,Math.min(limit,camera.x)),y:h>=2*limit?h/2:Math.max(h-limit,Math.min(limit,camera.y))};
}
export function geoViewFromCamera(camera,w,h){return validateGeoView({center:inverseGeo(clampGeoPoint({x:(w/2-camera.x)/camera.zoom,y:(h/2-camera.y)/camera.zoom})),zoom:camera.zoom});}
export function distanceMeters(a,b){coordinate(...a);coordinate(...b);const dlat=(b[1]-a[1])*D,dlon=(b[0]-a[0])*D,h=Math.sin(dlat/2)**2+Math.cos(a[1]*D)*Math.cos(b[1]*D)*Math.sin(dlon/2)**2;return 2*R*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))));}
export function bearing(a,b){coordinate(...a);coordinate(...b);if(distanceMeters(a,b)<1e-8)return null;const d=(b[0]-a[0])*D,u=a[1]*D,v=b[1]*D;return (Math.atan2(Math.sin(d)*Math.cos(v),Math.cos(u)*Math.sin(v)-Math.sin(u)*Math.cos(v)*Math.cos(d))/D+360)%360;}
function sequence(v,min,max=10000){if(!Array.isArray(v)||v.length<min||v.length>max)fail('Invalid coordinate sequence');for(let i=0;i<v.length;i++){if(!Array.isArray(v[i])||v[i].length!==2)fail('Only two-dimensional coordinates supported');projectGeo(v[i]);if(i&&Math.abs(v[i][0]-v[i-1][0])>180)fail('Antimeridian crossing not supported');}return v;}
export function validateGeo(g){if(!g||Object.keys(g).some(k=>!['type','coordinates'].includes(k)))fail('Invalid geographic geometry');if(g.type==='Point'){sequence([g.coordinates],1);}else if(g.type==='LineString'){sequence(g.coordinates,2);}else if(g.type==='Polygon'){if(!Array.isArray(g.coordinates)||g.coordinates.length!==1)fail('Only single-ring polygons supported');const r=sequence(g.coordinates[0],4);if(r[0][0]!==r.at(-1)[0]||r[0][1]!==r.at(-1)[1])fail('Polygon must be closed');}else fail('Unsupported geometry');return g;}
export function geoMeasure(g){validateGeo(g);if(g.type==='Point')return {};const p=g.type==='Polygon'?g.coordinates[0]:g.coordinates;let length=0,area=0;for(let i=1;i<p.length;i++){length+=distanceMeters(p[i-1],p[i]);area+=(p[i][0]-p[i-1][0])*D*(2+Math.sin(p[i-1][1]*D)+Math.sin(p[i][1]*D));}return g.type==='Polygon'?{perimeterMeters:length,areaSquareMeters:Math.abs(area)*R*R/2}:{lengthMeters:length};}
export function circleZone(center,radius){coordinate(...center);if(!Number.isFinite(radius)||radius<=0||radius>1000000)fail('Invalid radius');const a=center[1]*D,l=center[0]*D,r=radius/R,ring=[];for(let i=0;i<72;i++){const t=i*Math.PI/36,p=Math.asin(Math.sin(a)*Math.cos(r)+Math.cos(a)*Math.sin(r)*Math.cos(t)),q=l+Math.atan2(Math.sin(t)*Math.sin(r)*Math.cos(a),Math.cos(r)-Math.sin(a)*Math.sin(p));ring.push([((q/D+540)%360)-180,p/D]);}ring.push([...ring[0]]);return validateGeo({type:'Polygon',coordinates:[ring]});}
function geoSheet(h,revision,sheetId){if(h.project.revision!==revision)fail('Stale revision');const s=h.project.sheets.find(s=>s.id===sheetId);if(s?.module!=='GEO')fail('GEO sheet required');return s;}
export function addGeo(h,{revision,sheetId,layerId,features}){const s=geoSheet(h,revision,sheetId),l=s.layers.find(l=>l.id===layerId);if(!l?.visible||l.locked||l.opacity===0)fail('Layer is not editable');if(!Array.isArray(features)||!features.length||features.length>1000)fail('Import limited to 1000 features');let vertices=0;const ops=features.map(f=>{const geometry=structuredClone(validateGeo(f.geometry));vertices+=geometry.type==='Point'?1:geometry.type==='Polygon'?geometry.coordinates[0].length:geometry.coordinates.length;if(vertices>50000)fail('Import vertex limit');if(typeof f.label!=='string'||f.label.length>500)fail('Invalid label');if(f.entityId!==undefined&&!h.project.entities.some(e=>e.id===f.entityId))fail('Unknown entity');return {action:'insert',collection:'elements',sheetId:s.id,record:{id:uuid(),kind:'geo',layerId,label:f.label,geometry,resourceIds:[],...(f.geoDraw?{geoDraw:structuredClone(validateGeoDrawing(f.geoDraw,geometry))}:{}),...(f.geoMeta?{geoMeta:structuredClone(validateGeoMeta(f.geoMeta))}:{}),...(f.entityId?{fact:{kind:'entity',id:f.entityId}}:{}),style:f.style?structuredClone(validateGeoStyle(f.style)):{fill:'#5fa8b5',stroke:'#24566c',opacity:1}}};});h.commit('GEO import',ops);return ops.map(o=>o.record.id);}
export function parseGeoJSON(text){if(typeof text!=='string'||text.length>8000000)fail('Invalid GeoJSON size');const o=JSON.parse(text);if(o?.type!=='FeatureCollection'||o.crs!==undefined||!Array.isArray(o.features)||o.features.length>1000)fail('Expected WGS84 FeatureCollection');return o.features.map(f=>{if(f?.type!=='Feature'||f.crs!==undefined)fail('Invalid GeoJSON feature');const p=f.properties??{};return {label:String(p.name??p.label??'Об’єкт').slice(0,500),geometry:validateGeo(f.geometry),...(p.atlasGeoMeta!==undefined?{geoMeta:validateGeoMeta(p.atlasGeoMeta)}:{})};});}
export function exportGeoJSON(project,sheet){const names=new Map(project.entities.map(f=>[f.id,f.label])),visible=new Set(sheet.layers.filter(l=>l.visible&&l.opacity>0).map(l=>l.id));return {type:'FeatureCollection',features:sheet.elements.filter(e=>e.kind==='geo'&&visible.has(e.layerId)&&e.style?.opacity!==0).map(e=>({type:'Feature',geometry:structuredClone(validateGeo(e.geometry)),properties:{name:e.labelOverride??(e.fact?.kind==='entity'?(names.get(e.fact.id)??e.label):e.label)??'',...(e.geoMeta?{atlasGeoMeta:structuredClone(e.geoMeta)}:{}),...(e.geoDraw?{atlasDraw:structuredClone(e.geoDraw)}:{}),...(e.style&&/^#[0-9a-f]{6}$/i.test(e.style.fill??'')&&/^#[0-9a-f]{6}$/i.test(e.style.stroke??'')&&Number.isFinite(e.style.opacity)&&e.style.opacity>=0&&e.style.opacity<=1?{atlasStyle:{fill:e.style.fill,stroke:e.style.stroke,opacity:e.style.opacity}}:{})}}))};}
export function nearby(project,sheet,center,radius){coordinate(...center);if(!Number.isFinite(radius)||radius<0)fail('Invalid radius');return exportGeoJSON(project,sheet).features.filter(f=>f.geometry.type==='Point').map(f=>({label:f.properties.name,distance:distanceMeters(center,f.geometry.coordinates)})).filter(f=>f.distance<=radius).sort((a,b)=>a.distance-b.distance);}

export const GEO_DRAW_NAMES=Object.freeze({pin:'Позначка',line:'Лінія',arrow:'Стрілка',polygon:'Полігон',rectangle:'Прямокутник',circle:'Коло / радіус',freehand:'Олівець',text:'Напис'});
export const GEO_MARKERS=Object.freeze({dot:'Точка',pin:'Позначка',building:'Будівля',warehouse:'Склад',person:'Особа',truck:'Транспорт',document:'Документ',warning:'Попередження',hub:'Вузол',flag:'Прапорець'});
export function validateGeoDrawing(d,geometry){
 if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).some(k=>!['mode','width','fillOpacity','dash','marker','captionOffset','captionDetail'].includes(k))||!Object.hasOwn(GEO_DRAW_NAMES,d.mode)||!Number.isFinite(d.width)||d.width<1||d.width>12||!Number.isFinite(d.fillOpacity)||d.fillOpacity<0||d.fillOpacity>1||!['solid','dash','dot'].includes(d.dash))fail('Invalid GEO drawing');
 const expected=['pin','text'].includes(d.mode)?'Point':['line','arrow','freehand'].includes(d.mode)?'LineString':'Polygon';if(geometry.type!==expected)fail('GEO drawing type mismatch');if(d.marker!==undefined&&(d.mode!=='pin'||!Object.hasOwn(GEO_MARKERS,d.marker)))fail('Invalid map marker');if(d.captionOffset!==undefined&&(!Array.isArray(d.captionOffset)||d.captionOffset.length!==2||d.captionOffset.some(v=>!Number.isFinite(v)||Math.abs(v)>600)))fail('Invalid map caption offset');if(d.captionDetail!==undefined&&(typeof d.captionDetail!=='string'||d.captionDetail.length>100))fail('Invalid caption text');return d;
}
export function validateGeoStyle(style){if(!style||Object.keys(style).some(k=>!['fill','stroke','opacity'].includes(k))||!['fill','stroke'].every(k=>/^#[0-9a-f]{6}$/i.test(style[k]))||!Number.isFinite(style.opacity)||style.opacity<0||style.opacity>1)fail('Invalid GEO style');return style;}
// Validate interactive rings without changing the accepted legacy import format.
function validateDrawnRing(ring){
 const points=ring.slice(0,-1).map(p=>{const q=projectGeo(p);return [q.x,q.y];});
 if(points.length<3||new Set(points.map(p=>p.join(','))).size!==points.length)fail('Вершини полігона збігаються');
 const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 const on=(a,b,c)=>Math.abs(cross(a,b,c))<1e-10&&c[0]>=Math.min(a[0],b[0])&&c[0]<=Math.max(a[0],b[0])&&c[1]>=Math.min(a[1],b[1])&&c[1]<=Math.max(a[1],b[1]);
 let area=0;
 for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];area+=cross(points[0],a,b);
  for(let j=i+2;j<points.length;j++){if(i===0&&j===points.length-1)continue;const c=points[j],d=points[(j+1)%points.length];if((cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0)||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b))fail('Контур полігона перетинає сам себе');}
 }
 if(Math.abs(area)<1e-12)fail('Полігон має нульову площу');
}
export function geoDrawing(mode,worldPoints){
 if(!Object.hasOwn(GEO_DRAW_NAMES,mode)||!Array.isArray(worldPoints)||worldPoints.length>1000||!worldPoints.length)fail('Invalid drawing');
 const unique=worldPoints.filter((p,i)=>i===0||p.x!==worldPoints[i-1].x||p.y!==worldPoints[i-1].y),p=unique.map(inverseGeo);
 if(['pin','text'].includes(mode))return validateGeo({type:'Point',coordinates:p[0]});
 if(mode==='circle'){if(p.length!==2)fail('Вкажіть центр і край кола');return circleZone(p[0],distanceMeters(p[0],p[1]));}
 if(mode==='rectangle'){if(p.length!==2)fail('Вкажіть два кути');const [a,b]=p;if(a[0]===b[0]||a[1]===b[1])fail('Занадто малий прямокутник');return validateGeo({type:'Polygon',coordinates:[[a,[b[0],a[1]],b,[a[0],b[1]],a]]});}
 if(mode==='polygon'){if(p.length<3)fail('Потрібно щонайменше три вершини');if(p[0][0]!==p.at(-1)[0]||p[0][1]!==p.at(-1)[1])p.push([...p[0]]);validateDrawnRing(p);return validateGeo({type:'Polygon',coordinates:[p]});}
 if(p.length<2||p.every(q=>q[0]===p[0][0]&&q[1]===p[0][1]))fail('Точки збігаються');return validateGeo({type:'LineString',coordinates:p});
}
export function geoCircleSpec(g){
 if(g.type!=='Polygon'||g.coordinates[0].length!==73)return null;
 const ring=g.coordinates[0].slice(0,-1);let x=0,y=0,z=0;
 for(const [lon,lat] of ring){x+=Math.cos(lat*D)*Math.cos(lon*D);y+=Math.cos(lat*D)*Math.sin(lon*D);z+=Math.sin(lat*D);}
 const center=[Math.atan2(y,x)/D,Math.atan2(z,Math.hypot(x,y))/D],radius=distanceMeters(center,ring[0]);
 return {center,radius};
}
export function translateGeo(g,dx,dy,mode){
 validateGeo(g);const move=p=>{const a=projectGeo(p);return inverseGeo({x:a.x+dx,y:a.y+dy});};
 const circle=mode==='circle'?geoCircleSpec(g):null;if(circle)return circleZone(move(circle.center),circle.radius);
 return validateGeo({type:g.type,coordinates:g.type==='Point'?move(g.coordinates):g.type==='Polygon'?[g.coordinates[0].map(move)]:g.coordinates.map(move)});
}
export function geoVertex(g,index,p,mode){
 validateGeo(g);const c=inverseGeo(p);if(g.type==='Point'){if(index!==0)fail('Invalid vertex');return validateGeo({type:'Point',coordinates:c});}
 const points=structuredClone(g.type==='Polygon'?g.coordinates[0]:g.coordinates),closed=g.type==='Polygon';if(!Number.isInteger(index)||index<0||index>=points.length-Number(closed))fail('Invalid vertex');
 if(closed&&mode==='rectangle'&&points.length===5){
  const opposite=points[(index+2)%4],ring=geoDrawing('rectangle',[projectGeo(c),projectGeo(opposite)]).coordinates[0].slice(0,4);const rotated=Array.from({length:4},(_,i)=>ring[(i-index+4)%4]);return validateGeo({type:'Polygon',coordinates:[[...rotated,rotated[0]]]});
 }
 if(closed&&mode==='circle'){const spec=geoCircleSpec(g);if(spec)return circleZone(spec.center,distanceMeters(spec.center,c));}
 points[index]=c;if(closed&&index===0)points[points.length-1]=[...c];if(closed&&points.length<=1001)validateDrawnRing(points);if(!closed&&points.some((q,i)=>i&&q[0]===points[i-1][0]&&q[1]===points[i-1][1]))fail('Точки збігаються');
 return validateGeo({type:g.type,coordinates:closed?[points]:points});
}
export function updateGeo(h,{revision,sheetId,id,geometry,label,style,geoDraw}){
 const s=geoSheet(h,revision,sheetId),e=s.elements.find(e=>e.id===id),l=s.layers.find(l=>l.id===e?.layerId);
 if(e?.kind!=='geo'||!l?.visible||l.locked||!l.opacity)fail('Об’єкт або шар заблоковано');
 const next={...e};if(geometry!==undefined)next.geometry=validateGeo(geometry);
 if(label!==undefined){if(typeof label!=='string'||label.length>500)fail('Invalid label');next.label=label;delete next.labelOverride;}
 if(style!==undefined)next.style=validateGeoStyle(style);
 if(geoDraw!==undefined)next.geoDraw=validateGeoDrawing(geoDraw,next.geometry);
 const ops=[];if(label!==undefined&&e.fact?.kind==='entity'){const f=h.project.entities.find(f=>f.id===e.fact.id);ops.push({action:'replace',collection:'entities',id:f.id,record:{...f,label}});}
 ops.push({action:'replace',collection:'elements',sheetId,id,record:next});return h.commit('Edit GEO drawing',ops);
}


export function sectorZone(center,radius,azimuth,span){
 projectGeo(center);
 if(!Number.isFinite(radius)||radius<=0||radius>1e6||!Number.isFinite(azimuth)||azimuth<0||azimuth>360||!Number.isFinite(span)||span<=0||span>360)fail('Перевірте радіус, азимут і кут сектора');
 if(span===360)return circleZone(center,radius);
 const a=center[1]*D,l=center[0]*D,r=radius/R,steps=Math.ceil(span/2),ring=[[...center]];
 for(let i=0;i<=steps;i++){
  const t=(azimuth-span/2+span*i/steps)*D;
  const p=Math.asin(Math.sin(a)*Math.cos(r)+Math.cos(a)*Math.sin(r)*Math.cos(t));
  const q=l+Math.atan2(Math.sin(t)*Math.sin(r)*Math.cos(a),Math.cos(r)-Math.sin(a)*Math.sin(p));
  ring.push([((q/D+540)%360)-180,p/D]);
 }
 ring.push([...center]);return validateGeo({type:'Polygon',coordinates:[ring]});
}

// An undirected network of explicit vertices only. A geometric intersection
// without a common vertex might be a bridge, so it is never auto-connected.
export function routeByLines(lines,start,end,tolerance=100){
 projectGeo(start);projectGeo(end);
 if(!Number.isFinite(tolerance)||tolerance<0||tolerance>10000)fail('Перевірте допустиму відстань');
 const nodes=new Map();let total=0;
 for(const g of lines){
  if(g.type!=='LineString')continue;
  const points=validateGeo(g).coordinates;
  if((total+=points.length)>100000)fail('Оберіть мережу до 100 000 вершин');
  let previous;
  for(const p of points){
   const key=p.join(',');
   if(!nodes.has(key))nodes.set(key,{p,edges:[],distance:Infinity});
   const node=nodes.get(key);
   if(previous&&node!==previous){
    const d=distanceMeters(previous.p,node.p);previous.edges.push([node,d]);node.edges.push([previous,d]);
   }
   previous=node;
  }
 }
 function nearest(p){
  let found,meters=Infinity;
  for(const n of nodes.values()){const d=distanceMeters(p,n.p);if(d<meters){found=n;meters=d;}}
  if(!found||meters>tolerance)fail('Немає вершини мережі в межах допуску');
  return [found,meters];
 }
 const [a,first]=nearest(start),[b,last]=nearest(end);
 if(a===b)fail('Початок і кінець збігаються');
 const heap=[];
 function push(n){
  let i=heap.length;
  while(i>0){const parent=(i-1)>>1;if(heap[parent].d<=n.distance)break;heap[i]=heap[parent];i=parent;}
  heap[i]={n,d:n.distance};
 }
 function pop(){
  const item=heap[0],tail=heap.pop();
  if(heap.length){
   let i=0;
   while(i*2+1<heap.length){
    let j=i*2+1;if(j+1<heap.length&&heap[j+1].d<heap[j].d)j++;
    if(heap[j].d>=tail.d)break;
    heap[i]=heap[j];i=j;
   }
   heap[i]=tail;
  }
  return item;
 }
 a.distance=0;push(a);
 while(heap.length){
  const {n,d}=pop();if(d!==n.distance)continue;if(n===b)break;
  for(const [next,cost] of n.edges)if(d+cost<next.distance){
   next.distance=d+cost;next.previous=n;push(next);
  }
 }
 if(!Number.isFinite(b.distance))fail('Точки належать різним частинам мережі');
 const coordinates=[];
 for(let n=b;n;n=n.previous)coordinates.push([...n.p]);
 return {geometry:validateGeo({type:'LineString',coordinates:coordinates.reverse()}),meters:b.distance,offsets:[first,last]};
}

export function visibleKml(project,sheet){
 const xml=s=>String(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 const rows=exportGeoJSON(project,sheet).features.map(({geometry:g,properties})=>{
  const points=g.type==='Point'?[g.coordinates]:g.type==='Polygon'?g.coordinates[0]:g.coordinates;
  const coords='<coordinates>'+points.map(p=>p.join(',')).join(' ')+'</coordinates>';
  const content=g.type==='Polygon'?'<outerBoundaryIs><LinearRing>'+coords+'</LinearRing></outerBoundaryIs>':coords;
  return '<Placemark><name>'+xml(properties.name)+'</name><'+g.type+'>'+content+'</'+g.type+'></Placemark>';
 });
 return '<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>'+rows.join('')+'</Document></kml>';
}
