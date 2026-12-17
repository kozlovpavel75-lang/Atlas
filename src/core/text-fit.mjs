import {shapeTextFraction} from './canvas.mjs';
// Unicode-aware wrapping with injected measurement (Canvas in the renderer).
export function wrapText(text,width,measure){
  if(typeof text!=='string'||text.length>10000||!Number.isFinite(width)||width<=0||typeof measure!=='function')throw new Error('Invalid text layout');
  const segmenter=new Intl.Segmenter(undefined,{granularity:'grapheme'});
  const lines=[];
  for(const paragraph of text.split(/\r?\n/)){
    let line='';
    for(const word of paragraph.split(/\s+/u).filter(Boolean)){
      const joined=line?line+' '+word:word;
      if(measure(joined)<=width){line=joined;continue;}
      if(line){lines.push(line);line='';}
      for(const {segment} of segmenter.segment(word)){
        if(line&&measure(line+segment)>width){lines.push(line);line='';}
        line+=segment;
      }
    }
    lines.push(line);
  }
  return lines;
}
export function fitTextBox(text,geometry,kind,measure,{lineHeight=18,padding=10,maxWidth=600,maxHeight=10000}={}){
  if(![geometry.w,geometry.h,lineHeight,padding,maxWidth,maxHeight].every(Number.isFinite)||geometry.w<=0||geometry.h<=0||lineHeight<=0||padding<0||maxWidth<=2*padding||maxHeight<=2*padding)throw new Error('Invalid text box');
  const fraction=shapeTextFraction(kind);
  const widest=Math.max(0,...text.split(/\r?\n/).map(measure));
  const w=Math.min(maxWidth,Math.max(geometry.w,Math.ceil(widest/fraction+2*padding)));
  const innerWidth=(w-2*padding)*fraction;
  if(innerWidth<=0)throw new Error('Insufficient width');
  const lines=wrapText(text,innerWidth,measure);
  const h=Math.min(maxHeight,Math.max(geometry.h,Math.ceil(lines.length*lineHeight/fraction+2*padding)));
  return {w,h,lines,overflow:lines.some(l=>measure(l)>innerWidth)||lines.length*lineHeight>(h-2*padding)*fraction};
}



// Measure is calibrated at 14px / semibold. Use the same metrics for text sizing,
// wrapping, truncation and preflight. Preserve grapheme clusters in the ellipsis.
export function fontMeasure(measure,size=14,weight=600){
  return text=>measure(text)*(size/14)*(weight>=700?1.06:1);
}
export function boundedText(text,width,measure,maxLines){
  const lines=wrapText(text,width,measure),cap=Math.max(0,Math.floor(maxLines));
  const overflow=lines.length>cap||lines.some(line=>measure(line)>width);
  if(!cap)return {lines:[],overflow};
  const visible=lines.slice(0,cap);
  for(let i=0;i<visible.length;i++){
    const omitted=i===cap-1&&lines.length>cap;
    if(!omitted&&measure(visible[i])<=width)continue;
    const chunks=Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(visible[i]),v=>v.segment);
    while(chunks.length&&measure(chunks.join('').trimEnd()+'…')>width)chunks.pop();
    visible[i]=measure('…')<=width?chunks.join('').trimEnd()+'…':'';
  }
  return {lines:visible,overflow};
}
