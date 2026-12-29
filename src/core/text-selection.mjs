// One replace per view, even when several lines of the same part were hit.
export function textParts(e){
 if(e.kind==='connector')return ['edge'];
 if(e.kind==='time')return ['title','category','summary','badge','sources','field:date'];
 if(e.kind!=='shape')return [];
 if(e.cardDisplay?.mode!=='detailed')return ['title'];
 return ['title','category','summary','badge','sources',...(e.cardDisplay.fields??[]).map(f=>'field:'+f)];
}
export function textOps(sheet,ids,scope,patch,hits){
 const selected=new Set(ids),layers=new Set(sheet.layers.filter(l=>l.visible&&!l.locked&&l.opacity>0).map(l=>l.id));
 const ops=[];
 for(const e of sheet.elements){
  if(!selected.has(e.id)||!layers.has(e.layerId)||e.style?.opacity===0)continue;
  const parts=textParts(e).filter(p=>scope==='picked'?hits?.get(e.id)?.has(p):
   scope==='all'||scope===p||scope==='fields'&&p.startsWith('field:'));
  if(!parts.length)continue;
  const a={...e.appearance},record={...e,appearance:a};
  const styles=new Map((a.cardText??[]).map(v=>[v.part,v]));
  const bounded=n=>Math.max(8,Math.min(96,n));
  const time=e.kind==='time',lanes=time&&sheet.timelineView==='lanes';
  for(const part of parts){
   if(part==='title'||part==='edge'){
    if(patch.delta){
     const fallback=part==='edge'?12:time?(lanes?14:16):e.cardDisplay?.mode==='detailed'?18:14;
     a.fontSize=bounded((a.fontSize??fallback)+patch.delta);
    }
    if(patch.size!=null)a.fontSize=patch.size;
    if(patch.weight!=null)a.fontWeight=patch.weight;
    if(patch.ink){
     if(part==='edge')a.labelInk=patch.ink;
     else record.style={...e.style,ink:patch.ink};
    }
    for(const key of ['fontFamily','italic','underline'])if(key in patch)a[key]=patch[key];
   }else{
    const base={part,size:part==='badge'?10:['category','sources'].includes(part)?11:12,
     weight:['category','badge','field:date'].includes(part)?600:400,ink:e.style?.ink??'#20384b'};
    if(time){
     base.size=({category:lanes?10:12,summary:lanes?11:12,'field:date':lanes?10:12,sources:lanes?10:11,badge:10})[part];
     base.ink=({category:'#435b70',summary:'#617687','field:date':'#435b70',sources:'#617687',badge:'#405570'})[part];
    }
    const current=styles.get(part)??base;
    styles.set(part,patch.delta?{...current,size:bounded(current.size+patch.delta)}:{...current,...patch});
   }
  }
  if(styles.size)a.cardText=[...styles.values()];
  ops.push({action:'replace',collection:'elements',sheetId:sheet.id,id:e.id,record});
 }
 return ops;
}
export function fontExtras(style={},editor=false,part='title'){
 return {...(editor?{'data-text-part':part}:{}),...(style.fontFamily?{'font-family':style.fontFamily}:{}),
  ...(style.italic?{'font-style':'italic'}:{}),...(style.underline?{'text-decoration':'underline'}:{})};
}
