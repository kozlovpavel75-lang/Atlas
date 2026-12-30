import {similarName} from '../core/text-parser.mjs';
import {selectionPanel} from './selection-panel.mjs';
import {UI_THEMES,readTheme,writeTheme} from './ui-theme.mjs';
import {visibleElementIds} from './interaction.mjs';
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
const glyphs={
  LINK:'M8 7l8-2M8 8l8 9M18 7v8 M8 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M21 4a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M21 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  GEO:'M20 10c0 5-8 11-8 11s-8-6-8-11a8 8 0 1 1 16 0z M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  TIME:'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0z M12 7v5l3 2',
  STRUCTURE:'M9 3h6v5H9z M3 16h6v5H3z M15 16h6v5h-6z M12 8v4 M6 16v-4h12v4',
  FLOW:'M3 3h8v6H3z M13 16l4-4 4 4-4 4z M7 9v7h6',
  PLAN:'M3 3h18v18H3z M3 12h8v9 M16 3v9h5',
  INFO:'M4 20h17 M6 16v-5h3v5 M11 16V5h3v11 M16 16V8h3v8',
  FREE:'M4 19l2-6 10-10 5 5-10 10-7 1z M13 6l5 5 M6 13l5 5',
  person:'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21v-3a8 8 0 0 1 16 0v3',organization:'M4 21V5h16v16 M8 9h1 M15 9h1 M8 13h1 M15 13h1 M10 21v-4h4v4',document:'M5 3h10l4 4v14H5z M15 3v5h4 M8 12h8 M8 16h8',line:'M4 19 20 5 M3 19h2 M19 5h2',polygon:'M4 8 12 3 20 8 17 20 7 20z',circle:'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0z',wall:'M3 5h18v14H3z M3 12h18 M8 5v7 M16 12v7',door:'M4 21V3h16v18 M6 21V5l10 3v13 M12 13h.01',window:'M3 4h18v16H3z M12 4v16 M3 12h18',dimension:'M3 6v12 M21 6v12 M3 12h18 M7 9l-4 3 4 3 M17 9l4 3-4 3',lane:'M3 4h18v16H3z M3 12h18 M8 4v16',check:'M4 12l5 5L20 6',image:'M3 4h18v16H3z M7 8h.01 M3 17l6-6 4 4 3-3 5 5',table:'M3 4h18v16H3z M3 10h18 M3 15h18 M10 4v16',kpi:'M4 20V4h16v16z M8 14l4-5 4 5 M12 9v8',edit:'M4 20l2-6 11-11 4 4-11 11z',scale:'M3 6h18v12H3z M7 6v5 M11 6v3 M15 6v5 M19 6v3',
  select:'M5 3l14 11-7 1-4 6z', rect:'M4 5h16v14H4z', text:'M4 6h16M12 6v13M8 19h8',
  connect:'M4 17L19 6M13 6h6v6', shapes:'M3 5h8v8H3z M13 15l4-4 4 4-4 4z',
  actions:'M5 12h.01M12 12h.01M19 12h.01', map:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16 M15 5v16',
  save:'M4 4h13l3 3v13H4z M8 4v5h7V4 M8 20v-6h8v6',
  search:'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0z M14.5 14.5L21 21',
  fit:'M9 4H4v5 M15 4h5v5 M20 15v5h-5 M4 15v5h5',
  brand:'M3 19 12 3l9 16H3z M6.6 13h10.8 M12 9v9 M10.5 16.5l1.5-1.6 1.5 1.6',
  undo:'M9 4 4 9l5 5 M4 9h10a5 5 0 1 1 0 10h-2',
  redo:'M15 4l5 5-5 5 M20 9H10a5 5 0 1 0 0 10h2',
  plus:'M12 5v14 M5 12h14',
  pan:'M12 3v18 M3 12h18 M9 6l3-3 3 3 M9 18l3 3 3-3 M6 9l-3 3 3 3 M18 9l3 3-3 3',
  panel:'M3 5h18v14H3z M9 5v14 M5.5 9h1 M5.5 13h1',
  properties:'M5 6h14 M5 12h14 M5 18h14 M9 4v4 M15 10v4 M10 16v4',
};
const moduleColors={LINK:'jade',GEO:'mint',TIME:'amber',STRUCTURE:'blue',FLOW:'lime',PLAN:'cyan',INFO:'violet',FREE:'rose'};
const emptyStart={
  LINK:['Хто буде на схемі?','Введіть ім’я. Натисніть «+» біля картки, щоб додати наступну разом зі зв’язком.', 'Особа','person'],
  TIME:['Додайте першу подію','Вкажіть назву й дату або позначте дату як невідому.', 'Додати подію','timeQuickAdd'],
  STRUCTURE:['Хто на чолі ієрархії?','Додайте верхній блок. Підлеглі блоки можна додати через правий клік.', 'Додати блок','rect'],
  FLOW:['З чого починається процес?','Додайте початок, дії та рішення. З’єднайте кроки переходами.', 'Додати дію','rect'],
  PLAN:['Намалюйте першу кімнату','Затисніть кнопку миші в одному куті та протягніть до протилежного. Потім додайте двері й вікна.', 'Кімната','room'],
  INFO:['Покажіть дані наочно','Виберіть діаграму за зразком і введіть свої дані.', 'Обрати діаграму','infoQuickChart'],
  FREE:['Почніть із фігури або тексту','Розміщуйте об’єкти на полотні та змінюйте їхні розміри мишею.', 'Додати блок','rect'],
};
function icon(name){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  svg.classList.add('atlas-icon');svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
  const path=document.createElementNS(ns,'path');path.setAttribute('d',glyphs[name]);svg.append(path);
  return svg;
}
const css=`
body{
  --chrome:#111318;--base:#171a20;--panel:#1b1e25;--surface:#20242c;--control:#252a33;
  --line:#2d323c;--border:#3b424d;--fg:#eef0f4;--muted:#a9b0bc;
  --accent:#dfc397;--accent-light:#eed8b3;--on-accent:#292116;--active:#332d26;
  --paper:#f0ede6;--paper-highlight:#faf8f3;--dot:#c5bdb0;--stage-edge:#3b4149;
  --canvas-ink:#222833;--canvas-muted:#57606d;--canvas-focus:#745123;--canvas-card:#fbf9f4;
  --shadow:0 12px 32px #0007;--edge-light:#ffffff0b;--scrim:#090b11bc;
  background:var(--chrome);color:var(--fg);color-scheme:dark;
  font-family:"Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;
}
body[data-ui-theme=navy]{
  --chrome:#101927;--base:#162132;--panel:#192637;--surface:#1d2b3d;--control:#243650;
  --line:#2c3e55;--border:#425a74;--fg:#e9f1fb;--muted:#b0bfd0;--accent:#a5d0ed;
  --accent-light:#c7e4f6;--on-accent:#14283a;--active:#263c52;--paper:#edf2f7;
  --paper-highlight:#f8fafc;--dot:#c3d0dd;--stage-edge:#445163;--canvas-focus:#235c7a;
}
body[data-ui-theme=graphite]{
  --chrome:#171a1f;--base:#1e242c;--panel:#242b33;--surface:#28313a;--control:#303943;
  --line:#39444f;--border:#515e6a;--fg:#e3ebf2;--muted:#bec5ce;--accent:#bde0ef;
  --accent-light:#d3ecf6;--on-accent:#19323e;--active:#2e414b;--paper:#edf1f4;
  --paper-highlight:#f9fbfc;--dot:#bdc9d2;--stage-edge:#4d5a66;--canvas-focus:#286982;
}
body[data-ui-theme=light]{
  --chrome:#f6f7f8;--base:#e9edf0;--panel:#f8fafb;--surface:#f0f3f6;--control:#fff;
  --line:#c7ced7;--border:#a9b3bf;--fg:#1f2935;--muted:#505e6d;--accent:#285a75;
  --accent-light:#376c88;--on-accent:#fff;--active:#dce7ef;--paper:#f2f4f6;
  --paper-highlight:#fff;--dot:#bdc8d2;--stage-edge:#b0bbc7;--canvas-focus:#285a75;
  --shadow:0 12px 32px #26384a29;--scrim:#172434a3;color-scheme:light;
}
body[data-ui-theme=contrast]{
  --chrome:#000;--base:#080808;--panel:#080808;--surface:#101010;--control:#171717;
  --line:#a0a0a0;--border:#d2d2d2;--fg:#fff;--muted:#fff;--accent:#ffdc58;
  --accent-light:#ffeb98;--on-accent:#121212;--active:#28220c;--paper:#fff;
  --paper-highlight:#fff;--dot:#7d7d7d;--stage-edge:#fff;--canvas-focus:#121212;
}
.atlas-icon{
  width:17px;height:17px;flex:none;display:inline-block;vertical-align:middle;
  fill:none;stroke:currentColor;stroke-width:1.55;stroke-linecap:round;stroke-linejoin:round;
}
.atlas-icon+span{min-width:0}
.topbar,.sheetbar,footer{color:var(--fg);border-color:var(--line)}
header.topbar{
  height:auto;min-height:56px;flex:0 0 auto;padding:7px 18px;gap:15px;
  background:linear-gradient(180deg,var(--surface),var(--chrome));
  box-shadow:inset 0 1px var(--edge-light);
}
strong.brand{display:flex;align-items:center;gap:10px;font-size:15px;letter-spacing:.22em;color:var(--fg)}
.brand-mark{
  display:grid;place-items:center;width:30px;height:30px;border:1px solid var(--border);
  border-radius:8px;color:var(--accent);background:var(--chrome);box-shadow:inset 0 1px var(--edge-light);
}
.brand-mark .atlas-icon{width:21px;height:21px;stroke-width:1.65}
.document-title{display:flex;align-items:center;gap:8px;min-width:0;flex:1;padding-left:14px;border-left:1px solid var(--line)}
.title{font-size:13px;font-weight:600;min-width:0;color:var(--fg)}
#documentState[data-dirty=true]{width:6px;height:6px;flex:none;background:var(--accent);border-radius:50%}
#documentState[data-dirty=false]{display:none}
.top-actions,.sheetbar,.workspace-actions,.canvas-actions{display:flex;align-items:center;gap:5px}
.top-actions{gap:7px}
.top-actions #undo,.top-actions #redo{width:33px;padding:0;background:transparent;border-color:transparent;color:var(--muted)}
.top-actions #undo:hover:not(:disabled),.top-actions #redo:hover:not(:disabled){color:var(--fg);background:var(--control);border-color:var(--line)}
.sheetbar{min-height:46px;padding:4px 11px;flex-shrink:0;border-bottom:1px solid var(--line);background:var(--base);gap:8px}
#tabs{padding:3px;flex:1;min-width:0;background:none;scrollbar-width:thin;scrollbar-color:var(--border) transparent}
#tabs button{
  position:relative;padding:6px 10px;display:flex;flex:0 0 auto;align-items:center;gap:7px;
  max-width:210px;border-color:transparent;background:transparent;color:var(--muted);
}
#tabs button span{overflow:hidden;text-overflow:ellipsis}
#tabs button.active{border-color:var(--line);background:var(--surface);color:var(--fg);box-shadow:inset 0 1px var(--edge-light)}
#tabs button.active::after{content:"";position:absolute;inset:auto 10px 0;height:2px;border-radius:2px;background:var(--accent)}
#tabs button:hover:not(.active){border-color:var(--line);color:var(--fg)}
#tabs .atlas-icon,.module-choice .atlas-icon{color:var(--module-ink,var(--accent))}
[data-tone=jade]{--module-ink:#9fd1bd}[data-tone=mint]{--module-ink:#a6cfc8}[data-tone=amber]{--module-ink:#dfbd8b}[data-tone=blue]{--module-ink:#aac3ed}
[data-tone=lime]{--module-ink:#d5c397}[data-tone=cyan]{--module-ink:#a4cfde}[data-tone=violet]{--module-ink:#c8b3e4}[data-tone=rose]{--module-ink:#dfb2bd}
body[data-ui-theme=light] [data-tone],body[data-ui-theme=contrast] [data-tone]{--module-ink:var(--accent)}
#addSheet,.workspace-actions button{white-space:nowrap;display:inline-flex;align-items:center;gap:6px;min-height:31px}
#addSheet{background:var(--surface);border-color:var(--line)}
.workspace-actions{padding-left:6px;border-left:1px solid var(--line)}
.workspace-actions button{background:transparent;border-color:transparent;color:var(--muted)}
.workspace-actions button[aria-pressed=true]{color:var(--accent);background:var(--active);border-color:var(--line)}
.top-menu,.view-settings{position:relative}
.top-menu>summary,.view-settings>summary{cursor:pointer;white-space:nowrap;padding:7px 8px;border-radius:6px;list-style:none;color:var(--muted)}
.top-menu>summary::after,.view-settings>summary::after,#shapePicker>summary::after{
  content:"";display:inline-block;width:5px;height:5px;margin:0 1px 3px 7px;
  border:solid currentColor;border-width:0 1px 1px 0;transform:rotate(45deg);
}
.top-menu>summary:hover,.view-settings>summary:hover,.top-menu[open]>summary,.view-settings[open]>summary{color:var(--fg);background:var(--control)}
.top-menu[open]>div,.view-settings[open]>.view-options{
  position:absolute;top:calc(100% + 6px);left:0;min-width:217px;padding:8px;background:var(--panel);
  border:1px solid var(--border);border-radius:10px;z-index:20;box-shadow:var(--shadow),inset 0 1px var(--edge-light);
}
#outputMenu[open]>div,.view-settings[open]>.view-options{left:auto;right:0}
#nativeOptions>div{min-width:235px}
#fileSecurity{border-top:1px solid var(--line);margin-top:5px;padding:9px 4px 3px;color:var(--muted);font-size:12px}
#filePassword{width:100%}
#nativeSave,button.primary{
  background:linear-gradient(165deg,var(--accent-light),var(--accent));color:var(--on-accent);
  border-color:var(--accent);font-weight:650;box-shadow:inset 0 1px #ffffff38,0 1px 3px #0002;
}
#nativeSave:hover,button.primary:hover:not(:disabled){background:var(--accent-light);color:var(--on-accent)}
.workspace{position:relative;grid-template-columns:var(--left-width,248px) minmax(0,1fr);isolation:isolate;background:var(--chrome)}
.workspace.hide-left{grid-template-columns:0 minmax(0,1fr)}
.hide-left>.panel:not(.right){visibility:hidden;padding:0;border:0;overflow:hidden}
.stage{
  position:relative;display:flex;min-width:0;min-height:0;margin:6px;
  border:1px solid var(--stage-edge);border-radius:9px;overflow:hidden;
}
#canvas{
  width:100%;height:100%;background-color:var(--paper);
  background-image:radial-gradient(var(--dot) .65px,transparent 1px),radial-gradient(ellipse at 38% 30%,var(--paper-highlight),transparent 82%);
  background-size:20px 20px,100% 100%;background-position:0 0,center;
}
#canvas [data-editor-paper]{fill:none}
.canvas-toolbar,.canvas-actions{
  position:absolute;z-index:3;display:flex;align-items:center;gap:3px;max-width:calc(100% - 24px);
  padding:4px;border:1px solid var(--border);border-radius:10px;background:linear-gradient(180deg,var(--surface),var(--panel));
  box-shadow:0 2px 3px #14213026,0 8px 18px #13192534,inset 0 1px var(--edge-light);
}
.canvas-toolbar{top:12px;left:12px}
.canvas-toolbar>span,.module-inline{display:flex;gap:3px;align-items:center;flex-wrap:wrap}.canvas-toolbar{flex-wrap:wrap}
.canvas-toolbar button,.canvas-toolbar summary,.canvas-actions button,.top-actions button,.workspace-actions button{
  display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:30px;white-space:nowrap;
}
.canvas-toolbar button,.canvas-toolbar summary,.canvas-actions button{padding:4px 8px;border:1px solid transparent;background:transparent;color:var(--fg)}
.canvas-toolbar button[aria-pressed=true],.canvas-toolbar details[data-active=true] summary,.canvas-actions button[aria-pressed=true]{
  color:var(--accent);background:var(--active);border-color:var(--line);box-shadow:inset 0 1px var(--edge-light);
}
.canvas-toolbar button:hover,.canvas-actions button:hover,.canvas-toolbar summary:hover{background:var(--control)}
.canvas-toolbar details{position:relative}
.canvas-toolbar summary{cursor:pointer;list-style:none;border-radius:6px}
.canvas-toolbar details div{
  position:absolute;top:calc(100% + 7px);right:0;background:var(--panel);border:1px solid var(--border);
  border-radius:8px;padding:4px;min-width:130px;box-shadow:var(--shadow);
}
.canvas-toolbar details button{width:100%;justify-content:start;margin:1px 0}
#shapePicker[open]>div{width:min(290px,55vw);max-height:calc(100vh - 190px);overflow:auto;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3px}
#shapePicker .shape-group{grid-column:1/-1;padding:6px 7px 2px;border-top:1px solid var(--line);font-size:11px}
#shapePicker button{font-size:12px;gap:6px;white-space:normal;text-align:left}
#shapePicker button span{width:22px;flex-shrink:0;text-align:center;font-size:18px;color:var(--accent)}
.object-card-dialog{width:min(790px,94vw);max-height:90vh;overflow:auto;background:var(--panel);color:var(--fg);border:1px solid var(--border);border-radius:14px;padding:20px;box-shadow:var(--shadow)}
.time-event-dialog{max-width:640px}.time-event-dialog [data-event=error]{color:#d66e63}.time-event-dialog input[type=color]{width:60px;height:32px;padding:3px}.time-event-dialog [hidden]{display:none!important}
.object-card-dialog::backdrop{background:var(--scrim)}
.object-card-grid{display:grid;grid-template-columns:180px minmax(0,1fr);gap:20px}
.object-card-dialog label{display:block;flex:1;font-size:12px;color:var(--muted);margin:5px 0}
.object-card-dialog input,.object-card-dialog select,.object-card-dialog textarea{display:block;width:100%;padding:8px;margin-top:5px;color:var(--fg);background:var(--surface);border:1px solid var(--line);border-radius:6px;font:inherit}
.time-event-dialog .event-date-grid{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr) minmax(0,1fr);gap:8px}
.time-event-dialog .event-date-grid label{min-width:0;overflow-wrap:normal}
.time-event-dialog .event-date-grid input{min-width:0;max-width:100%;box-sizing:border-box}
@media(max-width:500px){.time-event-dialog .event-date-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.time-event-dialog .event-date-grid label:first-child{grid-column:1/-1}}
.object-card-dialog textarea{resize:vertical;min-height:86px}
.object-card-dialog img,.object-card-dialog [data-card=placeholder]{width:100%;height:156px;object-fit:contain;border:1px solid var(--line);background:var(--surface);border-radius:8px}
.object-card-dialog :is(img,[data-card=placeholder]):is(.minimal-circle,.minimal-square){display:block;width:min(100%,156px);height:auto;aspect-ratio:1;margin:0 auto}
.object-card-dialog :is(img,[data-card=placeholder]).minimal-circle{border-radius:50%}
.object-card-dialog :is(img,[data-card=placeholder]).minimal-square{border-radius:0}
.object-card-dialog img[hidden]{display:none!important}
.object-card-dialog [data-card=placeholder]:not([hidden]){display:grid;place-content:center;color:var(--muted);text-align:center;padding:12px;overflow:hidden}
.object-card-dialog [data-card=placeholder][hidden]{display:none!important}
.object-card-fields-heading{display:flex;justify-content:space-between;align-items:center;margin:16px 0 4px}
.object-card-field button{flex:0 0 36px;margin-top:5px}
.object-card-dialog [data-card=error]{color:#d66e63}
@media(max-width:600px){.object-card-grid{grid-template-columns:1fr}.object-card-dialog img,.object-card-dialog [data-card=placeholder]{height:110px}}

#canvasMenuButton{border-left:1px solid var(--border);border-top-left-radius:0;border-bottom-left-radius:0}
#timeQuickAdd,#geoQuickMap,#infoQuickChart{color:var(--accent)}
#planPalette{flex-wrap:wrap}#planMore>div{min-width:235px;max-height:70vh;overflow:auto}#planMore .field{padding:4px 6px}#canvas [data-plan-vertex]{cursor:grab;touch-action:none}#geoPalette{flex-wrap:wrap}#geoPalette details>div{min-width:180px}#geoPalette .geo-style-popup{min-width:220px;padding:10px}#geoPalette .geo-style-popup label{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:5px 0;color:var(--muted)}#geoPalette input[type=number]{width:70px}#geoPalette input[type=range]{width:100px}#canvas [data-geo-vertex]{cursor:grab;touch-action:none}#canvas [data-kind=geo]{cursor:move}
#canvasMenu{
  position:fixed;z-index:60;min-width:204px;max-width:270px;max-height:calc(100dvh - 16px);
  overflow:auto;padding:5px;background:var(--panel);border:1px solid var(--border);border-radius:10px;
  box-shadow:var(--shadow),inset 0 1px var(--edge-light);
}
#canvasMenu button{display:block;width:100%;text-align:left;border-color:transparent;background:transparent;padding:7px 10px}
#canvasMenu button:hover:not(:disabled),#canvasMenu button:focus-visible{background:var(--control);border-color:var(--accent);outline:none}
#canvasMenu [role=separator]{border-top:1px solid var(--line);margin:4px}
#canvasMenu [data-action=delete]:hover:not(:disabled),#canvasMenu [data-action=delete]:focus-visible{color:#ffb5ad}
body[data-ui-theme=light] #canvasMenu [data-action=delete]:is(:hover:not(:disabled),:focus-visible){color:#982f30}
#canvasLabel{
  position:absolute;z-index:5;width:min(240px,calc(100% - 16px));color:var(--canvas-ink);background:var(--canvas-card);
  border:2px solid var(--canvas-focus);box-shadow:0 3px 12px #242b3a36;
}
#resizeShape{position:absolute;z-index:2;width:12px;height:12px;padding:0;background:#fff;border:2px solid var(--canvas-focus);border-radius:2px;cursor:nwse-resize;touch-action:none}
#canvas[data-placing=true],#canvas.geo-pin{cursor:crosshair}
#canvas.space-pan,#canvas.panning{cursor:grab}
#canvas.space-pan [data-element],#canvas.panning [data-element]{cursor:inherit}
#canvas.grabbing,#canvas.grabbing [data-element]{cursor:grabbing}
#canvas:focus-visible{outline:2px solid var(--canvas-focus);outline-offset:-2px}
#canvas [data-editor=true] rect,#canvas [data-connector-preview]{stroke:var(--canvas-focus)}
#canvas [data-edge-handle]{cursor:grab;touch-action:none}#canvas [data-edge-handle]:active{cursor:grabbing}
.canvas-actions{bottom:12px;right:12px}
#zoom{min-width:56px;text-align:center;color:var(--muted);font-variant-numeric:tabular-nums;font-weight:600}
#zoomOut,#zoomIn{font-size:17px;min-width:28px;padding-inline:5px}
#fit{border-left:1px solid var(--line)}
.empty-canvas{
  position:absolute;left:50%;top:48%;transform:translate(-50%,-50%);z-index:2;
  width:min(376px,calc(100% - 36px));padding:23px 26px;text-align:center;pointer-events:none;
  background:linear-gradient(180deg,var(--canvas-card),var(--paper-highlight));color:var(--canvas-ink);
  border:1px solid var(--dot);border-radius:14px;box-shadow:0 1px 0 #fff,0 16px 38px #50433417;
}
.stage:not([data-active-tool=select]) .empty-canvas{display:none}
.empty-canvas h2{margin:12px 0 6px;font-size:21px;line-height:1.18;letter-spacing:-.025em;font-weight:650}
.empty-canvas p{margin:0 auto 15px;max-width:33ch;color:var(--canvas-muted);line-height:1.45}
.empty-canvas button{pointer-events:auto;padding:8px 13px}
#emptyCanvasIcon{
  display:grid;place-items:center;width:46px;height:46px;margin:auto;border:1px solid var(--dot);border-radius:12px;
  color:var(--canvas-focus);background:var(--paper);box-shadow:inset 0 1px #fff;
}
#emptyCanvasIcon .atlas-icon{width:26px;height:26px}
.panel{
  background:var(--panel);border-color:var(--line);padding:12px;min-width:0;
  scrollbar-width:thin;scrollbar-color:var(--border) transparent;
}
.panel.right{
  position:absolute;inset:6px 6px 6px auto;width:min(var(--right-width,266px),40vw);z-index:4;
  border:1px solid var(--border);border-radius:0 9px 9px 0;box-shadow:-6px 0 18px #07121f35;
}
.workspace.inspector-open .canvas-actions{right:calc(min(var(--right-width,266px),40vw) + 12px)}
.panel h2,.panel .hint,.field>span,small{color:var(--muted)}
.panel h2{font-size:11px;letter-spacing:.065em}
button,select,input,textarea{background:var(--control);color:var(--fg);border:1px solid var(--border);border-radius:6px;font:inherit}
textarea{padding:6px}
button:hover:not(:disabled),button.active,button[aria-pressed=true]{border-color:var(--accent);background:var(--panel)}
#fit:hover,#canvasMenuButton:hover{border-left-color:var(--line)}
button:focus-visible,summary:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
input[type=checkbox],input[type=range]{accent-color:var(--accent)}
button:disabled{opacity:.42}
.workspace-actions button,.view-settings>summary{padding:5px 7px}
.view-options button{width:100%;margin:2px 0;text-align:left}
.view-options label{display:block;margin:8px 0;color:var(--muted)}
.view-options input[type=range]{width:100%}
.atlas-categories{display:flex;flex-wrap:wrap;gap:4px;margin:0 -2px 13px;position:sticky;top:-12px;background:var(--panel);z-index:3;padding:4px 0 8px;border-bottom:1px solid var(--line)}
.atlas-categories button{padding:5px 8px;white-space:nowrap;background:transparent;border-color:transparent;color:var(--muted)}
.atlas-categories button[aria-pressed=true]{color:var(--accent);border-color:var(--line);background:var(--active)}
.atlas-section>details,.atlas-section>section,.atlas-inspector>details,#layerTools,#entityTools,#snapOptions{
  border:1px solid var(--line);border-radius:8px;padding:9px;margin:8px 0;background:var(--surface);
}
.atlas-section summary,.atlas-inspector summary,#layerTools>summary,#entityTools>summary,#snapOptions>summary{font-weight:600;cursor:pointer;color:var(--fg);padding:3px}
.atlas-section pre{max-height:210px;overflow:auto;margin:5px 0}
.atlas-section .hint{font-size:12px}
.atlas-search,.module-picker,.chart-picker{
  width:min(690px,94vw);max-height:88vh;background:linear-gradient(180deg,var(--surface),var(--panel));color:var(--fg);
  border:1px solid var(--border);border-radius:16px;padding:22px;box-shadow:0 24px 80px #0006,inset 0 1px var(--edge-light);
  scrollbar-width:thin;scrollbar-color:var(--border) transparent;
}
.atlas-search::backdrop,.module-picker::backdrop,.chart-picker::backdrop{background:var(--scrim)}
.atlas-search input{width:100%;margin:8px 0}
.atlas-search-results{max-height:50vh;overflow:auto}
.atlas-search-results button{display:block;width:100%;text-align:left;margin:4px 0;white-space:normal;overflow-wrap:anywhere}
.picker-title{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:16px;padding-bottom:13px;border-bottom:1px solid var(--line)}
.picker-title h2{margin:0;font-size:22px;letter-spacing:-.02em;color:var(--fg);font-weight:650}
.picker-title button{background:var(--surface);color:var(--muted);border-color:var(--line)}
.module-picker{width:min(868px,94vw)}
.module-grid,.chart-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}
.chart-picker{width:min(830px,94vw)}.chart-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
.module-choice,.chart-choice{
  text-align:left;white-space:normal;padding:11px;display:grid;gap:5px;align-content:start;
  background:var(--base);border-color:var(--line);box-shadow:inset 0 1px var(--edge-light);border-radius:9px;
}
.module-choice:hover:not(:disabled),.chart-choice:hover:not(:disabled){background:var(--control)}
.module-choice{min-height:125px;padding:13px;gap:5px}
.module-choice .atlas-icon{
  width:36px;height:36px;padding:7px;margin-bottom:3px;border-radius:8px;background:var(--surface);border:1px solid var(--line);
}
.module-choice strong,.chart-choice strong{font-size:14px;font-weight:650;color:var(--fg)}
.module-choice span,.chart-choice span{font-size:12px;color:var(--muted);line-height:1.35}
.chart-choice img{width:100%;aspect-ratio:3/1.49;object-fit:contain;background:#f7f3eb;border:1px solid #d5ccc0;border-radius:6px;margin-bottom:3px}
.chart-picker nav{display:flex;flex-wrap:wrap;gap:5px;margin-top:13px}
.chart-source{display:grid;gap:5px}
.chart-summary{display:grid;gap:3px;margin:4px 0 8px}
.chart-summary small{color:var(--muted);line-height:1.35}
.chart-data-row{display:grid;grid-template-columns:minmax(0,1fr) 60px 25px;gap:4px;margin-bottom:4px}
.chart-data-row input,.chart-data-row button{padding:5px 4px;min-width:0}
.atlas-inspector .row>*{min-width:0}
footer{background:var(--chrome);color:var(--muted);font-size:12px;padding:4px 12px}
body[data-ui-theme=light] #warnings{color:#89520d}
[hidden]{display:none!important}
@media(max-width:1000px){
  .workspace{--left-width:220px!important}.workspace-actions button{padding:4px 6px}
  .canvas-toolbar .atlas-icon{width:14px;height:14px}.workspace-actions button .atlas-icon{display:none}
}
@media(max-height:650px){.empty-canvas{padding:14px 18px}.empty-canvas h2{font-size:17px}.empty-canvas p{margin-bottom:9px}}
@media(max-width:900px){
  .workspace:not(.hide-left) .canvas-toolbar button,.workspace:not(.hide-left) .canvas-toolbar summary{padding-inline:6px}
  .workspace:not(.hide-left) .canvas-toolbar .atlas-icon{display:none}
}
@media(max-width:730px){
  .module-grid,.chart-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.workspace{--left-width:186px!important}
  .workspace-actions #workspaceSearch{display:none}
}
`;

