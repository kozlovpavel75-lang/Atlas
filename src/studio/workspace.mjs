const descriptions={
  LINK:['Граф зв’язків','Покажіть, хто з ким пов’язаний.'],
  GEO:['Карта','Позначте місця, маршрути й зони.'],
  TIME:['Хронологія','Розташуйте події в часі.'],
  STRUCTURE:['Ієрархія','Покажіть підпорядкування або власність.'],
  FLOW:['Блок-схема','Складіть процес із кроків та рішень.'],
  PLAN:['План','Накресліть приміщення й розміри.'],
  INFO:['Інфографіка','Порівняйте числа за допомогою діаграм.'],
  FREE:['Вільне полотно','Поєднайте фігури, текст і зображення.'],
};
const css=`
body{--chrome:#101c29;--panel:#142333;--control:#1b2c3e;--border:#344a60;--fg:#e8f0f6;--muted:#a8bac9;--accent:#6ed4d2;background:var(--chrome);color:var(--fg);color-scheme:dark}
body[data-ui-theme=graphite]{--chrome:#202329;--panel:#292d33;--control:#343940;--border:#626974;--fg:#e3ebf2;--muted:#bec5ce;--accent:#bde0ef}
body[data-ui-theme=light]{--chrome:#e5ebf2;--panel:#f5f7fa;--control:#fff;--border:#a7b5c4;--fg:#172e42;--muted:#42586b;--accent:#126d82;color-scheme:light}
body[data-ui-theme=contrast]{--chrome:#000;--panel:#080808;--control:#171717;--border:#d2d2d2;--fg:#fff;--muted:#fff;--accent:#ffdc58}
.topbar,.sheetbar,footer{background:var(--chrome);color:var(--fg);border-color:var(--border)}
header.topbar{height:auto;min-height:51px;flex:0 0 auto;padding:6px 14px;gap:12px}
strong.brand{font-size:17px;letter-spacing:.13em;color:var(--fg)}
.title{font-size:13px;font-weight:500;min-width:0;color:var(--muted);flex:1}
.top-actions,.sheetbar,.workspace-actions,.canvas-actions{display:flex;align-items:center;gap:6px}
.sheetbar{min-height:42px;padding:3px 9px;flex-shrink:0;border-bottom:1px solid var(--border)}
#tabs{padding:3px;flex:1;min-width:0;background:none}
#tabs button{padding:5px 10px}
.top-menu,.view-settings{position:relative}
.top-menu>summary,.view-settings>summary{cursor:pointer;white-space:nowrap;padding:6px 8px;border-radius:5px}
.top-menu[open]>div,.view-settings[open]>.view-options{position:absolute;top:calc(100% + 5px);left:0;min-width:215px;padding:8px;background:var(--panel);border:1px solid var(--border);border-radius:7px;z-index:20;box-shadow:0 8px 24px #0005}
#outputMenu[open]>div,.view-settings[open]>.view-options{left:auto;right:0}
#nativeOptions>div{min-width:235px}
#fileSecurity{border-top:1px solid var(--border);margin-top:5px;padding:9px 4px 3px;color:var(--muted);font-size:12px}
#filePassword{width:100%}
#nativeSave,.canvas-actions #fit{background:#146a73;color:#fff;border-color:#419cac}
.workspace{position:relative;grid-template-columns:var(--left-width,248px) minmax(0,1fr);isolation:isolate}
.workspace.hide-left{grid-template-columns:0 minmax(0,1fr)}
.hide-left>.panel:not(.right){visibility:hidden;padding:0;border:0;overflow:hidden}
.stage{position:relative;display:flex;min-width:0;min-height:0}
#canvas{width:100%;height:100%}
.canvas-toolbar{position:absolute;top:12px;left:12px;z-index:3;display:flex;align-items:center;gap:5px;max-width:calc(100% - 24px);padding:4px;border:1px solid var(--border);border-radius:8px;background:var(--chrome);box-shadow:0 3px 9px #0b1a2940}
.canvas-toolbar span{display:flex;gap:4px;align-items:center}
.canvas-toolbar button,.canvas-toolbar summary{padding:5px 8px;white-space:nowrap}
.canvas-toolbar button[aria-pressed=true],.canvas-toolbar details[data-active=true] summary{color:var(--accent)}
.canvas-toolbar details{position:relative}
.canvas-toolbar summary{cursor:pointer}
.canvas-toolbar details div{position:absolute;top:100%;right:0;background:var(--panel);border:1px solid var(--border);border-radius:6px;padding:4px;min-width:110px}
.canvas-toolbar details button{width:100%;text-align:left;margin:2px 0}
#canvasMenu{position:fixed;z-index:60;min-width:184px;max-width:260px;max-height:calc(100dvh - 16px);overflow:auto;padding:5px;background:var(--panel);border:1px solid var(--border);border-radius:8px;box-shadow:0 10px 25px #04132388}
#canvasMenu button{display:block;width:100%;text-align:left;border-color:transparent;background:transparent;padding:6px 9px}
#canvasMenu button:hover:not(:disabled),#canvasMenu button:focus-visible{background:var(--control);border-color:var(--accent);outline:none}
#canvasMenu [role=separator]{border-top:1px solid var(--border);margin:4px}
#canvasLabel{position:absolute;z-index:5;width:min(240px,calc(100% - 16px));color:#152b34;background:#fff;border:2px solid #248f9f;box-shadow:0 3px 9px #09393d44}
#resizeShape{position:absolute;z-index:2;width:12px;height:12px;padding:0;background:#fff;border:2px solid #0d8490;border-radius:2px;cursor:nwse-resize;touch-action:none}
#canvas[data-placing=true]{cursor:crosshair}
.canvas-actions{position:absolute;bottom:14px;right:14px}
.workspace.inspector-open .canvas-actions{right:calc(var(--right-width,266px) + 14px)}
.panel{background:var(--panel);border-color:var(--border);padding:12px;min-width:0}
.panel.right{position:absolute;inset:0 0 0 auto;width:min(var(--right-width,266px),40vw);z-index:4;box-shadow:-6px 0 18px #07121f35}
.panel h2,.panel .hint,.field>span,small{color:var(--muted)}
.panel h2{font-size:11px;letter-spacing:.065em}
button,select,input,textarea{background:var(--control);color:var(--fg);border:1px solid var(--border);border-radius:5px;font:inherit}
textarea{padding:6px}
button:hover:not(:disabled),button.active,button[aria-pressed=true]{border-color:var(--accent);background:var(--panel)}
button:focus-visible,summary:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.workspace-actions button,.view-settings>summary{padding:5px 7px}
.view-options button{width:100%;margin:2px 0;text-align:left}
.view-options label{display:block;margin:8px 0}
.view-options input[type=range]{width:100%}
.atlas-categories{display:flex;flex-wrap:wrap;gap:5px;margin:0 -2px 13px;position:sticky;top:-12px;background:var(--panel);z-index:3;padding:4px 0}
.atlas-categories button{padding:5px 8px;white-space:nowrap}
.atlas-categories button[aria-pressed=true]{color:var(--accent);border-color:var(--accent)}
.atlas-section>details,.atlas-section>section,.atlas-inspector>details,#layerTools,#entityTools,#snapOptions{border:1px solid var(--border);border-radius:6px;padding:8px;margin:8px 0}
.atlas-section summary,.atlas-inspector summary,#layerTools>summary,#entityTools>summary,#snapOptions>summary{font-weight:600;cursor:pointer;color:var(--fg);padding:3px}
.atlas-section pre{max-height:210px;overflow:auto;margin:5px 0}
.atlas-section .hint{font-size:12px}
.atlas-search,.module-picker,.chart-picker{width:min(690px,94vw);max-height:88vh;background:var(--panel);color:var(--fg);border:1px solid var(--border);border-radius:12px;padding:20px}
.atlas-search::backdrop,.module-picker::backdrop,.chart-picker::backdrop{background:#08121dba}
.atlas-search input{width:100%;margin:8px 0}
.atlas-search-results{max-height:50vh;overflow:auto}
.atlas-search-results button{display:block;width:100%;text-align:left;margin:4px 0;white-space:normal;overflow-wrap:anywhere}
.picker-title{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:13px}
.picker-title h2{margin:0;font-size:20px;text-transform:none;letter-spacing:0;color:var(--fg)}
.module-grid,.chart-grid{display:grid;grid-template-columns:1fr 1fr;gap:9px}
.chart-picker{width:min(815px,94vw)}.chart-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
.module-choice,.chart-choice{text-align:left;white-space:normal;padding:13px;display:grid;gap:5px}
.module-choice strong,.chart-choice strong{font-size:14px;color:var(--fg)}
.module-choice span,.chart-choice span{font-size:12px;color:var(--muted);line-height:1.35}
.chart-choice img{width:100%;aspect-ratio:3/1.35;object-fit:contain;background:#f8fafc;border-radius:4px}
.chart-picker nav{display:flex;flex-wrap:wrap;gap:5px;margin-top:13px}
.chart-source{display:grid;gap:5px}
.chart-summary{display:grid;gap:3px;margin:4px 0 8px}
.chart-summary small{color:var(--muted);line-height:1.35}
.chart-data-row{display:grid;grid-template-columns:minmax(0,1fr) 60px 25px;gap:4px;margin-bottom:4px}
.chart-data-row input,.chart-data-row button{padding:5px 4px;min-width:0}
.atlas-inspector .row>*{min-width:0}
#canvas:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
#canvas.geo-pin{cursor:crosshair}
#canvas.panning{cursor:grab}
[hidden]{display:none!important}
@media(max-width:1000px){.workspace{--left-width:220px!important}.topbar .title{max-width:200px}.workspace-actions button{padding:4px 6px}}
@media(max-width:730px){.module-grid,.chart-grid{grid-template-columns:1fr 1fr}.workspace{--left-width:186px!important}.workspace-actions #workspaceSearch{display:none}}
`;
export function mountWorkspace(api){
  const ws=document.querySelector('.workspace');
  const left=ws.querySelector('.panel:not(.right)'),right=ws.querySelector('.right');
  const canvas=document.getElementById('canvas');
  const el=(tag,txt)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;return n;};
  const button=(text,action)=>{const b=el('button',text);b.type='button';b.onclick=action;return b;};
  const style=el('style');style.textContent=css;document.head.append(style);canvas.tabIndex=0;
  const categories=[['draw','Малювання'],['create','Створення'],['data','Дані модуля'],['review','Перевірка'],['output','Експорт / показ']];
  const groups=new Map(),tabs=new Map(),nav=el('nav');
  nav.className='atlas-categories';nav.setAttribute('aria-label','Панелі аркуша');
  const original=[...left.children];
  const assignments={
    'wiz-module':'create','parser-text':'create','link-label':'data','geo-name':'data','ts-time':'data',
    'fp-flow':'data','if-page':'data','cmp-source':'data','media-file':'data','rv-capture':'review','ex-format':'output','show-mode':'output',
  };
  let sheetKey,active='draw',pro=false,leftVisible=false,rightPreference=false,focusRestore;
  const primaryPanel=new Set(['GEO','TIME']);
  const dataNames={GEO:'Карта',TIME:'Події',INFO:'Діаграми',PLAN:'Розміри',LINK:'Зв’язки',STRUCTURE:'Ієрархія',FLOW:'Процес',FREE:'Композиція'};
  function select(k){
    if(!groups.has(k))return;
    active=k;
    for(const [id,section] of groups){section.hidden=id!==k;tabs.get(id).setAttribute('aria-pressed',String(id===k));}
    left.scrollTop=0;
  }
  for(const [k,title] of categories){
    const section=el('div');section.className='atlas-section';section.dataset.category=k;groups.set(k,section);
    const b=button(title,()=>select(k));b.dataset.categoryTab=k;tabs.set(k,b);nav.append(b);
  }
  for(const child of original){
    const key=Object.keys(assignments).find(id=>child.querySelector('#'+id));
    groups.get(assignments[key]??'draw').append(child);
  }
  left.append(nav,...groups.values());

  const inspector=el('div');inspector.className='atlas-inspector';
  let group;
  for(const child of [...right.children]){
    if(child.tagName==='H2'){
      group=el('details');group.dataset.inspector=String(inspector.children.length);
      group.open=!inspector.children.length;
      const title=el('summary');while(child.firstChild)title.append(child.firstChild);
      group.append(title);inspector.append(group);child.remove();
    }else (group??inspector).append(child);
  }
  const noSelection=el('p','Виберіть об’єкт на полотні.');
  noSelection.className='hint';right.append(noSelection,inspector);
  const bars=el('div');bars.className='workspace-actions';
  const mode=button('Інші інструменти',()=>{pro=!pro;sync();});
  mode.id='workspaceMode';
  const panels=button('Інструменти',()=>{leftVisible=!leftVisible;focusRestore=null;sync();});
  panels.id='workspacePanels';
  const properties=button('Властивості',()=>{rightPreference=right.hidden;focusRestore=null;sync();});
  properties.id='workspaceProperties';
  const focus=button('Полотно',()=>{
    if(focusRestore){
      [leftVisible,rightPreference]=focusRestore;
      focusRestore=null;
    }else {
      focusRestore=[leftVisible,rightPreference];
      leftVisible=false;rightPreference=false;
    }
    sync();
  });
  const settings=el('details');settings.className='view-settings';settings.append(el('summary','Вигляд'));
  const options=el('div');options.className='view-options';
  const theme=el('select');theme.setAttribute('aria-label','Тема інтерфейсу');
  for(const [id,title] of [['navy','Темно-синя'],['graphite','Графіт'],['light','Світла'],['contrast','Контрастна']]){
    const o=el('option',title);o.value=id;theme.append(o);
  }
  theme.onchange=()=>{document.body.dataset.uiTheme=theme.value;};
  options.append(focus,mode,theme);
  for(const [side,title,initial] of [['left','Ширина інструментів',248],['right','Ширина властивостей',266]]){
    const l=el('label',title),r=el('input');
    r.type='range';r.min='210';r.max='330';r.value=String(initial);
    r.oninput=()=>ws.style.setProperty('--'+side+'-width',r.value+'px');
    l.append(r);options.append(l);
  }
  settings.append(options);
  const search=el('dialog');search.className='atlas-search';
  const query=el('input');query.placeholder='Назва об’єкта, аркуша або команди';
  query.setAttribute('aria-label','Пошуковий запит');
  const results=el('div');results.className='atlas-search-results';
  search.append(el('div','Пошук у проєкті'),query,button('Закрити',()=>search.close()),results);
  document.body.append(search);
  const find=button('Пошук',()=>{query.value='';search.showModal();query.focus();paint();});
  find.id='workspaceSearch';find.title='Пошук (Ctrl+F)';
  function reveal(node){
    const section=node.closest('.atlas-section');
    if(section){leftVisible=true;select(section.dataset.category);}else rightPreference=true;
    sync();
    for(let p=node.parentElement;p&&p!==ws;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
    search.close();node.scrollIntoView({block:'nearest'});node.focus({preventScroll:true});
  }
  function paint(){
    results.replaceChildren();
    const q=query.value.trim().toLocaleLowerCase('uk');
    if(q.length<2){results.append(el('p','Введіть щонайменше два символи.'));return;}
    const match=t=>t.toLocaleLowerCase('uk').includes(q);
    let count=0;
    const add=(name,action)=>{if(count++<80)results.append(button(name,action));};
    const p=api.project();
    for(const s of p.sheets){
      if(match(s.name+' '+s.module))add('Аркуш · '+s.name,()=>{search.close();api.locate(s.id,null);});
      for(const e of s.elements){
        const name=api.label(p,e);
        if(name&&match(name))add(s.name+' · '+name,()=>{search.close();api.locate(s.id,e.id);});
      }
    }
    for(const node of ws.querySelectorAll('.atlas-section button,.atlas-inspector button')){
      if(node.closest('[hidden]:not(.atlas-section):not(.panel)')||!node.textContent.trim()||!match(node.textContent))continue;
      add('Команда · '+node.textContent.trim(),()=>reveal(node));
    }
    if(!count)results.append(el('p','Збігів немає'));
    else if(count>80)results.append(el('p','Показано перші 80 збігів'));
  }
  query.oninput=paint;
  search.addEventListener('keydown',e=>e.stopPropagation());
  window.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='f'&&!document.querySelector('dialog[open]')){e.preventDefault();find.click();}
  });
  bars.append(panels,properties,find,settings);document.querySelector('.sheetbar').append(bars);

  const picker=el('dialog');picker.className='module-picker';
  const heading=el('h2');heading.id='modulePickerHeading';
  picker.setAttribute('aria-labelledby',heading.id);
  const pickerHeader=el('div');pickerHeader.className='picker-title';pickerHeader.append(heading,button('Закрити',()=>picker.close()));
  const choices=el('div');choices.className='module-grid';
  let next;
  for(const [module,[title,description]] of Object.entries(descriptions)){
    const choice=button('',()=>{picker.close();next(module);});
    choice.className='module-choice';choice.dataset.pickModule=module;
    choice.append(el('strong',title),el('span',description));choices.append(choice);
  }
  picker.append(pickerHeader,choices);
  document.body.append(picker);
  function choose(title,action){heading.textContent=title;next=action;picker.showModal();choices.firstElementChild.focus();}
  document.getElementById('new').onclick=()=>{
    document.getElementById('nativeOptions').open=false;
    choose('Новий проєкт',api.create);
  };
  document.getElementById('addSheet').onclick=()=>choose('Додати аркуш',api.addSheet);
  document.getElementById('exportMore').onclick=()=>{
    document.getElementById('outputMenu').open=false;leftVisible=true;select('output');sync();
    const control=document.querySelector('#ex-format');
    const details=control?.closest('details');
    if(details)details.open=true;
    control?.focus();
  };
  document.getElementById('export').addEventListener('click',()=>{document.getElementById('outputMenu').open=false;});

  function sync(){
    const sheet=api.sheet(),available=api.selection(),hasSelection=available.length>0;
    const specialized=primaryPanel.has(sheet.module);
    if(sheet.id!==sheetKey){
      sheetKey=sheet.id;rightPreference=false;leftVisible=specialized;focusRestore=null;
      select('data');
      for(const section of left.querySelectorAll('details[open]'))section.open=false;
    }
    tabs.get('draw').textContent='Шари';
    tabs.get('data').textContent=dataNames[sheet.module]??'Дані модуля';
    tabs.get('review').hidden=!pro&&active!=='review';
    tabs.get('output').hidden=!pro&&active!=='output';
    mode.textContent=pro?'Менше інструментів':'Інші інструменти';
    mode.setAttribute('aria-pressed',String(pro));
    const drawings=document.getElementById('drawingTools');
    drawings.hidden=specialized||!pro;
    document.getElementById('drawingPalette').hidden=specialized;
    document.getElementById('entityTools').hidden=specialized||(!pro&&!['LINK','STRUCTURE'].includes(sheet.module));
    document.getElementById('snapOptions').hidden=!pro;
    const rightOpen=rightPreference;
    right.hidden=!rightOpen;inspector.hidden=!hasSelection&&!pro;
    noSelection.hidden=hasSelection||pro;
    inspector.children[1].hidden=!available.some(e=>e.kind==='shape')&&!pro;
    inspector.children[2].hidden=inspector.children[1].hidden;
    inspector.children[3].hidden=!pro;
    document.getElementById('rev').hidden=!pro;
    ws.classList.toggle('hide-left',!leftVisible);ws.classList.toggle('inspector-open',rightOpen);
    panels.setAttribute('aria-pressed',String(leftVisible));
    properties.setAttribute('aria-pressed',String(rightOpen));
    focus.setAttribute('aria-pressed',String(!!focusRestore));
    if(search.open)paint();
  }
  sync.choose=choose;
  sync.openPanel=id=>{
    const control=document.getElementById(id);
    if(control)reveal(control);
  };
  return sync;
}
