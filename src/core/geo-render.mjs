import {boundedText,fontMeasure} from './text-fit.mjs';
import {land,rivers} from './geo-land.mjs';
import {OSM_ATTRIBUTION} from './osm.mjs';
import {pngForExport} from './media.mjs';
import {basemapBox} from './geo-basemap.mjs';
import {projectGeo,validateGeo,inverseGeo,geoMeasure,clampGeoPoint} from './geo.mjs';
import {backgroundPaint} from './appearance.mjs';
import {geoLabelAnchors,geoLabelLayout} from './geo-labels.mjs';
const esc=s=>String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'�').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const col=(v,f)=>/^#[0-9a-f]{6}$/i.test(v??'')?v:f;
const OVERVIEW_ATTRIBUTION='Оглядова карта · Natural Earth';
const REGION_LABELS=[
  ['Київ',30.52,50.45],['Львів',24.03,49.84],['Одеса',30.73,46.48],['Харків',36.23,49.99],
  ['Дніпро',35.05,48.46],['Запоріжжя',35.14,47.84],['Донецьк',37.80,48.00],['Сімферополь',34.10,44.95],
  ['Варшава',21.01,52.23],['Бухарест',26.10,44.43],
].map(([label,lon,lat])=>({label,...projectGeo([lon,lat])}));
const pointInView = ({x,y},v) => x >= v.x && x <= v.x+v.w && y >= v.y && y <= v.y+v.h;
const markerBox = ({x,y},radius) => ({x:x-radius,y:y-radius,w:2*radius,h:2*radius});
const hasOsmSource = feature => ['Nominatim','Overpass','OSRM','OHsome'].includes(feature.e.geoMeta?.provider);

function overviewMap(v,unit,cities) {
  const left=v.x/40,top=v.y/40,right=(v.x+v.w)/40,bottom=(v.y+v.h)/40;
  const paint=items=>items.filter(([x,y,r,b])=>r>=left&&x<=right&&b>=top&&y<=bottom)
    .map(([, , , , d])=>'<path d="'+d+'"/>').join('');
  const water=v.w<1400000?paint(rivers):'';
  const dots=cities.map(({x,y})=>`<circle cx="${x}" cy="${y}" r="${2.7*unit}" fill="#496371"/>`).join('');
  return `<g aria-label="${OVERVIEW_ATTRIBUTION}" pointer-events="none"><rect x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="#cadfe7"/><g transform="scale(40)" fill="#f2eee2" stroke="#a6b9b5" stroke-width="${unit/40}" fill-rule="evenodd">${paint(land)}</g><g transform="scale(40)" fill="none" stroke="#99bac7" stroke-width="${unit/40}">${water}</g>${dots}</g>`;
}

function coordinateGrid(v,unit) {
  const parts=[];
  const step=Math.max(.000001,10**Math.ceil(Math.log10(Math.max(v.w,v.h)/10000/8)));
  for(let lon=Math.max(-180,Math.ceil(v.x/10000/step)*step),i=0;i<100&&lon<=180&&lon*10000<=v.x+v.w;lon+=step,i++){
    const x=lon*10000;
    parts.push(`<path d="M ${x} ${v.y} V ${v.y+v.h}" stroke="#bccbd3" stroke-width="${unit}"/><text x="${x+3*unit}" y="${v.y+16*unit}" font-size="${11*unit}" fill="#617788">${Number(lon.toFixed(6))}°</text>`);
  }
  for(let lat=Math.max(-85,Math.ceil(inverseGeo(clampGeoPoint({x:0,y:v.y+v.h})).at(1)/step)*step),i=0;i<100&&lat<=85;lat+=step,i++){
    const y=projectGeo([0,lat]).y;
    if(y<v.y||y>v.y+v.h)continue;
    parts.push(`<path d="M ${v.x} ${y} H ${v.x+v.w}" stroke="#bccbd3" stroke-width="${unit}"/><text x="${v.x+5*unit}" y="${y-3*unit}" font-size="${11*unit}" fill="#617788">${Number(lat.toFixed(6))}°</text>`);
  }
  return parts.join('');
}

