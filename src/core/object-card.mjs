import {SHAPE_NAMES,shapeTextFraction} from './canvas.mjs';
import {validateMedia} from './media.mjs';
import {boundedText,fontMeasure} from './text-fit.mjs';
const text=(v,max)=>typeof v==='string'&&v.length<=max;
export const DETAILED_CARD_SHAPES=Object.freeze(['rect','round','person']);
export const CARD_SUMMARY_LIMIT=320;
export const CARD_MODES=Object.freeze({compact:'Звичайна',detailed:'Детальна',minimal:'Мінімалістична'});
export const MINIMAL_PHOTO_SHAPES=Object.freeze({circle:'Коло',square:'Квадрат'});
export function cardDisplayForShape(display,shape){
 if(display&&display.mode!=='compact'&&!DETAILED_CARD_SHAPES.includes(shape))return {...display,mode:'compact'};
 return display;
}
export function compactCardLayout(e,b=e.geometry){
 const fraction=shapeTextFraction(e.shape??e.legacy?.kind??'rect'),innerW=b.w*fraction,innerH=b.h*fraction;
 const pad=e.appearance?.inset==null?Math.min(10,innerW*.08,innerH*.08):Math.min(e.appearance.inset,innerW*.4,innerH*.4),availableW=Math.max(1,innerW-2*pad);
 const avatar=e.photo?.layout==='avatar',size=avatar?Math.max(0,Math.min(innerH-2*pad,availableW*.35,112)):0;
 const shift=avatar?size+Math.min(10,availableW*.08):0;
 return {avatar,size,shift,left:b.x+(b.w-innerW)/2+pad,width:Math.max(1,availableW-shift),height:Math.max(0,innerH-2*pad)};
}
export function fitCompactTitle(e,title,measure){
 const b={...e.geometry},fontSize=e.appearance?.fontSize??14,lineHeight=fontSize*(e.appearance?.lineSpacing??1.28),metric=fontMeasure(measure,fontSize,e.appearance?.fontWeight??600);
 const maxW=Math.max(b.w,600),maxH=Math.max(b.h,10000);
 // Use the exact same photo/text reservation as rendering. Grow width first,
 // then height, and re-evaluate because a taller photo may reduce text width.
 for(let i=0;i<40;i++){
  const a=compactCardLayout(e,b),fit=boundedText(title,a.width,metric,Math.floor(a.height/lineHeight));
  if(!fit.overflow)return b;
  if(b.w<maxW)b.w=Math.min(maxW,Math.ceil(Math.max(b.w+16,b.w*1.25)));
  else if(b.h<maxH)b.h=Math.min(maxH,Math.ceil(Math.max(b.h+lineHeight,b.h*1.25)));
  else break;
 }
 return b;
}
function validateCardDisplay(display){
 if(!display||Object.keys(display).some(k=>!['mode','summary','fields','layout','minimalShape'].includes(k))||
  (display.layout!==undefined&&!['standard','banner','minimal'].includes(display.layout))||!Object.hasOwn(CARD_MODES,display.mode)||(display.minimalShape!==undefined&&!Object.hasOwn(MINIMAL_PHOTO_SHAPES,display.minimalShape))||!text(display.summary,CARD_SUMMARY_LIMIT)||(display.fields!==undefined&&(!Array.isArray(display.fields)||display.fields.length>12||display.fields.some(v=>!text(v,200)||!v.trim())||new Set(display.fields).size!==display.fields.length)))throw Error('Invalid card display');
}
export function validateCard(card){
 if(!card||typeof card!=='object'||Array.isArray(card)||Object.keys(card).some(k=>!['category','description','tags','confidence','fields','confidenceScore'].includes(k))||(card.confidenceScore!==undefined&&(!Number.isFinite(card.confidenceScore)||card.confidenceScore<0||card.confidenceScore>1))||!text(card.category,200)||!text(card.description,20000)||!Array.isArray(card.tags)||card.tags.length>100||card.tags.some(t=>!text(t,100))||!['unverified','confirmed','hypothesis','disputed'].includes(card.confidence)||!Array.isArray(card.fields)||card.fields.length>100||card.fields.some(f=>!f||Object.keys(f).some(k=>!['name','value'].includes(k))||!text(f.name,200)||!f.name.trim()||!text(f.value,10000)))throw Error('Invalid object card');
 return card;
}
export function validateObjectDetails(e,s){
 if(e.layoutDetail!==undefined&&(e.kind!=='shape'||!['brief','portrait','name'].includes(e.layoutDetail)))throw Error('Invalid layout detail');
 if(e.layoutCodes!==undefined&&(e.kind!=='connector'||typeof e.layoutCodes!=='boolean'))throw Error('Invalid caption grouping');
 if(e.cardDisplay!==undefined){
  if(e.kind!=='shape')throw Error('Card display requires a shape');
  validateCardDisplay(e.cardDisplay);
 }
 if(e.card!==undefined){if(e.kind!=='shape'||e.fact?.kind==='entity')throw Error('Invalid local card');validateCard(e.card);}
 if(e.photo!==undefined){const p=e.photo;if(e.kind!=='shape'||!p||Object.keys(p).some(k=>!['data','fit','layout'].includes(k))||!['avatar','background'].includes(p.layout))throw Error('Invalid block photo');validateMedia({kind:'rasterImage',geometry:e.geometry,label:'Photo',image:{data:p.data,fit:p.fit,rotation:0,opacity:1}},s);}
}
export function objectCard(project,e){
 const f=e.fact?.kind==='entity'?project.entities.find(f=>f.id===e.fact.id):null;
 return f?{category:f.category??'',description:f.description??'',tags:f.tags??[],confidence:f.confidence??'unverified',...(f.confidenceScore!==undefined?{confidenceScore:f.confidenceScore}:{}),fields:f.cardFields??[]}:e.card??{category:'',description:'',tags:[],confidence:'unverified',fields:[]};
}
export function saveObjectCard(h,{revision,sheetId,id,label,shape,card,photo,process,display}){
 const p=h.project,s=p.sheets.find(s=>s.id===sheetId),e=s?.elements.find(e=>e.id===id),l=s?.layers.find(l=>l.id===e?.layerId);
 if(p.revision!==revision||e?.kind!=='shape'||!l?.visible||l.locked||!l.opacity)throw Error('Об’єкт або аркуш змінився чи заблокований');
 if(!Object.hasOwn(SHAPE_NAMES,shape))throw Error('Invalid shape');
 if(!text(label,500)||!label.trim())throw Error('Вкажіть назву');
 validateCard(card);
 if(new Set(card.fields.map(f=>f.name)).size!==card.fields.length)throw Error('Назви додаткових полів мають бути унікальними');
 const next={...e,shape};if(display===undefined&&e.cardDisplay)next.cardDisplay=cardDisplayForShape(e.cardDisplay,shape);if(process!==undefined){if(s.module!=='FLOW')throw Error('Invalid process card');next.process=process;}if(photo)next.photo=photo;else delete next.photo;
 if(display!==undefined){
  delete next.layoutDetail;
  validateCardDisplay(display);
  if(display.mode!=='compact'&&!DETAILED_CARD_SHAPES.includes(shape))throw Error('Цей вигляд картки потребує прямокутної фігури');
  if(display.mode==='detailed'&&(e.layoutDetail||e.cardDisplay?.mode!=='detailed')){
   next.geometry={...e.geometry,w:Math.max(290,e.geometry.w),h:Math.max(176,e.geometry.h)};
  }
  next.cardDisplay={...display,...(display.fields?{fields:display.fields.filter(name=>card.fields.some(f=>f.name===name))}:{})};
 }
 const ops=[];if(e.fact?.kind==='entity'){const f=p.entities.find(f=>f.id===e.fact.id);const {fields,...rest}=card;ops.push({action:'replace',collection:'entities',id:f.id,record:{...Object.fromEntries(Object.entries(f).filter(([k])=>k!=='confidenceScore')),...rest,label,cardFields:fields}});delete next.labelOverride;}
 else{next.label=label;next.card=card;delete next.labelOverride;}
 validateObjectDetails(next,s);
 ops.push({action:'replace',collection:'elements',sheetId,id,record:next});
 return h.commit('Object card',ops);
}


