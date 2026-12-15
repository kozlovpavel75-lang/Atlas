import { validateProject } from './project.mjs';
import { isDeepStrictEqual } from 'node:util';
const roots = new Set(['entities','relations','events','sources','resources','sheets']);
const copy = structuredClone;
const error = message => { throw new Error(message); };
const freeze = obj => { if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) { for (const v of Object.values(obj)) freeze(v); Object.freeze(obj); } return obj; };

// Copy only affected collections; inverse records retain their exact original positions.
function apply(project, ops) {
  let next = {...project}; const inverse = [];
  for (const op of ops) {
    if (!op || !['insert','replace','remove'].includes(op.action)) error('Invalid operation');
    let items, put;
    if (roots.has(op.collection) && op.sheetId === undefined) {
      items = next[op.collection]; put = value => { next[op.collection] = value; };
    } else if (['layers','elements'].includes(op.collection) && typeof op.sheetId === 'string') {
      const i = next.sheets.findIndex(s => s.id === op.sheetId);
      if (i < 0) error('Unknown sheet');
      items = next.sheets[i][op.collection];
      put = value => { const sheets = next.sheets.slice(); sheets[i] = {...sheets[i],[op.collection]:value}; next.sheets = sheets; };
    } else error('Invalid collection');
    const location = {collection:op.collection, ...(op.sheetId === undefined ? {} : {sheetId:op.sheetId})};
    if (op.action === 'insert') {
      if (!op.record || typeof op.record.id !== 'string' || items.some(x=>x.id===op.record.id)) error('Invalid or duplicate record');
      const at = op.at ?? items.length;
      if (!Number.isInteger(at) || at<0 || at>items.length) error('Invalid insertion position');
      const list=items.slice(); list.splice(at,0,freeze(copy(op.record))); put(list);
      inverse.push({...location,action:'remove',id:op.record.id});
    } else {
      const at = items.findIndex(x=>x.id===op.id);
      if (at<0) error('Unknown record');
      const old=items[at], list=items.slice();
      if (op.action==='replace') {
        if (!op.record || op.record.id!==op.id) error('Record ID is immutable');
        if (isDeepStrictEqual(old,op.record)) continue;
        list[at]=freeze(copy(op.record)); inverse.push({...location,action:'replace',id:op.id,record:old});
      } else {
        list.splice(at,1); inverse.push({...location,action:'insert',at,record:old});
      }
      put(list);
    }
  }
  if (!inverse.length) return {project,inverse:[]};
  next.revision=project.revision+1;
  validateProject(next);
  return {project:freeze(next),inverse:inverse.reverse()};
}

export class ProjectHistory {
  #project; #undo=[]; #redo=[]; #journal=[]; #limit; #bytes; #used=0;
  constructor(project,{limit=200,bytes=32*1024*1024}={}) {
    if (!Number.isSafeInteger(limit)||limit<1||!Number.isSafeInteger(bytes)||bytes<1) error('Invalid history budget');
    this.#project=freeze(validateProject(copy(project))); this.#limit=limit; this.#bytes=bytes;
  }
  get project(){return this.#project;}
  get canUndo(){return this.#undo.length>0;}
  get canRedo(){return this.#redo.length>0;}
  get historyBytes(){return this.#used;}
  get journal(){return copy(this.#journal);}
  #log(action,label){this.#journal.push({action,label,revision:this.#project.revision}); if(this.#journal.length>this.#limit)this.#journal.shift();}
  #entry(label,ops){return {label,ops,size:Buffer.byteLength(JSON.stringify({label,ops}))};}
  #trim(){while(this.#used>this.#bytes||this.#undo.length+this.#redo.length>this.#limit){const e=this.#undo.shift()??this.#redo.shift();if(!e)break;this.#used-=e.size;}}
  commit(label,operations){
    if(typeof label!=='string'||!label.trim()||label.length>200||!Array.isArray(operations))error('Invalid transaction');
    const result=apply(this.#project,operations);
    if(result.project===this.#project)return false;
    const entry=this.#entry(label,result.inverse);
    this.#used-=this.#redo.reduce((n,e)=>n+e.size,0);this.#redo=[];
    this.#project=result.project;this.#undo.push(entry);this.#used+=entry.size;this.#trim();this.#log('commit',label);return true;
  }
  #move(from,to,action){
    const entry=from.at(-1);if(!entry)return false;
    const result=apply(this.#project,entry.ops);const opposite=this.#entry(entry.label,result.inverse);
    from.pop();this.#used-=entry.size;to.push(opposite);this.#used+=opposite.size;this.#project=result.project;this.#trim();this.#log(action,entry.label);return true;
  }
  undo(){return this.#move(this.#undo,this.#redo,'undo');}
  redo(){return this.#move(this.#redo,this.#undo,'redo');}
}
