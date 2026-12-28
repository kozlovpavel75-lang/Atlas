import {boundedText} from './text-fit.mjs';
import {planMeasure,PLAN_ZONES} from './flow-plan.mjs';
const esc=v=>String(v).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'�').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
export function extraBox(e){if(e.kind==='flowLane')return e.geometry;if(e.kind!=='planMark')return null;const x=e.points.map(p=>p[0]),y=e.points.map(p=>p[1]);if(e.mark==='furniture'&&e.rotation){const a=e.points[0],b=e.points[1],cx=(a[0]+b[0])/2,cy=(a[1]+b[1])/2,t=e.rotation*Math.PI/180,hw=Math.abs(b[0]-a[0])/2,hh=Math.abs(b[1]-a[1])/2,dx=Math.abs(Math.cos(t))*hw+Math.abs(Math.sin(t))*hh,dy=Math.abs(Math.sin(t))*hw+Math.abs(Math.cos(t))*hh;return {x:cx-dx-8,y:cy-dy-8,w:2*dx+16,h:2*dy+16};}const pad=e.mark==='door'?Math.hypot(x[1]-x[0],y[1]-y[0])+18:Math.max(18,(e.thickness??6)/2+8);return {x:Math.min(...x)-pad,y:Math.min(...y)-pad-20,w:Math.max(...x)-Math.min(...x)+2*pad,h:Math.max(...y)-Math.min(...y)+2*pad+20};}
export function planOrder(e){return e.kind==='flowLane'?0:({room:0,furniture:1,column:1,stairs:1,wall:2,window:3,door:3,dimension:4,callout:4,route:4,marker:5}[e.mark]??2);}
function furnitureSymbol(symbol,x,y,w,h){
 const rect=(a,b,c,d,rx=3,fill='#eeeae0')=>`<rect x="${a}" y="${b}" width="${c}" height="${d}" rx="${rx}" fill="${fill}" stroke="#718187" stroke-width="1.5"/>`;
 const ellipse=(cx,cy,rx,ry,fill='#e3ded1')=>`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="#718187" stroke-width="1.5"/>`;
 let body='';switch(symbol){
 case 'monitor':body=rect(32,64,36,23,3)+rect(8,29,84,38,5,'#405663')+rect(13,34,74,25,2,'#b4d7e1');break;
 case 'printer':body=rect(21,3,58,87,1,'#fff')+rect(8,21,84,58,6,'#bbc8ce')+rect(22,56,56,41,1,'#fff')+ellipse(76,34,4,4,'#26887a');break;
 case 'projector':body=rect(8,18,84,60,8)+ellipse(68,77,14,9,'#5e8294')+rect(17,30,27,6)+rect(17,44,27,6);break;
 case 'screen':body=rect(3,30,94,34,2,'#405364')+rect(8,34,84,22,1,'#daf0fa')+rect(36,65,28,8);break;
 case 'ups':body=rect(20,4,60,92,5,'#677f8a')+rect(30,14,40,22,2,'#b5dfd0')+rect(30,55,40,4)+rect(30,68,40,4)+rect(30,81,40,4);break;
 case 'board':body=rect(4,16,92,65,3,'#fff')+rect(14,79,72,5)+rect(19,72,17,5,1,'#29887b');break;
 case 'desk':body=rect(8,5,84,62)+rect(26,13,48,12,2,'#c5d3d9')+rect(35,29,30,6,1,'#c5d3d9')+rect(37,70,26,24,8)+rect(33,88,34,7,3);break;
 case 'meeting':body=rect(18,20,64,60,14);for(const a of [26,50,74])body+=rect(a-8,2,16,15,5)+rect(a-8,83,16,15,5);body+=rect(1,40,14,20,5)+rect(85,40,14,20,5);break;
 case 'sofa':body=rect(3,14,94,72,8,'#ddd8cb')+rect(12,20,76,15,4)+rect(5,35,11,45,5)+rect(84,35,11,45,5)+rect(16,36,33,43,5)+rect(51,36,33,43,5);break;
 case 'cabinet':body=rect(5,5,90,90,2,'#e2e7e7')+rect(10,10,39,80,1)+rect(51,10,39,80,1)+rect(43,45,3,12,1,'#87979e')+rect(54,45,3,12,1,'#87979e');break;
 case 'plant':body=ellipse(50,50,40,40,'#e9e5d9');for(let i=0;i<7;i++)body+=`<ellipse cx="50" cy="29" rx="10" ry="25" fill="#a3b99e" stroke="#6e8b70" stroke-width="1.5" transform="rotate(${i*360/7} 50 50)"/>`;body+=ellipse(50,50,8,8,'#718d70');break;
 case 'server':body=rect(5,4,90,92,4,'#d7e1e6');for(let i=0;i<5;i++)body+=rect(12,11+i*16,76,12,2,'#9caeb8')+ellipse(79,17+i*16,2,2,'#e1f0db');break;
 case 'bed':body=rect(5,4,90,92,6)+rect(12,10,35,22,5,'#ffffff')+rect(53,10,35,22,5,'#ffffff')+rect(12,36,76,53,4,'#d5e2e6');break;
 case 'sink':body=rect(4,4,92,92,8)+ellipse(50,55,34,28,'#f9fbfb')+ellipse(50,55,4,4,'#718187')+rect(46,10,8,15,3,'#9caeb8');break;
 case 'toilet':body=rect(17,4,66,22,5,'#edf1f1')+ellipse(50,62,29,33,'#fafafa')+ellipse(50,62,17,21,'#dce6e8');break;
 case 'counter':body=rect(3,4,94,92,5)+rect(10,11,80,55,2,'#d2c6ad');break;
 case 'rack':body=rect(4,4,92,92,2);for(let i=1;i<4;i++)body+=rect(7,i*24-2,86,4,0,'#9caeb8');break;
 case 'appliance':body=rect(4,4,92,92,5,'#c9d6db')+ellipse(50,55,28,28,'#e7eff2')+rect(10,9,80,12,2,'#9cabb3');break;
 case 'chair':body=rect(15,10,70,80,14,'#e3ded1')+rect(24,17,52,18,7)+rect(24,40,52,38,10)+rect(7,36,12,39,5)+rect(81,36,12,39,5);break;
 default:body=rect(2,2,96,96,5,'#e4e7e4');
 }return `<g transform="translate(${x} ${y}) scale(${w/100} ${h/100})">${body}</g>`;
}
// Find an interior anchor with clearance from every wall, including concave rooms.
export function roomCaptionAnchor(points){
 const xs=points.map(q=>q[0]),ys=points.map(q=>q[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
 let best={x:(x0+x1)/2,y:(y0+y1)/2,clearance:0};
 const tryPoint=(x,y)=>{let inside=false,dist=Infinity;for(let i=0;i<points.length;i++){const [ax,ay]=points[i],[bx,by]=points[(i+1)%points.length],dx=bx-ax,dy=by-ay,n=dx*dx+dy*dy;if((ay>y)!==(by>y)&&x<ax+(y-ay)*dx/dy)inside=!inside;const t=n?Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/n)):0;dist=Math.min(dist,Math.hypot(x-ax-dx*t,y-ay-dy*t));}if(inside&&dist>best.clearance)best={x,y,clearance:dist};};
 // Midpoints of scanline intervals seed even very thin or irregular polygons.
 const scanYs=[(y0+y1)/2,...Array.from({length:15},(_,i)=>y0+(y1-y0)*(i+.5)/15)];
 for(const y of scanYs){const cuts=[];for(let i=0;i<points.length;i++){const [ax,ay]=points[i],[bx,by]=points[(i+1)%points.length];if((ay>y)!==(by>y))cuts.push(ax+(y-ay)*(bx-ax)/(by-ay));}cuts.sort((a,b)=>a-b);for(let i=0;i+1<cuts.length;i+=2)tryPoint((cuts[i]+cuts[i+1])/2,y);}
 for(let level=0;level<3;level++){const {x,y}=best,step=Math.max(x1-x0,y1-y0)/15/2**level;for(const dx of [-1,0,1])for(const dy of [-1,0,1])tryPoint(x+dx*step,y+dy*step);}
 return best;
}
export function renderPlanCaption(e,s,editor){
 if(e.kind!=='planMark'||e.mark!=='room')return '';const p=e.points,{x:cx,y:cy,clearance}=roomCaptionAnchor(p),name=String(e.label??''),area=s.planScale?planMeasure(p,s.planScale,true).squareMeters.toFixed(2)+' м²':'',full=[name,area].filter(Boolean).join(' · ');if(!full)return '';
 const h=area&&name?39:24,available=Math.max(0,2*Math.sqrt(Math.max(0,(clearance-2)**2-(h/2)**2)));if(clearance<h/2+2||available<24)return '<g><title>'+esc(full)+'</title></g>';
 const fit=(value,size)=>boundedText(value,Math.max(1,available-12),v=>Array.from(v).length*size*.61,1).lines[0],n=fit(name,13),a=fit(area,12),w=Math.min(available,Math.max(24,Array.from(n).length*8+12,Array.from(a).length*7.4+12));
 return `<g pointer-events="none"><title>${esc(full)}</title><rect x="${cx-w/2}" y="${cy-h/2}" width="${w}" height="${h}" rx="5" fill="#fffefa" fill-opacity=".9"/>${name?`<text x="${cx}" y="${cy-h/2+15}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="650" fill="#233b51">${esc(n)}</text>`:''}${area?`<text x="${cx}" y="${cy+(name?13:4)}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="12" fill="#526879">${esc(a)}</text>`:''}</g>`;
}
export function renderExtra(e,s,editor,selected){
 const paint=(key,fallback)=>/^#[0-9a-f]{6}$/i.test(e.style?.[key]??'')?e.style[key]:fallback;
 const attr=editor?' data-element="'+esc(e.id)+'" data-kind="'+e.kind+'"':'',b=extraBox(e);if(!b)return '';const text=(x,y,t,size=14,anchor='start')=>'<text x="'+x+'" y="'+y+'" font-family="Segoe UI, Arial, sans-serif" font-size="'+size+'" font-weight="500" text-anchor="'+anchor+'" fill="#233b51" paint-order="stroke" stroke="#ffffff" stroke-width="2" stroke-linejoin="round">'+esc(t)+'</text>';let body='';
 const line=(a,b,color='#315b71',width=2,extra='')=>`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${color}" stroke-width="${width}" ${extra}/>`;
 if(e.kind==='flowLane'){body=`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="4" fill="${paint('fill','#eef3f7')}" fill-opacity=".75" stroke="${paint('stroke','#a1b4c2')}" />`+text(b.x+10,b.y+20,e.label);}
 else {const p=e.points,a=p[0],z=p.at(-1),dx=z[0]-a[0],dy=z[1]-a[1],length=Math.hypot(dx,dy)||1,nx=-dy/length,ny=dx/length,mid=[(a[0]+z[0])/2,(a[1]+z[1])/2],thick=e.thickness??8;
  let name=e.label??'',x=Math.min(a[0],z[0]),y=Math.min(a[1],z[1]),w=Math.abs(dx),h=Math.abs(dy);
  if(e.mark==='wall')body=line(a,z,paint('stroke','#233747'),thick+2,'stroke-linecap="square"')+line(a,z,paint('fill','#526774'),Math.max(1,thick-2),'stroke-linecap="square"');
  else if(e.mark==='room'){body=`<polygon points="${p.map(v=>v.join(',')).join(' ')}" fill="${paint('fill',PLAN_ZONES[e.zone??'neutral']?.[1]??'#e9f0f2')}" fill-opacity=".85" stroke="${paint('stroke','#9aadb6')}"  stroke-width="1.4"/>`;name='';}
  else if(e.mark==='door'){const sign=e.flip?-1:1,open=[a[0]+nx*length*sign,a[1]+ny*length*sign];body=line(a,z,'#faf9f5',thick+4)+line(a,open,'#344652',2)+`<path d="M ${z.join(' ')} A ${length} ${length} 0 0 ${sign===1?1:0} ${open.join(' ')}" fill="none" stroke="#708591" stroke-width="1.5"/>`;}
  else if(e.mark==='window'){body=line(a,z,'#eef6f8',thick+4)+line([a[0]+nx*3,a[1]+ny*3],[z[0]+nx*3,z[1]+ny*3],'#367a9a',2)+line([a[0]-nx*3,a[1]-ny*3],[z[0]-nx*3,z[1]-ny*3],'#367a9a',2)+line(a,z,'#7caabe',1);}
  else if(e.mark==='marker'){body=`<path d="M ${a[0]} ${a[1]} l -9 -15 a 10 10 0 1 1 18 0 Z" fill="${paint('fill','#f0cb69')}" stroke="${paint('stroke','#70531b')}"  stroke-width="1.4"/>`+text(a[0],a[1]-12,(name||'•').slice(0,3),12,'middle');name='';}
  else if(e.mark==='furniture'){body=furnitureSymbol(e.symbol??'generic',x,y,Math.max(1,w),Math.max(1,h));if(e.rotation)body=`<g transform="rotate(${e.rotation} ${mid.join(' ')})">${body}</g>`;if(e.symbol&&e.symbol!=='generic')name='';}
  else if(['stairs','column'].includes(e.mark)){body=`<rect x="${x}" y="${y}" width="${Math.max(1,w)}" height="${Math.max(1,h)}" rx="${e.mark==='column'?0:3}" fill="${e.mark==='column'?'#647682':'#d1dce3'}" stroke="#526e7f" stroke-width="2"/>`;if(e.mark==='furniture'&&w>=30&&h>=20){body+=`<rect x="${x+4}" y="${y+4}" width="${w-8}" height="${h-8}" rx="3" fill="#f2f0e8" stroke="#a4adae" stroke-width=".8"/>`;if(w>=65&&h>=30)body+=line([x+w/2,y+4],[x+w/2,y+h-4],'#a4adae',.8);}if(e.mark==='stairs'){for(let i=1;i<8;i++)body+=line([x,y+h*i/8],[x+w,y+h*i/8],'#526e7f',1);body+=line([x+w/2,y+h-4],[x+w/2,y+4],'#526e7f',2);}}
  else if(e.mark==='dimension'){const tick=6;body=line(a,z,paint('stroke','#5d7180'),1.2)+line([a[0]-nx*tick,a[1]-ny*tick],[a[0]+nx*tick,a[1]+ny*tick])+line([z[0]-nx*tick,z[1]-ny*tick],[z[0]+nx*tick,z[1]+ny*tick]);name+=(name?' · ':'')+(s.planScale?planMeasure(p,s.planScale).meters.toFixed(2)+' м':'без масштабу');body+=text(mid[0]+nx*12,mid[1]+ny*12,name,13,'middle');name='';}
  else {body=`<polyline points="${p.map(v=>v.join(',')).join(' ')}" fill="none" stroke="${paint('stroke',e.mark==='route'?(e.routeColor??'#b24e45'):'#315b71')}" stroke-width="${e.mark==='route'?2.6:2}"${e.mark==='route'?' stroke-dasharray="9 5"':''}/>`;if(e.mark==='route'){const q=p.at(-2),ang=Math.atan2(z[1]-q[1],z[0]-q[0])*180/Math.PI;body+=`<path d="M0 0 L-12 -5 L-12 5 Z" transform="translate(${z.join(' ')}) rotate(${ang})" fill="${e.routeColor??'#b24e45'}"/>`;}}
  if(name)body+=text(z[0]+8,z[1]-8,name);
  if(editor&&!['room','furniture','stairs','column','marker'].includes(e.mark))body+=`<polyline points="${p.map(v=>v.join(',')).join(' ')}" fill="none" stroke="transparent" stroke-width="${Math.max(16,thick)}" pointer-events="stroke"/>`;
  if(selected&&editor&&s.layers.find(l=>l.id===e.layerId)?.locked!==true)p.forEach((v,i)=>{if(p.length<=100)body+=`<circle data-plan-vertex="${i}" data-element="${esc(e.id)}" cx="${v[0]}" cy="${v[1]}" r="5" stroke="#0d9b9f" fill="#ffffff" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`;});
 }
 if(selected&&editor)body+='<rect x="'+b.x+'" y="'+b.y+'" width="'+b.w+'" height="'+b.h+'" stroke="#0d9b9f" stroke-dasharray="4 3" fill="none" pointer-events="none"/>';return '<g'+attr+'>'+body+'</g>';
}

