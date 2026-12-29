import {fontExtras} from './text-selection.mjs';
import {pngForExport} from './media.mjs';
import {timeline,timelineDensity,compareTimelinePeriods,timelineRange,clipTimelineBounds,timelineTicks,formatTimelineTick} from './time-structure.mjs';
import {backgroundPaint} from './appearance.mjs';
import {boundedText,fontMeasure} from './text-fit.mjs';
const esc=s=>String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'�').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const clip=(s,n)=>s.length>n?s.slice(0,n-1)+'…':s;
const displayInstant=value=>value.replace('T',' ');
const dateLines=d=>d.kind==='unknown'?['Дата невідома']:[(d.kind==='approximate'?'≈ ':'')+displayInstant(d.start),...(d.end?['→ '+displayInstant(d.end)]:[])];
const dateLabel=d=>d.kind==='unknown'?'Дата невідома':displayInstant(d.start)+(d.end?' — '+displayInstant(d.end):'')+(d.kind==='approximate'?' · приблизно':'');
const defaultMeasure=t=>Array.from(t).length*7.5;
const certainty={confirmed:['Підтверджено','#e1efe5','#24533a'],hypothesis:['Гіпотеза','#f6e7ca','#674819'],disputed:['Спірне','#f0dfe4','#703644'],unverified:['Неперевірено','#e7ebf1','#405570']};
function text(x,y,t,size=14,fill='#20384b',weight=400,anchor='start',style={}){
 const attrs=Object.entries(fontExtras(style,!!style.editor,style.part)).map(([k,v])=>' '+k+'="'+esc(v)+'"').join('');
 const family=style.fontFamily?'':' font-family="Segoe UI, Arial, sans-serif"';
 return `<text x="${x}" y="${y}"${family}${attrs} font-size="${style.size??size}" fill="${esc(style.ink??fill)}" font-weight="${style.weight??weight}" text-anchor="${anchor}">${esc(t)}</text>`;
}
function eventFonts(s,editor){
 const views=new Map(s.elements.map(e=>[e.id,e]));
 return id=>{
  const e=views.get(id),a=e?.appearance??{},small=s.timelineView==='lanes';
  const part=(part,size)=>({part,editor,size,...a.cardText?.find(t=>t.part===part)});
  return {title:{...a,part:'title',editor,size:a.fontSize??(small?14:16),weight:a.fontWeight??700,ink:e?.style?.ink},
   person:part('summary',small?11:12),cat:part('category',small?10:12),date:part('field:date',small?10:12),
   cert:part('badge',10),src:part('sources',small?10:11)};
 };
}
function rect(x,y,w,h,fill,stroke='none',rx=8){return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}"/>`;}
function validateViewport(v){if(![v.x,v.y,v.w,v.h].every(Number.isFinite)||v.w<=0||v.h<=0)throw Error('Invalid viewport');}
function photoMarkup(f,r,x,y,w,h,editor,defs){
 if(!f.photoData)return '';
 const id='event-photo-'+esc(r.id);defs.push('<clipPath id="'+id+'">'+rect(x,y,w,h,'#fff','none',7)+'</clipPath>');
 return '<image x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" preserveAspectRatio="xMidYMid slice" clip-path="url(#'+id+')" href="'+esc(editor?f.photoData:pngForExport(f.photoData))+'" pointer-events="none"/>';
}
function tickMarks(range,tx,top,bottom,{measure=defaultMeasure,count=5,axis=false}={}){
 if(!range)return '';
 const ticks=timelineTicks(range,count),metric=fontMeasure(measure,11,600),out=[];let previous=-Infinity;
 for(const [i,t] of ticks.entries()){
  const x=tx(t.value),anchor=i===0?'start':i===ticks.length-1?'end':'middle',w=metric(t.label),left=anchor==='start'?x:anchor==='end'?x-w:x-w/2;
  const last=ticks.at(-1),lastLeft=tx(last.value)-metric(last.label);
  if(left>=previous+9&&(i===0||i===ticks.length-1||left+w+9<=lastLeft)){out.push(text(x,top,t.label,11,'#526879',600,anchor));previous=left+w;}
  out.push(axis?`<circle cx="${x}" cy="${bottom}" r="3" fill="#435e72"/>`:`<line x1="${x}" x2="${x}" y1="${top+10}" y2="${bottom}" stroke="#dce4ea"/>`);
 }
 return out.join('');
}
function intervalMark(r,range,tx,y,color,{height=10}={}){
 const b=clipTimelineBounds(r.bounds,range);if(!b)return '';
 const a=tx(b.start),z=tx(b.end),dash=r.event.date.kind==='approximate'?' stroke-dasharray="4 3"':'';
 const left=tx(range.start),right=tx(range.end);
 let out=z-a<3?`<circle cx="${a}" cy="${y}" r="${height/3}" fill="${color}"/>`:`<line x1="${a}" x2="${z}" y1="${y}" y2="${y}" stroke="${color}" stroke-width="${height}" stroke-linecap="round"${dash}/>`;
 if(b.before)out+=`<path d="M ${left+5} ${y-5} L ${left} ${y} L ${left+5} ${y+5}" fill="none" stroke="${color}" stroke-width="2" data-clipped="start"/>`;
 if(b.after)out+=`<path d="M ${right-5} ${y-5} L ${right} ${y} L ${right-5} ${y+5}" fill="none" stroke="${color}" stroke-width="2" data-clipped="end"/>`;
 return out;
}
export function renderTime(p,s,{target='screen',selection=[],viewport,boundsOnly=false,measure=defaultMeasure}={}){
 if(['density','compare'].includes(s.timelineView))return renderTimeSummary(p,s,{target,viewport,boundsOnly,measure});
 if(s.timelineView==='lanes')return renderLanes(p,s,{target,selection,viewport,boundsOnly,measure});
 const accents=new Map(s.elements.filter(e=>/^#[0-9a-f]{6}$/i.test(e.style?.stroke??'')).map(e=>[e.id,e.style.stroke]));
 const all=timeline(p,s,s.timelineSettings??{}),rows=all.slice(0,1000),warnings=all.length>rows.length?['Timeline display limited to 1000 events']:[],scaled=s.timelineView==='scale',editor=target==='screen';
 for(const e of s.elements)if(e.kind!=='time')warnings.push('Unsupported TIME element: '+e.id);
 const range=timelineRange(all,s.timelineSettings),tx=t=>455+650*(t-range.start)/range.span,names=new Map(p.entities.map(e=>[e.id,e.label]));
 const cardX=scaled?20:284,cardW=scaled?1120:850,head=scaled?32:300,defs=[],blocks=[];
 const fonts=eventFonts(s,editor);let nextY=120;
 for(const r of rows){
  const f=r.event,photoSize=f.photoData?(scaled?58:84):0,left=head+(photoSize?photoSize+12:0),width=(scaled?430:1114)-left;
  const st=fonts(r.id),step=v=>Math.ceil(v.size*1.25);
  const fit=boundedText(f.label,width,fontMeasure(measure,st.title.size,st.title.weight),3);
  const category=boundedText(f.category??'',width,fontMeasure(measure,st.cat.size,600),2);
  const participant=boundedText((f.participantIds??[]).map(id=>names.get(id)??id).join(', '),width,fontMeasure(measure,st.person.size,400),2);
  if(fit.overflow)warnings.push('Timeline title truncated: '+r.id);
  if(category.overflow||participant.overflow)warnings.push('Timeline metadata truncated: '+r.id);
  const cats=f.category?category.lines:[],people=f.participantIds?.length?participant.lines:[];
  const h=Math.max(scaled?112:106,photoSize+42,26+fit.lines.length*step(st.title)+cats.length*step(st.cat)+people.length*step(st.person)+Math.max(20,step(st.cert),step(st.src)),65+2*step(st.date));
  blocks.push({r,st,y:nextY,h,left,photoSize,title:fit.lines,cats,people});nextY+=h+14;
 }
 const bounds={x:0,y:0,w:1160,h:Math.max(300,nextY+24)},v=viewport??bounds,bg=backgroundPaint('atime',s.backgrounds,target);
 if(boundsOnly)return {bounds,warnings};validateViewport(v);
 const parts=[];
 if(rows.length||!editor)parts.push(text(32,38,s.name||'Хронологія',28,'#172d3f',700),text(32,64,all.length+' подій  ·  UTC для розрахунків',12,'#617687'),`<line x1="32" x2="1128" y1="77" y2="77" stroke="#d7e1e8"/>`);
 if(scaled&&range)parts.push(tickMarks(range,tx,90,nextY,{measure,count:5}));
 if(!scaled&&rows.length)parts.push(`<line x1="264" x2="264" y1="108" y2="${blocks.at(-1).y+24}" stroke="#a9bdc8" stroke-width="2"/>`);
 for(const {r,st,title,y,h,left,photoSize,cats,people} of blocks){
  const f=r.event,c=accents.get(r.id)??(/^#[0-9a-f]{6}$/i.test(f.color??'')?f.color:'#29758a'),active=editor&&selection.includes(r.id);
  if(viewport&&(y+h<v.y||y>v.y+v.h))continue;
  const attr=editor?` data-element="${esc(r.id)}" data-kind="time"`:'';
  let body=rect(cardX+1,y+3,cardW,h,'#eef2f5','none',11)+rect(cardX,y,cardW,h,active?'#fffbf1':'#ffffff',active?'#a47a36':'#cdd9e1',11)+rect(cardX,y+8,4,h-16,c,'none',2);
  const dates=dateLines(f.date);
  if(!scaled)body+=`<circle cx="264" cy="${y+24}" r="7" fill="${c}" stroke="#ffffff" stroke-width="3"/>`+dates.map((l,i)=>text(247,y+12+st.date.size+i*st.date.size*1.25,l,12,'#526879',600,'end',st.date)).join('');
  if(photoSize)body+=photoMarkup(f,r,head,y+13,photoSize,photoSize,editor,defs);
  let sub=y+10;
  for(const [lines,style,color,weight] of [[title,st.title,'#20384b',700],[cats,st.cat,c,600],[people,st.person,'#617687',400]]){
   for(const line of lines){sub+=style.size*1.25;body+=text(left,sub,line,style.size,color,weight,'start',style);}
  }
  const cert=certainty[f.confidence??'unverified'],sourceCount=f.sourceIds?.length??0,footerY=y+h-12;
  if(cert){const w=fontMeasure(measure,st.cert.size,600)(cert[0])+15;body+=rect(left,footerY-st.cert.size-2,w,st.cert.size+6,cert[1],'none',5)+text(left+7,footerY,cert[0],10,cert[2],600,'start',st.cert);}
  if(sourceCount)body+=text(scaled?430:cardX+cardW-14,footerY,sourceCount+' джерел',11,'#617687',400,'end',st.src);
  if(scaled){body+=dates.map((l,i)=>text(455,y+12+st.date.size+i*st.date.size*1.25,l,12,'#526879',600,'start',st.date)).join('');if(r.bounds&&range){const my=y+28+dates.length*st.date.size*1.25;body+=`<line x1="455" x2="1105" y1="${my}" y2="${my}" stroke="#c6d2da"/>`+intervalMark(r,range,tx,my,c);}}
  parts.push(`<g${attr} opacity="${r.opacity??1}"><title>${esc(f.label+' · '+dateLabel(f.date))}</title>${body}</g>`);
 }
 return {svg:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${v.x} ${v.y} ${v.w} ${v.h}" width="${v.w}" height="${v.h}"><defs>${bg.defs}${defs.join('')}</defs><rect x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="${bg.fill}"/>${parts.join('')}</svg>`,bounds,warnings};
}

/** Dates are encoded by dots on the common horizontal scale; cards may shift
 *  to avoid collisions. The leader preserves the actual date position. */
export function renderLanes(p,s,{target='screen',selection=[],viewport,boundsOnly=false,measure=defaultMeasure}={}){
 const accents=new Map(s.elements.filter(e=>/^#[0-9a-f]{6}$/i.test(e.style?.stroke??'')).map(e=>[e.id,e.style.stroke]));
 const all=timeline(p,s,s.timelineSettings??{}),rows=all.slice(0,1000),warnings=all.length>rows.length?['Timeline display limited to 1000 events']:[],editor=target==='screen';
 const range=timelineRange(all,s.timelineSettings),start=range?.start??0,end=range?.end??1,span=range?.span??1,ticks=timelineTicks(range,6);
 const groups=new Map();for(const r of rows){const key=r.bounds?((s.timelineSettings?.group==='none'?'Усі події':s.timelineSettings?.group==='confidence'?({confirmed:'Підтверджено',hypothesis:'Гіпотеза',disputed:'Спірне',unverified:'Неперевірено'}[r.event.confidence??'unverified']):r.event.category?.trim()||'Інші події')):'Дата невідома';const groupKey=(r.bounds?'dated:':'unknown:')+key;if(!groups.has(groupKey))groups.set(groupKey,[]);groups.get(groupKey).push(r);}
 const fonts=eventFonts(s,editor);
 const offsets=st=>{
  const extra=(v,n)=>Math.max(0,v.size-n)*1.3;
  const top=extra(st.date,10)*2,body=top+extra(st.title,14)*3+extra(st.person,11);
  const foot=body+extra(st.cat,10)+Math.max(extra(st.cert,10),extra(st.src,10));
  return {top,body,foot};
 };
 const W=1440,L=195,R=1408,CW=s.timelineSettings?.compact?232:286,CH=136+Math.max(0,...rows.map(r=>offsets(fonts(r.id)).foot)),axis=125,tx=t=>L+22+(R-L-44)*(t-start)/span,names=new Map(p.entities.map(e=>[e.id,e.label])),colors=['#347d9c','#50856a','#9573af','#b68a42','#6c879b','#ae6375'];
 const lanes=[];let y=155;for(const [groupKey,items] of groups){const name=groupKey.slice(groupKey.indexOf(':')+1),tracks=[],cards=[];for(const r of items){const interval=clipTimelineBounds(r.bounds,range),xDate=interval?tx(interval.start):null,x=Math.min(R-CW-12,Math.max(L+12,(xDate??L+CW/2)-CW/2));let k=tracks.findIndex(v=>v+12<=x);if(k<0){k=tracks.length;tracks.push(0);}tracks[k]=x+CW;const available=CW-(r.event.photoData?114:26),st=fonts(r.id),fit=boundedText(r.event.label,available,fontMeasure(measure,st.title.size,st.title.weight),3);if(fit.overflow)warnings.push('Timeline title truncated: '+r.id);cards.push({r,x,k,xDate,fit});}const h=Math.max(180,56+tracks.length*(CH+38));lanes.push({name,items,cards,y,h,color:colors[lanes.length%colors.length]});y+=h+10;}
 const bounds={x:0,y:0,w:W,h:Math.max(340,y+65)},v=viewport??bounds,bg=backgroundPaint('alanes',s.backgrounds,target);
 const parts=[],cardParts=[],links=[],defs=[],locations=new Map(),pairs=[],seen=new Set();
 for(const lane of lanes)for(const {r,x,k} of lane.cards)if(!locations.has(r.event.id))locations.set(r.event.id,{x,y:lane.y+46+k*(CH+38),r});
 for(const [id,a] of locations)for(const other of (s.timelineSettings?.links===false?[]:a.r.event.relatedEventIds??[])){
  const b=locations.get(other),key=[id,other].sort().join('|');if(!b||seen.has(key))continue;seen.add(key);if(pairs.length<150)pairs.push([a,b]);
 }
 if(seen.size>150)warnings.push('Timeline display limited to 150 explicit links');
 if(boundsOnly)return {bounds,warnings};validateViewport(v);
 if(rows.length||!editor){parts.push(text(26,42,s.name||'Хронологія',28,'#172d3f',700),text(26,68,'Тематичні смуги · '+rows.length+' подій · '+groups.size+' категорій',14,'#617687'));
 if(range)parts.push(rect(990,14,418,82,'#f0f4f6','#d0dbe2'),text(1005,34,'ПЕРІОД АНАЛІЗУ · UTC',11,'#617687',650),text(1005,55,formatTimelineTick(start,span/5),14,'#172d3f',700),text(1005,77,'→ '+formatTimelineTick(end,span/5),14,'#172d3f',700));}
 if(range)parts.push(`<line x1="${L}" x2="${R}" y1="${axis}" y2="${axis}" stroke="#a6b8c4" stroke-width="1.5"/>`,tickMarks(range,tx,111,axis,{measure,count:6,axis:true}));
 for(const lane of lanes){const {name,cards,y,h,color}=lane;if(viewport&&(y+h<v.y||y>v.y+v.h))continue;
 parts.push(rect(20,y,W-40,h,color+'12','none',12),rect(28,y+12,L-48,70,color+'22','none',9));
 const labelLines=boundedText(name,125,fontMeasure(measure,13,700),2).lines;parts.push(...labelLines.map((l,i)=>text(40,y+32+i*16,l,13,'#20384b',700)),text(40,y+70,cards.length+' подій',11,'#617687'));
 if(range)for(const tick of ticks){const x=tx(tick.value);parts.push(`<line x1="${x}" x2="${x}" y1="${y}" y2="${y+h}" stroke="#a9bdc8" stroke-opacity=".27" stroke-dasharray="3 5"/>`);}
 for(const {r,x,k,xDate,fit} of cards){const f=r.event,cy=y+46+k*(CH+38),accent=accents.get(r.id)??(/^#[0-9a-f]{6}$/i.test(f.color??'')?f.color:color),active=editor&&selection.includes(r.id);
 if(xDate!==null&&(!viewport||cy>=v.y-8)){
  const markerY=cy-30;parts.push(`<path d="M ${xDate} ${y+12} V ${markerY} H ${x+CW/2} V ${cy}" fill="none" stroke="${accent}" stroke-opacity=".65" stroke-width="1.2"/>`,intervalMark(r,range,tx,markerY,accent,{height:5}));
 }
 const hasPhoto=!!f.photoData,px=x+14,py=cy+20+offsets(fonts(r.id)).top,photoW=76,photoH=86,left=x+(hasPhoto?102:14),available=x+CW-12-left;if(viewport&&(cy+CH+4<v.y||cy-26>v.y+v.h||x+CW+2<v.x||x>v.x+v.w))continue;let body=rect(x+1,cy+3,CW,CH,'#d6e0e7','none',9)+rect(x,cy,CW,CH,active?'#fff9eb':'#ffffff',active?'#b58c48':'#c6d3dd',9)+rect(x+1,cy+8,4,CH-16,accent,'none',2);
 const st=fonts(r.id),{top,body:dy,foot}=offsets(st);
 const dates=dateLines(f.date),badgeH=6+dates.length*(st.date.size+4),badgeY=cy+10+top-badgeH;
 const dateWidth=Math.min(CW-20,Math.max(...dates.map(fontMeasure(measure,st.date.size,600)))+18);
 body+=rect(x+10,badgeY,dateWidth,badgeH,'#f7f9fa','#ccd8e0',8)+dates.map((d,i)=>text(x+19,badgeY+(i+1)*(st.date.size+4),boundedText(d,dateWidth-14,fontMeasure(measure,st.date.size,600),1).lines[0]??'',10,'#435b70',650,'start',st.date)).join('');
 if(hasPhoto){const id='event-photo-'+esc(r.id);defs.push('<clipPath id="'+id+'">'+rect(px,py,photoW,photoH,'#fff','none',7)+'</clipPath>');body+='<image x="'+px+'" y="'+py+'" width="'+photoW+'" height="'+photoH+'" preserveAspectRatio="xMidYMid slice" clip-path="url(#'+id+')" href="'+esc(editor?f.photoData:pngForExport(f.photoData))+'"/>';}
 const lines=fit.lines;body+=lines.map((line,i)=>text(left,cy+top+14+st.title.size+i*st.title.size*1.22,line,14,'#20384b',700,'start',st.title)).join('');
 const participant=f.participantIds.map(id=>names.get(id)??id).join(', ');if(participant)body+=text(left,cy+82+dy,boundedText(participant,available,fontMeasure(measure,st.person.size,400),1).lines[0]??'',11,'#617687',400,'start',st.person);
 const metric=fontMeasure(measure,st.cat.size,600),category=boundedText(f.category||'Подія',Math.max(1,available-14),metric,1).lines[0]??'';
 body+=rect(left,cy+89+dy,Math.min(available,Math.max(56,metric(category)+14)),st.cat.size+8,accent+'20','none',7)+text(left+7,cy+92+dy+st.cat.size,category,10,'#435b70',650,'start',st.cat);
 const src=f.sourceIds?.length?f.sourceIds.length+' дж.':'',srcWidth=src?fontMeasure(measure,st.src.size,400)(src)+12:0;
 const cert=certainty[f.confidence??'unverified'];if(cert){const footerW=CW-26-srcWidth,metric=fontMeasure(measure,st.cert.size,600),certText=boundedText(cert[0],Math.max(1,footerW-14),metric,1).lines[0]??'',bw=Math.min(footerW,metric(certText)+14);if(bw>=18)body+=rect(x+14,cy+120+foot-st.cert.size,bw,st.cert.size+6,cert[1],'none',6)+text(x+21,cy+123+foot,certText,10,cert[2],650,'start',st.cert);}
 if(src)body+=text(x+CW-12,cy+123+foot,src,10,'#617687',400,'end',st.src);
 cardParts.push(`<g${editor?' data-element="'+esc(r.id)+'" data-kind="time"':''} opacity="${r.opacity??1}"><title>${esc(f.label+' · '+dateLabel(f.date))}</title>${body}</g>`);
 }
 }
 for(const [a,b] of pairs){
  // Draw between facing card edges in either temporal direction.
  const x1=a.x+CW/2,x2=b.x+CW/2,forward=a.y<=b.y,y1=forward?a.y+CH:a.y,y2=forward?b.y:b.y+CH,mid=(y1+y2)/2;
  if(viewport&&(Math.max(y1,y2)<v.y||Math.min(y1,y2)>v.y+v.h||Math.max(x1,x2)<v.x||Math.min(x1,x2)>v.x+v.w))continue;
  links.push(`<path d="M ${x1} ${y1} V ${mid} H ${x2} V ${y2}" fill="none" stroke="#496c89" stroke-width="1.6" stroke-dasharray="5 4" opacity=".85"><title>Явний зв’язок подій</title></path>`);
 }parts.push(...links,...cardParts);
 if(rows.length)parts.push(text(26,y+27,'●  Дата події     ━  Період     ···  Прив’язка до дати     – –  Явний зв’язок (не причинність)',12,'#617687'));
 return {svg:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${v.x} ${v.y} ${v.w} ${v.h}" width="${v.w}" height="${v.h}"><defs>${bg.defs}${defs.join('')}</defs><rect x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="${bg.fill}"/>${parts.join('')}</svg>`,bounds,warnings};
}

function renderTimeSummary(p,s,{target,viewport,boundsOnly,measure=defaultMeasure}){const settings=s.timelineSettings??{},comparison=s.timelineView==='compare',data=comparison?compareTimelinePeriods(p,s):timelineDensity(timeline(p,s,settings),12,settings),rows=comparison?(data?.rows??[]):data.bins,bounds={x:0,y:0,w:1200,h:comparison?Math.max(440,190+rows.length*46):650},v=viewport??bounds,warnings=[];if(boundsOnly)return {bounds,warnings};validateViewport(v);const bg=backgroundPaint('atsummary',s.backgrounds,target),text=(x,y,t,size=14,fill='#20384b',weight=400,anchor='start')=>`<text x="${x}" y="${y}" font-family="Segoe UI, Arial, sans-serif" font-size="${size}" fill="${fill}" font-weight="${weight}" text-anchor="${anchor}">${esc(t)}</text>`,rect=(x,y,w,h,fill,rx=5)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>`,parts=[text(40,48,s.name,28,'#172d3f',700),text(40,78,comparison?'Порівняння періодів · кількість відображень подій':'Щільність · за початком відомого часового інтервалу',14,'#617687')];if(comparison){if(!data)parts.push(text(40,140,'Вкажіть обидва періоди у фільтрах.',18));else{parts.push(rect(40,100,535,62,'#e3edf4'),rect(590,100,570,62,'#f1e8d6'),text(56,125,settings.from+' — '+settings.to,13),text(56,150,data.a+' подій',21,'#246b87',700),text(606,125,settings.compareFrom+' — '+settings.compareTo,13),text(606,150,data.b+' подій',21,'#967039',700));const max=Math.max(1,...rows.flatMap(r=>[r.a,r.b]));rows.forEach((r,i)=>{const y=185+i*46;parts.push(text(40,y+18,clip(r.category,32),14),rect(300,y,810*r.a/max,15,'#246b87',3),rect(300,y+18,810*r.b/max,15,'#b68a42',3),text(308+810*r.a/max,y+12,r.a,12),text(308+810*r.b/max,y+30,r.b,12));});}}else{const max=Math.max(4,Math.ceil(Math.max(1,...rows.map(r=>r.count))/4)*4),step=1080/Math.max(1,rows.length);for(let i=0;i<=4;i++){const y=490-i*85;parts.push(`<line x1="70" x2="1150" y1="${y}" y2="${y}" stroke="#dce5eb"/>`,text(60,y+4,Math.round(max*i/4),12,'#617687',400,'end'));}rows.forEach((r,i)=>{const x=70+i*step,bar=340*r.count/max;parts.push(rect(x+step*.15,490-bar,step*.7,bar,'#246b87',4),text(x+step/2,480-bar,r.count,14,'#20384b',650,'middle'),text(x+step/2,515,new Date(r.start).toISOString().slice(0,10),10,'#526879',400,'middle'),...(r.end-r.start<86400000?[text(x+step/2,530,formatTimelineTick(r.start,r.end-r.start+1).slice(11),10,'#526879',400,'middle')]:[]));});parts.push(text(40,575,'Невідома дата: '+data.unknown+' · почалися до діапазону: '+data.carriedIn+' · підрахунок за початком.',13,'#617687'));}return {svg:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${v.x} ${v.y} ${v.w} ${v.h}" width="${v.w}" height="${v.h}"><defs>${bg.defs}</defs><rect x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="${bg.fill}"/>${parts.join('')}</svg>`,bounds,warnings};}