const premiumCss=`
/* The application chrome and exported diagrams are intentionally independent. */
header.topbar{min-height:52px;padding:7px 16px;background:var(--chrome)}
strong.brand{font-size:16px;letter-spacing:.19em}
.sheetbar{min-height:44px;padding:3px 12px}
#tabs button{min-height:34px;border-radius:7px}
#tabs button.active{background:var(--active);border-color:var(--border)}
#tabs button.active::after{height:2px;inset:auto 8px 0}
.canvas-toolbar,.canvas-actions{border-radius:10px;box-shadow:0 5px 18px #10182032,inset 0 1px var(--edge-light);gap:3px}
.canvas-toolbar{max-width:calc(100% - 24px);padding:5px}
.canvas-toolbar button,.canvas-toolbar summary{min-height:34px;gap:6px;font-weight:500;display:inline-flex;align-items:center}
.canvas-toolbar button[hidden],.canvas-toolbar span[hidden],.canvas-toolbar details[hidden]{display:none!important}
.canvas-toolbar button[aria-pressed=true]{box-shadow:inset 0 -2px var(--accent);background:var(--active)}
.canvas-toolbar details[open]>div{border-radius:9px;padding:5px;max-height:65vh;overflow:auto}
.canvas-toolbar details button{min-height:32px}
.panel{padding:12px;background:var(--panel)}
.panel.right{border-radius:10px;box-shadow:0 8px 32px #10182038}
.atlas-categories{gap:3px;padding-bottom:10px}
.atlas-categories button{font-size:12px;padding:6px 9px}
.atlas-section>details,.atlas-section>section,.atlas-inspector>details{background:var(--base);padding:10px;border-radius:8px}
.atlas-inspector summary{font-size:12px;letter-spacing:.015em}
.atlas-inspector input:not([type=checkbox]):not([type=range]),.atlas-inspector select,.atlas-inspector textarea{background:var(--surface);min-height:30px}
.atlas-inspector button{min-height:30px}
 .card-field-visible{display:inline-flex!important;align-items:center;gap:4px;font-size:11px;white-space:nowrap;min-width:76px}.card-field-visible input{width:auto!important}
#miniMap{position:absolute;bottom:14px;left:14px;z-index:5;width:210px;background:#fffefa;border:1px solid #b4c2cb;border-radius:9px;box-shadow:0 5px 16px #142b4025;color:#20384b;padding:7px}#miniMap[hidden]{display:none!important}#miniMapSvg{display:block;width:100%;height:116px;cursor:crosshair;background:#f5f6f4;border-radius:5px;border:1px solid #d9e1e4}.mini-map-head{display:flex;justify-content:space-between;align-items:center;font-size:12px;margin-bottom:4px}.mini-map-head button{background:transparent;color:#20384b;border:0;min-height:22px;padding:1px 6px}
.atlas-context[hidden],.atlas-context-action[hidden]{display:none!important}
.atlas-context{border:1px solid var(--border);border-radius:9px;padding:12px;margin-bottom:10px;background:var(--surface)}
.atlas-context-top{display:flex;align-items:center;gap:9px}
.atlas-context-icon{width:34px;height:34px;display:grid;place-items:center;color:var(--accent);background:var(--active);border:1px solid var(--line);border-radius:8px;flex:none}
.atlas-context-icon svg{width:20px;height:20px}
.atlas-context-title{font-size:14px;font-weight:650;overflow-wrap:anywhere;line-height:1.3}
.atlas-context-meta{font-size:11px;color:var(--muted);margin-top:4px}
.atlas-context-action{display:flex;align-items:center;justify-content:center;gap:7px;width:100%;margin-top:10px}
.atlas-sheet-caption{font-size:10px;letter-spacing:.09em;text-transform:uppercase;color:var(--muted);margin:0 0 8px}
.empty-canvas{border-radius:12px;box-shadow:0 12px 36px #16263717}
#emptyCanvasIcon{width:50px;height:50px}
#nativeSave,button.primary{font-weight:650}
@media(max-width:1250px){.canvas-toolbar button,.canvas-toolbar summary{gap:4px;padding-inline:6px}.canvas-toolbar .atlas-icon{width:14px;height:14px}}
`;

