import {parseBrief} from './text-parser.mjs';
import {dateBounds} from './time-structure.mjs';
import {parseCoordinate,validateGeo} from './geo.mjs';
// Recognize explicit TSV headers only; retain original row and offsets for review.
export function parseSmartPaste(text){
  if(typeof text!=='string'||text.length>200000)throw Error('Text limit: 200000 characters');
  const lines=text.split('\n'),header=lines[0].replace(/^\uFEFF/,'').trim().toLowerCase();
  const schemas={'from\tto\trelation':'relation','date\tevent':'event','name\tcategory':'entity','lat\tlon':'coordinate'},schema=Object.hasOwn(schemas,header)?schemas[header]:undefined;
  if(!schema)return {...parseBrief(text),format:'text'};
  const rows=[],warnings=[];let offset=lines[0].length+1;
  for(let i=1;i<lines.length;i++){const raw=lines[i],excerpt=raw.replace(/\r$/,''),start=offset;offset+=raw.length+1;if(!excerpt.trim())continue;const a=excerpt.split('\t').map(s=>s.trim());
    try{if(excerpt.length>2000||a.length!==(schema==='relation'?3:2)||a.some(s=>!s||s.length>500))throw Error('Invalid TSV row');let fields;
      if(schema==='relation')fields={from:a[0],to:a[1],label:a[2]};else if(schema==='event'){dateBounds({kind:'exact',start:a[0]});fields={date:a[0],label:a[1]};}else if(schema==='entity'){if(!['person','organization','entity','email','phone','identifier','address','date','coordinate'].includes(a[1]))throw Error('Invalid category');fields={label:a[0],category:a[1]};}else{const label=a.join(', '),coordinate=parseCoordinate(label);validateGeo({type:'Point',coordinates:coordinate});fields={label,category:'coordinate',coordinate};}
      if(rows.length>=500)throw Error('Candidate limit');rows.push({id:'c'+(rows.length+1),kind:schema,...fields,rule:'tsv-'+schema,line:i+1,start,end:start+excerpt.length,excerpt,accepted:false});
    }catch(e){if(e.message==='Candidate limit')throw e;warnings.push('Line '+(i+1)+': '+e.message);}
  }
  return {rows,warnings,format:'TSV '+schema};
}
