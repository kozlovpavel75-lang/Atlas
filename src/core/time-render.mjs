import {pngForExport} from './media.mjs';
import {timeline,timelineDensity,compareTimelinePeriods} from './time-structure.mjs';
import {backgroundPaint} from './appearance.mjs';
import {wrapText} from './text-fit.mjs';
const esc=s=>String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'�').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const clip=(s,n)=>s.length>n?s.slice(0,n-1)+'…':s;
const dateLabel=d=>d.kind==='unknown'?'Дата невідома':d.start+(d.end?' — '+d.end:'')+(d.kind==='approximate'?' · приблизно':'');
export function renderTime(p,s,{target='screen',selection=[],viewport,boundsOnly=false}={}){
 if(['density','compare'].includes(s.timelineView))return renderTimeSummary(p,s,{target,viewport,boundsOnly});
 if(s.timelineView==='lanes')return renderLanes(p,s,{target,selection,viewport,boundsOnly});
 const all=timeline(p,s,s.timelineSettings??{}),rows=all.slice(0,1000),warnings=all.length>rows.length?['Timeline display limited to 1000 events']:[],scaled=s.timelineView==='scale',editor=target==='screen';
 for(const e of s.elements)if(e.kind!=='time')warnings.push('Unsupported TIME element: '+e.id);
 const dated=rows.filter(r=>r.bounds),start=dated.length?Math.min(...dated.map(r=>r.bounds[0])):0,end=dated.length?Math.max(...dated.map(r=>r.bounds[1])):1,span=Math.max(1,end-start),tx=t=>455+650*(t-start)/span;
 const blocks=rows.map(r=>({r,title:wrapText(r.event.label,scaled?380:720,t=>Array.from(t).length*8.1).slice(0,3)}));
 let y=120;for(const b of blocks){b.y=y;b.h=Math.max(100,b.title.length*19+65);y+=b.h+14;}
 const bounds={x:0,y:0,w:1160,h:Math.max(300,y+24)},v=viewport??bounds,bg=backgroundPaint('atime',s.backgrounds,target),names=new Map(p.entities.map(e=>[e.id,e.label]));
 if(boundsOnly)return {bounds,warnings};
 if(![v.x,v.y,v.w,v.h].every(Number.isFinite)||v.w<=0||v.h<=0)throw Error('Invalid viewport');
 const text=(x,y,t,size=14,fill='#20384b',weight=400,extra='')=>`<text x="${x}" y="${y}" font-family="Segoe UI, Arial, sans-serif" font-size="${size}" fill="${fill}" font-weight="${weight}" ${extra}>${esc(t)}</text>`;
 const parts=[];
 if(rows.length||!editor)parts.push(text(32,38,s.name||'Хронологія',28,'#172d3f',700),text(32,64,rows.length+' подій  ·  UTC для розрахунків',12,'#617687'),`<line x1="32" x2="1128" y1="77" y2="77" stroke="#d7e1e8"/>`);
 if(scaled&&dated.length){for(let i=0;i<5;i++){const px=455+i*162.5,stamp=new Date(start+span*i/4).toISOString().slice(0,span<2*86400000?16:10).replace('T',' ');parts.push(text(px,90,stamp,11,'#617687',400,i===4?'text-anchor="end"':''),`<line x1="${px}" x2="${px}" y1="100" y2="${y}" stroke="#dce4ea"/>`);}}
 if(!scaled&&rows.length)parts.push(`<line x1="264" x2="264" y1="108" y2="${blocks.at(-1).y+24}" stroke="#a9bdc8" stroke-width="2"/>`);
 for(const b of blocks){const {r,title,y,h}=b,f=r.event,c=/^#[0-9a-f]{6}$/i.test(f.color??'')?f.color:'#29758a',active=editor&&selection.includes(r.id);if(viewport&&(y+h<v.y||y>v.y+v.h))continue;
 const attr=editor?` data-element="${esc(r.id)}" data-kind="time"`:'',head=scaled?32:300,cardX=scaled?20:284,cardW=scaled?1120:850;
 let body=`<rect x="${cardX+1}" y="${y+3}" width="${cardW}" height="${h}" rx="11" fill="#152b3f" opacity=".05"/><rect x="${cardX}" y="${y}" width="${cardW}" height="${h}" rx="11" fill="${active?'#fffbf1':'#ffffff'}" stroke="${active?'#a47a36':'#cdd9e1'}"/><rect x="${cardX}" y="${y+8}" width="4" height="${h-16}" rx="2" fill="${c}"/>`;
 if(!scaled){body+=`<circle cx="264" cy="${y+24}" r="7" fill="${c}" stroke="#ffffff" stroke-width="3"/>`;const lines=wrapText(dateLabel(f.date),220,t=>Array.from(t).length*6.7).slice(0,3);body+=lines.map((l,i)=>text(247,y+24+i*16,l,12,'#526879',600,'text-anchor="end"')).join('');}
 body+=title.map((line,i)=>text(head,y+24+i*19,line,16,'#20384b',700)).join('');
 let sub=y+24+title.length*19;if(!scaled&&f.category){body+=text(head,sub,clip(f.category,80),12,c,600);sub+=16;}
 const participant=f.participantIds.map(id=>names.get(id)??id).join(', ');if(!scaled&&participant)body+=text(head,sub,clip(participant,100),12,'#617687');if(!scaled&&f.sourceIds?.length)body+=text(cardX+cardW-14,y+h-12,f.sourceIds.length+' джерел',11,'#617687',400,'text-anchor="end"');
 if(scaled){body+=text(455,y+24,clip(dateLabel(f.date),80),12,'#526879');if(r.bounds){const a=tx(r.bounds[0]),z=tx(r.bounds[1]);body+=`<line x1="455" x2="1105" y1="${y+49}" y2="${y+49}" stroke="#c6d2da"/><rect x="${Math.min(a,1101)}" y="${y+42}" width="${Math.max(4,z-a)}" height="14" rx="5" fill="${c}"${f.date.kind==='approximate'?' stroke="#78571d" stroke-dasharray="3 2"':''}/>`;}}
 parts.push(`<g${attr} opacity="${r.opacity??1}"><title>${esc(f.label+' · '+dateLabel(f.date))}</title>${body}</g>`);
 }
 return {svg:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${v.x} ${v.y} ${v.w} ${v.h}" width="${v.w}" height="${v.h}"><defs>${bg.defs}</defs><rect x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="${bg.fill}"/>${parts.join('')}</svg>`,bounds,warnings};
}

/** Dates are encoded by dots on the common horizontal scale; cards may shift
 *  to avoid collisions. The leader preserves the actual date position. */
export function renderLanes(p,s,{target='screen',selection=[],viewport,boundsOnly=false}={}){
 const all=timeline(p,s,s.timelineSettings??{}),rows=all.slice(0,1000),warnings=all.length>rows.length?['Timeline display limited to 1000 events']:[],editor=target==='screen';
 const dated=rows.filter(r=>r.bounds),start=dated.length?Math.min(...dated.map(r=>r.bounds[0])):0,end=dated.length?Math.max(...dated.map(r=>r.bounds[1])):1,span=Math.max(1,end-start);
 const groups=new Map();for(const r of rows){const key=r.bounds?((s.timelineSettings?.group==='none'?'Усі події':s.timelineSettings?.group==='confidence'?({confirmed:'Підтверджено',hypothesis:'Гіпотеза',disputed:'Спірне',unverified:'Неперевірено'}[r.event.confidence??'unverified']):r.event.category?.trim()||'Інші події')):'Дата невідома';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
 const W=1440,L=195,R=1408,CW=s.timelineSettings?.compact?232:286,CH=136,axis=125,tx=t=>L+22+(R-L-44)*(t-start)/span,names=new Map(p.entities.map(e=>[e.id,e.label])),colors=['#347d9c','#50856a','#9573af','#b68a42','#6c879b','#ae6375'];
 const lanes=[];let y=155;for(const [name,items] of groups){const tracks=[],cards=[];for(const r of items){const xDate=r.bounds?tx(r.bounds[0]):null,x=Math.min(R-CW-12,Math.max(L+12,(xDate??L+CW/2)-CW/2));let k=tracks.findIndex(v=>v+12<=x);if(k<0){k=tracks.length;tracks.push(0);}tracks[k]=x+CW;cards.push({r,x,k,xDate});}const h=Math.max(164,42+tracks.length*(CH+22));lanes.push({name,items,cards,y,h,color:colors[lanes.length%colors.length]});y+=h+10;}
 const bounds={x:0,y:0,w:W,h:Math.max(340,y+65)},v=viewport??bounds,bg=backgroundPaint('alanes',s.backgrounds,target);
 if(boundsOnly)return {bounds,warnings};
 if(![v.x,v.y,v.w,v.h].every(Number.isFinite)||v.w<=0||v.h<=0)throw Error('Invalid viewport');
 const text=(x,y,t,size=14,fill='#20384b',weight=400,anchor='start')=>`<text x="${x}" y="${y}" font-family="Segoe UI, Arial, sans-serif" font-size="${size}" fill="${fill}" font-weight="${weight}" text-anchor="${anchor}">${esc(t)}</text>`;
 const rect=(x,y,w,h,fill,stroke='none',rx=8)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}"/>`;
 const parts=[],cardParts=[],links=[],defs=[],locations=new Map();if(rows.length||!editor){parts.push(text(26,42,s.name||'Хронологія',28,'#172d3f',700),text(26,68,'Тематичні смуги · '+rows.length+' подій · '+groups.size+' категорій',14,'#617687'));
 if(dated.length)parts.push(rect(1060,20,348,62,'#f0f4f6','#d0dbe2'),text(1075,41,'ПЕРІОД АНАЛІЗУ · UTC',11,'#617687',650),text(1075,65,new Date(start).toISOString().slice(0,10)+' — '+new Date(end).toISOString().slice(0,10),17,'#172d3f',700));}
 if(dated.length){parts.push(`<line x1="${L}" x2="${R}" y1="${axis}" y2="${axis}" stroke="#a6b8c4" stroke-width="1.5"/>`);for(let j=0;j<=5;j++){const x=tx(start+span*j/5),stamp=new Date(start+span*j/5).toISOString().slice(0,span<172800000?16:10).replace('T',' ');parts.push(text(x,111,stamp,12,'#526879',600,j===0?'start':j===5?'end':'middle'),`<circle cx="${x}" cy="${axis}" r="3" fill="#435e72"/>`);}}
 for(const lane of lanes){const {name,cards,y,h,color}=lane;if(viewport&&(y+h<v.y||y>v.y+v.h))continue;
 parts.push(rect(20,y,W-40,h,color+'12','none',12),rect(28,y+12,L-48,70,color+'22','none',9));
 const labelLines=wrapText(name,125,t=>Array.from(t).length*7).slice(0,2);parts.push(...labelLines.map((l,i)=>text(40,y+32+i*16,l,13,'#20384b',700)),text(40,y+70,cards.length+' подій',11,'#617687'));
 if(dated.length)for(let j=0;j<=5;j++){const x=tx(start+span*j/5);parts.push(`<line x1="${x}" x2="${x}" y1="${y}" y2="${y+h}" stroke="#a9bdc8" stroke-opacity=".27" stroke-dasharray="3 5"/>`);}
 for(const {r,x,k,xDate} of cards){const f=r.event,cy=y+32+k*(CH+22),accent=/^#[0-9a-f]{6}$/i.test(f.color??'')?f.color:color,active=editor&&selection.includes(r.id);
 if(xDate!==null){const z=tx(r.bounds[1]);parts.push(`<path d="M ${xDate} ${y+12} V ${cy-7} H ${x+CW/2} V ${cy}" fill="none" stroke="${accent}" stroke-opacity=".65" stroke-width="1.2"/><circle cx="${xDate}" cy="${y+12}" r="3.5" fill="${accent}"/>`);if(z-xDate>4)parts.push(`<line x1="${xDate}" x2="${z}" y1="${y+12}" y2="${y+12}" stroke="${accent}" stroke-width="4" stroke-linecap="round"${f.date.kind==='approximate'?' stroke-dasharray="4 3"':''}/>`);}
 let body=rect(x+1,cy+3,CW,CH,'#d6e0e7','none',9)+rect(x,cy,CW,CH,active?'#fff9eb':'#ffffff',active?'#b58c48':'#c6d3dd',9)+rect(x+1,cy+8,4,CH-16,accent,'none',2);
 locations.set(f.id,{x,y:cy,r});const date=clip(dateLabel(f.date),32);body+=rect(x+10,cy-10,Math.min(CW-20,date.length*6.3+18),20,'#f7f9fa','#ccd8e0',8)+text(x+19,cy+4,date,11,'#435b70',650);
 const hasPhoto=!!f.photoData,px=x+14,py=cy+20,photoW=76,photoH=96,left=x+(hasPhoto?102:14),available=x+CW-12-left;
 if(hasPhoto){const id='event-photo-'+esc(r.id);defs.push('<clipPath id="'+id+'">'+rect(px,py,photoW,photoH,'#fff','none',7)+'</clipPath>');body+='<image x="'+px+'" y="'+py+'" width="'+photoW+'" height="'+photoH+'" preserveAspectRatio="xMidYMid slice" clip-path="url(#'+id+')" href="'+esc(editor?f.photoData:pngForExport(f.photoData))+'"/>';}
 const lines=wrapText(f.label,available,t=>Array.from(t).length*7.4).slice(0,3);body+=lines.map((line,i)=>text(left,cy+28+i*17,line,14,'#20384b',700)).join('');
 const participant=f.participantIds.map(id=>names.get(id)??id).join(', ');if(participant)body+=text(left,cy+82,clip(participant,Math.floor(available/6.2)),11,'#617687');
 const category=clip(f.category||'Подія',Math.max(5,Math.floor((available-14)/6)));body+=rect(left,cy+89,Math.min(available,Math.max(56,category.length*6+14)),18,accent+'20','none',7)+text(left+7,cy+102,category,10,'#435b70',650);
 const cert={confirmed:['Підтверджено','#e1efe5','#24533a'],hypothesis:['Гіпотеза','#f6e7ca','#674819'],disputed:['Спірне','#f0dfe4','#703644'],unverified:['Неперевірено','#e7ebf1','#405570']}[f.confidence];if(cert){const bw=cert[0].length*5.7+13;body+=rect(left,cy+111,bw,17,cert[1],'none',6)+text(left+6,cy+123,cert[0],10,cert[2],650);}
 if(f.sourceIds?.length)body+=text(x+CW-12,cy+123,f.sourceIds.length+' дж.',10,'#617687',400,'end');
 cardParts.push(`<g${editor?' data-element="'+esc(r.id)+'" data-kind="time"':''} opacity="${r.opacity??1}"><title>${esc(f.label+' · '+dateLabel(f.date))}</title>${body}</g>`);
 }
 }
 const seen=new Set();for(const [id,a] of locations){for(const other of (s.timelineSettings?.links===false?[]:a.r.event.relatedEventIds??[])){const b=locations.get(other),key=[id,other].sort().join('|');if(!b||seen.has(key)||links.length>=150)continue;seen.add(key);const x1=a.x+CW/2,x2=b.x+CW/2,y1=a.y+CH,y2=b.y,mid=(y1+y2)/2;links.push(`<path d="M ${x1} ${y1} V ${mid} H ${x2} V ${y2}" fill="none" stroke="#496c89" stroke-width="1.6" stroke-dasharray="5 4" opacity=".85"><title>Явний зв’язок подій</title></path>`);}}parts.push(...links,...cardParts);
 if(rows.length)parts.push(text(26,y+27,'●  Дата події     ━  Період     ···  Прив’язка до дати     – –  Явний зв’язок (не причинність)',12,'#617687'));
 return {svg:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${v.x} ${v.y} ${v.w} ${v.h}" width="${v.w}" height="${v.h}"><defs>${bg.defs}${defs.join('')}</defs><rect x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="${bg.fill}"/>${parts.join('')}</svg>`,bounds,warnings};
}

function renderTimeSummary(p,s,{target,viewport,boundsOnly}){const settings=s.timelineSettings??{},comparison=s.timelineView==='compare',data=comparison?compareTimelinePeriods(p,s):timelineDensity(timeline(p,s,settings)),rows=comparison?(data?.rows??[]):data.bins,bounds={x:0,y:0,w:1200,h:comparison?Math.max(440,190+rows.length*46):650},v=viewport??bounds,warnings=[];if(boundsOnly)return {bounds,warnings};const bg=backgroundPaint('atsummary',s.backgrounds,target),text=(x,y,t,size=14,fill='#20384b',weight=400,anchor='start')=>`<text x="${x}" y="${y}" font-family="Segoe UI, Arial, sans-serif" font-size="${size}" fill="${fill}" font-weight="${weight}" text-anchor="${anchor}">${esc(t)}</text>`,rect=(x,y,w,h,fill,rx=5)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>`,parts=[text(40,48,s.name,28,'#172d3f',700),text(40,78,comparison?'Порівняння періодів · кількість відображень подій':'Щільність · за початком відомого часового інтервалу',14,'#617687')];if(comparison){if(!data)parts.push(text(40,140,'Вкажіть обидва періоди у фільтрах.',18));else{parts.push(rect(40,100,535,62,'#e3edf4'),rect(590,100,570,62,'#f1e8d6'),text(56,125,settings.from+' — '+settings.to,13),text(56,150,data.a+' подій',21,'#246b87',700),text(606,125,settings.compareFrom+' — '+settings.compareTo,13),text(606,150,data.b+' подій',21,'#967039',700));const max=Math.max(1,...rows.flatMap(r=>[r.a,r.b]));rows.forEach((r,i)=>{const y=185+i*46;parts.push(text(40,y+18,clip(r.category,32),14),rect(300,y,810*r.a/max,15,'#246b87',3),rect(300,y+18,810*r.b/max,15,'#b68a42',3),text(308+810*r.a/max,y+12,r.a,12),text(308+810*r.b/max,y+30,r.b,12));});}}else{const max=Math.max(1,...rows.map(r=>r.count)),step=1080/Math.max(1,rows.length);for(let i=0;i<=4;i++){const y=490-i*85;parts.push(`<line x1="70" x2="1150" y1="${y}" y2="${y}" stroke="#dce5eb"/>`,text(60,y+4,Math.round(max*i/4),12,'#617687',400,'end'));}rows.forEach((r,i)=>{const x=70+i*step,bar=340*r.count/max;parts.push(rect(x+step*.15,490-bar,step*.7,bar,'#246b87',4),text(x+step/2,480-bar,r.count,14,'#20384b',650,'middle'),text(x+step/2,515,new Date(r.start).toISOString().slice(0,10),11,'#526879',400,'middle'));});parts.push(text(40,575,'Невідома дата: '+data.unknown+' · події з тривалістю враховано за початком.',13,'#617687'));}return {svg:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${v.x} ${v.y} ${v.w} ${v.h}" width="${v.w}" height="${v.h}"><defs>${bg.defs}</defs><rect x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="${bg.fill}"/>${parts.join('')}</svg>`,bounds,warnings};}