const guidedCss=`
#selectionActions{position:absolute;z-index:4;bottom:64px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:6px;max-width:calc(100% - 20px);padding:7px 10px;background:var(--chrome);color:var(--fg);border:1px solid var(--border);border-radius:10px;box-shadow:var(--shadow)}
#selectionActions span{color:var(--accent);padding-right:5px;white-space:nowrap}
#selectionActions button{font-size:12px;white-space:nowrap}
#groupDialog{width:min(480px,92vw);padding:24px;border:1px solid var(--border);border-radius:16px;color:var(--fg);background:var(--panel);box-shadow:var(--shadow)}
#groupDialog::backdrop{background:var(--scrim)}
#groupDialog h2{margin-top:0;font-size:20px}#groupDialog label{display:grid;gap:6px;margin:14px 0 8px}
#groupName{width:100%}#groupError{color:#f4ad9e}#groupDialog .row{margin-top:18px}
.group-palette{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.group-palette button{background:var(--group-fill);color:#263b45;border:2px solid var(--group-stroke);min-height:52px;border-radius:9px}
.group-palette button[aria-pressed=true]{outline:2px solid var(--accent);outline-offset:2px;font-weight:700}
@media(max-width:850px){#selectionActions{flex-wrap:wrap;justify-content:center;width:max-content}#selectionActions button{padding:5px}}

body:not([data-ui-theme]),body[data-ui-theme=brass]{
 --chrome:#10161a;--base:#151d21;--panel:#172025;--control:#233035;--surface:#1e292f;--line:#2b373c;
 --accent:#e6c486;--accent-light:#ffe6b4;--active:#393327;--muted:#b4c1c6;--paper:#f5f5ee;--paper-highlight:#fcfbf6;--dot:#d4d8d4
}
.workspace [hidden],#linkTarget[hidden]{display:none!important}
header.topbar{min-height:48px;padding-block:5px}
.brand-mark{border:none;background:transparent;box-shadow:none}
.brand-mark .atlas-icon{width:28px;height:28px}
.workspace{--right-width:302px}
.workspace.inspector-open{grid-template-columns:var(--left-width,248px) minmax(0,1fr) min(var(--right-width),40vw)}
.workspace.inspector-open.hide-left{grid-template-columns:0 minmax(0,1fr) min(var(--right-width),40vw)}
.workspace.inspector-open .panel.right{position:relative;inset:auto;width:auto;margin:0;border-radius:0;border-width:0 0 0 1px;box-shadow:none}
.workspace.inspector-open .canvas-actions{right:12px}
.stage{container-type:inline-size}
.canvas-toolbar,.canvas-actions{background:linear-gradient(165deg,var(--surface),var(--chrome));border-radius:9px}
.canvas-toolbar button,.canvas-toolbar summary{padding-inline:8px}
.canvas-toolbar #timeQuickAdd,.canvas-toolbar #geoFinish,.canvas-toolbar #planFinish{background:linear-gradient(var(--accent-light),var(--accent));color:var(--on-accent);font-weight:650}
#emptyAlternate{margin-left:7px;background:transparent;color:var(--canvas-ink);border:1px solid var(--dot)}
.empty-canvas button,.detail-body button,#nodeActions button{display:inline-flex;align-items:center;justify-content:center;gap:6px}
.empty-canvas{width:min(404px,calc(100% - 32px));padding:26px 20px}
#nodePlus,#nodeActions,#guideBar,#measureBadge{position:absolute;z-index:3;background:var(--chrome);color:var(--fg);box-shadow:0 4px 12px #10182029;border:1px solid var(--border);border-radius:8px}
#nodePlus{cursor:crosshair;background:var(--accent);color:var(--on-accent);width:28px;height:28px;line-height:20px;font-size:20px;border-radius:50%;padding:0;touch-action:none}
#nodeActions{padding:2px;display:flex;gap:2px}
#nodeActions button{padding:4px 7px;min-height:26px;font-size:12px;background:transparent;border-color:transparent}
#nodeActions button:hover{background:var(--active);color:var(--accent)}
#guideBar,#measureBadge{left:12px;bottom:12px;display:flex;align-items:center;gap:10px;padding:7px 10px;font-size:12px;max-width:calc(100% - 24px)}
#guideBar{background:var(--canvas-card);color:var(--canvas-ink);border-color:var(--dot)}
#guideBar button{white-space:nowrap;font-size:12px;color:var(--canvas-focus);background:none;border:1px solid var(--dot);padding:5px}
#measureBadge{bottom:74px;font-variant-numeric:tabular-nums;pointer-events:none}
#guideText{pointer-events:none}
#linkTarget .row label:nth-child(2){flex:2}
.suggestions{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 10px}
.suggestions button{font-size:12px;min-height:26px;padding:3px 8px;border-radius:14px;color:var(--accent)}
.detail-nav{display:flex;justify-content:space-between;margin-bottom:12px;padding-bottom:5px;border-bottom:1px solid var(--border)}
.detail-nav button{border:0;background:none;font-size:12px;padding:5px 7px;border-radius:5px;white-space:nowrap}
.detail-nav [aria-pressed=true]{color:var(--accent);background:var(--active);box-shadow:inset 0 -2px var(--accent)}
.atlas-context-icon:has(img){height:56px;width:48px;flex:none;overflow:hidden;border-radius:7px}
.atlas-context-icon img{width:100%;height:100%;object-fit:cover}
.panel.right>.hint,.detail-body:not(:empty){display:grid;gap:9px;padding:12px;border:1px solid var(--line);background:var(--base);border-radius:9px;margin:0 0 10px;overflow-wrap:anywhere}
.panel.right>.hint strong{color:var(--fg);font-size:13px}
.panel.right>.hint span{margin-bottom:8px}
.detail-row{display:grid;gap:3px}
.detail-row small{font-size:12px}
.detail-body button,.detail-body input{width:100%;white-space:normal;padding:7px}
.detail-body form{display:grid;gap:6px}
.panel.right .detail-body{min-width:0}
.panel.right .detail-body .detail-body:not(:empty){padding:8px}
.panel.right label.field{min-width:0;flex-wrap:wrap;align-items:center;gap:6px}
.panel.right label.field>span{flex:1 0 104px;min-width:0;max-width:100%;white-space:normal;overflow-wrap:normal;word-break:normal}
.panel.right label.field>input,.panel.right label.field>select,.panel.right label.field>textarea{flex:1 1 105px;width:0;min-width:0;max-width:100%;box-sizing:border-box}
.panel.right label.field>input[type=color]{flex:0 0 60px;width:60px}
.panel.right label.field>input[type=checkbox]{flex:0 0 auto;width:auto}

#geoOsm{color:var(--accent)}
.link-list input{width:100%;margin-block:9px}
.link-list>div{max-height:42vh;overflow:auto}
.link-list>div button{display:flex;align-items:center;gap:8px;width:100%;padding:6px;background:transparent;border-color:transparent}
.link-list>div button[aria-pressed=true],.link-list>div button:hover{background:var(--active);border-color:var(--border);color:var(--accent)}
.link-list>div img,.link-list>div svg{width:28px;height:32px;object-fit:cover;border-radius:5px;flex:none}
.link-list>div svg{padding:4px;background:var(--surface)}
.link-list>div button span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.object-card-dialog .card-save{position:sticky;bottom:-20px;background:var(--panel);padding:10px 0;border-top:1px solid var(--border)}
.object-card-dialog .drop-photo{outline:2px dashed var(--accent);outline-offset:4px}
.object-card-dialog details>summary{cursor:pointer;color:var(--accent);padding:8px 0}
.object-card-dialog .card-upload{cursor:pointer;color:var(--accent)}

#cursorGeo:not(:empty){position:absolute;bottom:66px;right:12px;padding:6px 10px;border-radius:6px;background:var(--chrome);color:var(--fg);pointer-events:none;font-variant-numeric:tabular-nums;font-size:12px}
#canvas:not(:hover)~#cursorGeo{display:none}
@container(max-width:830px){#cursorGeo{display:none}}
#guideBar{pointer-events:none}
#guideCancel{pointer-events:auto}
.canvas-toolbar details[open]>div{max-width:calc(100cqw - 18px)}
.panel.right .atlas-context-icon{flex-shrink:0}
.detail-nav{flex-wrap:wrap}

@container(max-width:1050px){
 .canvas-toolbar button,.canvas-toolbar summary{padding-inline:5px;font-size:12px}
 #guideBar{bottom:68px}
 #measureBadge{bottom:130px}
}
@container(max-width:850px){
 .canvas-toolbar .atlas-icon{display:none}
 .canvas-toolbar button,.canvas-toolbar summary{padding-inline:4px;min-height:29px}
 .canvas-actions button{padding-inline:4px;font-size:12px}
}
@container(max-width:590px){
 .canvas-actions .atlas-icon,#nodeActions .atlas-icon{display:none}
 .canvas-toolbar{left:5px;top:5px;max-width:calc(100% - 10px)}
 .canvas-actions{flex-wrap:wrap}
}
@media(max-width:1100px){
 .workspace{--right-width:245px;--left-width:216px}
 .detail-nav button{font-size:11px;padding-inline:3px}
}
`;
// CSS pixels are used deliberately: browser zoom and Windows scaling reduce
// the effective viewport without changing the user's saved panel widths.
const responsiveCss=`
body{--danger:#ffaaa0;--warning:#ffd19a;--success:#9bd6ad}
body[data-ui-theme=light]{--danger:#a62d2c;--warning:#89520d;--success:#24663c}
body[data-ui-theme=contrast]{--danger:#ffb7ae;--warning:#ffdc58;--success:#aaffbf}
#warnings{color:var(--warning)}
.graph-tools output{color:var(--muted)}
.review-diff-row{padding:5px 0;white-space:pre-wrap;overflow-wrap:anywhere;border-bottom:1px solid var(--line)}
.review-diff-row [data-status=added]{color:var(--success)}
.review-diff-row [data-status=removed]{color:var(--danger)}
.review-diff-row [data-status=changed]{color:var(--warning)}
.review-diff-row [data-status=unchanged]{color:var(--muted)}
:where(input,textarea)::placeholder{color:var(--muted);opacity:1}
.group-palette button:is(:hover:not(:disabled),[aria-pressed=true]){background:var(--group-fill);color:#263b45;border-color:var(--group-stroke)}
#miniMap .mini-map-head button:hover:not(:disabled){background:#e4ebee;color:#20384b}
#miniMap .mini-map-head button:focus-visible{outline-color:#285a75}

dialog [role=alert],dialog [data-event=error],dialog [data-card=error],#groupError{color:var(--danger)}
header.topbar,.sheetbar{min-width:0;flex-wrap:wrap}
header.topbar{position:relative;z-index:12}
.sheetbar{position:relative;z-index:11}
.document-title{min-width:100px}
.top-actions,.workspace-actions{flex-wrap:wrap;min-width:0;max-width:100%}
.workspace-actions{justify-content:flex-end}
.top-menu[open]>div,.view-settings[open]>.view-options,.canvas-toolbar details[open]>div{
  overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;min-width:0;
}
.top-menu[open]>div,.view-settings[open]>.view-options{width:240px;max-width:calc(100vw - 12px)}
.view-options select{width:100%}
.panel{overflow-x:hidden}
.panel :where(details,section,form,.atlas-section,.detail-body,.row,.field,.layer){min-width:0;max-width:100%}
.panel :where(input,select,textarea,button){max-width:100%}
.panel :where(input[type=file],textarea){width:100%}
.panel :where(summary,label,button){overflow-wrap:break-word;word-break:normal}
.panel .row,.panel .layer{flex-wrap:wrap}
.panel .row>label{flex:1 1 108px;min-width:0}
.panel .row>button{flex:1 1 72px;white-space:normal}
.panel .row>select,.panel .row>input:not([type=checkbox]):not([type=color]){flex:1 1 100px;min-width:0}
.panel .field{flex-wrap:wrap}
.panel .field>span{flex:1 0 100px;max-width:100%;min-width:0;overflow-wrap:normal;word-break:normal}
.panel .field>input,.panel .field>select,.panel .field>textarea{flex:1 1 100px;width:0;min-width:0;max-width:100%}
.panel .field>input[type=color]{flex:0 0 48px;width:48px}
.panel .field>input[type=checkbox]{flex:0 0 auto;width:auto}
.panel .atlas-context-top>div:last-child{min-width:0;flex:1}
.atlas-context-meta{overflow-wrap:anywhere}
.panel .detail-body:not(:empty){grid-template-columns:minmax(0,1fr)}
.panel .detail-body :where(button,select,textarea){max-width:100%;min-width:0}
.panel .detail-body button{overflow-wrap:break-word}
.detail-nav button{flex:1 1 auto;white-space:normal;text-align:center}
.atlas-section .tools{grid-template-columns:repeat(2,minmax(0,1fr))}
.atlas-section .tools button{white-space:normal}
.atlas-section pre{white-space:pre-wrap;overflow-wrap:anywhere}
dialog:is(.object-card-dialog,.module-picker,.chart-picker,.atlas-search,#groupDialog){max-width:calc(100vw - 20px)!important;max-height:calc(100dvh - 20px);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-gutter:stable}
.object-card-dialog .row,#groupDialog .row{flex-wrap:wrap;align-items:flex-end;gap:8px}
.object-card-dialog .row>label{flex:1 1 135px;min-width:0;overflow-wrap:break-word}
.object-card-dialog .row>button,#groupDialog .row>button{flex:1 1 105px;white-space:normal}
.object-card-dialog :where(input,select,textarea){min-width:0;max-width:100%}
.object-card-dialog input[type=checkbox]{display:inline-block;width:auto;margin:0 4px 0 0;vertical-align:middle}
.object-card-dialog input[type=color]{width:60px;min-height:32px;padding:3px}
.object-card-dialog .object-card-field>input{flex:1 1 135px}
.object-card-dialog .object-card-field>button{flex:0 0 36px}
.object-card-dialog .object-card-grid>div{min-width:0}
.object-card-dialog .card-save{z-index:2}
#slidePreview{height:clamp(130px,38dvh,360px)!important}
.picker-title h2{min-width:0;overflow-wrap:break-word}
.picker-title button{flex:none}
.module-choice,.chart-choice{min-width:0;overflow-wrap:break-word}
.canvas-toolbar,.canvas-actions{min-width:0}
.canvas-toolbar>span,.module-inline{min-width:0;max-width:100%}
.canvas-toolbar select{max-width:100%}
.canvas-actions{flex-wrap:wrap;justify-content:flex-end}
.canvas-toolbar details[open]>div{width:max-content;min-width:min(130px,calc(100cqw - 12px));max-width:calc(100cqw - 12px)}
.canvas-toolbar details button{white-space:normal;overflow-wrap:break-word;text-align:left}
#guideBar{bottom:calc(var(--actions-height,40px) + 22px);flex-wrap:wrap;gap:5px;max-width:calc(100% - 24px)}
#guideText{min-width:0;overflow-wrap:break-word}
#measureBadge{bottom:calc(var(--actions-height,40px) + var(--guide-height,0px) + 30px)}
#miniMap{bottom:calc(var(--actions-height,40px) + var(--guide-height,0px) + 20px);max-width:calc(100% - 24px);max-height:42%;overflow:auto}
#cursorGeo:not(:empty){bottom:calc(var(--actions-height,40px) + 18px)}
#selectionActions{bottom:calc(var(--actions-height,40px) + 18px);flex-wrap:wrap;justify-content:center}
footer{min-width:0;gap:8px}
#status{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#warnings,#rev{flex:none;white-space:nowrap}
@media(max-width:900px){
  header.topbar{gap:8px;padding:5px 10px}
  .sheetbar{gap:4px;padding:3px 8px}
  .workspace-actions{padding-left:3px}
  .workspace-actions #workspaceSearch{display:inline-flex}
  .workspace{--left-width: min(220px,42vw)!important;--right-width:min(260px,44vw)!important}
}
@media(max-width:730px){
  .document-title{flex:1 0 100%;order:3;padding-left:0;border-left:0}
  .top-actions{margin-left:auto;gap:3px}
  .sheetbar #tabs{flex:1 0 calc(100% - 100px)}
  .workspace-actions{flex:1 0 100%;border-left:0;justify-content:flex-start;padding:0}
  .panel{padding:8px}
  .panel .detail-body:not(:empty),.atlas-section>details,.atlas-section>section,.atlas-inspector>details{padding:8px}
  .atlas-categories{top:-8px}
  dialog:is(.object-card-dialog,.module-picker,.chart-picker,.atlas-search,#groupDialog){padding:13px}
  .object-card-dialog .card-save{bottom:-13px}
  .module-choice{min-height:100px;padding:9px}
  .module-choice .atlas-icon{width:28px;height:28px}
}
@media(max-width:470px){.module-grid,.chart-grid{grid-template-columns:1fr}.workspace-actions button{padding-inline:4px}.top-actions #undo,.top-actions #redo{width:28px}}
@media(max-height:530px){
  .empty-canvas{padding:10px 14px;max-height:70%;overflow:auto}
  #emptyCanvasIcon{width:30px;height:30px}
  .empty-canvas h2{margin:5px 0;font-size:16px}
  .empty-canvas p{font-size:12px;margin:4px auto}
}
`;