function visibleFeatures(sheet,warnings) {
  const layers=new Map(sheet.layers.map((l,i)=>[l.id,{...l,index:i}]));
  const features=[];
  for(const e of sheet.elements){
    const layer=layers.get(e.layerId);
    if(!layer?.visible||layer.opacity<=0||e.style?.opacity===0)continue;
    if(e.kind!=='geo'){warnings.push('Unsupported GEO element: '+e.id);continue;}
    try{
      const g=validateGeo(e.geometry);
      const points=(g.type==='Point'?[g.coordinates]:g.type==='Polygon'?g.coordinates[0]:g.coordinates).map(projectGeo);
      features.push({e,g,points,layer:layer.index,opacity:Math.max(0,Math.min(1,layer.opacity*(e.style?.opacity??1)))});
    }catch{warnings.push('Unsupported GEO geometry: '+e.id);}
  }
  return features.sort((a,b)=>a.layer-b.layer);
}

function mapBounds(features,raster) {
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  const include=({x,y})=>{minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);};
  for(const {points} of features)for(const point of points)include(point);
  if(raster){include(raster);include({x:raster.x+raster.w,y:raster.y+raster.h});}
  if(minX===Infinity){include(projectGeo([20,54]));include(projectGeo([43,43]));}
  const pad=Math.max(raster?20:250,Math.max(maxX-minX,maxY-minY)*.12);
  const a=clampGeoPoint({x:minX-pad,y:minY-pad}),b=clampGeoPoint({x:maxX+pad,y:maxY+pad});return {x:a.x,y:a.y,w:Math.max(40,b.x-a.x),h:Math.max(40,b.y-a.y)};
}

