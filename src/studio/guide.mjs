import {lessons,matches} from './guide-lessons.mjs';
import {illustration} from './guide-figures.mjs';

export function mountGuide(tips,hide){
 const style=document.createElement('style');
 style.textContent=`
 #openGuide{display:inline-flex;align-items:center;gap:6px}
 @media(max-width:1150px){#openGuide span{display:none}}
 #atlasGuide[open]{display:flex;flex-direction:column;position:fixed;inset:0;margin:auto;width:min(950px,96vw);height:min(730px,94vh);max-width:96vw;max-height:94vh;background:white;border:none;border-radius:15px;box-shadow:0 18px 75px #071d3290;padding:0;color:#1c3446;font:15px/1.45 'Segoe UI',sans-serif;overflow:hidden;color-scheme:light}
 #atlasGuide::backdrop{background:#081b2dab}
 #atlasGuide [hidden]{display:none!important}
 #atlasGuide button,#atlasGuide input{font:inherit;color:inherit;background:white;border:1px solid #bbccd4;box-shadow:none;border-radius:7px;min-height:34px;padding:5px 10px;height:auto;white-space:normal;text-align:left}
 #atlasGuide button:hover{background:#ecf7f6;cursor:pointer}
 #atlasGuide :focus-visible{outline:2px solid #048584;outline-offset:-2px}
 #atlasGuide .gbar{display:flex;align-items:center;gap:10px;padding:12px 16px;background:#173246;color:white}
 #atlasGuide .gbar input{flex:1;min-width:60px;max-width:480px;margin-left:auto;color:#193343}
 #atlasGuide .gbar button{background:transparent;color:white}
 #atlasGuide .ggrid{display:grid;grid-template-columns:248px 1fr;min-height:0;flex:1}
 #guideTopics,#guidePage{overflow:auto;overscroll-behavior:contain;min-width:0}
 #guideTopics{background:#f1f5f8;padding:10px;font-size:14px}
 #guideTopics button{width:100%;display:block;background:transparent;border:none}
 #guideTopics button:hover{background:#e0eeef}
 #guideTopics button[aria-current=true],#atlasGuide #guideNext{background:#126961;color:white}
 #guidePage{padding:18px 26px}
 #guidePage h2{font-size:23px;color:inherit;margin:0 0 4px}
 #guidePage p{margin:4px 0 12px;color:inherit}
 #guidePage .gnote{background:#e5f5f1;border-left:3px solid #16786f;padding:9px 12px}
 #guideImage{background:#f2f6fa;border-radius:10px;margin:12px 0}
 #guideImage svg{display:block;width:100%;max-width:550px;height:auto;margin:auto}
 #guideSteps{display:flex;gap:4px;flex-wrap:wrap;margin:12px 0}
 #guideSteps button{font-size:13px;flex:1;line-height:1.25}
 #guideSteps button[aria-current=step]{color:#095d54;background:#e1f6f1;border-color:#126961;font-weight:600}
 #guidePractice,#guideFoot{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:10px 0}
 #guidePractice input{accent-color:#126961;padding:0;flex:1;min-width:80px}
 #guideFoot{justify-content:space-between}
 #guideFoot button:disabled{opacity:.45;cursor:default}
 #guideTips summary{cursor:pointer;font-weight:600;color:#125e59;margin:10px 0}
 @media(max-width:680px){#atlasGuide .ggrid{grid-template-columns:1fr;grid-template-rows:minmax(0,23%) 1fr}#guidePage{padding:12px}#atlasGuide .gbar strong{display:none}}
 `;
 document.head.append(style);
 const modal=document.createElement('dialog');
 modal.id='atlasGuide';
 modal.setAttribute('aria-label','Довідка ATLAS');
 modal.innerHTML=`<div class="gbar"><strong>Довідка ATLAS</strong><input id="guideSearch" type="search" autofocus aria-label="Пошук у довідці" placeholder="Знайти дію або команду…"><button id="guideClose">Закрити · Esc</button></div>
 <div class="ggrid"><div id="guideTopics" role="navigation" aria-label="Розділи"></div>
 <div id="guidePage"><p class="gnote" id="guideContext" hidden></p>
 <div id="guideLesson">
 <h2 id="guideTitle"></h2><p id="guideGoal"></p>
 <div id="guideImage"></div>
 <label id="guidePractice" hidden>Спробуйте на прикладі <input id="guideSize" type="range" min="12" max="26" value="18" aria-label="Розмір заголовків у прикладі"><output id="guideValue" for="guideSize"></output></label>
 <div id="guideSteps"></div><p id="guideBody" aria-live="polite"></p>
 <div id="guideFoot"><button id="guideBack">Назад</button><span id="guideCount"></span><button id="guideNext">Далі →</button></div>
 <p id="guideResult" class="gnote"></p></div>
 <p id="guideEmpty" hidden>Нічого не знайдено. Спробуйте одне слово, наприклад «карта» або «шрифт».</p>
 <details id="guideTips"><summary></summary><div></div></details></div></div>`;
 document.body.append(modal);
 const el=name=>modal.querySelector('#guide'+name);
 const search=el('Search'),topics=el('Topics'),size=el('Size');
 let current,step,origin;
 function draw(){
  el('Image').innerHTML=illustration(current.id,step,size.valueAsNumber);
  el('Value').value=size.value;
 }
 function move(index){
  step=index;
  [...el('Steps').children].forEach((b,i)=>b.setAttribute('aria-current',i===step?'step':'false'));
  el('Body').textContent=current.steps[step][1];
  el('Count').textContent='Крок '+(step+1)+' з '+current.steps.length;
  el('Back').disabled=!step;
  el('Next').disabled=step===current.steps.length-1;
  el('Result').hidden=!el('Next').disabled;
  draw();
 }
 function select(l){
  current=l;
  for(const b of topics.children)b.setAttribute('aria-current',String(b.dataset.lesson===l.id));
  el('Title').textContent=l.title;
  el('Goal').textContent=l.goal;
  el('Practice').hidden=l.id!=='type';
  el('Result').textContent=l.result;
  el('Steps').replaceChildren(...l.steps.map(([title],i)=>{
   const b=document.createElement('button');
   b.textContent=(i+1)+'. '+title;
   b.onclick=()=>move(i);
   return b;
  }));
  move(0);
  el('Page').scrollTop=0;
 }
 function list(preferred){
  const q=search.value.trim();
  const found=lessons.filter(l=>matches(q,l.title,l.tags,l.goal,l.steps,l.result));
  const notes=q?[...new Set(tips.values())].filter(t=>matches(q,t)):[];
  topics.replaceChildren(...found.map(l=>{
   const b=document.createElement('button');
   b.textContent=l.title;b.dataset.lesson=l.id;
   b.onclick=()=>{el('Context').hidden=true;select(l);};
   return b;
  }));
  el('Lesson').hidden=!found.length;
  el('Empty').hidden=!!(found.length+notes.length);
  const details=el('Tips');
  details.hidden=!notes.length;
  details.open=!found.length;
  details.querySelector('summary').textContent='Пояснення команд · '+notes.length;
  details.querySelector('div').replaceChildren(...notes.map(t=>{
   const p=document.createElement('p');p.textContent=t;return p;
  }));
  if(found.length)select(found.find(l=>l.id===preferred)||found[0]);
  el('Page').scrollTop=0;
 }
 function open(id,note){
  hide();origin=id;search.value='';size.value='18';
  el('Context').hidden=!note;el('Context').textContent=note||'';
  list(id);modal.showModal();search.focus();
  topics.querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'});
 }
 document.getElementById('openGuide').onclick=()=>open('start');
 el('Close').onclick=()=>modal.close();
 el('Back').onclick=()=>move(step-1);
 el('Next').onclick=()=>move(step+1);
 size.oninput=draw;
 search.oninput=()=>{el('Context').hidden=true;list(origin);};
 modal.onclose=hide;
 window.addEventListener('keydown',e=>{
  if(e.key==='F1'){
   e.preventDefault();e.stopImmediatePropagation();
   if(modal.open){search.focus();return;}
   const button=e.target.closest?.('[data-atlas-help]');
   open(e.target.closest?.('[data-chart-type="ishikawa"]')?'causes':document.querySelector('.workspace')?.dataset.module,button?.dataset.atlasHelp);
  }else if(modal.open){
   e.stopImmediatePropagation();
   if(e.key==='Escape'){e.preventDefault();modal.close();}
   else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='f'){e.preventDefault();search.select();}
   else if(e.target===search&&e.key==='Enter'){e.preventDefault();topics.firstElementChild?.click();}
  }
 },true);
}
