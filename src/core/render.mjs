import {fontExtras} from './text-selection.mjs';
import {frameBounds} from './composition.mjs';
import {renderMedia,pngForExport} from './media.mjs';
import {renderVisual,visualWarnings} from './info-free-render.mjs';
import {extraBox,renderExtra,planOrder,renderPlanCaption} from './flow-plan-render.mjs';
import {renderTime} from './time-render.mjs';
import {renderGeo} from './geo-render.mjs';
import {validateProject} from './project.mjs';
import {isHistorySnapshot} from './history.mjs';
import {contrastColor,contrastOutline,textContour} from './color-contrast.mjs';
import {shapePaint,backgroundPaint} from './appearance.mjs';
import {groupBoundsIndex,groupDescendants,groupDisplayBox} from './groups.mjs';
import {legendRows,slideLayout,SLIDE_THEMES} from './presentation.mjs';
import {boundsOf,perimeter,shapePolygon} from './canvas.mjs';
import {activeLayoutPath,bridgePath,connectionRoute,connectionPath,routeClear,routeLabelPosition,parallelConnection} from './routing.mjs';
import {wrapText,fontMeasure,boundedText} from './text-fit.mjs';
import {DETAILED_CARD_SHAPES,compactCardLayout} from './object-card.mjs';
const esc=v=>String(v).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'�').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const attrs=o=>Object.entries(o).map(([k,v])=>` ${k}="${esc(v)}"`).join('');
const validBox=g=>g&&[g.x,g.y,g.w,g.h].every(Number.isFinite)&&g.w>0&&g.h>0&&g.w<=1e6&&g.h<=1e6&&Math.abs(g.x)<=1e7&&Math.abs(g.y)<=1e7;
const validViewport=g=>g&&[g.x,g.y,g.w,g.h].every(Number.isFinite)&&g.w>0&&g.h>0&&g.w<=1e8&&g.h<=1e8&&Math.abs(g.x)<=1e8&&Math.abs(g.y)<=1e8;
const safeColor=(v,fallback)=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v:fallback;
const opacity=v=>Number.isFinite(v)?Math.max(0,Math.min(1,v)):1;
const kind=e=>e.shape??e.legacy?.kind??'rect';
const center=g=>({x:g.x+g.w/2,y:g.y+g.h/2});
function box(g,extra={}){return `<rect${attrs({x:g.x,y:g.y,width:g.w,height:g.h,...extra})}/>`;}
function label(x,y,text,extra={}){return `<text${attrs({x,y,'font-family':'Segoe UI, Arial, sans-serif','font-size':14,...extra})}>${esc(text)}</text>`;}
const tipPaths={
 triangle:'M 0 0 L -10 -4 L -10 4 Z',chevron:'M -9 -5 L 0 0 L -9 5',
 diamond:'M 0 0 L -6 -4 L -12 0 L -6 4 Z',disc:'M 0 0 A 4 4 0 1 1 -8 0 A 4 4 0 1 1 0 0',
 bar:'M 0 -5 V 5',hollow:'M 0 0 L -10 -5 L -10 5 Z'
};
function photoBox(e,b){
 const a=e.appearance??{},z=(a.photoZoom??100)/100,fx=(a.photoX??50)/100,fy=(a.photoY??50)/100;
 const align=v=>v<.33?'Min':v>.67?'Max':'Mid';
 return {x:b.x-b.w*(z-1)*fx,y:b.y-b.h*(z-1)*fy,width:b.w*z,height:b.h*z,
  preserveAspectRatio:'x'+align(fx)+'Y'+align(fy)+(e.photo.fit==='cover'?' slice':' meet')};
}
function connectionLabel(points,text,confidence,score,{measure,viewport,obstacles,register,warnings,id,paint={},extended=false}){
 if(!text)return '';
 const size=paint.fontSize??12,weight=paint.fontWeight??600,step=size*1.25,metric=fontMeasure(measure,size,weight),limit=Math.min(340,Math.max(176,size*12));
 const badge=certaintyBadge[confidence],short0={confirmed:'Підтв.',hypothesis:'Гіпотеза',disputed:'Спірне',unverified:'Не перев.'}[confidence],short=short0?(short0+(Number.isFinite(score)?' · '+score.toFixed(2):'')):'';
 // Status is as important as the link text in print. Measure its real
 // width instead of reserving a wide, fixed character cell per letter.
 const badgeSize=extended?Math.max(10,size):10;
 const bw=short?Math.max(46,(extended?fontMeasure(measure,badgeSize,650)(short):short.length*badgeSize*.6)+14):0;
 let placement;
 // A tall gutter sometimes has room for a wrapped caption only. A long
 // horizontal run may instead need a single line. Keep the complete text.
 for(const width of extended?[limit,limit*.66,limit*.45,limit*1.55,limit*.34,limit*2]:[limit]){
  const fit=boundedText(text,width,metric,8),lines=fit.lines;
  if(placement&&fit.overflow)continue;
  const w=Math.max(36,bw,Math.min(width+18,Math.max(...lines.map(line=>metric(line)))+18)),h=lines.length*step+8,total=h+(badge&&short?badgeSize+7:0);
  const position=routeLabelPosition(points,{w,h:total},{viewport,obstacles,extended});
  if(!position)return '';
  const {x,y}=position;
  const outside=viewport&&(x<viewport.x-.01||y<viewport.y-.01||x+w>viewport.x+viewport.w+.01||y+total>viewport.y+viewport.h+.01);
  const conflict=extended&&(outside||obstacles(position).some(o=>o.x<x+w-.01&&o.x+o.w>x+.01&&o.y<y+total-.01&&o.y+o.h>y+.01));
  if(!placement||!conflict||placement.overflow)placement={position,lines,w,h,conflict,overflow:fit.overflow};
  if(!conflict&&!fit.overflow)break;
 }
 const {position,lines,w,h,conflict,overflow}=placement,{x,y}=position;
 if(overflow)warnings.push('Connector label truncated: '+id);
 if(conflict)warnings.push('Caption overlap: '+id);
 register(position,id);
 const leader=position.leader;
 const pointer=leader?'<path'+attrs({d:'M '+leader.ax+' '+leader.ay+' L '+leader.tx+' '+leader.ty,stroke:'#607789','stroke-width':1.4,fill:'none'})+'/>'+ '<circle'+attrs({cx:leader.ax,cy:leader.ay,r:3,fill:'#46677e'})+'/>':'';
 return pointer+'<title>'+esc(text)+'</title>'+box({x,y,w,h},{rx:Math.min(8,h/2),fill:paint.labelBackground??'#ffffff',stroke:'#c6d2d9','stroke-width':.8})+lines.map((line,i)=>label(x+w/2,y+step+i*step,line,{'text-anchor':'middle','font-size':size,'font-weight':weight,fill:paint.labelInk??'#233b51',...fontExtras(paint)})).join('')+(badge&&short?box({x:x+(w-bw)/2,y:y+h+2,w:bw,h:badgeSize+5},{rx:6,fill:badge.fill})+label(x+w/2,y+h+badgeSize+3,short,{'text-anchor':'middle','font-size':badgeSize,'font-weight':650,fill:badge.ink}):'');
}
function shape(g,k,a){
 if(k==='ellipse'||k==='circle')return `<ellipse${attrs({cx:g.x+g.w/2,cy:g.y+g.h/2,rx:g.w/2,ry:g.h/2,...a})}/>`;
 if(k==='line')return `<line${attrs({x1:g.x,y1:g.y+g.h,x2:g.x+g.w,y2:g.y,...a})}/>`;
 if(k==='round')return box(g,{rx:Math.min(20,g.w/2,g.h/2),...a});
 const points=shapePolygon(g,k);if(points)return `<polygon${attrs({points:points.map(p=>p.x+','+p.y).join(' '),...a})}/>`;
 return box(g,{...a,...(k==='text'?{fill:'transparent',stroke:'none'}:{})});
}
const certaintyBadge={
 confirmed:{name:'Підтверджено',fill:'#dfeee3',ink:'#24533a'},
 hypothesis:{name:'Гіпотеза',fill:'#f6e7ca',ink:'#674819'},
 disputed:{name:'Спірне',fill:'#f0dfe4',ink:'#703644'},
 unverified:{name:'Неперевірено',fill:'#e7ebf1',ink:'#405570'},
};
function cardExcerpt(text,width,measure,count){
 return boundedText(text,Math.max(1,width),measure,count).lines;
}
// At low zoom a fixed document font collapses to a few pixels. Measure in
// screen pixels and convert back only when emitting SVG. Never modify e.
function overviewTitle(e,b,title,z,measure,fill){
 const w=b.w*z,h=b.h*z;
 const width=w-Math.min(14,w*.14),height=h-Math.min(10,h*.12);
 const ink=contrastColor(safeColor(e.style?.ink,'#172d3f'),fill);
 const words=title.trim().split(/\s+/u).filter(Boolean);
 if(!words.length||width<7||height<8)return '';
 const draw=(lines,size)=>lines.map((line,i)=>label(b.x+b.w/2,
  b.y+b.h/2+((i-(lines.length-1)/2)*1.14+.34)*size/z,line,
  {'font-size':size/z,'font-weight':700,'text-anchor':'middle',fill:ink,'data-text-part':'title'})).join('');
 const max=Math.min(19,Math.floor(height/1.14));
 const fits=(s,size)=>measure(s)*size*1.08/14<=width;
 // Prefer complete names, with breaks only between words.
 if(width>=38&&title.length<=180){
  for(let size=max;size>=11;size--){
   const lines=[];
   let line='';
   for(const word of words){
    if(!fits(word,size)){line='';break;}
    const joined=line?line+' '+word:word;
    if(line&&!fits(joined,size)){lines.push(line);line=word;}else line=joined;
   }
   if(line&&lines.length<4&&(lines.length+1)*size*1.14<=height)return draw([...lines,line],size);
  }
 }
 const initials=words.slice(0,3).map(word=>Array.from(word.replace(/^[«“"„(]+/u,''))[0]??'').join('');
 const first=words[0];
 const short=words.length>1&&initials.length>1?first+' '+Array.from(initials).slice(1).join('.')+'.':first;
 for(const value of [short,first,initials,Array.from(initials).slice(0,2).join(''),Array.from(initials)[0]]){
  if(!value)continue;
  for(let size=max;size>=Math.min(10,Math.max(8,max));size--)if(fits(value,size))return draw([value],size);
 }
 return '';
}

// Minimal cards deliberately retain the element's original hit area and geometry.
function minimalCard(e,b,id,title,measure,editor,defs,warnings,lowDetail=false,pixelsPerUnit=1){
 const fontSize=e.appearance?.fontSize??14,weight=e.appearance?.fontWeight??600,metric=fontMeasure(measure,fontSize,weight),step=fontSize*1.25;
 const pad=Math.min(8,b.w/12,b.h/12),gap=Math.min(7,b.h*.06),width=Math.max(1,b.w-pad*2),available=Math.max(0,b.h-pad*2);
 const maxLines=Math.min(3,Math.max(0,Math.floor((available-gap-Math.min(24,available*.35))/step)));
 const fit=boundedText(title,width,metric,maxLines);
 if(fit.overflow)warnings.push('Card title overflow: '+e.id);
 const textHeight=fit.lines.length*step,spacing=textHeight?gap:0;
 const size=Math.max(0,Math.min(width,available-textHeight-spacing));
 const x=b.x+(b.w-size)/2,y=b.y+(b.h-size-textHeight-spacing)/2,frame={x,y,w:size,h:size};
 const circle=(e.cardDisplay.minimalShape??'circle')==='circle',clip=id+'-minimal-photo',style=e.style??{};
 const frameShape=a=>circle?shape(frame,'circle',a):box(frame,a);
 let out='<title>'+esc(title)+'</title>';
 if(size>0){
  if(e.photo&&!lowDetail)defs.push('<clipPath id="'+clip+'">'+frameShape({})+'</clipPath>');
  out+=frameShape({fill:safeColor(style.fill,'#dbe8f0'),stroke:'none'});
  if(e.photo&&!lowDetail)out+=`<image${attrs({...photoBox(e,{x,y,w:size,h:size}),href:editor?e.photo.data:pngForExport(e.photo.data),'clip-path':'url(#'+clip+')','pointer-events':'none'})}/>`;
  else if(!lowDetail||size*pixelsPerUnit>=12)out+=`<g transform="translate(${x} ${y}) scale(${size/64})" fill="none" stroke="${safeColor(style.stroke,'#315b71')}" stroke-width="2.5" stroke-linecap="round"><circle cx="32" cy="23" r="10"/><path d="M13 52v-5c0-14 38-14 38 0v5"/></g>`;
  out+=frameShape({fill:'none',stroke:safeColor(style.stroke,'#315b71'),'stroke-width':Math.min(e.appearance?.strokeWidth??1.4,size/12),'pointer-events':'none'});
 }
 const ink=safeColor(style.ink,'#172d3f');
 if(!lowDetail||fontSize*pixelsPerUnit>=8)out+=fit.lines.map((line,i)=>label(b.x+b.w/2,y+size+spacing+fontSize+i*step,line,{'text-anchor':'middle',...fontExtras(e.appearance,editor),'font-size':fontSize,'font-weight':weight,fill:ink,stroke:contrastOutline(ink),'stroke-width':Math.min(2,fontSize*.12),'stroke-linejoin':'round','paint-order':'stroke fill'})).join('');
 return out;
}
// Presentation overrides never replace the original fields or photo.
export function layoutCard(e){
 if(e.cardDisplay?.mode!=='detailed')return e;
 if(e.layoutDetail==='brief')return {...e,cardDisplay:{...e.cardDisplay,fields:[],summary:''}};
 if(e.layoutDetail==='name'||e.layoutDetail==='portrait')
  return {...e,cardDisplay:{...e.cardDisplay,mode:'compact'},photo:e.layoutDetail==='name'?undefined:e.photo};
 return e;
}

// A code is local to one exact caption, endpoint, direction and confidence.
// Recompute after edits or filters, so a hidden edge can never carry the key.
export function sharedCaptions(edges,label,relation){
 const buckets=new Map(),result=new Map();
 for(const e of edges){
  if(!e.layoutCodes||e.from===e.to)continue;
  const text=label(e),fact=relation(e);
  if(!text||text.length<6)continue;
  for(const side of ['from','to']){
   const key=JSON.stringify([side,e[side],e.connection?.arrow??'end',text,fact?.confidence,fact?.confidenceScore,e.layerId]);
   if(!buckets.has(key))buckets.set(key,[]);
   buckets.get(key).push(e);
  }
 }
 let code=0;
 for(const bucket of [...buckets.values()].sort((a,b)=>b.length-a.length)){
  const rows=bucket.filter(e=>!result.has(e.id));
  if(rows.length<3)continue;
  const prefix='['+(++code)+']';
  rows.forEach((e,i)=>result.set(e.id,i?prefix:prefix+' '+label(e)));
 }
 return result;
}

// Use exactly the same line wrapping, margins and photo slots as the renderer.
// Test only the text layout, without encoding project images for each trial.
export function cardSizer(project,measure=s=>Array.from(s).length*7.5){
 const facts=new Map(project.entities.map(e=>[e.id,e]));
 return e=>{
  e=layoutCard(e);
  const fact=e.fact?.kind==='entity'?facts.get(e.fact.id):undefined;
  const title=String(e.labelOverride??fact?.label??e.label??'').slice(0,10000);
  const sample=e.photo?{...e,photo:{...e.photo,data:''}}:e;
  const b={...e.geometry,x:0,y:0},mode=e.cardDisplay?.mode;
  if(mode==='detailed'){b.w=Math.max(260,b.w);b.h=Math.max(150,b.h);}
  for(let i=0;i<(mode==='detailed'?10:6);i++){
   const warnings=[];
   if(mode==='detailed')detailedCard(sample,b,'fit',title.slice(0,500),fact,measure,true,[],warnings);
   else if(mode==='minimal')minimalCard(sample,b,'fit',title,measure,true,[],warnings);
   else{
    const {width,height}=compactCardLayout(e,b),a=e.appearance;
    const fit=boundedText(title,width,fontMeasure(measure,a.fontSize,a.fontWeight??600),Math.floor(height/(a.fontSize*(a.lineSpacing??1.28))));
    if(fit.overflow)warnings.push('Text overflow');
   }
   const errors=warnings.filter(w=>w.includes('overflow'));
   if(!errors.length)break;
   // At the previous six-step limit a long field could silently lose
   // its final lines. Try room for the details before raising the whole row.
   if(i>=5&&errors.some(w=>w.includes('details'))&&b.w<840){
    b.w=Math.min(840,Math.ceil(b.w*1.14));
    if(i>5)continue;
   }
   if(errors.some(w=>/title|Text/.test(w)))b.w=Math.max(b.w,Math.min(840,Math.ceil(b.w*1.22)));
   b.h=Math.max(b.h,Math.min(960,Math.ceil(b.h*1.26)));
  }
  return {...e.geometry,w:b.w,h:b.h};
 };
}

function detailedCard(e,b,id,title,fact,measure,editor,defs,warnings,tooltip){
 const layout=e.cardDisplay.layout??'standard',photo=layout==='minimal'?null:e.photo,backdrop=photo?.layout==='background',banner=layout==='banner'&&photo&&!backdrop;
 const category=String(fact?.category??e.card?.category??'').trim().slice(0,200);
 const symbol=!photo&&layout==='standard'&&b.w>=290&&['Особа','Організація','Транспорт','Місце','Документ','Об’єкт'].includes(category);
 const avatar=(photo&&!backdrop&&!banner)||symbol;
 const padding=Math.min(18,Math.max(10,b.w*.045)),size=avatar?Math.min(112,b.w*.28,b.h-2*padding-30):0;
 const bannerHeight=Math.min(90,b.h*.24);
 const x=b.x+padding+(avatar?size+13:0),y=b.y+padding+(banner?bannerHeight+8:0);
 const width=b.x+b.w-padding-x;
 const ink=backdrop?'#ffffff':safeColor(e.style?.ink,'#142b40');
 const accent=backdrop?'#f4cf9a':safeColor(e.style?.stroke,'#547492');
 let out='<title>'+(tooltip??esc(title))+'</title>';
 if(photo){
  const p=backdrop?b:banner?{x:b.x+padding,y:b.y+padding,w:b.w-2*padding,h:bannerHeight}:{x:b.x+padding,y,w:size,h:size};
  const clip=id+'-portrait';
  if(avatar||banner)defs.push('<clipPath id="'+clip+'">'+box(p,{rx:avatar&&e.appearance?.photoRadius!=null?p.w*e.appearance.photoRadius/100:9})+'</clipPath>');
  out+=`<image${attrs({...photoBox(e,p),href:editor?photo.data:pngForExport(photo.data),

   ...(avatar||banner?{'clip-path':'url(#'+clip+')'}:{}),'pointer-events':'none'})}/>`;
  if(backdrop)out+=box(b,{fill:'#101b2b',opacity:.80,'pointer-events':'none'});
 }
 if(symbol){
   const glyph=category==='Особа'?'<circle cx="32" cy="22" r="10"/><path d="M13 54v-6c0-16 38-16 38 0v6"/>':
     category==='Організація'?'<path d="M15 54V10h34v44M8 54h48M24 21h3m10 0h3M24 31h3m10 0h3M28 54V42h8v12"/>':
     category==='Місце'?'<path d="M32 55Q12 34 15 23a17 17 0 0 1 34 0Q52 34 32 55Z"/><circle cx="32" cy="24" r="6"/>':
     category==='Транспорт'?'<path d="M11 46V32l7-13h28l7 13v14H11ZM11 32h42M17 40h4m22 0h4M17 46v5m30-5v5"/>':
     '<path d="M16 9h22l10 10v36H16ZM37 9v12h11M23 31h17M23 41h11"/>';
   out+=box({x:b.x+padding,y,w:size,h:size},{rx:10,fill:accent,opacity:.12});
   out+='<g transform="translate('+(b.x+padding)+' '+y+') scale('+(size/64)+')" fill="none" stroke="'+accent+'" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round">'+glyph+'</g>';
 }
 const badge=certaintyBadge[fact?.confidence??e.card?.confidence];
 const sourceCount=fact?.sourceIds?.length??0,footerLabel=sourceCount?('Джерел: '+sourceCount):'';
 const overrides=new Map((e.appearance?.cardText??[]).map(t=>[t.part,t]));
 const styleFor=(part,size,weight,color=ink)=>{
   const t=overrides.get(part)??{size,weight,ink:color};
   return {...t,metric:fontMeasure(measure,t.size,t.weight),attrs:{...fontExtras(t,editor,part),'font-size':t.size,'font-weight':t.weight,fill:t.ink}};
 };
 const cat=styleFor('category',11,600),cert=styleFor('badge',10,600,badge?.ink),sources=styleFor('sources',11,400);
 const footH=Math.max(17,badge?cert.size*1.25+4:0,footerLabel?sources.size*1.25+3:0);
 const footerY=b.y+b.h-padding-footH,bodyEnd=badge||footerLabel?footerY-8:b.y+b.h-padding;
 // Title sizes are respected up to the amount of space the card can actually offer.
 const titleSize=Math.min(e.appearance?.fontSize??18,Math.max(12,(bodyEnd-y)/1.35));
 const titleWeight=e.appearance?.fontWeight??700,titleMetric=fontMeasure(measure,titleSize,titleWeight),titleStep=titleSize*1.18;
 const titleFit=boundedText(title,width,titleMetric,Math.min(4,Math.max(0,Math.floor((bodyEnd-y)/titleStep))));
 out+=titleFit.lines.map((line,i)=>label(x,y+titleSize+i*titleStep,line,{...fontExtras(e.appearance,editor),'font-size':titleSize,'font-weight':titleWeight,fill:ink})).join('');
 if(titleFit.overflow)warnings.push('Card title overflow: '+e.id);
 let start=y+titleFit.lines.length*titleStep+5;
 const catH=Math.max(18,cat.size*1.25+4);
 if(category&&start+catH<=bodyEnd){
  const row=cardExcerpt(category,width-14,cat.metric,1)[0]??'',cw=Math.min(width,Math.max(32,cat.metric(row)+14));
  out+=box({x,y:start,w:cw,h:catH},{rx:6,fill:backdrop?'#46576b':accent,opacity:backdrop?1:.16});
  out+=label(x+7,start+cat.size+2,row,cat.attrs);start+=catH+5;
 }else if(category)warnings.push('Card category overflow: '+e.id);
 const selected=new Set(e.cardDisplay.fields??[]),allFields=fact?.cardFields??e.card?.fields??[],counts=new Map();
 for(const f of allFields)counts.set(f.name,(counts.get(f.name)??0)+1);
 const fields=allFields.filter(f=>selected.has(f.name)&&f.value&&counts.get(f.name)===1);
 if([...selected].some(name=>counts.get(name)>1))warnings.push('Card ambiguous field omitted: '+e.id);
 const rows=fields.map(f=>['field:'+f.name,f.name+': '+f.value]);
 if(e.cardDisplay.summary.trim())rows.push(['summary',e.cardDisplay.summary.trim()]);
 let remaining=10000;
 for(const [part,value] of rows){
  const t=styleFor(part,12,400),step=t.size*1.25,cap=Math.floor((bodyEnd-start)/step);
  if(cap<1||remaining<=0){warnings.push('Card details overflow: '+e.id);break;}
  const fit=boundedText(value.slice(0,remaining),width,t.metric,cap);
  for(const line of fit.lines){out+=label(x,start+t.size,line,{...t.attrs,opacity:.92});start+=step;}
  remaining-=value.length;
  if(fit.overflow||remaining<0){warnings.push('Card details overflow: '+e.id);break;}
 }
 const footerX=b.x+padding,footerWidth=b.w-padding*2;
 if((badge||footerLabel)&&footerY<y)warnings.push('Card footer overflow: '+e.id);
 else{
  const sourceWidth=footerLabel?Math.min(footerWidth*(badge ? .5 : 1),sources.metric(footerLabel)+12):0;
  if(badge){
   const score=fact?.confidenceScore??e.card?.confidenceScore,badgeText=badge.name+(Number.isFinite(score)?' · '+score.toFixed(2):'');
   const badgeWidth=Math.min(footerWidth-sourceWidth,Math.max(62,cert.metric(badgeText)+16));
   if(badgeWidth>20){
    out+=box({x:footerX,y:footerY,w:badgeWidth,h:footH},{rx:7,fill:badge.fill});
    out+=label(footerX+8,footerY+footH/2+cert.size*.34,cardExcerpt(badgeText,badgeWidth-16,cert.metric,1)[0]??'',cert.attrs);
   }
  }
  if(footerLabel)out+=label(badge?b.x+b.w-padding:footerX,footerY+footH/2+sources.size*.34,cardExcerpt(footerLabel,sourceWidth,sources.metric,1)[0]??'',{...sources.attrs,'text-anchor':badge?'end':'start'});
 }
 if(avatar&&y+size+9<bodyEnd)out+=box({x:b.x+padding,y:y+size+7,w:Math.min(size,26),h:2},{rx:1,fill:accent,'pointer-events':'none'});
 return out;
}
// The original local obstacle query scanned all nodes for every LINK edge.
// Bucket only reasonably sized boxes; huge boxes go into a bounded fallback
// list. Large queries fall back to a linear scan rather than visiting empty cells.
function obstacleIndex(entries){
 const cell=256,buckets=new Map(),large=[];
 for(const entry of entries){
  const [,b]=entry,x0=Math.floor(b.x/cell),x1=Math.floor((b.x+b.w)/cell),y0=Math.floor(b.y/cell),y1=Math.floor((b.y+b.h)/cell);
  if((x1-x0+1)*(y1-y0+1)>64){large.push(entry);continue;}
  for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){const key=x+','+y,list=buckets.get(key);if(list)list.push(entry);else buckets.set(key,[entry]);}
 }
 return (left,top,right,bottom)=>{
  const x0=Math.floor(left/cell),x1=Math.floor(right/cell),y0=Math.floor(top/cell),y1=Math.floor(bottom/cell);
  if((x1-x0+1)*(y1-y0+1)>Math.max(64,buckets.size))return entries;
  const found=new Set(large);
  for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)for(const entry of buckets.get(x+','+y)??[])found.add(entry);
  return found;
 };
}
// Keep one recent sheet scene per live immutable project; mutable previews never
// enter the cache. Selection, viewport, text measurement and paint stay local.
const recentScenes=new WeakMap();
// Share only a clear terminal corridor at one side of a card. Keep every
// original route so filtering, moving or relabelling a member is reversible.
export function fanRoutes(planned,items,codes,boxes){
 const buckets=new Map(),joints=new Map();
 if(planned.size>450)return joints;
 for(const [id,p] of planned){
  const e=items.get(id),code=codes.get(id)?.match(/^\[\d+\]/)?.[0];
  if(!code||e.layoutRoute?.fan!==true||p.length>31)continue;
  for(const end of [true,false]){
   const a=end?p.at(-1):p[0],b=end?p.at(-2):p[1],side=end?e.to:e.from;
   const axis=a.x===b.x?'y':a.y===b.y?'x':null;
   if(!axis||Math.abs(a[axis]-b[axis])<60)continue;
   const dir=Math.sign(b[axis]-a[axis]);
   const key=JSON.stringify([code,side,end,axis,dir,a[axis],e.style?.stroke,e.style?.opacity,e.appearance?.dash,e.appearance?.strokeWidth,e.appearance?.tipStart,e.appearance?.tipEnd]);
   if(!buckets.has(key))buckets.set(key,[]);
   buckets.get(key).push({id,a,end,axis,dir,side});
  }
 }
 for(const rows of buckets.values()){
  if(rows.length<3||rows.some(r=>joints.has(r.id)))continue;
  const {axis,side,dir,end}=rows[0],across=axis==='x'?'y':'x';
  rows.sort((a,b)=>a.a[across]-b.a[across]);
  const port=rows[rows.length>>1].a;
  const branch=a=>({...a,[axis]:a[axis]+dir*32});
  const spine=[branch(rows[0].a),branch(rows.at(-1).a)];
  if(rows.some((r,i)=>i&&r.a[across]-rows[i-1].a[across]<9))continue;
  if(!routeClear(spine,[...boxes].filter(([id])=>id!==side).map(([,b])=>b),10))continue;
  const members=new Set(rows.map(r=>r.id));
  const zone={x:Math.min(...spine.map(p=>p.x),port.x)-6,y:Math.min(...spine.map(p=>p.y),port.y)-6,
   w:Math.abs(spine[1].x-spine[0].x)+12+(axis==='x'?32:0),h:Math.abs(spine[1].y-spine[0].y)+12+(axis==='y'?32:0)};
  if([...planned].some(([id,p])=>!members.has(id)&&!routeClear(p,[zone])))continue;
  for(const {id,a} of rows){
   const p=planned.get(id),join=branch(a),hub=branch(port);
   if(a!==port)planned.set(id,end?[...p.slice(0,-1),join,hub,port]:[port,hub,join,...p.slice(1)]);
   joints.set(id,join);
  }
 }
 return joints;
}

function prepareScene(project,sheet){
  const warnings=[],layers=new Map(sheet.layers.map(l=>[l.id,l])),items=new Map(sheet.elements.map(e=>[e.id,e]));
  const facts=new Map(['entities','relations','events'].flatMap((key,i)=>project[key].map(f=>[(['entity','relation','event'][i])+':'+f.id,f])));
  const getLabel=e=>typeof e.labelOverride==='string'?e.labelOverride:e.fact?(facts.get(e.fact.kind+':'+e.fact.id)?.label??''):e.label??'';
  const visible=e=>!!layers.get(e.layerId)?.visible&&opacity(layers.get(e.layerId).opacity)>0&&opacity(e.style?.opacity)>0;
  const hiddenBy=new Map();for(const e of sheet.elements){let parent=items.get(e.parentGroupId),last;while(parent){if(parent.collapsed)last=parent.id;parent=items.get(parent.parentGroupId);}if(last)hiddenBy.set(e.id,last);}
  const shown=e=>visible(e)&&!hiddenBy.has(e.id);
  const groups=new Map(),groupGeometry=groupBoundsIndex(sheet);for(const e of sheet.elements.filter(e=>e.kind==='group'&&shown(e))){const g=groupDisplayBox(e,groupGeometry.get(e.id));if(g)groups.set(e.id,g);}
  const shapes=sheet.elements.filter(e=>e.kind==='shape'&&shown(e)&&validBox(e.geometry));const shapeMap=new Map(shapes.map(e=>[e.id,e.geometry]));
  // Keep all geometry for routing and full bounds, even when screen paint is culled.
  const byLayer=new Map(),shapesByLayer=new Map();
  const bucket=(map,e)=>{let list=map.get(e.layerId);if(!list)map.set(e.layerId,list=[]);list.push(e);};
  for(const e of sheet.elements)bucket(byLayer,e);for(const e of shapes)bucket(shapesByLayer,e);
  // Graph-level visual hierarchy: reserve a restrained brass outline for
  // highly connected hubs; it is derived from links, not saved to the document.
  const hubDegrees=new Map(shapes.map(e=>[e.id,0]));
  if(sheet.module==='LINK')for(const edge of sheet.elements)if(edge.kind==='connector'&&shown(edge)&&hubDegrees.has(edge.from)&&hubDegrees.has(edge.to)&&edge.from!==edge.to){
    hubDegrees.set(edge.from,hubDegrees.get(edge.from)+1);
    hubDegrees.set(edge.to,hubDegrees.get(edge.to)+1);
  }
  const rankedHubs=[...hubDegrees].filter(([,degree])=>degree>=4).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
  const hubIds=new Set(rankedHubs.slice(0,Math.max(1,Math.ceil(shapes.length*.06))).map(([id])=>id));
  const obstacleEntries=[...shapeMap,...[...groups].filter(([id])=>items.get(id)?.collapsed)];
  const obstacleSearch=obstacleEntries.length>202?obstacleIndex(obstacleEntries):null;
  function obstaclesIn(left,top,right,bottom,aId,bId){
    return [...(obstacleSearch?obstacleSearch(left,top,right,bottom):obstacleEntries)].filter(([id,g])=>id!==aId&&id!==bId&&g.x<=right&&g.y<=bottom&&g.x+g.w>=left&&g.y+g.h>=top).map(([,g])=>g);
  }
  function localObstacles(a,b,aId,bId,stops=[]){
    const left=Math.min(a.x,b.x,...stops.map(p=>p.x))-96,top=Math.min(a.y,b.y,...stops.map(p=>p.y))-96,right=Math.max(a.x+a.w,b.x+b.w,...stops.map(p=>p.x))+96,bottom=Math.max(a.y+a.h,b.y+b.h,...stops.map(p=>p.y))+96;
    return obstaclesIn(left,top,right,bottom,aId,bId);
  }
  // Stable lanes for parallel automatically-routed links between the same
  // visible endpoints (including links redirected to collapsed groups).
  const parallel=new Map(),parallelSlots=new Map();
  for(const e of sheet.elements)if(e.kind==='connector'&&shown(e)&&['auto','orthogonal'].includes(e.connection?.mode??'auto')&&!e.connection?.waypoints?.length){
    const a=hiddenBy.get(e.from)??e.from,b=hiddenBy.get(e.to)??e.to;if(a===b)continue;
    const key=JSON.stringify([a,b].sort()),list=parallel.get(key)??[];list.push({id:e.id,reverse:a>b});parallel.set(key,list);
  }
  for(const list of parallel.values())if(list.length>1){list.sort((a,b)=>a.id.localeCompare(b.id));list.forEach((v,i)=>parallelSlots.set(v.id,{index:i,count:list.length,reverse:v.reverse}));}
  for(const e of sheet.elements)if(shown(e)&&!['shape','group','connector','flowLane','planMark','visual','component','rasterImage'].includes(e.kind)||shown(e)&&e.kind==='shape'&&(!validBox(e.geometry)||kind(e)==='image'))warnings.push('Unsupported element: '+e.id);
  const planned=new Map(),lanes=[],bridges=new Map();
  for(const e of sheet.elements)if(e.kind==='connector'&&e.layoutRoute&&shown(e)){
   const p=activeLayoutPath(e,shapeMap.get(e.from),shapeMap.get(e.to),obstaclesIn);
   if(!p)continue;
   planned.set(e.id,p);
  }
  const codes=sharedCaptions(sheet.elements.filter(e=>e.kind==='connector'&&e.layoutCodes&&shown(e)&&shapeMap.has(e.from)&&shapeMap.has(e.to)),getLabel,e=>facts.get('relation:'+e.fact?.id));
  const joints=fanRoutes(planned,items,codes,shapeMap);
  for(const [id,p] of planned){
   const e=items.get(id);
   const pad=(e.appearance?.strokeWidth??2)/2+3;
   for(let i=1;i<p.length;i++){
    const a=p[i-1],b=p[i];
    lanes.push({lane:true,id:e.id,i,a,b,x:Math.min(a.x,b.x)-pad,y:Math.min(a.y,b.y)-pad,w:Math.abs(a.x-b.x)+2*pad,h:Math.abs(a.y-b.y)+2*pad});
   }
  }
  if(lanes.length<=5000){
   const vertical=lanes.filter(s=>s.a.x===s.b.x);
   for(const s of lanes)if(s.a.y===s.b.y)for(const t of vertical){
    const x=t.a.x,y=s.a.y;
    if(s.id===t.id||x<=Math.min(s.a.x,s.b.x)+10||x>=Math.max(s.a.x,s.b.x)-10||
       y<=Math.min(t.a.y,t.b.y)+10||y>=Math.max(t.a.y,t.b.y)-10)continue;
    const hops=bridges.get(s.id)??new Map(),xs=hops.get(s.i)??[];
    xs.push(x);hops.set(s.i,xs);bridges.set(s.id,hops);
   }
  }
  const routeBounds=sheet.elements.filter(e=>e.kind==='connector'&&shown(e)&&e.connection&&['manual','curve','orthogonal','auto'].includes(e.connection.mode)&&e.connection.waypoints.length&&((hiddenBy.get(e.from)??e.from)!==(hiddenBy.get(e.to)??e.to))&&(shapeMap.has(e.from)||groups.has(hiddenBy.get(e.from)??e.from))&&(shapeMap.has(e.to)||groups.has(hiddenBy.get(e.to)??e.to))).flatMap(e=>e.connection.waypoints.map(p=>({...p,w:1,h:1})));
  const effects=shapes.flatMap(e=>{const a=e.appearance;if(!a?.shadow&&!a?.halo)return [];const b=e.geometry,pad=Math.max((a.strokeWidth??2)/2,...[a.shadow,a.halo].filter(Boolean).map(v=>v.radius*2+Math.max(Math.abs(v.dx??0),Math.abs(v.dy??0))+16));return [{x:b.x-pad,y:b.y-pad,w:b.w+2*pad,h:b.h+2*pad}];});
  const boxes=[...shapeMap.values(),...groups.values(),...routeBounds,...lanes,...sheet.elements.filter(shown).map(e=>['visual','component','rasterImage'].includes(e.kind)&&validBox(e.geometry)?e.geometry:extraBox(e)).filter(Boolean),...(sheet.page?[{x:0,y:0,...sheet.page}]:[])];
  const legend=sheet.legendConfig?.visible?legendRows(project,sheet):[];const lp=sheet.legendConfig?.position??{x:0,y:0};
  const legendCols=Math.min(sheet.legendConfig?.columns??(legend.length>10?2:1),Math.max(1,legend.length)),legendRowsPerCol=Math.ceil(Math.min(legend.length,200)/legendCols),legendW=248*legendCols,legendH=40+legendRowsPerCol*22;
  const areaFor=extra=>boundsOf([boundsOf([...boxes,...extra])??{x:0,y:0,w:1000,h:650},...(legend.length?[{...lp,w:legendW,h:legendH}]:[])]);
  const screenArea=areaFor([]),exportArea=effects.length?areaFor(effects):screenArea;
  return {warnings,layers,items,facts,getLabel,shown,hiddenBy,groups,shapes,shapeMap,byLayer,shapesByLayer,hubIds,obstaclesIn,localObstacles,parallelSlots,planned,lanes,bridges,codes,joints,screenArea,exportArea,legend,lp,legendRowsPerCol,legendW,legendH,routeCache:new Map()};
}
// Safe static SVG shared by preview and export. No external URLs or embedded resource bytes.
export function renderSheet(project,sheetId,{onCaption,target='screen',selection=[],measure=s=>Array.from(s).length*7.5,viewport,onlineRaster,boundsOnly=false,pixelsPerUnit,geoLabelExclusions,componentContext={depth:0,budget:{count:12,chars:5000000}},skipFrame=false,geoSnapshot,geoSnapshots}={}){
  const immutable=isHistorySnapshot(project);if(!immutable)validateProject(project);const sheet=project.sheets.find(s=>s.id===sheetId);if(!sheet)throw Error('Unknown sheet');
  geoSnapshot??=geoSnapshots?.[sheetId];
  if(target==='export'&&sheet.slideFrame&&!skipFrame)return renderSlideFrame(project,sheet,{measure,viewport,boundsOnly,componentContext,geoSnapshot,geoSnapshots});
  if(sheet.module==='TIME')return renderTime(project,sheet,{target,selection,viewport,boundsOnly,measure});
  if(sheet.module==='GEO')return renderGeo(project,sheet,{target,selection,viewport:target==='export'&&geoSnapshot?geoSnapshot.viewport:viewport,onlineRaster:target==='export'&&geoSnapshot?geoSnapshot.tiles:onlineRaster,boundsOnly,pixelsPerUnit,measure,geoLabelExclusions,exportVisible:target==='export'&&!!geoSnapshot});
  const recent=immutable?recentScenes.get(project):undefined;
  const scene=recent?.sheet===sheet?recent.scene:prepareScene(project,sheet);
  if(immutable&&recent?.sheet!==sheet)recentScenes.set(project,{sheet,scene});
  const {warnings:baseWarnings,layers,items,facts,getLabel,shown,hiddenBy,groups,shapes,shapeMap,byLayer,shapesByLayer,hubIds,obstaclesIn,localObstacles,parallelSlots,planned,lanes,bridges,codes,joints,screenArea,exportArea,legend,lp,legendRowsPerCol,legendW,legendH,routeCache}=scene;
  const warnings=[...baseWarnings],defs=[],parts=[],edgeHandles=[];
  const area=target==='export'?exportArea:screenArea;
  // Indexed occupied caption rectangles avoid quadratic label collisions.
  const captionBins=new Map(),cell=220;
  function captionCells(b){const keys=[];for(let x=Math.floor(b.x/cell);x<=Math.floor((b.x+b.w)/cell);x++)for(let y=Math.floor(b.y/cell);y<=Math.floor((b.y+b.h)/cell);y++)keys.push(x+','+y);return keys;}
  function registerCaption(b,id){if(!b.lane)onCaption?.(b,id);for(const key of captionCells(b)){const list=captionBins.get(key)??[];list.push(b);captionBins.set(key,list);}}
  for(const lane of lanes)if(lane.w+lane.h<60000)registerCaption(lane);
  function captionObstacles(b){const nearby=new Set();for(const key of captionCells(b))for(const g of captionBins.get(key)??[])nearby.add(g);return [...obstaclesIn(b.x,b.y,b.x+b.w,b.y+b.h),...nearby];}
  if(sheet.page&&target==='export'&&(area.x<0||area.y<0||area.x+area.w>sheet.page.w||area.y+area.h>sheet.page.h))warnings.push('Objects outside page will be clipped');
  const frame=sheet.printFrame&&!sheet.slideFrame?frameBounds(exportArea,sheet.printFrame):null;
  const g=viewport??frame??(sheet.page&&target==='export'?{x:0,y:0,...sheet.page}:{x:area.x-80,y:area.y-80,w:Math.max(600,area.w+160),h:Math.max(400,area.h+160)});if(!validViewport(g))throw Error('Invalid viewport');
  if(boundsOnly)return {bounds:g,warnings};
  const bg=backgroundPaint('aatlas',sheet.backgrounds,target);defs.push(bg.defs);
  let seq=0;const next=()=>`aatlas-${++seq}`;const editor=target==='screen';
  const selectedIds=new Set(selection);
  const compact=e=>editor&&Number.isFinite(pixelsPerUnit)&&!selectedIds.has(e.id)&&(e.geometry.w*pixelsPerUnit<24||e.geometry.h*pixelsPerUnit<12)&&!e.appearance?.halo&&!e.appearance?.shadow;
  const tiny=g=>Math.max(g.w,g.h)*pixelsPerUnit<12;
  // A plain shape's label is clipped to its outline. Never cull filtered shapes,
  // selected shapes, or export paint. Allow stroke joins and a generous margin.
  const inView=e=>{if(!editor||!viewport||e.appearance?.halo||e.appearance?.shadow||selectedIds.has(e.id))return true;const b=e.geometry,pad=64;return b.x+b.w+pad>=g.x&&b.x-pad<=g.x+g.w&&b.y+b.h+pad>=g.y&&b.y-pad<=g.y+g.h;};
  const disjoint=(left,top,right,bottom)=>right+100<g.x||left-100>g.x+g.w||bottom+100<g.y||top-100>g.y+g.h;
  const groupDepth=e=>{let n=0;while(e.parentGroupId){n++;e=items.get(e.parentGroupId);}return n;};
  const selectAttrs=e=>editor?{'data-element':e.id,'data-kind':e.kind}:{};
  if(frame&&editor)parts.push(box(frame,{fill:'none',stroke:'#7990a2','stroke-dasharray':'9 5','pointer-events':'none'}));
  if(sheet.page)parts.push(box({x:0,y:0,...sheet.page},{fill:'none',stroke:editor?'#8da5b7':'none'}));
  // LINK uses a global foreground pass so a later edge layer cannot obscure names.
  const cardLayers=[];
  for(const l of sheet.layers){if(!l.visible||opacity(l.opacity)===0)continue;const layer=[],members=byLayer.get(l.id)??[];
    for(const e of members.filter(e=>shown(e)&&e.kind==='rasterImage'))layer.push(renderMedia(e,editor,selectedIds.has(e.id)));
    for(const e of members.filter(e=>shown(e)&&extraBox(e)).sort((a,b)=>planOrder(a)-planOrder(b)))layer.push(renderExtra(e,sheet,editor,selectedIds.has(e.id)));
    for(const e of members.filter(e=>groups.has(e.id)).sort((a,b)=>groupDepth(a)-groupDepth(b))){const b=groups.get(e.id),c=e.container;layer.push(`<g${attrs(selectAttrs(e))}>${box(b,{rx:c?.radius??8,fill:c?.fill??'#edf3f7','fill-opacity':c?.opacity??.35,stroke:c?.stroke??'#829bad','stroke-dasharray':c?'none':'5 4'})}${label(b.x+10,b.y+18,(e.collapsed?'▸ ':'')+getLabel(e).slice(0,100),{fill:'#233b51','font-weight':600})}</g>`);}
    for(const e of members.filter(e=>e.kind==='connector'&&shown(e))){const aId=hiddenBy.get(e.from)??e.from,bId=hiddenBy.get(e.to)??e.to;if(aId===bId)continue;const a=shapeMap.get(aId)??groups.get(aId),b=shapeMap.get(bId)??groups.get(bId);if(!a||!b)continue;
      const cull=editor&&viewport&&!selectedIds.has(e.id)&&!selectedIds.has(e.from)&&!selectedIds.has(e.to);
      let connection=e.connection;
      if(connection&&(aId!==e.from||bId!==e.to))connection={...connection,...(aId!==e.from?{start:undefined}:{}),...(bId!==e.to?{end:undefined}:{})};
      const slot=parallelSlots.get(e.id);if(slot)connection=parallelConnection(a,b,connection,slot.index,slot.count,slot.reverse);
      const automatic=['auto','orthogonal'].includes(connection?.mode??'auto');
      const stops=connection?.waypoints??[];
      let cached=routeCache.get(e.id),obs;
      if(!cached){
        obs=automatic?localObstacles(a,b,aId,bId,stops):[];
        const envelope=automatic&&!stops.length?[a,b,...obs]:null;
        cached={envelope:envelope&&[Math.min(...envelope.map(o=>o.x))-16,Math.min(...envelope.map(o=>o.y))-16,Math.max(...envelope.map(o=>o.x+o.w))+16,Math.max(...envelope.map(o=>o.y+o.h))+16]};
        if(immutable&&routeCache.size<12000)routeCache.set(e.id,cached);
      }
      if(cull&&cached.envelope&&disjoint(...cached.envelope))continue;
      let routed=cached.routed;
      if(!routed){
        obs??=automatic?localObstacles(a,b,aId,bId,stops):[];
        const ak=groups.has(aId)?'rect':kind(items.get(aId)),bk=groups.has(bId)?'rect':kind(items.get(bId));
        const path=planned.get(e.id);
        routed=path?{ok:true,points:path,start:path[0],end:path.at(-1)}:connectionRoute(a,ak,b,bk,connection,obs);
        if(!path&&automatic&&routed.ok){
          // A long detour can extend outside its original spatial query.
          // Verify against every obstacle along the actual path, then retry once.
          const p=routed.points,x0=Math.min(...p.map(v=>v.x))-8,y0=Math.min(...p.map(v=>v.y))-8,x1=Math.max(...p.map(v=>v.x))+8,y1=Math.max(...p.map(v=>v.y))+8;
          const encountered=obstaclesIn(x0,y0,x1,y1,aId,bId);
          if(!routeClear(p,encountered,8)){
            routed=connectionRoute(a,ak,b,bk,connection,[...new Set([...obs,...encountered])]);
            if(routed.ok){const q=routed.points,all=obstaclesIn(Math.min(...q.map(v=>v.x))-8,Math.min(...q.map(v=>v.y))-8,Math.max(...q.map(v=>v.x))+8,Math.max(...q.map(v=>v.y))+8,aId,bId);if(!routeClear(q,all,8))routed={...routed,ok:false};}
          }
        }
        cached.routed=routed;
        const p=routed.points;
        cached.bounds=[Math.min(...p.map(v=>v.x)),Math.min(...p.map(v=>v.y)),Math.max(...p.map(v=>v.x)),Math.max(...p.map(v=>v.y))];
      }
      const {start,end}=routed,points=routed.points;if(cull&&disjoint(...cached.bounds))continue;
      if(!routed.ok)warnings.push('Route fallback: '+e.id);
      const radius=e.appearance?.bendRadius,d=planned.has(e.id)?bridgePath(points,bridges.get(e.id)):connectionPath(points,radius==null?connection?.mode==='curve':radius>0,radius??28),tip=points.at(-2)??start,tail=points[1]??end,theta=Math.atan2(end.y-tip.y,end.x-tip.x)*180/Math.PI,thetaStart=Math.atan2(start.y-tail.y,start.x-tail.x)*180/Math.PI;
      const relation=e.fact?.kind==='relation'?facts.get('relation:'+e.fact.id):null,stroke=safeColor(e.style?.stroke??e.legacy?.stroke,'#46677e'),arrow=connection?.arrow??(e.legacy?.arrow===false||relation?.direction==='undirected'?'none':'end');
      const edgeWidth=e.appearance?.strokeWidth??2.2,edgeDash=e.appearance?.dash;const caption=codes.get(e.id)??getLabel(e);
      if(cull&&(pixelsPerUnit<.22||tiny(a)&&tiny(b)&&!caption)){
        if(sheet.module==='LINK'&&caption&&pixelsPerUnit>0){
          layer.push(`<g${attrs({...selectAttrs(e),opacity:opacity(e.style?.opacity)})}><path${attrs({d,fill:'none',stroke:'transparent','stroke-width':7,'vector-effect':'non-scaling-stroke'})}/><path${attrs({d,fill:'none',stroke,'stroke-width':Math.max(edgeWidth,.75/pixelsPerUnit)})}/></g>`);
          continue;
        }
        layer.push(`<path${attrs({...selectAttrs(e),d,fill:'none',stroke,opacity:opacity(e.style?.opacity),'stroke-width':edgeWidth})}/>`);
        continue;
      }
      const arrowAt=(p,angle,neighbor,kind='triangle')=>{
        const scale=Math.max(.15,Math.min(6,Math.max(.75,edgeWidth/2.2)*(e.appearance?.tipSize??100)/100,Math.hypot(neighbor.x-p.x,neighbor.y-p.y)/12));
        const open=kind==='bar'||kind==='chevron',border=open||kind==='hollow';
        return '<path'+attrs({d:tipPaths[kind],fill:open?'none':border?'#ffffff':stroke,...(border?{stroke,'stroke-width':1.6,'stroke-linejoin':'round'}:{}),transform:'translate('+p.x+' '+p.y+') rotate('+angle+') scale('+scale+')'})+'/>';
      };
      const editing=editor&&selectedIds.has(e.id)&&aId===e.from&&bId===e.to;
      const joint=joints.get(e.id);
      if(joint)layer.push('<circle'+attrs({cx:joint.x,cy:joint.y,r:Math.max(3,edgeWidth),fill:stroke,'pointer-events':'none'})+'/>');
      const hit=editor?`<path${attrs({d,fill:'none',stroke:'transparent','stroke-width':12,'vector-effect':'non-scaling-stroke','pointer-events':'stroke'})}/>`:'';
      layer.push(`<g${attrs({...selectAttrs(e),opacity:opacity(e.style?.opacity),...(editing?{'data-route-points':JSON.stringify(points)}:{}),...(editor&&!routed.ok?{'data-routing-fallback':'true'}:{})})}>${codes.has(e.id)?'<title>'+esc(getLabel(e))+'</title>':''}${hit}<path${attrs({d,fill:'none',stroke,'stroke-width':editing?Math.max(3,edgeWidth):edgeWidth,'stroke-linecap':'round','stroke-linejoin':'round',...(!routed.ok&&editor?{'stroke-dasharray':'5 4'}:edgeDash==='dash'?{'stroke-dasharray':'8 5'}:edgeDash==='dot'?{'stroke-dasharray':'2 4'}:edgeDash==='solid'?{}:(relation&&relation.confidence!=='confirmed'||!routed.ok&&editor)?{'stroke-dasharray':'5 4'}:{})})}/>${['start','both'].includes(arrow)?arrowAt(start,thetaStart,tail,e.appearance?.tipStart):''}${['end','both'].includes(arrow)?arrowAt(end,theta,tip,e.appearance?.tipEnd):''}${connectionLabel(points,caption,relation?.confidence,relation?.confidenceScore,{measure,viewport:g,obstacles:b=>captionObstacles(b).filter(o=>!o.lane||o.id!==e.id),register:registerCaption,warnings,id:e.id,paint:e.appearance,extended:planned.has(e.id)})}</g>`);
      if(editing&&!l.locked){
        const z=Number.isFinite(pixelsPerUnit)&&pixelsPerUnit>0?pixelsPerUnit:1;
        const handle=(p,name,fill='#ffffff')=>`<circle${attrs({cx:p.x,cy:p.y,r:5/z,fill,stroke:'#a47a36','stroke-width':1.6/z,'data-edge-id':e.id,'data-edge-handle':name})}/>`;
        edgeHandles.push(handle(start,'start','#f3ddaa'),handle(end,'end','#f3ddaa'));
        const custom=['manual','curve'].includes(connection?.mode),bends=custom?connection.waypoints:points.slice(1,-1);
        bends.forEach((p,i)=>edgeHandles.push(handle(p,'bend:'+i)));
        if(custom)for(let i=1;i<bends.length;i++){const u=bends[i-1],v=bends[i];if(Math.hypot(u.x-v.x,u.y-v.y)*z>30)edgeHandles.push(handle({x:(u.x+v.x)/2,y:(u.y+v.y)/2},'segment:'+(i-1),'#d7e7ea'));}
      }
    }
    const cardStart=layer.length;
    for(const original of shapesByLayer.get(l.id)??[]){
      const e=layoutCard(original);
      if(!inView(e))continue;const b=e.geometry,k=kind(e),pid=next(),style={fill:safeColor(e.style?.fill,'#dbe8f0'),stroke:safeColor(e.style?.stroke,'#315b71'),opacity:1};
      const hubMark=sheet.module==='LINK'&&hubIds.has(e.id)&&!e.appearance?.halo&&k!=='text'&&(!editor||b.w*pixelsPerUnit>35)
        ?shape({x:b.x-7,y:b.y-7,w:b.w+14,h:b.h+14},k,{fill:'none',stroke:'#b68b45','stroke-width':2.3,'stroke-opacity':.68,'pointer-events':'none'}):'';
      const z=pixelsPerUnit;
      const titlePx=(e.appearance?.fontSize??14)*z;
      // Only expose user-selected fields, and only inside the editor.
      // A simplified export must not contain a hidden copy of the details.
      const hint=()=>{
       const name=String(getLabel(e));
       if(!editor||original.cardDisplay?.mode!=='detailed')return esc(name);
       const fact=original.fact?facts.get(original.fact.kind+':'+original.fact.id):undefined;
       const selected=new Set(original.cardDisplay.fields??[]);
       const lines=(fact?.cardFields??original.card?.fields??[]).filter(f=>selected.has(f.name)&&f.value).map(f=>f.name+': '+f.value);
       return esc([name,original.cardDisplay.summary,...lines].filter(Boolean).join('\n').slice(0,1400));
      };
      // Keep small sheets editable at fit-to-window zoom, including unselected cards.
      const overview=e.cardDisplay?.mode!=='minimal'&&(shapes.length>12||(!e.photo&&(e.cardDisplay?.mode!=='detailed'||titlePx<6)))&&sheet.module==='LINK'&&editor&&z>0&&z<1&&!selectedIds.has(e.id)&&
       DETAILED_CARD_SHAPES.includes(k)&&(titlePx<12||b.w*z<160&&shapes.length>=80);
      if(overview){
        const title=String(getLabel(e)).slice(0,500);
        const content=overviewTitle(e,b,title,z,measure,style.fill);
        layer.push(`<g${attrs({...selectAttrs(e),'data-card-view':'overview','aria-label':title,opacity:opacity(e.style?.opacity)})}><title>${hint()}</title>${hubMark}${shape(b,k,{fill:style.fill,stroke:style.stroke})}${content}</g>`);
        continue;
      }
      if(e.cardDisplay?.mode==='minimal'&&DETAILED_CARD_SHAPES.includes(k)){
        const lowDetail=editor&&!selectedIds.has(e.id)&&Number.isFinite(pixelsPerUnit)&&pixelsPerUnit>0&&Math.min(b.w,b.h)*pixelsPerUnit<56;
        const content=minimalCard(e,b,pid,String(getLabel(e)).slice(0,500),measure,editor,defs,warnings,lowDetail,pixelsPerUnit);
        layer.push(`<g${attrs({...selectAttrs(e),'data-card-view':'minimal',opacity:opacity(e.style?.opacity)})}>${editor?shape(b,k,{fill:'transparent',stroke:'none'}):''}${content}</g>`);
        continue;
      }
      if(compact(e)&&k!=='text'){layer.push(shape(b,k,{...selectAttrs(e),fill:style.fill,stroke:style.stroke,opacity:opacity(e.style?.opacity)}));continue;}
      const band=e.appearance?.stripe??'none',side=band==='left'||band==='right';
      const thick=Math.min(7,b.w*.045,b.h*.065);
      const stripe=band==='none'?'':box({x:b.x+(band==='right'?b.w-thick:0),y:b.y+(band==='bottom'?b.h-thick:0),w:side?thick:b.w,h:side?b.h:thick},{fill:safeColor(e.style?.stroke,'#345871'),'pointer-events':'none'});
      const paint=shapePaint(pid,style,e.appearance??{},b);defs.push(paint.defs);
      if(e.cardDisplay?.mode==='detailed'&&DETAILED_CARD_SHAPES.includes(k)&&b.w>=230&&b.h>=140){
        const clip=pid+'-detail';
        const fact=e.fact?facts.get(e.fact.kind+':'+e.fact.id):undefined;
        defs.push(`<clipPath id="${clip}">${shape(b,k,{})}</clipPath>`);
        const content=detailedCard(e,b,pid,String(getLabel(e)).slice(0,500),fact,measure,editor,defs,warnings,editor&&original.layoutDetail?hint():undefined);
        layer.push(`<g${attrs({...selectAttrs(e),'data-card-view':'detailed',opacity:opacity(e.style?.opacity)})}>${hubMark}${shape({...b,x:b.x+1,y:b.y+3},k,{fill:'#142b40',stroke:'none',opacity:.075,'pointer-events':'none'})}${shape(b,k,paint.attrs)}<g clip-path="url(#${clip})">${content}${stripe}</g></g>`);
        continue;
      }
      if(e.cardDisplay?.mode==='detailed')warnings.push('Card detailed layout unavailable: '+e.id);
      if(e.cardDisplay?.mode==='minimal')warnings.push('Card minimal layout unavailable: '+e.id);
      const photo=e.photo,{avatar,size,shift,left,width,height}=compactCardLayout(e,b);
      const fontSize=e.appearance?.fontSize??14,fontWeight=e.appearance?.fontWeight??600,lineHeight=fontSize*(e.appearance?.lineSpacing??1.28);
      const align=e.appearance?.textAlign&&e.appearance.textAlign!=='auto'?e.appearance.textAlign:avatar?'start':'middle';
      const textX=left+shift+width*(align==='middle'?.5:align==='end'?1:0);
      const cap=Math.max(0,Math.floor(height/lineHeight));
      const fit=boundedText(String(getLabel(e)).slice(0,10000),width,fontMeasure(measure,fontSize,fontWeight),cap);
      if(fit.overflow)warnings.push('Text overflow: '+e.id);
      const visibleLines=fit.lines,clip=pid+'-clip';defs.push(`<clipPath id="${clip}">${shape(b,k==='text'?'rect':k,{})}</clipPath>`);
      let image='';if(photo){const data=editor?photo.data:pngForExport(photo.data);const g=avatar?{x:left,y:b.y+(b.h-size)/2,w:size,h:size}:b;const photoClip=pid+'-photo';if(avatar)defs.push(`<clipPath id="${photoClip}">${box(g,{rx:e.appearance?.photoRadius!=null?size*e.appearance.photoRadius/100:Math.min(8,size/5)})}</clipPath>`);image=`<image${attrs({...photoBox(e,g),href:data,...(avatar?{'clip-path':'url(#'+photoClip+')'}:{}),'pointer-events':'none'})}/>`;if(!avatar)image+=box(b,{fill:'#000000',opacity:.48,'pointer-events':'none'});}
      const title=k==='image'?'[Зображення]':null,ink=photo&&!avatar?'#ffffff':safeColor(e.style?.ink,'#172d3f');
      const contour=k==='text'&&!photo?(sheet.module==='LINK'
        ?{stroke:contrastOutline(ink),'stroke-width':Math.min(4,fontSize*.18),'stroke-linejoin':'round','paint-order':'stroke fill'}
        :textContour(ink,sheet.backgrounds,target,fontSize)):{};
      layer.push(`<g${attrs({...selectAttrs(e),'data-card-view':'compact',opacity:opacity(e.style?.opacity)})}><title>${hint()}</title>${hubMark}${['rect','round','person'].includes(k)&&!e.appearance?.shadow&&!e.appearance?.halo?shape({...b,x:b.x+1,y:b.y+3},k,{fill:'#142b40',stroke:'none',opacity:.075,'pointer-events':'none'}):''}${shape(b,k,paint.attrs)}<g clip-path="url(#${clip})">${image}${stripe}${(title?[title]:visibleLines).map((s,i,all)=>label(textX,b.y+b.h/2+(i-(all.length-1)/2)*lineHeight+fontSize*.34,s,{'text-anchor':align,fill:ink,'font-weight':fontWeight,'font-size':fontSize,...fontExtras(e.appearance,editor),...contour})).join('')}</g></g>`);
    }
    if(sheet.module==='LINK'&&layer.length>cardStart)
      cardLayers.push('<g opacity="'+opacity(l.opacity)+'">'+layer.splice(cardStart).join('')+'</g>');
    for(const e of members.filter(e=>e.kind==='visual' &&shown(e))){layer.push(renderVisual(e,editor,selectedIds.has(e.id),next()));warnings.push(...visualWarnings(e));}
    for(const e of members.filter(e=>e.kind==='component'&&shown(e))){
      const b=e.geometry;if(!validBox(b)){warnings.push('Unsupported component frame: '+e.id);continue;}
      const title=(e.label||'Компонент')+' · '+(e.mode==='live'?'LIVE':'SNAPSHOT');let image='';
      try{const {depth,budget}=componentContext;if(depth>=3||budget.count--<=0||budget.chars<=0)throw Error('Component rendering limit');const p=e.mode==='live'?project:e.snapshot.project,id=e.mode==='live'?e.sheetId:p.sheets[0].id;const r=renderSheet(p,id,{target:'export',measure,geoSnapshots:e.mode==='live'?geoSnapshots:undefined,componentContext:{depth:depth+1,budget}});budget.chars-=r.svg.length;if(budget.chars<0)throw Error('Component byte limit');const data='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(r.svg);image=`<image${attrs({x:b.x+5,y:b.y+29,width:b.w-10,height:b.h-34,href:data,preserveAspectRatio:e.fit==='cover'?'xMidYMid slice':'xMidYMid meet'})}/>`;for(const w of r.warnings.slice(0,20))warnings.push('Component '+e.id+': '+w);}
      catch(err){warnings.push('Component '+e.id+': '+err.message);image=label(b.x+10,b.y+54,'Перегляд недоступний',{fill:'#8a3d3d'});}
      layer.push(`<g${attrs(selectAttrs(e))}>${box(b,{rx:5,fill:'#ffffff',stroke:selectedIds.has(e.id)&&editor?'#0d9b9f':safeColor(e.border,'#829bad'),'stroke-width':2})}${label(b.x+10,b.y+19,title.slice(0,100),{fill:'#233b51','font-weight':600})}${image}</g>`);
    }
    parts.push(`<g opacity="${opacity(l.opacity)}">${layer.join('')}</g>`);
  }
  for(const cards of cardLayers)parts.push(cards);
  if(sheet.module==='PLAN')for(const e of sheet.elements.filter(e=>shown(e)&&e.kind==='planMark'&&e.mark==='room'))parts.push('<g opacity="'+opacity(layers.get(e.layerId).opacity)+'">'+renderPlanCaption(e,sheet,editor)+'</g>');
  if(legend.length){const rows=legend.slice(0,200),look=sheet.legendConfig;parts.push(`<g>${box({...lp,w:legendW,h:legendH},{rx:7,fill:look.fill??'#ffffff',stroke:look.stroke??'#94a7b7'})}${label(lp.x+12,lp.y+23,look.title??'Легенда',{'font-weight':700,fill:look.ink??'#142b40'})}${rows.map((r,i)=>{const x=lp.x+248*Math.floor(i/legendRowsPerCol),y=lp.y+43+(i%legendRowsPerCol)*22,c=safeColor(r.color??(r.dimension==='color'?r.label:undefined),'#6d879c');const icon=r.symbol==='line'||r.symbol==='connector'||r.label==='connector'?`<path d="M ${x+11} ${y-5} h 15" stroke="${c}" stroke-width="2.5" stroke-linecap="round"/>`:r.symbol==='pin'?`<circle cx="${x+18}" cy="${y-6}" r="5" fill="${c}" stroke="#718187"/>`:box({x:x+12,y:y-11,w:12,h:12},{rx:2,fill:c,stroke:'#a1afb8'});return icon+label(x+32,y,r.label.slice(0,26)+(r.count!==undefined?' · '+r.count:''),{'font-size':12,fill:look.ink??'#223b50'});}).join('')}</g>`);if(legend.length>200)warnings.push('Legend truncated');}
  if(editor)for(const id of selection){const b=shapeMap.get(id)??groups.get(id);if(b)parts.push(`<g pointer-events="none" data-editor="true">${box({x:b.x-4,y:b.y-4,w:b.w+8,h:b.h+8},{fill:'none',stroke:'#0d9b9f','stroke-width':2,'stroke-dasharray':'6 3'})}</g>`);}
  if(editor&&edgeHandles.length)parts.push('<g data-editor="true">'+edgeHandles.join('')+'</g>');
  const paper=editor&&!sheet.page&&!sheet.backgrounds?.screen?{'data-editor-paper':'true'}:{};
  return {branches:joints.size,contentBounds:exportArea,svg:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${g.x} ${g.y} ${g.w} ${g.h}" width="${g.w}" height="${g.h}"><defs>${defs.join('')}</defs>${box(g,{fill:bg.fill,...paper})}${parts.join('')}</svg>`,bounds:g,warnings};
}

function renderSlideFrame(project,sheet,{measure,viewport,boundsOnly,componentContext,geoSnapshot,geoSnapshots}){
 const f=sheet.slideFrame,t=SLIDE_THEMES[f.theme],frame={x:0,y:0,w:f.w,h:f.h},area=slideLayout(f),v=viewport??frame;
 if(!validViewport(v))throw Error('Invalid slide viewport');
 const raw=renderSheet(project,sheet.id,{target:'export',measure,boundsOnly,componentContext,skipFrame:true,geoSnapshot,geoSnapshots});
 const scale=Math.min(area.w/raw.bounds.w,area.h/raw.bounds.h),warnings=[...raw.warnings];
 if(!['GEO','TIME'].includes(sheet.module)&&scale*12<10)warnings.push('Slide: small text after fitting; split or simplify the composition');
 const m=f.margin,head=area.y-m,foot=f.h-m-area.y-area.h;
 function block(text,y,height,preferred,min,weight,color,name){
  if(!text)return '';
  let size=Math.min(preferred,Math.max(min,Math.floor(height/1.18))),fit,step;
  while(size>=min){
   step=size*1.18;fit=boundedText(text,area.w,fontMeasure(measure,size,weight),Math.floor(height/step));
   if(!fit.overflow||size===min)break;size--;
  }
  if(fit.overflow)warnings.push('Slide: '+name+' overflow; shorten the text');
  return fit.lines.map((line,i)=>label(m,y+size+i*step,line,{'font-size':size,'font-weight':weight,fill:color})).join('');
 }
 const headerHeight=Math.max(0,head-15),titleHeight=f.title?(f.subtitle?Math.round(headerHeight*.64):headerHeight):0;
 const title=block(f.title,m,titleHeight,34,12,700,t.ink,'title');
 const subtitle=block(f.subtitle,m+titleHeight,headerHeight-titleHeight,18,10,400,t.muted,'subtitle');
 const footer=block(f.footer,area.y+area.h+4,Math.max(0,foot-4),15,9,400,t.muted,'footer');
 if(boundsOnly)return {bounds:frame,warnings};
 const nested=raw.svg.replace(/^<svg\b[^>]*>/,`<svg x="${area.x}" y="${area.y}" width="${area.w}" height="${area.h}" viewBox="${raw.bounds.x} ${raw.bounds.y} ${raw.bounds.w} ${raw.bounds.h}" preserveAspectRatio="xMidYMid meet">`);
 const chrome=box(frame,{fill:t.paper})+title+subtitle+(head?box({x:m,y:area.y-9,w:area.w,h:2},{fill:t.accent}):'')+footer;
 return {svg:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${v.x} ${v.y} ${v.w} ${v.h}" width="${v.w}" height="${v.h}">${chrome}${nested}</svg>`,bounds:frame,warnings};
}
