import {renderSheet} from './render.mjs';
const fail=m=>{throw Error(m);};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const MAX=32, LIMIT=8_000_000;
export function buildShow(project,steps,{measure}={}){
 if(!Array.isArray(steps)||!steps.length||steps.length>MAX)fail('Presentation requires 1–32 steps');
 const frames=[],warnings=[],cache=new Map(),revealed=new Map();let size=0;
 for(const step of steps){const s=project.sheets.find(x=>x.id===step?.sheetId);if(!s||!['full','reveal'].includes(step.mode)||!['none','fade'].includes(step.effect)||!Number.isInteger(step.seconds)||step.seconds<1||step.seconds>120||typeof step.caption!=='string'||step.caption.length>500)fail('Invalid presentation step');
  let full=cache.get(s.id);if(!full){full=renderSheet(project,s.id,{target:'export',measure});cache.set(s.id,full);}let r=full;
  if(step.mode==='reveal'){
   if(s.module==='TIME'||s.elements.some(e=>e.kind==='group'||e.parentGroupId))fail('Progressive reveal unavailable for TIME or grouped sheets');
   if(!Array.isArray(step.ids)||!step.ids.length||step.ids.length>500||step.ids.some(id=>!s.elements.some(e=>e.id===id)))fail('Missing reveal object');
   const ids=revealed.get(s.id)??new Set();for(const id of step.ids)ids.add(id);revealed.set(s.id,ids);
   const visible=e=>e.kind==='connector'?ids.has(e.from)&&ids.has(e.to):ids.has(e.id);
   const draft={...project,sheets:project.sheets.map(x=>x.id===s.id?{...x,elements:x.elements.map(e=>visible(e)?e:{...e,style:{...e.style,opacity:0}}),legendConfig:x.legendConfig?{...x.legendConfig,visible:false}:undefined}:x)};
   r=renderSheet(draft,s.id,{target:'export',viewport:full.bounds,measure});
  }
  const uri='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(r.svg);size+=uri.length;if(size>LIMIT)fail('Presentation exceeds 8 MB; reduce steps');
  frames.push({title:s.name.slice(0,200),caption:step.caption,seconds:step.seconds,effect:step.effect,uri});for(const w of r.warnings.slice(0,20))warnings.push(s.name+': '+w);
 }
 return {frames,warnings:[...new Set(warnings)]};
}
// Every frame is a generated SVG image, not raw project records. No external dependencies.
export function showHtml(title,show){if(typeof title!=='string'||title.length>500||!Array.isArray(show?.frames)||!show.frames.length||show.frames.length>MAX)fail('Invalid presentation');
 let bytes=0;for(const f of show.frames){if(typeof f.uri!=='string'||!f.uri.startsWith('data:image/svg+xml;charset=utf-8,')||typeof f.title!=='string'||f.title.length>200||typeof f.caption!=='string'||f.caption.length>500||!Number.isInteger(f.seconds)||f.seconds<1||f.seconds>120||!['none','fade'].includes(f.effect))fail('Invalid frame');bytes+=f.uri.length;if(bytes>LIMIT)fail('Presentation size limit');}
 const data=JSON.stringify(show.frames.map(({title,caption,seconds,effect,uri})=>({title,caption,seconds,effect,uri}))).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
 return `<!doctype html><html lang="uk"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>${esc(title)}</title><style>*{box-sizing:border-box}body{margin:0;background:#101a24;color:#eaf2f8;font:16px system-ui;display:grid;grid-template-rows:auto 1fr auto;height:100vh}header,footer{padding:12px 20px;display:flex;align-items:center;gap:12px;flex-wrap:wrap}header h1{font-size:18px;margin:0;flex:1}main{min-height:0;display:grid;place-items:center;overflow:auto;background:#1b2936}img{max-width:100%;max-height:100%;object-fit:contain}button{font:inherit;padding:8px 12px;border:1px solid #597084;border-radius:5px;background:#253b4c;color:inherit}button:disabled{opacity:.4}#caption{flex:1;white-space:pre-wrap;overflow-wrap:anywhere} .fade{animation:fade .28s ease-out}@keyframes fade{from{opacity:.2}to{opacity:1}}@media(prefers-reduced-motion:reduce){.fade{animation:none}}@media print{body{height:auto;background:white;color:black;display:block}main{background:white;overflow:visible}footer button,footer label{display:none}img{width:100%;max-height:none}.fade{animation:none}}</style><header><h1 id="title"></h1><span id="count" aria-live="polite"></span></header><main><img id="frame" alt="Схема"></main><footer><button id="prev">Назад</button><button id="play">Пуск</button><button id="next">Далі</button><label><input id="motion" type="checkbox" checked> Ефекти</label><span id="caption"></span></footer><script>"use strict";const frames=${data};const $=id=>document.getElementById(id);let i=0,timer=null,playing=false;function stop(){clearTimeout(timer);timer=null;playing=false;$('play').textContent='Пуск'}function schedule(){clearTimeout(timer);if(playing)timer=setTimeout(()=>{if(i+1<frames.length){i++;draw()}else stop()},frames[i].seconds*1000)}function draw(){const f=frames[i],im=$('frame');$('title').textContent=f.title;$('caption').textContent=f.caption;$('count').textContent=(i+1)+' / '+frames.length;$('prev').disabled=i===0;$('next').disabled=i===frames.length-1;im.className='';im.src=f.uri;void im.offsetWidth;if($('motion').checked&&f.effect==='fade')im.className='fade';schedule()}function move(n){stop();i=Math.max(0,Math.min(frames.length-1,i+n));draw()}$('prev').onclick=()=>move(-1);$('next').onclick=()=>move(1);$('play').onclick=()=>{if(playing)stop();else{if(i===frames.length-1)i=0;playing=true;$('play').textContent='Пауза';draw()}};$('motion').onchange=()=>{$('frame').className=''};document.addEventListener('keydown',e=>{if(e.target.matches('button,input'))return;if(e.key==='ArrowRight'){e.preventDefault();move(1)}if(e.key==='ArrowLeft'){e.preventDefault();move(-1)}if(e.key==='Escape')stop()});draw();</script></html>`;
}