function thematicMarker(a,unit,fill,stroke,kind){const paths={building:'M-6 6V-7H6V6M-3 -4h1m4 0h1m-6 4h1m4 0h1M-1 6V3H1V6',warehouse:'M-8 -2L0 -8 8 -2V7H-8ZM-4 7V0H4V7M-4 3H4',person:'M0 -7a3 3 0 1 0 0 6a3 3 0 0 0 0 -6M-6 7V4a6 6 0 0 1 12 0v3',truck:'M-9 -5H2V4H-9ZM2 -2H6L9 1V4H2M-6 6a2 2 0 1 0 4 0m7 0a2 2 0 1 0 4 0',document:'M-5 -8H2L6 -4V8H-5ZM2 -8V-4H6M-2 0H3M-2 4H3',warning:'M0 -8L9 7H-9ZM0 -3V2M0 5h.01',hub:'M-8 7H8M-6 4V-1H-3V4M-1 4V-5H2V4M4 4V-8H7V4',flag:'M-5 8V-8M-5 -7H7L4 -3 7 1H-5'};return `<g transform="translate(${a.x} ${a.y}) scale(${unit})"><path d="M0 2L-10 -10A13 13 0 1 1 10 -10Z" fill="${fill}" stroke="#ffffff" stroke-width="2"/><circle cy="-15" r="10" fill="${stroke}"/>${kind==='pin'?'<circle cy="-15" r="4" fill="#fff"/>':`<path d="${paths[kind]??paths.hub}" transform="translate(0 -15) scale(.85)" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`}</g>`;}
function featureShape({e,g,points,opacity,name,active},unit,editor) {
  const stroke=col(e.style?.stroke,'#24566c'),fill=col(e.style?.fill,'#5fa8b5'),a=points[0],d=e.geoDraw;
  const polygon=g.type==='Polygon',tag=polygon?'polygon':'polyline',width=(d?.width??2)*unit;
  const dash=d?.dash==='dash'?` stroke-dasharray="${8*unit} ${5*unit}"`:d?.dash==='dot'?` stroke-dasharray="${unit} ${4*unit}"`:'';
  let shape=g.type==='Point'
    ? d?.mode==='text'?editor?`<circle cx="${a.x}" cy="${a.y}" r="${4*unit}" fill="transparent" stroke="${active?stroke:'none'}" stroke-width="${unit}"/>`:'':`<circle cx="${a.x}" cy="${a.y}" r="${8*unit}" fill="#ffffff" stroke="${stroke}" stroke-width="${unit}"/><circle cx="${a.x}" cy="${a.y}" r="${5.5*unit}" fill="${fill}" stroke="${stroke}" stroke-width="${unit}"/>`
    : `${g.type==='LineString'?`<polyline points="${points.map(q=>q.x+','+q.y).join(' ')}" fill="none" stroke="#ffffff" stroke-opacity=".9" stroke-width="${width+3*unit}" stroke-linecap="round" stroke-linejoin="round"/>`:''}<${tag} points="${points.map(q=>q.x+','+q.y).join(' ')}" fill="${polygon?fill:'none'}" fill-opacity="${d?.fillOpacity??.25}" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"${dash}/>`;
  if(g.type==='Point'&&d?.mode==='pin'&&d.marker&&d.marker!=='dot')shape=thematicMarker(a,unit,fill,stroke,d.marker);
  if(g.type==='LineString'&&editor)shape+=`<polyline points="${points.map(q=>q.x+','+q.y).join(' ')}" fill="none" stroke="transparent" stroke-width="${Math.max(12*unit,width)}" pointer-events="stroke"/>`;
  if(d?.mode==='arrow'&&points.length>1){const b=points.at(-1),prev=points.slice(0,-1).reverse().find(q=>q.x!==b.x||q.y!==b.y);if(prev){const angle=Math.atan2(b.y-prev.y,b.x-prev.x)*180/Math.PI;shape+=`<path d="M 0 0 L ${-15*unit} ${-6*unit} L ${-15*unit} ${6*unit} Z" fill="${stroke}" transform="translate(${b.x} ${b.y}) rotate(${angle})"/>`;}}
  const selected=active?`<circle cx="${a.x}" cy="${a.y}" r="${10*unit}" fill="none" stroke="#0d9b9f" stroke-width="${2*unit}" pointer-events="none"/>`:'';
  return `<g${editor?` data-element="${esc(e.id)}" data-kind="geo"`:''} opacity="${opacity}">${name?`<title>${esc(name)}</title>`:''}${shape}${selected}</g>`;
}
function vertexHandles(feature,unit,sheet){
 const {e,g,points}=feature,l=sheet.layers.find(l=>l.id===e.layerId);if(!feature.active||l?.locked||g.type==='Point'||e.geoDraw?.mode==='freehand')return '';
 const vertices=g.type==='Polygon'?points.slice(0,-1):points;if(vertices.length>100)return '';
 return vertices.map((p,i)=>({p,i})).filter(({i})=>e.geoDraw?.mode!=='circle'||i%18===0).map(({p,i})=>`<circle data-geo-vertex="${i}" data-element="${esc(e.id)}" cx="${p.x}" cy="${p.y}" r="${5*unit}" fill="#ffffff" stroke="#0d9b9f" stroke-width="${1.5*unit}"/>`).join('');
}

function mapLabel(label,unit,{color,weight,feature,editor=false}) {
  const local=editor?` data-geo-caption="${feature?'feature':'city'}"${feature?` data-element="${esc(feature.e.id)}"`:''}`:'';
  const state=feature?` opacity="${feature.opacity}"`:' pointer-events="none"';
  const title=feature&&label.text!==feature.name?`<title>${esc(feature.name)}</title>`:'';
  return `<text${local}${state} x="${label.x}" y="${label.y}" font-family="Segoe UI, Arial, sans-serif" font-size="${label.size*unit}" font-weight="${weight}" fill="${color}" stroke="#faf7ee" stroke-width="${3*unit}" stroke-linejoin="round" paint-order="stroke">${title}${esc(label.text)}</text>`;
}