// Pure geometry used by both canvas and chrome popovers. Prefer the larger
// usable side if a menu cannot fit below; a short canvas can instead show
// a scrollable overlay rather than placing the controls outside its bounds.
export function menuPlacement(anchor,bounds,size,margin=6,gap=6){
  const left=bounds.left+margin,right=bounds.right-margin,top=bounds.top+margin,bottom=bounds.bottom-margin;
  const width=Math.max(0,Math.min(size.width,right-left));
  const below=Math.max(0,bottom-anchor.bottom-gap),above=Math.max(0,anchor.top-gap-top);
  const useAbove=size.height>below&&above>below;
  let height=Math.max(0,Math.min(size.height,bottom-top,useAbove?above:below)),y=useAbove?anchor.top-gap-height:anchor.bottom+gap;
  if(height<Math.min(72,size.height)){height=Math.max(0,Math.min(size.height,bottom-top));y=top;}
  return {x:Math.max(left,Math.min(anchor.left,right-width)),y:Math.max(top,Math.min(y,bottom-height)),width,height};
}
export function mountWorkspace(api){
  const ws=document.querySelector('.workspace');
  const left=ws.querySelector('.panel:not(.right)'),right=ws.querySelector('.right');
  const canvas=document.getElementById('canvas');
  const el=(tag,txt)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;return n;};
  const button=(text,action)=>{const b=el('button',text);b.type='button';b.onclick=action;return b;};
  const style=el('style');style.textContent=css+premiumCss+guidedCss+responsiveCss+`#taskHome{display:grid;gap:4px}
#taskHome button,#taskBack{display:flex;align-items:center;gap:11px;width:100%;text-align:left;justify-content:flex-start;min-height:36px;padding:8px 10px;background:transparent;border:1px solid transparent;color:var(--fg);border-radius:7px}
#taskHome button:hover,#taskHome button:focus-visible,#taskBack:hover{background:var(--active);border-color:var(--line)}
#taskHome svg,#taskBack{color:var(--accent)}
#taskHome hr{margin:8px 0;border:0;border-top:1px solid var(--line);width:100%}
#taskBack{font-weight:600;margin-bottom:6px}
#taskHome[hidden],#taskBack[hidden],.atlas-categories[hidden],.task-away,#quickType[hidden],#typeOptions[hidden],.atlas-inspector[hidden],.atlas-inspector details[hidden]{display:none!important}
#batchCards summary{cursor:pointer;padding:5px;font-size:12px}
#batchCards>div{position:absolute;bottom:calc(100% + 5px);left:50%;transform:translateX(-50%);background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:10px;width:min(230px,95%);box-shadow:0 4px 18px #0003}
#batchCards label{display:flex;align-items:center;justify-content:space-between;padding:3px}
#batchCards input{width:92px}
#quickType,#typeOptions{display:flex;align-items:center;flex-wrap:wrap;gap:4px;justify-content:center}
#quickType :is(select,input,button){padding:4px 6px;min-height:29px;font-size:12px;max-width:145px}
#quickType #quickSize{width:67px}
#quickType #quickInk{width:31px;padding:2px}
#quickType button[aria-pressed=true],#textMarquee[aria-pressed=true]{background:var(--active);color:var(--accent);border-color:var(--accent)}
#canvas.select-text,#canvas.select-text [data-element]{cursor:crosshair}
#canvas .text-hit{paint-order:stroke;stroke:#75dfdb;stroke-width:3px;stroke-linejoin:round}
#selectionActions{width:max-content;max-width:calc(100% - 18px)}
#selectionActions [hidden]{display:none!important}
#workspaceProperties:disabled{opacity:.5}
#taskHome .section-title{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);font-weight:600;margin:12px 8px 3px}
#taskHome .section-title:first-child{margin-top:3px}
#taskHome button{min-height:34px;padding:6px 8px;line-height:1.3}
#taskHome .atlas-question{margin-left:auto}
#taskHome button[data-task="@more"]{border-color:var(--line);margin-top:6px}
#taskHome button:disabled{opacity:.55}
#taskHome:not([hidden])~.atlas-sheet-caption{display:none}
#taskBack{position:sticky;top:0;background:var(--panel);z-index:3}
.atlas-search .picker-title{margin-bottom:3px;padding-bottom:6px}
.atlas-search-results button{border:0;background:none;display:flex;gap:9px;align-items:center;padding:9px}
.atlas-search-results button:hover,.atlas-search-results button:focus-visible{background:var(--active);color:var(--accent)}
.atlas-search-results h3{margin:10px 0 4px;font-size:12px;color:var(--muted)}
.panel.right .detail-body .detail-body{padding:0;border:none;background:none;margin:0}
.panel.right .detail-body:empty{display:none}
.panel.right .detail-nav{flex-wrap:wrap;gap:2px}
.panel.right .detail-nav button{padding:6px 4px}
.panel.right .field select{min-width:0;max-width:100%}
.panel.right [data-live-style] summary{cursor:pointer;padding:6px 0}
.panel.right [data-live-style] details{margin-top:7px;border-top:1px solid var(--line)}
.view-options label{font-size:12px;color:var(--muted)}
.view-options #schemeTheme{max-width:none;width:100%}
.picker-shortcuts[hidden],.picker-shortcuts button[hidden]{display:none!important}
.picker-shortcuts{display:flex;gap:10px;flex-wrap:wrap;margin:0 0 14px}
.picker-shortcuts button{display:flex;gap:8px;align-items:center}
#ex-shortcuts{display:flex;gap:6px;margin:8px 0}
#ex-shortcuts button{flex:1;min-width:0;padding:7px 3px}
#ex-shortcuts button[aria-pressed=true]{background:var(--active);color:var(--accent);border-color:var(--accent)}
#ex-save{background:var(--accent);color:var(--on-accent);font-weight:650}
#ex-format{margin:4px 0 8px}
#ex-dimensions{padding-block:5px}
#ex-dimensions:empty{display:none}
#ex-imports{margin-top:12px}
#ex-imports summary{font-size:12px}
.canvas-toolbar>span:not([hidden]),.canvas-toolbar .module-inline:not([hidden]){display:contents}
.canvas-toolbar #planFloors{max-width:130px}
.canvas-toolbar #planFloors:has(option:only-child){display:none}
@container(max-width:1240px){
 .canvas-toolbar button,.canvas-toolbar summary{padding-inline:5px;gap:4px}
 .canvas-toolbar button i.atlas-question{margin-inline-start:1px}
 .canvas-toolbar #planFloors{max-width:100px}
 .canvas-toolbar #planPalette .atlas-icon{display:none}
}
@container(max-width:1000px){
 .canvas-toolbar button,.canvas-toolbar summary{padding-inline:4px;gap:3px}
 .canvas-toolbar .atlas-icon{display:none}
}
.atlas-search-results .fast-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));gap:3px 10px}
.atlas-search-results .fast-list button{margin:0;line-height:1.3}
.atlas-search-results .fast-list svg{color:var(--accent);flex:none}
.view-options label select{display:block;margin-top:5px}


`;document.head.append(style);canvas.tabIndex=0;
  const stage=canvas.parentElement;
  for(const [selector,name] of [
    ['.brand-mark','brand'],['#undo','undo'],['#redo','redo'],['#addSheet','plus'],['#canvasPan','pan'],
    ['[data-tool=select]','select'],['[data-tool=rect]','rect'],['[data-tool=text]','text'],
    ['[data-tool=connect]','connect'],['#shapePicker summary','shapes'],['#canvasMenuButton','actions'],
    ['#geoQuickPin','GEO'],['#geoQuickMap','map'],['#infoQuickChart','INFO'],['#nativeSave','save'],['#fit','fit'],
  ])stage.ownerDocument.querySelector(selector).prepend(icon(name));
  const toolIcons={'[data-preset=person]':'person','[data-preset=organization]':'organization','[data-preset=location]':'GEO','[data-preset=document]':'document','[data-preset=decision]':'shapes','#flowLane':'lane','#flowCheck':'check','#structureChild':'plus','#structureLayout':'STRUCTURE','#linkFact':'connect','#quickImage':'image','#infoQuickTable':'table','#infoQuickKpi':'kpi','#timeQuickAdd':'plus','#timeQuickEdit':'edit','#timeQuickView':'TIME','[data-plan-tool=select]':'select','[data-plan-tool=wall]':'wall','[data-plan-tool=room-rect]':'PLAN','[data-plan-tool=door]':'door','[data-plan-tool=window]':'window','[data-plan-tool=dimension]':'dimension','[data-plan-tool=scale]':'scale','[data-geo-tool=select]':'pan','[data-geo-tool=line]':'line','[data-geo-tool=polygon]':'polygon','[data-free-tool=polyline]':'line','[data-free-tool=polygon]':'polygon'};
  for(const [selector,name] of Object.entries(toolIcons))document.querySelector(selector)?.prepend(icon(name));
  const empty=document.getElementById('emptyCanvas');
  const emptyIcon=document.getElementById('emptyCanvasIcon');
  const emptyTitle=document.getElementById('emptyCanvasTitle');
  const emptyHint=document.getElementById('emptyCanvasHint');
  const emptyAction=document.getElementById('emptyCanvasAction');
  const alternate=button('');alternate.id='emptyAlternate';empty.append(alternate);

  for(const [id,key] of [['nodeCard','person'],['nodeDetails','properties'],['geoOsm','map'],['timeRange','dimension'],['timeFilters','properties']])document.getElementById(id).prepend(icon(key));
  const tabsBar=document.getElementById('tabs');
  const sheetButtons=new Map();
  let visibleTabId;
  function syncTabs(sheets,activeId,activate,manage){
    const activeIds=new Set(sheets.map(s=>s.id));
    for(const [id,tab] of sheetButtons){
      if(!activeIds.has(id)){tab.remove();sheetButtons.delete(id);}
    }
    sheets.forEach((s,index)=>{
      let tab=sheetButtons.get(s.id);
      if(!tab){
        tab=button('');tab.append(icon(s.module),el('span'));sheetButtons.set(s.id,tab);
      }
      if(tabsBar.children[index]!==tab)tabsBar.insertBefore(tab,tabsBar.children[index]??null);
      tab.onclick=()=>activate(s);tab.oncontextmenu=e=>{e.preventDefault();manage?.(s);};tab.onkeydown=e=>{if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){e.preventDefault();manage?.(s);}};
      tab.dataset.sheetId=s.id;tab.dataset.module=s.module;tab.dataset.tone=moduleColors[s.module];
      tab.lastElementChild.textContent=s.name;tab.title=descriptions[s.module][0]+' · '+s.name;
      tab.classList.toggle('active',s.id===activeId);
      if(s.id===activeId)tab.setAttribute('aria-current','page');else tab.removeAttribute('aria-current');
    });
    if(visibleTabId!==activeId){
      visibleTabId=activeId;
      sheetButtons.get(activeId)?.scrollIntoView({block:'nearest',inline:'nearest'});
    }
  }
  const categories=[['draw','Малювання'],['create','Створення'],['data','Дані модуля'],['review','Перевірка'],['output','Експорт / показ']];
  const groups=new Map(),tabs=new Map(),nav=el('nav');
  nav.className='atlas-categories';nav.setAttribute('aria-label','Панелі аркуша');
  const original=[...left.children];
  const assignments={
    'wiz-module':'create','parser-text':'create','link-label':'data','geo-name':'data','ts-time':'data',
    'fp-flow':'data','if-page':'data','cmp-source':'data','media-file':'data','rv-capture':'review','ex-format':'output','show-mode':'output',
  };
  let sheetKey,active='draw',pro=false,leftVisible=false,rightPreference=false,focusRestore;
  const toolMenus=[...stage.querySelectorAll('.canvas-toolbar details')];
  const menus=[...toolMenus,...document.querySelectorAll('.top-menu')];
  function placeMenu(d){
    const pop=d.querySelector(':scope > div'),summary=d.querySelector(':scope > summary');
    if(!pop||!summary||!d.open)return;
    if(!summary.getClientRects().length){d.open=false;return;}
    const bounds=toolMenus.includes(d)?stage.getBoundingClientRect():{left:0,top:0,right:innerWidth,bottom:innerHeight};
    // Measure the natural content, not the height left over from a prior opening.
    Object.assign(pop.style,{left:'0px',right:'auto',top:'0px',translate:'none',minWidth:'0px',maxWidth:Math.max(0,bounds.right-bounds.left-12)+'px',maxHeight:'none'});
    if(toolMenus.includes(d))pop.style.minWidth=Math.max(0,Math.min(130,bounds.right-bounds.left-12))+'px';
    const box=pop.getBoundingClientRect(),a=summary.getBoundingClientRect();
    const fit=menuPlacement(a,bounds,{width:box.width,height:box.height});
    pop.style.maxHeight=fit.height+'px';
    // Grid wrapping and the scrollbar can change both axes at fractional zoom.
    const actual=pop.getBoundingClientRect();
    const x=Math.max(bounds.left+4,Math.min(fit.x,bounds.right-actual.width-4));
    const y=Math.max(bounds.top+4,Math.min(fit.y,bounds.bottom-actual.height-4));
    pop.style.translate=(x-actual.left)+'px '+(y-actual.top)+'px';
  }
  function registerMenu(menu){
    new MutationObserver(()=>{if(menu.open)placeMenu(menu);}).observe(menu,{attributes:true,attributeFilter:['open']});
    menu.addEventListener('toggle',()=>{
      if(!menu.open)return;
      for(const d of menus)if(d!==menu)d.open=false;
      placeMenu(menu);
    });
  }
  menus.forEach(registerMenu);
  document.addEventListener('pointerdown',e=>{for(const d of menus)if(d.open&&!d.contains(e.target))d.open=false;},true);
  document.addEventListener('keydown',e=>{
    const open=menus.find(d=>d.open);
    if(e.key==='Escape'&&open&&!document.querySelector('dialog[open]')){
      e.preventDefault();e.stopPropagation();open.open=false;open.querySelector('summary')?.focus();
    }
  },true);
  const actions=stage.querySelector('.canvas-actions'),guide=stage.querySelector('#guideBar');
  const layoutObserver=new ResizeObserver(()=>{
    for(const [key,node] of [['actions',actions],['guide',guide]]){
      const value=(node?.offsetHeight??0)+'px',name='--'+key+'-height';
      if(stage.style.getPropertyValue(name)!==value)stage.style.setProperty(name,value);
    }
    menus.forEach(placeMenu);
  });
  for(const node of [stage,stage.querySelector('.canvas-toolbar'),actions,guide,document.querySelector('.topbar'),document.querySelector('.sheetbar')])if(node)layoutObserver.observe(node);
  const dataNames={GEO:'Карта',TIME:'Події',INFO:'Діаграми',PLAN:'Розміри',LINK:'Зв’язки',STRUCTURE:'Ієрархія',FLOW:'Процес',FREE:'Композиція'};
  function select(k){
    if(!groups.has(k)&&k!=='home')return;
    home.hidden=k!=='home';back.hidden=!home.hidden;nav.hidden=!pro||!home.hidden;
    for(const n of left.querySelectorAll('.task-away'))n.classList.remove('task-away');
    active=k;
    for(const [id,section] of groups){section.hidden=id!==k;tabs.get(id).setAttribute('aria-pressed',String(id===k));}
    left.scrollTop=0;
  }
  for(const [k,title] of categories){
    const section=el('div');section.className='atlas-section';section.dataset.category=k;groups.set(k,section);
    const b=button(title,()=>{select(k);sync();});b.dataset.categoryTab=k;tabs.set(k,b);nav.append(b);
  }
  for(const child of original){
    const key=Object.keys(assignments).find(id=>child.querySelector('#'+id));
    groups.get(assignments[key]??'draw').append(child);
  }
  const sectionCaption=el('div');sectionCaption.className='atlas-sheet-caption';left.append(sectionCaption,nav,...groups.values());

  const catalogue=el('section'),list=el('div'),filter=el('input'),count=el('strong');
  catalogue.className='link-list';filter.placeholder='Знайти картку';filter.setAttribute('aria-label',filter.placeholder);
  catalogue.append(count,filter,list);groups.get('draw').prepend(catalogue);
  let indexedSheet,entities,rows=[];
  function listCards(){
    const term=filter.value.toLocaleLowerCase('uk').trim();
    const matches=term?rows.filter(r=>r.text.toLocaleLowerCase('uk').includes(term)):rows;
    count.textContent='Картки · '+matches.length;
    list.replaceChildren(...matches.slice(0,80).map(({v,text,org})=>{
      const b=button('',()=>api.navigate(v));b.title=text;
      if(v.photo){const img=el('img');img.src=v.photo.data;img.alt='';b.append(img);}
      else b.append(icon(org?'organization':'person'));
      b.append(el('span',text));b.dataset.view=v.id;return b;
    }));
    if(matches.length>80)list.append(el('small','Перші 80 збігів. Уточніть пошук.'));
  }
  filter.oninput=listCards;
  function indexCards(sheet,one){
    catalogue.hidden=sheet.module!=='LINK';
    if(catalogue.hidden||active!=='draw'||!leftVisible){
      if(indexedSheet){rows=[];indexedSheet=entities=null;list.replaceChildren();filter.value='';}
      return;
    }
    const people=api.project().entities;
    if(indexedSheet!==sheet||entities!==people){
      if(indexedSheet?.id!==sheet.id)filter.value='';
      indexedSheet=sheet;entities=people;
      const byId=new Map(people.map(f=>[f.id,f]));
      const visible=visibleElementIds(sheet,{includeTransparent:true});
      rows=sheet.elements.filter(v=>v.fact?.kind==='entity'&&visible.has(v.id)).map(v=>{
        const f=byId.get(v.fact.id);
        return {v,text:v.labelOverride??f.label,org:/організаці|компані|підприємств/i.test(f.category)||/^ТОВ /.test(f.label)};
      });
      listCards();
    }
    for(const b of list.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.view===one?.id));
  }

  // A short task list leads to the original controls. Keep a single instance
  // of each editor so drafts, validation and keyboard search stay in sync.
  const home=el('div'),back=button('‹  Усі інструменти',()=>{pro=false;select('home');sync();});
  home.id='taskHome';back.id='taskBack';left.prepend(back,home);
  const tasks={
   LINK:[['Додати особу','person','!person'],['Додати організацію','organization','!organization'],['Знайти картку','search','@cards'],['Створити зв’язок','connect','!linkFact'],['Аналіз зв’язків','LINK','!graphToolsToggle'],['Розташувати картки','shapes','!designStudio']],
   GEO:[['Позначити місце','GEO','!geoQuickPin'],['Знайти адресу','search','geo-address'],['Прокласти маршрут','line','geo-driving'],['Намалювати зону','polygon','!geo:polygon'],['Підкладка карти','map','geo-overview'],['Вимірювання','scale','geo-measure']],
   TIME:[['Додати подію','plus','!timeQuickAdd'],['Вибрати період','TIME','!timeRange'],['Фільтрувати події','search','!timeFilters'],['Прогалини та збіги','check','ts-gapdays'],['Взяти наявну подію','document','ts-events']],
   STRUCTURE:[['Додати посаду','plus','!rect'],['Створити підпорядкування','connect','!connect'],['Упорядкувати','STRUCTURE','!structureLayout'],['Порівняти призначення','TIME','ts-before'],['Перевірити частки','check','ts-ownership']],
   FLOW:[['Додати крок','plus','!rect'],['Додати рішення','shapes','!decision'],['З’єднати кроки','connect','!connect'],['Додати доріжку','lane','!flowLane'],['Перевірити схему','check','!flowCheck'],['Відкрити BPMN','document','fp-xml']],
   PLAN:[['Кімната','PLAN','!plan:room-rect'],['Стіна','wall','!plan:wall'],['Двері','door','!plan:door'],['Вікно','window','!plan:window'],['Задати масштаб','scale','!plan:scale'],['Площі приміщень','table','!fp-rooms'],['Ізометрія та поверхи','PLAN','!fp-views']],
   INFO:[['Побудувати діаграму','INFO','!infoQuickChart'],['Створити таблицю','table','!infoQuickTable'],['Показати підсумок','plus','!infoQuickKpi'],['Вставити аркуш','document','cmp-source'],['Формат сторінки','scale','if-page']],
   FREE:[['Додати текст','edit','!text'],['Намалювати блок','shapes','!rect'],['Малювати олівцем','line','!free:pencil'],['З’єднати об’єкти','connect','!connect'],['Додати діаграму','INFO','if-choose']]
  };
  const timeBox=document.getElementById('ts-time');
  if(timeBox){
   const detail=timeBox.querySelector('details');
   for(const [label,first,last] of [['Наявні події','ts-events','ts-view'],['Прогалини та збіги','ts-gapdays','ts-overlap']]){
    const box=el('details');box.append(el('summary',label));timeBox.append(box);
    let node=document.getElementById(first);if(first==='ts-gapdays')node=node.parentElement;
    while(node){const next=node.nextElementSibling;box.append(node);if(node.id===last)break;node=next;}
   }
   detail.querySelector('summary').textContent='Розширене введення події';
  }
  function openTask(target){
   if(target==='@groups'){api.openGroups();return;}
   if(target==='!designStudio'){document.getElementById('designStudio').click();return;}
   if(target==='@more'){leftVisible=true;if(innerWidth<1100)rightPreference=false;pro=true;select('data');sync();return;}
   if(target==='@cards'){leftVisible=true;if(innerWidth<1100)rightPreference=false;select('draw');sync();filter.focus();return;}
   if(!target.startsWith('!')){
    const node=document.getElementById(target);
    reveal(node);
    if(target==='ex-imports'){node.open=true;node.querySelector('summary').focus();}
    return;
   }
   const key=target.slice(1),[area,tool]=key.split(':');
   const control=tool?document.querySelector('[data-'+area+'-tool="'+tool+'"]'):document.getElementById(key)??document.querySelector('[data-preset="'+key+'"],[data-tool="'+key+'"]');
   if(!control)return;
   if(key==='fp-rooms'||key==='fp-views')reveal(control);
   else{leftVisible=false;sync();}
   control.click();
  }
  function menuFor(module){
   home.replaceChildren();
   const add=([label,glyph,target])=>{
    const entry=button(label,()=>openTask(target));entry.dataset.task=target;
    entry.prepend(icon(glyph));home.append(entry);
   };
   function heading(title){const node=el('div',title);node.className='section-title';home.append(node);}
   heading(descriptions[module][0]);
   tasks[module].forEach(add);
   heading('Аркуш');
   if(module!=='LINK')add(['Оформлення аркуша','shapes','!designStudio']);
   if(!['GEO','TIME','PLAN'].includes(module))add(['Аналітичні групи','panel','@groups']);
   add(['Шари','panel','addLayer']);
   if(!['TIME','GEO'].includes(module))add(['Зображення','image','media-file']);
   add(['Схема з тексту','document','parser-text']);
   add(['Імпорт файлів','document','ex-imports']);
   add(['Інші інструменти','properties','@more']);
   const group=home.querySelector('[data-task="@groups"]');
   if(group)group.id='taskGroups';
  }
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
  const noSelection=el('p');
  noSelection.className='hint';const context=el('section');context.className='atlas-context';const contextTop=el('div');contextTop.className='atlas-context-top';const contextIcon=el('div');contextIcon.className='atlas-context-icon';const contextText=el('div'),contextTitle=el('div'),contextMeta=el('div');contextTitle.className='atlas-context-title';contextMeta.className='atlas-context-meta';contextText.append(contextTitle,contextMeta);contextTop.append(contextIcon,contextText);const contextAction=button('Відкрити картку',()=>api.openSelected?.());contextAction.className='atlas-context-action';contextAction.prepend(icon('edit'));context.append(contextTop,contextAction);right.append(noSelection,context,inspector);
  const paintDetails=selectionPanel({api,el,button,icon,right,context,inspector,contextIcon,contextMeta,contextAction});
  const bars=el('div');bars.className='workspace-actions';
  const mode=button('Інші інструменти',()=>{settings.open=false;leftVisible=true;if(innerWidth<1100)rightPreference=false;pro=!pro;select(pro?'data':'home');sync();});
  mode.id='workspaceMode';
  const panels=button('Інструменти',()=>{leftVisible=!leftVisible;if(leftVisible)select('home');if(leftVisible&&innerWidth<1100)rightPreference=false;focusRestore=null;sync();});
  panels.id='workspacePanels';panels.prepend(icon('panel'));
  const properties=button('Властивості',()=>{rightPreference=right.hidden;if(rightPreference&&innerWidth<1100)leftVisible=false;focusRestore=null;sync();});
  properties.id='workspaceProperties';properties.prepend(icon('properties'));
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
  for(const [id,title] of UI_THEMES){
    const o=el('option',title);o.value=id;theme.append(o);
  }
  theme.value=readTheme();document.body.dataset.uiTheme=theme.value;
  theme.onchange=()=>{theme.value=writeTheme(theme.value);document.body.dataset.uiTheme=theme.value;};
  const uiLabel=el('label','Тема інтерфейсу'),paperLabel=el('label','Тема схеми');
  uiLabel.append(theme);paperLabel.append(document.getElementById('schemeTheme'));
  options.append(focus,mode,uiLabel,paperLabel);
  for(const [side,title,initial] of [['left','Ширина інструментів',248],['right','Ширина властивостей',302]]){
    const l=el('label',title),r=el('input');
    r.type='range';r.min='210';r.max='330';r.value=String(initial);
    r.oninput=()=>ws.style.setProperty('--'+side+'-width',r.value+'px');
    l.append(r);options.append(l);
  }
  settings.append(options);menus.push(settings);registerMenu(settings);
  const search=el('dialog');search.className='atlas-search';
  const query=el('input');query.placeholder='Назва об’єкта, аркуша або команди';
  query.setAttribute('aria-label','Пошуковий запит');
  const results=el('div');results.className='atlas-search-results';
  const searchHead=el('div');searchHead.className='picker-title';
  searchHead.append(el('strong','Пошук у проєкті та команди'),button('Закрити',()=>search.close()));
  search.append(searchHead,query,results);
  document.body.append(search);
  const find=button('Пошук',()=>{query.value='';search.showModal();query.focus();paint();});
  find.id='workspaceSearch';find.title='Пошук (Ctrl+F)';find.prepend(icon('search'));
  function reveal(node){
    if(!node)return;
    const section=node.closest('.atlas-section');
    if(section){leftVisible=true;if(innerWidth<1100)rightPreference=false;select(section.dataset.category);}else{rightPreference=true;if(innerWidth<1100)leftVisible=false;}
    if(section&&!pro){
      for(const sibling of section.children)if(!sibling.contains(node))sibling.classList.add('task-away');
      if(node.closest('#ts-time')){
        for(const sibling of timeBox.children)if(!sibling.contains(node))sibling.classList.add('task-away');
      }
    }
    if(!section&&node.id==='preset')pro=true;
    sync();
    for(let p=node.parentElement;p&&p!==ws;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
    search.close();node.scrollIntoView({block:'nearest'});node.focus({preventScroll:true});
  }
  function paint(){
    results.replaceChildren();
    const normalize=s=>s.toLocaleLowerCase('uk').replace(/[’'ʼ]/g,'').trim();
    const q=normalize(query.value),match=t=>normalize(t).includes(q);
    const commands=[...home.querySelectorAll('button:not(:disabled)')].map(b=>[b.textContent.trim(),()=>openTask(b.dataset.task)]);
    commands.push(['Експорт та друк PDF, PNG, SVG',()=>document.getElementById('exportMore').click()],
      ['Додати аркуш',()=>document.getElementById('addSheet').click()],
      ['Вмістити на екрані',()=>document.getElementById('fit').click()],
      ['Довідка',()=>document.getElementById('openGuide').click()]);
    const found=commands.filter(([label])=>match(label));
    if(found.length){
      results.append(el('h3',q?'Команди':'Швидкі дії'));
      const list=el('div');list.className='fast-list';results.append(list);
      for(const [label,action] of found){
       const b=button(label,()=>{search.close();action();});
       const source=[...home.querySelectorAll('button')].find(n=>n.textContent.trim()===label);
       b.prepend(source?.querySelector('svg')?.cloneNode(true)??icon('document'));list.append(b);
      }
    }
    if(!q)return;
    let count=0;
    const nearby=[];
    const add=(name,action)=>{
      if(!count)results.append(el('h3','Збіги у проєкті'));
      if(count++<80)results.append(button(name,action));
    };
    const p=api.project(),facts=new Map([...p.entities.map(e=>['entity:'+e.id,e.label]),...p.events.map(e=>['event:'+e.id,e.label]),...p.relations.map(e=>['relation:'+e.id,e.label])]);
    for(const s of p.sheets){
      const visible=visibleElementIds(s,{includeTransparent:true});
      if(match(s.name+' '+s.module))add('Аркуш · '+s.name,()=>{search.close();api.locate(s.id,null);});
      for(const e of s.elements){
        const name=e.labelOverride??(e.fact?facts.get(e.fact.kind+':'+e.fact.id):e.label)??'';
        if(!name)continue;
        if(!match(name)){
          if(!count&&!found.length&&nearby.length<10&&q.length>=5&&q.length<=140&&name.length<=250){
            const key=normalize(name);
            if(similarName(q,key)||key.split(/\s+/).some(word=>similarName(q,word)))nearby.push({s,e,name,hidden:!visible.has(e.id)});
          }
          continue;
        }
        add(s.name+' · '+name+(visible.has(e.id)?'':' · приховано'),()=>{search.close();api.locate(s.id,e.id);});
      }
    }
    const seen=new Set(found.map(([label])=>normalize(label)));
    for(const node of ws.querySelectorAll('.atlas-section button,.atlas-inspector button')){
      const key=normalize(node.textContent);
      if(node.disabled||seen.has(key))continue;
      if(node.closest('[hidden]:not(.atlas-section):not(.panel)')||!node.textContent.trim()||!match(node.textContent))continue;
      seen.add(key);add('Команда · '+node.textContent.trim(),()=>reveal(node));
    }
    if(!count&&!found.length&&nearby.length){
      results.append(el('h3','Можливо, ви шукали'));
      for(const {s,e,name,hidden} of nearby)results.append(button(s.name+' · '+name+(hidden?' · приховано':''),()=>{search.close();api.locate(s.id,e.id);}));
    }else if(!count&&!found.length)results.append(el('p','Збігів немає. Спробуйте коротшу назву.'));
    else if(count>80)results.append(el('p','Показано перші 80 збігів'));
  }
  query.oninput=paint;
  search.addEventListener('keydown',e=>{
    e.stopPropagation();
    if(e.isComposing)return;
    const buttons=[...results.querySelectorAll('button')],i=buttons.indexOf(e.target);
    if(e.key==='Enter'&&e.target===query&&query.value.trim()){e.preventDefault();buttons[0]?.click();}
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
     e.preventDefault();
     const next=e.key==='ArrowDown'?i+1:i-1;
     (buttons[next]??query).focus();
    }
  });
  window.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&(e.key.toLowerCase()==='f'||e.code==='KeyF')&&!document.querySelector('dialog[open]')){e.preventDefault();find.click();}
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
    choice.className='module-choice';choice.dataset.pickModule=module;choice.dataset.tone=moduleColors[module];
    choice.append(icon(module),el('strong',title),el('span',description));choices.append(choice);
  }
  const shortcuts=el('div');shortcuts.className='picker-shortcuts';
  for(const [id,label,glyph] of [['nativeOpen','Відкрити проєкт','document'],['demo','Переглянути приклад','shapes']]){
   const b=button(label,()=>{picker.close();localStorage.setItem('atlas.workspace-started','1');document.getElementById(id).click();});
   b.prepend(icon(glyph));b.dataset.start=id;shortcuts.append(b);
  }
  picker.append(pickerHeader,shortcuts,choices);
  document.body.append(picker);
  function choose(title,action){
    shortcuts.hidden=action===api.addSheet;
    shortcuts.querySelector('[data-start=nativeOpen]').hidden=document.getElementById('nativeOpen').hidden;
    heading.textContent=title;next=action;picker.showModal();choices.firstElementChild.focus();}
  document.getElementById('new').onclick=()=>{
    document.getElementById('nativeOptions').open=false;
    choose('Новий проєкт',api.create);
  };
  document.getElementById('addSheet').onclick=()=>choose('Додати аркуш',api.addSheet);
  document.getElementById('exportMore').onclick=()=>{
    document.getElementById('outputMenu').open=false;leftVisible=true;
    if(innerWidth<1100)rightPreference=false;
    select('output');sync();
    const control=document.querySelector('#ex-format');
    const details=control?.closest('details');
    if(details)details.open=true;
    control?.focus();
  };
  document.getElementById('export').addEventListener('click',()=>{document.getElementById('outputMenu').open=false;});

  function sync(){
    const sheet=api.sheet(),available=api.selection(),hasSelection=available.length>0;
    const specialized=['TIME','GEO','PLAN'].includes(sheet.module);
    const start=emptyStart[sheet.module];
    empty.hidden=!start||sheet.elements.length>0;
    if(sheet.id!==sheetKey){
      sheetKey=sheet.id;rightPreference=innerWidth>=1400;leftVisible=false;focusRestore=null;menuFor(sheet.module);
      select(pro?'data':'home');
      for(const section of left.querySelectorAll('details[open]'))section.open=false;
      if(sheet.module==='LINK')document.getElementById('layerTools').open=true;
    }
    if(start&&empty.dataset.module!==sheet.module){
      empty.dataset.module=sheet.module;
      const [title,hint,label,target]=start;
      emptyTitle.textContent=title;emptyHint.textContent=hint;emptyAction.textContent=label;
      emptyIcon.replaceChildren(icon(sheet.module));
      alternate.hidden=!['LINK','PLAN'].includes(sheet.module);
      if(!alternate.hidden){
        const link=sheet.module==='LINK';
        emptyAction.prepend(icon(link?'person':'PLAN'));alternate.textContent=link?'Організація':'Стіна';
        alternate.prepend(icon(link?'organization':'wall'));
        alternate.onclick=()=>link?api.firstCard('organization'):document.querySelector('[data-plan-tool=wall]').click();
      }
      emptyAction.onclick=()=>{
        if(target==='room'){document.querySelector('[data-plan-tool=room-rect]').click();canvas.focus({preventScroll:true});return;}
        if(target==='person'){api.firstCard('person');return;}
        if(target==='timeQuickAdd'){document.getElementById(target).click();return;}
        if(target==='infoQuickChart'){document.getElementById(target).click();return;}
        document.querySelector(`[data-tool="${target}"]`).click();canvas.focus({preventScroll:true});
      };
    }
    const grouped=home.querySelector('#taskGroups');
    if(grouped){
     grouped.disabled=!sheet.elements.some(e=>e.kind==='shape');
     grouped.title=grouped.disabled?'Спочатку додайте картки':'Відкрити окремий вигляд для аналізу й друку';
    }
    tabs.get('draw').textContent=sheet.module==='LINK'?'Огляд':'Шари';
    tabs.get('data').textContent=dataNames[sheet.module]??'Дані модуля';
    tabs.get('review').hidden=!pro&&active!=='review';
    tabs.get('output').hidden=!pro&&active!=='output';
    mode.textContent=pro?'Менше інструментів':'Інші інструменти';
    mode.setAttribute('aria-pressed',String(pro));
    const drawings=document.getElementById('drawingTools');
    drawings.hidden=specialized||!pro;
    document.getElementById('drawingPalette').hidden=specialized;
    const module=sheet.module;for(const [id,m] of [['linkQuick','LINK'],['structureQuick','STRUCTURE'],['flowQuick','FLOW'],['freeQuick','FREE'],['infoQuick','INFO']])document.getElementById(id).hidden=module!==m;
    const rect=document.querySelector('[data-tool=rect]'),connect=document.querySelector('[data-tool=connect]');rect.hidden=module==='INFO';connect.hidden=module==='INFO'||module==='LINK'&&!pro;rect.lastChild.nodeValue=({LINK:'Об’єкт',STRUCTURE:'Посада',FLOW:'Дія'}[module]??'Блок');Array.from(connect.childNodes).find(n=>n.nodeType===3).nodeValue=({STRUCTURE:'Підпорядкування',FLOW:'Перехід',LINK:'Проста лінія'}[module]??'Зв’язок');
    document.getElementById('shapePicker').hidden=module==='INFO'&&!pro;document.getElementById('quickImage').hidden=!['FREE','INFO'].includes(module);document.getElementById('structureChild').disabled=available.length!==1||available[0]?.fact?.kind!=='entity';
    document.getElementById('planPalette').hidden=sheet.module!=='PLAN';
    document.getElementById('timePalette').hidden=sheet.module!=='TIME';
    document.getElementById('timeQuickEdit').disabled=available.length!==1||available[0]?.kind!=='time';
    const timeView=document.getElementById('timeQuickView');Array.from(timeView.childNodes).find(n=>n.nodeType===3).nodeValue=sheet.timelineView==='lanes'?'Хронологічні картки':sheet.timelineView==='cards'?'Шкала часу':'Тематичні смуги';
    document.getElementById('geoPalette').hidden=sheet.module!=='GEO';
    document.getElementById('infoQuickChart').hidden=sheet.module!=='INFO';
    document.getElementById('entityTools').hidden=specialized||(!pro&&!['LINK','STRUCTURE'].includes(sheet.module));
    document.getElementById('snapOptions').hidden=!pro;
    sectionCaption.textContent=descriptions[module][0];context.hidden=!hasSelection;const one=available.length===1?available[0]:null;contextTitle.textContent=one?(api.label(api.project(),one)||(one.kind==='connector'?'Лінія зв’язку':'Без назви')):available.length+' об’єктів';contextMeta.textContent=one?((one.kind==='shape'?({person:'Особа',round:'Картка',document:'Документ'}[one.shape]??'Фігура'):({connector:'Зв’язок',time:'Подія',geo:'Геооб’єкт',planMark:'Елемент плану',visual:'Діаграма',rasterImage:'Зображення',flowLane:'Доріжка',group:'Група'}[one.kind]??'Об’єкт'))+' · '+(sheet.layers.find(l=>l.id===one.layerId)?.name??'')):'Групове виділення';contextIcon.replaceChildren(icon(one?.kind==='shape'&&one.shape==='person'?'person':module));contextAction.hidden=!one||!['shape','time','visual','geo','planMark','group'].includes(one.kind);contextAction.disabled=!!one&&sheet.layers.find(l=>l.id===one.layerId)?.locked===true;
    const rightOpen=rightPreference&&hasSelection;
    properties.disabled=!hasSelection;
    properties.title=properties.disabled?'Спочатку виберіть об’єкт на полотні':'Властивості вибраного';
    if(innerWidth<1100&&rightOpen)leftVisible=false;
    nav.hidden=!pro||active==='home';
    ws.dataset.module=module;
    right.hidden=!rightOpen;inspector.hidden=!hasSelection&&!pro;
    noSelection.hidden=true;
    inspector.children[1].hidden=!available.some(e=>e.kind==='shape')&&!pro;
    inspector.children[2].hidden=inspector.children[1].hidden;
    inspector.children[3].hidden=!pro;
    indexCards(sheet,one);
    if(rightOpen)paintDetails(one,sheet,pro);else paintDetails(null,sheet,pro);
    if(!pro){
      inspector.children[0].hidden=true;
      inspector.children[1].hidden=available.length<2||!available.every(e=>e.kind==='shape');
      inspector.children[2].hidden=true;
      if(available.length>1)contextAction.hidden=true;
    }else inspector.children[0].hidden=false;
    document.getElementById('rev').hidden=!pro;
    ws.classList.toggle('hide-left',!leftVisible);ws.classList.toggle('inspector-open',rightOpen);
    panels.setAttribute('aria-pressed',String(leftVisible));
    properties.setAttribute('aria-pressed',String(rightOpen));
    focus.setAttribute('aria-pressed',String(!!focusRestore));
    if(search.open)paint();
  }
  let narrow=innerWidth<1100;
  window.addEventListener('resize',()=>{
    const next=innerWidth<1100;
    // Avoid recreating the inspector on every resize while an input is edited.
    if(narrow!==next){narrow=next;sync();}
    menus.forEach(placeMenu);
  });
  sync.choose=choose;
  sync.tabs=syncTabs;
  sync.openPanel=id=>{
    const control=document.getElementById(id);
    if(control)reveal(control);
  };
  return sync;
}

