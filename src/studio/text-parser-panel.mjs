import {parseTable} from '../core/geo-import.mjs';
import {parseSmartPaste} from '../core/smart-paste.mjs';
import {applyBrief,duplicateSuggestions,similarSuggestions} from '../core/text-parser.mjs';
export function mountTextParser(api){
  const panel=document.createElement('details');panel.innerHTML=`<summary>Створити схему з тексту</summary><p class="hint">Офлайн, правила UA/RU/EN. Не розуміє довільну прозу. Перевіряйте кожен фрагмент. Приклади: Особа: Іван Петренко; A -&gt; B | володіє; Alice Smith works at Acme Ltd.; 2026-01-01: Подія; 50,26. Кожен приклад з нового рядка.</p><input id="parser-source" class="full" placeholder="Назва джерела" value="Текстова довідка"><input id="parser-file" class="full" type="file" accept=".txt,.md,.csv,.tsv"><textarea id="parser-text" style="width:100%;height:130px" placeholder="Вставте текст або відкрийте UTF-8 файл"></textarea><details><summary>DOCX / PDF / OCR</summary><p class="hint">DOCX: основний текст. PDF: текстовий шар, сторінки 1–50, та OCR до п’яти сторінок без тексту. PDF потребує Poppler, OCR потребує Tesseract. Розпізнавання ліній недоступне. Результат перевіряйте за оригіналом.</p><select id="parser-lang" class="full"><option value="ukr+rus+eng">Українська + російська + English</option><option value="ukr">Українська</option><option value="rus">Російська</option><option value="eng">English</option></select><button id="parser-document" class="full">Відкрити документ / зображення</button></details><p class="hint">Розумна вставка: Ctrl+V у поле вище. TSV-заголовки: from,to,relation або date,event або name,category або lat,lon (розділені табуляцією).</p><button id="parser-scan" class="full">Розпізнати текст / таблицю</button><label class="field"><span>Об’єднати однакові назви лише в цьому імпорті</span><input id="parser-merge" type="checkbox"></label><button id="parser-all" class="full">Позначити всі після перегляду</button><button id="parser-none" class="full">Зняти всі позначки</button><div id="parser-review" style="max-height:360px;overflow:auto"></div><button id="parser-apply" class="full">Створити аркуші з підтверджених</button><pre id="parser-result" style="white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.4 Arial" aria-live="polite"></pre>`;
  document.querySelector('.workspace .panel').append(panel);const $=id=>panel.querySelector('#parser-'+id),result=$('result'),review=$('review');let draft=[],stamp=null;
  function paint(){review.replaceChildren();for(const r of draft){const block=document.createElement('div');block.style.cssText='padding:8px 0;border-bottom:1px solid #516779';const check=document.createElement('input');check.type='checkbox';check.checked=r.accepted;check.onchange=()=>{r.accepted=check.checked;};const title=document.createElement('label');title.append(check,document.createTextNode(' '+r.kind+' · рядок '+r.line+' · '+r.rule));block.append(title);const excerpt=document.createElement('p');excerpt.className='hint';excerpt.textContent=r.excerpt;block.append(excerpt);for(const k of r.kind==='relation'?['from','to','label']:r.kind==='event'?['label','date']:r.kind==='entity'?['label','category']:['label']){const input=document.createElement(k==='category'?'select':'input');input.className='full';input.setAttribute('aria-label',k);if(k==='category')for(const c of ['person','organization','entity','email','phone','identifier','address','date','coordinate']){const o=document.createElement('option');o.value=o.textContent=c;input.append(o);}else input.type='text';input.value=r[k];input.oninput=()=>{r[k]=input.value;r.accepted=false;check.checked=false;};block.append(input);}review.append(block);}}
  const run=fn=>async()=>{try{await fn();}catch(e){result.textContent=e.message;}};
  const columns=document.createElement('details');
  columns.innerHTML='<summary>Зіставити стовпці CSV / TSV</summary><select id="parser-sep" class="full"><option value=";">Крапка з комою</option><option value=",">Кома</option><option value="tab">Табуляція</option></select><select id="parser-schema" class="full"><option value="from,to,relation">Зв’язки</option><option value="date,event">Події</option><option value="name,category">Сутності</option><option value="lat,lon">Координати</option></select><button id="parser-columns" class="full">Прочитати заголовки</button><div id="parser-assign"></div>';
  $('scan').before(columns);
  $('columns').onclick=run(()=>{
   const input=$('text').value,delimiter=$('sep').value==='tab'?'\t':$('sep').value;
   if(input.length>200000)throw Error('Розділіть таблицю на частини');
   const [header,...rows]=parseTable(input,delimiter);
   const keys=$('schema').value.split(','),box=$('assign');box.replaceChildren();
   if(!header||header.length<keys.length||!rows.length)throw Error('Перевірте роздільник і заголовки');
   const names={from:'Від кого',to:'До кого',relation:'Зв’язок',date:'Дата ISO',event:'Подія',name:'Назва',category:'Категорія',lat:'Широта',lon:'Довгота'};
   const fields=keys.map((key,i)=>{
    const l=document.createElement('label'),select=document.createElement('select');select.className='full';
    header.forEach((v,j)=>select.add(new Option((j+1)+' · '+v.slice(0,80),String(j))));
    const match=header.findIndex(v=>v.trim().toLowerCase()===key);select.selectedIndex=match<0?i:match;
    l.append(names[key],select);box.append(l);return select;
   });
   const apply=document.createElement('button');apply.textContent='Переглянути вибрані дані';apply.className='full';box.append(apply);
   apply.onclick=run(()=>{
    if(input!==$('text').value)throw Error('Прочитайте заголовки повторно');
    const order=fields.map(f=>Number(f.value));if(new Set(order).size!==order.length)throw Error('Виберіть різні стовпці');
    const categories={особа:'person',людина:'person',лицо:'person',організація:'organization',организация:'organization',компанія:'organization',телефон:'phone',адреса:'address',адрес:'address'};
    const selected=rows.map((r,i)=>{
     if(r.length!==header.length)throw Error('Перевірте ширину рядка '+(i+2));
     const values=order.map(j=>r[j].replace(/[\r\n\t]+/g,' ').trim());
     if(keys[1]==='category'){const key=values[1].toLowerCase();values[1]=Object.hasOwn(categories,key)?categories[key]:key;}
     if(keys[0]==='lat')return values.map(x=>x.replace(',','.')).join('\t');
     return values.join('\t');
    });
    const parsed=parseSmartPaste([keys.join('\t'),...selected].join('\n'));
    draft=parsed.rows;const p=api.history().project;stamp={id:p.id,revision:p.revision};$('merge').checked=false;paint();
    result.textContent='Зіставлено рядків — '+draft.length+'. Джерело міститиме лише вибрані стовпці.\n'+parsed.warnings.slice(0,30).join('\n');
   });
  });
  for(const id of ['schema','sep'])$(id).onchange=()=>{$('assign').replaceChildren();};
  $('scan').onclick=run(()=>{const p=api.history().project,r=parseSmartPaste($('text').value);draft=r.rows;stamp={id:p.id,revision:p.revision};$('merge').checked=false;paint();const dup=duplicateSuggestions(p,draft);result.textContent='Формат: '+r.format+' · Кандидати: '+draft.length+' · збіги назв у проєкті: '+dup.length+' (не об’єднуються).\n'+r.warnings.slice(0,100).join('\n')+(r.warnings.length>100?'\nІнші пропущені рядки: '+(r.warnings.length-100):'');
   const similar=similarSuggestions(p,draft);
   if(similar.length)result.textContent+='\nПеревірте схожі назви без автоматичного об’єднання\n'+
    similar.map(({label,existing})=>label+' ↔ '+existing).join('\n');
  });
  $('text').oninput=()=>{stamp=null;draft=[];paint();result.textContent='Розпізнайте змінений текст повторно';};
  $('file').onchange=run(async()=>{const file=$('file').files[0];if(!file)return;if(file.size>800000)throw Error('Файл завеликий');const data=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());$('text').value=data;$('source').value=file.name;$('text').oninput();$('file').value='';});
  $('document').onclick=run(async()=>{if(!window.atlasStudio?.importDocument)throw Error('Потрібен ATLAS Desktop');const h=api.history(),beforeText=$('text').value,language=$('lang').value;if(beforeText&&!confirm('Замінити текст для розпізнавання?'))return;$('document').disabled=true;try{const r=await window.atlasStudio.importDocument(language);if(!r)return;if(api.history()!==h||$('text').value!==beforeText)throw Error('Проєкт або текст змінився');$('text').value=r.text;$('source').value=(r.name+' · '+r.method).slice(0,500);$('text').oninput();result.textContent=r.method+'\n'+r.warnings.join('\n')+'\nПеревірте текст перед розпізнаванням.';}finally{$('document').disabled=false;}});
  $('all').onclick=()=>{if(confirm('Підтверджуєте всі поточні кандидати? Неперевірені твердження залишаться неперевіреними.')){draft.forEach(r=>r.accepted=true);paint();}};$('none').onclick=()=>{draft.forEach(r=>r.accepted=false);paint();};
  $('apply').onclick=run(()=>{const h=api.history();if(!stamp||h.project.id!==stamp.id||h.project.revision!==stamp.revision)throw Error('Проєкт або текст змінився. Розпізнайте повторно');const n=draft.filter(r=>r.accepted).length;if(!n)throw Error('Немає підтверджених кандидатів');if(!confirm('Створити нові аркуші з '+n+' записів?'+($('merge').checked?' Однакові назви буде об’єднано лише в цьому імпорті.':' Однакові назви не об’єднуються.')))return;const ids=applyBrief(h,{revision:stamp.revision,rows:draft,mergeNames:$('merge').checked,sourceTitle:$('source').value});stamp=null;draft=[];paint();api.openImported(ids[0]);result.textContent='Створено аркушів: '+ids.length;});
}