export function renderGeo(project,sheet,{
  target='screen',selection=[],viewport,onlineRaster,boundsOnly=false,pixelsPerUnit,
  measure=text=>Array.from(text).length*9,geoLabelExclusions=[],exportVisible=false,
}={}) {
  const warnings=[],features=visibleFeatures(sheet,warnings),editor=target==='screen';
  const tiles=(editor||exportVisible)&&Array.isArray(onlineRaster)?onlineRaster.slice(0,48):[];
  const online=editor&&!Array.isArray(onlineRaster)&&onlineRaster,image=online||sheet.basemap;
  const raster=online?onlineBox(online):image?.visible&&image.opacity>0?basemapBox(image):null;
  const bounds=exportVisible&&viewport?viewport:mapBounds(features,raster);
  if(boundsOnly)return {bounds,warnings};
  const v=viewport??bounds;
  if(![v.x,v.y,v.w,v.h].every(Number.isFinite)||v.w<=0||v.h<=0)throw Error('Invalid geographic viewport');
  const longest=Math.max(v.w,v.h);
  const unit=editor&&Number.isFinite(pixelsPerUnit)&&pixelsPerUnit>0?Math.max(1/pixelsPerUnit,longest/4096):longest/900;
  const overview=!raster&&sheet.geoOverview!==false;
  const cities=overview&&!tiles.length&&v.w<=360000&&v.w>=25000?REGION_LABELS.filter(p=>pointInView(p,v)):[];
  const marks=new Set(editor?selection:[]);
  const entityNames=new Map(project.entities.map(entity=>[entity.id,entity.label]));
  for(const feature of features){
    const {e}=feature;
    feature.active=marks.has(e.id);
    const name=e.fact?.kind==='entity'?entityNames.get(e.fact.id)??e.label:e.label;
    feature.name=e.labelOverride??(typeof name==='string'?name:'');
  }
  const sourceNotice=features.some(hasOsmSource);
  const types={Point:0,LineString:1,Polygon:2};
  const layout=geoLabelLayout(v,unit,measure);
  const sources=[...(tiles.length||sourceNotice||online?[OSM_ATTRIBUTION]:[]),...(raster&&!online?[image.attribution]:overview?[OVERVIEW_ATTRIBUTION]:!tiles.length?['Координатна сітка']:[])];
  const footSize=v.w/unit<420?10:12,metric=fontMeasure(measure,footSize,400),maxFoot=Math.max(1,v.w/unit-24),footLines=[...new Set(sources)].flatMap(t=>boundedText(t,maxFoot,metric,8).lines);
  footLines.unshift('WGS 84 · Web Mercator');
  const footWidth=(24+Math.max(...footLines.map(metric)))*unit;
  const footStep=footSize+3,footHeight=(footLines.length*footStep+8)*unit;
  let footBottom=v.y+v.h;
  const overlays=editor?geoLabelExclusions:[];
  for(const box of overlays){
    if(box.x<v.x+footWidth&&box.x+box.w>v.x&&box.y<footBottom&&box.y+box.h>footBottom-footHeight&&box.y>v.y+footHeight){
      footBottom=box.y;
    }
  }
  layout.reserve({x:v.x,y:footBottom-footHeight,w:footWidth,h:footHeight});
  layout.reserve({x:v.x+v.w-44*unit,y:v.y,w:44*unit,h:64*unit});
  const scaleY=footBottom-footHeight-44*unit,lat=inverseGeo(clampGeoPoint({x:0,y:v.y+v.h/2}))[1],metersPerWorld=111195*Math.cos(lat*Math.PI/180)/10000,maxMeters=140*unit*metersPerWorld,pow=10**Math.floor(Math.log10(Math.max(.000001,maxMeters))),step=[5,2,1].find(n=>n*pow<=maxMeters)??.5,meters=step*pow,scaleW=meters/metersPerWorld;const scaleVisible=scaleY>v.y+80*unit&&v.w>220*unit&&Number.isFinite(scaleW);if(scaleVisible)layout.reserve({x:v.x+8*unit,y:scaleY,w:Math.max(150*unit,scaleW+18*unit),h:38*unit});
  for(const box of overlays)layout.reserve(box);
  for(const feature of features){
    if(feature.g.type==='Point')layout.reserve(markerBox(feature.points[0],(feature.e.geoDraw?.marker&&feature.e.geoDraw.marker!=='dot'?30:feature.active?12:8)*unit));
  }
  for(const city of cities)layout.reserve(markerBox(city,4*unit));

  // User objects have priority over reference cities. Selected objects go first.
  const captions=[];
  const ordered=[...features].reverse().sort((a,b)=>Number(b.active)-Number(a.active)||types[a.g.type]-types[b.g.type]);
  for(const feature of ordered){
    if(!feature.name)continue;
    if(feature.e.geoDraw?.mode==='text'){
      const a=feature.points[0];if(!pointInView(a,v))continue;
      const label={x:a.x,y:a.y,size:16,text:feature.name.slice(0,500)};
      layout.reserve({x:a.x,y:a.y-17*unit,w:Math.max(1,measure(label.text)*unit*16/14),h:20*unit});
      captions.push(mapLabel(label,unit,{color:col(feature.e.style?.stroke,'#162b38'),weight:600,feature,editor}));continue;
    }
    const anchors=geoLabelAnchors(feature.g.type,feature.points,v);
    const centered=feature.g.type!=='Point';
    const m=geoMeasure(feature.g),detail=feature.g.type==='LineString'?(m.lengthMeters<1000?m.lengthMeters.toLocaleString('uk-UA',{maximumFractionDigits:1})+' м':(m.lengthMeters/1000).toLocaleString('uk-UA',{maximumFractionDigits:2})+' км')+' · довжина лінії':feature.g.type==='Polygon'?(m.areaSquareMeters<1e6?m.areaSquareMeters.toLocaleString('uk-UA',{maximumFractionDigits:1})+' м²':(m.areaSquareMeters/1e6).toLocaleString('uk-UA',{maximumFractionDigits:2})+' км²')+' · площа':feature.e.geoDraw?.mode==='pin'?feature.g.coordinates[1].toFixed(4)+'° / '+feature.g.coordinates[0].toFixed(4)+'°':'';
    const custom=feature.e.geoDraw?.captionDetail,caption=custom??detail;const label=layout.place(feature.name,anchors,{size:14,gap:centered?20:feature.e.geoDraw?.marker&&feature.e.geoDraw.marker!=='dot'?34:14,centered,detail:caption,offset:feature.e.geoDraw?.captionOffset});
    if(label){if(!caption)captions.push(mapLabel(label,unit,{color:feature.active?'#0c5667':'#162b38',weight:600,feature,editor}));else{
      const b=label.box,a=label.anchor,c=col(feature.e.style?.stroke,'#24566c'),x=Math.max(b.x,Math.min(b.x+b.w,a.x)),y=Math.max(b.y,Math.min(b.y+b.h,a.y));
      captions.push(`<g${editor?' data-geo-caption="feature" data-element="'+esc(feature.e.id)+'"':''} opacity="${feature.opacity}"><title>${esc(feature.name)}</title><line x1="${a.x}" y1="${a.y}" x2="${x}" y2="${y}" stroke="${c}" stroke-width="${1.8*unit}"/><rect x="${b.x+unit}" y="${b.y+2*unit}" width="${b.w}" height="${b.h}" rx="${7*unit}" fill="#20384b" opacity=".13"/><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="${7*unit}" fill="#fffefa" stroke="${c}" stroke-width="${unit}"/><rect x="${b.x+unit}" y="${b.y+5*unit}" width="${3*unit}" height="${b.h-10*unit}" rx="${unit}" fill="${c}"/><text x="${label.x}" y="${label.y}" font-family="Segoe UI, Arial, sans-serif" font-size="${14*unit}" font-weight="700" fill="#172d3f">${esc(label.text)}</text><text x="${label.x}" y="${label.y+16*unit}" font-family="Segoe UI, Arial, sans-serif" font-size="${11*unit}" fill="#526879">${esc(label.detail??caption)}</text></g>`);
    }}
  }
  const cityCaptions=[];
  for(const city of cities){
    const label=layout.place(city.label,[city],{size:12,gap:5});
    if(label)cityCaptions.push(mapLabel(label,unit,{color:'#45585f',weight:400,editor}));
  }
  const bg=backgroundPaint('ageo',sheet.backgrounds,target),parts=[];
  if(overview)parts.push(overviewMap(v,unit,cities));
  else if(raster){const src=esc(target==='export'?pngForExport(image.data):image.data);parts.push(`<image x="${raster.x}" y="${raster.y}" width="${raster.w}" height="${raster.h}" preserveAspectRatio="none" href="${src}" xlink:href="${src}" opacity="${image.opacity}"/>`);}
  else parts.push(coordinateGrid(v,unit));
  if(tiles.length)parts.push('<g'+(editor?' data-osm-tiles="true"':'')+' pointer-events="none"'+(sheet.mapTone==='mono'?' filter="url(#atlas-map-tone)"':'')+'>'+tiles.map(t=>{const b=onlineBox(t),src=esc(target==='export'?pngForExport(t.data):t.data);return `<image x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" preserveAspectRatio="none" href="${src}" xlink:href="${src}"/>`;}).join('')+'</g>');
  for(const feature of features)parts.push(featureShape(feature,unit,editor));
  parts.push(cityCaptions.join(''),captions.reverse().join(''));
  if(editor)parts.push('<g data-editor="true">'+features.map(f=>vertexHandles(f,unit,sheet)).join('')+'</g>');
  parts.push(`<rect x="${v.x}" y="${footBottom-footHeight}" width="${Math.min(v.w,footWidth)}" height="${footHeight}" fill="#fffefa" fill-opacity=".88" pointer-events="none"/>`);
  for(const [index,text] of footLines.entries()){
    const y=footBottom-(8+footStep*(footLines.length-index-1))*unit;
    parts.push(`<text x="${v.x+12*unit}" y="${y}" font-family="Arial, sans-serif" font-size="${footSize*unit}" fill="#42596b" stroke="#faf7ee" stroke-width="${2*unit}" paint-order="stroke">${esc(text)}</text>`);
  }
  if(scaleVisible){const x=v.x+17*unit,y=scaleY+25*unit,sw=scaleW;parts.push(`<g pointer-events="none"><rect x="${x-8*unit}" y="${scaleY}" width="${Math.max(150*unit,sw+18*unit)}" height="${37*unit}" rx="${6*unit}" fill="#fffefa" fill-opacity=".93" stroke="#a7b6bc" stroke-width="${.8*unit}"/><path d="M ${x} ${y} H ${x+sw} M ${x} ${y-5*unit} V ${y+3*unit} M ${x+sw/2} ${y-4*unit} V ${y+3*unit} M ${x+sw} ${y-5*unit} V ${y+3*unit}" fill="none" stroke="#304657" stroke-width="${1.5*unit}"/><text x="${x}" y="${y-10*unit}" font-size="${11*unit}" fill="#304657">0</text><text x="${x+sw}" y="${y-10*unit}" text-anchor="end" font-size="${11*unit}" fill="#304657">${meters>=1000?meters/1000+' км':Number(meters.toPrecision(3))+' м'}</text></g>`);}
  const nx=v.x+v.w-24*unit,ny=v.y+25*unit;
  parts.push(`<path d="M ${nx} ${ny+28*unit} V ${ny} l ${-5*unit} ${9*unit} m ${5*unit} ${-9*unit} l ${5*unit} ${9*unit}" fill="none" stroke="#42596b" stroke-width="${2*unit}"/><text x="${nx-4*unit}" y="${ny-6*unit}" font-size="${12*unit}">N</text>`);
  return {svg:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${v.x} ${v.y} ${v.w} ${v.h}" width="${v.w}" height="${v.h}" xmlns:xlink="http://www.w3.org/1999/xlink"><defs>${bg.defs}${sheet.mapTone==='mono'?'<filter id="atlas-map-tone" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0.12"/></filter>':''}</defs><rect x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="${bg.fill}"/>${parts.join('')}</svg>`,bounds,warnings};
}

function onlineBox(b){if(b.attribution!==OSM_ATTRIBUTION||typeof b.data!=='string'||b.data.length>700000||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(b.data)||![b.west,b.south,b.east,b.north].every(Number.isFinite)||b.west>=b.east||b.south>=b.north)throw Error('Invalid online raster');const a=projectGeo([b.west,b.north]),z=projectGeo([b.east,b.south]);return {x:a.x,y:a.y,w:z.x-a.x,h:z.y-a.y};}

