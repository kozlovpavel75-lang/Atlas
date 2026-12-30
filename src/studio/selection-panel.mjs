import {visibleElementIds} from './interaction.mjs';
import {geoMeasure} from '../core/geo.mjs';
import {planMeasure,PLAN_NAMES} from '../core/flow-plan.mjs';

const confidence={confirmed:'Підтверджено',disputed:'Спірне',unverified:'Не перевірено',hypothesis:'Гіпотеза'};
const collection={entity:'entities',relation:'relations',event:'events'};
const length=n=>n>=1000?(n/1000).toFixed(2)+' км':n.toFixed(1)+' м';
export function measurement(e,s){
  if(e?.kind==='geo'){
    const {coordinates:c,type}=e.geometry;
    if(type==='Point')return c[1].toFixed(5)+'°, '+c[0].toFixed(5)+'°';
    const m=geoMeasure(e.geometry);
    if(type==='LineString')return length(m.lengthMeters)+' · Точок '+c.length;
    const a=m.areaSquareMeters;
    return (a>=1e6?(a/1e6).toFixed(2)+' км²':a.toFixed(1)+' м²')+' · Периметр '+length(m.perimeterMeters);
  }
  if(e?.kind==='planMark'&&e.points.length>=2){
    if(!s.planScale)return 'Масштаб не задано';
    const m=planMeasure(e.points,s.planScale,e.mark==='room');
    return (m.squareMeters===undefined?'':m.squareMeters.toFixed(2)+' м² · Периметр ')+length(m.meters);
  }
  return '';
}
export function selectionPanel({api,el,button,icon,right,context,inspector,contextIcon,contextMeta,contextAction}){
  const nav=el('nav'),body=el('div'),props=el('section');
  nav.className='detail-nav';body.className='detail-body';
  right.prepend(nav);right.append(body);context.after(props);props.className='detail-body';
  let page='props',previous,refresh,expanded=false;
  const items=['Вигляд','Зв’язки','Джерела'].map((text,i)=>{
    const key=['props','edges','sources'][i],b=button(text,()=>{page=key;refresh();});
    b.dataset.detail=key;nav.append(b);return b;
  });
  const item=(key,value)=>{
    if(!value)return;
    const row=el('div');row.className='detail-row';row.append(el('small',key),el('span',value));props.append(row);
  };
  function update(e,s,pro){
    const project=api.project(),kind=e?.fact?.kind,list=collection[kind],fact=list&&project[list].find(f=>f.id===e.fact.id);
    const id=e?.id;
    if(previous!==id){page='props';expanded=false;previous=id;right.scrollTop=0;}
    const layer=s.layers.find(l=>l.id===e?.layerId),locked=!!e&&(!layer?.visible||layer.locked||!layer.opacity);
    nav.hidden=!fact;
    if(!fact)page='props';
    const main=page==='props';
    body.hidden=main;props.hidden=!main||!e;
    inspector.hidden=!main||(!api.selection().length&&!pro);
    body.replaceChildren();props.replaceChildren();
    items.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.detail===page)));
    {
      const basic=inspector.children[0];
      basic.querySelector('#group').parentElement.hidden=!pro&&api.selection().length<2&&e?.kind!=='group';
      basic.querySelector('#collapse').hidden=!pro&&e?.kind!=='group';
      basic.querySelector('#fitText').hidden=e?.kind!=='shape'||['detailed','minimal'].includes(e.cardDisplay?.mode);
      basic.querySelector('#label').hidden=kind==='relation';
      basic.querySelector('#rename').hidden=kind==='relation';
      for(const id of ['label','rename','fitText','collapse','detach']){const c=basic.querySelector('#'+id);if(c)c.disabled=!e||locked;}
    }
    if(!e)return;
    const links=[],sources=new Map(project.sources.map(f=>[f.id,f]));
    const add=(text,target)=>links.push({text,target});
    if(kind==='event'){
      const ids=new Set(fact.participantIds);
      for(const person of project.entities)if(ids.has(person.id))add(person.label);
      for(const event of project.events)if(fact.relatedEventIds?.includes(event.id))add(event.label,s.elements.find(v=>v.fact?.id===event.id));
    }else if(kind==='relation'){
      for(const other of s.elements)if(other.id===e.from||other.id===e.to)add((other.id===e.from?'Від · ':'До · ')+api.label(project,other),other);
    }else if(kind==='entity'){
      const visible=visibleElementIds(s);
      const byId=new Map(s.elements.filter(v=>visible.has(v.id)).map(v=>[v.id,v]));
      for(const edge of byId.values()){
        if(edge.kind!=='connector'||edge.from!==id&&edge.to!==id)continue;
        const other=byId.get(edge.from===id?edge.to:edge.from);
        if(other)add((edge.from===id?'→ ':'← ')+(api.label(project,edge)||'Лінія')+' · '+api.label(project,other),other);
      }
    }
    items[1].textContent='Зв’язки '+links.length;items[2].textContent='Джерела '+(fact?.sourceIds?.length??0);
    const photo=e.photo?.data??fact?.photoData;
    if(photo){const im=el('img');im.alt='';im.src=photo;contextIcon.replaceChildren(im);}
    else if(fact?.category==='Особа'||fact?.category==='Організація')contextIcon.replaceChildren(icon(fact.category==='Особа'?'person':'organization'));
    const type=fact?.category||({planMark:PLAN_NAMES[e.mark],time:'Подія',geo:({Point:'Мітка',Polygon:'Зона',LineString:'Маршрут'})[e.geometry?.type]})[e.kind];
    if(type)contextMeta.textContent=type+' · '+(s.layers.find(l=>l.id===e.layerId)?.name??'');
    contextAction.textContent=({group:'Назва та колір групи',geo:'Змінити стиль',time:'Редагувати подію',planMark:'Оформлення',visual:'Змінити дані',connector:'Редагувати зв’язок'})[e.kind]??'Відкрити картку';
    contextAction.prepend(icon('edit'));
    if(kind==='relation'&&s.module==='LINK')contextAction.hidden=false;
    contextAction.onclick=()=>kind==='relation'?api.editRelation(e):api.openSelected();
    if(main){
      if(locked)props.append(el('p','Шар заблоковано. Розблокуйте його в інструментах, щоб редагувати.'));
      if(e.kind==='shape'){
        const panel=el('details');panel.dataset.liveStyle='true';panel.className='detail-body';panel.open=true;panel.append(el('summary','Оформлення об’єкта'));
        const field=(name,input)=>{const row=el('label');row.className='field';row.append(el('span',name),input);panel.append(row);return input;};
        const color=(name,value,fallback)=>{const input=el('input');input.type='color';input.value=/^#[0-9a-f]{6}$/i.test(value)?value:fallback;return field(name,input);};
        const number=(name,value,min,max,step=1)=>{const input=el('input');input.type='number';input.min=String(min);input.max=String(max);input.step=String(step);input.required=true;input.value=String(value);return field(name,input);};
        const shape=el('select');for(const [value,label] of Object.entries(api.shapeTypes)){const o=el('option',label);o.value=value;shape.append(o);}if(!Array.from(shape.options).some(o=>o.value===(e.shape??'rect'))){const o=el('option',e.shape);o.value=e.shape;shape.append(o);}shape.value=e.shape??'rect';field('Форма',shape);
        const w=number('Ширина',e.geometry.w,1,1000000,'any'),h=number('Висота',e.geometry.h,1,100000,'any');
        const fill=color('Заливка',e.style?.fill,'#dbe8f0'),stroke=color('Контур',e.style?.stroke,'#315b71');
        const width=number('Товщина контуру',e.appearance?.strokeWidth??2,0,30,'any'),opacity=number('Прозорість',e.style?.opacity??1,0,1,'any');
        const detailed=e.cardDisplay?.mode==='detailed',part=el('select');
        const styles=new Map((e.appearance?.cardText??[]).map(t=>[t.part,t]));
        const title={ink:e.style?.ink??'#172d3f',size:e.appearance?.fontSize??(detailed?18:14),weight:e.appearance?.fontWeight??(detailed?700:600)};
        const choices=[['title','Назва'],['category','Категорія'],...(e.cardDisplay?.fields??[]).map(name=>['field:'+name,name]),['summary','Опис на картці'],['badge','Достовірність'],['sources','Кількість джерел']];
        for(const [key,name] of choices){const o=el('option',name);o.value=key;part.append(o);}
        part.value='title';
        if(detailed)field('Частина картки',part);
        const ink=color('Колір тексту',title.ink,'#172d3f'),fontSize=number('Розмір тексту',title.size,8,96,'any'),fontWeight=el('select');
        for(const [v,t] of [[400,'Звичайний'],[600,'Напівжирний'],[700,'Жирний']]){const o=el('option',t);o.value=String(v);fontWeight.append(o);}
        fontWeight.value=String(title.weight);field('Накреслення',fontWeight);
        const loadPart=()=>{
          const k=part.value,t=k==='title'?title:styles.get(k)??{ink:k==='badge'?({confirmed:'#24533a',hypothesis:'#674819',disputed:'#703644',unverified:'#405570'}[fact?.confidence??e.card?.confidence]??title.ink):title.ink,size:k==='category'||k==='sources'?11:k==='badge'?10:12,weight:k==='category'||k==='badge'?600:400};
          ink.value=t.ink;fontSize.value=String(t.size);fontWeight.value=String(t.weight);
        };
        let baseline;
        const remember=()=>({title:{...title},styles:[...styles].map(([key,value])=>[key,{...value}]),values:[...panel.querySelectorAll('input,select')].map(c=>[c,c.value])});
        function apply(event,preview){
          if(event.target===part){loadPart();return;}
          if(![w,h,width,opacity,fontSize].every(x=>x.validity.valid)){api.cancelStylePreview();return;}
          if([ink,fontSize,fontWeight].includes(event.target)){
            const style={ink:ink.value,size:Number(fontSize.value),weight:Number(fontWeight.value)};
            if(part.value==='title')Object.assign(title,style);
            else styles.set(part.value,{...styles.get(part.value),part:part.value,...style});
          }
          api.editShapeStyle(e,{shape:shape.value,w:Number(w.value),h:Number(h.value),fill:fill.value,stroke:stroke.value,ink:title.ink,width:Number(width.value),opacity:Number(opacity.value),fontSize:title.size,fontWeight:title.weight,cardText:[...styles.values()]},preview);
          if(!preview)baseline=remember();
        }
        panel.oninput=event=>apply(event,true);
        panel.onchange=event=>apply(event,false);
        panel.onkeydown=event=>{
          if(event.key!=='Escape')return;
          event.preventDefault();event.stopPropagation();
          Object.assign(title,baseline.title);styles.clear();for(const [k,v] of baseline.styles)styles.set(k,{...v});
          for(const [c,v] of baseline.values)c.value=v;
          api.cancelStylePreview();
        };
        if(detailed)panel.append(button('Скинути стиль частини',()=>{
          if(part.value==='title')Object.assign(title,{ink:'#172d3f',size:18,weight:700});
          else styles.delete(part.value);
          loadPart();apply({target:null},false);
        }));
        for(const control of panel.querySelectorAll('input,select,button'))control.disabled=!!locked;
        if(!pro){
          const advanced=el('details');advanced.append(el('summary','Додаткові параметри'));
          for(const control of [w,h,width,opacity,fontWeight])advanced.append(control.closest('label'));
          advanced.open=expanded;advanced.ontoggle=()=>{if(advanced.isConnected)expanded=advanced.open;};
          panel.append(advanced);
        }
        baseline=remember();
        props.append(panel);
      }
      if(e.kind==='connector'){
        const panel=el('details');panel.dataset.liveStyle='true';panel.className='detail-body';panel.open=true;panel.append(el('summary','Оформлення стрілки'));
        const field=(name,input)=>{const row=el('label');row.className='field';row.append(el('span',name),input);panel.append(row);return input;};
        const select=(name,values,current)=>{const input=el('select');for(const [value,label] of values){const o=el('option',label);o.value=value;input.append(o);}input.value=current;return field(name,input);};
        const color=el('input');color.type='color';color.value=/^#[0-9a-f]{6}$/i.test(e.style?.stroke)?e.style.stroke:'#46677e';field('Колір',color);
        const opacity=el('input');opacity.type='range';opacity.min='0.05';opacity.max='1';opacity.step='.05';opacity.value=String(e.style?.opacity??1);field('Прозорість',opacity);
        const arrow=select('Напрямок',[['none','Без стрілки'],['start','На початку'],['end','У кінці'],['both','Двостороння']],e.connection?.arrow??(fact?.direction==='undirected'?'none':'end'));
        const mode=select('Маршрут',[['auto','Автоматичний'],['straight','Прямий'],['orthogonal','Прямокутний'],['manual','Вільний'],['curve','Крива']],e.connection?.mode??'auto');
        const width=el('input');width.type='number';width.min='0.5';width.max='30';width.step='any';width.required=true;width.value=String(e.appearance?.strokeWidth??2.2);field('Товщина',width);const dash=select('Лінія',[['solid','Суцільна'],['dash','Штрихова'],['dot','Пунктир']],e.appearance?.dash??'solid');
        const update=preview=>{
          if(!width.validity.valid){api.cancelStylePreview();return;}
          api.editEdgeStyle(e,{stroke:color.value,opacity:Number(opacity.value),arrow:arrow.value,mode:mode.value,width:Number(width.value),dash:dash.value},preview);
        };
        panel.oninput=()=>update(true);panel.onchange=()=>update(false);
        for(const control of panel.querySelectorAll('input,select,button'))control.disabled=!!locked;
        if(!pro){
          const more=el('details');more.append(el('summary','Додаткові параметри'));
          for(const input of [dash,opacity])more.append(input.closest('label'));
          more.open=expanded;more.ontoggle=()=>{if(more.isConnected)expanded=more.open;};
          panel.append(more);
        }
        props.append(panel);
      }
      if(kind==='event'&&fact?.date){
        const d=fact.date;
        item('Точність',({unknown:'Невідома',exact:'Точна',approximate:'Приблизна',interval:'Період'})[d.kind]);
        if(d.kind!=='unknown'){item(d.end?'Дата / початок':'Дата / час',d.start?.replace('T',' '));if(d.end)item('Завершення',d.end.replace('T',' '));}
      }
      if(pro||e.kind!=='shape')item('Виміри',measurement(e,s));
      item('На схемі',e.cardDisplay?.summary);
      item('Достовірність',fact?.confidence&&confidence[fact.confidence]+(Number.isFinite(fact.confidenceScore)?' · '+fact.confidenceScore.toFixed(2):''));
      const tags=fact?.tags?.filter(t=>pro||!/^type:\d+$/.test(t));
      if(tags?.length)item('Теги',tags.join(' · '));
      if(kind==='entity'&&s.module==='LINK'&&!locked){
        const b=button('Додати пов’язану картку',api.neighbour);b.prepend(icon('plus'));props.append(b);
      }
      if(e.kind==='planMark'&&!s.planScale)props.append(button('Задати масштаб',()=>document.querySelector('[data-plan-tool=scale]').click()));
    }else if(page==='edges'){
      if(!links.length)body.append(el('p','Зв’язків на аркуші ще немає.'));
      for(const {text,target} of links)body.append(target?button(text,()=>api.navigate(target)):el('p',text));
      if(kind==='entity'&&!locked&&s.module==='LINK')body.append(button('+ З’єднати з іншою карткою',()=>document.getElementById('linkFact').click()));
    }else{
      for(const id of fact.sourceIds??[]){
        const f=sources.get(id);
        body.append(el('strong',f?.title||f?.label||id));
        if(f?.note)body.append(el('p',f.note));
      }
      if(!locked){
        const form=el('form'),input=el('input');input.maxLength=250;input.required=true;input.placeholder='Назва документа або URL';input.setAttribute('aria-label','Нове джерело');
        const save=el('button','+ Додати джерело');form.append(input,save);
        form.onsubmit=event=>{event.preventDefault();api.attach(fact,list,input.value);};body.append(form);
      }
    }
  }
  return (e,s,pro)=>{
    for(const id of ['group','fitText','collapse','label','rename']){
      const b=document.getElementById(id);(id==='group'?b.parentElement:b).hidden=false;
    }
    refresh=()=>update(e,s,pro);refresh();
  };
}

