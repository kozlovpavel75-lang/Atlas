import {land,rivers} from './geo-land.mjs';
import {OSM_ATTRIBUTION} from './osm.mjs';
import {pngForExport} from './media.mjs';
import {basemapBox} from './geo-basemap.mjs';
import {projectGeo,validateGeo,inverseGeo} from './geo.mjs';
import {backgroundPaint} from './appearance.mjs';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const col=(v,f)=>/^#[0-9a-f]{6}$/i.test(v??'')?v:f;
const OVERVIEW_ATTRIBUTION='Оглядова карта · Natural Earth';
const REGION_LABELS=[
  ['Київ',30.52,50.45],['Львів',24.03,49.84],['Одеса',30.73,46.48],['Харків',36.23,49.99],
  ['Дніпро',35.05,48.46],['Запоріжжя',35.14,47.84],['Донецьк',37.80,48.00],['Сімферополь',34.10,44.95],
  ['Варшава',21.01,52.23],['Бухарест',26.10,44.43],
].map(([label,lon,lat])=>({label,...projectGeo([lon,lat])}));
function overviewMap(v,unit){
  const left=v.x/40,top=v.y/40,right=(v.x+v.w)/40,bottom=(v.y+v.h)/40;
  const paint=items=>items.filter(([x,y,r,b])=>r>=left&&x<=right&&b>=top&&y<=bottom)
    .map(([, , , , d])=>'<path d="'+d+'"/>').join('');
  const paths=paint(land);
  const water=v.w<1400000?paint(rivers):'';
  const labels=[];
  if(v.w<=360000&&v.w>=25000){
    for(const {label,x,y} of REGION_LABELS){
      const width=(label.length*8+12)*unit;
      if(x<v.x||x+width>v.x+v.w||y<v.y+20*unit||y>v.y+v.h)continue;
      if(labels.some(p=>Math.abs(y-p.y)<19*unit&&x<p.x+p.width&&x+width>p.x))continue;
      labels.push({label,x,y,width});
    }
  }
  const cities=labels.map(({label,x,y})=>`<circle cx="${x}" cy="${y}" r="${2.7*unit}" fill="#496371"/><text x="${x+6*unit}" y="${y-5*unit}" font-size="${13*unit}" fill="#364c55" stroke="#f2eee2" stroke-width="${3*unit}" paint-order="stroke">${label}</text>`).join('');
  return `<g aria-label="${OVERVIEW_ATTRIBUTION}" pointer-events="none"><rect x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="#cadfe7"/><g transform="scale(40)" fill="#f2eee2" stroke="#a6b9b5" stroke-width="${unit/40}" fill-rule="evenodd">${paths}</g><g transform="scale(40)" fill="none" stroke="#99bac7" stroke-width="${unit/40}">${water}</g>${cities}</g>`;
}
export function renderGeo(project,sheet,{target='screen',selection=[],viewport,onlineRaster,boundsOnly=false}={}){const warnings=[],features=[];for(const l of sheet.layers){if(!l.visible||l.opacity<=0)continue;for(const e of sheet.elements.filter(e=>e.layerId===l.id&&e.style?.opacity!==0)){if(e.kind!=='geo'){warnings.push('Unsupported GEO element: '+e.id);continue;}try{const g=validateGeo(e.geometry),points=(g.type==='Point'?[g.coordinates]:g.type==='Polygon'?g.coordinates[0]:g.coordinates).map(projectGeo);features.push({e,g,points,opacity:l.opacity*(e.style?.opacity??1)});}catch{warnings.push('Unsupported GEO geometry: '+e.id);}}}
  const online=target==='screen'&&onlineRaster;const image=online||sheet.basemap;const raster=online?onlineBox(online):image?.visible&&image.opacity>0?basemapBox(image):null;const points=features.flatMap(f=>f.points);if(raster)points.push({x:raster.x,y:raster.y},{x:raster.x+raster.w,y:raster.y+raster.h});let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;for(const p of points){minX=Math.min(minX,p.x);minY=Math.min(minY,p.y);maxX=Math.max(maxX,p.x);maxY=Math.max(maxY,p.y);}if(!points.length){const nw=projectGeo([20,54]),se=projectGeo([43,43]);minX=nw.x;maxX=se.x;minY=nw.y;maxY=se.y;}const pad=Math.max(raster?20:3500,Math.max(maxX-minX,maxY-minY)*.12),bounds={x:minX-pad,y:minY-pad,w:Math.max(40,maxX-minX+2*pad),h:Math.max(40,maxY-minY+2*pad)};
  if(boundsOnly)return {bounds,warnings};
  const overview=!raster&&sheet.geoOverview!==false;
  const v=viewport??bounds;if(![v.x,v.y,v.w,v.h].every(Number.isFinite)||v.w<=0||v.h<=0)throw Error('Invalid geographic viewport');const unit=Math.max(v.w,v.h)/900,bg=backgroundPaint('ageo',sheet.backgrounds,target),parts=[];if(overview)parts.push(overviewMap(v,unit));if(raster)parts.push(`<image x="${raster.x}" y="${raster.y}" width="${raster.w}" height="${raster.h}" preserveAspectRatio="none" href="${esc(target==='export'?pngForExport(image.data):image.data)}" opacity="${image.opacity}"/>`);
  if(!overview&&!raster){
  const step=Math.max(.000001,10**Math.ceil(Math.log10(Math.max(v.w,v.h)/10000/8)));for(let lon=Math.max(-180,Math.ceil(v.x/10000/step)*step),i=0;i<100&&lon<=180&&lon*10000<=v.x+v.w;lon+=step,i++){const x=lon*10000;parts.push(`<path d="M ${x} ${v.y} V ${v.y+v.h}" stroke="#bccbd3" stroke-width="${unit}"/><text x="${x+3*unit}" y="${v.y+16*unit}" font-size="${11*unit}" fill="#617788">${Number(lon.toFixed(6))}°</text>`);}
  for(let lat=Math.max(-85,Math.ceil(inverseGeo({x:0,y:v.y+v.h}).at(1)/step)*step),i=0;i<100&&lat<=85;i++,lat+=step){const y=projectGeo([0,lat]).y;if(y<v.y||y>v.y+v.h)continue;parts.push(`<path d="M ${v.x} ${y} H ${v.x+v.w}" stroke="#bccbd3" stroke-width="${unit}"/><text x="${v.x+5*unit}" y="${y-3*unit}" font-size="${11*unit}" fill="#617788">${Number(lat.toFixed(6))}°</text>`);}
  }
  // Render each layer in model order. The coordinate grid is not a real basemap.
  for(const {e,g,points:p,opacity} of features){const stroke=col(e.style?.stroke,'#24566c'),fill=col(e.style?.fill,'#5fa8b5'),active=target==='screen'&&selection.includes(e.id),a=p[0],name=e.fact?.kind==='entity'?project.entities.find(f=>f.id===e.fact.id)?.label:e.label;const shape=g.type==='Point'?`<circle cx="${a.x}" cy="${a.y}" r="${6*unit}" fill="${fill}" stroke="${stroke}" stroke-width="${2*unit}"/>`:`<${g.type==='Polygon'?'polygon':'polyline'} points="${p.map(q=>q.x+','+q.y).join(' ')}" fill="${g.type==='Polygon'?fill:'none'}" fill-opacity=".25" stroke="${stroke}" stroke-width="${2*unit}"/>`;parts.push(`<g${target==='screen'?` data-element="${esc(e.id)}" data-kind="geo"`:''} opacity="${Math.max(0,Math.min(1,opacity))}">${shape}${active?`<circle cx="${a.x}" cy="${a.y}" r="${10*unit}" fill="none" stroke="#0d9b9f" stroke-width="${2*unit}"/>`:''}<text x="${a.x+10*unit}" y="${a.y-8*unit}" font-size="${13*unit}" fill="#172d3f">${esc(name??'')}</text></g>`);}
  if(features.some(f=>['Nominatim','Overpass','OSRM','OHsome'].includes(f.e.geoMeta?.provider)))parts.push(`<text x="${v.x+12*unit}" y="${v.y+v.h-28*unit}" font-size="${12*unit}" fill="#42596b">${esc(OSM_ATTRIBUTION)}</text>`);
  parts.push(`<text x="${v.x+12*unit}" y="${v.y+v.h-12*unit}" font-size="${12*unit}" fill="#42596b">WGS 84 · Web Mercator · ${raster?esc(image.attribution):(overview?OVERVIEW_ATTRIBUTION:'Координатна сітка')}</text>`);const nx=v.x+v.w-24*unit,ny=v.y+25*unit;parts.push(`<path d="M ${nx} ${ny+28*unit} V ${ny} l ${-5*unit} ${9*unit} m ${5*unit} ${-9*unit} l ${5*unit} ${9*unit}" fill="none" stroke="#42596b" stroke-width="${2*unit}"/><text x="${nx-4*unit}" y="${ny-6*unit}" font-size="${12*unit}">N</text>`);
  return {svg:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${v.x} ${v.y} ${v.w} ${v.h}" width="${v.w}" height="${v.h}"><defs>${bg.defs}</defs><rect x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="${bg.fill}"/>${parts.join('')}</svg>`,bounds,warnings};}

function onlineBox(b){if(b.attribution!==OSM_ATTRIBUTION||typeof b.data!=='string'||b.data.length>700000||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(b.data)||![b.west,b.south,b.east,b.north].every(Number.isFinite)||b.west>=b.east||b.south>=b.north)throw Error('Invalid online raster');const a=projectGeo([b.west,b.north]),z=projectGeo([b.east,b.south]);return {x:a.x,y:a.y,w:z.x-a.x,h:z.y-a.y};}