export function cardFormat(e,patch){
 const r={...e},g={...e.geometry};
 if(patch.card){
  delete r.layoutDetail;
  const [mode,layout]=patch.card.split('.');
  const minimal=mode==='minimal';
  const old=e.cardDisplay??{summary:''};
  r.cardDisplay={...old,mode,...(minimal?{minimalShape:layout}:mode==='detailed'?{layout}:{})};
  if(mode!=='compact'&&!DETAILED_CARD_SHAPES.includes(e.shape??e.legacy?.kind??'rect'))r.shape='round';
  if(mode==='detailed'){g.w=Math.max(g.w,280);g.h=Math.max(g.h,layout==='banner'?240:175);}
  if(minimal){g.w=Math.max(g.w,110);g.h=Math.max(g.h,135);}
 }
 if(patch.cardShape){
  r.shape=patch.cardShape;
  if(r.cardDisplay)r.cardDisplay=cardDisplayForShape(r.cardDisplay,r.shape);
 }
 for(const k of ['w','h'])if(k in patch){
  const min=r.cardDisplay?.mode==='detailed'?(k==='w'?230:140):20;
  if(!Number.isFinite(patch[k])||patch[k]<min||patch[k]>10000)throw Error('Розмір картки від '+min+' до 10000');
  g[k]=patch[k];
 }
 return {...r,geometry:g};
}
