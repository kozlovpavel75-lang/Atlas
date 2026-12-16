import {timeline} from './time-structure.mjs';
import {backgroundPaint} from './appearance.mjs';
import {wrapText} from './text-fit.mjs';
const esc=s=>String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'�').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const clip=(s,n)=>s.length>n?s.slice(0,n-1)+'…':s;
const dateLabel=d=>d.kind==='unknown'?'Дата невідома':d.start+(d.end?' — '+d.end:'')+(d.kind==='approximate'?' · приблизно':'');
export function renderTime(p,s,{target='screen',selection=[],viewport,boundsOnly=false}={}){
 const all=timeline(p,s),rows=all.slice(0,1000),warnings=all.length>rows.length?['Timeline display limited to 1000 events']:[],scaled=s.timelineView==='scale',editor=target==='screen';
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
