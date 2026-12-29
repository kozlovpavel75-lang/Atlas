// Declarative, local-only paint settings for the shared renderer.
const fail = msg => { throw new Error(msg); };
function fields(o,keys){if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).some(k=>!keys.includes(k)))fail('Invalid appearance fields');}
function n(v,min,max){if(!Number.isFinite(v)||v<min||v>max)fail('Invalid appearance number');return v;}
function color(v){if(typeof v!=='string'||!/^#[0-9a-f]{6}$/i.test(v))fail('Invalid appearance color');return v;}
function gradient(g){fields(g,['from','to','angle']);color(g.from);color(g.to);n(g.angle,0,360);}
function effect(e,shadow){fields(e,shadow?['color','opacity','radius','dx','dy']:['color','opacity','radius']);color(e.color);n(e.opacity,0,1);n(e.radius,0,80);if(shadow){n(e.dx,-100,100);n(e.dy,-100,100);}}
function typography(a){
 if(a.fontFamily!==undefined&&!['Segoe UI','Arial','Calibri','Times New Roman','Georgia','Verdana','Consolas'].includes(a.fontFamily))fail('Invalid font family');
 for(const k of ['italic','underline'])if(a[k]!==undefined&&typeof a[k]!=='boolean')fail('Invalid font decoration');
}
export function validateAppearance(a){
 typography(a);
  fields(a,['fontFamily','italic','underline','gradient','shadow','halo','strokeWidth','dash','fontSize','fontWeight','cardText','textAlign','lineSpacing','inset','stripe','photoRadius','photoZoom','photoX','photoY','tipStart','tipEnd','tipSize','bendRadius','labelBackground','labelInk']);
  for(const k of ['tipStart','tipEnd'])if(a[k]!==undefined&&!['triangle','chevron','diamond','disc','bar','hollow'].includes(a[k]))fail('Invalid connector tip');
  if(a.tipSize!==undefined)n(a.tipSize,50,300);
  if(a.bendRadius!==undefined)n(a.bendRadius,0,150);
  if(a.photoZoom!==undefined)n(a.photoZoom,100,400);
  for(const k of ['photoX','photoY'])if(a[k]!==undefined)n(a[k],0,100);
  if(a.textAlign!==undefined&&!['start','middle','end','auto'].includes(a.textAlign))fail('Invalid alignment');
  if(a.stripe!==undefined&&!['none','top','left','right','bottom'].includes(a.stripe))fail('Invalid stripe');
  if(a.inset!==undefined)n(a.inset,0,48);
  if(a.lineSpacing!==undefined)n(a.lineSpacing,1,2.5);
  if(a.photoRadius!==undefined)n(a.photoRadius,0,50);
  for(const k of ['labelBackground','labelInk'])if(a[k]!==undefined)color(a[k]);
  if(a.cardText!==undefined){
    if(!Array.isArray(a.cardText)||a.cardText.length>105)fail('Invalid card typography');
    const seen=new Set();
    for(const item of a.cardText){
      typography(item);fields(item,['fontFamily','italic','underline','part','size','weight','ink']);
      if(typeof item.part!=='string'||!(/^(category|summary|badge|sources)$/.test(item.part)||item.part.startsWith('field:')&&item.part.length>6&&item.part.length<=206)||seen.has(item.part))fail('Invalid card text part');
      seen.add(item.part);n(item.size,8,96);color(item.ink);
      if(![400,600,700].includes(item.weight))fail('Invalid card text weight');
    }
  }
  if(a.gradient!==undefined)gradient(a.gradient);
  if(a.shadow!==undefined)effect(a.shadow,true);
  if(a.halo!==undefined)effect(a.halo,false);
  if(a.fontSize!==undefined)n(a.fontSize,8,96);
  if(a.fontWeight!==undefined&&![400,600,700].includes(a.fontWeight))fail('Invalid font weight');
  if(a.strokeWidth!==undefined)n(a.strokeWidth,0,30);
  if(a.dash!==undefined&&!['solid','dash','dot'].includes(a.dash))fail('Invalid dash');
  return a;
}
export function validateBackground(b){
  fields(b,['kind','color','grid','gradient']);
  if(!['solid','dots','lines','gradient'].includes(b.kind))fail('Invalid background kind');color(b.color);
  if(b.kind==='gradient'){if(b.grid!==undefined)fail('Unexpected grid');gradient(b.gradient);}
  else if(b.kind==='dots'||b.kind==='lines'){if(b.gradient!==undefined)fail('Unexpected gradient');fields(b.grid,['color','step','opacity']);color(b.grid.color);n(b.grid.step,4,500);n(b.grid.opacity,0,1);}
  else if(b.grid!==undefined||b.gradient!==undefined)fail('Unexpected background fields');
  return b;
}
export function validateBackgrounds(b){fields(b,['screen','export']);if(b.screen!==undefined)validateBackground(b.screen);if(b.export!==undefined)validateBackground(b.export);return b;}
export function executeAppearanceCommand(session,cmd){
  const allowed={appearance:['ids','appearance','preserveTypography'],background:['target','background']};
  if(!cmd||!Object.hasOwn(allowed,cmd.type)||Object.keys(cmd).some(k=>!['type','sheetId','revision',...allowed[cmd.type]].includes(k)))fail('Unknown appearance command');
  const p=session.project;if(p.revision!==cmd.revision)fail('Stale project revision');const s=p.sheets.find(s=>s.id===cmd.sheetId);if(!s)fail('Unknown sheet');let ops;
  if(cmd.type==='appearance'){
    if(!Array.isArray(cmd.ids)||!cmd.ids.length||new Set(cmd.ids).size!==cmd.ids.length)fail('Invalid selection');
    const a=validateAppearance(cmd.appearance);if(cmd.preserveTypography!==undefined&&typeof cmd.preserveTypography!=='boolean')fail('Invalid typography option');
    const elements=new Map(s.elements.map(e=>[e.id,e])),layers=new Map(s.layers.map(l=>[l.id,l]));
    ops=cmd.ids.map(id=>{const e=elements.get(id),l=layers.get(e?.layerId);if(e?.kind!=='shape'||!l?.visible||l.locked||l.opacity===0)fail('Shape is not editable');return {action:'replace',collection:'elements',sheetId:s.id,id,record:{...e,appearance:structuredClone({...((cmd.preserveTypography===true)?Object.fromEntries(Object.entries(e.appearance??{}).filter(([key])=>['fontSize','fontWeight','cardText'].includes(key))):{}),...a})}};});
  }else{
    if(!['screen','export'].includes(cmd.target))fail('Invalid background target');
    const backgrounds={...s.backgrounds,[cmd.target]:structuredClone(validateBackground(cmd.background))};ops=[{action:'replace',collection:'sheets',id:s.id,record:{...s,backgrounds}}];
  }
  return {changed:session.commit(cmd.type,ops),revision:session.project.revision};
}
function prefix(id){if(typeof id!=='string'||!/^a[a-zA-Z0-9_-]{0,150}$/.test(id))fail('Invalid SVG prefix');return id;}
function gradientDef(id,g){const t=g.angle*Math.PI/180,x=Math.cos(t)/2,y=Math.sin(t)/2;return `<linearGradient id="${id}" x1="${.5-x}" y1="${.5-y}" x2="${.5+x}" y2="${.5+y}"><stop offset="0" stop-color="${g.from}"/><stop offset="1" stop-color="${g.to}"/></linearGradient>`;}
// Unique prefix per object. Bounds are in local user-space coordinates.
export function shapePaint(id,style={},appearance={},bounds={x:0,y:0,w:100,h:100}){
  prefix(id);validateAppearance(appearance);
  const fill=color(style.fill??'#dbe8f0'),stroke=color(style.stroke??'#315b71'),opacity=n(style.opacity??1,0,1);let defs='';
  const attrs={fill,stroke,opacity,'stroke-width':appearance.strokeWidth??2};
  if(appearance.gradient){defs+=gradientDef(id+'-fill',appearance.gradient);attrs.fill=`url(#${id}-fill)`;}
  if(appearance.dash==='dash')attrs['stroke-dasharray']='8 5';else if(appearance.dash==='dot')attrs['stroke-dasharray']='2 4';
  if(appearance.shadow||appearance.halo){
    let filters='',merge='',pad=(appearance.strokeWidth??2)/2;
    for(const [name,e] of [['halo',appearance.halo],['shadow',appearance.shadow]])if(e){pad=Math.max(pad,e.radius*2+Math.max(Math.abs(e.dx??0),Math.abs(e.dy??0))+16);filters+=`<feGaussianBlur in="SourceAlpha" stdDeviation="${e.radius/2}" result="${name}Blur"/><feOffset in="${name}Blur" dx="${e.dx??0}" dy="${e.dy??0}" result="${name}Offset"/><feFlood flood-color="${e.color}" flood-opacity="${e.opacity}" result="${name}Color"/><feComposite in="${name}Color" in2="${name}Offset" operator="in" result="${name}"/>`;merge+=`<feMergeNode in="${name}"/>`;}
    const x=n(bounds.x,-1e7,1e7),y=n(bounds.y,-1e7,1e7),w=n(bounds.w,1,1e6),h=n(bounds.h,1,1e6);
    defs+=`<filter id="${id}-fx" filterUnits="userSpaceOnUse" x="${x-pad}" y="${y-pad}" width="${w+2*pad}" height="${h+2*pad}" color-interpolation-filters="sRGB">${filters}<feMerge>${merge}<feMergeNode in="SourceGraphic"/></feMerge></filter>`;attrs.filter=`url(#${id}-fx)`;
  }
  return {defs,attrs};
}
export function backgroundPaint(id,backgrounds={},target='screen'){
  prefix(id);validateBackgrounds(backgrounds);if(!['screen','export'].includes(target))fail('Invalid background target');
  const b=backgrounds[target]??{kind:'solid',color:'#ffffff'};let defs='',fill=b.color;
  if(b.kind==='gradient'){defs=gradientDef(id+'-bg',b.gradient);fill=`url(#${id}-bg)`;}
  if(b.grid){const g=b.grid;const mark=b.kind==='dots'?`<circle cx="1" cy="1" r="1" fill="${g.color}" opacity="${g.opacity}"/>`:`<path d="M ${g.step} 0 H 0 V ${g.step}" fill="none" stroke="${g.color}" stroke-opacity="${g.opacity}"/>`;defs=`<pattern id="${id}-bg" width="${g.step}" height="${g.step}" patternUnits="userSpaceOnUse"><rect width="${g.step}" height="${g.step}" fill="${b.color}"/>${mark}</pattern>`;fill=`url(#${id}-bg)`;}
  return {defs,fill};
}