// GIF89a with a global 3:3:2 palette. Reset before the 9-bit dictionary
// overflows, keeping memory bounded regardless of the number of frames.
export function gifStream(w,h){
 if(![w,h].every(n=>Number.isInteger(n)&&n>0&&n<=1920))fail('Invalid frame size');
 const chunks=[],head=[71,73,70,56,57,97,w&255,w>>8,h&255,h>>8,247,0,0];
 for(let i=0;i<256;i++)head.push(Math.round((i>>5)*255/7),Math.round(((i>>2)&7)*255/7),(i&3)*85);
 head.push(33,255,11,...new TextEncoder().encode('NETSCAPE2.0'),3,1,0,0,0);
 chunks.push(Uint8Array.from(head));let size=head.length;
 return {
  add(rgba,seconds){
   if(rgba.length!==4*w*h||!Number.isFinite(seconds)||seconds<=0||seconds>655)fail('Invalid GIF frame');
   const delay=Math.max(1,Math.round(seconds*100));
   const bytes=[33,249,4,4,delay&255,delay>>8,0,0,44,0,0,0,0,w&255,w>>8,h&255,h>>8,0,8];
   let acc=0,bits=0,len=0,at=0;
   function write(v){if(!len){at=bytes.length;bytes.push(0);}bytes.push(v&255);bytes[at]=++len;if(len===255)len=0;}
   function emit(n){acc|=n<<bits;bits+=9;while(bits>=8){write(acc);bits-=8;acc>>>=8;}}
   const dict=new Map();let prefix=-1;emit(256);
   for(let i=0;i<rgba.length;i+=4){
    const c=(rgba[i]&224)|((rgba[i+1]>>3)&28)|(rgba[i+2]>>6);
    if(prefix<0){prefix=c;continue;}
    const key=prefix*256+c,next=dict.get(key);
    if(next!==undefined){prefix=next;continue;}
    emit(prefix);
    if(dict.size<250)dict.set(key,258+dict.size);else{emit(256);dict.clear();}
    prefix=c;
   }
   emit(prefix);emit(257);if(bits)write(acc);bytes.push(0);
   size+=bytes.length;if(size>99*1024*1024)fail('GIF перевищує 99 МіБ');
   chunks.push(Uint8Array.from(bytes));
  },
  finish(){
   if(chunks.length<2)fail('No frames');
   const out=new Uint8Array(size+1);let i=0;for(const c of chunks){out.set(c,i);i+=c.length;}out[i]=59;return out;
  }
 };
}
